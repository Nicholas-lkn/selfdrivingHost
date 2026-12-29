import { describe, expect, it } from 'vitest';
import { readBoxes } from '../src/core/camera-models';
import { useRuntime } from '../src/core/networks';
import { blockedPatches, groundGrid, lanesFrom, placeBox, toGround, toPixel } from '../src/core/pixels';
import { Sim } from '../src/core/sim';
import type { Grid } from '../src/core/types';
import { setup } from './helpers';

const lens = { width: 640, height: 360, focal: 417, mountHeight: 1.5, mountForward: 1.4, pitch: 0.0436 };
/** The box a camera would draw around something with these real sizes. */
function boxAround(x: number, y: number, length: number, width: number, height: number) {
  const p = [-1, 1].flatMap(a => [-1, 1].flatMap(b => [0, height].map(z => toPixel(lens, x + (a * length) / 2, y + (b * width) / 2, z)!)));
  const u = p.map(q => q[0]), v = p.map(q => q[1]);
  return { left: Math.max(0, Math.min(...u)), right: Math.min(640, Math.max(...u)), top: Math.max(0, Math.min(...v)), bottom: Math.min(360, Math.max(...v)) };
}
/** A picture-sized mask, 1 wherever the ground spot under the pixel passes the test. */
const maskWhere = (test: (x: number, y: number) => boolean) => { const m = new Uint8Array(640 * 360); for (let v = 0; v < 360; v++) for (let u = 0; u < 640; u++) { const g = toGround(lens, u, v); if (g && test(...g)) m[v * 640 + u] = 1; } return m; };

describe('pixels to metres', () => {
  it('goes to the ground and back', () => {
    for (const [x, y] of [[6, 1], [15, -3], [40, 5]] as const) { const p = toPixel(lens, x, y)!, g = toGround(lens, ...p)!; expect(g[0]).toBeCloseTo(x, 4); expect(g[1]).toBeCloseTo(y, 4); }
    expect(toGround(lens, 320, 100)).toBeNull();
  });
  it.each([[20, 0], [30, 3.5], [16, -3.5], [9, 5]])('places a car at %d m ahead, %d m left', (x, y) => {
    const o = placeBox(lens, { ...boxAround(x, y, 4.5, 1.85, 1.5), kind: 'car', label: 'car', score: 0.9 })!;
    expect(Math.abs(o.x - x)).toBeLessThan(1); expect(Math.abs(o.y - y)).toBeLessThan(0.5);
  });
  it('tells a van from a truck by its real height', () => {
    const kind = (h: number) => placeBox(lens, { ...boxAround(22, 0, 6, 2.2, h), kind: 'truck', label: 'truck', score: 0.5 })!.kind;
    expect(kind(2.3)).toBe('van'); expect(kind(3.3)).toBe('truck');
  });
  it('finds four lane lines in a painted mask', () => {
    const lanes = lanesFrom(lens, maskWhere((_, y) => [5.25, 1.75, -1.75, -5.25].some(l => Math.abs(y - l) < 0.12)));
    const near = lanes.map(l => l.points[Math.floor(l.points.length / 2)][1]).sort((a, b) => a - b);
    expect(near.length).toBe(4); [-5.25, -1.75, 1.75, 5.25].forEach((y, i) => expect(near[i]).toBeCloseTo(y, 0));
  });
  it('reports an unnamed thing where free road stops', () => {
    // A barrier 18 m ahead across the left side hides the road behind it.
    const grid: Grid = groundGrid(lens, maskWhere((x, y) => Math.abs(y) < 5.25 && !(x > 18 && y > -1))), lanes = [5.25, -5.25].map(y => ({ points: [[4, y], [40, y]] as [number, number][], confidence: 1 }));
    const [o, ...rest] = blockedPatches(grid, lanes);
    expect(rest).toEqual([]); expect(o.kind).toBe('unknown'); expect(Math.abs(o.x - o.length / 2 - 18)).toBeLessThan(1); expect(o.width).toBeGreaterThan(4);
  });
});

describe('camera models', () => {
  it('keeps the surer of two boxes on one thing, and drops classes that do not belong on a street', () => {
    const rows = new Float32Array([100, 300, 200, 360, 0.8, 7, 102, 301, 201, 361, 0.4, 2, 10, 200, 60, 260, 0.9, 62, 300, 300, 320, 350, 0.1, 0]);
    expect(readBoxes(rows, lens, 0.25).map(b => [b.label, b.top])).toEqual([['truck', 160]]);
  });
  it('joins a person and a bicycle into one cyclist', () => {
    const rows = new Float32Array([300, 280, 330, 340, 0.7, 0, 298, 320, 332, 370, 0.5, 1, 400, 280, 420, 340, 0.6, 0]);
    expect(readBoxes(rows, lens, 0.25).map(b => [b.kind, b.top, b.bottom])).toEqual([['cyclist', 140, 230], ['person', 140, 200]]);
  });
  it('drive on what the networks say, and stop with a clear message without a camera', async () => {
    useRuntime(async () => [new Float32Array(1800)]);
    const s = setup('sample', { seeing: ['yolo'] }), camera = () => ({ ...lens, pixels: new Uint8ClampedArray(640 * 360 * 4) });
    const run = await new Sim({ scenario: 'truck', seed: 1, setup: s }, { camera }).finish();
    expect(run.outcome).toBe('hit');
    expect((await new Sim({ scenario: 'truck', seed: 1, setup: s }).finish()).error).toMatch(/camera/);
    useRuntime(null);
  });
});
