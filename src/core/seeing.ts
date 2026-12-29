/* The list of seeing models, plus the shared steps after any seeing model. */
import { CAMERA_MODELS } from './camera-models';
import { PILOT_SEES } from './end-to-end';
import { toLocal, toWorld, lerp } from './math';
import { option } from './option';
import { blockedPatches } from './pixels';
import type { Point, Pose, Scene, SeeingModel, SeenObject } from './types';

export const SEEING: SeeingModel[] = [
  {
    id: 'truth', name: 'Perfect sight', tag: 'Everything', provides: ['objects', 'lanes', 'free_road'], sensors: ['truth'], exact: true, options: [],
    about: 'Reads the simulator directly. If the car still goes wrong with this on, the mistake is in deciding.',
    see: frame => frame.truth!,
  },
  {
    id: 'lidar', name: 'Lidar clusters', tag: 'Objects', provides: ['objects'], sensors: ['lidar'],
    about: 'Spins laser beams, then groups the points that come back. It knows where things are, but not what they are.',
    options: [
      option('beams', 'Beams per turn', 90, 720, 90, 360, '', 'Fewer beams leave gaps that small or far things slip through.'),
      option('minPoints', 'Points to count as real', 1, 8, 1, 2, '', 'Higher ignores stray returns but sees small things later.'),
    ],
    see: (frame, opt) => {
      // Box things along the road, not along the car. Otherwise every box swells while the car turns.
      const turn: Pose = { x: 0, y: 0, heading: frame.odometer.heading }, along = frame.lidar!.points.map(p => toWorld(turn, p[0], p[1]));
      const found = cluster(along, r => 0.9 + (r * 2 * Math.PI * 1.6) / frame.lidar!.beams, opt.minPoints);
      return { objects: found.map(o => { const [x, y] = toLocal(turn, o.x, o.y); return { ...o, x, y, heading: -turn.heading }; }) };
    },
  },
  ...CAMERA_MODELS,
  PILOT_SEES,
];

/** Group a sweep of points into boxes: split where neighbours are far apart, then fit each group. */
function cluster(points: Point[], gap: (range: number) => number, minPoints: number): SeenObject[] {
  const groups: Point[][] = [];
  let last: Point | null = null;
  for (const p of points) {
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > gap(Math.hypot(...p))) groups.push([]);
    groups[groups.length - 1].push(p); last = p;
  }
  if (groups.length > 1 && Math.hypot(points[0][0] - last![0], points[0][1] - last![1]) < gap(Math.hypot(...last!))) groups[0].push(...groups.pop()!);
  return groups.flatMap(split).filter(g => g.length >= minPoints).map(g => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of g) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // Only the near face is visible, so guess the hidden depth from the width.
    const wide = y1 - y0, long = x1 - x0, depth = wide > 3.4 ? 1 : wide > 2.2 ? 8 : wide > 1.1 ? 4.5 : 0.8;
    if (long < depth) { if ((x0 + x1) / 2 > 0) x1 = x0 + depth; else x0 = x1 - depth; }
    const minW = long > 2.5 ? 1.8 : 0.5;
    if (y1 - y0 < minW) { const mid = (y0 + y1) / 2; if (mid > 1.2) y1 = y0 + minW; else if (mid < -1.2) y0 = y1 - minW; else { y0 = mid - minW / 2; y1 = mid + minW / 2; } }
    return { kind: 'unknown' as const, x: (x0 + x1) / 2, y: (y0 + y1) / 2, heading: 0, length: x1 - x0, width: y1 - y0, vx: 0, vy: 0, confidence: Math.min(1, g.length / 8) };
  });
}

/** A barrier end and the parked car behind it can land in one group, and one box around both would
    move the barrier. Nothing on the street is both wide and long, so cut such a group at its widest gap. */
function split(g: Point[]): Point[][] {
  const xs = g.map(p => p[0]), ys = g.map(p => p[1]), long = Math.max(...xs) - Math.min(...xs), wide = Math.max(...ys) - Math.min(...ys);
  if (g.length < 4 || long < 1.6 || wide < 2.8) return [g];
  let at = 1, most = 0;
  for (let i = 1; i < g.length; i++) { const d = Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]); if (d > most) { most = d; at = i; } }
  return [...split(g.slice(0, at)), ...split(g.slice(at))];
}

/** Put the answers of several seeing models into one Scene. `fill` adds unnamed things that block the free road. */
export function merge(parts: Partial<Scene>[], fill = true): Scene {
  const objects: SeenObject[] = [];
  for (const o of parts.flatMap(p => p.objects ?? []).sort((a, b) => b.confidence - a.confidence)) {
    const twin = objects.find(q => Math.abs(q.x - o.x) < (q.length + o.length) * 0.4 && Math.abs(q.y - o.y) < (q.width + o.width) * 0.4);
    if (!twin) objects.push(o); else if (twin.kind === 'unknown') twin.kind = o.kind;
  }
  const lanes = parts.map(p => p.lanes ?? []).reduce((a, b) => (b.length > a.length ? b : a), []);
  const grids = parts.map(p => p.free_road).filter(g => !!g);
  let free_road = grids[0] ?? null;
  // Where two models disagree, only ground that both call free counts.
  for (const g of grids.slice(1)) if (free_road && g.nx === free_road.nx && g.ny === free_road.ny) free_road = { ...free_road, data: free_road.data.map((v, i) => v & g.data[i]) };
  // A gap in the free road with nothing named there is still something to avoid.
  if (free_road && fill) for (const o of blockedPatches(free_road, lanes)) {
    const named = objects.some(q => q.x + q.length / 2 > o.x - 3 && q.x - q.length / 2 < o.x + 3 && Math.abs(q.y - o.y) < (q.width + o.width) / 2 + 0.3);
    if (!named) objects.push(o);
  }
  const plans = parts.find(p => p.plans)?.plans;
  return { objects, lanes, free_road, ...(plans && { plans }) };
}

/** Follows objects from frame to frame with one Kalman filter per axis. This is where speeds come from. */
export class Tracker {
  private tracks: Track[] = [];
  update(found: SeenObject[], pose: Pose, dt: number, memory = 1.6): SeenObject[] {
    for (const t of this.tracks) { predict(t.x, dt); predict(t.y, dt); t.unseen += dt; }
    const free = new Set(this.tracks);
    for (const o of found) {
      // Follow the face the sensor can see; the far end is a guess.
      const ahead = o.x > 0, near = ((ahead ? -1 : 1) * o.length) / 2, face = toWorld(pose, o.x + near * Math.cos(o.heading), o.y + near * Math.sin(o.heading));
      const [ex, ey] = o.spread ?? [0, 0];
      let best: Track | null = null, bd = 1;
      for (const t of free) {
        const d = Math.max(Math.abs(faceX(t, ahead) - face[0]) / (2.5 + o.length * 0.15 + 2 * ex), Math.abs(t.y.pos - face[1]) / (1.6 + o.width * 0.25 + ey));
        if (d < bd) { bd = d; best = t; }
      }
      const R = 0.02 + ex * ex, Ry = 0.02 + ey * ey;
      if (best) {
        free.delete(best);
        if (best.ahead !== ahead) { best.x.pos = face[0]; best.ahead = ahead; } else correct(best.x, face[0], R);
        correct(best.y, face[1], Ry + 0.02);
        best.length = Math.max(o.length, best.length * 0.97); best.width = lerp(best.width, o.width, 0.4);
        best.hits++; best.unseen = 0; best.confidence = o.confidence; if (o.kind !== 'unknown') best.kind = o.kind;
      } else this.tracks.push({ x: { pos: face[0], vel: 0, pp: R, pv: 0, vv: 60 }, y: { pos: face[1], vel: 0, pp: Ry, pv: 0, vv: 4 }, ahead, length: o.length, width: o.width, kind: o.kind, hits: 1, unseen: 0, confidence: o.confidence });
    }
    this.tracks = this.tracks.filter(t => t.unseen <= (t.hits < 3 ? 0.15 : memory));
    const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
    return this.tracks.filter(t => t.hits > 1).map(t => {
      const [x, y] = toLocal(pose, t.x.pos + ((t.ahead ? 1 : -1) * t.length) / 2, t.y.pos);
      const vx = t.hits > 4 ? sure(t.x, 1.2) : 0, vy = t.hits > 1 && t.width < 1.4 ? sure(t.y, 0.5, t.kind === 'person' ? 1 : 2) : 0;
      return { kind: t.kind, x, y, heading: -pose.heading, length: t.length, width: t.width, vx: c * vx + s * vy, vy: -s * vx + c * vy, confidence: t.confidence, remembered: t.unseen > 0.05 };
    });
  }
}
interface Axis { pos: number; vel: number; pp: number; pv: number; vv: number }
interface Track { x: Axis; y: Axis; ahead: boolean; length: number; width: number; kind: SeenObject['kind']; hits: number; unseen: number; confidence: number }
const faceX = (t: Track, ahead: boolean) => (ahead === t.ahead ? t.x.pos : t.x.pos + (t.ahead ? 1 : -1) * t.length);
/** Report a speed only when it is clearly not zero. People do walk, so they need less proof. */
const sure = (a: Axis, floor: number, proof = 2) => (Math.abs(a.vel) > Math.max(floor, proof * Math.sqrt(a.vv)) ? a.vel : 0);
function predict(a: Axis, dt: number) {
  a.pos += a.vel * dt; a.pp += 2 * dt * a.pv + dt * dt * a.vv + 0.002; a.pv += dt * a.vv; a.vv += 0.25 * dt + 0.02;
}
function correct(a: Axis, z: number, R: number) {
  const S = a.pp + R, k0 = a.pp / S, k1 = a.pv / S, e = z - a.pos;
  a.pos += k0 * e; a.vel += k1 * e; a.vv -= k1 * a.pv; a.pv -= k0 * a.pv; a.pp -= k0 * a.pp;
}
