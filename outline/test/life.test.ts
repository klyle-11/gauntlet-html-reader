import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { life, outlinesOf } from '../core/life.ts';
import { also, moved, section } from '../core/place.ts';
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
  s.change([['line', here, { grown: true, words: 'Grey, in Richards, is a warm colour.' }]]);
  assert.deepEqual([words(s, 'd:2026-03-01')[0], words(s, 'l:essay000')[0]], ['the grey is warmer than I keep painting it', 'Grey, in Richards, is a warm colour.']);
  // Put somewhere from the essay, it is the essay's wording; done is done in all of them.
  s.change(also(s, [here], { page: 'l:other000' }).ops);
  assert.equal(words(s, 'l:other000')[0], 'Grey, in Richards, is a warm colour.');
  s.change([['line', s.root(here), { done: true }]]);
  assert.ok(['d:2026-03-01', 'l:essay000', 'l:other000'].every((p) => s.page(p)[0].line.done));
  // Taken off the day, it is still in the essay, with its words.
  const again = also(s, ['c'], { page: 'l:essay000' });
  s.change([...again.ops, ['line', 'c', { gone: Date.now() }]]);
  assert.equal(words(s, 'l:essay000').at(-1), 'bread');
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
  assert.equal(life(s, 'n:day').length, 2);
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
