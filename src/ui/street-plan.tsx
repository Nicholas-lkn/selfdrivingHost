/* The street from above, flat. Saved runs draw paths on it, and templates show what is in the way. */
import type { ComponentChildren } from 'preact';

const S = 10, LEFT = -4, LENGTH = 98, WIDTH = 17;
/** Metres on the street to units in the drawing. */
export const plan = { scale: S, height: WIDTH * S, x: (x: number) => (x - LEFT) * S, y: (y: number) => (WIDTH / 2 - y) * S };

/** A box standing on the street, such as a car, centred on x and y. */
export const Footprint = ({ x, y, length, width, fill }: { x: number; y: number; length: number; width: number; fill: string }) =>
  <rect x={plan.x(x - length / 2)} y={plan.y(y + width / 2)} width={length * S} height={width * S} rx="4" fill={fill} stroke="#1B211F" />;

export function StreetPlan({ label, wide, children }: { label: string; wide?: boolean; children: ComponentChildren }) {
  return <svg class={wide ? 'map' : ''} viewBox={`0 0 ${LENGTH * S} ${WIDTH * S}`} role="img" aria-label={label}>
    <rect width="100%" height="100%" fill="#6A7174" /><rect width="100%" height={0.3 * S} fill="#B9B6AE" /><rect y={(WIDTH - 0.3) * S} width="100%" height={0.3 * S} fill="#B9B6AE" />
    {[5.25, -5.25].map(y => <line key={y} x1="0" x2="100%" y1={plan.y(y)} y2={plan.y(y)} stroke="#F2F2EE" stroke-width="1.4" />)}
    {[1.75, -1.75].map(y => <line key={y} x1="0" x2="100%" y1={plan.y(y)} y2={plan.y(y)} stroke="#F2F2EE" stroke-width="1.4" stroke-dasharray="26 34" />)}
    <line x1={plan.x(88)} x2={plan.x(88)} y1={plan.y(5.25)} y2={plan.y(-5.25)} stroke="#FFFFFF" stroke-width="5" stroke-dasharray="6 6" />
    {children}
  </svg>;
}
