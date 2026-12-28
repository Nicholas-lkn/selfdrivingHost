/* The street, and the helper that lets lane-based planners work from what was seen. */
import { clamp, toLocal, toWorld } from './math';
import type { DeciderCar, Kind, Point, Pose, Scene, SeenObject } from './types';

export const ROAD = { half: 5.25, lanes: [3.5, 0, -3.5], lines: [5.25, 1.75, -1.75, -5.25], cruise: 8 };
export const CAR = { length: 4.6, width: 1.9, wheelbase: 2.8, radius: 1, circles: [-1.4, 0, 1.4], maxSteer: 0.55 };

/** An object lined up with the road, as the built-in planners like it. */
export interface RoadObject { kind: Kind; x: number; y: number; len: number; wid: number; vx: number; vy: number; /** Safety margin inside len and wid, per side. */ margin?: number }
export interface RoadView {
  ego: { x: number; y: number; heading: number; speed: number; steer: number };
  objects: RoadObject[];
  /** Turns road coordinates back into the car's own. */
  toCar(path: Point[]): Point[];
  /** False when no lane line was seen, so the car is guessing from its wheels. */
  sawLanes: boolean;
}

/** Fit y = a + b*x to a seen line, near the car. */
function fit(points: Point[]) {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of points) if (x > -2 && x < 40) { n++; sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const d = n * sxx - sx * sx;
  if (n < 2 || d < 1e-6) return null;
  const b = (n * sxy - sx * sy) / d;
  return { a: (sy - b * sx) / n, b };
}

/** Work out where the car sits on the road from the lane lines it saw.
    With no lines, trust the wheels and assume the road runs straight from the start. */
export function roadView(seen: Scene, car: DeciderCar): RoadView {
  let y = car.odometer.y, heading = car.odometer.heading, sawLanes = false;
  const votes: { y: number; h: number; w: number }[] = [];
  for (const l of seen.lanes) {
    const f = fit(l.points);
    if (!f || Math.abs(f.b) > 0.8) continue;
    const h = -Math.atan(f.b), across = f.a * Math.cos(h);     // the line's distance to the left of the car
    let best = 9, at = 0;
    for (const line of ROAD.lines) { const e = Math.abs(line - across - y); if (e < best) { best = e; at = line - across; } }
    if (best < 1.4) votes.push({ y: at, h, w: l.confidence });
  }
  if (votes.length) {
    const w = votes.reduce((s, v) => s + v.w, 0) || 1;
    y = votes.reduce((s, v) => s + v.y * v.w, 0) / w;
    heading = votes.reduce((s, v) => s + v.h * v.w, 0) / w;
    sawLanes = true;
  }
  const pose: Pose = { x: car.odometer.x, y, heading };
  const objects = seen.objects.map(o => {
    const [x, oy] = toWorld(pose, o.x, o.y), h = o.heading + heading, c = Math.abs(Math.cos(h)), s = Math.abs(Math.sin(h));
    const ch = Math.cos(heading), sh = Math.sin(heading);
    return { kind: o.kind, x, y: oy, len: o.length * c + o.width * s, wid: o.width * c + o.length * s, vx: ch * o.vx - sh * o.vy, vy: sh * o.vx + ch * o.vy, margin: o.margin };
  });
  return { ego: { ...pose, speed: car.speed, steer: car.steering }, objects, sawLanes, toCar: path => path.map(p => toLocal(pose, p[0], p[1])) };
}

/* ---------- geometry shared by the planners, in road coordinates ---------- */
export const SPACING = 2, POINTS = 24;       // a planned path is 24 steps of 2 m

export function boxGap(px: number, py: number, o: RoadObject, t: number) {
  const dx = Math.abs(px - o.x - o.vx * t) - o.len / 2, dy = Math.abs(py - o.y - o.vy * t) - o.wid / 2;
  if (dx <= 0 && dy <= 0) return Math.max(dx, dy);
  return dx <= 0 ? dy : dy <= 0 ? dx : Math.sqrt(dx * dx + dy * dy);
}
/** Free space between the car's body at a pose and the nearest object, t seconds from now.
    With `real`, the safety margin inside the objects does not count. */
export function clearance(x: number, y: number, heading: number, objects: RoadObject[], t = 0, real = false) {
  let best = 9;
  const c = Math.cos(heading), s = Math.sin(heading);
  for (const o of objects) {
    // Skip the exact sums for things too far off to matter.
    if (Math.abs(x - o.x - o.vx * t) - o.len / 2 > best + 3 || Math.abs(y - o.y - o.vy * t) - o.wid / 2 > best + 3) continue;
    for (const k of CAR.circles) {
      const g = boxGap(x + c * k, y + s * k, o, t) - CAR.radius + (real ? o.margin ?? 0 : 0);
      if (g < best) best = g;
    }
  }
  return best;
}
/** Grow everything seen by a safety margin. Something the car is already closer to than that grows
    only as far as the car, so the margin never traps it: it can drive on, but not closer. */
export function pad(objects: SeenObject[], margin: number): SeenObject[] {
  if (!margin) return objects;
  return objects.map(o => {
    const c = Math.cos(o.heading), s = Math.sin(o.heading), x = -c * o.x - s * o.y, y = s * o.x - c * o.y;
    const now = clearance(x, y, -o.heading, [{ kind: o.kind, x: 0, y: 0, len: o.length, wid: o.width, vx: 0, vy: 0 }]), m = Math.max(0, Math.min(margin, now - 0.05));
    return { ...o, length: o.length + 2 * m, width: o.width + 2 * m, margin: m };
  });
}
export function hermite(y0: number, m0: number, y1: number, L: number, s: number) {
  const u = clamp(s / L, 0, 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * L * m0 + (3 * u2 - 2 * u3) * y1;
}
export type Ego = RoadView['ego'];
export const slopeOf = (ego: Ego) => Math.tan(clamp(ego.heading, -0.9, 0.9));
/** Slide sideways to an offset over L metres, then hold it. */
export function slideTo(ego: Ego, y1: number, L: number): Point[] {
  const p: Point[] = [], m = slopeOf(ego);
  for (let i = 0; i <= POINTS; i++) p.push([ego.x + i * SPACING, hermite(ego.y, m, y1, L, i * SPACING)]);
  return p;
}
/** Smooth path through evenly spaced sideways offsets. */
export function throughKnots(ego: Ego, knots: number[]): Point[] {
  const n = knots.length, D = (POINTS * SPACING) / n, ys = [ego.y, ...knots], m = [slopeOf(ego)], p: Point[] = [];
  for (let i = 1; i <= n; i++) m.push(i < n ? (ys[i + 1] - ys[i - 1]) / (2 * D) : 0);
  for (let i = 0; i <= POINTS; i++) {
    const s = i * SPACING, k = Math.min(n - 1, Math.floor(s / D)), u = s / D - k, u2 = u * u, u3 = u2 * u;
    p.push([ego.x + s, clamp((2 * u3 - 3 * u2 + 1) * ys[k] + (u3 - 2 * u2 + u) * D * m[k] + (3 * u2 - 2 * u3) * ys[k + 1] + (u3 - u2) * D * m[k + 1], -9, 9)]);
  }
  return p;
}
export function yAt(path: Point[], x: number) {
  if (x <= path[0][0]) return path[0][1];
  for (let i = 1; i < path.length; i++) if (path[i][0] >= x) { const a = path[i - 1], b = path[i]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1); }
  return path[path.length - 1][1];
}
export const onRoad = (objects: RoadObject[]) => objects.filter(o => Math.abs(o.y) - o.wid / 2 + (o.margin ?? 0) < ROAD.half - 0.1);
export type Side = 'left' | 'right' | 'straight' | 'stop';
/** Which way round does this path go? */
export function side(path: Point[], speed: number): Side {
  if (speed < 0.8) return 'stop';
  let far = 0;
  for (const p of path) if (p[0] - path[0][0] < 40 && Math.abs(p[1]) > Math.abs(far)) far = p[1];
  return far > 1.3 ? 'left' : far < -1.3 ? 'right' : 'straight';
}
