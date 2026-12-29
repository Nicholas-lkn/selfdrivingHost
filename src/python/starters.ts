/* Files to start from in the editor. */
import type { OwnModel } from '../core/types';
import blankDecider from './starters/blank_decider.py?raw';
import blankSeer from './starters/blank_seer.py?raw';
import followRules from './starters/follow_rules.py?raw';
import groupLidar from './starters/group_lidar.py?raw';
import findByColour from './starters/find_by_colour.py?raw';
import scorePaths from './starters/score_paths.py?raw';

export interface Starter { name: string; kind: OwnModel['kind']; code: string }
export const STARTERS: Starter[] = [
  { name: 'Score many paths', kind: 'deciding', code: scorePaths },
  { name: 'Follow rules', kind: 'deciding', code: followRules },
  { name: 'Blank decider', kind: 'deciding', code: blankDecider },
  { name: 'Find by colour, with OpenCV', kind: 'seeing', code: findByColour },
  { name: 'Group lidar points', kind: 'seeing', code: groupLidar },
  { name: 'Blank seer', kind: 'seeing', code: blankSeer },
];
