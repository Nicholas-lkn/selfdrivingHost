import { useEffect, useState } from 'preact/hooks';
import { DECIDING } from '../core/deciding';
import { decideWith, END_TO_END, seeWith } from '../core/end-to-end';
import type { Halves } from '../core/end-to-end';
import { decidingModel, missing, optionsFor, seeingModel } from '../core/sim';
import { SEEING } from '../core/seeing';
import type { Setup } from '../core/types';
import { FREE, LANE, LIME, SEEN } from '../view/colors';
import { thoughtAt } from '../view/street';
import { CareCard } from './care';
import { SeeCode } from './code-view';
import type { Reader } from './code-view';
import { Arrow, Card, Choice, Slider } from './parts';
import type { Editing } from './editor';
import { player } from './player';
import { myModels } from './store';
import { statsOf, wayOf } from './words';

/** Redraw a component a few times a second while something is playing, and on every change. */
export function usePlayer() {
  const [, set] = useState(0);
  useEffect(() => {
    const bump = () => set(n => n + 1), off = player.subscribe(bump), timer = setInterval(() => { if (player.playing) bump(); }, 100);
    return () => { off(); clearInterval(timer); };
  }, []);
  return player;
}

/** What the car has decided, or how the run ended. */
export function DecisionSign() {
  const p = usePlayer(), run = p.run, thought = run?.thoughts[thoughtAt(run, p.time)];
  const s = run?.stats, end = p.atEnd && run?.outcome, ended = end || run?.error;
  const text = run?.error ? run.error : end === 'hit' ? `It hit the ${run!.hit}.` : end === 'stuck' ? 'It got stuck and gave up.' : end === 'finished' ? `It made it in ${s!.time.toFixed(1)} s.` : thought?.plan.reason ?? 'Starting up.';
  return <div class={'sign' + (end === 'hit' || run?.error ? ' bad' : end === 'stuck' ? ' stuck' : '')}>
    {thought && !ended && <Arrow way={wayOf(thought.plan.path, thought.plan.speed, thought)} />}
    <p aria-live={p.playing ? 'off' : 'polite'}>{text}</p>
  </div>;
}

export function KeyRow({ setup }: { setup: Setup }) {
  const has = new Set(setup.seeing.flatMap(id => seeingModel(id, setup)?.provides ?? [])), exact = setup.seeing.some(id => seeingModel(id, setup)?.exact), named = exact || setup.seeing.includes('yolo') || Object.values(setup.own ?? {}).some(m => m.kind === 'seeing'), vague = !exact && (setup.seeing.includes('lidar') || (has.has('free_road') && has.has('lanes')));
  const keys: [string, string][] = [];
  if (named) keys.push(['Car', SEEN.car], ['Truck or van', SEEN.truck], ['Person', SEEN.person], ['Cyclist', SEEN.cyclist]);
  if (exact) keys.push(['Barrier or cargo', SEEN.barrier]);
  if (vague) keys.push(['Something, type unknown', SEEN.unknown]);
  if (has.has('lanes')) keys.push(['Lane line', LANE]);
  if (has.has('free_road') || has.has('plans')) keys.push(['Free road', FREE]);
  keys.push(['Path considered', LIME], ['Path chosen', '#FFFFFF']);
  return <div class="keys">{keys.map(([name, c]) => <span key={name}><i style={{ background: c }} />{name}</span>)}</div>;
}

export function Timeline() {
  const p = usePlayer(), run = p.run, total = p.over ? Math.max(0.05, p.edge) : Math.max(p.edge, 15), pct = (t: number) => (100 * t) / total + '%';
  return <>
    <div class="track">
      <i style={{ width: pct(p.edge) }} class="made" /><i style={{ width: pct(p.time) }} class="played" />
      {run?.setups.slice(1).map(s => <b key={s.t} style={{ left: pct(s.t) }} />)}
      <input type="range" aria-label="Moment in the run, in seconds" min={0} max={total} step={0.05} value={p.time} onInput={e => p.seek(+e.currentTarget.value)} />
    </div>
    <span class="clock">{p.time.toFixed(1)} s</span>
  </>;
}
/** Things worth knowing about this run, shown only when they are true. */
export function RunNotes() {
  const p = usePlayer(), swaps = (p.run?.setups.length ?? 1) - 1;
  return <>{swaps > 0 && ` Mixed run, ${swaps} swap${swaps > 1 ? 's' : ''}. Restart to get one you can compare.`}{p.playing && p.rate < 0.9 && ` Playing at ${p.rate.toFixed(1)}x real time.`}</>;
}

export function StatRow() {
  const p = usePlayer();
  return <section class="stats" aria-label="How this run went">{p.run && statsOf(p.run).map(s => <div key={s.name}><span>{s.name}</span><strong class={s.bad ? 'bad' : ''}>{s.value}</strong><small>{s.note}</small></div>)}</section>;
}

/** The last pair of halves someone had, for when they leave end-to-end again. */
let before: Halves = { seeing: ['truth'], deciding: 'sample' };

export function Panels({ setup, loading, onChange, onEdit, onRead }: { setup: Setup; loading: string; onChange(s: Setup): void; onEdit(e: Editing): void; onRead(r: Reader): void }) {
  // Own models from the list, plus any a saved run brought along.
  const own = [...myModels(), ...Object.values(setup.own ?? {}).filter(m => !myModels().some(q => q.id === m.id))], seeOwn = own.filter(m => m.kind === 'seeing'), decideOwn = own.filter(m => m.kind === 'deciding');
  const decider = decidingModel(setup.deciding, setup)!, need = missing(setup);
  if (setup.deciding !== END_TO_END && !setup.seeing.includes(END_TO_END)) before = { seeing: setup.seeing, deciding: setup.deciding };
  const toggle = (id: string) => onChange(seeWith(setup, setup.seeing.includes(id) ? setup.seeing.filter(s => s !== id) : [...SEEING, ...seeOwn].map(m => m.id).filter(m => m === id || setup.seeing.includes(m)), before));
  const pick = (id: string) => decideWith(setup, id, before);
  const option = (id: string, key: string, v: number) => onChange({ ...setup, options: { ...setup.options, [id]: { ...setup.options[id], [key]: v } } });
  const speeds = usePlayer().speeds, took = setup.seeing.map(id => speeds[seeingModel(id, setup)?.network ?? '']).filter(Boolean), real = Math.round(took.reduce((a, b) => a + b, 0) / 10) * 10;
  const words: Record<string, string> = { objects: 'cars and people', lanes: 'lanes', free_road: 'free road', plans: 'whole paths' };
  const camera = setup.seeing.some(id => seeingModel(id, setup)?.network), helper = (n: string) => SEEING.find(m => (!camera || m.network) && m.provides.includes(n as never))?.name;
  const delay = (key: 'seeDelay' | 'decideDelay', label: string, help: string) => <Slider spec={{ key, label, help, min: 0, max: 600, step: 10, value: 0, unit: 'ms' }} value={setup[key]} onChange={v => onChange({ ...setup, [key]: v })} />;
  return <>
    <Card title="Seeing">
      <div class="choices">{[...SEEING, ...seeOwn].map(({ id, name }) => { const m = seeingModel(id, setup), mine = setup.own?.[id]; return <Choice key={id} many group="seeing" on={setup.seeing.includes(id)} name={name} tag={m?.tag ?? 'Your Python'} onPick={() => toggle(id)}>{m && <>
        <p>{m.about}</p>
        {!setup.own?.[id] && <SeeCode onOpen={() => onRead({ kind: 'seeing', id })} />}
        {m.options.map(o => <Slider key={o.key} spec={o} value={optionsFor(m, setup)[o.key]} onChange={v => option(id, o.key, v)} />)}
        {mine && <button type="button" class="btn" onClick={() => onEdit({ kind: 'seeing', model: mine })}>Edit {name}</button>}
      </>}</Choice>; })}</div>
      {need.length > 0 && <p class="warning" role="status">{setup.seeing.length ? `${decider.name} needs ${need.map(n => words[n]).join(' and ')}. Turn on ${helper(need[0])}, or see how it does without.` : 'Nothing is seeing the street. Turn on a model, or watch it drive blind.'}</p>}
      {loading && <p class="loading" role="status">{loading}</p>}
      {delay('seeDelay', 'Time to see', 'How old the picture is by the time the car can use it.')}
      {took.length > 0 && <div class="row"><p>Its networks really take about {Math.round(took.reduce((a, b) => a + b, 0))} ms on this computer.</p><button type="button" class="btn" disabled={setup.seeDelay === Math.min(600, real)} onClick={() => onChange({ ...setup, seeDelay: Math.min(600, real) })}>Use that</button></div>}
      <button type="button" class="btn" onClick={() => onEdit({ kind: 'seeing' })}>Write your own in Python</button>
    </Card>
    <CareCard setup={setup} onChange={onChange} />
    <Card title="Deciding">
      <div class="choices">{[...DECIDING, ...decideOwn].map(({ id, name }) => { const m = decidingModel(id, setup), mine = own.find(q => q.id === id), kept = setup.own?.[id]; return <Choice key={id} group="deciding" on={id === setup.deciding} name={name} tag={m?.tag ?? 'Your Python'} onPick={() => onChange({ ...pick(id), ...(mine && { own: { ...setup.own, [id]: mine } }) })}>{m && <>
        <p>{m.about}</p>
        <code class="formula">{m.formula}</code>
        {m.tag === 'Learned' && <p class="small">This one copies simulated example drives made up on the spot. It is not a trained network yet.</p>}
        {!setup.own?.[id] && <SeeCode onOpen={() => onRead({ kind: 'deciding', id })} />}
        {m.options.map(o => <Slider key={o.key} spec={o} value={optionsFor(m, setup)[o.key]} onChange={v => option(id, o.key, v)} />)}
        {kept && <button type="button" class="btn" onClick={() => onEdit({ kind: 'deciding', model: kept })}>Edit {name}</button>}
      </>}</Choice>; })}</div>
      {delay('decideDelay', 'Thinking time', 'How long the car keeps following its old plan while it thinks.')}
      <button type="button" class="btn" onClick={() => onEdit({ kind: 'deciding' })}>Write your own in Python</button>
    </Card>
  </>;
}
