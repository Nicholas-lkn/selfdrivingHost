import { describe, expect, it } from 'vitest';
import { isMixed, missing, Sim } from '../src/core/sim';
import { drive, setup } from './helpers';

describe('swapping', () => {
  it('marks the run as mixed and uses the new model from then on', async () => {
    const sim = new Sim({ scenario: 'truck', seed: 1, setup: setup('sample') });
    for (let i = 0; i < 20; i++) await sim.step();
    expect(isMixed(sim.run)).toBe(false);
    sim.swap(setup('sample')); expect(isMixed(sim.run)).toBe(false);
    sim.swap(setup('rules')); const run = await sim.finish();
    expect(isMixed(run)).toBe(true);
    expect(run.setups[1].t).toBeCloseTo(1);
    expect(run.thoughts.filter(t => t.setup === 1).length).toBeGreaterThan(10);
  });
  it('says what a decider is missing', () => {
    expect(missing(setup('rules', { seeing: ['lidar'] }))).toEqual(['lanes']);
    expect(missing(setup('sample', { seeing: [] }))).toEqual(['objects']);
    expect(missing(setup('rules'))).toEqual([]);
  });
  it('still drives with nothing seen, and hits the truck', async () => {
    const r = await drive('truck', setup('sample', { seeing: [] }));
    expect(r.outcome).toBe('hit'); expect(r.stats.seenAt).toBeNull();
  });
});

describe('scoring', () => {
  it('splits reaction time into seeing and deciding', async () => {
    const s = (await drive('person', setup('sample', { seeDelay: 200, decideDelay: 100 }))).stats;
    expect(s.seenAt! - s.visibleAt!).toBeCloseTo(0.2); expect(s.respondedAt! - s.visibleAt!).toBeGreaterThanOrEqual(0.3 - 1e-9);
  });
  it('a crash reports what was hit and how fast', async () => {
    const r = await drive('truck', setup('sample', { seeing: [] }));
    expect(r.hit).toBe('truck'); expect(r.stats.closest).toBe(0); expect(r.stats.hitSpeed).toBeGreaterThan(0);
  });
  it('scores recognition: perfect sight gets everything, lidar finds things but cannot name them', async () => {
    const perfect = (await drive('mixed', setup('sample'))).stats.recognition!, lidar = (await drive('mixed', setup('sample', { seeing: ['lidar'] }))).stats.recognition!;
    expect(perfect.inView).toBeGreaterThan(50); expect(perfect.found).toBe(perfect.inView); expect(perfect.named / perfect.found).toBeGreaterThan(0.98); expect(perfect.invented).toBe(0);
    expect(lidar.found).toBeGreaterThan(lidar.inView / 2); expect(lidar.named).toBe(0);
  });
});
