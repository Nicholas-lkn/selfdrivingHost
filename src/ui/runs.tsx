/* Saved runs side by side. */
import { useEffect, useState } from 'preact/hooks';
import { isMixed } from '../core/sim';
import { SCENARIOS } from '../core/world';
import type { Run } from '../core/types';
import { deleteRun, listRuns, storageWorks } from './store';
import { changes, setupName, statsOf } from './words';

const COLORS = ['#D6FF3F', '#2FD0FF', '#FF9385', '#C9A6FF', '#FFD166'];
const S = 10, X = (x: number) => (x + 4) * S, Y = (y: number) => (8.5 - y) * S;
const tickAt = (r: Run, t: number) => r.ticks[Math.min(r.ticks.length - 1, Math.round(t / 0.05))];
/** The first moment two runs are more than a metre apart sideways at the same place on the road. */
function splitAt(a: Run, b: Run) {
  let j = 0;
  for (const t of a.ticks) { while (j < b.ticks.length - 1 && b.ticks[j].car.x < t.car.x) j++; if (b.ticks[j].car.x < t.car.x) return null; if (Math.abs(b.ticks[j].car.y - t.car.y) > 1) return t.car.x; }
  return null;
}

export function Runs({ scenario, active, onOpen }: { scenario: string; active: boolean; onOpen(r: Run): void }) {
  const [runs, setRuns] = useState<Run[] | null>(null), [off, setOff] = useState<string[]>([]), [time, setTime] = useState(99);
  const load = () => listRuns().then(setRuns);
  useEffect(() => { if (active) void load(); }, [active]);
  const here = (runs ?? []).filter(r => r.config.scenario === scenario), fair = here.filter(r => !isMixed(r)), picked = fair.filter(r => !off.includes(r.id)).slice(0, COLORS.length);
  const colorOf = (r: Run) => COLORS[picked.indexOf(r)], longest = Math.max(1, ...picked.map(r => r.stats.time)), t = Math.min(time, longest);
  const splits = picked.slice(1).map(r => splitAt(picked[0], r)).filter((x): x is number => x !== null), split = splits.length ? Math.min(...splits) : null;
  const name = SCENARIOS.find(s => s.id === scenario)!.name;
  const columns = ['Safety', 'Comfort', 'Progress', 'Reaction time', 'Recognition'];
  if (!runs) return <main class="wide"><p>Loading your saved runs.</p></main>;
  if (!here.length) return <main class="wide"><section class="card"><h2>No saved runs on "{name}" yet</h2><p>Drive this scenario in the workspace and press "Save run". Save two or more with different models to see them side by side here.</p>{runs.length > 0 && <p>You have {runs.length} on other scenarios. Pick one at the top to see them.</p>}</section></main>;
  return <main class="wide">
    <div class="scroll"><table><caption>Runs on "{name}"</caption>
      <thead><tr><th scope="col">Run</th>{columns.map(s => <th scope="col" key={s}>{s}</th>)}<th scope="col"><span class="hide">Actions</span></th></tr></thead>
      <tbody>{here.map(r => <tr key={r.id}>
        <th scope="row"><label><input type="checkbox" disabled={isMixed(r)} checked={picked.includes(r)} onChange={() => setOff(off.includes(r.id) ? off.filter(i => i !== r.id) : [...off, r.id])} /><i style={{ background: colorOf(r) ?? 'transparent' }} /><span>{r.name}<small>{isMixed(r) ? 'Mixed, so it is left out of the comparison' : `${changes(r.config.setup) || 'Default settings'}, seed ${r.config.seed}`}</small></span></label></th>
        {columns.map(c => statsOf(r).find(s => s.name === c)).map((s, i) => !s ? <td key={i}>-</td> : <td key={i} class={s.bad ? 'bad' : ''}>{s.value}<small>{s.note}</small></td>)}
        <td><div class="row"><button type="button" class="btn" onClick={() => onOpen(r)}>Watch</button><button type="button" class="btn" aria-label={`Delete ${r.name}`} onClick={() => deleteRun(r.id).then(load)}>Delete</button></div></td>
      </tr>)}</tbody></table></div>
    {picked.length > 0 && <section class="card">
      <h2>Paths drawn together</h2>
      <div class="scroll"><svg class="map" viewBox={`0 0 ${98 * S} ${17 * S}`} role="img" aria-label="The street from above, with the path each run took">
        <rect width="100%" height="100%" fill="#62626E" /><rect width="100%" height={0.3 * S} fill="#B4AFA8" /><rect y={16.7 * S} width="100%" height={0.3 * S} fill="#B4AFA8" />
        {[5.25, -5.25].map(y => <line x1="0" x2="100%" y1={Y(y)} y2={Y(y)} stroke="#ECE9E0" stroke-width="1.4" />)}
        {[1.75, -1.75].map(y => <line x1="0" x2="100%" y1={Y(y)} y2={Y(y)} stroke="#ECE9E0" stroke-width="1.4" stroke-dasharray="26 34" />)}
        <line x1={X(88)} x2={X(88)} y1={Y(5.25)} y2={Y(-5.25)} stroke="#FFF9EC" stroke-width="5" stroke-dasharray="6 6" />
        {picked[0].actors.map(a => { const slot = picked[0].actors.filter(q => !q.parked).indexOf(a), [x, y] = slot < 0 ? [a.x, a.y] : tickAt(picked[0], t).actors[slot]; return <rect key={a.id} x={X(x - a.length / 2)} y={Y(y + a.width / 2)} width={a.length * S} height={a.width * S} rx="4" fill={a.parked ? '#8D8D9A' : a.kind === 'person' || a.kind === 'cyclist' ? '#FF4FA3' : '#F1EFEA'} stroke="#23232C" />; })}
        {split !== null && <><line x1={X(split)} x2={X(split)} y1="4" y2={17 * S - 4} stroke="#FFF9EC" stroke-width="1.5" stroke-dasharray="4 5" /><text x={X(split) + 6} y="17" fill="#FFF9EC" font-size="13">Where they split</text></>}
        {picked.map(r => <polyline key={r.id} fill="none" stroke={colorOf(r)} stroke-width="4" stroke-linejoin="round" points={r.ticks.filter((_, i) => i % 4 === 0 || i === r.ticks.length - 1).map(k => `${X(k.car.x).toFixed(1)},${Y(k.car.y).toFixed(1)}`).join(' ')} />)}
        {picked.map(r => { const k = tickAt(r, t).car; return <rect key={r.id} x={-23} y={-9.5} width={46} height={19} rx="6" fill={colorOf(r)} stroke="#23232C" stroke-width="2" transform={`translate(${X(k.x)} ${Y(k.y)}) rotate(${(-k.heading * 180) / Math.PI})`} />; })}
      </svg></div>
      <div class="slider"><div><label for="together">Replay together</label><output for="together">{t.toFixed(1)} s</output></div><input id="together" type="range" min={0} max={longest} step={0.05} value={t} onInput={e => setTime(+e.currentTarget.value)} /></div>
      {picked.length > 1 && <p>{split === null ? 'These runs took almost the same path.' : `They split ${split.toFixed(0)} m into the street.`}{new Set(picked.map(r => r.config.seed)).size > 1 && ' Their seeds differ, so the street is not quite the same in each. Grey and white objects are from the first run.'}</p>}
    </section>}
    {!storageWorks() && <p class="warning">This browser will not let the page store anything, so these runs are lost when you close it.</p>}
  </main>;
}
