import { Sim } from '../src/core/sim';
import type { Setup } from '../src/core/types';

export const setup = (deciding: string, more: Partial<Setup> = {}): Setup => ({ seeing: ['truth'], deciding, options: {}, seeDelay: 0, decideDelay: 0, ...more });
export const drive = (scenario: string, s: Setup, seed = 1) => new Sim({ scenario, seed, setup: s }).finish();
