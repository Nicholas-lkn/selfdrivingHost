/* The three handoffs. Everything swappable reads and writes only these.
   Positions are metres from the car: x forward, y to the left. */

import type { Box } from './pixels';

export type Point = [number, number];
export type Kind = 'car' | 'truck' | 'van' | 'person' | 'cyclist' | 'barrier' | 'cargo' | 'unknown';

/** Handoff 1: what the sensors give a seeing model. */
export interface Frame {
  time: number;
  speed: number;
  steering: number;
  /** Where the car thinks it is, counted from its own wheels since the start. */
  odometer: Pose;
  camera?: CameraImage;
  lidar?: { beams: number; points: Point[] };
  /** The real world. Only "Perfect sight" may read it. */
  truth?: Scene;
}
export interface CameraImage {
  width: number; height: number;
  /** RGBA, row by row from the top. */
  pixels: Uint8ClampedArray;
  focal: number; mountHeight: number; mountForward: number; pitch: number;
}

/** Handoff 2: what a seeing model tells a deciding model. */
export interface Scene {
  objects: SeenObject[];
  lanes: Lane[];
  free_road: Grid | null;
  /** Whole paths, from a network that also does the deciding. */
  plans?: Candidate[];
}
export interface SeenObject {
  kind: Kind; x: number; y: number; heading: number; length: number; width: number;
  vx: number; vy: number; confidence: number;
  /** Kept in memory by the tracker, not seen in this frame. */
  remembered?: boolean;
  /** How far off the position may be, in metres: [along, across]. Left out when it is precise. */
  spread?: [number, number];
  /** Space added on every side before deciding, already counted in length and width. */
  margin?: number;
}
/** What a camera model marked in the picture itself, for showing. */
export interface Marks { boxes?: Box[]; free?: Uint8Array; paint?: Uint8Array }
export interface Lane { points: Point[]; confidence: number; edge?: boolean }
/** Top-down grid. Cell (i, j) covers x0 + i*cell, y0 + j*cell. 1 means free to drive on. */
export interface Grid { x0: number; y0: number; cell: number; nx: number; ny: number; data: Uint8Array }

/** Handoff 3: what a deciding model tells the driving step. */
export interface Plan {
  path: Point[];
  speed: number;
  candidates?: Candidate[];
  /** Half-width of the uncertainty band, in metres. */
  uncertainty?: number;
  /** Search tree edges, for planners that explore. */
  explored?: Point[][];
  stages?: Stage[];
  reason?: string;
  /** The emergency brake overruled the speed. */
  braked?: boolean;
}
export interface Candidate { path: Point[]; speed: number; weight: number }
export interface Stage { text: string; candidates: Candidate[]; path?: Point[]; band?: number; explored?: Point[][] }

export interface Pose { x: number; y: number; heading: number }
export interface Car extends Pose { speed: number; steer: number; accel: number }

export type Provides = 'objects' | 'lanes' | 'free_road' | 'plans';
export type Options = Record<string, number>;
export interface OptionSpec { key: string; label: string; min: number; max: number; step: number; value: number; unit: string; help: string }
export interface Rng { (): number; range(lo: number, hi: number): number; normal(): number }
export type Memory = Record<string, any>;

export type Seen = Partial<Scene> & { marks?: Marks };
interface ModelInfo { id: string; name: string; tag: string; about: string; options: OptionSpec[] }
export interface SeeingModel extends ModelInfo {
  provides: Provides[];
  sensors: ('camera' | 'lidar' | 'truth')[];
  /** True when objects already carry a measured velocity, so the tracker is skipped. */
  exact?: boolean;
  /** The network this model needs downloaded first. */
  network?: string;
  see(frame: Frame, options: Options, memory: Memory, random: Rng): Seen | Promise<Seen>;
}
export interface DecidingModel extends ModelInfo {
  needs: Provides[];
  formula: string;
  decide(seen: Scene, car: DeciderCar, options: Options, memory: Memory, random: Rng): Plan | Promise<Plan>;
}
export interface DeciderCar { speed: number; steering: number; odometer: Pose; time: number; dt: number }

export interface Setup {
  seeing: string[];
  deciding: string;
  options: Record<string, Options>;
  /** Simulated milliseconds each half takes before its answer counts. */
  seeDelay: number;
  decideDelay: number;
  /** Metres of space to keep around everything seen. Runs from before this existed leave it out. */
  margin?: number;
  /** Check every plan against what was seen, and brake when it would hit something. */
  brake?: boolean;
  /** The Python behind any own models in use, so a saved run keeps the code it drove with. */
  own?: Record<string, OwnModel>;
}
/** A model someone wrote in Python. */
export interface OwnModel { id: string; name: string; kind: 'seeing' | 'deciding'; code: string; options: OptionSpec[] }
export interface RunConfig { scenario: string; seed: number; setup: Setup }

export interface Actor { id: number; kind: Kind; x: number; y: number; vx: number; vy: number; length: number; width: number; height: number; color: string; parked: boolean }
/** One physics step, in street coordinates. Moving actors only; parked ones never change. */
export interface Tick { t: number; car: Car; actors: Point[]; braking: boolean }
/** One round of seeing and deciding. Scene and plan are in the car's frame at `pose`. */
export interface Thought { t: number; actsAt: number; pose: Car; scene: Scene; plan: Plan; setup: number; /** The camera picture with what the models marked in it. */ picture?: Blob }
export interface Stats {
  closest: number; closestTo: string; hitSpeed: number | null;
  swerve: number; brake: number;
  time: number; distance: number; goal: number;
  /** Counted over every look: things in plain view, how many were seen, how many of those were named right, and sightings of nothing. */
  recognition?: { inView: number; found: number; named: number; invented: number };
  visibleAt: number | null; seenAt: number | null; respondedAt: number | null;
}
export type Outcome = 'finished' | 'hit' | 'stuck';
export interface Run {
  id: string; name: string; created: number; version: number;
  config: RunConfig;
  /** First entry is the starting setup. More than one means the run is mixed. */
  setups: { t: number; setup: Setup }[];
  actors: Actor[];
  ticks: Tick[]; thoughts: Thought[];
  outcome: Outcome | null; hit: string | null; error: string | null;
  stats: Stats;
}
