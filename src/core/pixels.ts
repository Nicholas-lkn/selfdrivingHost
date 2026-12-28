/* From pixels to metres. The road is flat and the camera's height and tilt are known,
   so any pixel below the horizon is one spot on the ground. */
import { clamp } from './math';
import type { CameraImage, Grid, Kind, Lane, Point, SeenObject } from './types';

type Lens = Omit<CameraImage, 'pixels'>;
/** The spot on the road under a pixel, or null at and above the horizon. */
export function toGround(lens: Lens, u: number, v: number): Point | null {
  const r = (u - lens.width / 2) / lens.focal, d = (v - lens.height / 2) / lens.focal, c = Math.cos(lens.pitch), s = Math.sin(lens.pitch), down = s + d * c;
  if (down < 0.004) return null;
  const t = lens.mountHeight / down;
  return [lens.mountForward + t * (c - d * s), -r * t];
}
/** The pixel where a point `z` metres above the road shows up, or null behind the camera. */
export function toPixel(lens: Lens, x: number, y: number, z = 0): Point | null {
  const X = x - lens.mountForward, Z = z - lens.mountHeight, c = Math.cos(lens.pitch), s = Math.sin(lens.pitch), depth = X * c - Z * s;
  return depth < 0.2 ? null : [lens.width / 2 - (lens.focal * y) / depth, lens.height / 2 - (lens.focal * (X * s + Z * c)) / depth];
}

/** A box in the picture, in pixels. */
export interface Box { left: number; top: number; right: number; bottom: number; kind: Kind; label: string; score: number }
const SIZE: Record<Kind, { length: number; width: [number, number]; height: number }> = {
  car: { length: 4.5, width: [1.6, 2.1], height: 1.5 }, van: { length: 5.4, width: [1.8, 2.3], height: 2.3 }, truck: { length: 8, width: [2.2, 2.8], height: 3.3 },
  person: { length: 0.6, width: [0.4, 0.8], height: 1.75 }, cyclist: { length: 1.8, width: [0.5, 0.9], height: 1.7 }, cargo: { length: 1.3, width: [0.5, 3], height: 1.1 }, barrier: { length: 0.8, width: [1, 8], height: 1.05 }, unknown: { length: 1, width: [0.5, 8], height: 1.5 },
};
/** Place a detected box on the road. Its bottom edge touches the ground at the object's near side. */
export function placeBox(lens: Lens, b: Box): SeenObject | null {
  const cutLeft = b.left < 2, cutRight = b.right > lens.width - 3, cutBottom = b.bottom > lens.height - 3, cutTop = b.top < 2, middle = lens.width / 2;
  let kind = b.kind, near = cutBottom ? null : toGround(lens, middle, b.bottom)?.[0] ?? null;
  // A box that runs off the bottom has no ground line, so judge distance by apparent size instead.
  if (near === null) { if (cutTop) near = 3; else near = lens.mountForward + (lens.focal * SIZE[kind].height) / Math.max(4, b.bottom - b.top); }
  if (near > 70) return null;
  const depth = Math.max(0.5, near - lens.mountForward), tall = ((b.bottom - b.top) * depth) / lens.focal;
  // The network has no van class: it says truck or bus. Real height tells them apart.
  if (kind === 'truck' && tall < 2.75 && !cutTop && !cutBottom) kind = 'van';
  const size = SIZE[kind], across = (u: number, d: number) => (-(u - middle) / lens.focal) * d;
  const y1 = across(b.left, depth), y0 = across(b.right, depth), width = clamp(y1 - y0, ...size.width);
  let y: number;
  if (b.left > middle || b.right < middle) {
    // Off to one side, the box also covers the object's flank. The outer edge is the near face.
    const side = b.right < middle ? 1 : -1, cut = side > 0 ? cutLeft : cutRight, edge = side > 0 ? 0 : lens.width - 1, inner = side > 0 ? b.right : b.left;
    const flank = cut && !cutBottom ? toGround(lens, edge, b.bottom) : null;
    if (flank) {
      // The near face is out of the picture. What shows is the flank, running from the edge to its far corner.
      const far = lens.mountForward + (lens.focal * Math.abs(flank[1])) / Math.max(4, Math.abs(inner - middle));
      near = Math.max(near - size.length, Math.min(near, far - size.length)); y = flank[1] + (side * size.width[0]) / 2;
    } else y = cut ? across(inner, depth + size.length) + (side * width) / 2 : (side > 0 ? y1 : y0) - (side * width) / 2;
  } else y = (y0 + y1) / 2;
  const blur = 1.5 / lens.focal;
  return { kind, x: near + size.length / 2, y, heading: 0, length: size.length, width, vx: 0, vy: 0, confidence: b.score, spread: [0.1 + (depth * depth * blur) / lens.mountHeight, 0.05 + depth * blur * 2] };
}

/** Follow painted pixels from near to far and turn each line into points on the road. */
export function lanesFrom(lens: Lens, mask: Uint8Array): Lane[] {
  const tracks: { points: Point[] }[] = [], { width: w, height: h } = lens;
  for (let v = h - 1; v > 0; v -= v > 250 ? 6 : v > 205 ? 3 : 1) {
    const ground = toGround(lens, w / 2, v);
    if (!ground || ground[0] > 38) break;
    for (let u = 0; u < w; u++) {
      if (!mask[v * w + u]) continue;
      const from = u; while (u < w && mask[v * w + u]) u++;
      // A very wide run is not a line seen end on.
      if (u - from > 60) continue;
      const p = toGround(lens, (from + u - 1) / 2, v)!;
      let best: (typeof tracks)[0] | null = null, gap = 0.7;
      for (const t of tracks) {
        const a = t.points[t.points.length - 1], b = t.points[Math.max(0, t.points.length - 8)], slope = a[0] - b[0] > 2 ? (a[1] - b[1]) / (a[0] - b[0]) : 0, d = Math.abs(p[1] - a[1] - slope * (p[0] - a[0]));
        if (p[0] > a[0] && p[0] - a[0] < 12 && d < gap) { gap = d; best = t; }
      }
      if (best) best.points.push(p); else tracks.push({ points: [p] });
    }
  }
  return tracks.filter(t => t.points.length > 7 && t.points[t.points.length - 1][0] - t.points[0][0] > 6)
    .map(t => ({ points: t.points.filter((_, i) => i % 3 === 0), confidence: Math.min(1, t.points.length / 40) }));
}
/** Look up every patch of road in the picture's mask. Patches out of view count as not free. */
export function groundGrid(lens: Lens, mask: Uint8Array): Grid {
  const g: Grid = { x0: 0, y0: -8, cell: 0.5, nx: 100, ny: 32, data: new Uint8Array(3200) };
  for (let i = 0; i < g.nx; i++) for (let j = 0; j < g.ny; j++) {
    const p = toPixel(lens, g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell);
    if (!p) continue;
    const u = Math.round(p[0]), v = Math.round(p[1]);
    if (u >= 0 && v >= 0 && u < lens.width && v < lens.height && mask[v * lens.width + u]) g.data[i * g.ny + j] = 1;
  }
  return g;
}
/** Things standing on the road that nothing named: where free road stops short between the outer lane lines. */
export function blockedPatches(grid: Grid, lanes: Lane[], reach = 32): SeenObject[] {
  if (lanes.length < 2) return [];
  const at = (l: Lane, x: number) => { const p = l.points, a = p[0], b = p[p.length - 1]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1); };
  const ends: (number | null)[] = [];
  for (let j = 0; j < grid.ny; j++) {
    const y = grid.y0 + (j + 0.5) * grid.cell;
    let from = -1, end: number | null = null;
    for (let i = 0; i < grid.nx; i++) {
      const x = grid.x0 + (i + 0.5) * grid.cell, free = grid.data[i * grid.ny + j];
      if (free && from < 0) from = i;
      if (from < 0) continue;
      if (x > reach) break;
      // Three patches in a row, so one missed pixel is not an obstacle.
      if (!free && !grid.data[(i + 1) * grid.ny + j] && !grid.data[(i + 2) * grid.ny + j]) { const ys = lanes.map(l => at(l, x)); if (i - from > 2 && y < Math.max(...ys) - 0.4 && y > Math.min(...ys) + 0.4) end = x - grid.cell / 2; break; }
    }
    ends.push(end);
  }
  const out: SeenObject[] = [];
  for (let j = 0; j < ends.length; j++) {
    if (ends[j] === null) continue;
    let k = j, near = ends[j]!;
    while (k + 1 < ends.length && ends[k + 1] !== null && Math.abs(ends[k + 1]! - ends[k]!) < 1.6) near = Math.min(near, ends[++k]!);
    const width = (k - j + 1) * grid.cell;
    if (width >= 1) out.push({ kind: 'unknown', x: near + 0.5, y: grid.y0 + ((j + k + 1) / 2) * grid.cell, heading: 0, length: 1, width, vx: 0, vy: 0, confidence: 0.5, spread: [0.2 + (near * near) / 420, 0.3] });
    j = k;
  }
  return out;
}
