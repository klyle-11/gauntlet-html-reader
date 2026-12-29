import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { spread, stampTime } from '../core/bits.ts';
import { Store, type Op } from '../core/store.ts';

const dirs: string[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'outline-')); dirs.push(d); return d; };
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const line = (id: string, f: object): Op => ['line', id, { page: 'd:2026-12-25', ...f }];

test('lines are kept, in order and under each other, and are there again after a restart', async () => {
  const dir = place(), s = new Store(dir, 'mac001'), [a, b, c] = spread(null, null, 3);
  s.change([line('second00', { pos: b, words: 'two' }), line('first000', { pos: a, words: 'one' }), line('under000', { up: 'first000', pos: c, words: 'one and a half' })]);
  const read = (x: Store): string[] => x.page('d:2026-12-25').map(({ line, depth }) => '>'.repeat(depth) + line.words);
  assert.deepEqual(read(s), ['one', '>one and a half', 'two']);
  s.change([line('second00', { words: 'two, changed' })]);
  s.change([line('first000', { gone: Date.now() })]);
  assert.deepEqual(read(s), ['one and a half', 'two, changed'], 'what was under a line taken away stays where that line was');
  s.close();
  assert.deepEqual(read(new Store(dir, 'mac001')), ['one and a half', 'two, changed']);
  assert.deepEqual((await new Store(dir, 'mac001').history('line', 'second00')).flatMap((v) => v.fields.words ?? []), ['two, changed'], 'typed in one go is one version');
});

test('two apps write at once and come to the same page', () => {
  const dir = place(), a = new Store(dir, 'mac001'), b = new Store(dir, 'win001');
  a.change([line('shared00', { pos: 'i', words: 'from a' })]); a.close();
  b.catchUp();
  b.change([line('shared00', { words: 'changed by b' })]);
  a.change([line('shared00', { look: 'h1' }), line('onlya000', { pos: 'r', words: 'a' })]);
  a.close(); b.close();
  a.catchUp(); b.catchUp();
  for (const s of [a, b, new Store(dir, 'new001')]) {
    assert.equal(s.lines.get('shared00')!.words, 'changed by b');
    assert.equal(s.lines.get('shared00')!.look, 'h1');
    assert.equal(s.page('d:2026-12-25').length, 2);
  }
});

test('another app’s additions are seen as they are made', async () => {
  const dir = place(), a = new Store(dir, 'mac001'), b = new Store(dir, 'win001');
  a.follow();
  const heard = new Promise<number>((done) => a.on((c) => { assert.equal(c.rows[0][2], 'quick000'); done(performance.now()); }));
  const t = performance.now();
  b.change([line('quick000', { pos: 'i', words: 'hello' })]); b.close();
  const took = (await heard) - t;
  assert.ok(took < 250, `${took} ms`);
  assert.equal(a.lines.get('quick000')!.words, 'hello');
  a.close();
});

test('a change that was made earlier, in a file, counts from then', async () => {
  const dir = place(), a = new Store(dir, 'mac001'), b = new Store(dir, 'win001'), at = Date.now() - 60_000, stamp = (ms: number): string => `${String(ms).padStart(16, '0')}-0000-win001`;
  a.change([line('shared00', { pos: 'i', words: 'as it was', made: 1 })], '', at - 5000);
  // It was written in the file a minute ago; what another computer made of it half a minute ago comes in only now.
  a.change([line('shared00', { words: 'as the file has it' })], '', at);
  assert.equal(a.lines.get('shared00')!.words, 'as the file has it'); assert.equal(a.when('line', 'shared00'), at);
  writeFileSync(join(dir, 'log', 'win001.jsonl'), `${JSON.stringify([stamp(at + 30_000), 'line', 'shared00', { words: 'and then this' }])}\n`);
  a.catchUp();
  assert.equal(a.lines.get('shared00')!.words, 'and then this'); assert.equal(a.lastOf((who) => who === 'win001'), at + 30_000); assert.equal(a.lastOf((who) => who === 'nobody'), 0);
  // What is known here it comes after, whenever it was; unless that is what is to be settled. The earlier one can be read back.
  a.change([line('shared00', { words: 'the file again' })], '', at + 1000);
  assert.equal(a.lines.get('shared00')!.words, 'the file again');
  const told: unknown[] = []; a.on((c) => told.push(...c.rows));
  a.change([line('shared00', { words: 'too late' })], '', at + 2000, true);
  assert.equal(a.lines.get('shared00')!.words, 'the file again'); assert.deepEqual(told, []);
  assert.deepEqual((await a.history('line', 'shared00')).map((v) => v.fields.words), ['as it was', 'as the file has it', 'too late', 'and then this', 'the file again']);
  a.close(); b.catchUp(); assert.equal(b.lines.get('shared00')!.words, 'the file again'); b.close();
});

test('a log is not trusted: broken lines, odd values and stamps from the future are left out', () => {
  const dir = place(), s = new Store(dir, 'mac001'), later = `${String(Date.now() + 9e8).padStart(16, '0')}-0000-bad`, now = `${String(Date.now()).padStart(16, '0')}-0000-bad`;
  writeFileSync(join(dir, 'log', 'bad.jsonl'), [
    'not json', '[]', '{}', 'null', '[1,2,3,4]',
    JSON.stringify([later, 'line', 'future00', { page: 'd:2026-12-25', words: 'no' }]),
    JSON.stringify([now, 'line', '../../etc', { page: 'd:2026-12-25' }]),
    JSON.stringify([now, '__proto__', 'proto000', { polluted: 1 }]),
    JSON.stringify([now, 'line', 'odd00000', { page: 'd:2026-13-99', words: 7, things: ['ok000000', { x: 1 }, '../x'], look: 'script', __proto__: { a: 1 } }]),
    JSON.stringify([now, 'thing', 'esc00000', { kind: 'picture', file: '../../secret', url: 'javascript:alert(1)', title: 'kept' }]),
    `[“half a li`,
  ].join('\n'));
  s.catchUp();
  assert.equal(s.lines.has('future00'), false);
  assert.deepEqual([...s.lines.keys()], ['odd00000']);
  const odd = s.lines.get('odd00000')!;
  assert.deepEqual([odd.page, odd.words, odd.things, odd.look], ['', '', ['ok000000'], '']);
  const t = s.things.get('esc00000')!;
  assert.deepEqual([t.file, t.url, t.title], ['', '', 'kept']);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  // The end of a half-written line comes later, and then it counts.
  const row = JSON.stringify([now, 'line', 'half0000', { page: 'd:2026-12-25', words: 'whole now' }]);
  appendFileSync(join(dir, 'log', 'bad.jsonl'), `\n${row.slice(0, 30)}`);
  s.catchUp(); assert.equal(s.lines.has('half0000'), false);
  appendFileSync(join(dir, 'log', 'bad.jsonl'), `${row.slice(30)}\n`);
  s.catchUp(); assert.equal(s.lines.get('half0000')!.words, 'whole now');
});

test('what names what is known, and forgotten when it changes', () => {
  const s = new Store(place(), 'mac001');
  s.change([['place', 'light000', { name: 'Light' }], ['thing', 'photo000', { kind: 'picture', url: 'https://www.example.org/a?utm_source=x&id=1', src: '' }], line('names000', { words: 'in [[l:light000]]', things: ['photo000'] })]);
  assert.deepEqual([...s.uses.keys()].sort(), ['l:light000', 't:photo000']);
  s.change([line('names000', { words: 'nowhere', things: [] })]);
  assert.equal(s.uses.size, 0);
  assert.equal(s.byUrl.get('https://example.org/a?id=1'), 'photo000');
});

test('lines that are under each other are not lost, and nothing goes round for ever', () => {
  const s = new Store(place(), 'mac001');
  s.change([line('loopa000', { up: 'loopb000', words: 'a' }), line('loopb000', { up: 'loopa000', words: 'b' }), line('self0000', { up: 'self0000', words: 'c' })]);
  assert.deepEqual(s.page('d:2026-12-25').map((l) => l.line.words).sort(), ['a', 'b', 'c']);
  const read = (): string[] => s.page('d:2026-12-25').map(({ line, depth }) => '>'.repeat(depth) + line.words);
  s.change([line('under000', { up: 'loopa000', words: 'under a' }), line('deep0000', { up: 'under000', words: 'deeper' })]);
  assert.deepEqual(read().filter((w) => /a$|deep/.test(w)), ['a', '>under a', '>>deeper'], 'what is under one of them stays under it');
  // One that was taken away is part of it: the others stand as they were put.
  s.change([line('first000', { up: 'gone0000', pos: 'i', words: '1' }), line('second00', { up: 'first000', pos: 'i', words: '2' }), line('gone0000', { up: 'second00', pos: 'z', words: 'x', gone: Date.now() })]);
  assert.deepEqual(read().filter((w) => /\d/.test(w)), ['1', '>2']);
  // Nobody knows yet what the topmost stands under: the rest of them stand as they are.
  s.change([line('orphan00', { up: 'unknown0', words: 'o' }), line('child000', { up: 'orphan00', words: 'its own' })]);
  assert.deepEqual(read().filter((w) => /o$|own/.test(w)), ['o', '>its own']);
});

test('one log line for a line typed without stopping', async () => {
  const dir = place(), s = new Store(dir, 'mac001');
  for (let i = 1; i <= 40; i++) s.change([line('typed000', { words: 'x'.repeat(i) })]);
  await s.flush();
  assert.equal(readFileSync(s.own, 'utf8').trim().split('\n').length, 1);
});

test('each thing that is said of a line keeps the time it was said at, also when something else is said of it right after, and once it is read again', async () => {
  const dir = place(), own = place(), s = new Store(dir, 'mac001', { own }), at = (x: Store, k: string) => stampTime(x.stamp('line', 'aline000', k)!), tick = async () => { const t = Date.now(); while (Date.now() <= t + 1) await new Promise((r) => setTimeout(r, 1)); };
  s.change([line('aline000', { pos: 'i', words: 'one' })]);
  await s.flush(); await tick();
  s.change([['line', 'aline000', { look: 'todo' }]]); const look = at(s, 'look'); await tick();
  s.change([['line', 'aline000', { words: 'one, mended' }]]); const words = at(s, 'words'); await tick();
  s.change([['line', 'aline000', { size: 2 }]]); await tick();
  s.change([['line', 'aline000', { words: 'one, mended twice' }]]); const last = at(s, 'words');
  assert.ok(look < words && words < last && at(s, 'look') === look, 'what is typed right after does not make what it is any later');
  s.close();
  // From the logs alone, as another computer reads them, and from what this one remembers of them.
  for (const x of [new Store(dir, 'win001'), new Store(dir, 'mac001', { own })]) { assert.deepEqual([at(x, 'look'), at(x, 'words'), x.lines.get('aline000')!.words, x.lines.get('aline000')!.look], [look, last, 'one, mended twice', 'todo']); x.close(); }
  const rows = readFileSync(join(dir, 'log', readdirSync(join(dir, 'log')).find((f) => f.endsWith('.jsonl'))!), 'utf8').trim().split('\n').map((r) => JSON.parse(r));
  assert.deepEqual(rows.slice(1).map((r) => r[3]), [{ look: 'todo' }, { words: 'one, mended' }, { size: 2 }, { words: 'one, mended twice' }]);
});

test('it is known until when each computer of ours has been heard, and whether there is another one at all', async () => {
  const dir = place(), a = new Store(dir, 'mac001');
  assert.deepEqual([a.alone, a.heard], [true, []]);
  a.change([line('aline000', { pos: 'i', words: 'one' })]);
  await a.flush(); a.catchUp();
  assert.deepEqual([a.alone, a.heard], [true, [`${a.stamp('line', 'aline000', 'words')!.slice(0, 16)}-9999-mac001`]], 'its own writing counts');
  // One that has only been opened may write any moment.
  writeFileSync(join(dir, 'log', 'win001.json'), '{"name":"Study"}');
  await a.look();
  assert.deepEqual([a.alone, a.heard.length], [false, 1]);
  const b = new Store(dir, 'win001');
  b.change([line('bline000', { pos: 'j', words: 'two' })]); await b.flush(); await a.look();
  assert.deepEqual(a.heard.map((x) => [x.slice(17), x.slice(0, 16)]).sort(), [['9999-mac001', a.stamp('line', 'aline000', 'words')!.slice(0, 16)], ['9999-win001', b.stamp('line', 'bline000', 'words')!.slice(0, 16)]]);
  a.close(); b.close();
});
