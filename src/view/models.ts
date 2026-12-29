/* The street and everything on it, built from boxes. Units are metres: x along the road, y left, z up. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../core/math';
import { ROAD } from '../core/road';
import type { Actor } from '../core/types';

/** A coloured box standing on z, centred on x and y. */
type Block = [x: number, y: number, z: number, l: number, w: number, h: number, color: string];
const paint = (g: THREE.BufferGeometry, color: string) => {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const block = ([x, y, z, l, w, h, color]: Block) => paint(new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2), color);
const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
const ink = new THREE.LineBasicMaterial({ color: '#3A3842', transparent: true, opacity: 0.45 });

function build(parts: THREE.BufferGeometry[], outline = true) {
  const g = new THREE.Group(), body = new THREE.Mesh(mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p))), lit);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  if (outline) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry, 30), ink));
  return g;
}
const wheels = (l: number, w: number, r = 0.33) => [-1, 1].flatMap(a => [-1, 1].map(b => paint(new THREE.CylinderGeometry(r, r, 0.22, 14).translate(a * l * 0.32, b * (w / 2 - 0.1), 0).translate(0, 0, r), '#26262C')));
/** A box whose top is smaller than its base, for windows and cabins. */
function cabin(x: number, z: number, l: number, w: number, h: number, front: number, back: number, color: string) {
  const g = new THREE.BoxGeometry(l, w, h), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) { p.setX(i, p.getX(i) > 0 ? l / 2 - front : -l / 2 + back); p.setY(i, p.getY(i) * 0.84); }
  g.computeVertexNormals();
  return paint(g.translate(x, 0, z + h / 2), color);
}
function sedan(l: number, w: number, color: string) {
  return [block([0, 0, 0.3, l, w, 0.48, color]), block([0, 0, 0.78, l * 0.96, w * 0.96, 0.12, color]), cabin(-l * 0.04, 0.9, l * 0.58, w * 0.88, 0.5, 0.75, 0.5, '#2C3440'), block([-l * 0.06, 0, 1.38, l * 0.3, w * 0.7, 0.05, color]),
    ...wheels(l, w), block([-l / 2, w * 0.33, 0.62, 0.06, 0.35, 0.14, '#D8362C']), block([-l / 2, -w * 0.33, 0.62, 0.06, 0.35, 0.14, '#D8362C']), block([l / 2, w * 0.33, 0.6, 0.06, 0.35, 0.14, '#FFF3C9']), block([l / 2, -w * 0.33, 0.6, 0.06, 0.35, 0.14, '#FFF3C9'])];
}
export function egoModel() {
  const g = build([...sedan(4.6, 1.9, '#F2F4F7'), block([-0.15, 0, 1.42, 0.75, 1.1, 0.1, '#555B68']), paint(new THREE.CylinderGeometry(0.22, 0.24, 0.3, 18).rotateX(Math.PI / 2).translate(-0.15, 0, 1.67), '#2B2F38')]);
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.12).translate(-2.34, 0, 0.9), new THREE.MeshBasicMaterial({ color: '#FF2E22' }));
  brake.name = 'brake'; g.add(brake);
  return g;
}
export function actorModel(a: Actor): THREE.Object3D {
  const { length: l, width: w, height: h } = a;
  if (a.kind === 'car') return build(sedan(l, w, a.color));
  if (a.kind === 'truck') {
    const ribs = Array.from({ length: 8 }, (_, i) => block([-l / 2 - 0.01, 0, 0.95 + i * 0.29, 0.04, w * 0.94, 0.05, '#BDB9B0']));
    return build([block([-l * 0.12, 0, 0.65, l * 0.76, w, h - 0.65, a.color]), block([l * 0.385, 0, 0.45, l * 0.23, w * 0.94, 2.15, '#3D74A8']), block([l * 0.47, 0, 1.55, l * 0.065, w * 0.86, 0.8, '#26323F']), block([-l * 0.05, 0, 0.42, l * 0.88, w * 0.7, 0.26, '#3A3A42']), ...wheels(l, w, 0.46), ...ribs, block([-l / 2, w * 0.4, 0.68, 0.07, 0.3, 0.2, '#E0342B']), block([-l / 2, -w * 0.4, 0.68, 0.07, 0.3, 0.2, '#E0342B'])]);
  }
  if (a.kind === 'van') return build([block([-l * 0.1, 0, 0.35, l * 0.8, w, h - 0.35, a.color]), block([l * 0.4, 0, 0.35, l * 0.2, w, 0.85, a.color]), cabin(l * 0.36, 1.2, l * 0.24, w * 0.94, h - 1.3, 0.55, 0, '#2C3440'), ...wheels(l, w, 0.36), block([-l / 2, w * 0.4, 0.8, 0.06, 0.16, 0.5, '#E0342B']), block([-l / 2, -w * 0.4, 0.8, 0.06, 0.16, 0.5, '#E0342B'])]);
  if (a.kind === 'barrier') {
    const n = 11, planks = [0.38, 0.75].flatMap(z => Array.from({ length: n }, (_, i) => block([0, -w / 2 + (w / n) * (i + 0.5), z, 0.12, w / n, 0.28, i % 2 ? '#F6F3EC' : a.color])));
    return build([...planks, ...[-0.42, 0, 0.42].map(k => block([0, k * w, 0, 0.7, 0.12, 0.1, '#4A4A52'])), ...[-0.42, 0, 0.42].map(k => block([0, k * w, 0, 0.1, 0.1, 1.05, '#4A4A52'])), block([0, -w * 0.42, 1.05, 0.16, 0.16, 0.18, '#FFB42E']), block([0, w * 0.42, 1.05, 0.16, 0.16, 0.18, '#FFB42E'])], false);
  }
  if (a.kind === 'cargo') return build(CRATES.map(([x, y, z, s]) => block([x * l, y * w, z * h, s * w * 0.8, s * w, s * h * 1.1, z ? '#CFA06E' : a.color])));
  if (a.kind === 'cyclist') return cyclistModel(a);
  return personModel(a.color);
}
/** Where the fallen boxes lie: along, across, up, size. Shared with the camera's street. */
export const CRATES: [number, number, number, number][] = [[-0.1, -0.24, 0, 0.5], [0.12, 0.26, 0, 0.46], [0, 0, 0.55, 0.4]];
function cyclistModel(a: Actor) {
  const g = build([-1, 1].map(s => paint(new THREE.TorusGeometry(0.33, 0.035, 8, 24).rotateX(Math.PI / 2).translate(s * 0.54, 0, 0.36), '#26262C')).concat([
    block([0, 0, 0.62, 0.9, 0.05, 0.06, '#3E7CB8']), block([-0.22, 0, 0.36, 0.05, 0.05, 0.55, '#3E7CB8']), block([0.46, 0, 0.4, 0.05, 0.05, 0.62, '#3E7CB8']), block([0.46, 0, 1.0, 0.06, 0.5, 0.05, '#26262C'])]), false);
  const rider = personModel(a.color); rider.position.set(-0.2, 0, 0.12); rider.rotation.y = 0.28;
  rider.getObjectByName('legA')!.rotation.y = -0.7; rider.getObjectByName('legB')!.rotation.y = -0.15;
  g.add(rider);
  return g;
}
function personModel(shirt: string) {
  const g = build([paint(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10).rotateX(Math.PI / 2).scale(0.8, 1.05, 1).translate(0, 0, 1.13), shirt), paint(new THREE.SphereGeometry(0.135, 14, 10).translate(0, 0, 1.62), '#C98F6B'), paint(new THREE.SphereGeometry(0.142, 14, 8, 0, 7, 0, 1.5).rotateX(Math.PI / 2).translate(-0.02, 0, 1.64), '#33251F')], false);
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(paint(new THREE.CapsuleGeometry(0.085, 0.62, 3, 8).rotateX(Math.PI / 2).translate(0, 0, -0.38), '#2B3546'), lit);
    leg.position.set(s * 0.1, 0, 0.84); leg.castShadow = true; leg.name = s > 0 ? 'legA' : 'legB';
    g.add(leg);
  }
  return g;
}

/** Everything that never moves and is the same on every run. */
export function streetModel() {
  const g = new THREE.Group(), r = makeRng(7), X0 = -45, X1 = 190, mid = (X0 + X1) / 2, len = X1 - X0;
  const flat: Block[] = [[mid, 0, -0.32, len, 90, 0.2, '#A9A49B'], [mid, 0, -0.12, len, 16.4, 0.12, '#62626E']];
  for (const s of [1, -1]) flat.push([mid, s * 12.1, -0.12, len, 7.8, 0.26, '#B9B4AB'], [mid, s * 8.32, -0.12, len, 0.24, 0.28, '#D3CFC7']);
  for (const y of [ROAD.half, -ROAD.half]) flat.push([mid, y, 0, len, 0.13, 0.012, '#ECE9E0']);
  for (let x = X0; x < X1; x += 6) for (const y of [1.75, -1.75]) flat.push([x + 1.3, y, 0, 2.6, 0.14, 0.012, '#ECE9E0']);
  for (let x = X0; x < X1; x += 3) for (const s of [1, -1]) flat.push([x, s * 12.1, 0.14, 0.04, 7.6, 0.004, '#A39E95']);
  const ground = build(flat.map(block), false);
  (ground.children[0] as THREE.Mesh).castShadow = false;
  g.add(ground);

  const walls = ['#C99C7C', '#D8CBB4', '#A9606A', '#A8B2BA', '#D9B48C', '#8FA59B'], solids: THREE.BufferGeometry[] = [], glass: Block[] = [], soft: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    let i = s > 0 ? 0 : 3;
    for (let x = X0; x < X1; i++) {
      const l = r.range(10, 16), h = [11, 16, 9, 21, 13, 17][i % 6] + r.range(-1, 1), wall = walls[(i * 5 + (s > 0 ? 0 : 1)) % walls.length], cx = x + l / 2, face = s * 16;
      solids.push(block([cx, s * 21.5, 0, l - 0.3, 11, h, wall]), block([cx, s * 21.5, h, l, 11.4, 0.45, '#E9E2D4']), block([cx, face - s * 0.05, 3.2, l - 0.3, 0.3, 0.25, '#E9E2D4']));
      const n = Math.floor((l - 1.5) / 2.3), gap = (l - 1) / n;
      for (let k = 0; k < n; k++) {
        const wx = x + 0.5 + gap * (k + 0.5);
        glass.push([wx, face, 0.55, gap * 0.78, 0.12, 2.1, k % 3 === 1 ? '#3C4C5E' : '#51677E']);
        for (let z = 4.2; z < h - 1.8; z += 3) glass.push([wx, face, z, 1.25, 0.1, 1.65, r() < 0.2 ? '#DDEBF5' : '#7C9DBD']);
      }
      if (i % 2 === 0) solids.push(block([cx, face - s * 0.75, 2.75, l * 0.62, 1.5, 0.14, ['#D8695F', '#3E7CB8', '#5E8F6B'][i % 3]]));
      x += l;
    }
    for (let x = X0 + 6; x < X1; x += 13) {
      const y = s * 9.4, tx = x + r.range(-1, 1), big = r.range(1.35, 1.8);
      solids.push(paint(new THREE.CylinderGeometry(0.11, 0.17, 2.8, 8).rotateX(Math.PI / 2).translate(tx, y, 1.4), '#6B4E3A'), block([tx, y, 0.1, 1.3, 1.3, 0.08, '#7B6A55']));
      for (const [dx, dy, dz, k, c] of [[0, 0, 0, 1, '#3F7D4C'], [0.6, 0.5, 0.35, 0.72, '#549A5E'], [-0.6, -0.4, 0.5, 0.7, '#4A8C56'], [0.1, -0.5, -0.4, 0.62, '#549A5E']] as const) soft.push(paint(new THREE.IcosahedronGeometry(big * k, 1).translate(tx + dx * big, y + dy * big, 3.7 + dz * big), c));
    }
    for (let x = X0 + 12; x < X1; x += 26) solids.push(block([x, s * 8.8, 0, 0.14, 0.14, 6.2, '#55505F']), block([x, s * 7.7, 6.1, 0.12, 2.3, 0.1, '#55505F']), block([x, s * 6.8, 5.98, 0.24, 0.7, 0.12, '#FFF6DC']));
  }
  g.add(build(solids), build(glass.map(block), false), build(soft, false));
  // People on the sidewalks, only there to make it a street.
  for (let i = 0; i < 16; i++) {
    const p = personModel(['#2F5D8C', '#8C3B4A', '#3E6B4F', '#C98A2B'][i % 4]);
    p.position.set(X0 + 12 + i * 11 + r.range(-3, 3), (i % 2 ? 1 : -1) * r.range(11, 14), 0.14); p.rotation.z = r() * 6.3;
    p.getObjectByName('legA')!.rotation.y = 0.35; p.getObjectByName('legB')!.rotation.y = -0.35;
    g.add(p);
  }
  return g;
}
export function finishModel(x: number) {
  const parts: Block[] = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 14; j++) parts.push([x + i * 0.75, -5.25 + 0.75 * (j + 0.5), 0.005, 0.75, 0.75, 0.012, (i + j) % 2 ? '#26262C' : '#F6F3EC']);
  return build(parts.map(block), false);
}
