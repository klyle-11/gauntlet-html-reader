// What an app that can only write files sends, an extension of a browser above all: put once, where it was sent to, and
// chosen from a menu that Outline writes beside it.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { dayName, dayOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline, type Came } from '../core/outline.ts';
import { listIn, Sent } from '../core/sent.ts';
import { kept, where } from '../core/where.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'sent-')); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** Outline kept where the apps share their files, or where it is said. */
const opened = (home = join(place(), 'Shared', 'Outline'), { hub = '', as = '', ...pace }: { hub?: string; as?: string; every?: number; menu?: number; picture?: number } = {}): Outline => { const o = new Outline(home, new Settings(place()), as, false, hub); Object.assign(o, { sent: new Sent(o, { every: 150, menu: 15, picture: 250, ...pace }) }); open.push(o); return o.follow(); };
const until = async (is: () => unknown, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };
const rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const said = (o: Outline, page: string): string[] => o.store.page(page).map(({ line, depth }) => '>'.repeat(depth) + (line.look ? `${line.look}:` : '') + o.plain(line.words) + line.things.map((t) => { const x = o.store.things.get(t)!; return `<${x.kind} ${x.kind === 'piece' ? x.words : x.title}>`; }).join(''));
const things = (o: Outline) => [...o.store.things.values()];
const outline = (o: Outline, name: string, lines: [look: string, words: string][] = []): string => { const { id } = o.newLibrary(name); lines.forEach(([look, words], i) => o.store.change([['line', `${id}${i}`, { page: `l:${id}`, up: '', pos: String.fromCharCode(98 + i), look, words, made: Date.now() }]])); return id; };

let n = 0;
/** One thing that is sent, as such an app says it. (Names that end in “localhost” are never looked for outside.) */
const thing = (x: Record<string, unknown>, ago = 0): Record<string, unknown> => ({ id: `thing-${String(++n).padStart(4, '0')}`, at: new Date(Date.now() - ago).toISOString(), kind: 'link', ...(x.kind && x.kind !== 'link' ? {} : { href: `https://gears.localhost/${n}`, title: `page ${n}` }), ...x });
/** Written as a browser does it: beside its place, then put there whole. */
const send = (dir: string, items: unknown[], name = 'sent-ext-abc123.json', more = {}): string => { mkdirSync(dir, { recursive: true }); const at = join(dir, name); writeFileSync(`${at}.crswap`, JSON.stringify({ format: 'outline-sent/1', app: 'ext', name: 'An extension in Chromium', at: new Date().toISOString(), items, ...more })); renameSync(`${at}.crswap`, at); return at; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const picture = (dir: string, name: string, data = PNG): string => { mkdirSync(join(dir, 'pictures'), { recursive: true }); writeFileSync(join(dir, 'pictures', name), data); return `Shared/Outline/pictures/${name}`; };
interface Menu { format: string; name: string; at: string; menu: { id: string; title: string; at: number; heads: { id: string; text: string; depth: number }[] }[] }
const menuAt = (dir: string): string => join(dir, (existsSync(dir) ? readdirSync(dir) : []).find((f) => /^outlines-2-.*\.json$/.test(f)) ?? 'none');
const menuIn = (dir: string): Menu | null => (existsSync(menuAt(dir)) ? JSON.parse(readFileSync(menuAt(dir), 'utf8')) : null);
const logs = (from: Outline, to: Outline): void => { for (const f of readdirSync(join(from.home, 'log')).filter((x) => x.includes(from.store.clock.who))) { mkdirSync(join(to.home, 'log'), { recursive: true }); copyFileSync(join(from.home, 'log', f), join(to.home, 'log', f)); } };

test('browser settings always offer a usable Shared folder without a direct connection', async () => {
  const usual = opened();
  assert.equal(kept(usual).sent.path, join(usual.home, '..'));
  assert.ok(kept(usual).sent.ready);
  for (const hub of ['', place()]) {
    if (hub) writeFileSync(join(hub, 'hub.json'), '{}');
    const o = opened(join(place(), 'Outline'), { hub }), dir = join(hub || o.home, 'Shared');
    const api = where(o, () => {}), url = new URL('http://localhost/api/browser-folder');
    const prepare = (path: string) => api(url.pathname, new Request(url, { method: 'POST', body: JSON.stringify({ path }) }), url);
    assert.equal(kept(o).sent.path, dir);
    assert.equal(kept(o).sent.ready, false);
    const other = join(o.home, 'another-folder');
    assert.equal((await prepare(other))?.status, 409);
    assert.equal(existsSync(other), false);
    assert.equal((await prepare(dir))?.status, 200);
    assert.ok(kept(o).sent.ready);
    const gears = outline(o, 'Gears'), files = join(dir, 'Outline');
    await until(() => menuIn(files)?.menu.some((m) => m.id === gears));
    send(files, [thing({ outline: gears, kind: 'text', text: 'From the browser' })]);
    await until(() => said(o, `l:${gears}`).includes('From the browser'));
    assert.deepEqual(o.settings.now.extensions, []);
  }
});

test('the menu has “Saved for later” first, always, and every outline with its headings, the one worked on last first', async () => {
  const o = opened(), gears = outline(o, 'Gears', [['h1', 'How they think'], ['', 'words'], ['h2', 'What a **clutch** does']]);
  await rest(5);
  const toys = outline(o, 'Toys');
  await until(() => menuIn(o.home)?.menu.length === 3);
  const { format, name, menu } = menuIn(o.home)!, today = dayOf(Date.now());
  assert.equal(format, 'outlines/1'); assert.match(name, /^Outline on ./);
  assert.deepEqual(menu.map(({ id, title, later }: any) => [id, title, later]), [[today, 'Saved for later', true], [toys, 'Toys', undefined], [gears, 'Gears', undefined]]);
  assert.deepEqual(menu[2].heads, [{ id: `${gears}0`, text: 'How they think', depth: 0 }, { id: `${gears}2`, text: 'What a clutch does', depth: 1 }]);
  assert.ok(menu.every((x) => x.at > 0 && x.at <= Date.now()) && menu[0].at >= menu[1].at && menu[1].at > menu[2].at);
  o.store.change([['line', `${gears}0`, { words: 'How they turn' }]]);
  await until(() => menuIn(o.home)!.menu[1].heads[0]?.text === 'How they turn');
  assert.deepEqual(menuIn(o.home)!.menu.map((x) => x.id), [today, gears, toys], 'and it is first of the outlines now');
  o.store.change([['place', toys, { gone: Date.now() }]]);
  await until(() => menuIn(o.home)!.menu.length === 2);
});

test('the menu is not written again while it would say the same', async () => {
  const o = opened(), gears = outline(o, 'Gears', [['h1', 'One'], ['', 'words']]);
  await until(() => menuIn(o.home)?.menu[1]?.heads.length === 1);
  const { ino, mtimeMs } = statSync(menuAt(o.home));
  for (const w of ['words a', 'words ab', 'words abc']) { o.store.change([['line', `${gears}1`, { words: w }]]); await rest(30); }
  const s = statSync(menuAt(o.home));
  assert.deepEqual([s.ino, s.mtimeMs], [ino, mtimeMs]);
  assert.ok(!readdirSync(o.home).some((f) => f.endsWith('.part')));
});

test('a link goes under the heading it was sent to, with its title and what it says of itself; at once, and once', async () => {
  const o = opened(), gears = outline(o, 'Gears', [['h1', 'How they think'], ['', 'first'], ['h1', 'Questions']]), came: Came[] = [];
  o.onCame = (c) => came.push(c);
  await until(() => menuIn(o.home));
  const a = thing({ outline: gears, name: 'Gears', under: `${gears}0`, title: 'Ponds and patience', text: 'A pond keeps its own time.' }), b = thing({ outline: gears, name: 'Gears' });
  const t = Date.now();
  send(o.home, [a]);
  await until(() => came.length);
  assert.ok(Date.now() - t < 400, `after ${Date.now() - t} ms`);
  assert.deepEqual(said(o, `l:${gears}`), ['h1:How they think', 'first', '<page Ponds and patience>', 'h1:Questions']);
  const [x] = things(o);
  assert.equal(x.url, a.href); assert.equal(x.about, 'A pond keeps its own time.'); assert.equal(x.via, 'An extension in Chromium');
  assert.deepEqual(came, [{ page: `l:${gears}`, lines: [`s${a.id}`], via: 'An extension in Chromium' }]);
  send(o.home, [a, b]);
  await until(() => said(o, `l:${gears}`).length === 5);
  assert.deepEqual(said(o, `l:${gears}`).slice(-2), ['h1:Questions', `<page ${b.title}>`], 'without a heading it is at the end');
  // Taken off the page, it stays away, whatever is sent after it.
  o.store.change([['line', `s${a.id}`, { gone: Date.now() }]]);
  send(o.home, [a, b, thing({ outline: gears, name: 'Gears' })]);
  await until(() => said(o, `l:${gears}`).length === 5);
  assert.ok(!said(o, `l:${gears}`).includes('<page Ponds and patience>'));
  assert.deepEqual(o.sent.senders.map(({ name, waits, wrong }) => [name, waits, wrong]), [['An extension in Chromium', 0, '']]);
});

test('an outline there is none of is made with its name, and one of that name is that one', async () => {
  const o = opened(), gears = outline(o, 'Gears');
  send(o.home, [thing({ outline: 'new-outline-one', name: 'Ponds' }), thing({ outline: 'new-outline-one', name: 'Ponds' }), thing({ outline: 'new-outline-two', name: 'gears' }), thing({ outline: 'not-known-here' })]);
  await until(() => said(o, 'l:new-outline-one').length === 2 && said(o, `l:${gears}`).length === 1);
  assert.equal(o.store.libraries.get('new-outline-one')!.name, 'Ponds');
  assert.deepEqual([...o.store.libraries.values()].map((l) => l.name), ['Gears', 'Ponds']);
  await until(() => o.sent.senders[0].waits === 1);
  // It has come from another computer by now.
  o.store.change([['place', 'not-known-here', { name: 'Levers', pos: 'z', made: Date.now() }]]);
  await until(() => said(o, 'l:not-known-here').length === 1 && o.sent.senders[0].waits === 0);
});

test('an outline that is made for what was sent keeps its place and its name where it is known already', async () => {
  const o = opened(), home = join(place(), 'Shared', 'Outline');
  send(o.home, [thing({ outline: 'theirs-already', name: 'Old name' })]);
  await until(() => said(o, 'l:theirs-already').length === 1);
  mkdirSync(join(home, 'log'), { recursive: true });
  writeFileSync(join(o.home, 'log', 'mac-zzzzzz.jsonl'), `${JSON.stringify([`${String(Date.now() - 1e9).padStart(16, '0')}-0000-mac-zzzzzz`, 'place', 'theirs-already', { name: 'New name', pos: 'b', made: 5 }])}\n`);
  await until(() => o.store.libraries.get('theirs-already')!.name === 'New name');
  assert.equal(o.store.libraries.get('theirs-already')!.pos, 'b');
});

test('an outline that was taken away is there again when something is sent to it after that', async () => {
  const o = opened(), a = outline(o, 'Gears'), b = outline(o, 'Toys');
  o.store.change([['place', a, { gone: Date.now() - 60_000 }], ['place', b, { gone: Date.now() }]], '', Date.now() - 60_000);
  o.store.change([['place', b, { gone: Date.now() }]]);
  const late = thing({ outline: a, name: 'Gears' }), early = thing({ outline: b, name: 'Toys' }, 30_000);
  send(o.home, [late, early]);
  await until(() => [late, early].every((x) => o.store.lines.has(`s${x.id}`)));
  assert.equal(o.store.libraries.get(a)!.gone, 0); assert.ok(o.store.libraries.get(b)!.gone > 0, 'sent before it was taken away');
});

test('a day is an outline by its date, also when it was sent while Outline was closed', async () => {
  const home = join(place(), 'Shared', 'Outline'), day = dayOf(Date.now() - 3 * 86_400_000);
  send(home, [thing({ outline: day, name: 'whatever it was called' }, 3 * 86_400_000), thing({ outline: dayOf(Date.now()), name: dayName(dayOf(Date.now())), kind: 'text', text: 'buy milk' })]);
  const o = opened(home);
  await until(() => said(o, `d:${day}`).length === 1 && said(o, `d:${dayOf(Date.now())}`).length === 1);
  assert.deepEqual(said(o, `d:${dayOf(Date.now())}`), ['buy milk']);
  assert.equal(o.store.libraries.size, 0);
  assert.equal(dayOf(o.store.page(`d:${day}`)[0].line.made), day);
});

test('a picture is kept here as a file of its own; with a page it is what that looks like', async () => {
  const o = opened(), gears = outline(o, 'Gears'), at = picture(o.home, 'one.png'), face = picture(o.home, 'two.png', Buffer.concat([PNG, Buffer.from('two')]));
  send(o.home, [thing({ outline: gears, kind: 'picture', picture: at, title: 'A pond', from: { url: 'https://essays.localhost/gears', title: 'How gears think' }, src: 'https://pictures.localhost/pond.png' }), thing({ outline: gears, picture: face, title: 'A page' })]);
  await until(() => said(o, `l:${gears}`).length === 2 && things(o).every((t) => t.kind !== 'picture' || t.file));
  assert.deepEqual(said(o, `l:${gears}`), ['<picture A pond>', '<page A page>']);
  const [pond, page] = things(o);
  assert.deepEqual(readFileSync(o.taker.path(pond)!), PNG); assert.ok(existsSync(join(o.home, 'pictures', 'one.png')), 'the one that was sent stays as it is');
  assert.equal(pond.url, 'https://essays.localhost/gears'); assert.equal(pond.src, 'https://pictures.localhost/pond.png'); assert.equal(pond.site, 'essays.localhost');
  await until(() => existsSync(o.taker.face(page.id)));
  assert.equal(readFileSync(o.taker.face(page.id)).toString('latin1').slice(-3), 'two'); assert.ok(o.taker.toMake.has(page.id));
  // The page the picture stood on is something else than the picture.
  send(o.home, [thing({ outline: gears, href: 'https://essays.localhost/gears', title: 'How gears think' })]);
  await until(() => said(o, `l:${gears}`).length === 3);
  assert.equal(said(o, `l:${gears}`)[2], '<page How gears think>');
});

test('words are quoted from their page, where they stand on it, with what one wrote about them', async () => {
  const o = opened(), gears = outline(o, 'Gears'), spot = { exact: 'the head can use', before: 'has turned, ', after: '.', heading: 'Hands', slug: 'hands' };
  send(o.home, [thing({ outline: gears, kind: 'text', text: 'What the hand has turned, the head can use', href: 'https://essays.localhost/gears', title: 'How gears think', note: 'so **turn** it\nand again', spot }), thing({ outline: gears, kind: 'text', text: '- [ ] a line of mine' })]);
  await until(() => said(o, `l:${gears}`).length === 3);
  assert.deepEqual(said(o, `l:${gears}`), ['so turn it<piece What the hand has turned, the head can use>', '>and again', 'todo:a line of mine']);
  const piece = things(o).find((t) => t.kind === 'piece')!, page = o.store.things.get(piece.of)!;
  assert.deepEqual([page.kind, page.url, page.title], ['page', 'https://essays.localhost/gears', 'How gears think']);
  assert.deepEqual(piece.spot, spot); assert.equal(o.store.page(`l:${gears}`)[0].line.at, null);
});

test('a picture that is not there yet is waited for, and one that never comes holds up nothing', async () => {
  const o = opened(undefined, { picture: 700 }), gears = outline(o, 'Gears');
  send(o.home, [thing({ outline: gears, kind: 'picture', picture: 'Shared/Outline/pictures/late.png', title: 'late' }), thing({ outline: gears, title: 'at once' }), thing({ outline: gears, title: 'without', picture: 'Shared/Outline/pictures/never.png' })]);
  await until(() => said(o, `l:${gears}`).length === 1 && o.sent.senders[0].waits === 2);
  assert.deepEqual(said(o, `l:${gears}`), ['<page at once>']);
  picture(o.home, 'late.png');
  await until(() => said(o, `l:${gears}`).length === 3);
  assert.deepEqual(said(o, `l:${gears}`).slice(1), ['<picture late>', '<page without>']);
  await until(() => o.sent.senders[0].waits === 0);
});

test('only what may be in such a list is taken from it', async () => {
  const o = opened(), gears = outline(o, 'Gears'), out = join(place(), 'secret.png');
  writeFileSync(out, PNG); mkdirSync(join(o.home, 'pictures'), { recursive: true }); symlinkSync(out, join(o.home, 'pictures', 'link.png')); writeFileSync(join(o.home, 'pictures', 'words.png'), 'not a picture');
  const pics = ['Shared/Outline/pictures/../../secret.png', '../secret.png', out, 'Shared/Outline/pictures/link.png', 'Shared/Outline/pictures/words.png', 'Shared/Outline/pictures/..', 7];
  send(o.home, [null, 5, 'x', [], thing({ id: 'short', outline: gears }), thing({ id: '../../etc/passwd', outline: gears }), thing({ outline: '../..' , name: 'x' }), thing({ outline: gears, at: 'yesterday' }), thing({ outline: gears, href: 'javascript:alert(1)' }), thing({ outline: gears, href: 'file:///etc/passwd' }), thing({ outline: gears, kind: 'text', text: '   ' }), thing({ outline: gears, kind: '__proto__', what: 'constructor' }),
    ...pics.map((p) => thing({ outline: gears, kind: 'picture', picture: p, title: 'no' })), thing({ outline: gears, kind: 'link', title: 'a\u0000b\nc', what: 'constructor', spot: 'x', from: 4, t: -1, text: { a: 1 }, under: '../..' }), thing({ outline: gears, title: 'tomorrow' }, -3_600_000)]);
  await until(() => said(o, `l:${gears}`).length >= 1);
  await rest(500);
  assert.deepEqual(said(o, `l:${gears}`), ['<page a b c>']);
  assert.equal(things(o).length, 1); assert.equal(o.store.libraries.size, 1);
});

test('a list that is only half there is read when it is whole, and one that is none is said to be wrong', async () => {
  const o = opened(), gears = outline(o, 'Gears'), at = join(o.home, 'sent-half.json');
  await until(() => menuIn(o.home));
  const all = JSON.stringify({ format: 'outline-sent/1', app: 'half', items: [thing({ outline: gears, title: 'whole now' })] });
  writeFileSync(at, all.slice(0, 60)); await rest(100); writeFileSync(at, all);
  await until(() => said(o, `l:${gears}`).length === 1);
  assert.equal(o.sent.senders[0].name, 'half');
  writeFileSync(join(o.home, 'sent-other.json'), '{"format":"something else"}');
  await until(() => o.sent.senders.find((s) => s.name === 'sent-other.json')?.wrong, 'said to be wrong', 6000);
  assert.equal(listIn('[]'), null); assert.equal(listIn('{"format":"outline-sent/1"}')!.items.length, 0);
});

test('an app that was given our own folder, or the one ours is in, is heard as well, and has the menu there', async () => {
  const at = place(), o = opened(join(at, 'Outline')), gears = outline(o, 'Gears');
  await rest(60); mkdirSync(join(at, 'Outline', 'Shared'));
  await until(() => menuIn(join(at, 'Outline', 'Shared', 'Outline'))?.menu.some((x) => x.id === gears), 'the menu, as soon as there is a place for it');
  send(join(at, 'Outline', 'Shared', 'Outline'), [thing({ outline: 'made-in-ours', name: 'Ponds' })]);
  await until(() => said(o, 'l:made-in-ours').length === 1);
  mkdirSync(join(at, 'Shared')); await rest(100); assert.ok(!existsSync(join(at, 'Shared', 'Outline')), 'in a folder that is not ours nothing is made');
  send(join(at, 'Shared', 'Outline'), [thing({ outline: gears, name: 'Gears', title: 'beside' })], 'sent-two.json');
  await until(() => said(o, `l:${gears}`).length === 1);
  assert.equal(menuIn(join(at, 'Outline')), null, 'where nobody looks for one there is none');
});

test('with the hub on this computer, its shared folder is one of them, and it is made there', async () => {
  const hub = place(), at = join(hub, 'Shared', 'Outline');
  writeFileSync(join(hub, 'hub.json'), '{}'); mkdirSync(join(hub, 'Shared'));
  const o = opened(join(place(), 'Outline'), { hub }), gears = outline(o, 'Gears');
  await until(() => menuIn(at)?.menu.some((x) => x.id === gears));
  send(at, [thing({ outline: gears, name: 'Gears', title: 'from there' })]);
  await until(() => said(o, `l:${gears}`).length === 1);
});

test('two computers that read the same list come to one line, one page and one passage', async () => {
  const a = opened(), b = opened(), items = [thing({ outline: 'both-of-them', name: 'Both', title: 'one page' }), thing({ outline: 'both-of-them', name: 'Both', kind: 'text', text: 'some words of a page', href: 'https://essays.localhost/both' })];
  send(a.home, items); send(b.home, items);
  await until(() => said(a, 'l:both-of-them').length === 2 && said(b, 'l:both-of-them').length === 2);
  await a.store.flush(); await b.store.flush();
  logs(a, b); logs(b, a);
  await until(() => a.store.writers().length === 2 && b.store.writers().length === 2 && JSON.stringify(said(a, 'l:both-of-them')) === JSON.stringify(said(b, 'l:both-of-them')));
  await rest(60);
  for (const o of [a, b]) { assert.deepEqual(said(o, 'l:both-of-them'), ['<page one page>', '<piece some words of a page>']); assert.equal(things(o).length, 3); assert.equal(o.store.libraries.size, 1); }
});

test('turned off for a while, nothing is read and nothing written', async () => {
  const home = join(place(), 'Shared', 'Outline'), o = new Outline(home, new Settings(place()));
  o.settings.set({ paused: true }); Object.assign(o, { sent: new Sent(o, { every: 40, menu: 10 }) }); open.push(o); o.follow();
  const gears = outline(o, 'Gears');
  send(home, [thing({ outline: gears, title: 'later' })]);
  await rest(200);
  assert.equal(said(o, `l:${gears}`).length, 0); assert.equal(menuIn(home), null);
  o.settings.set({ paused: false });
  await until(() => said(o, `l:${gears}`).length === 1);
});

test('our own file is never written over before it was read, and never taken for an old one', async () => {
  const home = join(place(), 'Shared', 'Outline'), own = place(), first = new Outline(home, new Settings(own));
  Object.assign(first, { sent: new Sent(first, { every: 40, menu: 10, pause: 5 }) }); open.push(first); first.follow();
  const gears = outline(first, 'Gears', [['h1', 'One']]);
  await until(() => menuIn(home)?.menu.some((x) => x.id === gears));
  first.close();
  const name = menuAt(home), said = { ...JSON.parse(readFileSync(name, 'utf8')), pieces: { [gears]: { id: gears, made: 1, f: { title: ['Gears', '0000000000000001-0000-other'] }, b: {} } } };
  writeFileSync(name, JSON.stringify(said));
  // Left alone for half a year, and opened again.
  const long = new Date(Date.now() - 200 * 86_400_000); utimesSync(name, long, long);
  const again = new Outline(home, new Settings(own)), sent = new Sent(again, { every: 1e6, menu: 1e6, pause: 1e6 });
  Object.assign(again, { sent }); open.push(again);
  await (sent as unknown as { offer(): Promise<void> }).offer();
  assert.ok(sent.shared.looked, 'it was read first, also when it is time to write before it is time to look');
  assert.ok(existsSync(name));
  again.close();
});

test('what is sent to “Saved for later”, by the id an extension made for it or by its name, stands on the day it was sent, and no outline is made', async () => {
  const o = opened(), today = dayOf(Date.now());
  await until(() => menuIn(o.home));
  const a = thing({ outline: 'saved-for-later', name: 'Saved for later', title: 'For a quiet hour', by: 'Ada' }), b = thing({ outline: 'another-id-of-theirs', name: 'saved for later', kind: 'text', text: 'only words' }), c = thing({ outline: today, name: 'Saved for later' });
  send(o.home, [a, b, c]);
  await until(() => said(o, `d:${today}`).length === 3);
  assert.deepEqual(said(o, `d:${today}`), ['<page For a quiet hour>', 'only words', `<page ${c.title}>`]);
  assert.equal([...o.store.libraries.values()].length, 0);
  const [x] = things(o);
  assert.deepEqual([x.url, x.by, x.via], [a.href, 'Ada', 'An extension in Chromium']);
});
