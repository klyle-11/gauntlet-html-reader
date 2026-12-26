// Taking all of it to another folder, one a cloud keeps the same, and joining the Outline that is there already.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, test } from 'node:test';
import { clouds, cloudOf, Settings, tilde, untilde } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { Pages } from '../core/pages.ts';
import { bringLogs, placeIn, take, where } from '../core/where.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'kept-')); dirs.push(d); return d; };
const at = (home: string, own = place()): Outline => { const o = new Outline(home, new Settings(own), 'test'); open.push(o); return o; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const file = (name: string, says: string): string => { const at = join(place(), name); writeFileSync(at, says); return at; };
const said = (o: Outline): string[] => [...o.store.lines.values()].filter((l) => !l.gone).map((l) => l.words).filter(Boolean).sort();

test('all of it goes to another folder, and the one it was in stays as it is', async () => {
  const from = place(), to = join(place(), 'Outline'), a = at(from);
  await a.put({ text: 'one line' });
  const { thing: id } = await a.put({ file: file('notes.txt', 'the words of a file') });
  const before = readdirSync(join(from, 'log')).sort();
  await take(a, to);
  assert.deepEqual(readdirSync(join(from, 'log')).sort(), before, 'nothing is taken from where it was');
  const b = at(to), t = b.store.things.get(id)!;
  assert.deepEqual(said(b), ['one line']);
  assert.equal(readFileSync(b.taker.path(t)!, 'utf8'), 'the words of a file');
  assert.ok(!readdirSync(to).some((n) => n.endsWith('.test')), 'what was written to try the folder is gone');
});

test('where there is an Outline already the two become one, with every line and every file of both', async () => {
  const one = place(), two = place(), a = at(one), b = at(two);
  await a.put({ text: 'from the first' }); await b.put({ text: 'from the second' });
  const { thing: x } = await a.put({ file: file('list.txt', 'milk') }), { thing: y } = await b.put({ file: file('list.txt', 'nails') });
  assert.equal(basename(a.store.things.get(x)!.file), basename(b.store.things.get(y)!.file), 'both computers gave it the same name');
  b.close();
  await take(a, two);
  const c = at(two);
  assert.deepEqual(said(c), ['from the first', 'from the second']);
  const words = (id: string): string => readFileSync(c.taker.path(c.store.things.get(id)!)!, 'utf8');
  assert.deepEqual([words(x), words(y)], ['milk', 'nails']);
  // Once more is the same as once.
  const files = readdirSync(two, { recursive: true }).length;
  c.close();
  await take(a, two);
  assert.deepEqual(said(at(two)), ['from the first', 'from the second']);
  assert.equal(readdirSync(two, { recursive: true }).length, files);
});

test('of two copies of a log the longer stays, and of two that went on by themselves both do', async () => {
  const one = place(), two = place();
  for (const d of [one, two]) mkdirSync(join(d, 'log'));
  const put = (d: string, name: string, text: string): void => writeFileSync(join(d, 'log', name), text), got = (name: string): string => readFileSync(join(two, 'log', name), 'utf8');
  put(one, 'a00001.jsonl', '1\n2\n3\n'); put(two, 'a00001.jsonl', '1\n2\n');
  put(one, 'b00001.jsonl', '1\n'); put(two, 'b00001.jsonl', '1\n2\n');
  put(one, 'c00001.jsonl', '1\nhere\n'); put(two, 'c00001.jsonl', '1\nthere\n');
  put(one, 'd00001.jsonl', '1\n');
  await bringLogs(one, two);
  const after = ['1\n2\n3\n', '1\n2\n', '1\nthere\n', '1\nhere\n', '1\n'], now = (): string[] => ['a00001.jsonl', 'b00001.jsonl', 'c00001.jsonl', 'c00001 2.jsonl', 'd00001.jsonl'].map(got);
  assert.deepEqual(now(), after);
  await bringLogs(one, two);
  assert.deepEqual([now(), readdirSync(join(two, 'log')).length], [after, 5], 'brought once more, nothing is there twice');
});

test('a folder is made in a cloud, not spread over it; an empty one, or one of ours, is the folder itself', async () => {
  const cloud = place(), full = place(), empty = place(), ours = place();
  writeFileSync(join(full, 'a letter.txt'), ''); mkdirSync(join(full, 'log')); writeFileSync(join(full, 'log', 'of something else.txt'), '');
  const o = at(ours); await o.put({ text: 'x' }); await o.store.flush();
  const all = [{ name: 'A cloud', dir: cloud }];
  assert.deepEqual(await placeIn(cloud, all), { dir: join(cloud, 'Outline'), there: false });
  assert.deepEqual(await placeIn(full, all), { dir: join(full, 'Outline'), there: false });
  assert.deepEqual(await placeIn(empty, all), { dir: empty, there: false });
  assert.deepEqual(await placeIn(ours, all), { dir: ours, there: true });
});

test('the clouds of a computer are found by where they are, and a path is said the way people say it', () => {
  const home = place();
  for (const d of ['Library/Mobile Documents/com~apple~CloudDocs', 'Library/CloudStorage/Dropbox', 'Library/CloudStorage/OneDrive-Personal', 'Library/CloudStorage/GoogleDrive-a@b.c/My Drive', 'Documents']) mkdirSync(join(home, d), { recursive: true });
  const all = clouds(home), icloud = join(home, 'Library/Mobile Documents/com~apple~CloudDocs');
  assert.deepEqual(all.map((c) => c.name).sort(), ['Dropbox', 'Google Drive', 'OneDrive', 'iCloud Drive']);
  assert.equal(cloudOf(join(icloud, 'Outline'), all), 'iCloud Drive'); assert.equal(cloudOf(join(home, 'Documents'), all), '');
  assert.equal(tilde(join(icloud, 'Outline'), home), 'iCloud Drive/Outline'); assert.equal(untilde('iCloud Drive/Outline', home), join(icloud, 'Outline'));
  assert.equal(tilde(join(home, 'Documents'), home), '~/Documents'); assert.equal(untilde(' "~/Documents" ', home), join(home, 'Documents'));
});

test('settings that were copied to another computer are another writer', () => {
  const own = place(), first = new Settings(own).now.who, copy = place();
  assert.equal(new Settings(own).now.who, first, 'opened again it is the same one');
  cpSync(own, copy, { recursive: true });
  assert.notEqual(new Settings(copy).now.who, first);
  assert.equal(new Settings(own).now.who, first);
});

test('a file that a cloud or a person gave another name is found again by what is in it', async () => {
  const o = at(place()), { thing: id } = await o.put({ file: file('a letter.txt', 'dear all') });
  const t = o.store.things.get(id)!, was = o.taker.path(t)!, now = was.replace('a letter', 'a letter (conflicted copy)');
  renameSync(was, now);
  assert.equal(await o.taker.sought(t), now);
  assert.equal(o.taker.path(o.store.things.get(id)!), now, 'and that is remembered');
});

test('the pages are texts in the folder too, until the window says not to', async () => {
  const home = place(), own = place(), o = new Outline(home, new Settings(own), 'test'); open.push(o);
  Object.assign(o, { pages: new Pages(o, { open: 0, soon: 10, quiet: 10, still: 20 }) }); o.follow();
  const ask = where(o, () => {}), turn = async (on: boolean): Promise<{ on: boolean; home: string; failed: string }> => ((await (await ask('/api/pages', new Request('http://x/api/pages', { method: 'POST', body: JSON.stringify({ on }) }), new URL('http://x/api/pages')))!.json()) as { pages: { on: boolean; home: string; failed: string } }).pages;
  const { page } = await o.put({ text: 'one line' }), file = join(home, 'Pages', 'Days', `${page.slice(2)}.md`), until = async (is: () => boolean): Promise<void> => { for (let n = 0; n < 200 && !is(); n++) await new Promise((r) => setTimeout(r, 10)); assert.ok(is()); };
  await until(() => existsSync(file));
  assert.deepEqual(await turn(false), { on: false, home: tilde(join(home, 'Pages')), failed: '' });
  assert.ok(!existsSync(join(home, 'Pages')));
  assert.equal((await turn(true)).on, true);
  await until(() => existsSync(file));
});

test('asked by the window: where to, what that would do, and then it is done', async () => {
  const had = process.env.OUTLINE_HOME; delete process.env.OUTLINE_HOME;
  try {
    const from = place(), to = place(), o = at(from); let opened = 0;
    await o.put({ text: 'taken along' });
    const ask = where(o, () => { opened++; }), post = async (body: object): Promise<[number, Record<string, unknown>]> => { const r = (await ask('/api/where', new Request('http://x/api/where', { method: 'POST', body: JSON.stringify(body) }), new URL('http://x/api/where')))!; return [r.status, await r.json() as Record<string, unknown>]; };
    assert.equal((await post({ to: 'not a path' }))[0], 400);
    assert.match(String((await post({ to: from }))[1].error), /already/);
    assert.match(String((await post({ to: join(from, 'Things') }))[1].error), /inside/);
    const [, would] = await post({ to });
    assert.deepEqual([would.dir, would.there], [to, false]); assert.ok(!existsSync(join(to, 'log')), 'asking does nothing');
    const [status] = await post({ to, go: true });
    assert.equal(status, 200); assert.equal(o.settings.now.home, to);
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(opened, 1); assert.deepEqual(said(at(to)), ['taken along']);
  } finally { if (had !== undefined) process.env.OUTLINE_HOME = had; }
});
