// Where an outline is named, where its name is only said, and how one becomes the other.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Settings } from '../core/home.ts';
import { meant, names, sayable, says } from '../core/named.ts';
import { Outline } from '../core/outline.ts';

const dir = mkdtempSync(join(tmpdir(), 'named-')), o = new Outline(join(dir, 'home'), new Settings(join(dir, 'own')));
after(() => { o.close(); rmSync(dir, { recursive: true, force: true }); });

test('a name is said as whole words, however it is written, and not in a link, in code or where it is meant already', () => {
  for (const yes of ['the gears in the old mill', 'GEARS', 'gears, and more', '**Gears** turn', '“Gears”', 'three  gears']) assert.ok(says(yes, 'Gears'), yes);
  for (const no of ['geared', 'the Gearset', '`gears`', '[gears](https://a.example/x)', '[[l:gears12345]] only', 'gears_two', 'nothing']) assert.ok(!says(no, 'Gears'), no);
  assert.ok(says('the old  mill stands', 'Old mill')); assert.ok(says('私の歯車です', '歯車'));
  assert.deepEqual(['Gears', 'Ox', '1963', 'A4', '歯'].map(sayable), [true, false, false, false, true]);
});

test('made the name itself, everything round it stays as it was', () => {
  assert.equal(meant('the **gears** in gears', 'Gears', 'l:gears12345'), 'the **[[l:gears12345]]** in gears');
  assert.equal(meant('the **gears** in gears', 'Gears', 'l:gears12345', true), 'the **[[l:gears12345]]** in [[l:gears12345]]');
  assert.equal(meant('`gears` and 2\\*3 gears', 'Gears', 'l:gears12345'), '`gears` and 2\\*3 [[l:gears12345]]');
});

test('an outline knows the lines that name it, and those that only say its name', async () => {
  const gears = await o.outline({ md: '# Gears\n\n- a model to think with\n- gears again, in itself' }), mill = await o.outline({ md: '# The mill\n\n- The gears are oak' }), day = 'd:2026-12-10';
  const meantIt = await o.put({ to: day, text: 'see [[Gears]] first' }), only = await o.put({ to: day, text: 'gears everywhere' }), item = await o.put({ to: mill.page, text: '[[Gears]]' });
  await o.put({ to: day, text: 'a gearbox' });
  assert.deepEqual(names(o.store, gears.page).map((l) => l.id), [meantIt.line]);
  const said = o.unsaid(gears.page);
  assert.deepEqual(said.map((id) => o.plain(o.store.line(id)!.words)).sort(), ['The gears are oak', 'gears everywhere']);
  // Made its name, it is one of the lines that name it, and is not offered again.
  o.store.change([['line', only.line, { words: meant(o.store.line(only.line)!.words, 'Gears', gears.page) }]]);
  assert.equal(o.unsaid(gears.page).length, 1);
  assert.deepEqual(names(o.store, gears.page).map((l) => l.id).sort(), [meantIt.line, only.line].sort());
  assert.ok(item.line);
});
