/* The last check before driving, the same for every way of deciding. Real cars have one too:
   a simple emergency brake that does not trust the planner. */
import { imagine } from './imagine';
import { onRoad, roadView } from './road';
import { toWorld } from './math';
import type { DeciderCar, Plan, Scene } from './types';

const HARDEST = 5;        // m/s² the brakes can be counted on for
const REACT = 0.5;        // seconds of spare time
const TOUCH = 0.2;        // metres that count as a hit

/** Follow the plan in mind. If it would hit something and there is only just time to stop, stop. */
export function emergencyBrake(plan: Plan, seen: Scene, car: DeciderCar): Plan {
  if (plan.speed <= 0.1 && car.speed <= 0.1) return plan;
  const view = roadView(seen, car), objects = onRoad(view.objects).map(o => ({ ...o, len: o.len + 2 * TOUCH, wid: o.wid + 2 * TOUCH }));
  const path = plan.path.map(p => toWorld(view.ego, p[0], p[1]));
  const ahead = car.speed / HARDEST + REACT + 0.5, go = imagine(path, view.ego, plan.speed, objects, ahead);
  if (go.hitTime > car.speed / HARDEST + REACT) return plan;
  // Stopping can put the car right in someone's way. If only driving on misses them, drive on.
  if (go.space + TOUCH > 0.05 && imagine(path, view.ego, 0, objects, ahead, true).space + TOUCH < go.space + TOUCH - 0.05) return plan;
  return { ...plan, speed: 0, braked: true, reason: `Emergency brake: this path hits something in ${go.hitTime.toFixed(1)} s.` };
}
