import { CARE } from '../core/sim';
import type { Setup } from '../core/types';
import type { Template } from './store';
const setup = (seeing: string[], deciding: string, more: Partial<Setup> = {}): Setup => ({ seeing, deciding, options: {}, seeDelay: 0, decideDelay: 0, ...CARE, ...more });
export const START = setup(['truth'], 'diffusion');
export const BUILT_IN: (Template & { watch: string })[] = [
  { id: 'rulebook', name: 'Rulebook', scenario: 'works', setup: setup(['truth'], 'rules'),
    about: 'If-then rules, the way early self-driving cars worked. Every move can be traced to one rule.',
    watch: 'It gets past the first barrier, then waits forever at the second. No rule covers crossing two lanes.' },
  { id: 'classic', name: 'Classic pipeline', scenario: 'traffic', setup: setup(['lidar'], 'sample', { seeDelay: 50, decideDelay: 50 }),
    about: 'Lidar finds the objects, then a planner scores many paths and drives the cheapest. Most robotics courses teach this.',
    watch: 'It waits for the cars coming up from behind before it pulls out.' },
  { id: 'camera', name: 'Camera only', scenario: 'truck', setup: setup(['yolo', 'twin'], 'sample'),
    about: 'Two small networks look at the camera picture. One names cars and people, the other finds lanes and free road.',
    watch: 'Distances come from pixels, so far things jump about and settle as the car gets closer. Then try "Traffic from behind", which this camera cannot see. Adding lidar fixes that.' },
  { id: 'endtoend', name: 'End-to-end', scenario: 'truck', setup: setup(['pilot'], 'pilot'),
    about: 'One network goes from the camera picture straight to paths. Nothing in between says "that is a truck".',
    watch: 'It finds a way around the truck without ever naming it. Press "Explain this decision" to see the paths it voted on. Then try "Traffic from behind": its camera only looks forward, so it does not know about those cars until they pass.' },
  { id: 'learned', name: 'Learned driver', scenario: 'truck', setup: setup(['truth'], 'diffusion'),
    about: 'Learns from example drives and cleans up noise until one path is left. Many recent research planners work this way.',
    watch: 'The faint paths start on both sides of the truck, then settle on one.' },
  { id: 'average', name: 'Why averaging fails', scenario: 'truck', setup: setup(['truth'], 'imitate'),
    about: 'Copies the average of many drivers. Half went left and half went right, so the average goes straight.',
    watch: 'It drives straight at the truck, then stops with nowhere to go. Set "Answers it may give" to 3 and try again.' },
];
