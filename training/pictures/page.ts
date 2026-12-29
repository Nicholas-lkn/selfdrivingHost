/* Runs in the browser, because the pictures are drawn on the graphics card. */
import { LabellingCamera } from './labels';
import type { Label } from './labels';
import { streetFor } from './scenes';

export interface Picture { jpeg: string; labels: Label[] }
const camera = new LabellingCamera();
async function photograph(seed: number): Promise<Picture> {
  const world = streetFor(seed); camera.see(world);
  const bytes = new Uint8Array(await (await camera.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
  let text = ''; for (const b of bytes) text += String.fromCharCode(b);
  return { jpeg: btoa(text), labels: camera.label(world) };
}
Object.assign(window, { photograph });
