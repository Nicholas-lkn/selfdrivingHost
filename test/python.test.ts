/* Own models, run with the same Python the browser uses. */
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { Explainer } from '../src/core/explain';
import { makeRng } from '../src/core/math';
import { checkCode, ownSeeing, packagesIn, usePython } from '../src/core/own';
import type { Job } from '../src/core/own';
import { slideTo } from '../src/core/road';
import { defaults } from '../src/core/sim';
import type { OwnModel } from '../src/core/types';
import { startPython } from '../src/python/runner';
import { STARTERS } from '../src/python/starters';
import { drive, setup } from './helpers';

const wheels = fileURLToPath(new URL('../public/python/', import.meta.url));
let python: Awaited<ReturnType<typeof startPython>>;
beforeAll(async () => { python = await startPython({ packageCacheDir: wheels, packageBaseUrl: wheels }); usePython(python); }, 60_000);

const own = async (kind: OwnModel['kind'], code: string): Promise<OwnModel> => ({ id: 'mine:a', name: 'mine.py', kind, code, options: await checkCode('mine.py', kind, code) });
const deciding = async (code: string) => setup('mine:a', { own: { 'mine:a': await own('deciding', code) } });
const starter = (name: string) => STARTERS.find(s => s.name === name)!.code;
const decider = (body: string) => `from lab import *\ndef decide(seen, car, options):\n    ${body}`;

describe('Python models', () => {
  it('drives past the truck, the same way every time', async () => {
    const s = await deciding(starter('Score many paths')), a = await drive('truck', s), b = await drive('truck', s);
    expect([a.error, a.outcome]).toEqual([null, 'finished']);
    expect(b.ticks).toEqual(a.ticks);
    expect(a.thoughts[5].plan.candidates!.length).toBeGreaterThan(10);
  }, 60_000);
  it('remembers within a run, and explains a moment exactly as it was', async () => {
    const run = await drive('truck', await deciding(starter('Follow rules')));
    expect([run.error, run.outcome]).toEqual([null, 'finished']);
    const at = 40, plan = await new Explainer(run).at(at);
    expect(plan.path).toEqual(run.thoughts[at].plan.path);
  }, 60_000);
  it('sees with lidar in Python', async () => {
    const run = await drive('truck', setup('sample', { seeing: ['mine:a'], own: { 'mine:a': await own('seeing', starter('Group lidar points')) } }));
    expect([run.error, run.outcome]).toEqual([null, 'finished']);
  }, 60_000);
  it('turns OPTIONS into sliders', async () => {
    expect((await own('deciding', starter('Score many paths'))).options.map(o => [o.label, o.min, o.max, o.value])).toEqual([['Care', 0, 10, 4], ['Pace', 2, 10, 8]]);
  });
  it('slides sideways like the built-in planners', async () => {
    const r = await python({ type: 'run', kind: 'deciding', code: decider('return slide_to(car, 3.5, 16), 8'), seed: 1, options: {}, input: { seen: { objects: [], lanes: [], free_road: null }, car: { speed: 8, road_y: 0.4, road_heading: 0 } } } as Job);
    r.answer.path.forEach(([x, y]: number[], i: number) => { const p = slideTo({ x: 0, y: 0.4, heading: 0, speed: 8, steer: 0 }, 3.5, 16)[i]; expect(x).toBeCloseTo(p[0]); expect(y + 0.4).toBeCloseTo(p[1]); });
  });
  it.each([
    ['a crash in the code', 'return nothing, 8', /line 3: NameError.*nothing/],
    ['a missing speed', 'return slide_to(car, 0)', /a path and a speed/],
    ['a speed that is not a number', 'return slide_to(car, 0), float("nan")', /The speed is nan/],
    ['a bad path', 'return [1, 2], 8', /at least two \(x, y\) points/],
  ])('says what is wrong: %s', async (_, body, message) => {
    expect((await drive('truck', await deciding(decider(body)))).error).toMatch(message);
  });
  it('names the line of a typing mistake', async () => {
    await expect(checkCode('mine.py', 'deciding', 'x = 1\ndef decide(:\n')).rejects.toMatchObject({ line: 2 });
    await expect(checkCode('mine.py', 'deciding', 'x = 1')).rejects.toThrow('needs a function called decide');
  });
  it('finds a coloured box on grey road with OpenCV, and says what it provides', async () => {
    const pixels = new Uint8ClampedArray(640 * 360 * 4).fill(120);
    for (let v = 215; v < 260; v++) for (let u = 290; u < 350; u++) pixels.set([240, 120, 10, 255], (v * 640 + u) * 4);
    const model = ownSeeing(await own('seeing', starter('Find by colour, with OpenCV'))), camera = { width: 640, height: 360, focal: 420, mountHeight: 1.45, mountForward: 0.6, pitch: 0.02, pixels };
    const seen = await model.see({ time: 0, speed: 8, steering: 0, odometer: { x: 0, y: 0, heading: 0 }, camera }, defaults(model), {}, makeRng(1));
    expect(model.provides).toEqual(['objects', 'free_road']); expect(model.sensors).toEqual(['camera']);
    expect(seen.objects!.length).toBe(1); expect(Math.abs(seen.objects![0].y)).toBeLessThan(0.3); expect(seen.objects![0].x).toBeGreaterThan(3);
    expect(seen.free_road!.data.some(v => v)).toBe(true);
  }, 30_000);
  it('knows which packages a file asks for', () => {
    expect(packagesIn('import numpy as np, cv2\nfrom scipy.ndimage import label\n# import torch')).toEqual(['numpy', 'cv2', 'scipy']);
  });
});
