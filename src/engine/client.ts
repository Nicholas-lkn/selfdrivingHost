/* The page's side of the engine. */
import EngineWorker from './worker?worker&inline';
import { createHost } from './host';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { NETWORKS } from '../core/networks';
import type { FromEngine, Growth, ToEngine } from './protocol';
import type { Options, Plan, Run, RunConfig, Setup } from '../core/types';

type Listener = { begun(run: Run): void; grew(growth: Growth): void };

export class Engine {
  private send: (m: ToEngine) => void;
  private live = 0; private calls = 0; private keyOf = new WeakMap<Run, string>(); private loaded = '';
  private listener: Listener | null = null;
  private pending = new Map<number, { resolve(v: any): void; reject(e: Error): void }>();

  constructor() {
    const onPage = () => { const host = createHost(m => queueMicrotask(() => this.receive(structuredClone(m)))); return (m: ToEngine) => host(structuredClone(m)); };
    try {
      const worker = new EngineWorker(), sent: ToEngine[] = [];
      let alive = false;
      worker.onmessage = (e: MessageEvent<FromEngine>) => { alive = true; this.receive(e.data); };
      // If the worker never starts, do the same work on the page instead.
      worker.onerror = () => { if (alive) return; alive = true; worker.terminate(); this.send = onPage(); sent.forEach(this.send); };
      this.send = m => { if (!alive) sent.push(m); worker.postMessage(m); };
    } catch { this.send = onPage(); }
  }
  private receive(m: FromEngine) {
    if (m.type === 'answer') {
      const p = this.pending.get(m.call); this.pending.delete(m.call);
      if (m.error) p?.reject(new Error(m.error)); else p?.resolve(m);
    } else if (m.run === this.live) { if (m.type === 'begun') this.listener?.begun(m.recording); else this.listener?.grew(m.growth); }
  }
  start(config: RunConfig, listener: Listener) { this.listener = listener; this.send({ type: 'start', run: ++this.live, config }); }
  until(time: number) { this.send({ type: 'until', run: this.live, time }); }
  swap(setup: Setup) { this.send({ type: 'swap', run: this.live, setup }); }

  private call(m: any): Promise<any> { const call = ++this.calls; return new Promise((resolve, reject) => { this.pending.set(call, { resolve, reject }); this.send({ ...m, call }); }); }
  /** Run a whole drive at full speed without showing it. */
  async headless(config: RunConfig): Promise<Run> { return (await this.call({ type: 'headless', config })).recording; }
  async explain(run: Run, index: number, change?: Options): Promise<Plan> {
    // A run that is still growing gets a new key as it gets longer.
    const key = (this.keyOf.get(run)?.split('/')[0] ?? String(Math.random())) + '/' + run.thoughts.length;
    this.keyOf.set(run, key);
    const fresh = key !== this.loaded; this.loaded = key;
    return (await this.call({ type: 'explain', key, recording: fresh ? run : undefined, index, change })).plan;
  }

  private networks = new Map<string, Promise<string>>(); private wasm: Promise<ArrayBuffer> | null = null; private given = false;
  /** Download a network and get it ready. Says whether it runs on the graphics card or the processor. */
  network(id: string, progress: (share: number) => void): Promise<string> {
    const known = this.networks.get(id);
    if (known) return known;
    const { file, megabytes } = NETWORKS.find(n => n.id === id)!, first = !this.wasm, total = (megabytes + (first ? 28.7 : 0)) * 1e6;
    let got = 0; const count = (n: number) => progress(Math.min(1, (got += n) / total));
    const job = (async () => {
      this.wasm ??= download(wasmUrl, count);
      const [model, wasm] = await Promise.all([download(new URL('models/' + file, document.baseURI).href, count), this.wasm]);
      return (await this.call({ type: 'network', id, model, wasm: this.given ? undefined : (this.given = true, wasm) })).on;
    })();
    this.networks.set(id, job);
    job.catch(() => { this.networks.delete(id); if (!this.given) this.wasm = null; });
    return job;
  }
}
async function download(url: string, count: (bytes: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url).catch(() => null);
  if (!r?.ok || !r.body) throw new Error('The network could not be downloaded. Check the connection and try again.');
  const parts: Uint8Array[] = [], reader = r.body.getReader();
  let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length; count(value.length); }
  const all = new Uint8Array(size); let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}
export const engine = new Engine();
