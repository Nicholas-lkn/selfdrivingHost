import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// One self-contained page, so it can be opened or shared as a single file.
export default defineConfig({ plugins: [preact(), viteSingleFile()], build: { target: 'es2022', chunkSizeWarningLimit: 2000 } });
