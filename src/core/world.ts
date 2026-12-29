/* Scenarios are plain data. The world moves actors by their behaviour and nothing else. */
import { CAR, ROAD, clearance } from './road';
import { clamp, makeRng, toLocal, mixSeed } from './math';
import type { Actor, Car, Grid, Kind, Lane, Point, Scene } from './types';

/** A number, or a [low, high] range picked by the run's seed. */
type Spread = number | [number, number];
interface ActorSpec {
  kind: Exclude<Kind, 'unknown'>; x: Spread; y: Spread;
  /** Drives or rides along its lane at this speed and brakes for a car in the way. */
  drives?: number;
  /** Walks across at `speed` once the car has passed `when`, until it reaches `until`. */
  walks?: { speed: Spread; when: Spread; until: number };
}
export interface Scenario { id: string; name: string; about: string; goal: number; actors: ActorSpec[]; /** Index of the actor the car must notice. */ hazard: number }

export const SCENARIOS: Scenario[] = [
  { id: 'truck', name: 'Parked truck', goal: 88, hazard: 0,
    about: 'A truck blocks the middle lane. Both sides are open, so the car has to choose one.',
    actors: [{ kind: 'truck', x: [44, 48], y: [-0.2, 0.2] }] },
  { id: 'traffic', name: 'Traffic from behind', goal: 88, hazard: 0,
    about: 'A truck and a van leave only the left lane open, and faster cars are coming up it from behind.',
    actors: [{ kind: 'truck', x: 47, y: 0 }, { kind: 'van', x: 46, y: -3.6 }, { kind: 'car', x: [-11, -7], y: 3.5, drives: 11 }, { kind: 'car', x: [-30, -24], y: 3.5, drives: 11 }] },
  { id: 'person', name: 'Person steps out', goal: 88, hazard: 1,
    about: 'Someone walks out from in front of a parked van. The van hides them until the last moment.',
    actors: [{ kind: 'van', x: 41, y: -3.4 }, { kind: 'person', x: 45.6, y: -5.6, walks: { speed: [1.5, 1.8], when: [19.5, 22.5], until: 6.6 } }] },
  { id: 'works', name: 'Road works', goal: 88, hazard: 0,
    about: 'Two barriers force a move right, then a move all the way left.',
    actors: [{ kind: 'barrier', x: 34, y: 1.95 }, { kind: 'barrier', x: [62, 66], y: -1.95 }] },
  { id: 'crossing', name: 'Busy crossing', goal: 88, hazard: 0,
    about: 'Three people cross at different speeds, from both sides. The car has to notice every one of them.',
    actors: [{ kind: 'person', x: [42, 43], y: -5.4, walks: { speed: [1.2, 1.5], when: [12, 15], until: 6.6 } }, { kind: 'person', x: [44.5, 45.5], y: 5.4, walks: { speed: [1, 1.4], when: [14, 18], until: -6.6 } }, { kind: 'person', x: [43.5, 44.5], y: -5.8, walks: { speed: [1.5, 1.9], when: [24, 28], until: 6.6 } }] },
  { id: 'cyclist', name: 'Slow cyclist', goal: 88, hazard: 0,
    about: 'A cyclist rides ahead in the same lane, and a van is parked further on. Passing means knowing how fast the cyclist moves.',
    actors: [{ kind: 'cyclist', x: [20, 23], y: [-0.3, 0.3], drives: 3 }, { kind: 'van', x: [58, 62], y: -3.4 }] },
  { id: 'cargo', name: 'Lost cargo', goal: 88, hazard: 0,
    about: 'Boxes have fallen off a truck. Detectors only name what they were taught, and nobody taught them this.',
    actors: [{ kind: 'cargo', x: [40, 43], y: [-0.4, 0.4] }, { kind: 'cargo', x: [58, 61], y: 3.4 }, { kind: 'truck', x: 76, y: 3.5 }] },
  { id: 'mixed', name: 'Mixed street', goal: 88, hazard: 0,
    about: 'A car, a van and a truck stand in different lanes, with a person walking between them. A good test of naming things right.',
    actors: [{ kind: 'car', x: [30, 32], y: -3.5 }, { kind: 'van', x: [46, 48], y: 0 }, { kind: 'truck', x: [66, 68], y: 3.4 }, { kind: 'person', x: 56, y: 5.6, walks: { speed: [1, 1.3], when: [30, 34], until: -6.6 } }] },
];
const SIZE: Record<string, [number, number, number]> = { truck: [8, 2.5, 3.3], van: [5.4, 2.1, 2.3], car: [4.5, 1.85, 1.5], person: [0.6, 0.6, 1.75], cyclist: [1.8, 0.6, 1.7], cargo: [1.3, 1.8, 1.1], barrier: [0.8, 6.6, 1.05] };
const PAINT = ['#C2473F', '#EDEDED', '#3F4A58', '#3E7CB8', '#8D969E'];

interface Mover extends Actor { drives?: number; walks?: { speed: number; when: number; until: number; way: 1 | -1 } }

export class World {
  actors: Mover[]; car: Car; time = 0; hazard: Mover;
  constructor(readonly scenario: Scenario, seed: number) {
    const r = makeRng(mixSeed(seed, 1)), pick = (s: Spread) => (typeof s === 'number' ? s : r.range(s[0], s[1]));
    const make = (kind: Exclude<Kind, 'unknown'>, x: number, y: number, parked: boolean): Mover => {
      const [length, width, height] = SIZE[kind];
      const color = kind === 'car' ? PAINT[Math.floor(r() * PAINT.length)] : kind === 'person' ? ['#8C3B4A', '#2F5D8C', '#C98A2B'][Math.floor(Math.abs(x)) % 3] : kind === 'cyclist' ? '#D08A1E' : kind === 'cargo' ? '#B98A5A' : kind === 'barrier' ? '#E2571A' : '#F1EFEA';
      return { id: 0, kind, x, y, vx: 0, vy: 0, length, width, height, color, parked };
    };
    this.actors = scenario.actors.map(a => {
      const m = make(a.kind, pick(a.x), pick(a.y), false);
      if (a.drives) { m.drives = a.drives; m.vx = a.drives; }
      if (a.walks) m.walks = { speed: pick(a.walks.speed), when: pick(a.walks.when), until: a.walks.until, way: a.walks.until > m.y ? 1 : -1 };
      return m;
    });
    for (const s of [1, -1]) for (let x = -18; x < 108; x += 6.3) if (r() > 0.16) this.actors.push(make('car', x + r.range(-0.4, 0.4), s * 6.75, true));
    this.actors.forEach((a, i) => (a.id = i));
    this.hazard = this.actors[scenario.hazard];
    this.car = { x: 0, y: 0, heading: 0, speed: ROAD.cruise, steer: 0, accel: 0 };
  }
  move(dt: number) {
    const e = this.car;
    for (const o of this.actors) {
      if (o.parked) continue;
      if (o.walks) {
        const arrived = (o.walks.until - o.y) * o.walks.way <= 0;
        if (!o.vy && e.x > o.walks.when && !arrived) o.vy = o.walks.speed * o.walks.way;
        if (arrived) o.vy = 0;
        // Nobody walks into a car that has stopped. They go around its nearer end.
        const blocked = !!o.vy && e.speed < 0.5 && clearance(e.x, e.y, e.heading, [{ kind: o.kind, x: o.x, y: o.y + o.walks.way * 0.3, len: o.length, wid: o.width, vx: 0, vy: 0 }]) < 0.15;
        o.vx = blocked ? o.walks.speed * (o.x < e.x ? -1 : 1) : 0;
      }
      if (o.drives) {
        let want = o.drives;
        const gap = e.x - o.x - (CAR.length + o.length) / 2;
        if (gap > -1 && Math.abs(e.y - o.y) < 2 && gap < 24) want = Math.min(want, e.speed + Math.max(0, gap - 5) * 0.6);
        for (const q of this.actors) if (q !== o && q.drives && q.x > o.x && Math.abs(q.y - o.y) < 1) want = Math.min(want, q.vx + Math.max(0, q.x - o.x - o.length - 4) * 0.6);
        o.vx = Math.max(0, o.vx + clamp((want - o.vx) * 2, -4, 2) * dt);
      }
      o.x += o.vx * dt; if (!o.walks || !o.vx) o.y += o.vy * dt;
    }
    this.time += dt;
  }
  /** Can the car's camera spot see this actor, with nothing in between? */
  visible(target: Actor, range = 60): boolean {
    const e = this.car, ox = e.x + 1.4 * Math.cos(e.heading), oy = e.y + 1.4 * Math.sin(e.heading);
    const pts: Point[] = [[target.x, target.y], [target.x - target.length / 2, target.y - target.width / 2 + 0.05], [target.x - target.length / 2, target.y + target.width / 2 - 0.05]];
    return pts.some(([x, y]) => {
      const d = Math.hypot(x - ox, y - oy);
      if (d > range || Math.abs(Math.atan2(y - oy, x - ox) - e.heading) > 0.65) return false;
      const dx = (x - ox) / d, dy = (y - oy) / d;
      return !this.actors.some(a => a !== target && rayBox(ox, oy, dx, dy, a) < d - 0.05);
    });
  }
  /** The exact Scene, from the car's point of view. */
  truth(): Scene {
    const e = this.car, c = Math.cos(e.heading), s = Math.sin(e.heading);
    const objects = this.actors.filter(a => a.x > e.x - 40 && a.x < e.x + 62).map(a => {
      const [x, y] = toLocal(e, a.x, a.y);
      return { kind: a.kind, x, y, heading: -e.heading, length: a.length, width: a.width, vx: c * a.vx + s * a.vy, vy: -s * a.vx + c * a.vy, confidence: 1 };
    });
    const lanes: Lane[] = ROAD.lines.map((y, i) => {
      const points: Point[] = [];
      for (let d = -4; d <= 56; d += 4) points.push(toLocal(e, e.x + d, y));
      return { points, confidence: 1, edge: i === 0 || i === 3 };
    });
    return { objects, lanes, free_road: this.freeRoad() };
  }
  private freeRoad(): Grid {
    const g: Grid = { x0: 0, y0: -8, cell: 0.5, nx: 100, ny: 32, data: new Uint8Array(3200) }, e = this.car, c = Math.cos(e.heading), s = Math.sin(e.heading);
    const near = this.actors.filter(a => !a.parked && a.x > e.x - 8 && a.x < e.x + 58);
    for (let i = 0; i < g.nx; i++) for (let j = 0; j < g.ny; j++) {
      const lx = g.x0 + (i + 0.5) * g.cell, ly = g.y0 + (j + 0.5) * g.cell, x = e.x + c * lx - s * ly, y = e.y + s * lx + c * ly;
      if (Math.abs(y) < ROAD.half && !near.some(a => Math.abs(x - a.x) < a.length / 2 && Math.abs(y - a.y) < a.width / 2)) g.data[i * g.ny + j] = 1;
    }
    return g;
  }
}
/** Distance along a ray to a box, or Infinity. */
export function rayBox(ox: number, oy: number, dx: number, dy: number, o: Actor): number {
  let a = 0.05, b = 1e9;
  for (const [p, d, c, h] of [[ox, dx, o.x, o.length / 2], [oy, dy, o.y, o.width / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p - c) > h) return Infinity; continue; }
    const t1 = (c - h - p) / d, t2 = (c + h - p) / d;
    a = Math.max(a, Math.min(t1, t2)); b = Math.min(b, Math.max(t1, t2));
  }
  return a <= b ? a : Infinity;
}
/** One flat ring of lidar beams, in the car's frame. */
export function lidar(w: World, beams: number, random: () => number, normal: () => number): Point[] {
  const e = w.car, pts: Point[] = [], near = w.actors.filter(a => Math.abs(a.x - e.x) < 66);
  for (let i = 0; i < beams; i++) {
    const a = -Math.PI + (i / beams) * 2 * Math.PI, dx = Math.cos(e.heading + a), dy = Math.sin(e.heading + a);
    let d = 60;
    for (const o of near) d = Math.min(d, rayBox(e.x, e.y, dx, dy, o));
    if (d >= 60) continue;
    d += normal() * 0.04;
    pts.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  return pts;
}
