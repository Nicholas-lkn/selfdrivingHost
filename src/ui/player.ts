/* Plays a run: a live one that is still being simulated, or a saved one. */
import { isMixed, TICK } from '../core/sim';
import type { Run, RunConfig, Setup } from '../core/types';
import { engine } from '../engine/client';

/** How far the simulation may run ahead of what is on screen. Short, so swaps show quickly. */
const AHEAD = 0.4;

export class Player {
  run: Run | null = null;
  time = 0; playing = false; live = false;
  /** Simulated seconds per real second lately. */
  rate = 1;
  /** Milliseconds each network took lately on this computer. */
  speeds: Record<string, number> = {};
  private last = 0; private listeners = new Set<() => void>();
  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  changed() { this.listeners.forEach(f => f()); }

  get edge() { const t = this.run?.ticks; return t?.length ? t[t.length - 1].t : 0; }
  get over() { return !this.run || !!this.run.outcome || !!this.run.error; }
  get atEnd() { return this.over && this.time >= this.edge - 1e-6; }

  start(config: RunConfig) {
    this.live = true; this.playing = true; this.time = 0; this.rate = 1;
    engine.start(config, {
      begun: run => { this.run = run; this.changed(); },
      grew: g => {
        const run = this.run!; this.speeds = g.speeds;
        run.ticks.push(...g.ticks); run.thoughts.push(...g.thoughts);
        Object.assign(run, { stats: g.stats, setups: g.setups, outcome: g.outcome, hit: g.hit, error: g.error });
        if (g.outcome || g.error) this.changed();
      },
    });
    engine.until(AHEAD);
    this.changed();
  }
  open(run: Run) { this.run = run; this.live = false; this.time = 0; this.playing = true; this.rate = 1; this.changed(); }
  /** Swap models while driving. Only a live, unfinished run can take a swap. */
  swap(setup: Setup) {
    if (!this.live || this.over) return false;
    // The simulation can only carry on from its newest moment.
    if (this.time < this.edge - AHEAD * 1.5) this.time = this.edge;
    engine.swap(setup); this.changed();
    return true;
  }
  toggle() { if (this.atEnd) this.time = 0; this.playing = !this.playing || this.time === 0; this.changed(); }
  seek(t: number) { this.time = Math.min(this.edge, Math.max(0, t)); this.playing = false; this.changed(); }
  step(by: number) { this.seek(this.time + by * 2 * TICK); }

  /** Called once per drawn frame. */
  frame(now: number) {
    const real = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.run || !this.playing) return;
    const before = this.time;
    this.time = Math.min(this.edge, this.time + real);
    if (this.live && !this.over) engine.until(this.time + AHEAD);
    if (real > 0) this.rate += ((this.time - before) / real - this.rate) * 0.04;
    if (this.atEnd) { this.playing = false; this.changed(); }
  }
  get mixed() { return !!this.run && isMixed(this.run); }
}
export const player = new Player();
