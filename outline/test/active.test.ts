import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Active, byDay, counts } from '../core/active.ts';
import { dayOf } from '../core/bits.ts';
import { Store } from '../core/store.ts';

const dirs: string[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'outline-')); dirs.push(d); return d; };
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const at = (day: number, hour = 12): number => new Date(2026, 5, day, hour).getTime(), on = (day: number): string => dayOf(at(day));
const said = (s: Store): string[] => byDay(s, s.active).map((d) => `${d.day.slice(8)}: ${[...d.created.map((id) => `Created ${s.libraries.get(id)!.name}`), ...d.edited.map((id) => `Edited ${s.libraries.get(id)!.name}`)].join(', ')}`);

test('an outline edited on three days is listed under each of them; on its first day it is only created', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: at(10) });
  const dir = place(), s = new Store(dir, 'mac001', { own: place() });
  s.change([['place', 'water000', { name: 'Water', pos: 'i', made: at(10) }], ['line', 'one00000', { page: 'l:water000', pos: 'i', words: 'the sea', made: at(10) }]]);
  s.change([['line', 'one00000', { words: 'the sea, again the same day' }]]);
  t.mock.timers.setTime(at(11));
  s.change([['place', 'blue0000', { name: 'Blue', pos: 'r', made: at(11) }], ['line', 'one00000', { words: 'the sea at night' }]]);
  t.mock.timers.setTime(at(13));
  s.change([['line', 'two00000', { page: 'l:water000', pos: 'r', words: 'a second line', made: at(13) }]]);
  t.mock.timers.setTime(at(15));
  s.change([['line', 'two00000', { pos: 'c' }]]);
  assert.deepEqual(s.active.of('water000'), [on(10), on(11), on(13), on(15)]);
  assert.deepEqual(said(s), ['15: Edited Water', '13: Edited Water', '11: Created Blue, Edited Water', '10: Created Water']);
  // Folding, and what is only this window's, is no work on it; nor is a day counted twice.
  t.mock.timers.setTime(at(17));
  s.change([['line', 'one00000', { shut: true } as object]]);
  assert.equal(counts('line', { shut: true }), false);
  assert.equal(counts('line', { words: 'x' }), true);
  assert.equal(counts('place', { name: 'x' }), true);
  assert.equal(counts('place', { hue: 3 }), false);
  assert.equal(counts('thing', { title: 'x' }), false);
  assert.deepEqual(s.active.of('water000').length, 4);
  // What is said about an outline is work on it; a line that leaves it for another is work on both; a day's page is no outline.
  s.change([['line', 'note0000', { page: 'o:blue0000', pos: 'i', words: 'about blue', made: at(17) }], ['line', 'loose000', { page: `d:${on(17)}`, pos: 'i', words: 'caught', made: at(17) }]]);
  t.mock.timers.setTime(at(18));
  s.change([['line', 'two00000', { page: 'l:blue0000' }]]);
  assert.deepEqual(said(s).slice(0, 2), ['18: Edited Water, Edited Blue', '17: Edited Blue']);
  // An outline that was taken away is not said.
  s.change([['place', 'blue0000', { gone: at(18) }]]);
  assert.deepEqual(said(s)[0], '18: Edited Water');
  s.close();
});

test('the days are kept, and are made again from the logs when they were not', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: at(10) });
  const dir = place(), own = place(), s = new Store(dir, 'mac001', { own });
  s.change([['place', 'water000', { name: 'Water', pos: 'i', made: at(10) }], ['line', 'one00000', { page: 'l:water000', pos: 'i', words: 'one', made: at(10) }]]);
  // What is written within a moment is one row in the log; days apart it never is.
  await s.flush();
  t.mock.timers.setTime(at(12)); s.change([['line', 'one00000', { words: 'two' }]]);
  await s.flush();
  t.mock.timers.setTime(at(14)); s.change([['line', 'one00000', { words: 'three' }]]);
  s.close();
  const kept = readdirSync(own).filter((f) => f.startsWith('active-'));
  assert.equal(kept.length, 1, 'written beside what else this computer keeps for itself');
  const again = new Store(dir, 'mac001', { own });
  assert.deepEqual(again.active.of('water000'), [on(10), on(12), on(14)], 'read from what was kept');
  again.close();
  // Before there was such a record: it is made once from the logs, which say every change that was ever made.
  rmSync(join(own, kept[0]!));
  const first = new Store(dir, 'mac001', { own });
  assert.deepEqual(first.active.of('water000'), [on(10), on(12), on(14)], 'as far back as the logs go');
  assert.ok(existsSync(join(own, kept[0]!)), 'and kept from then on');
  first.close();
});

test('what two computers did is put together: a union, whichever is asked', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: at(10) });
  const dir = place(), a = new Store(dir, 'mac001', { own: place() }), b = new Store(dir, 'win001', { own: place() });
  a.change([['place', 'water000', { name: 'Water', pos: 'i', made: at(10) }], ['line', 'one00000', { page: 'l:water000', pos: 'i', words: 'from a', made: at(10) }]]);
  a.close(); b.catchUp();
  t.mock.timers.setTime(at(11)); b.change([['line', 'one00000', { words: 'changed by b' }]]); await b.flush();
  t.mock.timers.setTime(at(12)); a.change([['line', 'one00000', { look: 'h1' }]]); await a.flush();
  // Both changed the same words on different days, and only one of them stands: both days were worked on.
  t.mock.timers.setTime(at(13)); a.change([['line', 'one00000', { words: 'a, on the 13th' }]]);
  t.mock.timers.setTime(at(14)); b.change([['line', 'one00000', { words: 'b, on the 14th' }]]);
  a.close(); b.close(); a.catchUp(); b.catchUp();
  const all = [on(10), on(11), on(12), on(13), on(14)];
  assert.deepEqual(a.active.of('water000'), all);
  assert.deepEqual(b.active.of('water000'), all);
  a.close(); b.close();
  // A window is given the days with the model, and adds what it does itself: never less than either.
  const w = new Active();
  w.add('water000', on(20));
  w.join(a.active.all); w.join(a.active.all);
  w.join({ water000: `${on(9)} not-a-day`, 'bad id!': on(9), other000: 7 });
  assert.deepEqual(w.of('water000'), [on(9), ...all, on(20)]);
  assert.deepEqual(Object.keys(w.all), ['water000']);
});
