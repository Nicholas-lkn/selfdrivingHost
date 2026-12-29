/* The page's side of Python: download it once, start it when needed, stop it when it hangs. */
import { packagesIn, usePython } from '../core/own';
import type { Job, Result } from '../core/own';
import { download } from '../engine/download';
import type { FromPython, ToPython } from './protocol';
import coreUrl from 'pyodide/pyodide.asm.wasm?url';
import libraryUrl from 'pyodide/python_stdlib.zip?url';

const NUMPY = 'numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl', OPENCV = 'opencv_python-4.11.0.86-cp314-cp314-pyemscripten_2026_0_wasm32.whl';
const FILES: { name: string; url: string; megabytes: number; when(code: string): boolean }[] = [
  { name: 'pyodide.asm.wasm', url: coreUrl, megabytes: 9.6, when: () => true },
  { name: 'python_stdlib.zip', url: libraryUrl, megabytes: 2.5, when: () => true },
  { name: NUMPY, url: 'python/' + NUMPY, megabytes: 3, when: () => true },
  { name: OPENCV, url: 'python/' + OPENCV, megabytes: 10.7, when: code => packagesIn(code).includes('cv2') },
];
/** Longest one call may take. A car that thinks this long is stuck in a loop. */
const LIMIT = 10_000;
const have = new Map<string, Promise<ArrayBuffer>>();
let worker: Worker | null = null, up: Promise<void> | null = null, calls = 0, given = new Set<string>();
const pending = new Map<number, { resolve(r: Result): void; reject(e: Error): void }>();
/** What the code printed most recently. */
export let printed = '';

function stop(why: string) {
  worker?.terminate(); worker = null; up = null; given = new Set();
  const all = [...pending.values()]; pending.clear();
  all.forEach(p => p.reject(new Error(why)));
}
/** Get Python ready for some code: the first time downloads about 15 MB, and OpenCV adds 11. */
export async function preparePython(code: string, progress: (share: number) => void = () => {}): Promise<void> {
  const need = FILES.filter(f => f.when(code)), missing = need.filter(f => !have.has(f.name)), total = missing.reduce((s, f) => s + f.megabytes, 0) * 1e6;
  let got = 0;
  for (const f of missing) { const job = download(new URL(f.url, document.baseURI).href, n => progress(Math.min(1, (got += n) / total))); have.set(f.name, job); job.catch(() => have.delete(f.name)); }
  const files = Object.fromEntries(await Promise.all(need.map(async f => [f.name, await have.get(f.name)!] as const)));
  if (!worker) {
    const { default: PythonWorker } = await import('./worker?worker&inline');
    if (!worker) {
      const me = (worker = new PythonWorker());
      up = new Promise((ok, no) => {
        me.onerror = e => { no(new Error('Python could not start in this browser. ' + (e.message ?? ''))); if (worker === me) stop('Python stopped working. Press Restart to try again.'); };
        me.onmessage = ({ data: m }: MessageEvent<FromPython>) => {
          if (m.type === 'ready') return ok();
          if (m.type === 'failed' && m.call === undefined) { no(new Error('Python could not start. ' + m.error)); return; }
          const p = pending.get(m.call!); pending.delete(m.call!);
          if (m.type === 'done') { printed = m.result.answer.printed ?? ''; p?.resolve(m.result); } else p?.reject(new Error(m.error));
        };
      });
    }
  }
  const fresh = Object.fromEntries(Object.entries(files).filter(([n]) => !given.has(n)));
  if (Object.keys(fresh).length) { Object.keys(fresh).forEach(n => given.add(n)); worker!.postMessage({ type: 'files', files: fresh } satisfies ToPython); }
  return up!;
}
export async function runInPython(job: Job): Promise<Result> {
  await preparePython(job.code);
  const call = ++calls;
  return new Promise((resolve, reject) => {
    // Extra packages may still be downloading during a check, so it gets longer.
    const timer = setTimeout(() => stop(`Your code ran for more than ${LIMIT / 1000} seconds, so it was stopped. Look for a loop that never ends.`), job.type === 'check' ? 6 * LIMIT : LIMIT);
    const end = <T,>(f: (v: T) => void) => (v: T) => { clearTimeout(timer); f(v); };
    pending.set(call, { resolve: end(resolve), reject: end(reject) });
    worker!.postMessage({ type: 'job', call, job } satisfies ToPython);
  });
}
// The page itself only checks files. Drives ask from the engine's worker.
usePython(runInPython);
