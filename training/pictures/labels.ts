/* The site's own car camera, plus a second look where every object is one flat colour.
   Reading that second picture back says exactly which pixels show which object. */
import * as THREE from 'three';
import type { World } from '../../src/core/world';
import { CarCamera, LENS } from '../../src/view/camera';
import { KINDS } from './scenes';

/** One labelled object. `box` is [left, top, width, height] in pixels, as COCO writes it. */
export interface Label { kind: number; box: [number, number, number, number]; pixels: number; unclear: boolean }

const NOTHING = 255;
/** Smaller than this, and even a person could not name it. */
const LEAST_PIXELS = 30, LEAST_SIDE = 4;

/** Find each object's box in a picture of object numbers. */
export function boxesFrom(numbers: Uint8Array, width: number, height: number, kinds: number[]): Label[] {
  const seen = kinds.map(() => ({ left: width, top: height, right: -1, bottom: -1, pixels: 0 }));
  for (let v = 0, i = 0; v < height; v++) for (let u = 0; u < width; u++, i++) {
    const s = seen[numbers[i]];
    if (!s) continue;
    s.pixels++; s.left = Math.min(s.left, u); s.right = Math.max(s.right, u); s.top = Math.min(s.top, v); s.bottom = Math.max(s.bottom, v);
  }
  return seen.flatMap((s, i): Label[] => {
    if (!s.pixels) return [];
    const w = s.right - s.left + 1, h = s.bottom - s.top + 1;
    return [{ kind: kinds[i], box: [s.left, s.top, w, h], pixels: s.pixels, unclear: s.pixels < LEAST_PIXELS || Math.min(w, h) < LEAST_SIDE }];
  });
}

export class LabellingCamera extends CarCamera {
  private target = new THREE.WebGLRenderTarget(LENS.width, LENS.height);
  /** Label what the last call to `see` photographed. */
  label(world: World): Label[] {
    if (world.actors.length >= NOTHING) throw new Error('Too many objects for one picture.');
    const kept = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>(), flat = (n: number) => { const m = new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }); m.color.setRGB(n / 255, 0, 0, THREE.LinearSRGBColorSpace); return m; };
    const paint = (o: THREE.Object3D, m: THREE.Material) => o.traverse(q => { if (q instanceof THREE.Mesh) { kept.set(q, q.material); q.material = m; } });
    const shadows = this.renderer.shadowMap.enabled, made = [flat(NOTHING), ...world.actors.map((_, i) => flat(i))];
    // The sky comes first in the scene and must stay visible from the inside.
    made[0].side = THREE.DoubleSide;
    for (const o of this.scene.children) if (o !== this.actors) paint(o, made[0]);
    this.actors.children.forEach((o, i) => paint(o, made[i + 1]));
    this.renderer.shadowMap.enabled = false; this.renderer.setRenderTarget(this.target); this.renderer.render(this.scene, this.eye);
    const { width: w, height: h } = LENS, up = new Uint8Array(w * h * 4), numbers = new Uint8Array(w * h);
    this.renderer.readRenderTargetPixels(this.target, 0, 0, w, h, up);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) numbers[v * w + u] = up[((h - 1 - v) * w + u) * 4];
    this.renderer.setRenderTarget(null); this.renderer.shadowMap.enabled = shadows;
    kept.forEach((m, o) => { o.material = m; }); made.forEach(m => m.dispose());
    return boxesFrom(numbers, w, h, world.actors.map(a => KINDS.indexOf(a.kind as (typeof KINDS)[number])));
  }
}
