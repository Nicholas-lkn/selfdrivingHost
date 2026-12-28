/* Python itself, ready to run models. Works in a browser worker and in tests. */
import { loadPyodide } from 'pyodide';
import type { PyodideAPI, PyodideConfig } from 'pyodide';
import type { Job, Result } from '../core/own';
import lab from './lab.py?raw';

export async function startPython(config: Partial<PyodideConfig> = {}): Promise<(job: Job) => Promise<Result>> {
  const py: PyodideAPI = await loadPyodide(config);
  const quiet = { messageCallback() {}, errorCallback() {} };
  await py.loadPackage('numpy', quiet);
  py.FS.writeFile('/home/pyodide/lab.py', lab);
  const run = py.pyimport('lab')._run;
  return async job => {
    const { first, second, state, ...rest } = job;
    // A file with a typing mistake cannot be read for imports. Running it reports the mistake.
    try { await py.loadPackagesFromImports(job.code, quiet); } catch { /* the import itself will say what is missing */ }
    const back = run(JSON.stringify(rest), first && py.toPy(first), second && py.toPy(second), state && py.toPy(state)), [answer, road, lines, kept] = back.toJs();
    back.destroy();
    return { answer: JSON.parse(answer), road, lines, state: kept };
  };
}
