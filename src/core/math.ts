import type { Point, Pose, Rng } from './types';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Seeded random numbers (mulberry32). The only source of chance in a run. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0, spare: number | null = null;
  const r = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.normal = () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    const m = Math.sqrt(-2 * Math.log(1 - r())), t = 2 * Math.PI * r();
    spare = m * Math.sin(t);
    return m * Math.cos(t);
  };
  return r;
}
/** Mix numbers into one seed, so each model and moment gets its own stream. */
export function mixSeed(...parts: number[]): number {
  let h = 2166136261;
  for (const p of parts) { h = Math.imul(h ^ (p | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
  return h >>> 0;
}

export function toLocal(p: Pose, x: number, y: number): Point {
  const c = Math.cos(p.heading), s = Math.sin(p.heading), dx = x - p.x, dy = y - p.y;
  return [c * dx + s * dy, -s * dx + c * dy];
}
export function toWorld(p: Pose, x: number, y: number): Point {
  const c = Math.cos(p.heading), s = Math.sin(p.heading);
  return [p.x + c * x - s * y, p.y + s * x + c * y];
}
