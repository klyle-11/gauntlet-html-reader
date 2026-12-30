// The same outlines on several computers, by way of nothing but files: what a cloud drive, a wrong clock, a full disk or a
// crash can do to them, and that nothing written is lost by it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, openSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Model, Store, type Change, type Op, type Options } from '../core/store.ts';

const dirs: string[] = [], open: Store[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'outline-sync-')); dirs.push(d); return d; };
const store = (dir: string, who: string, o?: Options): Store => { const s = new Store(dir, who, o); open.push(s); return s; };
after(() => { for (const s of open) s.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const line = (id: string, f: object): Op => ['line', id, { page: 'd:2026-12-25', ...f }];
const row = (at: number, who: string, id: string, f: object): string => `${JSON.stringify([`${String(at).padStart(16, '0')}-0000-${who}`, 'line', id, { page: 'd:2026-12-25', ...f }])}\n`;
const words = (s: Store, id: string): string | undefined => s.lines.get(id)?.words;
const until = async (is: () => boolean, most = 3000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error('it did not happen'); await new Promise((r) => setTimeout(r, 5)); } };

test('what one app writes is in the other at once, both ways, with nothing closed in between', async () => {
  const dir = place(), a = store(dir, 'mac001'), b = store(dir, 'mac002');
  a.follow(); b.follow(); await a.look(); await b.look();
  const heard = (s: Store, id: string): Promise<void> => new Promise((done) => { const off = s.on((c: Change) => { if (c.rows.some((r) => r[2] === id)) { off(); done(); } }); });
  for (const [from, to, id] of [[a, b, 'froma000'], [b, a, 'fromb000']] as const) {
    const t = performance.now(), there = heard(to, id);
    from.change([line(id, { words: 'hello' })]);
    await there;
    assert.ok(performance.now() - t < 200, `${performance.now() - t} ms`);
    assert.equal(words(to, id), 'hello');
  }
});

test('a computer whose clock is hours ahead is heard, and what is changed after it still wins', () => {
  const dir = place(), ahead = Date.now() + 3 * 3_600_000, s = store(dir, 'mac001');
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), row(ahead, 'phone1', 'shared00', { words: 'from the fast one' }));
  s.catchUp();
  assert.equal(words(s, 'shared00'), 'from the fast one');
  s.change([line('shared00', { words: 'changed here since' })]); s.close();
  assert.equal(words(store(dir, 'mac003'), 'shared00'), 'changed here since');
  assert.ok(s.writers().find((w) => w.who === 'phone1')!.ahead > 2 * 3_600_000);
});

test('a change from further ahead waits until its time has come, and is not lost', async () => {
  const dir = place(), s = store(dir, 'mac001'), now = Date.now, days = 5 * 86_400_000;
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), row(now() + days, 'phone1', 'later000', { words: 'from next week' }) + row(now(), 'phone1', 'fine0000', { words: 'now' }));
  s.catchUp();
  assert.deepEqual([words(s, 'later000'), words(s, 'fine0000'), s.awaited.early], [undefined, 'now', 1]);
  Date.now = () => now() + days;
  try { await s.look(); } finally { Date.now = now; }
  assert.deepEqual([words(s, 'later000'), s.awaited.early], ['from next week', 0]);
});

test('a line that one took away and another wrote in after that is there, whichever is heard of first', () => {
  const now = Date.now() - 9000, made = row(now, 'mac001', 'shared00', { words: 'as it was' }), gone = `${JSON.stringify([`${String(now + 1000).padStart(16, '0')}-0000-mac001`, 'line', 'shared00', { gone: now + 1000 }])}\n`, after = row(now + 2000, 'win001', 'shared00', { words: 'and some more' }), before = row(now + 500, 'win001', 'shared00', { words: 'too early' });
  const said = (...rows: string[]): string => { const m = new Model(); for (const r of rows) { const [stamp, kind, id, f] = JSON.parse(r); m.take(stamp, kind, id, f); } const l = m.lines.get('shared00')!; return l.gone ? 'gone' : l.words; };
  for (const order of [[made, gone, after], [made, after, gone], [gone, after, made], [after, gone, made], [gone, made, after]]) assert.equal(said(...order), 'and some more');
  for (const order of [[made, gone, before], [before, gone, made], [gone, before, made]]) assert.equal(said(...order), 'gone', 'what was written before stays away with it');
});

test('what is said once more is known everywhere to have been said then, though it was no news here', () => {
  const dir = place(), a = store(dir, 'mac001'), b = store(dir, 'win001');
  a.change([line('shared00', { words: 'one' })]); a.close(); b.catchUp();
  // The other says something else, which has not come here yet when the first is said again.
  b.change([line('shared00', { words: 'two' })]);
  for (const t = Date.now(); Date.now() < t + 2;);
  assert.deepEqual(a.change([line('shared00', { words: 'one' })]), [], 'no window has to draw it');
  a.close(); b.close(); a.catchUp(); b.catchUp();
  assert.deepEqual([words(a, 'shared00'), words(b, 'shared00'), words(store(dir, 'new001'), 'shared00')], ['one', 'one', 'one']);
});

test('changes made in another app are taken in with the time each was made, and win or lose by it', async () => {
  const dir = place(), a = store(dir, 'mac001'), now = Date.now(), at = (ms: number): string => `${String(now + ms).padStart(16, '0')}-0000-hub001`;
  a.change([line('shared00', { words: 'mine', look: 'h1' })]);
  const heard: Change[] = []; a.on((c) => heard.push(c));
  const rows = a.settle([[at(-5000), 'line', 'shared00', { words: 'said before that' }], [at(900), 'line', 'shared00', { look: 'li' }], [at(900), 'line', 'theirs00', { page: 'd:2026-12-25', words: 'new' }], [at(900), 'line', 'no such name!', { words: 'x' }]]);
  assert.deepEqual([rows.length, heard.length, words(a, 'shared00'), a.lines.get('shared00')!.look, words(a, 'theirs00')], [2, 1, 'mine', 'li', 'new']);
  assert.equal(a.stamp('line', 'theirs00', 'words'), at(900));
  a.change([line('theirs00', { words: 'mended here' })]);
  assert.equal(words(a, 'theirs00'), 'mended here', 'what is changed here since comes after it');
  a.close();
  const again = store(dir, 'win001');
  assert.deepEqual([words(again, 'theirs00'), again.stamp('line', 'shared00', 'look')], ['mended here', at(900)]);
  assert.ok((await again.history('line', 'shared00')).some((v) => v.fields.words === 'said before that'), 'what lost can still be read back');
});

test('after a crash in the middle of a line, the next one is whole', async () => {
  const dir = place(), a = store(dir, 'mac001');
  a.change([line('before00', { words: 'before' })]); a.close();
  appendFileSync(join(dir, 'log', 'mac001.jsonl'), row(Date.now(), 'mac001', 'half0000', { words: 'never finished' }).slice(0, 50));
  const b = store(dir, 'mac001');
  b.change([line('after000', { words: 'after' })]); await b.flush();
  const c = store(dir, 'mac009');
  assert.deepEqual([words(c, 'before00'), words(c, 'half0000'), words(c, 'after000')], ['before', undefined, 'after']);
});

test('what cannot be written is kept, also while the app is closed, and written when it can be', async () => {
  const dir = place(), own = place(), away = `${dir}-away`, o = { own, chosen: true }, a = store(dir, 'mac001', o);
  dirs.push(away);
  let said = '';
  a.onTrouble = (why) => { said = why; };
  renameSync(dir, away);
  a.change([line('kept0000', { words: 'written while the drive was away' })]); await a.flush();
  assert.match(said, /not there/); assert.match(a.failed, /kept on this computer/);
  assert.ok(!existsSync(dir), 'a folder that was chosen is not made anew');
  a.close();
  // Closed, opened again without the folder, and then it is back.
  const b = store(dir, 'mac001', o);
  assert.equal(words(b, 'kept0000'), 'written while the drive was away');
  renameSync(away, dir);
  await b.look(); await b.flush();
  assert.equal(b.failed, ''); assert.ok(!existsSync(join(own, 'unwritten.jsonl')));
  assert.equal(words(store(dir, 'mac009'), 'kept0000'), 'written while the drive was away');
});

test('a folder that was away and comes back brings what others wrote meanwhile', async () => {
  const dir = place(), away = `${dir}-away`, a = store(dir, 'mac001', { chosen: true });
  dirs.push(away);
  a.change([line('mine0000', { words: 'mine' })]); await a.flush();
  renameSync(dir, away); await a.look();
  assert.match(a.failed, /not there/);
  writeFileSync(join(away, 'log', 'win001.jsonl'), row(Date.now(), 'win001', 'theirs00', { words: 'theirs' }));
  renameSync(away, dir); await a.look();
  assert.deepEqual([a.failed, words(a, 'theirs00')], ['', 'theirs']);
});

test('another copy of a log in the place of the one that was read is read from the top', () => {
  const dir = place(), at = join(dir, 'log', 'win001.jsonl'), s = store(dir, 'mac001'), now = Date.now();
  writeFileSync(at, row(now - 9, 'win001', 'first000', { words: 'first' })); s.catchUp();
  writeFileSync(at, row(now - 8, 'win001', 'other000', { words: 'a longer one, that begins otherwise' }) + row(now - 7, 'win001', 'more0000', { words: 'more' }) + row(now - 6, 'win001', 'evenmore', { words: 'and more' }));
  s.catchUp();
  assert.deepEqual(['first000', 'other000', 'more0000', 'evenmore'].map((id) => !!words(s, id)), [true, true, true, true]);
});

test('our own log put back as an older copy is made whole again, and is not doubted for a moment’s wrong size', async () => {
  const dir = place(), s = store(dir, 'mac001', { patience: 40 }), at = join(dir, 'log', 'mac001.jsonl');
  s.change([line('early000', { words: 'early' })]); await s.flush();
  const older = readFileSync(at).length;
  s.change([line('late0000', { words: 'late' }), ['place', 'light000', { name: 'Light' }]]); await s.flush();
  const whole = readFileSync(at);
  truncateSync(at, older); await s.look();
  writeFileSync(at, whole); await s.look(); await new Promise((r) => setTimeout(r, 60)); await s.look();
  assert.deepEqual(readFileSync(at), whole, 'nothing is written twice when it was only so for a moment');
  truncateSync(at, older); await s.look(); await new Promise((r) => setTimeout(r, 60)); await s.look();
  const other = store(dir, 'mac009');
  assert.deepEqual([words(other, 'early000'), words(other, 'late0000'), other.libraries.get('light000')?.name], ['early', 'late', 'Light']);
});

test('a log that is not on this computer yet holds nothing up', { skip: process.platform === 'win32' }, async () => {
  const dir = place(), at = (n: string): string => join(dir, 'log', n);
  store(dir, 'mac000');
  writeFileSync(at('cloud1.jsonl'), row(Date.now(), 'cloud1', 'coming00', { words: 'came down' }));
  const s = store(dir, 'mac001', { away: (f) => f.isFIFO() || f.ino === ino(at('cloud1.jsonl')) });
  assert.equal(words(s, 'coming00'), undefined, 'opening does not wait for it');
  await s.look(); await until(() => words(s, 'coming00') === 'came down');
  // One whose reading does not end, as when there is no network: the others go on being read.
  execFileSync('mkfifo', [at('stuck1.jsonl')]);
  writeFileSync(at('win001.jsonl'), row(Date.now(), 'win001', 'theirs00', { words: 'theirs' }));
  await s.look();
  assert.deepEqual([words(s, 'theirs00'), s.awaited.logs], ['theirs', 1]);
  const comes = openSync(at('stuck1.jsonl'), 'r+');
  try { await until(() => !s.awaited.logs); } finally { closeSync(comes); }
});
const ino = (at: string): number => Number(execFileSync('stat', process.platform === 'darwin' ? ['-f', '%i', at] : ['-c', '%i', at]).toString());

test('a long log goes on in another file, which others read on in, and we too after a restart', async () => {
  const dir = place(), a = store(dir, 'mac001'), b = store(dir, 'win001');
  for (let i = 0; i < 40; i++) { a.change([line(`long${String(i).padStart(4, '0')}`, { words: `${i} ${'x'.repeat(9000)}` })]); await a.flush(); }
  assert.deepEqual(readdirSync(join(dir, 'log')).filter((n) => n.startsWith('mac001')).sort(), ['mac001.2.jsonl', 'mac001.jsonl']);
  b.catchUp();
  assert.equal([...b.lines.keys()].filter((k) => k.startsWith('long')).length, 40);
  a.close();
  const again = store(dir, 'mac001'), before = readFileSync(join(dir, 'log', 'mac001.jsonl')).length;
  again.change([line('after000', { words: 'after' })]); await again.flush();
  assert.equal(readFileSync(join(dir, 'log', 'mac001.jsonl')).length, before, 'what is full is not touched again');
  b.catchUp();
  assert.equal(words(b, 'after000'), 'after');
});

test('two copies of the app that have the same name still see each other', async () => {
  const dir = place(), a = store(dir, 'mac001'), b = store(dir, 'mac001');
  a.change([line('froma000', { words: 'from the one' })]); await a.flush(); await b.look();
  b.change([line('fromb000', { words: 'from the other' })]); await b.flush(); await a.look();
  assert.deepEqual([words(a, 'fromb000'), words(b, 'froma000')], ['from the other', 'from the one']);
});

test('who writes here is known by the name of the computer, and a copy the cloud made counts with its own', async () => {
  const dir = place(), a = store(dir, 'mac001'), now = Date.now();
  a.follow();
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), row(now - 5000, 'phone1', 'one00000', { words: '1' }));
  writeFileSync(join(dir, 'log', 'phone1 2.jsonl'), row(now - 1000, 'phone1', 'two00000', { words: '2' }));
  writeFileSync(join(dir, 'log', 'phone1.json'), '{"name":"The phone"}');
  await a.look();
  const w = a.writers().filter((x) => !x.own);
  assert.deepEqual(w.map((x) => [x.who, x.name, x.at]), [['phone1', 'The phone', now - 1000]]);
  assert.ok(existsSync(join(dir, 'log', 'mac001.json')));
  assert.deepEqual([words(a, 'one00000'), words(a, 'two00000')], ['1', '2']);
});

test('a window that is open shows a change that was made elsewhere before the last one here, and only now came in', async () => {
  const dir = place(), a = store(dir, 'mac001'), now = Date.now(), window = new Model();
  writeFileSync(join(dir, 'log', 'mac001.jsonl'), row(now - 9000, 'mac001', 'line0000', { words: 'buy oil', pos: 'i' }) + row(now - 1000, 'mac001', 'line0000', { words: 'buy linseed oil' }));
  a.catchUp();
  for (const [kind, id, fields] of a.all()) window.whole(kind, id, structuredClone(fields));
  a.on(({ rows }) => { for (const [stamp, kind, id, fields] of rows) window.take(stamp, kind, id, fields); });
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), row(now - 5000, 'phone1', 'line0000', { done: true, words: 'buy oils' }));
  await a.look();
  // Ticked there, mended here since: both stand.
  assert.deepEqual([window.lines.get('line0000')!.done, window.lines.get('line0000')!.words], [true, 'buy linseed oil']);
  // Read again from the app: what is not said is as it was at first.
  a.change([line('line0000', { done: false, look: '' })]);
  for (const [kind, id, fields] of a.all()) window.whole(kind, id, structuredClone(fields));
  assert.deepEqual(window.lines.get('line0000'), a.lines.get('line0000'));
});

// What stands is kept on this computer, so that years of changes are not read again at each opening.
const all = (s: Store): string => JSON.stringify([...s.lines.values(), ...s.libraries.values(), ...s.things.values()].sort((x, y) => (x.id < y.id ? -1 : 1)));
const years = (dir: string, who: string, n = 400): void => { const at = Date.now() - 1e7; let text = ''; for (let i = 0; i < n; i++) text += row(at + i * 10, who, `line${String(i % 60).padStart(4, '0')}`, i < 60 ? { words: `first ${i}`, pos: `a${i + 10}` } : i % 3 ? { words: `again ${i} [[l:place001]]` } : { done: !!(i % 2) }); appendFileSync(join(dir, 'log', `${who}.jsonl`), text); };

test('opened again it knows the same, from what stood and what was added since', async () => {
  const dir = place(), own = place(), a = store(dir, 'mac001', { own });
  years(dir, 'mac002'); years(dir, 'phone1', 300); a.catchUp();
  a.change([line('mine0000', { words: 'mine' }), ['place', 'place001', { name: 'Garden' }]]);
  await a.remember(); a.close();
  const kept = join(own, 'known-mac001.jsonl'), was = all(a);
  assert.ok(existsSync(kept)); assert.deepEqual(readdirSync(own).sort(), ['active-mac001.json', 'known-mac001.jsonl', 'read-mac001.json']);
  // Nothing of the logs is read, or a word in them that was swapped would be seen.
  const text = readFileSync(join(dir, 'log', 'phone1.jsonl'), 'utf8'), s = statSync(join(dir, 'log', 'phone1.jsonl'));
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), text.replaceAll('again', 'AGAIN')); utimesSync(join(dir, 'log', 'phone1.jsonl'), s.atime, s.mtime);
  assert.equal(all(store(dir, 'mac001', { own })), was);
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), text); utimesSync(join(dir, 'log', 'phone1.jsonl'), s.atime, s.mtime);
  // What others add is added, one that comes late with an older change as well.
  appendFileSync(join(dir, 'log', 'mac002.jsonl'), row(Date.now(), 'mac002', 'mine0000', { words: 'ours' }));
  writeFileSync(join(dir, 'log', 'tablet.jsonl'), row(Date.now() - 2e7, 'tablet', 'mine0000', { fold: true, words: 'long ago' }));
  const b = store(dir, 'mac001', { own });
  assert.deepEqual([words(b, 'mine0000'), b.lines.get('mine0000')!.fold], ['ours', true]);
  assert.equal(all(b), all(store(dir, 'mac009')));
  assert.deepEqual([...b.uses.get('l:place001')!].sort(), [...store(dir, 'mac008').uses.get('l:place001')!].sort());
  assert.deepEqual(b.writers().map((w) => w.who).sort(), ['mac001', 'mac002', 'phone1', 'tablet']);
});

test('what was kept counts only with the logs it was made from', async () => {
  const dir = place(), own = place(), kept = join(own, 'known-mac001.jsonl'), log = join(dir, 'log', 'mac002.jsonl');
  const fresh = async (): Promise<void> => { rmSync(join(dir, 'log'), { recursive: true, force: true }); const a = store(dir, 'mac001', { own }); years(dir, 'mac002'); a.catchUp(); await a.remember(); a.close(); assert.ok(existsSync(kept)); };
  // The log was taken away, or an older copy is in its place: what is in it now is all there is.
  await fresh(); rmSync(log); assert.equal(store(dir, 'mac001', { own }).lines.size, 0); assert.ok(!existsSync(kept));
  await fresh(); writeFileSync(log, row(Date.now(), 'mac002', 'other000', { words: 'another' })); assert.deepEqual([...store(dir, 'mac001', { own }).lines.keys()], ['other000']);
  // Half of it, a line that is broken, fields this version does not know of: all is read from the logs.
  for (const spoil of [(t: string) => t.slice(0, t.length / 2), (t: string) => t.replace(/\n\["line","line0007".*/, '\n["line","line0007",{'), (t: string) => t.replace('words', 'wordz')]) {
    await fresh(); writeFileSync(kept, spoil(readFileSync(kept, 'utf8')));
    assert.equal(all(store(dir, 'mac001', { own })), all(store(dir, 'mac009'))); assert.ok(!existsSync(kept));
  }
  // Another folder has nothing to do with it.
  await fresh(); assert.equal(store(place(), 'mac001', { own }).lines.size, 0);
});

test('a change from further ahead still waits after it was kept', async () => {
  const dir = place(), own = place(), a = store(dir, 'mac001', { own }), now = Date.now, days = 5 * 86_400_000;
  writeFileSync(join(dir, 'log', 'phone1.jsonl'), row(now() + days, 'phone1', 'later000', { words: 'from next week' }) + row(now(), 'phone1', 'fine0000', { words: 'now' }));
  a.catchUp(); await a.remember(); a.close();
  const b = store(dir, 'mac001', { own });
  assert.deepEqual([words(b, 'later000'), words(b, 'fine0000'), b.awaited.early], [undefined, 'now', 1]);
  Date.now = () => now() + days;
  try { await b.look(); } finally { Date.now = now; }
  assert.equal(words(b, 'later000'), 'from next week');
});
