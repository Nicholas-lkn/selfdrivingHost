/* Draws a recording at any moment: the street behind the car, and the car's own view in a corner. */
import * as THREE from 'three';
import { toWorld } from '../core/math';
import type { Car, Kind, Plan, Point, Run, Stage, Thought } from '../core/types';
import { careOf } from '../core/sim';
import { ROAD } from '../core/road';
import { FREE, LANE, LIME, SEEN } from './colors';
import { actorModel, egoModel, finishModel, streetModel } from './models';
import { Boxes, outline, Ribbons } from './overlay';

const HEIGHT: Record<Kind, number> = { car: 1.5, truck: 3.3, van: 2.3, person: 1.8, cyclist: 1.75, barrier: 1.1, cargo: 1.15, unknown: 1.5 };
const OURS = 1, THEIRS = 2;     // layers: only in the main view, only in the car's view

/** Something to look at in place of the live plan, such as one step of an explanation. */
export interface Focus { thought: Thought; plan: Plan; stage?: Stage }

/** The newest thought the car was already acting on at time t. */
export function thoughtAt(run: Run, t: number): number {
  let lo = 0, hi = run.thoughts.length - 1, best = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (run.thoughts[m].actsAt <= t + 1e-6) { best = m; lo = m + 1; } else hi = m - 1; }
  return best;
}
/** The first part of a path, about `length` metres of it. */
function upTo(path: Point[], length: number) {
  const out = [path[0]];
  for (let i = 1, d = 0; i < path.length && d < length; i++) {
    const [a, b] = [path[i - 1], path[i]], s = Math.hypot(b[0] - a[0], b[1] - a[1]), u = Math.min(1, (length - d) / (s || 1));
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); d += s;
  }
  return out;
}

export class StreetView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private eye = new THREE.PerspectiveCamera(51.8, 1.43, 0.5, 260);
  private hood = new THREE.PerspectiveCamera(38, 1000 / 600, 0.3, 200);
  private sun = new THREE.DirectionalLight('#FFF3DC', 2.6);
  private ego = egoModel();
  private actors: { model: THREE.Object3D; slot: number; walks: boolean }[] = [];
  private stage = new THREE.Group();
  private paths = new Ribbons(); private lanes = new Ribbons(2000); private boxes = new Boxes(); private margins = new Ribbons();
  private free: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private freeKey = '';
  private run: Run | null = null; private drawn: unknown = null; private look = new THREE.Vector3(); private side = 0;
  private labels: HTMLDivElement[] = [];

  constructor(private canvas: HTMLCanvasElement, private labelLayer: HTMLElement, private inset: () => HTMLElement | null) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.scene.background = new THREE.Color('#9CC3EC'); this.scene.fog = new THREE.Fog('#B4D0EE', 90, 210);
    const sky = new THREE.HemisphereLight('#E4F0FF', '#A89F92', 1.9); sky.position.set(0, 0, 1);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 5, far: 130 });
    for (const c of [this.eye, this.hood]) c.up.set(0, 0, 1);
    this.eye.layers.enable(OURS); this.hood.layers.enable(THEIRS);
    this.free = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.free.visible = false; this.free.renderOrder = 1;
    this.scene.add(sky, this.sun, this.sun.target, streetModel(), this.stage, this.ego, this.paths.mesh, this.lanes.mesh, this.margins.mesh, this.boxes.edges, this.boxes.faces, this.free);
    this.ego.traverse(o => o.layers.set(OURS)); this.paths.mesh.layers.set(OURS); this.margins.mesh.layers.set(OURS); this.margins.mesh.renderOrder = 1.5; this.boxes.faces.layers.set(THEIRS);
    for (const l of [sky, this.sun]) l.layers.enableAll();
  }

  setRun(run: Run) {
    if (run === this.run) return;
    this.run = run; this.drawn = null;
    this.stage.clear();
    let slot = 0;
    this.actors = run.actors.map(a => { const model = actorModel(a); model.position.set(a.x, a.y, 0); if (a.kind === 'person') model.rotation.z = a.y < 0 ? Math.PI / 2 : -Math.PI / 2; this.stage.add(model); return { model, slot: a.parked ? -1 : slot++, walks: a.kind === 'person' }; });
    this.stage.add(finishModel(run.stats.goal));
  }
  /** Draw the moment t. Returns false when there is nothing to draw yet. */
  render(t: number, focus?: Focus | null) {
    const run = this.run;
    if (!run?.ticks.length) return false;
    const last = run.ticks.length - 1, f = Math.min(last, Math.max(0, t / 0.05)), i = Math.min(last, Math.floor(f)), a = run.ticks[i], b = run.ticks[Math.min(last, i + 1)], u = f - i;
    const mix = (p: number, q: number) => p + (q - p) * u, car: Car = { ...a.car, x: mix(a.car.x, b.car.x), y: mix(a.car.y, b.car.y), heading: mix(a.car.heading, b.car.heading) };
    this.ego.position.set(car.x, car.y, 0); this.ego.rotation.z = car.heading;
    this.ego.getObjectByName('brake')!.visible = a.braking;
    for (const { model, slot, walks } of this.actors) {
      if (slot < 0) continue;
      const p = a.actors[slot], q = b.actors[slot];
      model.position.x = mix(p[0], q[0]); model.position.y = mix(p[1], q[1]);
      if (walks) {
        const moving = Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-4, swing = moving ? Math.sin(t * 9) * 0.55 : 0;
        if (moving) model.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]);
        model.getObjectByName('legA')!.rotation.y = swing; model.getObjectByName('legB')!.rotation.y = -swing;
      }
    }
    const thought = focus?.thought ?? run.thoughts[thoughtAt(run, t)], key = focus?.stage ?? focus?.plan ?? thought;
    if (key !== this.drawn) { this.drawn = key; this.drawPlan(thought, focus?.plan ?? thought?.plan, focus?.stage); this.drawFree(thought); }
    this.drawSeen(thought, t);

    // Follow the car, but let it move sideways a little within the picture.
    this.side = car.y * 0.45;
    this.eye.position.set(car.x - 12.5, 3.2 + this.side, 10.5); this.look.set(car.x + 13, this.side - 0.2, 0); this.eye.lookAt(this.look);
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    this.hood.position.set(car.x + 0.9 * c, car.y + 0.9 * s, 1.5); this.hood.lookAt(car.x + 20 * c, car.y + 20 * s, 0.9);
    this.sun.position.set(car.x + 2, -26, 48); this.sun.target.position.set(car.x + 18, 0, 0);
    this.draw(thought, t);
    return true;
  }

  private draw(thought: Thought | undefined, t: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, r = this.renderer;
    if (!w || !h) return;
    const size = r.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) r.setSize(w, h, false);
    this.eye.aspect = w / h; this.eye.updateProjectionMatrix();
    r.setScissorTest(false); r.setViewport(0, 0, w, h);
    this.free.material.opacity = 0.3; r.shadowMap.autoUpdate = true;
    r.render(this.scene, this.eye);
    const box = this.inset()?.getBoundingClientRect(), own = this.canvas.getBoundingClientRect();
    if (box?.width) {
      const x = box.left - own.left, y = own.bottom - box.bottom;
      r.setScissorTest(true); r.setScissor(x, y, box.width, box.height); r.setViewport(x, y, box.width, box.height);
      this.hood.aspect = box.width / box.height; this.hood.updateProjectionMatrix();
      this.free.material.opacity = 0.55; r.shadowMap.autoUpdate = false;
      r.render(this.scene, this.hood);
    }
    this.drawLabels(thought, t, w, h);
  }

  private drawPlan(thought: Thought | undefined, plan: Plan | undefined, stage: Stage | undefined) {
    const R = this.paths, L = this.lanes;
    R.clear(); L.clear();
    if (thought && plan) {
      const at = (path: Point[]) => path.map(p => toWorld(thought.pose, p[0], p[1]));
      for (const l of thought.scene.lanes) L.add(at(l.points), 0.2, 0.03, LANE, 0.95 * Math.max(0.3, l.confidence));
      const list = stage?.candidates ?? plan.candidates ?? [], most = Math.max(1e-9, ...list.map(c => c.weight));
      // Explanation steps may use one weight for all, so a flat list stays faint instead of shouting.
      const flat = stage && list.every(c => Math.abs(c.weight - list[0].weight) < 1e-6);
      for (const c of [...list].sort((p, q) => p.weight - q.weight)) {
        const w = flat ? c.weight : Math.sqrt(c.weight / most);
        R.add(at(upTo(c.path, 44)), 0.09 + 0.09 * w, 0.045, LIME, 0.2 + 0.65 * w);
      }
      for (const e of stage?.explored ?? (stage ? [] : plan.explored ?? [])) R.add(at(e), 0.07, 0.04, LIME, 0.5);
      const path = stage ? stage.path : plan.path;
      if (path) {
        const p = at(upTo(path, stage ? 44 : Math.min(44, Math.max(3.5, plan.speed * 5.5)))), band = stage?.band ?? plan.uncertainty;
        if (band) R.add(p, band * 2, 0.05, '#FFFFFF', 0.2);
        R.add(p, 0.78, 0.055, '#23232C', 0.6); R.add(p, 0.46, 0.06, '#FFFFFF', 1);
      }
    }
    R.done(); L.done();
  }
  private drawFree(thought: Thought | undefined) {
    const g = thought?.scene.free_road;
    this.free.visible = !!g;
    if (!g || !thought) return;
    const key = g.nx + 'x' + g.ny;
    if (key !== this.freeKey) {
      this.freeKey = key; this.free.material.map?.dispose();
      const map = new THREE.DataTexture(new Uint8Array(g.nx * g.ny * 4), g.nx, g.ny); map.magFilter = THREE.LinearFilter;
      this.free.material.map = map; this.free.material.needsUpdate = true;
    }
    const map = this.free.material.map as THREE.DataTexture, d = map.image.data as Uint8Array, c = parseInt(FREE.slice(1), 16);
    for (let i = 0; i < g.nx; i++) for (let j = 0; j < g.ny; j++) { const k = (j * g.nx + i) * 4; d[k] = c >> 16; d[k + 1] = (c >> 8) & 255; d[k + 2] = c & 255; d[k + 3] = g.data[i * g.ny + j] ? 255 : 0; }
    map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
    const l = g.nx * g.cell, w = g.ny * g.cell, [x, y] = toWorld(thought.pose, g.x0 + l / 2, g.y0 + w / 2);
    this.free.scale.set(l, w, 1); this.free.position.set(x, y, 0.022); this.free.rotation.z = thought.pose.heading;
  }
  private placed(thought: Thought, t: number) {
    const ago = Math.min(0.6, Math.max(0, t - thought.t)), { pose, scene } = thought;
    return scene.objects.map(o => { const [x, y] = toWorld(pose, o.x + o.vx * ago, o.y + o.vy * ago); return { o, x, y, heading: pose.heading + o.heading }; });
  }
  private drawSeen(thought: Thought | undefined, t: number) {
    this.boxes.clear(); this.margins.clear();
    const margin = thought ? careOf(this.run!.setups[thought.setup].setup).margin : 0;
    if (thought) for (const { o, x, y, heading } of this.placed(thought, t)) if (o.x > -12 && o.x < 55) {
      this.boxes.add(x, y, heading, o.length, o.width, HEIGHT[o.kind], SEEN[o.kind], o.remembered ? 0.035 : 0.075);
      // The space it wants to keep, as a rim on the ground with round corners.
      if (margin && Math.abs(y) < ROAD.half + 2.5) {
        const around = (d: number) => outline(o.length / 2, o.width / 2, d).map(p => toWorld({ x, y, heading }, p[0], p[1]));
        this.margins.add(around(margin / 2), margin, 0.032, SEEN[o.kind], 0.5);
        this.margins.add(around(margin), 0.14, 0.034, SEEN[o.kind], 0.95);
      }
    }
    this.boxes.done(); this.margins.done();
  }
  private drawLabels(thought: Thought | undefined, t: number, w: number, h: number) {
    const v = new THREE.Vector3();
    let n = 0;
    if (thought) for (const { o, x, y } of this.placed(thought, t).filter(p => p.o.x > -6 && p.o.x < 42 && (Math.abs(p.y) < 5.4 || p.o.kind === 'person' || p.o.kind === 'cyclist')).sort((p, q) => p.o.x - q.o.x).slice(0, 5)) {
      v.set(x, y, HEIGHT[o.kind] + 0.35).project(this.eye);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      let el = this.labels[n];
      if (!el) { el = document.createElement('div'); el.className = 'tag'; this.labelLayer.append(el); this.labels.push(el); }
      el.style.transform = `translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
      el.style.background = SEEN[o.kind]; el.style.display = '';
      const text = (o.kind === 'unknown' ? 'something' : o.kind) + (o.confidence < 0.995 ? ` ${Math.round(o.confidence * 100)}%` : '');
      if (el.textContent !== text) el.textContent = text;
      n++;
    }
    for (; n < this.labels.length; n++) this.labels[n].style.display = 'none';
  }
}
