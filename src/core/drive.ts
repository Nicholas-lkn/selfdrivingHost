/* Driving: turn a plan into steering and braking. The same for every model. */
import { CAR } from './road';
import { clamp } from './math';
import type { Car, Point } from './types';

export function drive(car: Car, path: Point[], speed: number, dt: number, hard = false) {
  // Find where we are along the path, then aim at a point a little further on.
  let best = 1e9, seg = 0, along = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i], dx = path[i + 1][0] - ax, dy = path[i + 1][1] - ay, L2 = dx * dx + dy * dy || 1e-9;
    const u = clamp(((car.x - ax) * dx + (car.y - ay) * dy) / L2, 0, 1), ex = ax + u * dx - car.x, ey = ay + u * dy - car.y, d = ex * ex + ey * ey;
    if (d < best) { best = d; seg = i; along = u; } else if (d > best + 60) break;   // well past the nearest point
  }
  let left = clamp(car.speed * 0.75, 3.2, 8), target = path[path.length - 1];
  for (let i = seg; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), rest = L * (i === seg ? 1 - along : 1);
    if (rest >= left) { const u = 1 - (rest - left) / (L || 1); target = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; break; }
    left -= rest;
  }
  const dx = target[0] - car.x, dy = target[1] - car.y, dist = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx) - car.heading;
  const want = dist < 0.5 ? 0 : clamp(Math.atan((2 * CAR.wheelbase * Math.sin(angle)) / dist), -CAR.maxSteer, CAR.maxSteer);
  car.steer += clamp(want - car.steer, -1.3 * dt, 1.3 * dt);
  // `hard` is the emergency brake: full force until the car stands still.
  car.accel = hard ? Math.max(-6, -car.speed / dt) : clamp((speed - car.speed) * 1.5, -6, 2.5);
  car.speed = clamp(car.speed + car.accel * dt, 0, 14);
  car.heading += (car.speed / CAR.wheelbase) * Math.tan(car.steer) * dt;
  car.x += car.speed * Math.cos(car.heading) * dt;
  car.y += car.speed * Math.sin(car.heading) * dt;
}
