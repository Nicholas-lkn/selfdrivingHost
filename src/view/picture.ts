/* The car's camera picture with the models' marks painted in, as a small image to keep with the run. */
import type { CameraImage, Marks } from '../core/types';
import { FREE, LANE, SEEN } from './colors';

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export async function paintPicture(image: CameraImage, marks: Marks[]): Promise<Blob> {
  const { width: w, height: h } = image, canvas = new OffscreenCanvas(w, h), x = canvas.getContext('2d')!, pixels = new Uint8ClampedArray(image.pixels);
  const tint = (mask: Uint8Array, color: string, amount: number) => { const c = rgb(color); for (let i = 0; i < mask.length; i++) if (mask[i]) for (let k = 0; k < 3; k++) pixels[i * 4 + k] += (c[k] - pixels[i * 4 + k]) * amount; };
  for (const m of marks) { if (m.free) tint(m.free, FREE, 0.45); if (m.paint) tint(m.paint, LANE, 0.95); }
  x.putImageData(new ImageData(pixels, w, h), 0, 0);
  x.font = '600 15px system-ui, sans-serif'; x.textBaseline = 'middle';
  for (const b of marks.flatMap(m => m.boxes ?? []).reverse()) {
    x.strokeStyle = x.fillStyle = SEEN[b.kind]; x.lineWidth = 3; x.strokeRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
    const text = `${b.label} ${Math.round(b.score * 100)}%`;
    // Far boxes are too small to carry a readable label.
    if (b.right - b.left < 26) continue;
    const wide = x.measureText(text).width + 8, left = Math.min(w - wide, Math.max(0, b.left - 1.5)), top = Math.max(0, b.top - 20);
    x.fillRect(left, top, wide, 20); x.fillStyle = '#23232C'; x.fillText(text, left + 4, top + 10.5);
  }
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
}
