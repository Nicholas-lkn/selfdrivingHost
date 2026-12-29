/* Makes a set of labelled pictures: npm run pictures -- --count 4000 --out training/data/street-v1
   Writes <out>/{train,val}/*.jpg, a COCO file for each, and one <out>.tar to upload. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { LENS } from '../../src/view/camera';
import type { Picture } from './page';
import { KINDS } from './scenes';

const { values } = parseArgs({ args: process.argv.slice(2).filter(a => a !== '--'), options: { count: { type: 'string', default: '4000' }, out: { type: 'string', default: 'training/data/street-v1' }, tabs: { type: 'string', default: '3' } } });
const count = Number(values.count), out = resolve(values.out), tabs = Number(values.tabs);
if (!Number.isInteger(count) || count < 10) throw new Error('--count must be a whole number, 10 or more.');
if (existsSync(out)) throw new Error(`${out} already exists. Give the new set its own name, so an old training run can always be repeated.`);

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
// CHROME can point at another Chromium. Otherwise the installed Google Chrome is used.
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), args: ['--enable-unsafe-swiftshader'] });
try {
  const sets = { train: { images: [] as object[], annotations: [] as object[] }, val: { images: [] as object[], annotations: [] as object[] } };
  for (const name of Object.keys(sets)) mkdirSync(join(out, name), { recursive: true });
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: tabs }, async () => {
    const page = await browser.newPage();
    page.on('pageerror', e => console.error(e));
    await page.goto(`http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/training/pictures/page.html`);
    await page.waitForFunction(() => 'photograph' in window, null, { timeout: 120_000 });
    while (next < count) {
      // Every tenth street is kept back to test on, and never trained on.
      const id = next++, name = id % 10 ? 'train' : 'val', file = `${String(id).padStart(6, '0')}.jpg`;
      const { jpeg, labels } = await page.evaluate(seed => (window as unknown as { photograph(s: number): Promise<Picture> }).photograph(seed), id);
      writeFileSync(join(out, name, file), Buffer.from(jpeg, 'base64'));
      sets[name].images.push({ id, file_name: file, width: LENS.width, height: LENS.height });
      labels.forEach((l, i) => sets[name].annotations.push({ id: id * 1000 + i + 1, image_id: id, category_id: l.kind, bbox: l.box, area: l.box[2] * l.box[3], iscrowd: l.unclear ? 1 : 0 }));
      if (++done % 100 === 0) console.log(`${done} of ${count} pictures`);
    }
  }));
  const categories = KINDS.map((name, id) => ({ id, name }));
  for (const [name, set] of Object.entries(sets)) writeFileSync(join(out, `${name}.json`), JSON.stringify({ ...set, categories }));
  execFileSync('tar', ['-cf', `${out}.tar`, '-C', dirname(out), basename(out)], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  console.log(`Wrote ${count} pictures to ${out} and ${out}.tar`);
} finally { await browser.close(); await server.close(); }
