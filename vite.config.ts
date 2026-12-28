import { readFile } from 'node:fs/promises';
import { format } from 'prettier';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** `import text from './file.ts?readable'` gives a source file as text, laid out for reading. */
const readable: Plugin = {
  name: 'readable-source', enforce: 'pre',
  async load(id) {
    const [file, query] = id.split('?');
    if (query !== 'readable') return null;
    this.addWatchFile(file);
    const text = await format(await readFile(file, 'utf8'), { parser: 'typescript', printWidth: 84, singleQuote: true });
    return { code: `export default ${JSON.stringify(text)};`, moduleType: 'js' };
  },
};
// Relative paths, so the built page works from any folder on a web server.
export default defineConfig({ base: './', plugins: [readable], optimizeDeps: { exclude: ['pyodide'] }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 } });
