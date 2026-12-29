/* Models people write themselves in Python. The core turns one into an ordinary seeing or
   deciding model. The engine plugs in a real Python, and tests do the same. */
import { groundGrid, lanesFrom, placeBox } from './pixels';
import type { Box } from './pixels';
import { roadView } from './road';
import type { DecidingModel, Lane, Memory, OptionSpec, OwnModel, Plan, Provides, SeeingModel, SeenObject } from './types';

export interface Job {
  type: 'check' | 'run'; kind: OwnModel['kind']; code: string; seed: number; options: Record<string, number>;
  /** Everything small, ready to become JSON. */
  input: Record<string, unknown>;
  /** Picture or grid, then lidar points. */
  first?: Uint8Array | Uint8ClampedArray; second?: Float64Array;
  /** The model's memory from last time, as Python packed it. */
  state?: Uint8Array;
}
export interface Result { answer: any; road?: Uint8Array; lines?: Uint8Array; state?: Uint8Array }
export type RunPython = (job: Job) => Promise<Result>;
let python: RunPython | null = null;
export const usePython = (run: RunPython | null) => { python = run; };
/** A mistake in someone's own code, with the line it happened on. */
export class CodeError extends Error { constructor(message: string, readonly line: number | null = null) { super(message); } }

async function ask(name: string, job: Job): Promise<Result> {
  if (!python) throw new Error('Python only runs in the browser.');
  const r = await python(job);
  if (r.answer.error) throw new CodeError(`${name}${r.answer.line ? `, line ${r.answer.line}` : ''}: ${r.answer.error}`, r.answer.line);
  return r;
}
/** Run the file once without driving. Gives back the settings it declares. */
export const checkCode = async (name: string, kind: OwnModel['kind'], code: string): Promise<OptionSpec[]> => (await ask(name, { type: 'check', kind, code, seed: 0, options: {}, input: {} })).answer.options;

/** The code without comments and docstrings, for looking up which words it uses. */
const bare = (code: string) => code.replace(/("""|''')[\s\S]*?\1/g, '').replace(/#.*$/gm, '');
const uses = (code: string, ...words: string[]) => new RegExp(`\\b(${words.join('|')})\\b`).test(bare(code));
export const packagesIn = (code: string) => [...bare(code).matchAll(/^\s*(?:from\s+(\w+)|import\s+(.+))/gm)].flatMap(m => (m[1] ? [m[1]] : m[2].split(',').map(p => p.trim().split(/[\s.]/)[0])));
const keep = (memory: Memory, r: Result) => { if (r.state) memory.state = r.state; };

export function ownSeeing(m: OwnModel): SeeingModel {
  const camera = uses(m.code, 'image', 'camera'), lidar = uses(m.code, 'lidar'), provides: Provides[] = [];
  if (uses(m.code, 'Thing', 'Box')) provides.push('objects');
  // Only what is handed to Seen(...) counts. People also have variables called road and lines.
  const given = [...bare(m.code).matchAll(/\bSeen\(([\s\S]*?)\)\s*(?:\n|$)/g)].map(q => q[1]).join(' ');
  if (/\b(lanes|lines)\s*=/.test(given)) provides.push('lanes');
  if (/\broad\s*=/.test(given)) provides.push('free_road');
  return {
    id: m.id, name: m.name, tag: 'Your Python', about: 'Your own code. Open the editor to change it.', options: m.options, provides, sensors: [...(camera ? ['camera' as const] : []), ...(lidar ? ['lidar' as const] : [])],
    async see(frame, options, memory, random) {
      const image = frame.camera, { pixels = undefined, ...lens } = image ?? {}, points = frame.lidar && Float64Array.from(frame.lidar.points.flat());
      const r = await ask(m.name, { type: 'run', kind: 'seeing', code: m.code, seed: Math.floor(random() * 2 ** 32), options, first: pixels, second: points, state: memory.state,
        input: { camera: image ? lens : null, frame: { time: frame.time, speed: frame.speed, steering: frame.steering } } });
      keep(memory, r);
      const boxes: Box[] = r.answer.boxes, objects: SeenObject[] = [...r.answer.objects, ...(image ? boxes.map(b => placeBox(image, b)).filter(o => o !== null) : [])];
      const lanes: Lane[] = r.lines && image ? lanesFrom(image, r.lines) : r.answer.lanes;
      return { objects, lanes, free_road: r.road && image ? groundGrid(image, r.lines ? r.road.map((v, i) => v | r.lines![i]) : r.road) : null, marks: { boxes, free: r.road, paint: r.lines } };
    },
  };
}

export function ownDeciding(m: OwnModel): DecidingModel {
  const needs: Provides[] = [];
  if (uses(m.code, 'objects')) needs.push('objects');
  if (uses(m.code, 'lanes')) needs.push('lanes');
  if (uses(m.code, 'free_road')) needs.push('free_road');
  return {
    id: m.id, name: m.name, tag: 'Your Python', about: 'Your own code. Open the editor to change it.', formula: 'path, speed = decide(seen, car, options)', options: m.options, needs,
    async decide(seen, car, options, memory, random) {
      const { ego } = roadView(seen, car), grid = seen.free_road, { data = undefined, ...frame } = grid ?? {};
      const r = await ask(m.name, { type: 'run', kind: 'deciding', code: m.code, seed: Math.floor(random() * 2 ** 32), options, first: data, state: memory.state,
        input: { seen: { objects: seen.objects, lanes: seen.lanes, free_road: grid ? frame : null }, car: { speed: car.speed, steering: car.steering, time: car.time, dt: car.dt, road_y: ego.y, road_heading: ego.heading } } });
      keep(memory, r);
      const { path, speed, candidates, reason } = r.answer as Plan, list = candidates ?? [];
      return { path, speed, candidates: list, reason: reason || `Driving with ${m.name}.`, stages: [
        ...(list.length ? [{ text: `Your code looked at ${list.length} paths.`, candidates: list.map(c => ({ ...c, weight: 0.3 })) }, { text: 'Cheaper ones are brighter.', candidates: list }] : []),
        { text: reason || `It chose this path at ${speed.toFixed(1)} m/s.`, candidates: list, path }] };
    },
  };
}
