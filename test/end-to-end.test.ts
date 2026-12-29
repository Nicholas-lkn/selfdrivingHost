import { afterEach, expect, it } from 'vitest';
import { decideWith, PILOT_DECIDES, PILOT_SEES, readPlans, readRoad, seeWith, smaller } from '../src/core/end-to-end';
import { Explainer } from '../src/core/explain';
import { makeRng } from '../src/core/math';
import { useRuntime } from '../src/core/networks';
import { defaults, missing, networksFor, Sim } from '../src/core/sim';
import type { CameraImage, Scene } from '../src/core/types';
import { setup } from './helpers';

const image = (fill = 100): CameraImage => ({ width: 640, height: 360, pixels: new Uint8ClampedArray(640 * 360 * 4).fill(fill), focal: 417, mountHeight: 1.5, mountForward: 1.4, pitch: 0.04 });
/** Stands in for the network: `answers` are [share, metres to the left, speed], and the other paths get nothing. */
const pretend = (...answers: [number, number, number][]) => {
  const shares = new Float32Array(20), rows = new Float32Array(220);
  answers.forEach(([share, left, speed], k) => { shares[k] = share; rows.fill(left, k * 11, k * 11 + 10); rows[k * 11 + 10] = speed; });
  return [shares, rows, new Float32Array(768).fill(1)];
};
const car = { speed: 8, steering: 0, odometer: { x: 0, y: 0, heading: 0 }, time: 0, dt: 0.1 }, options = defaults(PILOT_DECIDES);
const scene = (...a: Parameters<typeof pretend>): Scene => { const [s, r] = pretend(...a); return { objects: [], lanes: [], free_road: null, plans: readPlans(s, r) }; };
const pilot = setup('pilot', { seeing: ['pilot'], margin: 0.5, brake: true });
afterEach(() => useRuntime(null));

it('halves the lower part of the picture', () => {
  const im = image(0);
  // One white dot, two pixels square, 10 across and 5 down in the small picture.
  for (const [u, v] of [[20, 138], [21, 138], [20, 139], [21, 139]]) im.pixels[(v * 640 + u) * 4 + 1] = 255;
  const s = smaller(im);
  expect(s.length).toBe(3 * 112 * 320);
  expect([...s].flatMap((v, i) => (v > 0 ? [i] : []))).toEqual([112 * 320 + 5 * 320 + 10]);
});
it('spreads the patches of free road over the map', () => {
  const road = new Float32Array(768); road[3 * 32 + 7] = 0.9;
  const g = readRoad(road);
  expect([...g.data].flatMap((v, i) => (v ? [[Math.floor(i / g.ny), i % g.ny]] : []))).toEqual([[12, 7], [13, 7], [14, 7], [15, 7]]);
});
it('shows the network what the street looked like 0.3 s ago', async () => {
  const older: number[] = [], memory = {};
  useRuntime(async (_, input) => { older.push(Math.round((input[3 * 112 * 320] + 0.5) * 255)); return pretend([1, 0, 8]); });
  for (const v of [10, 20, 30, 40, 50]) await PILOT_SEES.see({ time: 0, speed: 8, steering: 0, odometer: car.odometer, camera: image(v) }, {}, memory, makeRng(1));
  expect(older).toEqual([10, 20, 30, 10, 20]);
});
it('drives the likeliest path', async () => {
  const p = await PILOT_DECIDES.decide(scene([0.6, 3, 8], [0.4, -3, 8]), car, options, {}, makeRng(1));
  expect(p.path[5]).toEqual([16, 3]); expect(p.speed).toBe(8); expect(p.reason).toContain('Going left');
});
it('stops once enough of the vote is for stopping, even when no single stop is likeliest', async () => {
  const seen = scene([0.4, 0, 8], [0.3, 0, 0], [0.3, 1, 0.5]);
  expect((await PILOT_DECIDES.decide(seen, car, options, {}, makeRng(1))).speed).toBeLessThan(1);
  expect((await PILOT_DECIDES.decide(seen, car, { ...options, stop: 0.8 }, {}, makeRng(1))).speed).toBe(8);
});
it('sticks with the side it started on, unless told not to', async () => {
  const twice = async (steady: number) => {
    const mem = {}, o = { ...options, steady };
    await PILOT_DECIDES.decide(scene([0.55, 3, 8], [0.45, -3, 8]), car, o, mem, makeRng(1));
    return (await PILOT_DECIDES.decide(scene([0.45, 3, 8], [0.55, -3, 8]), car, o, mem, makeRng(1))).path[5][1];
  };
  expect(await twice(0)).toBe(-3); expect(await twice(1)).toBe(3);
});
it('takes both slots, and gives both back', () => {
  const start = setup('sample', { seeing: ['lidar'] }), before = { seeing: ['lidar'], deciding: 'sample' }, on = decideWith(start, 'pilot', before);
  expect(on).toMatchObject({ seeing: ['pilot'], deciding: 'pilot' });
  expect(missing(on)).toEqual([]); expect(networksFor(on)).toEqual(['endtoend']);
  expect(decideWith(on, 'rules', before)).toMatchObject({ seeing: ['lidar'], deciding: 'rules' });
  expect(seeWith(start, ['lidar', 'pilot'], before)).toMatchObject({ seeing: ['pilot'], deciding: 'pilot' });
  expect(seeWith(on, [], before)).toMatchObject(before);
  // More eyes may join it, for the emergency brake.
  expect(seeWith(on, ['lidar', 'pilot'], before)).toMatchObject({ seeing: ['lidar', 'pilot'], deciding: 'pilot' });
});
it('records its paths, so a decision can be explained without the network', async () => {
  useRuntime(async () => pretend([0.7, 0, 8], [0.3, 2, 6]));
  const run = await new Sim({ scenario: 'truck', seed: 1, setup: pilot }, { camera: () => image() }).finish();
  expect(run.error).toBeNull(); expect(run.outcome).toBe('hit');
  useRuntime(null);
  const again = await new Explainer(run).at(12);
  expect(again.speed).toBe(run.thoughts[12].plan.speed); expect(again.reason).toBe(run.thoughts[12].plan.reason);
  expect(again.stages).toHaveLength(4);
});
it.each(['lidar', 'truth'])('lets the emergency brake step in when %s is on as well', async extra => {
  useRuntime(async () => pretend([1, 0, 8]));
  const run = await new Sim({ scenario: 'truck', seed: 1, setup: { ...pilot, seeing: [extra, 'pilot'] } }, { camera: () => image() }).finish();
  expect(run.outcome).toBe('stuck');
});
