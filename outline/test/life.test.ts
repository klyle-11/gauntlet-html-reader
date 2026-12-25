import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { life, notesOn, outlinesOf, waiting } from '../core/life.ts';
import { also, by, changed, moved, section } from '../core/place.ts';
import { Store } from '../core/store.ts';

const fresh = (): Store => new Store(mkdtempSync(join(tmpdir(), 'outline-')), 'test-1');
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
