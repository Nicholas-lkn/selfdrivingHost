import { defineConfig } from 'vite';
// Relative paths, so the built page works from any folder on a web server.
export default defineConfig({ base: './', optimizeDeps: { exclude: ['pyodide'] }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 } });
