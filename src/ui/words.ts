/* Turning numbers and setups into short text. */
import { CARE, careOf, decidingModel, optionsFor, seeingModel } from '../core/sim';
import { END_TO_END } from '../core/end-to-end';
import { SCENARIOS } from '../core/world';
import { side } from '../core/road';
import type { Side } from '../core/road';
import type { Point, Run, Setup, Thought } from '../core/types';

export const setupName = (s: Setup) => s.deciding === END_TO_END && s.seeing.join() === END_TO_END ? 'End-to-end' : `${s.seeing.map(id => seeingModel(id, s)?.name ?? id).join(' + ') || 'Nothing'}, ${decidingModel(s.deciding, s)?.name ?? s.deciding}`;
export const show = (v: number, step = 0.1) => v.toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2);
/** Settings that differ from the defaults, such as "Answers it may give 3". */
export function changes(s: Setup) {
  const out: string[] = [];
  for (const m of [...s.seeing.map(id => seeingModel(id, s)), decidingModel(s.deciding, s)]) if (m) { const now = optionsFor(m, s); for (const o of m.options) if (now[o.key] !== o.value) out.push(`${o.label} ${show(now[o.key], o.step)}${o.unit && ' ' + o.unit}`); }
  const care = careOf(s);
  if (care.margin !== CARE.margin) out.push(care.margin ? `${show(care.margin)} m of space` : 'no extra space');
  if (care.brake !== CARE.brake) out.push('no emergency brake');
  if (s.seeDelay) out.push(`${s.seeDelay} ms to see`);
  if (s.decideDelay) out.push(`${s.decideDelay} ms to decide`);
  return out.join(', ');
}
/** Which way a path goes. Plans are in the car's frame, so measure sideways from where the road was heading. */
export function wayOf(path: Point[], speed: number, { pose }: Thought): Side {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  return side(path.map(q => [c * q[0] - s * q[1], pose.y + s * q[0] + c * q[1]]), speed);
}
export interface Stat { name: string; value: string; note: string; bad: boolean }
export function statsOf(run: Run): Stat[] {
  const s = run.stats, hit = run.outcome === 'hit', stuck = run.outcome === 'stuck', scenario = SCENARIOS.find(q => q.id === run.config.scenario);
  const total = s.visibleAt !== null && s.respondedAt !== null ? s.respondedAt - s.visibleAt : null, see = s.visibleAt !== null && s.seenAt !== null ? s.seenAt - s.visibleAt : null;
  const silent = run.config.setup.deciding === END_TO_END && run.config.setup.seeing.join() === END_TO_END;
  const hazard = run.actors[scenario?.hazard ?? 0]?.kind ?? 'hazard', r = s.recognition, share = (a: number, b: number) => Math.round((100 * a) / Math.max(1, b)) + '%';
  return [
    { name: 'Safety', value: hit ? '0 m' : s.closest >= 9 ? 'Clear' : s.closest.toFixed(1) + ' m', note: hit ? `Hit the ${run.hit} at ${(s.hitSpeed ?? 0).toFixed(1)} m/s` : s.closest >= 9 ? 'nothing near yet' : `closest pass, ${s.closestTo}`, bad: hit },
    { name: 'Comfort', value: s.swerve.toFixed(1) + ' m/s²', note: `hardest swerve, braked at ${Math.max(0, s.brake).toFixed(1)}`, bad: s.swerve > 5 },
    run.outcome === 'finished' ? { name: 'Progress', value: s.time.toFixed(1) + ' s', note: 'to finish', bad: false }
      : { name: 'Progress', value: `${Math.min(s.goal, s.distance).toFixed(0)} of ${s.goal} m`, note: hit ? 'then it crashed' : stuck ? 'then it got stuck' : 'driven so far', bad: hit || stuck },
    { name: 'Reaction time', value: total === null ? (run.outcome ? 'None' : '...') : total.toFixed(1) + ' s', note: s.visibleAt === null ? `the ${hazard} is not in view yet` : silent && total !== null ? 'seeing and deciding are one step' : see === null ? `has not seen the ${hazard}` : total === null ? `saw the ${hazard}, no response yet` : `${see.toFixed(1)} s see + ${(total - see).toFixed(1)} s decide`, bad: total === null && !!run.outcome },
    ...(r ? [silent ? { name: 'Recognition', value: 'None', note: 'end-to-end never says what it sees', bad: false } : { name: 'Recognition', value: r.inView ? share(r.found, r.inView) : '...', note: r.found ? `of things in view found, ${share(r.named, r.found)} named right${r.invented ? `, ${r.invented} false alarm${r.invented > 1 ? 's' : ''}` : ''}` : 'of things in view found', bad: r.inView > 0 && r.found < r.inView / 2 }] : []),
  ];
}
