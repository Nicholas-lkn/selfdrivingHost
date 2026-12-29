/* One network that goes from the camera picture straight to paths. It fills both slots: the
   seeing half runs the network, and the deciding half picks from the paths that came out.
   Between them there is no list of cars or people, which is what makes it end-to-end. */
import { toLocal, toWorld } from './math';
import { runNetwork } from './networks';
import { option } from './option';
import { side } from './road';
import type { CameraImage, Candidate, DecidingModel, Grid, Plan, Point, SeeingModel, Setup } from './types';

export const END_TO_END = 'pilot';
/** What the network was trained on: the lower part of the picture, at half size. */
const WIDE = 320, HIGH = 112, TOP = 128;
/** It answers with this many paths, each given as how far left it is at these distances. */
const PATHS = 20, AHEAD = [3, 6, 9, 12, 16, 20, 25, 30, 36, 42];
/** The second picture is from this many looks ago (0.3 s), so it can tell what moves. */
const EARLIER = 3;
/** Slower than this counts as a plan to stop, in m/s. */
const STOPPING = 2;

/** Cut off the sky and halve the picture, as red, green and blue planes around zero. */
export function smaller({ width, pixels }: CameraImage): Float32Array {
  const size = WIDE * HIGH, out = new Float32Array(3 * size);
  for (let v = 0, o = 0; v < HIGH; v++) for (let u = 0; u < WIDE; u++, o++) {
    const a = ((TOP + 2 * v) * width + 2 * u) * 4, b = a + width * 4;
    for (let c = 0; c < 3; c++) out[o + c * size] = ((pixels[a + c] + pixels[a + 4 + c] + pixels[b + c] + pixels[b + 4 + c] + 2) >> 2) / 255 - 0.5;
  }
  return out;
}
/** Read the network's three answers: a share per path, the paths with a speed each, and free road. */
export function readPlans(shares: Float32Array, rows: Float32Array): Candidate[] {
  return Array.from({ length: PATHS }, (_, k) => ({
    weight: shares[k], speed: Math.max(0, rows[k * 11 + 10]),
    path: [[0, 0], ...AHEAD.map((x, i) => [x, rows[k * 11 + i]])] as Point[],
  }));
}
/** The network draws free road in patches of 2 by 0.5 m. Spread them over the usual half metre map. */
export function readRoad(road: Float32Array): Grid {
  const g: Grid = { x0: 0, y0: -8, cell: 0.5, nx: 96, ny: 32, data: new Uint8Array(96 * 32) };
  for (let i = 0; i < g.nx; i++) for (let j = 0; j < g.ny; j++) g.data[i * g.ny + j] = road[(i >> 2) * g.ny + j] > 0.5 ? 1 : 0;
  return g;
}

export const PILOT_SEES: SeeingModel = {
  id: END_TO_END, name: 'End-to-end', tag: 'Paths, not objects', provides: ['plans'], sensors: ['camera'], network: 'endtoend', options: [],
  about: 'One network goes from the picture straight to paths, so it takes both slots. It never lists cars or people. The free road it draws is a side answer that helped it learn, not something it drives by.',
  async see(frame, _, memory) {
    const now = smaller(frame.camera!), pictures: Float32Array[] = (memory.pictures ??= []), size = WIDE * HIGH, input = new Float32Array(8 * size);
    // Two pictures, then the car's own speed and steering.
    input.set(now); input.set(pictures.length === EARLIER ? pictures[0] : now, 3 * size);
    input.fill(frame.speed / 8, 6 * size, 7 * size); input.fill(frame.steering / 0.5, 7 * size);
    pictures.push(now); if (pictures.length > EARLIER) pictures.shift();
    const [shares, rows, road] = await runNetwork('endtoend', input, [1, 8, HIGH, WIDE]);
    return { plans: readPlans(shares, rows), free_road: readRoad(road) };
  },
};

const percent = (v: number) => Math.round(v * 100) + '%';
export const PILOT_DECIDES: DecidingModel = {
  id: END_TO_END, name: 'End-to-end', tag: 'Trained network', needs: ['plans'], formula: 'path = network(picture, speed)',
  about: 'The network has already weighed 20 paths by the time the picture is read. All that is left here is picking one. It learned by watching "Sample and score" drive with perfect sight.',
  options: [
    option('stop', 'Stop when this sure', 0.1, 0.9, 0.05, 0.5, '', 'It stops when the paths that end in a stop add up to this share. Low is careful and gets stuck. High drives on.'),
    option('steady', 'Stick with the last path', 0, 3, 0.25, 0.5, '', 'At 0 it may change its mind ten times a second. High keeps going the way it started.'),
  ],
  decide(seen, car, opt, mem): Plan {
    const plans = seen.plans;
    if (!plans?.length) return { path: [[0, 0], [20, 0]], speed: 0, reason: 'No paths came in. End-to-end has to do the seeing too.' };
    // How far each path is from the one it was following, in metres at 16 m ahead.
    const last = mem.last && toLocal(car.odometer, mem.last[0], mem.last[1]), at16 = (c: Candidate) => c.path[5][1];
    const scores = plans.map(c => Math.log(c.weight + 1e-6) - (last ? opt.steady * Math.min(3, Math.abs(at16(c) - last[1])) : 0));
    const most = Math.max(...scores), raw = scores.map(s => Math.exp(s - most)), total = raw.reduce((a, b) => a + b, 0);
    const candidates = plans.map((c, i) => ({ ...c, weight: raw[i] / total }));
    const halting = (c: Candidate) => c.speed < STOPPING, sure = candidates.reduce((s, c) => s + (halting(c) ? c.weight : 0), 0), stop = sure >= opt.stop;
    const allowed = candidates.filter(c => halting(c) === stop), best = (allowed.length ? allowed : candidates).reduce((a, b) => (b.weight > a.weight ? b : a));
    mem.last = toWorld(car.odometer, 16, at16(best));
    const heading = car.odometer.heading, way = side(best.path.map(p => [p[0], car.odometer.y + p[1] + heading * p[0]]), best.speed);
    const reason = stop ? `Stopping: ${percent(sure)} of the network's vote is to stop.` : `${{ left: 'Going left', right: 'Going right', straight: 'Staying in lane', stop: 'Slowing down' }[way]}: the network gives this path ${percent(best.weight)}.`;
    return {
      path: best.path, speed: best.speed, candidates, reason,
      stages: [
        { text: `The picture and the one from 0.3 s before go in. ${PATHS} paths come out, each with a share of the vote.`, candidates: plans },
        { text: last && opt.steady ? 'Paths far from the one it was following lose some of their share.' : 'There is no earlier path to stick to, so the shares stay as they are.', candidates },
        { text: `The paths that end in a stop hold ${percent(sure)}. It stops from ${percent(opt.stop)}, so it ${stop ? 'stops' : 'drives on'}.`, candidates: candidates.filter(c => halting(c) === stop) },
        { text: 'The likeliest path left is the one it drives.', candidates, path: best.path },
      ],
    };
  },
};

/** What to go back to when someone switches end-to-end off. */
export type Halves = Pick<Setup, 'seeing' | 'deciding'>;
/** Pick a way of deciding. End-to-end brings its own seeing, and takes it along when it leaves. */
export function decideWith<S extends Setup>(setup: S, id: string, before: Halves): S {
  if (id === END_TO_END) return setup.deciding === id && setup.seeing.includes(id) ? setup : { ...setup, seeing: [id], deciding: id };
  const seeing = setup.seeing.filter(s => s !== END_TO_END);
  return { ...setup, deciding: id, seeing: seeing.length || !setup.seeing.length ? seeing : before.seeing };
}
/** Pick what does the seeing. Taking end-to-end in or out changes the deciding too. */
export function seeWith<S extends Setup>(setup: S, seeing: string[], before: Halves): S {
  const had = setup.deciding === END_TO_END, has = seeing.includes(END_TO_END);
  if (has === had) return { ...setup, seeing };
  return has ? decideWith(setup, END_TO_END, before) : { ...setup, seeing: seeing.length ? seeing : before.seeing, deciding: before.deciding };
}
