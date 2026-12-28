/* A more lifelike street for the car's camera. Networks trained on real photos miss
   vehicles drawn as plain boxes, so these have rounded bodies, glass, texture and reflections.
   Everything is made in code, with no downloaded models. Units and axes match models.ts. */
import * as THREE from 'three';
import { makeRng } from '../core/math';
import { ROAD } from '../core/road';
import type { Actor, Rng } from '../core/types';
import { CRATES } from './models';

const std = (color: string | number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...more });
const RUBBER = std('#111113'), RIM = std('#9A9DA0', { metalness: 0.6, roughness: 0.4 }), DARK = std('#1B1C1F'), GLASS = std('#0C1116', { roughness: 0.08, metalness: 0.4 }), PLATE = std('#F0F0E8'), CHROME = std('#C8CACC', { metalness: 0.8, roughness: 0.25 });
const LAMP = std('#9C0D0D', { emissive: '#400000', roughness: 0.3 });
const box = (l: number, w: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(l, w, h), m); b.position.set(x, y, z); return b; };
function wheel(x: number, y: number, r: number) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.24, 28), RUBBER), new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.25, 20), RIM));
  g.position.set(x, y, r);
  return g;
}
/** Push a side outline out across the width, with rounded edges. Points are [forward, up]. */
function hull(points: [number, number][], width: number, m: THREE.Material, bevel = 0.08) {
  const s = new THREE.Shape(points.map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4 });
  return new THREE.Mesh(g.translate(0, 0, -(width - 2 * bevel) / 2).rotateX(Math.PI / 2), m);
}
/** A smooth outline through the points. */
const smooth = (p: [number, number][], n = 60) => new THREE.SplineCurve(p.map(q => new THREE.Vector2(...q))).getPoints(n).map(v => [v.x, v.y] as [number, number]);

function car(a: Actor, r: Rng) {
  const g = new THREE.Group(), L = a.length / 2, w = a.width, paint = new THREE.MeshPhysicalMaterial({ color: a.color, metalness: 0.35, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.06 }), estate = r() < 0.45, back = estate ? -L + 0.12 : -L + 0.75;
  const belt = smooth([[-L + 0.02, 0.62], [-L + 0.06, 0.92], [back + 0.1, 1.0], [0, 0.97], [L * 0.42, 0.93], [L * 0.8, 0.8], [L - 0.05, 0.62]]);
  g.add(hull([[-L + 0.05, 0.3], ...belt, [L - 0.02, 0.32]], w, paint, 0.12));
  // The cabin: dark glass all round, a painted roof and painted pillars.
  g.add(hull([[back, 0.92], [back + (estate ? 0.3 : 0.62), 1.44], [0, 1.5], [L * 0.16, 1.46], [L * 0.52, 0.9]], w * 0.86, GLASS, 0.1));
  g.add(hull([[back + (estate ? 0.22 : 0.56), 1.42], [-0.2, 1.52], [L * 0.17, 1.47], [L * 0.17, 1.42], [-0.2, 1.46]], w * 0.84, paint, 0.02));
  for (const s of [1, -1]) {
    for (const x of [-0.25, back + 0.42]) g.add(box(0.09, 0.03, 0.5, paint, x, s * w * 0.425, 1.2));
    g.add(box(0.04, w * 0.2, 0.15, LAMP, -L + 0.015, s * w * 0.37, 0.8), box(0.3, 0.03, 0.13, LAMP, -L + 0.2, s * (w / 2 - 0.02), 0.8));
    g.add(box(0.06, w * 0.18, 0.12, std('#F4F2E6', { emissive: '#555044', roughness: 0.2 }), L - 0.06, s * w * 0.36, 0.68));
    g.add(box(0.12, 0.2, 0.13, paint, L * 0.3, s * (w / 2 + 0.06), 1.0));
    for (const x of [-L * 0.62, L * 0.62]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 28), DARK); arch.position.set(x, s * (w / 2 - 0.012), 0.36);
      g.add(arch, wheel(x, s * (w / 2 - 0.1), 0.33));
    }
  }
  g.add(box(0.05, w * 0.86, 0.2, DARK, -L + 0.0, 0, 0.4), box(0.03, 0.5, 0.12, PLATE, -L - 0.005, 0, 0.68), box(0.03, w * 0.5, 0.03, CHROME, -L + 0.0, 0, 0.88));
  g.add(box(0.05, w * 0.7, 0.2, DARK, L - 0.02, 0, 0.45), box(0.03, 0.5, 0.11, PLATE, L + 0.01, 0, 0.45), box(L * 1.7, w * 0.8, 0.12, DARK, 0, 0, 0.26));
  return g;
}
function truck(a: Actor) {
  const g = new THREE.Group(), L = a.length, w = a.width, h = a.height, paint = std('#D9DAD8', { roughness: 0.45, metalness: 0.1 });
  g.add(box(L * 0.72, w, h - 0.95, paint, -L * 0.14, 0, 0.95 + (h - 0.95) / 2), box(L * 0.98, w * 0.5, 0.25, DARK, 0, 0, 0.75));
  g.add(box(L * 0.22, w * 0.92, h * 0.62, std('#2F5A94', { roughness: 0.4 }), L * 0.385, 0, 0.55 + h * 0.31), box(0.05, w * 0.8, 0.75, GLASS, L * 0.497, 0, h * 0.55));
  g.add(box(0.04, 0.04, h - 1.15, std('#555555'), -L * 0.502, 0, 0.95 + (h - 0.95) / 2), box(0.1, w * 0.95, 0.14, std('#CC2222'), -L * 0.505, 0, 0.55), box(0.05, 0.5, 0.13, PLATE, -L * 0.51, 0, 0.72));
  // Rear doors: frame, lock bars, hinges, markings, mudflaps. Detectors look for these.
  const rear = -L / 2 - 0.01, tall = h - 1.05, grey = std('#8E9092', { metalness: 0.4, roughness: 0.5 }), blue = std('#2F5A94', { roughness: 0.5 });
  g.add(box(0.05, w * 0.98, 0.09, grey, rear, 0, h - 0.06), box(0.05, w * 0.98, 0.09, grey, rear, 0, 1.0), box(0.06, w * 0.6, 0.35, blue, rear, 0, h * 0.72));
  for (const s of [1, -1]) {
    g.add(box(0.05, 0.08, tall, grey, rear, s * w * 0.47, 1 + tall / 2), box(0.07, 0.03, h - 1.2, CHROME, rear, s * w * 0.13, 0.98 + (h - 0.95) / 2), box(0.07, 0.03, h - 1.2, CHROME, rear, s * w * 0.33, 0.98 + (h - 0.95) / 2), box(0.08, 0.26, 0.05, DARK, rear - 0.02, s * w * 0.2, 1.45));
    for (const z of [0.25, 0.5, 0.8]) g.add(box(0.07, 0.16, 0.06, DARK, rear, s * w * 0.44, 1 + tall * z));
    g.add(box(0.04, 0.45, 0.5, DARK, -L * 0.45, s * w * 0.36, 0.38), box(0.05, 0.14, 0.14, std('#E0A020', { emissive: '#402800' }), rear, s * w * 0.27, 0.78), box(L * 0.4, 0.03, 0.7, blue, -L * 0.14, s * (w / 2 + 0.005), h * 0.65));
  }
  for (const s of [1, -1]) { g.add(box(0.06, 0.3, 0.18, LAMP, -L * 0.502, s * 0.95, 0.78)); for (const x of [-L * 0.33, -L * 0.2, L * 0.36]) g.add(wheel(x, s * 1.09, 0.5)); }
  return g;
}
function van(a: Actor) {
  const g = new THREE.Group(), L = a.length, w = a.width, h = a.height, paint = std('#E6E7E6', { roughness: 0.45, metalness: 0.1 });
  g.add(hull([[-L / 2, 0.35], [-L / 2 + 0.08, h * 0.97], [L * 0.18, h], [L * 0.33, h * 0.62], [L * 0.48, h * 0.5], [L / 2, 0.35]], w, paint, 0.05));
  for (const s of [1, -1]) {
    g.add(box(0.05, 0.72, 0.6, GLASS, -L / 2 + 0.03, s * 0.45, h * 0.72), box(0.08, 0.14, 0.6, LAMP, -L / 2 - 0.0, s * 0.93, 1.05), box(L * 0.16, 0.04, 0.55, GLASS, L * 0.17, s * (w / 2 + 0.01), h * 0.72));
    for (const x of [-L * 0.32, L * 0.32]) g.add(wheel(x, s * 0.95, 0.36));
  }
  g.add(box(0.05, 0.52, 0.13, PLATE, -L / 2 - 0.03, 0, 0.75), box(0.14, w * 0.96, 0.2, DARK, -L / 2, 0, 0.45));
  // Door seam, handle, hinges, trim and a third brake light, so the back does not read as a white wall.
  g.add(box(0.03, 0.025, h * 0.72, DARK, -L / 2 - 0.01, 0, h * 0.58), box(0.05, 0.22, 0.05, DARK, -L / 2 - 0.02, 0.2, 1.02), box(0.04, 0.5, 0.05, LAMP, -L / 2 + 0.05, 0, h * 0.93), box(0.03, w * 0.8, 0.03, std('#B5B7B8'), -L / 2 - 0.005, 0, 1.18), box(0.03, 0.28, 0.07, CHROME, -L / 2 - 0.02, -0.5, 0.95));
  for (const s of [1, -1]) {
    for (const z of [0.7, 1.25, 1.95]) g.add(box(0.05, 0.05, 0.12, DARK, -L / 2 - 0.0, s * 0.83, z));
    g.add(box(L * 0.55, 0.02, 0.1, DARK, -L * 0.1, s * (w / 2 + 0.005), 0.62), box(0.12, 0.22, 0.26, DARK, L * 0.3, s * (w / 2 + 0.12), h * 0.62));
  }
  return g;
}
export function lifelikePerson(shirt: string) {
  const g = new THREE.Group(), skin = std('#B98363', { roughness: 0.7 }), cloth = std(shirt), jeans = std('#27324A'), shoe = std('#1A1A1C');
  const limb = (r0: number, r1: number, l: number, m: THREE.Material) => new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, 12).rotateX(Math.PI / 2), m);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.36, 6, 16).rotateX(Math.PI / 2).scale(0.75, 1.15, 1), cloth); torso.position.z = 1.17;
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10).scale(0.8, 1.05, 0.8), jeans); hips.position.z = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 14).scale(1, 0.85, 1.15), skin); head.position.z = 1.63;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 14).scale(1, 0.88, 1), std('#2A1D16')); hair.position.set(-0.025, 0, 1.665);
  const neck = limb(0.055, 0.06, 0.14, skin); neck.position.z = 1.5;
  g.add(torso, hips, head, hair, neck);
  for (const s of [1, -1]) {
    const leg = new THREE.Group(), thigh = limb(0.095, 0.07, 0.46, jeans), shin = limb(0.068, 0.05, 0.42, jeans), foot = box(0.25, 0.09, 0.08, shoe, 0.06, 0, -0.84);
    thigh.position.z = -0.22; shin.position.z = -0.62; leg.add(thigh, shin, foot); leg.position.set(0, s * 0.095, 0.9); leg.name = s > 0 ? 'legA' : 'legB';
    const arm = new THREE.Group(), upper = limb(0.055, 0.045, 0.32, cloth), lower = limb(0.042, 0.035, 0.28, skin);
    upper.position.z = -0.15; lower.position.set(0.05, 0, -0.42); lower.rotation.y = -0.3; arm.add(upper, lower); arm.position.set(0, s * 0.235, 1.4); arm.name = s > 0 ? 'armA' : 'armB';
    g.add(leg, arm);
  }
  return g;
}
/** Swing arms and legs. `phase` 0 stands still. */
export function stride(person: THREE.Object3D, phase: number) {
  const s = Math.sin(phase) * 0.5;
  for (const [name, k] of [['legA', 1], ['legB', -1], ['armA', -0.8], ['armB', 0.8]] as const) person.getObjectByName(name)!.rotation.y = s * k;
}
function canvas(w: number, h: number, paint: (x: OffscreenCanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]) {
  const c = new OffscreenCanvas(w, h); paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function barrier(a: Actor) {
  const g = new THREE.Group(), w = a.width, steel = std('#CCCCCC'), foot = std('#333333');
  const stripes = std('#FFFFFF', { roughness: 0.5, map: canvas(512, 64, x => { x.fillStyle = '#F2EFE8'; x.fillRect(0, 0, 512, 64); x.fillStyle = '#E2571A'; for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 64, 64); x.lineTo(i * 64 + 32, 64); x.lineTo(i * 64 + 64, 0); x.lineTo(i * 64 + 32, 0); x.fill(); } }) });
  for (const z of [0.9, 0.45]) { const plank = box(w, 0.08, 0.3, stripes, 0, 0, z); plank.rotation.z = Math.PI / 2; plank.position.x = -0.1; g.add(plank); }
  for (let y = -w / 2 + 0.2; y <= w / 2; y += 1.55) g.add(box(0.7, 0.12, 0.08, foot, 0, y, 0.04), box(0.07, 0.07, 1.05, steel, 0, y, 0.52));
  return g;
}
function cargo(a: Actor) {
  const g = new THREE.Group(), tape = std('#D9C39A', { roughness: 0.4 });
  for (const [x, y, z, s] of CRATES) {
    const l = s * a.width * 0.8, w = s * a.width, h = s * a.height * 1.1, crate = new THREE.Group();
    crate.add(box(l, w, h, std(z ? '#B98C5E' : '#A67B4E')), box(l + 0.01, 0.07, h + 0.01, tape), box(0.02, w * 0.4, h * 0.3, std('#EDE8DC'), -l / 2, w * 0.2, 0)); crate.position.set(x * a.length, y * a.width, z * a.height + h / 2); crate.rotation.z = y * 0.8; g.add(crate);
  }
  return g;
}
function cyclist(a: Actor) {
  const g = new THREE.Group(), frame = std('#2B5F9E', { metalness: 0.3, roughness: 0.4 }), rod = (from: [number, number], to: [number, number]) => { const d = Math.hypot(to[0] - from[0], to[1] - from[1]), m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, d, 8), frame); m.rotation.set(Math.PI / 2, 0, 0); const h = new THREE.Group(); h.add(m); h.position.set((from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2); h.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]); g.add(h); };
  for (const x of [-0.54, 0.54]) { const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 10, 36).rotateX(Math.PI / 2), RUBBER); tyre.position.set(x, 0, 0.35); g.add(tyre); for (let i = 0; i < 6; i++) { const spoke = box(0.64, 0.006, 0.006, RIM, x, 0, 0.35); spoke.rotation.y = (i * Math.PI) / 6; g.add(spoke); } }
  rod([-0.54, 0.35], [-0.2, 0.9]); rod([-0.54, 0.35], [-0.08, 0.35]); rod([-0.08, 0.35], [-0.22, 0.95]); rod([-0.08, 0.35], [0.42, 0.85]); rod([-0.2, 0.86], [0.42, 0.9]); rod([0.54, 0.35], [0.4, 1.0]);
  g.add(box(0.26, 0.15, 0.05, DARK, -0.23, 0, 0.98), box(0.05, 0.52, 0.03, DARK, 0.42, 0, 1.02), box(0.04, 0.07, 0.06, LAMP, -0.34, 0, 0.85));
  const rider = lifelikePerson(a.color); rider.scale.setScalar(0.93); rider.position.set(-0.24, 0, 0.12); rider.rotation.y = 0.35;
  rider.getObjectByName('legA')!.rotation.y = -1.0; rider.getObjectByName('legB')!.rotation.y = -0.4;
  for (const n of ['armA', 'armB']) rider.getObjectByName(n)!.rotation.y = -1.05;
  g.add(rider);
  return g;
}
const shadows = (g: THREE.Object3D) => { g.traverse(o => { o.castShadow = o.receiveShadow = true; }); return g; };
export function lifelikeActor(a: Actor): THREE.Object3D {
  const r = makeRng(a.id * 77 + 5);
  return shadows(a.kind === 'truck' ? truck(a) : a.kind === 'van' ? van(a) : a.kind === 'person' ? lifelikePerson(a.color) : a.kind === 'barrier' ? barrier(a) : a.kind === 'cargo' ? cargo(a) : a.kind === 'cyclist' ? cyclist(a) : car(a, r));
}

function speckle(base: number, amount: number, repeat: [number, number], seed: number, cracks = false) {
  return canvas(512, 512, x => {
    const r = makeRng(seed), d = x.createImageData(512, 512);
    for (let i = 0; i < 512 * 512; i++) { const v = base + (r() - 0.5) * amount; d.data[i * 4] = d.data[i * 4 + 1] = v; d.data[i * 4 + 2] = v + 2; d.data[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0);
    for (let i = 0; i < 26; i++) { const q = r() > 0.5 ? 0 : 150; x.fillStyle = `rgba(${q},${q},${q},.06)`; x.beginPath(); x.ellipse(r() * 512, r() * 512, 30 + r() * 90, 20 + r() * 50, r() * 3, 0, 7); x.fill(); }
    if (cracks) { x.strokeStyle = 'rgba(20,20,22,.6)'; x.lineWidth = 1.5; for (let i = 0; i < 5; i++) { let a = r() * 512, b = r() * 512; x.beginPath(); x.moveTo(a, b); for (let k = 0; k < 14; k++) { a += (r() - 0.4) * 30; b += (r() - 0.5) * 30; x.lineTo(a, b); } x.stroke(); } }
  }, repeat);
}
function facade(seed: number, repeat: [number, number]) {
  return canvas(512, 512, x => {
    const r = makeRng(seed); x.fillStyle = ['#8D8478', '#A39A8C', '#7B7F86', '#96705C', '#B0A58F', '#8A5A50'][Math.floor(r() * 6)]; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.06})`; x.fillRect(r() * 512, r() * 512, 6, 3); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const X = i * 128 + 30, Y = j * 128 + 22, g = x.createLinearGradient(X, Y, X + 60, Y + 84);
      g.addColorStop(0, '#6D8296'); g.addColorStop(1, r() > 0.5 ? '#1F262E' : '#39424C');
      x.fillStyle = '#D8D3C8'; x.fillRect(X - 5, Y - 5, 78, 94); x.fillStyle = g; x.fillRect(X, Y, 68, 84); x.fillStyle = '#D8D3C8'; x.fillRect(X + 32, Y, 4, 84);
    }
  }, repeat);
}
/** The road, sidewalks, buildings, trees and people on foot. */
export function lifelikeStreet() {
  const g = new THREE.Group(), r = makeRng(11), X0 = -45, LEN = 260, mid = X0 + LEN / 2;
  const flat = (l: number, w: number, m: THREE.Material, x: number, y: number, z: number) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(l, w), m); p.position.set(x, y, z); p.receiveShadow = true; g.add(p); };
  const white = std('#E9E7DF', { roughness: 0.7 }), tall = new THREE.Group();
  flat(LEN, 15.8, std('#FFFFFF', { map: speckle(88, 46, [44, 3], 3, true) }), mid, 0, 0);
  for (const s of [1, -1]) {
    flat(LEN, 5.2, std('#FFFFFF', { map: speckle(150, 26, [65, 1], 9) }), mid, s * 10.7, 0.15);
    tall.add(box(LEN, 0.2, 0.15, std('#FFFFFF', { map: speckle(150, 30, [65, 1], 8) }), mid, s * 8, 0.075));
    flat(LEN, 0.13, white, mid, s * ROAD.half, 0.012);
    for (let x = X0; x < X0 + LEN; x += 6) flat(2.6, 0.14, white, x + 1.3, s * 1.75, 0.012);
    for (let x = X0, n = 0; x < X0 + LEN; n++) { const l = 11 + r() * 9, h = 9 + r() * 13; tall.add(box(l - 0.2, 10, h, std('#FFFFFF', { map: facade(n * 2 + (s > 0 ? 1 : 0) + 40, [Math.round(l / 6) / 2, Math.round(h / 6) / 2]) }), x + l / 2, s * 18.3, h / 2)); x += l; }
    const pole = std('#3A3C3E'), bark = std('#4A3A2C'), leaf = [0, 1, 2, 3].map(i => std(new THREE.Color().setHSL(0.24 + i * 0.013, 0.35, 0.16 + i * 0.03).getHex()));
    for (let x = X0 + 8; x < X0 + LEN; x += 17 + r() * 6) {
      tall.add(box(0.16, 0.16, 6.4, pole, x, s * 8.6, 3.2), box(0.12, 1.7, 0.1, pole, x, s * 7.8, 6.4));
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 3, 8).rotateX(Math.PI / 2), bark); trunk.position.set(x + 8, s * 9.1, 1.6); tall.add(trunk);
      for (let c = 0; c < 46; c++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + r() * 0.35, 1), leaf[c % 4]), a = r() * 6.28, d = r() * 1.2; b.position.set(x + 8 + Math.cos(a) * d, s * 9.1 + Math.sin(a) * d, 3.5 + r() * 2.2); tall.add(b); }
    }
  }
  shadows(tall); g.add(tall);
  return g;
}
/** A soft daylight sky, also used for reflections. */
export function daylight() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, map: canvas(1024, 512, x => {
    const g = x.createLinearGradient(0, 0, 0, 512), r = makeRng(4);
    g.addColorStop(0, '#5E8FCB'); g.addColorStop(0.35, '#93B7DE'); g.addColorStop(0.5, '#DDE6EC'); g.addColorStop(0.52, '#8B8A86'); g.addColorStop(1, '#5C5B5A'); x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.06})`; x.beginPath(); x.ellipse(r() * 1024, 90 + r() * 140, 40 + r() * 110, 8 + r() * 20, 0, 0, 7); x.fill(); }
  }) }));
  sky.rotation.x = Math.PI / 2;
  return sky;
}
