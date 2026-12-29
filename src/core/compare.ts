/* Comparing setups over many streets, and how much to trust the difference. */
import type { Outcome, Run } from './types';

/** What one drive comes down to. Missing numbers are null, such as the time of a drive that never finished. */
export interface Result { scenario: string; seed: number; outcome: Outcome; hit: string | null; closest: number; time: number | null; swerve: number; reaction: number | null; found: number | null }
export function resultOf(run: Run): Result {
  const s = run.stats, r = s.recognition;
  return { scenario: run.config.scenario, seed: run.config.seed, outcome: run.outcome ?? 'stuck', hit: run.hit, closest: s.closest, swerve: s.swerve,
    time: run.outcome === 'finished' ? s.time : null, reaction: s.visibleAt !== null && s.respondedAt !== null ? s.respondedAt - s.visibleAt : null, found: r?.inView ? r.found / r.inView : null };
}
export function middle(values: number[]) {
  const v = [...values].sort((a, b) => a - b), n = v.length;
  return n ? (v[(n - 1) >> 1] + v[n >> 1]) / 2 : null;
}
/** Both setups drove the same streets, so only streets where one finished and the other did not say
    anything. `chance` is how often a fair coin would split those streets at least this unevenly. */
export function versus(a: Result[], b: Result[]) {
  const key = (r: Result) => r.scenario + '/' + r.seed, other = new Map(b.map(r => [key(r), r]));
  let better = 0, worse = 0;
  for (const r of a) { const q = other.get(key(r)); if (!q) continue; const mine = r.outcome === 'finished', theirs = q.outcome === 'finished'; if (mine && !theirs) better++; if (theirs && !mine) worse++; }
  const n = better + worse, k = Math.min(better, worse);
  let tail = 0, ways = 1;
  for (let i = 0; i <= k; i++) { tail += ways; ways = (ways * (n - i)) / (i + 1); }
  return { better, worse, chance: n ? Math.min(1, (2 * tail) / 2 ** n) : 1 };
}
