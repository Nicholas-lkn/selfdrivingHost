/* Seeing models that look at the camera picture with a downloaded network. */
import { groundGrid, lanesFrom, placeBox } from './pixels';
import type { Box } from './pixels';
import { runNetwork } from './networks';
import { option } from './option';
import type { CameraImage, Kind, SeeingModel } from './types';

/** Pixels as three colour planes from 0 to 1, with grey bars if the network wants a taller picture. */
export function planes(image: CameraImage, height = image.height) {
  const { width: w, height: h, pixels } = image, size = w * height, out = new Float32Array(3 * size).fill(114 / 255), top = (height - h) >> 1;
  for (let i = 0, o = top * w; i < w * h; i++, o++) { out[o] = pixels[i * 4] / 255; out[o + size] = pixels[i * 4 + 1] / 255; out[o + 2 * size] = pixels[i * 4 + 2] / 255; }
  return out;
}
/** The classes that matter on a street, out of the 80 the network knows. */
const STREET: Record<number, [Kind, string]> = { 0: ['person', 'person'], 1: ['cyclist', 'bicycle'], 2: ['car', 'car'], 3: ['cyclist', 'motorcycle'], 5: ['truck', 'bus'], 7: ['truck', 'truck'] };
const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), area = (q: Box) => (q.right - q.left) * (q.bottom - q.top);
  return w <= 0 || h <= 0 ? 0 : (w * h) / (area(a) + area(b) - w * h);
};
/** Read the network's rows of [left, top, right, bottom, score, class]. */
export function readBoxes(rows: Float32Array, image: { width: number; height: number }, sure: number): Box[] {
  const top = (640 - image.height) / 2, boxes: Box[] = [];
  for (let i = 0; i + 5 < rows.length; i += 6) {
    const known = STREET[Math.round(rows[i + 5])], score = rows[i + 4];
    if (!known || score < sure) continue;
    const b: Box = { left: Math.max(0, rows[i]), top: Math.max(0, rows[i + 1] - top), right: Math.min(image.width, rows[i + 2]), bottom: Math.min(image.height, rows[i + 3] - top), kind: known[0], label: known[1], score };
    // The network may call one thing both a car and a truck. Keep the surer answer, and rows come sorted by score.
    if (!boxes.some(q => overlap(q, b) > 0.55)) boxes.push(b);
  }
  // Someone on a bike comes back as two boxes, a person and a bicycle. Make them one cyclist.
  for (const bike of boxes.filter(b => b.kind === 'cyclist')) {
    const rider = boxes.find(b => b.kind === 'person' && Math.min(b.right, bike.right) - Math.max(b.left, bike.left) > 0.5 * Math.min(b.right - b.left, bike.right - bike.left) && b.bottom > bike.top && b.top < bike.bottom);
    if (rider) { boxes.splice(boxes.indexOf(rider), 1); Object.assign(bike, { left: Math.min(bike.left, rider.left), right: Math.max(bike.right, rider.right), top: Math.min(bike.top, rider.top), bottom: Math.max(bike.bottom, rider.bottom), label: 'cyclist', score: Math.max(bike.score, rider.score) }); }
  }
  return boxes;
}
/** 1 where the second of two score planes wins. */
const winner = (scores: Float32Array, size: number, bias: number) => { const m = new Uint8Array(size); for (let i = 0; i < size; i++) m[i] = scores[i + size] - scores[i] > bias ? 1 : 0; return m; };
/** Turn "how sure" from 0 to 1 into a gap between the two scores. */
const logit = (p: number) => Math.log(p / (1 - p));

export const CAMERA_MODELS: SeeingModel[] = [
  {
    id: 'yolo', name: 'YOLOv10 nano', tag: 'Cars and people', provides: ['objects'], sensors: ['camera'], network: 'yolov10n',
    about: 'A small detector trained on everyday photos. It draws a box around each car, truck and person and says how sure it is. It only looks forward, and it was never taught what a road barrier is.',
    options: [option('sure', 'How sure it must be', 0.05, 0.9, 0.05, 0.25, '', 'Low finds more but also invents things. High misses things that are far or half hidden.')],
    async see(frame, opt) {
      const image = frame.camera!, [rows] = await runNetwork('yolov10n', planes(image, 640), [1, 3, 640, 640]), boxes = readBoxes(rows, image, opt.sure);
      return { objects: boxes.map(b => placeBox(image, b)).filter(o => o !== null), marks: { boxes } };
    },
  },
  {
    id: 'twin', name: 'TwinLiteNet', tag: 'Lanes and free road', provides: ['lanes', 'free_road'], sensors: ['camera'], network: 'twinlitenet',
    about: 'A tiny network trained on dashcam video. It paints the lane lines and the road that is free to drive on. Anything standing on the road shows up as a gap, even if it has no name.',
    options: [option('sure', 'How sure it must be', 0.1, 0.95, 0.05, 0.5, '', 'High trusts only the clearest road. Low calls more ground free, sometimes right through an obstacle.')],
    async see(frame, opt) {
      const image = frame.camera!, size = image.width * image.height, [road, line] = await runNetwork('twinlitenet', planes(image), [1, 3, image.height, image.width]);
      const free = winner(road, size, logit(opt.sure)), paint = winner(line, size, 0);
      // Paint on the road is still road.
      return { lanes: lanesFrom(image, paint), free_road: groundGrid(image, free.map((v, i) => v | paint[i])), marks: { free, paint } };
    },
  },
];
