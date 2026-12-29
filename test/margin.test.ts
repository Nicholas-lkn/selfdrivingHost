import { describe, expect, it } from 'vitest';
import { emergencyBrake } from '../src/core/brake';
import { drive } from '../src/core/drive';
import { imagine } from '../src/core/imagine';
import { makeRng } from '../src/core/math';
import { clearance, pad, slideTo } from '../src/core/road';
import { SEEING } from '../src/core/seeing';
import { CARE, Sim } from '../src/core/sim';
import type { Scene, SeenObject, Setup } from '../src/core/types';

const thing = (x: number, y: number, more: Partial<SeenObject> = {}): SeenObject => ({ kind: 'car', x, y, heading: 0, length: 4, width: 2, vx: 0, vy: 0, confidence: 1, ...more });
const setup = (deciding: string, more: Partial<Setup> = {}): Setup => ({ seeing: ['truth'], deciding, options: {}, seeDelay: 0, decideDelay: 0, ...CARE, ...more });
const go = (scenario: string, seed: number, s: Setup) => new Sim({ scenario, seed, setup: s }).finish();
const still = { speed: 8, steering: 0, time: 0, dt: 0.1, odometer: { x: 0, y: 0, heading: 0 } };

describe('safety margin', () => {
  it('grows things on every side', () => {
    const [o] = pad([thing(20, 0)], 0.5);
    expect(o).toMatchObject({ length: 5, width: 3, margin: 0.5 });
  });
  it('never closes in on a car that is already nearer than the margin', () => {
    const [o] = pad([thing(0, 2.3)], 1);
    expect(clearance(0, 0, 0, [{ kind: o.kind, x: o.x, y: o.y, len: o.length, wid: o.width, vx: 0, vy: 0 }])).toBeGreaterThan(0);
  });
  it.each(['sample', 'mppi', 'diffusion'])('%s passes a parked truck with that much space', async decider => {
    const near = await go('truck', 1, setup(decider, { margin: 0 })), far = await go('truck', 1, setup(decider, { margin: 0.8 }));
    expect(far.outcome).toBe('finished');
    expect(far.stats.closest).toBeGreaterThan(0.65);
    expect(far.stats.closest).toBeGreaterThanOrEqual(near.stats.closest - 0.05);
  });
});

describe('imagining a drive', () => {
  it('ends where the real car ends', () => {
    const ego = { x: 0, y: 0, heading: 0.1, speed: 8, steer: 0 }, path = slideTo(ego, 3.5, 14), car = { ...ego, accel: 0 };
    for (let i = 0; i < 20; i++) drive(car, path, 8, 0.1);
    const side = (y: number) => imagine(path, ego, 8, [{ kind: 'car', x: car.x, y, len: 0.1, wid: 0.1, vx: 0, vy: 0 }], 2).space;
    expect(side(car.y)).toBeLessThan(0);
    expect(side(car.y + 3)).toBeGreaterThan(1);
  });
});

describe('emergency brake', () => {
  const scene = (o: SeenObject[]): Scene => ({ objects: o, lanes: [], free_road: null }), plan = { path: [[0, 0], [60, 0]] as [number, number][], speed: 8 };
  it('stops for something in the way and leaves other plans alone', () => {
    expect(emergencyBrake(plan, scene([thing(11, 0)]), still)).toMatchObject({ speed: 0, braked: true });
    expect(emergencyBrake(plan, scene([thing(40, 0)]), still)).toBe(plan);
    expect(emergencyBrake(plan, scene([thing(11, 3.5)]), still)).toBe(plan);
  });
  it('stops a planner that ignores how people move', async () => {
    expect((await go('person', 1, setup('astar', { brake: false }))).outcome).toBe('hit');
    expect((await go('person', 1, setup('astar'))).outcome).toBe('finished');
  });
});

it('keeps a barrier apart from the parked car behind it', async () => {
  // Points along the front of a barrier, then along the side of a car just past its end.
  const points: [number, number][] = [];
  for (let y = 1; y > -5.2; y -= 0.4) points.push([15, y]);
  for (let x = 15.6; x < 20; x += 0.5) points.push([x, -5.8]);
  const seen = await SEEING.find(m => m.id === 'lidar')!.see({ time: 0, speed: 0, steering: 0, odometer: { x: 0, y: 0, heading: 0 }, lidar: { beams: 360, points: points.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])) } }, { beams: 360, minPoints: 2 }, {}, makeRng(1));
  expect(seen.objects!.length).toBeGreaterThan(1);
  expect(seen.objects!.some(o => o.width > 5 && o.length < 2)).toBe(true);
});
