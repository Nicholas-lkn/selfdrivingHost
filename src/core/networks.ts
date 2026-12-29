/* Networks the seeing models can call. The core only knows how to ask; the engine plugs in
   the real runtime, and tests can plug in anything. */
export interface Network { id: string; file: string; megabytes: number; input: [number, number, number, number] }
export const NETWORKS: Network[] = [
  { id: 'yolov10n', file: 'yolov10n.onnx', megabytes: 9.4, input: [1, 3, 640, 640] },
  { id: 'twinlitenet', file: 'twinlitenet.onnx', megabytes: 1.8, input: [1, 3, 360, 640] },
  { id: 'endtoend', file: 'endtoend.onnx', megabytes: 8, input: [1, 8, 112, 320] },
];
export type RunNetwork = (id: string, input: Float32Array, shape: number[]) => Promise<Float32Array[]>;
let runtime: RunNetwork | null = null;
export const useRuntime = (r: RunNetwork | null) => { runtime = r; };
export const runNetwork: RunNetwork = (id, input, shape) => { if (!runtime) throw new Error('Camera models only run in the browser.'); return runtime(id, input, shape); };
