// Opening: the page does not wait for what is only needed later, and what is asked for sooner is there all the same.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'outline-open-')); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

test('what is looked for right after opening is found, and so is what was changed before its turn came', async () => {
  const home = place(), own = place(), first = new Outline(home, new Settings(own));
  await first.put({ text: 'A turtle in the garden', to: 'Garden' }); await first.put({ text: 'A lantern by the harbour' }); first.close();
  const o = new Outline(home, new Settings(own)); open.push(o);
  assert.deepEqual((await o.find('turtle')).hits.map((h) => h.key[0]), ['n']);
  const again = new Outline(home, new Settings(place())); open.push(again);
  const id = [...again.store.lines.values()].find((l) => /lantern/.test(l.words))!.id;
  again.store.change([['line', id, { words: 'A lighthouse by the harbour' }]]);
  assert.deepEqual([(await again.find('lantern')).hits.length, (await again.find('lighthouse')).hits.length], [0, 1]);
  await again.ready();
});

test('it gets there by itself, and says so', async () => {
  const home = place(), first = new Outline(home, new Settings(place()));
  for (let i = 0; i < 300; i++) first.store.change([['line', `line${String(i).padStart(4, '0')}`, { page: 'd:2026-12-25', words: `turtle ${i}` }]]);
  first.close();
  const o = new Outline(home, new Settings(place())); open.push(o);
  await o.ready();
  assert.equal(o.near('the turtle', []).length, 0); assert.equal((await o.find('turtle', 1000)).hits.length, 300);
});

test('a line that names an outline is found by the name it has now', async () => {
  const o = new Outline(place(), new Settings(place())); open.push(o);
  const lib = o.newLibrary('Gears'); await o.put({ text: 'What I liked in [[Gears]] most' });
  o.store.change([['place', lib.id, { name: 'Wheels' }]]);
  assert.equal((await o.find('liked in wheels')).hits[0]?.key[0], 'n');
});
