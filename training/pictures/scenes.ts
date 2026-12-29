/* Streets to photograph. Half are moments from the site's own situations, half are random
   mixes, so the detector also meets things in places no situation puts them. */
import { makeRng } from '../../src/core/math';
import { clearance } from '../../src/core/road';
import { SCENARIOS, World } from '../../src/core/world';
import type { Scenario } from '../../src/core/world';
import type { Kind, Rng } from '../../src/core/types';

/** The names the detector learns, in this order. They are the site's own kinds. */
export const KINDS = ['person', 'cyclist', 'car', 'van', 'truck', 'cargo', 'barrier'] as const satisfies Kind[];
type Named = (typeof KINDS)[number];
/** Things the current detector misses come up more often. */
const OFTEN: [Named, number][] = [['person', 2], ['cyclist', 3], ['car', 1], ['van', 1.5], ['truck', 1.5], ['cargo', 2], ['barrier', 3]];
const SHIRTS = ['#8C3B4A', '#2F5D8C', '#C98A2B', '#D08A1E', '#3D6B4F', '#E4E0D6', '#2B2B31', '#7A4E8C'];

const choose = <T>(r: Rng, from: readonly T[]) => from[Math.floor(r() * from.length)];
function anyKind(r: Rng): Named {
  let left = r() * OFTEN.reduce((s, [, w]) => s + w, 0);
  return OFTEN.find(([, w]) => (left -= w) < 0)?.[0] ?? 'car';
}
/** Put one to seven things on the road ahead. */
function mixture(r: Rng): Scenario {
  const actors = Array.from({ length: 1 + Math.floor(r() * 7) }, () => {
    const kind = anyKind(r), x = r.range(7, 60);
    // People stand and walk anywhere. Everything else keeps roughly to a lane.
    const y = kind === 'person' ? r.range(-7, 7) : kind === 'barrier' ? r.range(-2.3, 2.3) : choose(r, [-3.5, 0, 3.5]) + r.range(-0.6, 0.6);
    return { kind, x, y, ...(kind === 'person' && r() < 0.6 ? { walks: { speed: 1.4, when: -1, until: y > 0 ? -7 : 7 } } : {}) };
  });
  return { id: 'mixture', name: '', about: '', goal: 0, hazard: 0, actors };
}
/** The street in one picture. The same seed always gives the same street. */
export function streetFor(seed: number): World {
  const r = makeRng(seed * 7919 + 13);
  for (;;) {
    const random = r() < 0.5, world = new World(random ? mixture(r) : choose(r, SCENARIOS), Math.floor(r() * 1e9)), car = world.car;
    // Let the street play until the car would be at the chosen spot.
    const stop = random ? r.range(0, 3) : r.range(0, 72);
    while (car.x < stop) { car.x += car.speed * 0.1; world.move(0.1); }
    car.y = r() < 0.6 ? choose(r, [-3.5, 0, 3.5]) + r.range(-0.4, 0.4) : r.range(-4, 4);
    car.heading = r.normal() * 0.06;
    for (const a of world.actors) {
      if (a.kind === 'person' || a.kind === 'cyclist') a.color = choose(r, SHIRTS);
      if (random && a.kind === 'barrier') a.width = r.range(2, 6.6);
    }
    const apart = world.actors.every((a, i) => world.actors.every((b, j) => j <= i || Math.abs(a.x - b.x) > (a.length + b.length) / 2 || Math.abs(a.y - b.y) > (a.width + b.width) / 2));
    const solid = world.actors.map(a => ({ kind: a.kind, x: a.x, y: a.y, len: a.length, wid: a.width, vx: 0, vy: 0 }));
    if ((apart || !random) && clearance(car.x, car.y, car.heading, solid) > 0.3) return world;
  }
}
