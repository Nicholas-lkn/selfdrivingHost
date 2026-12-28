/* Imagine driving a path before choosing it. The imagined car steers and brakes exactly like the
   real one, so it swings wide and cuts corners in the same places. */
import { clearance } from './road';
import { drive } from './drive';
import type { Ego, RoadObject } from './road';
import type { Point } from './types';

export interface Imagined {
  /** Least space left, with safety margins counted as part of things. */
  clearance: number;
  /** Least space left to the things themselves. */
  space: number;
  /** Seconds until it touches something, or Infinity. */
  hitTime: number;
  /** How far it cuts into a safety margin: 0 not at all, 1 all the way. */
  tight: number;
  closeness: number; offRoad: number; bend: number; travelled: number;
}
const STEP = 0.1;

/** Drive `path` in mind for some seconds while everything else keeps its speed. `hard` slams the brakes. */
export function imagine(path: Point[], ego: Ego, target: number, objects: RoadObject[], seconds = 4.4, hard = false): Imagined {
  const car = { ...ego, accel: 0 }, count = Math.round(seconds / STEP / 2), margin = Math.max(0.05, ...objects.map(o => o.margin ?? 0));
  let min = 9, space = 9, hit = Infinity, near = 0, wide = 0, bend = 0, travelled = 0;
  for (let n = 0; n <= count; n++) {
    const t = n * STEP * 2, before = car.heading, real = clearance(car.x, car.y, car.heading, objects, t, true);
    min = Math.min(min, clearance(car.x, car.y, car.heading, objects, t));
    space = Math.min(space, real);
    if (real < 0.05 && hit === Infinity && (car.speed > 0.3 || t < 0.1)) hit = t;
    near += Math.exp(-Math.max(real, 0) / 0.55);
    wide += Math.max(0, Math.abs(car.y) - 3.9);
    for (let k = 0; k < 2; k++) { drive(car, path, target, STEP, hard); travelled += car.speed * STEP; }
    bend += Math.abs(car.heading - before) * car.speed;
  }
  const tight = Math.min(1, Math.max(0, 0.05 - min) / margin);
  return { clearance: min, space, hitTime: hit, tight, closeness: near / (count + 1), offRoad: wide / (count + 1), bend, travelled };
}
