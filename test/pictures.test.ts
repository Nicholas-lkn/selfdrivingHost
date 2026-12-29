import { describe, expect, it } from 'vitest';
import { boxesFrom } from '../training/pictures/labels';
import { KINDS, streetFor } from '../training/pictures/scenes';

describe('labelled pictures', () => {
  it('draws a box around exactly the pixels that show each object', () => {
    const w = 20, h = 12, numbers = new Uint8Array(w * h).fill(255), fill = (n: number, x0: number, y0: number, x1: number, y1: number) => { for (let v = y0; v <= y1; v++) for (let u = x0; u <= x1; u++) numbers[v * w + u] = n; };
    fill(0, 2, 1, 9, 8); fill(1, 7, 5, 9, 8);        // the second stands in front of the first
    const [a, b, ...rest] = boxesFrom(numbers, w, h, [4, 0, 2]);
    expect(rest).toEqual([]);                         // the third is out of sight
    expect(a).toEqual({ kind: 4, box: [2, 1, 8, 8], pixels: 52, unclear: false });
    expect(b).toEqual({ kind: 0, box: [7, 5, 3, 4], pixels: 12, unclear: true });
  });
  it('gives the same street for the same number', () => {
    const [a, b, c] = [5, 5, 6].map(n => JSON.stringify([streetFor(n).car, streetFor(n).actors]));
    expect(a).toBe(b); expect(a).not.toBe(c);
  });
  it('shows every kind often', () => {
    const count = Object.fromEntries(KINDS.map(k => [k, 0]));
    for (let n = 0; n < 200; n++) for (const a of streetFor(n).actors) if (!a.parked) count[a.kind]++;
    for (const k of KINDS) expect(count[k], k).toBeGreaterThan(20);
  });
});
