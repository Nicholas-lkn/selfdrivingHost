/* What the car sees and thinks, drawn on top of the street. */
import * as THREE from 'three';
import type { Point } from '../core/types';

/** A closed line at distance `d` around a box of half-length a and half-width b, round at the corners. */
export function outline(a: number, b: number, d: number): Point[] {
  const p: Point[] = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => { for (let k = 0; k <= 4; k++) { const t = (q + k / 4) * (Math.PI / 2); p.push([sx * a + d * Math.cos(t), sy * b + d * Math.sin(t)]); } });
  return [...p, p[0], p[1]];
}

/** Many flat strips in one mesh, rebuilt whenever the plan changes. */
export class Ribbons {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private col: Float32Array; private index: Uint32Array;
  private v = 0; private n = 0; private c = new THREE.Color();
  constructor(private room = 16000) {
    this.pos = new Float32Array(room * 3); this.col = new Float32Array(room * 4); this.index = new Uint32Array(room * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); g.setIndex(new THREE.BufferAttribute(this.index, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  clear() { this.v = this.n = 0; }
  add(path: Point[], width: number, z: number, color: string, alpha: number) {
    if (path.length < 2 || alpha < 0.01 || this.v + path.length * 2 > this.room) return;
    this.c.set(color);
    const first = this.v;
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      for (const s of [1, -1]) {
        this.pos.set([p[0] - (dy / d) * s * width / 2, p[1] + (dx / d) * s * width / 2, z], this.v * 3);
        this.col.set([this.c.r, this.c.g, this.c.b, alpha], this.v * 4);
        this.v++;
      }
      if (i) { const k = first + i * 2; this.index.set([k - 2, k - 1, k, k - 1, k + 1, k], this.n); this.n += 6; }
    });
  }
  done() {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n);
    for (const a of [g.attributes.position, g.attributes.color, g.index!]) (a as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Class-coloured 3D boxes: thick edges, and faces that only the car's own view shows. */
export class Boxes {
  readonly edges: THREE.InstancedMesh; readonly faces: THREE.InstancedMesh;
  private n = 0; private m = new THREE.Matrix4(); private at = new THREE.Matrix4(); private c = new THREE.Color();
  constructor(private max = 60) {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    this.edges = new THREE.InstancedMesh(unit, new THREE.MeshBasicMaterial({ toneMapped: false }), max * 12);
    this.faces = new THREE.InstancedMesh(unit, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }), max);
    for (const i of [this.edges, this.faces]) { i.frustumCulled = false; i.setColorAt(0, this.c); }
    this.faces.renderOrder = 1;
  }
  clear() { this.n = 0; }
  add(x: number, y: number, heading: number, l: number, w: number, h: number, color: string, thick: number) {
    if (this.n >= this.max) return;
    this.c.set(color); this.at.makeRotationZ(heading).setPosition(x, y, 0.03);
    const size = [l + 0.15, w + 0.15, h + 0.1], bar = (k: number, sx: number, sy: number, sz: number, px: number, py: number, pz: number) => {
      this.m.makeScale(sx, sy, sz).setPosition(px, py, pz).premultiply(this.at);
      this.edges.setMatrixAt(this.n * 12 + k, this.m); this.edges.setColorAt(this.n * 12 + k, this.c);
    };
    let k = 0;
    for (const a of [-0.5, 0.5]) for (const b of [0, 1]) {
      bar(k++, size[0], thick, thick, 0, a * size[1], b * size[2]);
      bar(k++, thick, size[1], thick, a * size[0], 0, b * size[2]);
      bar(k++, thick, thick, size[2], a * size[0], (b - 0.5) * size[1], size[2] / 2);
    }
    this.m.makeScale(size[0], size[1], size[2]).setPosition(0, 0, size[2] / 2).premultiply(this.at);
    this.faces.setMatrixAt(this.n, this.m); this.faces.setColorAt(this.n, this.c);
    this.n++;
  }
  done() {
    this.edges.count = this.n * 12; this.faces.count = this.n;
    for (const i of [this.edges, this.faces]) { i.instanceMatrix.needsUpdate = true; i.instanceColor!.needsUpdate = true; }
  }
}
