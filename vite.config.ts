import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
// Relative paths, so the built page works from any folder on a web server.
export default defineConfig({ base: './', plugins: [preact()], worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 } });
