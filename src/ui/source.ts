/* The site's own code, to read next to a model. The text comes from the files that run, so it
   cannot fall behind. Only the notes are written by hand. */
import brake from '../core/brake.ts?readable';
import camera from '../core/camera-models.ts?readable';
import deciding from '../core/deciding.ts?readable';
import drive from '../core/drive.ts?readable';
import endToEnd from '../core/end-to-end.ts?readable';
import imagine from '../core/imagine.ts?readable';
import pixels from '../core/pixels.ts?readable';
import road from '../core/road.ts?readable';
import seeing from '../core/seeing.ts?readable';
import sim from '../core/sim.ts?readable';
import world from '../core/world.ts?readable';

const FILES = { brake, 'camera-models': camera, deciding, drive, 'end-to-end': endToEnd, imagine, pixels, road, seeing, sim, world };
type File = keyof typeof FILES;

export interface Piece { title: string; file: string; code: string }
export interface Reading {
  /** What it computes, in order. */
  steps: string[];
  pieces: Piece[];
  /** Pieces every model of this kind goes through. */
  shared: Piece[];
  /** An example in Python that works the same way. */
  python?: string;
}

/** Cut one function, class or model out of a file, with the comment above it. */
export function cut(file: File, name: string): string {
  const lines = FILES[file].split('\n'), entry = name.startsWith('id:');
  let from = lines.findIndex(l => (entry ? l.trim() === `id: '${name.slice(3)}',` : new RegExp(`^(export )?(default )?(async )?(function|const|class) ${name}\\b`).test(l)));
  if (from < 0) throw new Error(`${file}.ts has no ${name}.`);
  if (entry) {
    // Of a list entry only the part that computes, not its name and sliders.
    const to = lines.findIndex((l, i) => i > from && l === '  },');
    from = lines.findIndex((l, i) => i > from && /^    (async )?see\b/.test(l));
    return lines.slice(from, to).map(l => l.slice(4)).join('\n');
  }
  // It runs until the next line at the margin that is not a closing bracket.
  let to = from + 1;
  while (to < lines.length && !/^[^\s)}\]]/.test(lines[to])) to++;
  if (/\*\/$/.test(lines[from - 1] ?? '')) while (!/^\/\*/.test(lines[--from]));
  return lines.slice(from, to).join('\n').trimEnd();
}
const piece = (title: string, file: File, ...names: string[]): Piece => ({ title, file: `src/core/${file}.ts`, code: names.map(n => cut(file, n)).join('\n\n') });

const AFTER_SEEING = () => [
  piece('Put several models together', 'seeing', 'merge'),
  piece('Follow things over time, to get their speed', 'seeing', 'Tracker', 'sure', 'predict', 'correct'),
];
const AROUND_DECIDING = () => [
  piece('Before: add the space around things', 'road', 'pad'),
  piece('Before: line everything up with the road', 'road', 'roadView'),
  piece('During: imagine driving a path', 'imagine', 'imagine'),
  piece('During: measure the space left', 'road', 'clearance', 'boxGap'),
  piece('After: the emergency brake', 'brake', 'emergencyBrake'),
  piece('After: turn the path into steering and braking', 'drive', 'drive'),
];

const READING: Record<string, () => Omit<Reading, 'shared'>> = {
  truth: () => ({
    steps: ['Ask the simulator where everything is, how big it is and how fast it moves.', 'Turn those positions into metres from the car.', 'Nothing is estimated, so there is nothing to get wrong.'],
    pieces: [piece('The model', 'seeing', 'id:truth')],
  }),
  lidar: () => ({
    steps: ['Send out one ring of laser beams and note where each one hits.', 'Walk around the ring. When two hits next to each other are far apart, start a new group.', 'Cut groups that are both wide and long, because nothing on the street is.', 'Fit a box around each group. Only the near side was hit, so the depth is a guess from the width.'],
    pieces: [piece('The model', 'seeing', 'id:lidar'), piece('Group the hits and fit boxes', 'seeing', 'cluster', 'split'), piece('How the beams are simulated', 'world', 'lidar', 'rayBox')],
    python: 'Group lidar points',
  }),
  yolo: () => ({
    steps: ['Pad the 640 by 360 camera picture to a square and split it into red, green and blue planes.', 'Run the network. This is the part that was trained: about 2.3 million numbers, learned from everyday photos. It is a file, not code, so there is nothing to read inside it.', 'It gives back rows of left, top, right, bottom, score and class. Drop the unsure ones and the classes a street does not have.', 'Join a person and a bicycle into one cyclist.', 'Use the lens and the bottom edge of each box to work out where it stands on the road.'],
    pieces: [piece('The model', 'camera-models', 'id:yolo'), piece('Read the answer of the network', 'camera-models', 'readBoxes'), piece('From a box in the picture to metres on the road', 'pixels', 'placeBox', 'toGround')],
  }),
  twin: () => ({
    steps: ['Split the camera picture into red, green and blue planes.', 'Run the network. This is the part that was trained, on dashcam video. It is a file with about 0.4 million learned numbers, not code.', 'It gives two scores per pixel for "road" and two for "lane paint". The higher one wins.', 'Look up each half metre of road in that picture, to get a map of free road from above.', 'Follow the painted pixels from near to far, to get lane lines in metres.'],
    pieces: [piece('The model', 'camera-models', 'id:twin', 'winner'), piece('Free road from above', 'pixels', 'groundGrid'), piece('Lane lines in metres', 'pixels', 'lanesFrom')],
  }),
  pilot: () => ({
    steps: ['Keep the lower part of the camera picture at half size, plus the same from 0.3 seconds ago so movement shows.', 'Run the network on both, with the speed and the steering angle. It was trained by copying "Sample and score" with perfect sight, on drives made in this simulator.', 'It was given 20 typical paths and learned two things: which one fits the picture, and how to bend it to fit better.', 'If the paths that end in a stop hold enough of the vote, stop.', 'Otherwise drive the path with the biggest share, leaning a little toward the one it was already following.'],
    pieces: [piece('Seeing: run the network', 'end-to-end', 'PILOT_SEES'), piece('Seeing: get the picture ready', 'end-to-end', 'smaller'), piece('Seeing: read the answer', 'end-to-end', 'readPlans', 'readRoad'), piece('Deciding: pick a path', 'end-to-end', 'PILOT_DECIDES')],
  }),
  rules: () => ({
    steps: ['For each of the three lanes, go down a list of checks: is it blocked, is it too far away, is a car alongside?', 'If the current lane is blocked, take the first lane that passes every check.', 'Slow down for whatever is ahead, using the distance needed to brake.', 'If someone is walking into the way, stop short of them.'],
    pieces: [piece('The model', 'deciding', 'rules')], python: 'Follow rules',
  }),
  sample: () => ({
    steps: ['Draw 104 moves: 13 sideways offsets, 2 turn lengths and 4 speeds.', 'Imagine driving each one for 4.4 seconds.', 'Give each a cost for space, time, smoothness and leaving the lane, and a very high cost for a crash.', 'Drive the cheapest.'],
    pieces: [piece('The model', 'deciding', 'sample'), piece('The shape of a move', 'road', 'slideTo', 'hermite')], python: 'Score many paths',
  }),
  astar: () => ({
    steps: ['Lay a grid over the road, 2 m long and 0.5 m wide per cell.', 'Start at the car. Always continue from the cell with the lowest cost so far plus a guess of what is left.', 'Skip cells where the car would touch something. Cells close to things cost more.', 'At the far end, follow the cells back to get the route, then smooth it.', 'If nothing gets through, search again with less space around things.'],
    pieces: [piece('The model', 'deciding', 'astar', 'squeeze')],
  }),
  mppi: () => ({
    steps: ['Take the last plan and shake it randomly, 160 times to start with.', 'Imagine driving each one and add up its cost.', 'Turn costs into weights. The lower the cost, the higher the weight, and the temperature sets how strict that is.', 'The new plan is the average of all of them, by weight.'],
    pieces: [piece('The model', 'deciding', 'mppi'), piece('Costs to weights', 'deciding', 'softmin'), piece('A smooth path through a few points', 'road', 'throughKnots')],
  }),
  imitate: () => ({
    steps: ['Make up example drives that fit this scene. They stand in for a log of real drivers, so no network is trained here.', 'Give each one a weight for how likely a person would drive it.', 'Average them into one path. If it may give more answers, group similar drives first and average each group.', 'Drive the likeliest answer.'],
    pieces: [piece('The model', 'deciding', 'imitate', 'blend'), piece('The example drives', 'deciding', 'demonstrations')],
  }),
  diffusion: () => ({
    steps: ['Make up example drives that fit this scene. They stand in for training data, so no network is trained here.', 'Start from a path that is mostly noise.', 'Compare it with every example, and average the examples by how close they are. That is the best guess of the clean path.', 'Move toward the guess and lower the noise. Repeat for each denoising step.', 'What is left is one path that looks like the examples.'],
    pieces: [piece('The model', 'deciding', 'diffusion'), piece('The example drives', 'deciding', 'demonstrations')],
  }),
};

export function reading(id: string, kind: 'seeing' | 'deciding'): Reading {
  // End-to-end skips the steps in between. Only the brake and the wheels come after it.
  if (id === 'pilot') return { ...READING[id](), shared: kind === 'deciding' ? AROUND_DECIDING().filter(p => p.title.startsWith('After')) : [] };
  return { ...READING[id](), shared: kind === 'deciding' ? AROUND_DECIDING() : id === 'truth' ? [] : AFTER_SEEING() };
}
