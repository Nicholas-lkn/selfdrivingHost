import { expect, it } from 'vitest';
import { DECIDING } from '../src/core/deciding';
import { SEEING } from '../src/core/seeing';
import { STARTERS } from '../src/python/starters';
import { cut, reading } from '../src/ui/source';

const all = [...SEEING.map(m => ({ m, kind: 'seeing' as const })), ...DECIDING.map(m => ({ m, kind: 'deciding' as const }))];
it.each(all.map(({ m, kind }) => [m.name, kind, m] as const))('%s has code to read, whole and with every setting it uses', (_, kind, m) => {
  const r = reading(m.id, kind), code = r.pieces.map(p => p.code).join('\n');
  expect(r.steps.length).toBeGreaterThan(2);
  for (const o of m.options) expect(code).toContain(o.key);
  for (const p of [...r.pieces, ...r.shared]) {
    const bare = p.code.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^'\n]*'|`[^`]*`/g, '');
    for (const [a, b] of ['{}', '()', '[]']) expect(bare.split(a).length, `${p.title} ${a}`).toBe(bare.split(b).length);
  }
  if (r.python) expect(STARTERS.some(s => s.name === r.python && s.kind === kind)).toBe(true);
});
it('cuts exactly one function out of a file', () => {
  expect(cut('road', 'boxGap')).toMatch(/^export function boxGap\([\s\S]*\n\}$/);
  expect(cut('seeing', 'Tracker')).toMatch(/^\/\*\* Follows[\s\S]*class Tracker \{[\s\S]*\n\}$/);
});
