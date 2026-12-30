import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { everything, life, notesOn, outlinesOf, waiting } from '../core/life.ts';
import { also, by, changed, moved, section } from '../core/place.ts';
import type { Op } from '../core/model.ts';
import { Store } from '../core/store.ts';

const stores: [Store, string][] = [];
const fresh = (): Store => { const dir = mkdtempSync(join(tmpdir(), 'outline-')), s = new Store(dir, 'test-1'); stores.push([s, dir]); return s; };
after(() => { for (const [s, dir] of stores) { s.close(); rmSync(dir, { recursive: true, force: true }); } });
const words = (s: Store, page: string): string[] => s.page(page).map(({ line, depth }) => '  '.repeat(depth) + line.words);

test('a line put in an outline still stands on its day, and is the same line until it is changed', () => {
  const s = fresh();
  s.change([['place', 'essay000', { name: 'Essay', pos: 'i' }], ['line', 'a', { page: 'd:2026-03-01', pos: 'i', words: 'the grey is warmer than I paint it' }], ['line', 'b', { page: 'd:2026-03-01', up: 'a', pos: 'i', words: 'orange, not black' }], ['line', 'c', { page: 'd:2026-03-01', pos: 'r', words: 'bread' }]]);
  const { ops, made: [here] } = also(s, ['a', 'b'], { page: 'l:essay000' });
  s.change(ops);
  assert.deepEqual(words(s, 'd:2026-03-01'), ['the grey is warmer than I paint it', '  orange, not black', 'bread']);
  assert.deepEqual(words(s, 'l:essay000'), ['the grey is warmer than I paint it', '  orange, not black']);
  // Changed on the day: it changes in the essay, where it was left as it was.
  s.change([['line', 'a', { words: 'the grey is warmer than I keep painting it' }]]);
  assert.equal(words(s, 'l:essay000')[0], 'the grey is warmer than I keep painting it');
  // Worked on in the essay: the day keeps what was written that day.
  s.change(changed(s, here, { words: 'Grey, in Richards, is a warm colour.' }));
  assert.deepEqual([words(s, 'd:2026-03-01')[0], words(s, 'l:essay000')[0]], ['the grey is warmer than I keep painting it', 'Grey, in Richards, is a warm colour.']);
  // Put somewhere from the essay, it is the essay's wording; done is done in all of them.
  s.change(also(s, [here], { page: 'l:other000' }).ops);
  assert.equal(words(s, 'l:other000')[0], 'Grey, in Richards, is a warm colour.');
  s.change(changed(s, here, { done: true }));
  assert.ok(['d:2026-03-01', 'l:essay000', 'l:other000'].every((p) => s.page(p)[0].line.done));
  // Taken off the day, it is still in the essay, with its words.
  const again = also(s, ['c'], { page: 'l:essay000' });
  s.change([...again.ops, ['line', 'c', { gone: Date.now() }]]);
  assert.equal(words(s, 'l:essay000').at(-1), 'bread');
  // The line it was becomes something else, or is cut short: the essay keeps the words it was given.
  s.change([['line', 'd', { page: 'd:2026-03-02', pos: 'i', words: 'Moran lets one wave carry the whole light' }]]);
  s.change(also(s, ['d'], { page: 'l:essay000' }).ops);
  s.change([['line', 'd', { words: 'Moran lets one wave carry all of the light' }]]);
  assert.equal(words(s, 'l:essay000').at(-1), 'Moran lets one wave carry all of the light');
  s.change([['line', 'd', { words: 'buy flour' }]]);
  assert.equal(words(s, 'l:essay000').at(-1), 'Moran lets one wave carry the whole light');
  s.close();
});

test('a piece remembers what was written on it and every place it has been', () => {
  const s = fresh();
  s.change([
    ['place', 'light000', { name: 'Light on water', pos: 'i' }], ['place', 'essay000', { name: 'Essay', pos: 'r' }],
    ['thing', 'surf0000', { kind: 'picture', title: 'Surf' }], ['thing', 'foam0000', { kind: 'piece', of: 'surf0000', title: 'Foam', spot: { x: .1, y: .1, w: .2, h: .2 } }],
    ['line', 'day', { page: 'd:2026-01-02', pos: 'i', things: ['surf0000'], words: 'found it', made: 1000 }],
    ['line', 'on', { page: 't:surf0000', pos: 'i', words: 'hard edge here', at: { x: .2, y: .6 }, made: 2000 }],
    ['line', 'lib', { page: 'l:light000', pos: 'i', things: ['surf0000'], made: 3000 }], ['line', 'say', { page: 'l:light000', up: 'lib', pos: 'i', words: 'the whole light is in one wave', made: 3100 }],
    ['line', 'name', { page: 'l:essay000', pos: 'i', words: 'as in [[t:surf0000]], the sky is darker', made: 4000 }],
    ['line', 'part', { page: 'l:essay000', pos: 'r', things: ['foam0000'], words: 'laid last', made: 5000 }],
  ]);
  const all = life(s, 't:surf0000');
  assert.deepEqual(all.map((x) => [x.how, x.page, x.words]), [['with', 'd:2026-01-02', 'found it'], ['on', 't:surf0000', 'hard edge here'], ['with', 'l:light000', ''], ['names', 'l:essay000', 'as in [[t:surf0000]], the sky is darker'], ['part', 'l:essay000', 'laid last']]);
  assert.deepEqual(all[2].under, ['the whole light is in one wave']);
  assert.equal(all[4].part, 'foam0000');
  assert.equal(life(s, 't:surf0000', 'lib').length, 4, 'the place one is looking at it in is left out');
  // Its line put in another outline is another place it stands.
  s.change(also(s, ['day'], { page: 'l:essay000' }).ops);
  assert.deepEqual(outlinesOf(s, 'surf0000').sort(), ['essay000', 'light000']);
  assert.deepEqual(life(s, 'n:day').map((x) => [x.words, x.also.length]), [['found it', 1]], 'said once, in two places');
  s.close();
});

test('in a new place a piece is clean, and says how much it remembers', () => {
  const s = fresh(), now = Date.now(), old = now - 40 * 864e5;
  s.change([
    ['place', 'essay000', { name: 'Essay', pos: 'r' }], ['thing', 'surf0000', { kind: 'picture', title: 'Surf' }],
    ['line', 'day', { page: 'd:2026-01-02', pos: 'i', things: ['surf0000'], made: old }], ['line', 'edge1', { page: 't:surf0000', pos: 'i', words: 'hard edge here', at: { x: .2, y: .6 }, in: 'day', made: old }],
    ['line', 'alone', { page: 't:surf0000', pos: 'r', words: 'the sky is grey', at: { x: .5, y: .1 }, made: old }], ['line', 'here', { page: 'l:essay000', pos: 'i', things: ['surf0000'], made: now }],
  ]);
  const seen = (at: string): string[] => notesOn(s, 'surf0000', at).shown.map(({ line, old: o }) => line.words + (o ? ' (before)' : ''));
  assert.deepEqual([seen('day'), seen('here'), seen('')], [['hard edge here'], [], []]);
  assert.equal(waiting(s, 't:surf0000', 'here').said, 2);
  assert.equal(waiting(s, 't:surf0000', 'day').said, 1);
  // A new note there, and then the older ones among it.
  s.change([['line', 'new', { page: 't:surf0000', pos: 's', words: 'laid last', at: { x: .4, y: .8 }, in: 'here', made: now }]]);
  assert.deepEqual(seen('here'), ['laid last']);
  s.change([['line', 'here', { show: ['surf0000'] }]]);
  assert.deepEqual(seen('here'), ['hard edge here (before)', 'the sky is grey (before)', 'laid last']);
  assert.deepEqual(seen('day'), ['hard edge here'], 'only where it was asked for');
  s.close();
});

test('a line can be let go before, after, under another, or further out', () => {
  const s = fresh(), page = 'd:2026-01-01';
  s.change([['line', 'a', { page, pos: 'c', words: 'a' }], ['line', 'a1', { page, up: 'a', pos: 'c', words: 'a1' }], ['line', 'a2', { page, up: 'a1', pos: 'c', words: 'a2' }], ['line', 'b', { page, pos: 'k', words: 'b' }]]);
  const put = (id: string, at: string, after: boolean, depth?: number): void => { s.change([['line', id, { page: 'd:2026-01-02', pos: 'i', words: id }]]); s.change(moved(s, [id], by(s, at, after, depth))); };
  put('x', 'b', false); put('under', 'a', true, 1); put('out', 'a2', true, 1); put('far', 'a2', true, 0); put('beside', 'a2', true, 2);
  assert.deepEqual(words(s, page), ['a', '  under', '  a1', '    a2', '    beside', '  out', 'far', 'x', 'b']);
  s.close();
});

test('a heading is carried with what stands under it, and moving takes the lines away from where they were', () => {
  const s = fresh();
  s.change([['line', 'h', { page: 'd:2026-01-01', pos: '1', look: 'h2', words: 'Water' }], ['line', 'x', { page: 'd:2026-01-01', pos: '2', words: 'one' }], ['line', 'x1', { page: 'd:2026-01-01', up: 'x', pos: '1', words: 'under one' }], ['line', 'h3', { page: 'd:2026-01-01', pos: '3', look: 'h3', words: 'Foam' }], ['line', 'y', { page: 'd:2026-01-01', pos: '4', words: 'two' }], ['line', 'g', { page: 'd:2026-01-01', pos: '5', look: 'h2', words: 'Bread' }]]);
  assert.deepEqual(section(s, 'h'), ['h', 'x', 'h3', 'y']);
  s.change(moved(s, section(s, 'h'), { page: 'l:essay000' }));
  assert.deepEqual([words(s, 'd:2026-01-01'), words(s, 'l:essay000')], [['Bread'], ['Water', 'one', '  under one', 'Foam', 'two']]);
  s.close();
});

test('an outline is written about, and says what was written on the pieces in it', () => {
  const s = fresh();
  s.change([
    ['place', 'essay000', { name: 'Essay', pos: 'r' }], ['thing', 'surf0000', { kind: 'picture', title: 'Surf' }], ['thing', 'page0000', { kind: 'page', url: 'https://example.org/moran', title: 'Moran' }], ['thing', 'lost0000', { kind: 'picture', title: 'Not in it' }],
    ['line', 'pic', { page: 'l:essay000', pos: 'i', things: ['surf0000'], made: 1000 }],
    ['line', 'about1', { page: 'o:essay000', pos: 'i', words: 'too much sky in the second part', made: 2000 }], ['line', 'about2', { page: 'o:essay000', pos: 'r', things: ['page0000'], made: 3000 }],
    ['line', 'on1', { page: 't:surf0000', pos: 'i', words: 'hard edge here', at: { x: .2, y: .6 }, made: 2500 }], ['line', 'on2', { page: 't:surf0000', pos: 'r', things: ['page0000'], in: 'pic', made: 2600 }],
    ['line', 'other', { page: 't:lost0000', pos: 'i', words: 'said of something else', made: 2700 }], ['line', 'names', { page: 'd:2026-01-02', pos: 'i', words: 'go on with [[l:essay000]]', made: 4000 }],
  ]);
  assert.deepEqual(life(s, 'l:essay000').map((x) => [x.how, x.words, x.beside, x.part]), [['on', 'too much sky in the second part', [], undefined], ['part', 'hard edge here', [], 'surf0000'], ['part', '', ['page0000'], 'surf0000'], ['on', '', ['page0000'], undefined], ['names', 'go on with [[l:essay000]]', [], undefined]]);
  assert.deepEqual(s.page('l:essay000').map(({ line }) => line.id), ['pic'], 'what is said about it is not in it');
  // A link put with a picture is there where it was put, and waits, counted, wherever else the picture stands.
  s.change([['line', 'pic2', { page: 'd:2026-01-03', pos: 'i', things: ['surf0000'], made: 5000 }]]);
  assert.deepEqual([waiting(s, 't:surf0000', 'pic').own.map((x) => x.line), waiting(s, 't:surf0000', 'pic2').own.length, waiting(s, 't:surf0000', 'pic2').said], [['on2'], 0, 2]);
  s.change([['line', 'on3', { page: 't:surf0000', pos: 's', things: ['page0000'], at: { x: .5, y: .5 }, in: 'pic', made: 2800 }]]);
  assert.deepEqual(notesOn(s, 'surf0000', 'pic').shown.map((x) => x.line.id), ['on3'], 'at a spot of the picture, it stands on the picture');
  s.close();
});

test('everything said of an item: a part for each outline it stands in, every note, the latest first', () => {
  const s = fresh();
  s.change([
    ['place', 'trip0000', { name: 'Trip', pos: 'i' }], ['place', 'mood0000', { name: 'Mood', pos: 'r' }], ['place', 'bare0000', { name: 'Bare', pos: 't' }],
    ['thing', 'pic00000', { kind: 'picture', title: 'Harbour' }], ['thing', 'bit00000', { kind: 'piece', of: 'pic00000', title: 'A boat', spot: { x: .1, y: .1, w: .2, h: .2 } }],
    ['line', 'trip', { page: 'l:trip0000', pos: 'i', things: ['pic00000'], words: 'the harbour', made: 1000 }],
    // More than the eight lines that were shown of what is under it, and one inside another.
    ...Array.from({ length: 11 }, (_, i): Op => ['line', `u${String(i).padStart(2, '0')}`, { page: 'l:trip0000', up: 'trip', pos: `a${String(i).padStart(2, '0')}`, words: `under ${i}`, made: 2000 + i }]),
    ['line', 'deep', { page: 'l:trip0000', up: 'u03', pos: 'i', words: 'under one that is under it', made: 2500 }],
    // The next line at the same level is not about it.
    ['line', 'next', { page: 'l:trip0000', pos: 'r', words: 'a line after it, not set in', made: 2600 }],
    ['line', 'mood', { page: 'l:mood0000', pos: 'i', things: ['pic00000'], made: 500 }], ['line', 'moodsay', { page: 'l:mood0000', up: 'mood', pos: 'i', words: 'x'.repeat(900), made: 600 }],
    ['line', 'bare', { page: 'l:bare0000', pos: 'i', things: ['pic00000'], made: 100 }],
    ['line', 'day', { page: 'd:2026-01-02', pos: 'i', things: ['pic00000'], words: 'found it', made: 50 }],
    ['line', 'on', { page: 't:pic00000', pos: 'i', words: 'print it large', in: 'trip', made: 9000 }],
    ['line', 'spot', { page: 't:pic00000', pos: 'j', words: 'this jetty', in: 'mood', at: { x: .2, y: .6 }, made: 700 }],
    ['line', 'alone', { page: 't:pic00000', pos: 'k', words: 'said of it by itself', made: 40 }],
    ['line', 'bit', { page: 't:bit00000', pos: 'i', words: 'on a part of it', in: 'trip', made: 3000 }],
    ['line', 'gone', { page: 'l:trip0000', up: 'trip', pos: 'z', words: 'taken away', made: 9500, gone: 9600 }],
  ]);
  const all = everything(s, 'pic00000');
  assert.deepEqual(all.map((t) => [t.place, t.at, t.notes.length]), [['l:trip0000', 'trip', 15], ['l:mood0000', 'mood', 2], ['d:2026-01-02', 'day', 1], ['', '', 1], ['l:bare0000', 'bare', 0]], 'the one last written in first; an outline it only stands in is named too');
  const [trip, mood] = all;
  assert.deepEqual(trip.notes.slice(0, 3).map((n) => [n.words, n.how, n.at]), [['print it large', 'on', 9000], ['on a part of it', 'part', 3000], ['under one that is under it', 'under', 2500]], 'the latest first, each with its time');
  assert.equal(trip.notes.filter((n) => n.how === 'under').length, 12, 'all that is set in under it, not eight');
  assert.deepEqual(trip.notes.at(-1), { line: 'trip', words: 'the harbour', at: 1000, how: 'with', depth: 0 });
  assert.ok(!trip.notes.some((n) => n.words === 'a line after it, not set in' || n.words === 'taken away'), 'not the next line, nor what was removed');
  assert.deepEqual(mood.notes.map((n) => [n.how, n.words.length]), [['spot', 10], ['under', 900]], 'a long one whole');
  assert.deepEqual(all[3].notes.map((n) => n.words), ['said of it by itself']);
});
