/* Runs downloaded networks with ONNX Runtime Web, on the graphics card when there is one. */
import * as ort from 'onnxruntime-web/webgpu';
import { NETWORKS, useRuntime } from '../core/networks';

interface Loaded { session: ort.InferenceSession; on: 'graphics card' | 'processor' }
const loaded = new Map<string, Promise<Loaded>>();
/** Recent running time of each network on this computer, in milliseconds. */
export const speeds: Record<string, number> = {};
// Sessions share one runtime, and it can only do one thing at a time.
let turn: Promise<unknown> = Promise.resolve();
const alone = <T>(work: () => Promise<T>): Promise<T> => { const r = turn.then(work); turn = r.catch(() => {}); return r; };

export function addNetwork(id: string, model: ArrayBuffer, wasm?: ArrayBuffer) {
  if (wasm) { ort.env.wasm.wasmBinary = wasm; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'; }
  const open = alone(async (): Promise<Loaded> => {
    const bytes = new Uint8Array(model), { input } = NETWORKS.find(n => n.id === id)!, blank = new Float32Array(input.reduce((a, b) => a * b));
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    for (const on of ['graphics card', 'processor'] as const) {
      if (on === 'graphics card' && !(await gpu?.requestAdapter().catch(() => null))) continue;
      try {
        const session = await ort.InferenceSession.create(bytes, { executionProviders: [on === 'processor' ? 'wasm' : 'webgpu'] });
        // The first run prepares the graphics card and is slow, so do it now.
        await run(session, blank, input);
        return { session, on };
      } catch (e) { if (on === 'processor') throw e; }
    }
    throw new Error('This browser cannot run networks.');
  });
  loaded.set(id, open);
  open.catch(() => loaded.delete(id));
  return open.then(l => l.on);
}
async function run(session: ort.InferenceSession, input: Float32Array, shape: number[]) {
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, shape) });
  return session.outputNames.map(n => out[n].data as Float32Array);
}
useRuntime(async (id, input, shape) => {
  const l = await loaded.get(id);
  if (!l) throw new Error('This network has not been downloaded yet.');
  return alone(async () => {
    const began = performance.now(), out = await run(l.session, input, shape), ms = performance.now() - began;
    speeds[id] = speeds[id] === undefined ? ms : speeds[id] * 0.8 + ms * 0.2;
    return out;
  });
});
