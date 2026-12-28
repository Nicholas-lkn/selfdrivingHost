import { describe, expect, it } from 'vitest';
import { middle, resultOf, versus } from '../src/core/compare';
import type { Result } from '../src/core/compare';
import { drive, setup } from './helpers';

const list = (ends: string): Result[] => [...ends].map((e, i) => ({ scenario: 'truck', seed: i + 1, outcome: e === '1' ? 'finished' : 'hit', hit: null, closest: 1, time: null, swerve: 0, reaction: null, found: null }));
describe('comparing setups', () => {
  it('counts only streets where they differ, and knows luck from a real gap', () => {
    expect(versus(list('1111100000'), list('0000000000'))).toMatchObject({ better: 5, worse: 0, chance: 2 / 32 });
    expect(versus(list('1111111100'), list('0000000001')).chance).toBeCloseTo((2 * (1 + 9)) / 512);
    expect(versus(list('1010'), list('0101')).chance).toBe(1);
    expect(versus(list('11'), list('11'))).toEqual({ better: 0, worse: 0, chance: 1 });
  });
  it('leaves out streets the other setup did not drive', () => { expect(versus(list('111'), list('0')).better).toBe(1); });
  it('finds the middle', () => { expect([middle([3, 1, 2]), middle([1, 2, 3, 10]), middle([])]).toEqual([2, 2.5, null]); });
  it('sums up a drive, without a finishing time for a crash', async () => {
    expect(resultOf(await drive('truck', setup('sample', { seeing: [] })))).toMatchObject({ outcome: 'hit', time: null, seed: 1 });
    expect(resultOf(await drive('truck', setup('sample')))).toMatchObject({ outcome: 'finished', found: 1 });
  });
});
