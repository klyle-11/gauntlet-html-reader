// What is put into the folder In is taken in and is not there any more: words, addresses, pictures, by a person, by another
// app, by a phone, with several computers looking at the same folder.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { dayOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Left, type Rest } from '../core/left.ts';
import { Outline } from '../core/outline.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'left-')); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const quick: Partial<Rest> = { open: 0, still: 30, every: 100, turn: 250, back: 1500 };
const opened = (home = place(), as = '', rest: Partial<Rest> = {}): Outline => { const o = new Outline(home, new Settings(place()), as); Object.assign(o, { in: new Left(o, { ...quick, ...rest }) }); open.push(o); return o.follow(); };
const until = async (is: () => boolean, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };
const rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const HOUR = 3_600_000, TODAY = `d:${dayOf(Date.now())}`;
/** `ago`: written so long before now. */
const put = (o: Outline, file: string, what: string | Buffer, ago = 0): string => { const at = join(o.home, 'In', file); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, what); if (ago) utimesSync(at, (Date.now() - ago) / 1000, (Date.now() - ago) / 1000); return at; };
const said = (o: Outline, page = TODAY): string[] => o.store.page(page).map(({ line, depth }) => '>'.repeat(depth) + (line.look ? `${line.look}:` : '') + line.words + line.things.map((t) => { const x = o.store.things.get(t)!; return `<${x.kind} ${x.title}>`; }).join(''));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** What one computer wrote comes to another. */
const logs = (from: Outline, to: Outline): void => { for (const f of readdirSync(join(from.home, 'log')).filter((x) => x.includes(from.store.clock.who))) { mkdirSync(join(to.home, 'log'), { recursive: true }); copyFileSync(join(from.home, 'log', f), join(to.home, 'log', f)); } };

test('words become lines, a picture a thing, and nothing is left where they were', async () => {
  const o = opened(), a = put(o, 'Untitled 3.txt', '\ufeffbuy milk\r\n'), b = put(o, 'IMG_2041.PNG', PNG);
  await until(() => said(o).length === 2 && !existsSync(a) && !existsSync(b));
  assert.deepEqual(said(o).sort(), ['<picture IMG_2041>', 'buy milk']);
  const t = [...o.store.things.values()][0];
  assert.deepEqual(readFileSync(o.taker.path(t)!), PNG);
  assert.equal(o.in.failed, '');
});

test('a text of several lines stands under what it is called, if a person called it that', async () => {
  const o = opened();
  put(o, 'Groceries.md', '- milk\n  - two bottles\n- [ ] eggs\n');
  await until(() => said(o).length === 4);
  assert.deepEqual(said(o), ['Groceries', '>li:milk', '>>li:two bottles', '>todo:eggs']);
  put(o, 'the bridge.txt', 'The bridge is closed until May');
  await until(() => said(o).length === 5);
  assert.equal(said(o)[4], 'The bridge is closed until May', 'a name that only says how the text begins is not said twice');
  put(o, '3. The way back.txt', 'over the hill\nthen left');
  await until(() => said(o).length === 8);
  assert.deepEqual(said(o).slice(5), ['3. The way back', '>over the hill', '>then left'], 'a number in a name is part of the name');
});

test('a folder in there is an outline, or a day', async () => {
  const o = opened();
  put(o, 'Bridges/note.txt', 'a cantilever'); put(o, 'Bridges/deeper/1.txt', 'an arch'); put(o, '2024-02-29/note.txt', 'a day that is not every year');
  await until(() => said(o, 'd:2024-02-29').length === 1 && !!o.library('Bridges') && said(o, `l:${o.library('Bridges')!.id}`).length === 2);
  assert.deepEqual(said(o, `l:${o.library('bridges')!.id}`).sort(), ['a cantilever', 'an arch']);
  assert.ok(existsSync(join(o.home, 'In', 'Bridges')), 'the folder stays, for the next one');
});

// (Nothing is asked of the network: names that end so are never looked for outside.)
test('an address is the page it leads to, however it was written down', async () => {
  const o = opened();
  put(o, 'A page about gears.webloc', '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>https://gears.localhost/a?b=1&amp;c=2</string></dict></plist>');
  put(o, 'levers.url', '[InternetShortcut]\r\nURL=https://levers.localhost/\r\n');
  put(o, 'text.txt', 'https://pulleys.localhost/one\n');
  put(o, 'old.webloc', Buffer.concat([Buffer.from('bplist00\xd1\x01\x02SURL_\x10\x19', 'latin1'), Buffer.from('https://screws.localhost/'), Buffer.from('\x08\x0b\x0f\x00\x2b', 'latin1')]));
  await until(() => said(o).length === 4);
  assert.deepEqual([...o.store.things.values()].map((t) => `${t.kind} ${t.url}`).sort(), ['page https://gears.localhost/a?b=1&c=2', 'page https://levers.localhost/', 'page https://pulleys.localhost/one', 'page https://screws.localhost/']);
  assert.equal([...o.store.things.values()].find((t) => /gears/.test(t.url))!.title, 'A page about gears');
});

test('a long text stays one, and is a document', async () => {
  const o = opened(), long = Array.from({ length: 200 }, (_, i) => `sentence number ${i}`).join('\n');
  put(o, 'A long one.txt', long);
  await until(() => said(o).length === 1);
  assert.deepEqual(said(o), ['<doc A long one>']);
  assert.equal(readFileSync(o.taker.path([...o.store.things.values()][0])!, 'utf8'), long);
});

test('what is still being written, is hidden, or has nothing in it is left alone', async () => {
  const o = opened(place(), '', { still: 120 });
  await until(() => existsSync(o.in.dir));
  const hidden = put(o, '.note.txt.icloud', 'x'), part = put(o, 'film.mov.part', 'x'), empty = put(o, 'empty.txt', ''), blank = put(o, 'blank.txt', '\n \n'), grows = put(o, 'text 2.txt', 'one');
  for (let n = 0; n < 6; n++) { await rest(50); writeFileSync(grows, `one${' and more'.repeat(n + 1)}`); assert.deepEqual(said(o), []); }
  await until(() => said(o).length === 1);
  assert.deepEqual(said(o), [`one${' and more'.repeat(6)}`]);
  await rest(200);
  for (const f of [hidden, part, empty, blank]) assert.ok(existsSync(f), f);
  assert.ok(!existsSync(grows));
});

test('it is on the day it was written; something old that is put there now is of today', async () => {
  const home = place(), a = opened(home), old = `d:${dayOf(Date.now() - 50 * HOUR)}`;
  await a.put({ text: 'here before' }); await a.store.flush();
  const log = a.store.own; a.close();
  utimesSync(log, (Date.now() - 100 * HOUR) / 1000, (Date.now() - 100 * HOUR) / 1000);
  put(a, 'note.txt', 'written while Outline was not open', 50 * HOUR);
  const b = new Outline(home, a.settings); Object.assign(b, { in: new Left(b, quick) }); open.push(b); b.follow();
  await until(() => said(b, old).length === 1);
  put(b, 'memo.txt', 'a letter from long ago', 9000 * HOUR);
  await until(() => said(b).length === 2);
  assert.deepEqual(said(b), ['here before', 'a letter from long ago']);
});

test('two computers find the same file before they hear of each other, and it is one line and one thing', async () => {
  const a = opened(), b = opened();
  for (const o of [a, b]) { mkdirSync(join(o.home, 'In', 'Bridges'), { recursive: true }); const at = Date.now() / 1000 - 5; for (const [f, what] of [['Bridges/list.md', '- arch\n- beam\n'], ['photo.png', PNG]] as const) { writeFileSync(join(o.home, 'In', f), what); utimesSync(join(o.home, 'In', f), at, at); } }
  const all = (o: Outline): boolean => said(o).length === 1 && !!o.library('Bridges') && said(o, `l:${o.library('Bridges')!.id}`).length === 3;
  await until(() => all(a) && all(b));
  await a.store.flush(); await b.store.flush();
  logs(a, b); logs(b, a);
  await until(() => [a, b].every((o) => o.store.writers().length === 2));
  await rest(60);
  for (const o of [a, b]) {
    assert.deepEqual(said(o), ['<picture photo>']);
    assert.deepEqual([...o.store.libraries.values()].filter((l) => !l.gone).map((l) => l.name), ['Bridges']);
    assert.deepEqual(said(o, `l:${o.library('Bridges')!.id}`), ['list', '>li:arch', '>li:beam']);
    assert.equal([...o.store.things.values()].length, 1);
  }
  assert.equal([...a.store.things.values()][0].file, [...b.store.things.values()][0].file);
});

test('two programs with one folder take each thing in once', async () => {
  const home = place(), a = opened(home), b = opened(home, 'browser');
  for (let n = 0; n < 12; n++) { put(a, `photo ${n}.png`, Buffer.concat([PNG, Buffer.from([n])])); put(a, `memo ${n}.txt`, `memo number ${n}`); }
  // And some that are called the same, and are not.
  for (let n = 0; n < 6; n++) put(a, `Walk/${n}/photo.png`, Buffer.concat([PNG, Buffer.from([100 + n])]));
  const left = (): string[] => readdirSync(join(home, 'In'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name), all = (o: Outline): boolean => said(o).length === 24 && !!o.library('Walk') && said(o, `l:${o.library('Walk')!.id}`).length === 6;
  await until(() => all(a) && all(b) && !left().length);
  await rest(150);
  for (const o of [a, b]) { assert.ok(all(o)); assert.equal(o.store.things.size, 18); assert.equal(o.in.failed, ''); for (const t of o.store.things.values()) assert.equal(statSync(o.taker.path(t)!).size, PNG.length + 1); assert.equal(new Set([...o.store.things.values()].map((t) => t.file)).size, 18); }
  assert.equal(readdirSync(join(home, 'Things', String(new Date().getFullYear()))).length, 18);
});

test('what was taken in, and then away, on one computer does not come back from another that finds the file late', async () => {
  const a = opened(), b = opened(place(), '', { open: 1e6, every: 1e6 }), at = put(a, 'note.txt', 'not wanted'), { mtimeMs } = statSync(at);
  await until(() => said(a).length === 1 && !existsSync(at));
  const [{ line }] = a.store.page(TODAY);
  a.store.change([['line', line.id, { gone: Date.now() }]]); await a.store.flush();
  logs(a, b);
  await until(() => b.store.lines.has(line.id));
  const late = put(b, 'note.txt', 'not wanted');
  utimesSync(late, mtimeMs / 1000, mtimeMs / 1000);
  const c = new Outline(b.home, b.settings); Object.assign(c, { in: new Left(c, quick) }); open.push(c); b.close(); c.follow();
  await rest(500);
  assert.deepEqual(said(c), []);
  assert.ok(existsSync(late), 'it waits: the other may take it away yet');
  await until(() => said(c).length === 1 && !existsSync(late), 'nobody did, so someone wants it there');
});

test('put there once more after its line was taken away, it is there once more', async () => {
  const o = opened(), at = put(o, 'note.txt', 'said twice'), { mtimeMs } = statSync(at);
  await until(() => said(o).length === 1 && !existsSync(at));
  o.store.change([['line', o.store.page(TODAY)[0].line.id, { gone: Date.now() }]]);
  put(o, 'note.txt', 'said twice'); utimesSync(at, mtimeMs / 1000, mtimeMs / 1000);
  await until(() => said(o).length === 1 && !existsSync(at));
  assert.deepEqual(said(o), ['said twice']);
});

test('of a file that is only ever added to, by one who has not heard that it was taken, what is new comes in', async () => {
  const o = opened(), at = put(o, 'note.txt', 'one\ntwo');
  await until(() => said(o).length === 2 && !existsSync(at));
  put(o, 'note.txt', 'one\ntwo\nthree');
  await until(() => said(o).length === 3 && !existsSync(at));
  assert.deepEqual(said(o), ['one', 'two', 'three']);
  put(o, 'note.txt', 'one');
  await until(() => said(o).length === 4);
});
