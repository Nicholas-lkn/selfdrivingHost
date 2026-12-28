import type { Care } from '../core/sim';
import type { Job, Result } from '../core/own';
import type { Options, Plan, Run, RunConfig, Setup, Stats, Thought, Tick } from '../core/types';

export type ToEngine =
  | { type: 'start'; run: number; config: RunConfig }
  /** The simulation may run up to this moment, and no further. */
  | { type: 'until'; run: number; time: number }
  | { type: 'swap'; run: number; setup: Setup }
  | { type: 'explain'; call: number; key: string; recording?: Run; index: number; change?: Options; care?: Care }
  | { type: 'headless'; call: number; config: RunConfig }
  | { type: 'network'; call: number; id: string; model: ArrayBuffer; wasm?: ArrayBuffer }
  | { type: 'python'; ask: number; result?: Result; error?: string };

/** What was added to a run since the last message. */
export interface Growth { ticks: Tick[]; thoughts: Thought[]; stats: Stats; setups: Run['setups']; outcome: Run['outcome']; hit: string | null; error: string | null;
  /** Milliseconds each network took lately on this computer. */
  speeds: Record<string, number> }
export type FromEngine =
  /** Own models run in a Python worker that belongs to the page. */
  | { type: 'python'; ask: number; job: Job }
  | { type: 'begun'; run: number; recording: Run }
  | { type: 'grew'; run: number; growth: Growth }
  | { type: 'answer'; call: number; plan?: Plan; recording?: Run; on?: string; error?: string };
