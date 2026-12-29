import { describe, expect, it } from 'vitest';
import { DECIDING } from '../src/core/deciding';
import { drive, setup } from './helpers';

/** Everything that was recorded, as text, to compare exactly. */
const text = (r: unknown) => JSON.stringify(r);

describe('repeating a run', () => {
  for (const d of DECIDING) it(`${d.name} drives exactly the same way twice`, async () => {
    const s = setup(d.id, { seeing: ['lidar'], seeDelay: 50 });
    expect(text(await drive('traffic', s, 5))).toBe(text(await drive('traffic', s, 5)));
  }, 20_000); // Two whole drives, which a busy computer needs a while for.
  it('changes with the seed', async () => {
    expect(text(await drive('truck', setup('sample'), 1))).not.toBe(text(await drive('truck', setup('sample'), 2)));
  });
});
