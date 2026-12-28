import type { ComponentChildren } from 'preact';
import type { Side } from '../core/road';
import type { OptionSpec } from '../core/types';
import { show } from './words';

export function Slider({ spec, value, onChange }: { spec: OptionSpec; value: number; onChange(v: number): void }) {
  const id = 'option-' + spec.key;
  return <div class="slider" title={spec.help}>
    <label for={id}>{spec.label}</label><output for={id}>{show(value, spec.step)}{spec.unit && ' ' + spec.unit}</output>
    <input id={id} type="range" min={spec.min} max={spec.max} step={spec.step} value={value} onInput={e => onChange(+e.currentTarget.value)} />
    <p class="small">{spec.help}</p>
  </div>;
}
/** One model in a list. Models that can be on together are checkboxes, the rest are radio buttons. The picked one opens to show its settings. */
export function Choice({ on, name, tag, group, many, onPick, children }: { on: boolean; name: string; tag: string; group: string; many?: boolean; onPick(): void; children?: ComponentChildren }) {
  return <div class={on ? 'picked' : ''}>
    <label class="choice"><input type={many ? 'checkbox' : 'radio'} name={group} checked={on} onChange={onPick} /><span>{name}</span><small>{tag}</small></label>
    {on && children && <div class="model">{children}</div>}
  </div>;
}
export const Card = ({ title, children }: { title: string; children: ComponentChildren }) => <section class="card"><h2>{title}</h2>{children}</section>;
/** The arrow a guide sign would carry for this decision. */
export function Arrow({ way }: { way: Side }) {
  return <svg viewBox="0 0 40 40" aria-hidden="true">{way === 'stop' ? <path d="M13 4h14l9 9v14l-9 9H13l-9-9V13z M12 20h16" /> : way === 'straight' ? <path d="M20 38V5 M8 17 20 5l12 12" />
    : <path d="M28 38V24L8 9 M7 25V8h17" transform={way === 'right' ? 'matrix(-1 0 0 1 40 0)' : undefined} />}</svg>;
}
