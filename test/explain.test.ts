import { describe, expect, it } from 'vitest';
import { Explainer } from '../src/core/explain';
import { Sim, slim } from '../src/core/sim';
import { setup } from './helpers';

describe('explaining a decision', () => {
  for (const id of ['rules', 'mppi', 'imitate', 'diffusion']) it(`${id}: working it out again gives the recorded plan`, async () => {
    const sim = new Sim({ scenario: 'traffic', seed: 3, setup: setup(id, { margin: 0.5, brake: true }) });
    for (let i = 0; i < 40; i++) await sim.step();
    sim.swap(setup('sample')); for (let i = 0; i < 20; i++) await sim.step();
    sim.swap(setup(id)); for (let i = 0; i < 20; i++) await sim.step();
    const explainer = new Explainer(sim.run);
    for (const i of [19, 39, 12]) { const plan = await explainer.at(i); expect(plan.stages!.length).toBeGreaterThan(1); expect(slim(plan)).toEqual(sim.run.thoughts[i].plan); }
  });
});
