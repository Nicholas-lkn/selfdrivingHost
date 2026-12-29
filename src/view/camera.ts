/* The car's camera: renders what is in front of the car into pixels for a network. */
import * as THREE from 'three';
import type { World } from '../core/world';
import type { CameraImage } from '../core/types';
import { daylight, lifelikeActor, lifelikeStreet, stride } from './lifelike';

/** Where the camera sits and how wide it looks. Networks need this to turn pixels into metres. */
export const LENS = { width: 640, height: 360, wide: 75, mountHeight: 1.5, mountForward: 1.4, pitch: 2.5 };
export const FOCAL = LENS.width / 2 / Math.tan((LENS.wide / 2) * (Math.PI / 180));

export class CarCamera {
  readonly canvas = new OffscreenCanvas(LENS.width, LENS.height);
  protected renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
  protected scene = new THREE.Scene();
  protected eye = new THREE.PerspectiveCamera((2 * Math.atan(LENS.height / 2 / FOCAL) * 180) / Math.PI, LENS.width / LENS.height, 0.3, 300);
  private sun = new THREE.DirectionalLight('#FFF3DC', 2.6);
  private world: World | null = null; protected actors = new THREE.Group(); private sky: THREE.Object3D;
  constructor() {
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.8;
    const sky = daylight(), dome = new THREE.Scene(); dome.add(sky);
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(dome, 0, 1, 500).texture; this.scene.environmentIntensity = 0.75;
    this.scene.fog = new THREE.Fog('#C4CED6', 90, 330);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 5, far: 140 });
    this.eye.up.set(0, 0, 1);
    this.sky = sky; this.scene.add(sky, this.sun, this.sun.target, lifelikeStreet(), this.actors);
  }
  /** Drop the last street's objects, and free the graphics memory they held. */
  private forget() {
    this.actors.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); }
    });
    this.actors.clear();
  }
  see(world: World): CameraImage {
    if (world !== this.world) { this.world = world; this.forget(); for (const a of world.actors) this.actors.add(lifelikeActor(a)); }
    world.actors.forEach((a, i) => { const m = this.actors.children[i]; m.position.set(a.x, a.y, 0); if (a.kind === 'person') { m.rotation.z = (a.vy || -a.y) > 0 ? Math.PI / 2 : -Math.PI / 2; stride(m, a.vy ? world.time * 9 : 0); } });
    const e = world.car, c = Math.cos(e.heading), s = Math.sin(e.heading), down = Math.tan((LENS.pitch * Math.PI) / 180);
    this.eye.position.set(e.x + LENS.mountForward * c, e.y + LENS.mountForward * s, LENS.mountHeight);
    this.eye.lookAt(this.eye.position.x + c, this.eye.position.y + s, LENS.mountHeight - down);
    this.sky.position.set(e.x, 0, 0); this.sun.position.set(e.x - 12, -24, 45); this.sun.target.position.set(e.x + 28, 0, 0);
    this.renderer.render(this.scene, this.eye);
    const gl = this.renderer.getContext(), w = LENS.width, h = LENS.height, up = new Uint8Array(w * h * 4), pixels = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, up);
    for (let v = 0; v < h; v++) pixels.set(up.subarray((h - 1 - v) * w * 4, (h - v) * w * 4), v * w * 4);
    return { width: w, height: h, pixels, focal: FOCAL, mountHeight: LENS.mountHeight, mountForward: LENS.mountForward, pitch: (LENS.pitch * Math.PI) / 180 };
  }
}
