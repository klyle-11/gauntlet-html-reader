import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Op } from '../core/model.ts';
import { also } from '../core/place.ts';
import { shelves } from '../core/shelves.ts';
import { Store } from '../core/store.ts';

const stores: [Store, string][] = [];
const fresh = (): Store => { const dir = mkdtempSync(join(tmpdir(), 'outline-')), s = new Store(dir, 'test-1'); stores.push([s, dir]); return s; };
after(() => { for (const [s, dir] of stores) { s.close(); rmSync(dir, { recursive: true, force: true }); } });
const now = new Date(2026, 5, 17, 12).getTime(), DAY = 864e5;
const look = (s: Store, keys: string[], by: Parameters<typeof shelves>[2], asked = false): string[] => shelves(s, keys, by, { asked, now }).map((x) => `${x.name}: ${x.keys.map((k) => k.slice(2).replace(/0+$/, '')).join(' ')}`);

test('the same pieces, by when, where from, what they are, and the outlines they stand in', () => {
  const s = fresh(), T = (id: string, kind: string, ago: number, more: object = {}): Op => ['thing', id.padEnd(8, '0'), { kind, made: now - ago * DAY, ...more } as object];
  s.change([
    T('surf', 'picture', 0, { site: 'museum.org' }), T('foam', 'piece', 0, { of: 'surf0000', spot: { x: .1, y: .1, w: .2, h: .2 } }), T('talk', 'film', 1, { site: 'youtube.com' }), T('says', 'piece', 1, { of: 'talk0000', words: 'no white anywhere' }),
    T('book', 'pdf', 4), T('sea', 'picture', 40, { site: 'museum.org' }), T('post', 'page', 400, { site: 'forum.net' }), T('part', 'piece', 40, { of: 'talk0000', spot: { t: 3, end: 9 } }),
    ['place', 'water000', { name: 'Water', pos: 'i' }], ['place', 'blue0000', { name: 'Blue', pos: 'r' }],
    ['line', 'one', { page: 'l:blue0000', pos: 'i', things: ['sea00000'], made: 100 }], ['line', 'two', { page: 'l:blue0000', pos: 'r', things: ['foam0000'], made: 200 }],
    ['line', 'three', { page: 'o:water000', pos: 'i', things: ['post0000'], made: 300 }], ['line', 'day', { page: 'd:2026-06-17', pos: 'i', words: 'the sky is a little darker', made: now }],
  ]);
  s.change(also(s, ['day'], { page: 'l:water000' }).ops);
  const keys = ['t:surf0000', 't:foam0000', 't:talk0000', 't:says0000', 't:book0000', 't:sea00000', 't:part0000', 't:post0000', 'n:day'];
  assert.deepEqual(look(s, keys, 'time'), ['Today: surf foam day', 'Yesterday: talk says', 'Saturday 13 June: book', 'Friday 8 May: sea part', 'Tuesday 13 May 2025: post'], 'a shelf for each day, the latest first');
  assert.deepEqual(look(s, keys, 'kind'), ['Pictures: surf foam sea', 'Films: talk part', 'Passages: says', 'Pages: post', 'Documents: book', 'Your own words: day']);
  assert.deepEqual(look(s, keys, 'source'), ['museum.org: surf foam sea', 'youtube.com: talk says part', 'This computer: book', 'forum.net: post', 'Your own words: day']);
  // Surf is not left over: a part of it is in Blue. The link is with Water, whose name it was put on. The line stands there too.
  assert.deepEqual(look(s, keys, 'outline'), ['Not in any outline: talk says book part', 'Water: day post', 'Blue: foam sea']);
  assert.deepEqual(look(s, ['t:sea00000', 't:foam0000'], 'outline', true), ['Blue: sea foam'], 'what was asked for stays best first');
  s.close();
});

test('a single thing from each of many places is one shelf; ten thousand are quick', () => {
  const s = fresh(), ops: Op[] = [];
  for (let i = 0; i < 10_000; i++) ops.push(['thing', `thing${String(i).padStart(5, '0')}`, { kind: 'picture', made: now - i * 60_000, site: i < 9 ? `once${i}.com` : `site${i % 40}.com` }]);
  for (let l = 0; l < 30; l++) { ops.push(['place', `library${String(l).padStart(2, '0')}`, { name: `L${l}`, pos: `n${String.fromCharCode(97 + (l % 26))}${l}` }]); for (let i = 0; i < 100; i++) ops.push(['line', `line${l}x${i}`, { page: `l:library${String(l).padStart(2, '0')}`, pos: `n${String(i).padStart(3, '0')}1`, things: [`thing${String(l * 100 + i).padStart(5, '0')}`], made: i }]); }
  s.change(ops);
  const keys = [...s.things.keys()].map((id) => `t:${id}`), took: number[] = [];
  for (const by of ['time', 'source', 'kind', 'outline'] as const) { const at = performance.now(); shelves(s, keys, by, { now }); took.push(performance.now() - at); }
  assert.equal(shelves(s, keys, 'source', { now }).at(-1)!.name, 'One from each');
  assert.equal(shelves(s, keys, 'source', { now }).at(-1)!.keys.length, 9);
  assert.equal(shelves(s, keys, 'outline', { now })[0].keys.length, 7000);
  assert.ok(Math.max(...took) < 400, `ready at once: ${took.map((t) => t.toFixed(0)).join(', ')} ms`);
  console.log(`# 10,000 things on shelves: ${took.map((t) => t.toFixed(0)).join(', ')} ms`);
  s.close();
});
