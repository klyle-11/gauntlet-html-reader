// Each page as a text in the folder: written there a moment later, and what is written in it on the page, whoever wrote it,
// with whatever a cloud does to a file on the way.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { spread } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { Pages, type Pace } from '../core/pages.ts';
import type { Op } from '../core/store.ts';
import { sealed, unsealed } from '../core/text.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'pages-')); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const quick: Partial<Pace> = { open: 0, soon: 15, often: 80, quiet: 10, named: 40, still: 40, every: 200, others: 4000, log: 400, first: 250, back: 2000 };
const opened = (home: string, own = place(), pace: Partial<Pace> = {}): Outline => { const o = new Outline(home, new Settings(own)); Object.assign(o, { pages: new Pages(o, { ...quick, ...pace }) }); open.push(o); return o.follow(); };
const until = async (is: () => boolean, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };
const rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const DAY = 'd:2026-12-25';
const lines = (page: string, ...words: string[]): Op[] => spread(null, null, words.length).map((pos, i): Op => ['line', `${page.slice(2, 6)}line${String(i).padStart(2, '0')}`, { page, pos, words: words[i], made: 1000 + i }]);
const outline = (id: string, name: string, made = 1000): Op => ['place', id, { name, pos: 'i', made }];
const said = (o: Outline, page: string): string[] => o.store.page(page).map(({ line, depth }) => '>'.repeat(depth) + (line.look && !/^(li|ol)$/.test(line.look) ? `${line.look}:` : '') + line.words);
const at = (o: Outline, file: string): string => join(o.home, 'Pages', file);
/** What anyone sees of a file. */
const read = (o: Outline, file: string): string => { try { return unsealed(readFileSync(at(o, file), 'utf8')).text; } catch { return ''; } };
const write = (o: Outline, file: string, text: string, when = 0): void => { writeFileSync(at(o, file), text); if (when) utimesSync(at(o, file), when / 1000, when / 1000); };
/** As an editor does it: the words are others, and the line at the end that nobody sees is still there. */
const edit = (o: Outline, file: string, how: (text: string) => string, to = file): void => { const raw = readFileSync(at(o, file), 'utf8'), { text } = unsealed(raw); writeFileSync(at(o, to), how(text) + raw.slice(text.length)); };
/** What a cloud does: a file of one computer is on the other, and says when it was written. */
const carry = (from: Outline, to: Outline, file: string, as = file): void => { const path = join(to.home, as), s = statSync(join(from.home, file)); mkdirSync(join(path, '..'), { recursive: true }); copyFileSync(join(from.home, file), `${path}.part`); utimesSync(`${path}.part`, s.mtimeMs / 1000, s.mtimeMs / 1000); renameSync(`${path}.part`, path); };
const logs = (from: Outline, to: Outline): void => { for (const f of readdirSync(join(from.home, 'log')).filter((x) => x.includes(from.store.clock.who))) carry(from, to, `log/${f}`); };
const files = (o: Outline): string[] => (existsSync(join(o.home, 'Pages')) ? readdirSync(join(o.home, 'Pages'), { recursive: true }) : []).map(String).filter((f) => f.endsWith('.md')).sort();

test('each outline and each day is a text a moment later, and a change on the page is in it', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'a wheel with teeth', 'turns [[d:2026-12-25]]'), ...lines(DAY, 'about [[l:gears000]]')]);
  await until(() => read(o, 'Gears.md') === 'a wheel with teeth\n\nturns [[2026-12-25]]\n');
  await until(() => read(o, 'Days/2026-12-25.md') === 'about [[Gears]]\n');
  assert.deepEqual(files(o), ['Days/2026-12-25.md', 'Gears.md'], 'a day with nothing on it has none');
  o.store.change([['line', 'gearline00', { words: 'a wheel with **teeth**', look: 'h1' }]]);
  await until(() => read(o, 'Gears.md').startsWith('# a wheel with **teeth**\n'));
});

test('what is written in the file is on the page, and a line that was mended is still that line', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'a wheel with teeth', 'and a smaller one')]);
  await until(() => !!read(o, 'Gears.md'));
  write(o, 'Gears.md', 'a wheel with many teeth\n\n- [ ] draw it\n\nand a smaller one\n');
  await until(() => said(o, 'l:gears000').length === 3);
  assert.deepEqual(said(o, 'l:gears000'), ['a wheel with many teeth', 'todo:draw it', 'and a smaller one']);
  assert.equal(o.store.lines.get('gearline00')!.words, 'a wheel with many teeth');
  await rest(150);
  assert.equal(read(o, 'Gears.md'), 'a wheel with many teeth\n\n- [ ] draw it\n\nand a smaller one\n', 'the file is left as the person wrote it');
});

test('one writes on the page while another writes in its file, and both are there', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two', 'three words here')]);
  await until(() => !!read(o, 'Gears.md'));
  await rest(60);
  o.store.change([['line', 'gearline00', { words: 'one, on the page' }], ['line', 'gearline02', { words: 'three words here, on the page' }]]);
  write(o, 'Gears.md', 'one\n\ntwo, in the file\n\nthe three words here\n\nfour, in the file\n');
  await until(() => said(o, 'l:gears000').length === 4);
  const want = ['one, on the page', 'two, in the file', 'the three words here, on the page', 'four, in the file'];
  assert.deepEqual(said(o, 'l:gears000'), want);
  await until(() => read(o, 'Gears.md') === `${want.join('\n\n')}\n`);
});

test('a new file is a new outline, and one that gets another name gives it to the outline', async () => {
  const o = opened(place());
  o.store.change([...lines(DAY, 'see [[Levers]]')].map(([k, id, f]): Op => [k, id, { ...f, words: 'see \\[\\[Levers\\]\\]' } as object]));
  await until(() => existsSync(at(o, 'Days')));
  write(o, 'Levers.md', '# Levers\n\na long arm\n- and a short one\n');
  await until(() => !!o.library('Levers'));
  const page = `l:${o.library('Levers')!.id}`;
  await until(() => said(o, page).length === 2);
  assert.deepEqual(said(o, page), ['a long arm', 'and a short one']);
  assert.equal(o.store.lines.get('2026line00')!.words, `see [[${page}]]`, 'where it was named before there was one, it is meant now');
  await rest(150);
  assert.equal(read(o, 'Levers.md'), '# Levers\n\na long arm\n- and a short one\n');
  renameSync(at(o, 'Levers.md'), at(o, 'Arms.md'));
  await until(() => o.name(page) === 'Arms');
  await until(() => read(o, 'Arms.md').startsWith('# Arms\n\na long arm'));
  await until(() => read(o, 'Days/2026-12-25.md') === 'see [[Arms]]\n');
  assert.ok(!files(o).includes('Levers.md'));
  mkdirSync(at(o, 'Machines')); renameSync(at(o, 'Arms.md'), at(o, 'Machines/Arms.md'));
  await rest(200);
  o.store.change([['place', page.slice(2), { name: 'Long arms' }]]);
  await until(() => read(o, 'Machines/Long arms.md').startsWith('# Long arms\n\na long arm'), 'it stays in the folder it was put in');
  assert.deepEqual(files(o), ['Days/2026-12-25.md', 'Machines/Long arms.md']);
});

test('a file that is empty, or gone, takes nothing away', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => read(o, 'Gears.md') === 'one\n\ntwo\n');
  write(o, 'Gears.md', '');
  await until(() => read(o, 'Gears.md') === 'one\n\ntwo\n');
  rmSync(at(o, 'Gears.md'));
  await until(() => read(o, 'Gears.md') === 'one\n\ntwo\n');
  rmSync(join(o.home, 'Pages'), { recursive: true });
  await until(() => read(o, 'Gears.md') === 'one\n\ntwo\n');
  assert.deepEqual(said(o, 'l:gears000'), ['one', 'two']);
});

test('what an editor writes before a text stays there', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one')]);
  await until(() => !!read(o, 'Gears.md'));
  write(o, 'Gears.md', '---\ntags: [a, b]\n---\none\n\ntwo\n');
  await until(() => said(o, 'l:gears000').length === 2);
  assert.deepEqual(said(o, 'l:gears000'), ['one', 'two']);
  o.store.change([['line', 'gearline00', { words: 'uno' }]]);
  await until(() => read(o, 'Gears.md') === '---\ntags: [a, b]\n---\nuno\n\ntwo\n');
});

test('outlines that are called the same have a file each', async () => {
  const o = opened(place());
  o.store.change([outline('gearsb00', 'Gears', 2000), outline('gearsa00', 'Gears', 1000), outline('gearsc00', 'gears', 3000), outline('dayname0', '2026-12-25', 1), ...lines('l:gearsa00', 'first'), ['line', 'secondline', { page: 'l:gearsb00', pos: 'i', words: 'second' }]]);
  await until(() => files(o).length === 4);
  assert.deepEqual(files(o), ['2026-12-25_.md', 'Gears 2.md', 'Gears.md', 'gears 3.md']);
  await until(() => read(o, 'Gears.md') === 'first\n' && read(o, 'Gears 2.md') === 'second\n');
  o.store.change([['place', 'gearsa00', { gone: Date.now() }]]);
  await until(() => read(o, 'Gears.md') === 'second\n' && files(o).length === 3);
});

test('what was written in a file while Outline was closed is taken in when it is opened', async () => {
  const home = place(), own = place(), a = opened(home, own);
  a.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two', 'three')]);
  await until(() => !!read(a, 'Gears.md'));
  await rest(30);
  a.store.change([['line', 'gearline00', { words: 'one, just before it was closed' }]]);
  a.close();
  assert.equal(read(a, 'Gears.md'), 'one, just before it was closed\n\ntwo\n\nthree\n');
  write(a, 'Gears.md', 'one, just before it was closed\n\nthree\n\nfour\n');
  const b = opened(home, own);
  await until(() => said(b, 'l:gears000').at(-1) === 'four');
  assert.deepEqual(said(b, 'l:gears000'), ['one, just before it was closed', 'three', 'four']);
  assert.equal(b.store.lines.get('gearline02')!.words, 'three');
});

test('turned off the files go, but for one that someone wrote in, and turned on they are there again', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), outline('levers00', 'Levers'), ...lines('l:gears000', 'one'), ...lines('l:levers00', 'two'), ...lines(DAY, 'three')]);
  await until(() => files(o).length === 3 && files(o).every((f) => read(o, f)));
  await rest(60);
  await o.pages.turn(false);
  assert.deepEqual([o.pages.on, existsSync(join(o.home, 'Pages'))], [false, false]);
  o.store.change([['line', 'gearline00', { words: 'one more' }]]);
  await rest(100);
  assert.ok(!existsSync(join(o.home, 'Pages')));
  await o.pages.turn(true);
  await until(() => read(o, 'Gears.md') === 'one more\n' && files(o).length === 3);
});

test('the last line of a file says what it was, and nobody sees it', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => read(o, 'Gears.md') === 'one\n\ntwo\n');
  const raw = readFileSync(at(o, 'Gears.md'), 'utf8');
  assert.equal(raw, sealed('l:gears000', 'one\n\ntwo\n'));
  assert.match(raw, /\ntwo\n[ \t]{32}\n$/);
  // Someone goes on writing there, with a space first.
  writeFileSync(at(o, 'Gears.md'), `${raw.trimEnd()}${raw.slice(raw.trimEnd().length).replace(/\n$/, '')} three\n`);
  await until(() => said(o, 'l:gears000').length === 3);
  assert.deepEqual(said(o, 'l:gears000'), ['one', 'two', 'three']);
});

test('a file that someone made gets that line too, when it was let alone for a while, and not a letter of it is another', async () => {
  const o = opened(place());
  await until(() => o.pages.on && existsSync(o.home));
  mkdirSync(join(o.home, 'Pages'), { recursive: true });
  const text = '---\ntags: x\n---\n* one\n* two\n\n\nand *more*\n';
  write(o, 'Levers.md', text);
  await until(() => said(o, `l:${o.library('Levers')?.id}`).length === 3);
  await until(() => !!unsealed(readFileSync(at(o, 'Levers.md'), 'utf8')).mark);
  assert.equal(read(o, 'Levers.md'), text);
  assert.deepEqual(said(o, `l:${o.library('Levers')!.id}`), ['one', 'two', 'and _more_']);
});

test('two who wrote in the same text at the same time: what the one had not seen, it did not take out', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two', 'three')]);
  await until(() => !!read(o, 'Gears.md'));
  const raw = readFileSync(at(o, 'Gears.md'), 'utf8');
  await rest(60);
  edit(o, 'Gears.md', () => 'one\n\ntwo, longer here\n\nthree\n\nfour from here\n');
  await until(() => said(o, 'l:gears000').length === 4);
  // It comes from a phone, and was written before that one had heard of the other.
  writeFileSync(at(o, 'Gears.md'), raw.replace('one\n', 'one\n\nfive from there\n')); utimesSync(at(o, 'Gears.md'), new Date(), new Date(Date.now() - 1500));
  await until(() => said(o, 'l:gears000').length === 5);
  assert.deepEqual(said(o, 'l:gears000'), ['one', 'five from there', 'two, longer here', 'three', 'four from here']);
  await until(() => read(o, 'Gears.md') === `${said(o, 'l:gears000').join('\n\n')}\n`);
  // What it has seen it can take out.
  edit(o, 'Gears.md', (t) => t.replace('four from here\n', ''));
  await until(() => said(o, 'l:gears000').length === 4);
});

test('two who wrote at the same time, and the cloud puts the one aside for the other: both are there', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two', 'three')]);
  await until(() => !!read(o, 'Gears.md'));
  const raw = readFileSync(at(o, 'Gears.md'), 'utf8'), late = (file: string, text: string, ago: number): void => { writeFileSync(`${at(o, file)}.part`, text); utimesSync(`${at(o, file)}.part`, new Date(), new Date(Date.now() - ago)); renameSync(`${at(o, file)}.part`, at(o, file)); };
  late('Gears.md', raw.replace('one\n', 'one, from a phone\n\nmore from a phone\n'), 1600);
  await until(() => said(o, 'l:gears000').length === 4);
  renameSync(at(o, 'Gears.md'), at(o, 'Gears (conflicted copy).md'));
  late('Gears.md', raw.replace('one\n', 'one, from a tablet\n').replace('three\n', 'three\n\nmore from a tablet\n'), 1500);
  await until(() => said(o, 'l:gears000').length === 5 && !files(o).includes('Gears (conflicted copy).md'));
  assert.deepEqual(said(o, 'l:gears000'), ['one, from a phone, from a tablet', 'more from a phone', 'two', 'three', 'more from a tablet']);
  await until(() => read(o, 'Gears.md') === `${said(o, 'l:gears000').join('\n\n')}\n`);
});

test('what someone wrote in a file and took back again is not there any more', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => !!read(o, 'Gears.md'));
  const raw = readFileSync(at(o, 'Gears.md'), 'utf8');
  await rest(60);
  edit(o, 'Gears.md', (t) => t.replace('one', 'one more').replace('two\n', 'two\n\nthree\n'));
  await until(() => said(o, 'l:gears000').length === 3);
  writeFileSync(at(o, 'Gears.md'), raw);
  await until(() => said(o, 'l:gears000').length === 2);
  assert.deepEqual(said(o, 'l:gears000'), ['one', 'two']);
  await rest(150);
  assert.equal(readFileSync(at(o, 'Gears.md'), 'utf8'), raw);
});

test('a second file that a cloud made of one is taken in and goes, and one that a person made stays', async () => {
  const o = opened(place());
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => !!read(o, 'Gears.md'));
  const first = readFileSync(at(o, 'Gears.md'), 'utf8');
  o.store.change([['line', 'gearline00', { words: 'one, changed since' }]]);
  await until(() => read(o, 'Gears.md').startsWith('one, changed since'));
  writeFileSync(at(o, 'Gears 2.md'), first.replace('two\n', 'two\n\nthree, on the phone\n'));
  await until(() => !files(o).includes('Gears 2.md'), 'the copy goes');
  assert.deepEqual(said(o, 'l:gears000'), ['one, changed since', 'two', 'three, on the phone']);
  await until(() => read(o, 'Gears.md') === 'one, changed since\n\ntwo\n\nthree, on the phone\n');
  await rest(60);
  edit(o, 'Gears.md', (t) => `${t}\nand my own\n`, 'Gears 2.md');
  await until(() => !!o.library('Gears 2'));
  await until(() => said(o, `l:${o.library('Gears 2')!.id}`).length === 4);
  assert.deepEqual(said(o, 'l:gears000').length, 3);
  assert.deepEqual(files(o), ['Gears 2.md', 'Gears.md']);
});

test('what another computer wrote is its own, whichever comes first, the file or the log', async () => {
  const a = opened(place()), b = opened(place());
  a.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => !!read(a, 'Gears.md'));
  logs(a, b); carry(a, b, 'Pages/Gears.md');
  await until(() => said(b, 'l:gears000').length === 2);
  a.store.change([['line', 'fromacomputer', { page: 'l:gears000', pos: 'z', words: 'three, over there' }]]);
  await until(() => read(a, 'Gears.md').includes('three'));
  carry(a, b, 'Pages/Gears.md');
  await rest(150);
  assert.deepEqual(said(b, 'l:gears000'), ['one', 'two'], 'it waits for the log');
  assert.ok(read(b, 'Gears.md').includes('three'), 'and leaves the file as it is');
  logs(a, b);
  await until(() => said(b, 'l:gears000').length === 3);
  assert.equal(b.store.page('l:gears000')[2].line.id, 'fromacomputer');
});

test('a text that both computers take in is the same lines on both', async () => {
  const a = opened(place()), b = opened(place());
  a.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one', 'two')]);
  await until(() => !!read(a, 'Gears.md'));
  logs(a, b); carry(a, b, 'Pages/Gears.md');
  await until(() => said(b, 'l:gears000').length === 2);
  edit(a, 'Gears.md', (t) => `${t}\nthree, from a phone\n\nand four\n`);
  carry(a, b, 'Pages/Gears.md');
  await until(() => said(a, 'l:gears000').length === 4 && said(b, 'l:gears000').length === 4);
  const ids = (o: Outline): string[] => o.store.page('l:gears000').map(({ line }) => line.id);
  assert.deepEqual(ids(a), ids(b));
  logs(a, b); logs(b, a);
  await rest(100);
  assert.deepEqual([said(a, 'l:gears000').length, said(b, 'l:gears000').length], [4, 4]);
});

test('a picture beside a text is taken in, also one that comes after it', async () => {
  const o = opened(place()), PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  o.store.change([outline('gears000', 'Gears'), ...lines('l:gears000', 'one')]);
  await until(() => !!read(o, 'Gears.md'));
  writeFileSync(at(o, 'wheel.png'), PNG);
  edit(o, 'Gears.md', (t) => `${t}\n![](wheel.png)\n\n![[later.png]]\n`);
  await until(() => said(o, 'l:gears000').length === 3);
  const things = (): string[] => o.store.page('l:gears000').flatMap(({ line }) => line.things.map((id) => o.store.things.get(id)!.kind));
  await until(() => things().length === 1);
  writeFileSync(at(o, 'later.png'), Buffer.concat([PNG, Buffer.from('x')]));
  await until(() => things().length === 2);
  assert.deepEqual(things(), ['picture', 'picture']);
  assert.deepEqual(readdirSync(join(o.home, 'Pages')).sort(), ['Gears.md'], 'the pictures are among the others now');
});
