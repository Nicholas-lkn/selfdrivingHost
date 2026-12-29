/* Several setups over the same streets, so one lucky drive does not decide. */
import { useRef, useState } from 'preact/hooks';
import { middle, resultOf, versus } from '../core/compare';
import type { Result } from '../core/compare';
import { decideWith, END_TO_END } from '../core/end-to-end';
import { DECIDING } from '../core/deciding';
import { SEEING } from '../core/seeing';
import { decidingModel, seeingModel } from '../core/sim';
import type { RunConfig, Setup } from '../core/types';
import { SCENARIOS } from '../core/world';
import { Engine, engine } from '../engine/client';
import { Card } from './parts';
import { myModels, myTemplates, withOwn } from './store';
import { BUILT_IN } from './templates';
import { changes, setupName } from './words';

const MOST = 6;
/** What sees when a setup leaves end-to-end. */
const BEFORE = { seeing: ['yolo', 'twin'], deciding: 'sample' };
interface Row { setup: Setup; results: Result[]; error: string }
interface Kept { rows: Row[]; streets: number; everywhere: boolean; done: { scenario: string; streets: number; everywhere: boolean } | null }
// Kept while someone looks at another page.
let kept: Kept | null = null;
const same = (a: Setup, b: Setup) => JSON.stringify(withOwn(a)) === JSON.stringify(withOwn(b));
const MEASURES: { name: string; unit: string; digits: number; good: string; of(r: Result): number | null }[] = [
  { name: 'Closest pass', unit: ' m', digits: 1, good: 'more is safer', of: r => r.closest },
  { name: 'Time to finish', unit: ' s', digits: 1, good: 'finished drives only', of: r => r.time },
  { name: 'Hardest swerve', unit: ' m/s²', digits: 1, good: 'less is smoother', of: r => r.swerve },
  { name: 'Reaction time', unit: ' s', digits: 1, good: 'less is quicker', of: r => r.reaction },
  { name: 'Found', unit: '%', digits: 0, good: 'of things in view', of: r => (r.found === null ? null : r.found * 100) },
];
let helpers: Engine[] = [];

export function Compare({ setup, scenario, prepare, onWatch }: { setup: Setup; scenario: string; prepare(s: Setup): Promise<void>; onWatch(c: RunConfig): void }) {
  const [state, set] = useState<Kept>(() => (kept ??= { rows: [setup, ...['rules', 'sample'].filter(d => d !== setup.deciding).map(d => withOwn(decideWith(setup, d, BEFORE)))].map(s => ({ setup: s, results: [], error: '' })), streets: 10, everywhere: false, done: null }));
  const [count, setCount] = useState<{ at: number; of: number } | null>(null), [note, setNote] = useState(''), [over, setOver] = useState(''), job = useRef(0);
  const keep = (next: Partial<Kept>) => { kept = { ...kept!, ...next }; set(kept); };
  const { rows, streets, everywhere, done } = state, busy = count !== null;
  const stale = done && (done.everywhere !== everywhere || done.streets !== streets || (!everywhere && done.scenario !== scenario));

  const own = myModels(), choices: { group: string; items: { name: string; setup: Setup }[] }[] = [
    { group: 'From the workspace', items: [{ name: 'What the workspace has now', setup }] },
    { group: 'Workspace seeing, another way of deciding', items: [...DECIDING, ...own.filter(m => m.kind === 'deciding')].filter(m => m.id !== setup.deciding).map(m => ({ name: m.name, setup: decideWith(setup, m.id, BEFORE) })) },
    { group: 'Workspace deciding, another way of seeing', items: [...SEEING, ...own.filter(m => m.kind === 'seeing')].filter(m => setup.seeing.join() !== m.id && m.id !== END_TO_END && setup.deciding !== END_TO_END).map(m => ({ name: m.name, setup: { ...setup, seeing: [m.id] } })) },
    { group: 'Templates', items: [...BUILT_IN, ...myTemplates()].map(t => ({ name: t.name, setup: t.setup })) },
  ];
  const all = choices.flatMap(c => c.items);
  const add = (s: Setup) => { const next = withOwn(s); if (!rows.some(r => same(r.setup, next))) keep({ rows: [...rows, { setup: next, results: [], error: '' }] }); };

  const start = async () => {
    const me = ++job.current, where = everywhere ? SCENARIOS.map(s => s.id) : [scenario], jobs: { row: number; config: RunConfig }[] = [];
    // Street by street, so stopping early still leaves a fair comparison.
    for (let seed = 1; seed <= streets; seed++) for (const id of where) rows.forEach((r, row) => jobs.push({ row, config: { scenario: id, seed, setup: r.setup } }));
    const results: Result[][] = rows.map(() => []), errors = rows.map(() => '');
    let at = 0;
    setNote(''); setCount({ at: 0, of: jobs.length });
    keep({ rows: rows.map(r => ({ ...r, results: [], error: '' })), done: { scenario, streets, everywhere } });
    try { for (const r of rows) await prepare(r.setup); } catch (e) { setCount(null); setNote(e instanceof Error ? e.message : String(e)); return; }
    // Networks live in the main engine. Everything else can share a few more.
    const heavy = (s: Setup) => s.seeing.some(id => seeingModel(id, s)?.sensors.includes('camera')), light = jobs.filter(j => !heavy(j.config.setup)), slow = jobs.filter(j => heavy(j.config.setup));
    if (light.length > 6 && !helpers.length) helpers = Array.from({ length: Math.max(0, Math.min(3, (navigator.hardwareConcurrency || 2) - 2)) }, () => new Engine());
    const work = async (e: Engine, queues: (typeof jobs)[]) => {
      for (;;) {
        const next = queues.find(q => q.length)?.shift();
        if (!next || me !== job.current) return;
        if (!errors[next.row]) try {
          const run = await e.headless(next.config);
          if (run.error) errors[next.row] = run.error; else results[next.row].push(resultOf(run));
        } catch (x) { errors[next.row] = x instanceof Error ? x.message : String(x); }
        if (me !== job.current) return;
        at++; setCount({ at, of: jobs.length });
        keep({ rows: rows.map((r, i) => ({ ...r, results: [...results[i]], error: errors[i] })) });
      }
    };
    await Promise.all([work(engine, [slow, light]), ...helpers.map(h => work(h, [light]))]);
    if (me === job.current) setCount(null);
  };
  const stop = () => { job.current++; setCount(null); setNote('Stopped early. Only streets that every setup drove count towards who is ahead.'); };

  const have = rows.filter(r => r.results.length), finished = (r: Row) => r.results.filter(q => q.outcome === 'finished').length;
  const lead = have.length > 1 && !busy ? have.reduce((a, b) => (finished(b) / b.results.length > finished(a) / a.results.length ? b : a)) : null;
  return <main class="wide">
    <Card title="Compare over many streets">
      <p>Each street number moves the obstacles and changes their timing a little. Every setup drives exactly the same streets.</p>
      <ul class="contenders">{rows.map((r, i) => <li key={i}><div><b class="bright">{setupName(r.setup)}</b><small>{changes(r.setup) || 'Default settings'}</small></div><button type="button" class="btn" disabled={busy} aria-label={`Remove ${setupName(r.setup)}`} onClick={() => keep({ rows: rows.filter(q => q !== r) })}>Remove</button></li>)}</ul>
      <div class="row">
        <label class="hide" for="add-setup">Add a setup</label>
        <select id="add-setup" class="dark" disabled={busy || rows.length >= MOST} onChange={e => { const c = all[+e.currentTarget.value]; if (e.currentTarget.value && c) add(c.setup); e.currentTarget.value = ''; }}>
          <option value="">{rows.length >= MOST ? `${MOST} is the most at once` : 'Add a setup'}</option>
          {choices.map(c => <optgroup key={c.group} label={c.group}>{c.items.map(x => <option key={x.name} value={all.indexOf(x)}>{x.name}</option>)}</optgroup>)}
        </select>
        <label for="where">On</label><select id="where" class="dark" disabled={busy} value={everywhere ? 'all' : 'one'} onChange={e => keep({ everywhere: e.currentTarget.value === 'all' })}><option value="one">{SCENARIOS.find(s => s.id === scenario)!.name}</option><option value="all">Every scenario</option></select>
        <label for="streets">Streets each</label><select id="streets" class="dark" disabled={busy} value={streets} onChange={e => keep({ streets: +e.currentTarget.value })}>{[5, 10, 20, 40].map(n => <option key={n} value={n}>{n}</option>)}</select>
        {busy ? <button type="button" class="btn" onClick={stop}>Stop</button> : <button type="button" class="btn solid" disabled={!rows.length} onClick={start}>Drive them all</button>}
        {busy && <progress aria-label="Drives done" value={count.at} max={count.of} />}
        <span role="status">{busy ? `${count.at} of ${count.of} drives` : note}</span>
      </div>
    </Card>
    {have.length > 0 && <section class="card">
      <h2>{done?.everywhere ? 'Every scenario' : SCENARIOS.find(s => s.id === done?.scenario)?.name}, {done?.streets} streets{done?.everywhere ? ' each' : ''}</h2>
      {stale && <p>These results are from before you changed the settings above. Drive them again to update.</p>}
      {lead && <ul class="verdict">{have.filter(r => r !== lead).map((r, i) => <li key={i}>{verdict(lead, r)}</li>)}</ul>}
      <div class="keys"><span><i class="finished" />Finished</span><span><i class="hit" />Hit something</span><span><i class="stuck" />Got stuck</span></div>
      <div class="scroll"><table class="compare"><caption class="hide">Results by setup</caption>
        <thead><tr><th scope="col">Setup</th><th scope="col">Drives that finished</th>{MEASURES.map(m => <th scope="col" key={m.name}>{m.name}<small>{m.good}</small></th>)}</tr></thead>
        <tbody>{have.map((r, i) => <tr key={i}>
          <th scope="row"><b class="bright">{setupName(r.setup)}</b><small>{changes(r.setup) || 'Default settings'}</small>{r.error && <small class="bad">{r.error}</small>}</th>
          <td><Ends results={r.results} /></td>
          {MEASURES.map(m => <td key={m.name}><Strip measure={m} results={r.results} all={have.flatMap(q => q.results)} onOver={setOver} onPick={q => onWatch({ scenario: q.scenario, seed: q.seed, setup: r.setup })} /></td>)}
        </tr>)}</tbody></table></div>
      <p class="small" role="status">{over || 'Each dot is one drive, and the bar marks the middle one. Press a dot to watch that drive.'}</p>
    </section>}
    {rows.filter(r => r.error && !r.results.length).map((r, i) => <p class="warning" key={i}>{r.error}</p>)}
  </main>;
}

/** Names for two setups that leave out what they share. */
function shortNames(...two: [Setup, Setup]) {
  const [x, y] = two;
  if (setupName(x) === setupName(y)) return two.map(s => `${setupName(s)} (${changes(s) || 'default settings'})`);
  if (x.seeing.join() === y.seeing.join()) return two.map(s => decidingModel(s.deciding, s)?.name ?? s.deciding);
  return two.map(s => (x.deciding === y.deciding ? s.seeing.map(id => seeingModel(id, s)?.name ?? id).join(' + ') || 'Nothing' : setupName(s)));
}
/** Say who is ahead only as firmly as the streets allow. */
function verdict(lead: Row, r: Row) {
  const { better, worse, chance } = versus(lead.results, r.results), [a, b] = shortNames(lead.setup, r.setup), n = better + worse;
  if (!n) return `${a} and ${b} finished exactly the same streets. Look at the other columns to tell them apart.`;
  const split = `${a} finished ${better} street${better === 1 ? '' : 's'} that ${b} did not${worse ? `, and missed ${worse} that it did` : ''}.`;
  return `${split} ${chance < 0.05 ? 'That is very unlikely to be luck.' : 'That could still be luck, so try more streets.'}`;
}
function Ends({ results }: { results: Result[] }) {
  const n = (o: string) => results.filter(r => r.outcome === o).length, parts = ['finished', 'hit', 'stuck'].map(o => [o, n(o)] as const).filter(p => p[1]);
  return <div class="ends"><span>{n('finished')} of {results.length}</span><div aria-hidden="true">{parts.map(([o, k]) => <i key={o} class={o} style={{ flexGrow: k }} />)}</div><small>{[n('hit') && `${n('hit')} hit something`, n('stuck') && `${n('stuck')} got stuck`].filter(Boolean).join(', ') || 'none failed'}</small></div>;
}
function Strip({ measure: m, results, all, onOver, onPick }: { measure: (typeof MEASURES)[0]; results: Result[]; all: Result[]; onOver(text: string): void; onPick(r: Result): void }) {
  const values = (list: Result[]) => list.map(m.of).filter((v): v is number => v !== null), range = values(all), lo = Math.min(...range), hi = Math.max(...range), mine = values(results), mid = middle(mine);
  if (mid === null) return <span>None</span>;
  const at = (v: number) => (hi - lo < 1e-6 ? 50 : (100 * (v - lo)) / (hi - lo)), say = (v: number) => v.toFixed(m.digits) + m.unit;
  return <div class="strip"><span>{say(mid)}</span>
    <div><u style={{ left: at(mid) + '%' }} />{results.map(r => { const v = m.of(r); if (v === null) return null; const text = `${SCENARIOS.find(s => s.id === r.scenario)!.name}, street ${r.seed}: ${say(v)}. ${r.outcome === 'finished' ? 'It finished.' : r.outcome === 'hit' ? `It hit the ${r.hit}.` : 'It got stuck.'}`;
      return <button type="button" key={r.scenario + r.seed} class={r.outcome} style={{ left: at(v) + '%', top: 25 + ((r.seed * 37) % 50) + '%' }} aria-label={text + ' Watch it.'} onMouseEnter={() => onOver(text)} onFocus={() => onOver(text)} onMouseLeave={() => onOver('')} onClick={() => onPick(r)} />; })}</div>
    <small>{say(Math.min(...mine))} to {say(Math.max(...mine))}</small></div>;
}
