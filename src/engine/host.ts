/* Runs simulations on request. Used inside the worker, or on the page if workers are blocked. */
import { Explainer } from '../core/explain';
import { usePython } from '../core/own';
import type { Result } from '../core/own';
import { Sim } from '../core/sim';
import type { SimHooks } from '../core/sim';
import { CarCamera } from '../view/camera';
import { paintPicture } from '../view/picture';
import { addNetwork, speeds } from './networks';
import type { FromEngine, ToEngine } from './protocol';

let camera: CarCamera | null = null;
const hooks: SimHooks = { camera: world => (camera ??= new CarCamera()).see(world), picture: paintPicture };
const breathe = () => new Promise<void>(r => setTimeout(r, 0));

export function createHost(send: (m: FromEngine) => void) {
  let live: { id: number; sim: Sim; until: number; busy: boolean } | null = null;
  let explaining: { key: string; explainer: Explainer } | null = null;
  // Explain calls share one memory of the run, so they must not overlap.
  let queue: Promise<unknown> = Promise.resolve();
  const asked = new Map<number, { resolve(r: Result): void; reject(e: Error): void }>();
  let asks = 0;
  usePython(job => new Promise((resolve, reject) => { asked.set(++asks, { resolve, reject }); send({ type: 'python', ask: asks, job }); }));

  async function advance() {
    const me = live;
    if (!me || me.busy) return;
    me.busy = true;
    while (live === me && !me.sim.done && me.sim.world.time < me.until) {
      const { run } = me.sim, ticks = run.ticks.length, thoughts = run.thoughts.length, began = performance.now();
      while (!me.sim.done && me.sim.world.time < me.until && performance.now() - began < 25) await me.sim.step();
      if (live !== me) break;
      send({ type: 'grew', run: me.id, growth: { ticks: run.ticks.slice(ticks), thoughts: run.thoughts.slice(thoughts), stats: { ...run.stats }, setups: run.setups, outcome: run.outcome, hit: run.hit, error: run.error, speeds: { ...speeds } } });
      await breathe();
    }
    me.busy = false;
  }

  return (m: ToEngine) => {
    if (m.type === 'start') {
      const sim = new Sim(m.config, hooks);
      live = { id: m.run, sim, until: 0, busy: false };
      send({ type: 'begun', run: m.run, recording: structuredClone(sim.run) });
    } else if (m.type === 'until') {
      if (live?.id === m.run) { live.until = m.time; void advance(); }
    } else if (m.type === 'swap') {
      if (live?.id === m.run) live.sim.swap(m.setup);
    } else if (m.type === 'python') {
      const a = asked.get(m.ask); asked.delete(m.ask);
      if (m.result) a?.resolve(m.result); else a?.reject(new Error(m.error));
    } else if (m.type === 'network') {
      addNetwork(m.id, m.model, m.wasm).then(on => send({ type: 'answer', call: m.call, on }), e => send({ type: 'answer', call: m.call, error: String(e instanceof Error ? e.message : e) }));
    } else {
      const work = async () => {
        if (m.type === 'headless') return { recording: await new Sim(m.config, hooks).finish() };
        if (explaining?.key !== m.key) {
          if (!m.recording) throw new Error('That run is no longer loaded.');
          explaining = { key: m.key, explainer: new Explainer(m.recording) };
        }
        return { plan: await explaining.explainer.at(m.index, m.change, m.care) };
      };
      queue = queue.then(work).then(r => send({ type: 'answer', call: m.call, ...r }), e => send({ type: 'answer', call: m.call, error: e instanceof Error ? e.message : String(e) }));
    }
  };
}
