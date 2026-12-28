import { useEffect, useRef, useState } from 'preact/hooks';
import { SCENARIOS } from '../core/world';
import type { OwnModel, Run, RunConfig, Setup } from '../core/types';
import { engine } from '../engine/client';
import { CARE, networksFor } from '../core/sim';
import type { Focus } from '../view/street';
import { thoughtAt } from '../view/street';
import { preparePython } from '../python/client';
import { Compare } from './compare';
import { Editor } from './editor';
import type { Editing } from './editor';
import { Explain } from './explain';
import { player } from './player';
import { Runs } from './runs';
import { myModels, myTemplates, saveRun, setMyModels, setMyTemplates, withOwn } from './store';
import type { Template } from './store';
import { StreetStage } from './street-stage';
import { BUILT_IN, START } from './templates';
import { changes, setupName } from './words';
import { CodeView } from './code-view';
import type { Reader } from './code-view';
import { KeyRow, Panels, Plates, StatRow, Timeline, usePlayer } from './workspace';

type Page = 'Workspace' | 'Templates' | 'Compare' | 'Saved runs';
/** Where someone is in the page, enough to bring them back after a reload. */
export interface Place { page: Page; scenario: string; seed: number; setup: Setup; editing: Editing | null }

export function App({ from, onPlace }: { from: Partial<Place>; onPlace(p: Place): void }) {
  const [page, setPage] = useState<Page>(from.page ?? 'Workspace'), [scenario, setScenario] = useState(from.scenario ?? 'truck'), [seed, setSeed] = useState(from.seed ?? 1), [setup, setSetup] = useState<Setup>(from.setup ?? START);
  const [explaining, setExplaining] = useState<number | null>(null), [focus, setFocus] = useState<Focus | null>(null), [note, setNote] = useState(''), [loading, setLoading] = useState('');
  const [editing, setEditing] = useState<Editing | null>(from.editing ?? null), [reader, setReader] = useState<Reader | null>(null);
  onPlace({ page, scenario, seed, setup, editing });
  const p = usePlayer(), waiting = useRef(0), latest = useRef(0);
  /** Everything a setup has to download: networks, and Python for own models. */
  const needs = (s: Setup): ((progress: (share: number) => void) => Promise<unknown>)[] => {
    const code = Object.values(s.own ?? {}).map(m => m.code).join('\n');
    return [...networksFor(s).map(id => (v: (n: number) => void) => engine.network(id, v)), ...(code ? [(v: (n: number) => void) => preparePython(code, v)] : [])];
  };
  /** Download whatever the setup needs, then carry on, unless something newer was asked for meanwhile. */
  const ready = async (s: Setup, then: () => void) => {
    const me = ++latest.current, need = needs(s);
    if (need.length) {
      const share = need.map(() => 0), tell = () => { if (me === latest.current) setLoading(`Getting ${s.own ? 'Python' : 'the network'} ready. ${Math.round((100 * share.reduce((a, b) => a + b, 0)) / need.length)}% downloaded.`); };
      const slow = setTimeout(tell, 150);
      try { await Promise.all(need.map((get, i) => get(v => { share[i] = v; tell(); }).then(() => { share[i] = 1; }))); }
      catch (e) { clearTimeout(slow); if (me === latest.current) setLoading(e instanceof Error ? e.message : String(e)); return; }
      clearTimeout(slow);
    }
    if (me === latest.current) { setLoading(''); then(); }
  };
  const drive = (more: { scenario?: string; seed?: number; setup?: Setup } = {}) => { clearTimeout(waiting.current); setExplaining(null); setNote(''); const config = { scenario, seed, setup, ...more }; void ready(config.setup, () => player.start(config)); };
  useEffect(() => { drive(); }, []);
  const go = (to: Page) => { setPage(to); if (to !== 'Workspace' && player.playing) player.toggle(); };

  const change = (wanted: Setup) => {
    const next = withOwn(wanted);
    setSetup(next); setNote('');
    // Sliders fire quickly, so wait for them to settle. A finished run starts over with the new setup.
    clearTimeout(waiting.current);
    waiting.current = window.setTimeout(() => ready(next, () => { if (!player.swap(next)) drive({ setup: next }); }), 180);
  };
  const pickStreet = (id: string) => { setScenario(id); if (page === 'Workspace' || page === 'Templates') drive({ scenario: id }); };
  const use = (t: Template) => { const s = withOwn(structuredClone(t.setup)), to = t.scenario ?? scenario; setSetup(s); setScenario(to); setReader(null); setPage('Workspace'); drive({ setup: s, scenario: to }); };
  const watch = (c: RunConfig) => { setScenario(c.scenario); setSeed(c.seed); setSetup(structuredClone(c.setup)); setEditing(null); setReader(null); setPage('Workspace'); drive(c); };
  const open = (r: Run) => { setScenario(r.config.scenario); setSeed(r.config.seed); setSetup(structuredClone(r.setups[r.setups.length - 1].setup)); setExplaining(null); setNote(''); player.open(r); setReader(null); setPage('Workspace'); };
  const saved = (m: OwnModel) => {
    const next = withOwn(m.kind === 'deciding' ? { ...setup, deciding: m.id } : { ...setup, seeing: setup.seeing.includes(m.id) ? setup.seeing : [m.id] });
    setEditing({ kind: m.kind, model: m }); setSetup(next); drive({ setup: next });
  };
  const forget = (m: OwnModel) => {
    setMyModels(myModels().filter(q => q.id !== m.id)); setEditing(null);
    const { [m.id]: _, ...own } = setup.own ?? {}, next = withOwn({ ...setup, own, seeing: setup.seeing.filter(id => id !== m.id), deciding: setup.deciding === m.id ? START.deciding : setup.deciding });
    setSetup(next); drive({ setup: next });
  };
  const explain = () => { const i = p.run ? thoughtAt(p.run, p.time) : -1; if (i < 0) return; if (p.playing) p.toggle(); setExplaining(i); };
  const save = async () => { const run = p.run!; await saveRun(run, setupName(run.config.setup)); setNote('Saved. See it under Saved runs.'); };

  return <>
    <header>
      <h1>Self-driving lab</h1>
      <label for="scenario">Scenario</label>
      <select id="scenario" value={scenario} onChange={e => pickStreet(e.currentTarget.value)}>{SCENARIOS.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <nav>{(['Workspace', 'Templates', 'Compare', 'Saved runs'] as Page[]).map(t => <button type="button" key={t} aria-current={t === page ? 'page' : undefined} onClick={() => go(t)}>{t}</button>)}</nav>
    </header>
    <main class={(editing || reader) && explaining === null ? 'split editing' : 'split'} hidden={page !== 'Workspace'}>
      <div class="big">
        <StreetStage focus={focus} hidden={page !== 'Workspace'}>{explaining === null ? <Plates setup={setup} /> : <div class="plate bottom"><p aria-live="polite">{focus?.stage?.text ?? 'Working it out again.'}</p></div>}</StreetStage>
        <KeyRow setup={setup} />
        {explaining === null && <>
          <Timeline /><StatRow />
          <div class="row">
            <button type="button" class="btn solid" onClick={() => p.toggle()}>{p.playing ? 'Pause' : p.atEnd ? 'Replay' : 'Play'}</button>
            <button type="button" class="btn" onClick={() => drive()}>Restart</button>
            <button type="button" class="btn" disabled={!p.run?.thoughts.length} onClick={explain}>Explain this decision</button>
            <button type="button" class="btn" onClick={() => { setSeed(seed + 1); drive({ seed: seed + 1 }); }}>Shuffle the street</button>
            <button type="button" class="btn end" disabled={!p.live || !p.run?.outcome || !!note} onClick={save}>Save run</button>
          </div>
          <p class="small" role="status">{note || `${SCENARIOS.find(s => s.id === scenario)!.about} Street number ${seed}. The same number and setup always drive the same way.`}</p>
        </>}
      </div>
      <aside>{explaining !== null && p.run ? <Explain key={explaining} run={p.run} index={explaining} onFocus={setFocus} onClose={() => setExplaining(null)} /> : editing ? <Editor {...editing} onSaved={saved} onDelete={forget} onClose={() => setEditing(null)} />
        : reader ? <CodeView {...reader} setup={setup} onPython={start => { setReader(null); setEditing({ kind: reader.kind, start }); }} onClose={() => setReader(null)} />
        : <Panels setup={setup} loading={loading} onChange={change} onEdit={setEditing} onRead={setReader} />}</aside>
    </main>
    {page === 'Templates' && <Templates setup={setup} scenario={scenario} onUse={use} />}
    {page === 'Compare' && <Compare setup={setup} scenario={scenario} prepare={s => Promise.all(needs(s).map(get => get(() => {}))).then(() => {})} onWatch={watch} />}
    {page === 'Saved runs' && <Runs scenario={scenario} active onOpen={open} />}
  </>;
}

function Templates({ setup, scenario, onUse }: { setup: Setup; scenario: string; onUse(t: Template): void }) {
  const [mine, setMine] = useState<Template[]>(() => myTemplates().map(t => ({ ...t, setup: { ...CARE, ...t.setup } }))), [name, setName] = useState('');
  const keep = (list: Template[]) => { setMyTemplates(list); setMine(list); };
  const add = (e: Event) => { e.preventDefault(); keep([...mine, { id: String(Date.now()), name: name.trim() || setupName(setup), about: '', scenario, setup: structuredClone(setup) }]); setName(''); };
  const line = (t: Template) => `${setupName(t.setup)}${changes(t.setup) && '. ' + changes(t.setup)}. On "${SCENARIOS.find(s => s.id === t.scenario)?.name}".`;
  return <main class="wide">
    <div class="tiles">{BUILT_IN.map(t => <section class="card" key={t.id}><h2>{t.name}</h2><p>{t.about}</p><p class="small">{line(t)}</p><p class="bright">{t.watch}</p><button type="button" class="btn solid" onClick={() => onUse(t)}>Drive this one</button></section>)}</div>
    <section class="card"><h2>Your templates</h2>
      {mine.map(t => <div class="mine" key={t.id}><div><b class="bright">{t.name}</b><p class="small">{line(t)}</p></div><button type="button" class="btn" onClick={() => onUse(t)}>Drive this one</button><button type="button" class="btn" aria-label={`Delete ${t.name}`} onClick={() => keep(mine.filter(m => m !== t))}>Delete</button></div>)}
      <form class="row" onSubmit={add}><label for="own-name">Keep the workspace setup as</label><input id="own-name" type="text" value={name} placeholder={setupName(setup)} onInput={e => setName(e.currentTarget.value)} /><button class="btn">Save template</button></form>
    </section>
  </main>;
}
