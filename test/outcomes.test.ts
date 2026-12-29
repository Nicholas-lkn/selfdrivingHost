import { describe, expect, it } from 'vitest';
import { DECIDING } from '../src/core/deciding';
import { SCENARIOS } from '../src/core/world';
import { drive, setup } from './helpers';

describe('built-in deciders with perfect sight and default settings', () => {
  const crash = new Set(['astar/person']), stuck = new Set(['rules/works']);
  for (const d of DECIDING.filter(m => !m.needs.includes('plans'))) for (const s of SCENARIOS.slice(0, 4)) {
    // "Copy the average" is allowed to struggle anywhere: that is its lesson.
    if (d.id === 'imitate') continue;
    const key = `${d.id}/${s.id}`, want = crash.has(key) ? 'hit' : stuck.has(key) ? 'stuck' : 'finished';
    it(`${d.name} on ${s.name}: ${want}`, async () => { for (const seed of [1, 2]) { const r = await drive(s.id, setup(d.id), seed); expect(r.error).toBeNull(); expect(r.outcome).toBe(want); } });
  }
  it.each(SCENARIOS.slice(4).map(s => [s.name, s.id]))('%s can be solved, and is not trivial to see', async (_, id) => {
    const runs = await Promise.all(['rules', 'sample', 'mppi'].map(d => drive(id, setup(d))));
    expect(runs.filter(r => r.outcome === 'finished').length).toBeGreaterThanOrEqual(2);
    expect((await drive(id, setup('sample', { seeing: [] }))).outcome).toBe('hit');
  });
  it('Copy the average gets past the truck once it may give three answers', async () => {
    expect((await drive('truck', setup('imitate'))).outcome).not.toBe('finished');
    expect((await drive('truck', setup('imitate', { options: { imitate: { heads: 3 } } }))).outcome).toBe('finished');
  });
});
