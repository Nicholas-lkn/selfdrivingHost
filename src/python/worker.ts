/* Runs someone's Python away from the page and the simulation, so a loop that never ends can be stopped. */
import createPyodideModule from 'pyodide/pyodide.asm.mjs';
import { version } from 'pyodide';
import lockFile from 'pyodide/pyodide-lock.json?raw';
import type { Job, Result } from '../core/own';
import type { FromPython, ToPython } from './protocol';
import { startPython } from './runner';

const files = new Map<string, ArrayBuffer>(), send = (m: FromPython) => postMessage(m), text = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Extra packages the site does not carry itself come from Python's own download site. */
const MORE = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;
// Python asks for its parts by address. The page has downloaded most of them already.
const online = self.fetch.bind(self);
self.fetch = async (what, init) => {
  const url = String(what instanceof Request ? what.url : what), name = url.split('/').pop()!, have = files.get(name);
  if (!have) return online(what, init);
  return new Response(have, { headers: { 'Content-Type': name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } });
};
let python: Promise<(job: Job) => Promise<Result>> | null = null;
let turn: Promise<unknown> = Promise.resolve();
onmessage = ({ data: m }: MessageEvent<ToPython>) => {
  if (m.type === 'files') {
    for (const [name, bytes] of Object.entries(m.files)) files.set(name, bytes);
    if (!python) (python = startPython({ createPyodideModule, indexURL: MORE, lockFileContents: lockFile, packageBaseUrl: MORE } as never)).then(() => send({ type: 'ready' }), e => send({ type: 'failed', error: text(e) }));
    return;
  }
  // One at a time: a run and an explanation may both be asking.
  turn = turn.then(async () => { const run = await python!; send({ type: 'done', call: m.call, result: await run(m.job) }); }).catch(e => send({ type: 'failed', call: m.call, error: text(e) }));
};
