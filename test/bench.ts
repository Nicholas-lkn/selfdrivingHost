/* Every decider on every street. Run: npm run bench [seeing] [seeds] */
import { Sim } from '../src/core/sim';
import { DECIDING } from '../src/core/deciding';
import { SCENARIOS } from '../src/core/world';
const [see = 'truth', seeds = '3', only] = process.argv.slice(2);
for (const d of DECIDING) {
  // End-to-end needs the drawn camera picture, which this bench does not have.
  if (d.needs.includes('plans')) continue;
  if (only && !only.split(',').includes(d.id)) continue;
  const t0 = Date.now(), row: string[] = [];
  for (const s of SCENARIOS) {
    const cell: string[] = [];
    for (let seed = 1; seed <= +seeds; seed++) {
      const r = await new Sim({ scenario: s.id, seed, setup: { seeing: [see], deciding: d.id, options: {}, seeDelay: 0, decideDelay: 0 } }).finish();
      cell.push(r.error ? 'ERR ' + r.error : r.outcome === 'finished' ? `${r.stats.time.toFixed(1)}/${r.stats.closest.toFixed(1)}` : r.outcome === 'hit' ? `HIT ${r.hit}@${r.stats.distance.toFixed(0)}m` : `stuck@${r.stats.distance.toFixed(0)}m`);
    }
    row.push(cell.join(' '));
  }
  console.log(d.id.padEnd(9), row.join(' | '), Date.now() - t0 + 'ms');
}
