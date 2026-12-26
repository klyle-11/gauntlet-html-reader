// A page as it was at any moment, and having it so again.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { changed, restored, stops, Then } from '../core/past.ts';
import { Model, type Op, type Row } from '../core/model.ts';
import { Store } from '../core/store.ts';

const dirs: string[] = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const stamp = (at: number, who = 'mac001'): string => `${String(at).padStart(16, '0')}-0000-${who}`;
const P = 'l:garden00', row = (at: number, id: string, f: object): Row => [stamp(at), 'line', id, f as Record<string, unknown>];
const START = 1_700_000_000_000, MIN = 60_000;
/** Three sittings: two lines; the first is changed and a third comes under it; the second is thrown away. */
const ROWS: Row[] = [
  row(START, 'aaaaaaaa', { page: P, pos: 'c', words: 'roses' }), row(START + 1000, 'bbbbbbbb', { page: P, pos: 'k', words: 'tulips' }),
  row(START + 5 * MIN, 'aaaaaaaa', { words: 'roses, red' }), row(START + 5 * MIN + 900, 'cccccccc', { page: P, up: 'aaaaaaaa', pos: 'i', words: 'thorns' }),
  row(START + 60 * MIN, 'bbbbbbbb', { gone: START + 60 * MIN }),
];
const said = (m: Model, page = P): string[] => m.page(page).map(({ line, depth }) => `${'  '.repeat(depth)}${line.words}`);
const now = (rows = ROWS): Model => { const m = new Model(); for (const [s, k, i, f] of rows) m.take(s, k, i, f); return m; };
let clock = START + 100 * MIN;
const change = (m: Model, ops: Op[]): void => { for (const [k, i, f] of ops) m.take(stamp(clock++), k, i, f); };

test('a page has a stop wherever one paused, and can be read at each of them, back and forth', () => {
  const all = stops(ROWS), then = new Then(ROWS);
  assert.deepEqual(all.map((s) => [s.upto, s.n]), [[2, 2], [4, 2], [5, 1]]);
  assert.deepEqual(said(then.at(2)), ['roses', 'tulips']);
  assert.deepEqual(said(then.at(5)), ['roses, red', '  thorns']);
  assert.deepEqual(said(then.at(4)), ['roses, red', '  thorns', 'tulips']);
  const many: Row[] = Array.from({ length: 1000 }, (_, i) => row(START + i * MIN, 'aaaaaaaa', { words: String(i) }));
  assert.ok(stops(many).length <= 240);
  assert.equal(stops(many).at(-1)!.upto, 1000);
});

test('a page is as it was again: its lines in their words and places, what came since put away', () => {
  const m = now(), then = new Then(ROWS).at(2);
  assert.deepEqual(then.page(P).map(({ line }) => changed(m, P, line)), ['other', 'gone']);
  change(m, restored(m, then, P));
  assert.deepEqual(said(m), ['roses', 'tulips']);
  assert.deepEqual(restored(m, then, P), [], 'and there is nothing left to do');
});

test('one line alone is taken back, and nothing else changes', () => {
  const m = now(), then = new Then(ROWS).at(4);
  change(m, restored(m, then, P, 'bbbbbbbb'));
  assert.deepEqual(said(m), ['roses, red', '  thorns', 'tulips']);
});

test('a line that was taken to another page since stays there, and stands here again as well', () => {
  const m = now([...ROWS, row(START + 70 * MIN, 'aaaaaaaa', { page: 'l:other000' }), row(START + 70 * MIN, 'cccccccc', { page: 'l:other000' })]), then = new Then(ROWS).at(4);
  change(m, restored(m, then, P));
  assert.deepEqual(said(m), ['roses, red', '  thorns', 'tulips']);
  assert.deepEqual(said(m, 'l:other000'), ['roses, red', '  thorns']);
});

test('the logs of every computer give the past of a page, with the lines that others of it also are', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'past-')); dirs.push(dir);
  const a = new Store(dir, 'mac001'), wait = (): Promise<void> => new Promise((r) => setTimeout(r, 3));
  a.change([['line', 'orig0000', { page: 'd:2026-01-01', words: 'first said here' }], ['line', 'elsewher', { page: 'd:2026-01-01', words: 'not of it' }]]); await a.flush(); await wait();
  const b = new Store(dir, 'mac002');
  b.change([['line', 'twin0000', { page: P, same: 'orig0000', words: 'first said here' }]]); await b.flush(); await wait();
  a.catchUp();
  a.change([['line', 'orig0000', { words: 'first said here, and more' }]]); await a.flush();
  const rows = await a.past(P);
  assert.deepEqual(rows.map((r) => r[2]), ['orig0000', 'twin0000', 'orig0000']);
  assert.deepEqual(said(new Then(rows).at(2)), ['first said here']);
  assert.deepEqual(said(new Then(rows).at(3)), ['first said here, and more']);
  a.close(); b.close();
});
