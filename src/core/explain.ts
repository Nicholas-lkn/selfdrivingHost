/* Look at one recorded decision again, step by step. The recording keeps what the car
   saw, so the decider can be run over it once more and must reach the same plan. */
import { careOf, decideOnce, decidingModel, optionsFor } from './sim';
import type { Care } from './sim';
import type { Memory, Options, Plan, Run } from './types';

export class Explainer {
  private before: Memory = {};
  private index = -1;
  constructor(readonly run: Run) {}

  private setupAt(i: number) { return this.run.setups[this.run.thoughts[i].setup].setup; }
  private async decide(i: number, memory: Memory, change?: Options, care?: Care) {
    const t = this.run.thoughts[i], setup = this.setupAt(i), decider = decidingModel(setup.deciding, setup);
    if (!decider) throw new Error(`There is no deciding model called "${setup.deciding}".`);
    return decideOnce(decider, t.scene, t.pose, t.t, { ...optionsFor(decider, setup), ...change }, memory, this.run.config.seed, i, care ?? careOf(setup));
  }
  /** The full plan for one decision, with its stages. `change` tries other option values on the same moment. */
  async at(index: number, change?: Options, care?: Care): Promise<Plan> {
    if (this.index !== index) {
      // Deciders remember things between decisions, so replay the ones that led here.
      const memories: Record<string, Memory> = {}, id = this.setupAt(index).deciding;
      for (let i = 0; i < index; i++) if (this.setupAt(i).deciding === id) await this.decide(i, (memories[id] ??= {}));
      this.before = memories[id] ?? {}; this.index = index;
    }
    return this.decide(index, structuredClone(this.before), change, care);
  }
}
