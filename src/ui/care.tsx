import { CARE, careOf } from '../core/sim';
import type { Care } from '../core/sim';
import type { OptionSpec, Setup } from '../core/types';
import { Card, Choice, Slider } from './parts';

const SPACE: OptionSpec = { key: 'margin', label: 'Space around things', help: 'Added on every side of whatever it recognizes. Too much can close a gap it needs.', min: 0, max: 1.5, step: 0.1, value: CARE.margin, unit: 'm' };
export const SpaceSlider = ({ value, onChange }: { value: number; onChange(v: number): void }) => <Slider spec={SPACE} value={value} onChange={onChange} />;

/** The guards that sit around every way of deciding. */
export function CareCard({ setup, onChange }: { setup: Setup; onChange(s: Setup): void }) {
  const care: Care = careOf(setup);
  return <Card title="Safety">
    <SpaceSlider value={care.margin} onChange={margin => onChange({ ...setup, margin })} />
    <div class="list"><Choice tick on={care.brake} name="Emergency brake" tag={care.brake ? 'On' : 'Off'} onPick={() => onChange({ ...setup, brake: !care.brake })} /></div>
    <p>Checks every plan before driving it, and stops the car when the path would hit something it sees.</p>
  </Card>;
}
