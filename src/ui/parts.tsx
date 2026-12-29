import type { ComponentChildren } from 'preact';
import type { OptionSpec } from '../core/types';
import { show } from './words';

export function Slider({ spec, value, onChange }: { spec: OptionSpec; value: number; onChange(v: number): void }) {
  const id = 'option-' + spec.key;
  return <div class="slider" title={spec.help}>
    <div><label for={id}>{spec.label}</label><output for={id}>{show(value, spec.step)}{spec.unit && ' ' + spec.unit}</output></div>
    <input id={id} type="range" min={spec.min} max={spec.max} step={spec.step} value={value} onInput={e => onChange(+e.currentTarget.value)} />
    <p class="small">{spec.help}</p>
  </div>;
}
export function Choice({ on, name, tag, tick, onPick }: { on: boolean; name: string; tag: string; tick?: boolean; onPick(): void }) {
  return <button type="button" class="choice" aria-pressed={on} onClick={onPick}><b>{tick && <span class="tick" aria-hidden="true">{on ? '✓' : '+'}</span>}{name}</b><span>{tag}</span></button>;
}
export const Card = ({ title, children }: { title: string; children: ComponentChildren }) => <section class="card"><h2>{title}</h2>{children}</section>;
