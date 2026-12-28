// Outlines that are the same here and in another app, each writing a file of its own: what is written in one is in the
// other, both keep what the other has no word for, and whatever both do at once they come to the same.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { hubNote } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline, type Came } from '../core/outline.ts';
import { also } from '../core/place.ts';
import { Sent } from '../core/sent.ts';
import { codeIn } from '../core/signs.ts';
import { dice, doesHere, doesThere, hears, here, looks, Other, settled, there } from './beside.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'shared-'))); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADCAYjEwAkAAQBnyxu2QAAAABJRU5ErkJggg==', 'base64');

interface Both { ws: string; home: string; o: Outline; other: Other; put(name: string, what: string | Buffer | object): void; lines(page: string): string[]; file(): string }
/** A workspace of the hub's with Outline kept in it, and the other app beside. `follow`: both look by themselves. */
async function both({ files = {}, follow = false, who = '', home = '' }: { files?: Record<string, string | Buffer | object>; follow?: boolean; who?: string; home?: string } = {}): Promise<Both> {
  const ws = home ? dirname(dirname(home)) : place(), at = home || join(ws, 'Shared', 'Outline'), other = new Other(at), put: Both['put'] = (name, what) => { mkdirSync(dirname(join(ws, name)), { recursive: true }); writeFileSync(join(ws, name), typeof what === 'string' || Buffer.isBuffer(what) ? what : JSON.stringify(what)); };
  put('hub.json', '{}');
  for (const [name, what] of Object.entries(files)) put(name, what);
  const own = new Settings(place());
  if (who) own.set({ who });
  const o = new Outline(at, own, '', false, ws);
  Object.assign(o, { sent: new Sent(o, { every: 150, menu: 15, pause: 10 }) });
  open.push(o);
  if (follow) o.follow(); else hears(o);
  await o.hub.ready();
  return { ws, home: at, o, other, put, file: () => readFileSync(join(at, o.sent.shared.own), 'utf8'), lines: (page) => o.store.page(page).map(({ line, depth }) => `${'>'.repeat(depth)}${line.look && `${line.look}:`}${line.words}${line.things.map((id) => { const t = o.store.things.get(id)!; return `<${t.kind} ${t.words || t.title}>`; }).join('')}`) };
}
const until = async (is: () => unknown, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };
const rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const read = (other: Other, id: string): string[] => other.tree(id).map(({ b, depth }) => `${'>'.repeat(depth)}${b.kind?.[0] ?? 'p'}:${b.text?.[0] ?? ''}`);
/** An outline with these lines, each under the name it has here. */
const outline = (o: Outline, name: string, lines: [id: string, look: string, words: string, up?: string][]): string => { const { id } = o.newLibrary(name); lines.forEach(([n, look, words, up = ''], i) => o.store.change([['line', n, { page: `l:${id}`, up, pos: String.fromCharCode(98 + i), look, words, made: Date.now() }]])); return id; };

test('an outline here is one there, line for line under the same names; what follows a heading stands under it there', async () => {
  const { o, other, home, ws } = await both(), id = outline(o, 'Gears', [['before', '', 'Before all'], ['head', 'h1', 'How they **think**'], ['one', 'li', 'with teeth'], ['in', 'li', 'of wood', 'one'], ['small', 'h2', 'Clutch'], ['said', 'quote', 'It lets go.'], ['do', 'todo', 'oil it'], ['next', 'h1', 'Toys']]);
  assert.ok(await settled(o, other) > 0);
  assert.deepEqual(other.tree(id).map(({ b, depth }) => `${'>'.repeat(depth)}${b.id} ${b.kind[0]} ${b.text[0]}`), ['before p Before all', 'head h How they **think**', '>one li with teeth', '>>in li of wood', '>small h Clutch', '>>said q It lets go.', '>>do li \\[ \\] oil it', 'next h Toys']);
  assert.deepEqual([other.pieces[id].f.title[0], other.pieces[id].f.state[0], other.pieces[id].f.outline[0]], ['Gears', 'draft', true]);
  const mine = JSON.parse(readFileSync(join(home, o.sent.shared.own), 'utf8'));
  assert.deepEqual([mine.format, mine.app, mine.withheld, Object.keys(mine.pieces), mine.menu.length], ['outlines/1', 'Outline', [], [id], 2]);
  assert.ok(!readdirSync(home).some((f) => f.endsWith('.part')) && !existsSync(join(ws, 'Apps')), 'nothing else is written');
});

test('what is written there is here under its own name and with the time it was written, and is not said back', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['head', 'h1', 'Wheels'], ['one', '', 'first']]);
  await settled(o, other);
  other.put(id, 'wnew', 'head', 1, { kind: 'li', text: 'a **second** \\[one\\]' }); other.set(id, 'one', { text: 'first, mended' }); other.write();
  const own = statSync(join(o.home, o.sent.shared.own)).ino;
  await looks(o);
  assert.deepEqual(lines(`l:${id}`), ['h1:Wheels', 'first, mended', 'li:a **second** \\[one\\]']);
  const since = (o.store.stamp('line', 'wnew', 'words')).slice(0, 21);
  assert.equal(since, (other.pieces[id].b.wnew.text[1] as string).slice(0, 21));
  await looks(o); other.read();
  assert.equal(other.write(), false, 'nothing of it is news there');
  assert.notEqual(statSync(join(o.home, o.sent.shared.own)).ino, own, 'though our file says it as well now');
  const now = statSync(join(o.home, o.sent.shared.own)).ino;
  await looks(o); await looks(o);
  assert.equal(statSync(join(o.home, o.sent.shared.own)).ino, now, 'and is not written while it would say the same');
});

test('each thing said of a line by itself: moved here and mended there it is both, and of two that mend it the later counts', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['a', '', 'one'], ['b', '', 'two'], ['c', '', 'three']]);
  await settled(o, other);
  o.store.change([['line', 'c', { pos: 'a5' }]]); other.set(id, 'c', { text: 'three, mended' });
  o.store.change([['line', 'a', { words: 'one, here' }]]); await new Promise((r) => setTimeout(r, 3)); other.set(id, 'a', { text: 'one, there' });
  other.set(id, 'b', { text: 'two, there' }); await new Promise((r) => setTimeout(r, 3)); o.store.change([['line', 'b', { words: 'two, here' }]]);
  await settled(o, other);
  assert.deepEqual(lines(`l:${id}`), ['three, mended', 'one, there', 'two, here']);
  assert.deepEqual(read(other, id), ['p:three, mended', 'p:one, there', 'p:two, here']);
});

test('what the other app has no word for stays when the words round it change there', async () => {
  const { o, other } = await both(), id = outline(o, 'Gears', [['big', 'h2', 'A heading'], ['num', 'ol', 'one'], ['mark', '', 'some ==marked== words'], ['twin', '', 'it stands in two places']]), toys = outline(o, 'Toys', []), { ops, made: [twice] } = also(o.store, ['twin'], { page: `l:${toys}` });
  o.store.change([['line', 'num', { fold: true, size: 2 }], ...ops]);
  await settled(o, other);
  assert.deepEqual([read(other, id), read(other, toys)], [['h:A heading', '>li:one', '>p:some marked words', '>p:it stands in two places'], ['p:it stands in two places']]);
  other.set(id, 'num', { text: 'one more' }); other.set(id, 'big', { text: 'A longer heading' }); other.set(id, 'twin', { text: 'it stands in two places, mended' });
  await settled(o, other);
  const l = (n: string) => o.store.lines.get(n)!;
  assert.deepEqual([l('num').look, l('num').fold, l('num').size, l('num').words, l('big').look, l('mark').words], ['ol', true, 2, 'one more', 'h2', 'some ==marked== words']);
  assert.deepEqual([o.store.seen(l(twice)).words, read(other, toys)], ['it stands in two places, mended', ['p:it stands in two places, mended']], 'it is one line, wherever it stands');
  other.set(toys, twice, { text: 'said of the toys alone' });
  await settled(o, other);
  assert.deepEqual([o.store.seen(l('twin')).words, l(twice).grown, l(twice).words], ['it stands in two places, mended', true, 'said of the toys alone'], 'changed where it was put, it goes its own way, as it does here');
});

test('headings here are as large as they were, whatever is changed here; moved out or in there, one is as large as those beside it', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['list', 'li', 'Machines'], ['a', 'h2', 'Clutch', 'list'], ['b', 'h1', 'Brake', 'list'], ['small', 'h3', 'Toys'], ['said', '', 'of wood']]), page = `l:${id}`;
  await settled(o, other);
  assert.deepEqual(read(other, id), ['li:Machines', '>h:Clutch', '>h:Brake', 'h:Toys', '>p:of wood']);
  o.store.change([['line', 'list', { look: 'h1' }]]);
  await settled(o, other);
  assert.deepEqual([lines(page), read(other, id)], [['h1:Machines', '>h2:Clutch', '>h1:Brake', 'h3:Toys', 'of wood'], ['h:Machines', '>h:Clutch', 'h:Brake', '>h:Toys', '>>p:of wood']]);
  other.put(id, 'small', '', 2, {});
  await settled(o, other);
  assert.deepEqual([lines(page).slice(-2), read(other, id).slice(-3)], [['h1:Toys', 'of wood'], ['h:Brake', 'h:Toys', '>p:of wood']]);
  other.put(id, 'small', 'b', 0, {});
  await settled(o, other);
  assert.deepEqual([lines(page).slice(-2), read(other, id).slice(-3)], [['h2:Toys', 'of wood'], ['h:Brake', '>h:Toys', '>>p:of wood']]);
});

test('an empty heading is nobody else’s, and does not stand between those of the other app', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['a', 'h3', 'Wheels'], ['b', 'h1', 'Toys'], ['none', 'h1', '']]);
  await settled(o, other);
  assert.deepEqual(read(other, id), ['h:Wheels', 'h:Toys']);
  other.put(id, 'b', '', 0, {});
  await settled(o, other);
  assert.deepEqual([lines(`l:${id}`), read(other, id)], [['h1:Toys', 'h1:', 'h1:Wheels'], ['h:Toys', 'h:Wheels']], 'as they left it');
});

test('what was taken away does not hold the others together: put into each other there, they are so here', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['a', '', 'one'], ['away', '', 'x', 'a'], ['b', '', 'two', 'away']]);
  o.store.change([['line', 'away', { gone: Date.now() }]]);
  await settled(o, other);
  assert.deepEqual(read(other, id), ['p:one', '>p:two']);
  other.put(id, 'b', '', 1, {}); await settled(o, other); o.store.change([['line', 'b', { up: 'away', pos: 'i' }], ['line', 'a', { up: 'away', pos: 'r' }]]); await settled(o, other);
  other.put(id, 'a', 'b', 0, {});
  await settled(o, other);
  assert.deepEqual([lines(`l:${id}`), read(other, id)], [['two', '>one'], ['p:two', '>p:one']]);
});

test('an outline is begun, renamed, taken away and brought back on either side', async () => {
  const { o, other } = await both(), id = outline(o, 'Gears', [['a', '', 'one']]), live = (): string[] => [...o.store.libraries.values()].filter((l) => !l.gone).map((l) => l.name).sort();
  await settled(o, other);
  other.begin('wtoys0001', 'Toys'); other.set('wtoys0001', 'x', { kind: 'p', text: 'from there', pos: 'i', parent: '' }); other.begin('wempty001', '');
  other.say(id, { title: 'Gears and wheels' });
  await settled(o, other);
  assert.deepEqual(live(), ['Gears and wheels', 'Toys'], 'one that was only begun there and has nothing in it is not one yet');
  o.store.change([['place', 'wtoys0001', { name: 'Playthings' }], ['place', id, { gone: Date.now() }]]);
  await settled(o, other);
  assert.deepEqual([other.pieces.wtoys0001.f.title[0], other.pieces[id].f.state[0], live()], ['Playthings', 'gone', ['Playthings']]);
  other.say(id, { state: 'draft' }); other.say('wtoys0001', { state: 'gone' });
  await settled(o, other);
  assert.deepEqual([live(), here(o, `l:${id}`)], [['Gears and wheels'], ['a <> p one']]);
  // Of another name than one that is here it is its own, also when both are called the same.
  other.begin('wgears002', 'Gears and wheels'); other.set('wgears002', 'y', { text: 'another', pos: 'i' });
  await settled(o, other);
  assert.deepEqual(live(), ['Gears and wheels', 'Gears and wheels']);
});

test('cards of the other app are things here, and stay as they are there when something is written beside them', async () => {
  const page = '<title>Gears</title><h1 id="top">Gears</h1><h2 id="ratio">Ratio</h2><p>The ratio of the teeth says how fast it turns.</p>', { o, other, ws } = await both({ files: { 'Gauntlet/VII-M82.html': page, 'Refs/hands (1).png': PNG, 'Refs/manual.pdf': '%PDF-1.4\n%%EOF' } }), id = outline(o, 'Gears', [['head', 'h1', 'Wheels']]);
  await settled(o, other);
  const note = { kind: 'note', id: 'n123', quote: 'The ratio of the teeth', text: 'So **that** is why', doc: 'Gauntlet/VII-M82.html', docTitle: 'Gears', where: 'Ratio', colour: '#e0a030', replies: [{ text: 'Yes', ts: '2026-12-20T11:00:00Z' }] };
  const link = { kind: 'link', href: 'https://gears.localhost/a?b=1', docTitle: 'A page on gears', text: 'What it *says*' }, card = (n: string, fields: object, i: number): void => other.put(id, n, 'head', i, fields as Record<string, unknown>);
  card('alink', { kind: 'e', emb: link }, 0); card('afile', { kind: 'e', emb: { kind: 'file', path: 'Refs/manual.pdf', docTitle: 'Manual', where: '' } }, 1); card('anote', { kind: 'e', emb: note }, 2); card('apic', { kind: 'pic', pics: [{ path: 'Refs/hands (1).png', alt: 'My hands' }] }, 3);
  const was = JSON.stringify(other.pieces[id].b);
  await settled(o, other);
  const l = (n: string) => o.store.lines.get(n)!, t = (n: string) => o.store.things.get(l(n).things[0])!;
  assert.deepEqual([t('alink').url, t('alink').title, t('alink').about], [link.href, link.docTitle, 'What it says']);
  assert.deepEqual([t('afile').url, t('apic').url, t('apic').kind, l('apic').words], ['hub:Refs/manual.pdf', 'hub:Refs/hands (1).png', 'picture', 'My hands']);
  assert.deepEqual([t('anote').id, t('anote').kind, t('anote').words, t('anote').tint, t('anote').spot?.heading, l('anote').words], [hubNote('n123'), 'piece', note.quote, ['#e0a030'], 'Ratio', 'So **that** is why\n↳ Yes']);
  assert.equal(JSON.stringify(other.pieces[id].b), was, 'they are not told anything new of them');
  // Written here on a note of theirs, it is ours alone; on a link or a picture it is theirs too.
  o.store.change([['line', 'anote', { words: 'mine' }], ['line', 'alink', { words: 'read this' }], ['line', 'apic', { words: 'Two hands' }]]);
  await settled(o, other);
  assert.deepEqual([other.pieces[id].b.anote.emb[0], other.pieces[id].b.alink.emb[0], other.pieces[id].b.apic.pics[0]], [note, { ...link, text: 'read this' }, [{ path: 'Refs/hands (1).png', alt: 'Two hands' }]]);
  assert.ok(!existsSync(join(ws, 'Shared', 'Outline', 'pictures')), 'a picture that is in the workspace is not copied');
});

test('things of ours are there as cards, as pictures beside the file, or as words that say where they are from', async () => {
  const { o, other, ws, home } = await both({ files: { 'Gauntlet/VII-M82.html': '<title>Gears</title><h1>Gears</h1>' } }), id = outline(o, 'Gears', [['a', '', 'one']]), page = `l:${id}`, red = join(place(), 'red.png');
  writeFileSync(red, PNG);
  const at: Record<string, string> = {};
  for (const [k, x] of Object.entries({ pic: { file: red, text: 'A red one' }, web: { url: 'https://toys.localhost/wheel', title: 'Wheel' }, said: { quote: 'A gear is a wheel with teeth', url: 'https://toys.localhost/gear', title: 'On gears' }, doc: { url: 'hub:Gauntlet/VII-M82.html' }, table: { html: '<table><tr><th>Teeth</th><th>Turns</th></tr><tr><td>12</td><td>3</td></tr></table>' } })) at[k] = (await o.put({ to: page, quiet: true, ...x })).line;
  await settled(o, other);
  const b = (k: string) => other.pieces[id].b[at[k]], [pic] = b('pic').pics[0];
  assert.match(pic.path, /^Shared\/Outline\/pictures\/\w+\.png$/); assert.deepEqual([pic.alt, readFileSync(join(ws, pic.path)).equals(PNG)], ['A red one', true]);
  assert.deepEqual([b('web').kind[0], b('web').emb[0].href, b('web').emb[0].docTitle], ['e', 'https://toys.localhost/wheel', 'Wheel']);
  assert.deepEqual([b('said').kind[0], b('said').text[0]], ['q', 'A gear is a wheel with teeth\n— [On gears](https://toys.localhost/gear)']);
  assert.deepEqual([b('doc').text[0], b('table').text[0]], ['[Gears](Gauntlet/VII-M82.html)', 'Teeth | Turns\n12 | 3']);
  // What is written under them there is what is said of them here, and a cell changed there is that cell.
  other.set(id, at.said, { text: `${b('said').text[0]}\nMine: **so true**` }); other.set(id, at.table, { text: 'Teeth | Turns\n12 | 4' });
  await settled(o, other);
  const l = (k: string) => o.store.lines.get(at[k])!;
  assert.deepEqual([l('said').words, l('said').things.length, o.store.things.get(l('table').things[0])!.words], ['Mine: **so true**', 1, 'Teeth\tTurns\n12\t4']);
  assert.equal(readdirSync(join(home, 'pictures')).length, 1);
});

test('what is locked is in no file for as long as it is, and nothing is taken out for that', async () => {
  const { o, other, put, file, lines } = await both({ files: { 'Private/diary.md': '# Diary\n\nheliotrope\n' } }), id = outline(o, 'Gears', [['a', '', 'one'], ['named', '', 'See [the diary](hub:Private/diary.md) of mine']]);
  await o.put({ to: `l:${id}`, id: 'cutoutline', quote: 'heliotrope', from: { url: 'hub:Private/diary.md' } });
  await settled(o, other);
  assert.match(file(), /heliotrope/); assert.match(file(), /the diary/);
  put('hub.json', { locks: { Private: {} } }); await until(() => o.hub.locked('Private/diary.md')); o.sent.again();
  await settled(o, other);
  assert.doesNotMatch(file(), /heliotrope|diary/i);
  assert.deepEqual([JSON.parse(file()).withheld.sort(), lines(`l:${id}`).length], [['cutoutline', 'named'], 3]);
  assert.ok(!other.pieces[id].b.cutoutline.gone?.[0], 'there it is no more than not said');
  o.store.change([['line', 'a', { words: 'goes on' }]]); await settled(o, other);
  assert.equal(other.pieces[id].b.a.text[0], 'goes on');
  put('hub.json', { locks: {}, now: 1 }); await until(() => !o.hub.locked('Private/diary.md')); o.sent.again();
  await settled(o, other);
  assert.match(file(), /heliotrope/);
});

test('kept apart, neither hears of the other’s; shared again, both have all of it', async () => {
  const { o, other, file } = await both(), id = outline(o, 'Gears', [['a', '', 'one']]);
  o.settings.set({ shares: false }); o.sent.again();
  other.begin('wtoys0001', 'Toys'); other.set('wtoys0001', 'x', { text: 'from there', pos: 'i' });
  await settled(o, other);
  assert.deepEqual([JSON.parse(file()).pieces, JSON.parse(file()).menu.length, o.store.libraries.has('wtoys0001')], [undefined, 2, false], 'what there is to send to is still said');
  o.settings.set({ shares: true }); o.sent.again();
  await settled(o, other);
  assert.deepEqual([there(other, id), here(o, 'l:wtoys0001')], [['a <> p one'], ['x <> p from there']]);
});

test('without a hub beside it nothing is shared, and our file has only the menu', async () => {
  const home = join(place(), 'Shared', 'Outline'), o = new Outline(home, new Settings(place())); open.push(o); hears(o);
  outline(o, 'Gears', [['a', '', 'one']]);
  await looks(o);
  assert.deepEqual([o.sent.shared.on, 'pieces' in JSON.parse(readFileSync(join(home, o.sent.shared.own), 'utf8'))], [false, false]);
});

test('a change that is dated ten minutes ahead waits for its time', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['a', '', 'one'], ['b', '', 'two']]);
  await settled(o, other);
  other.off = 600_000; other.set(id, 'a', { text: 'from the future' }); other.off = 0; other.pieces[id].b.b.text = ['now', other.stamp().replace(/^\d+/, String(Date.now()).padStart(16, '0'))]; other.write();
  await looks(o);
  assert.deepEqual(lines(`l:${id}`), ['one', 'now']);
});

test('what an extension sends is put in by both apps and is there once, whoever comes first; taken out, it stays out', async () => {
  const { o, other, home, lines } = await both(), id = outline(o, 'Gears', [['head', 'h1', 'Wheels'], ['p', '', 'under it']]), at = new Date(Date.now() - 1000).toISOString();
  await settled(o, other);
  const items = [{ id: 'item0001', at, outline: id, under: 'head', kind: 'text', text: 'one' }, { id: 'item0002', at, outline: id, kind: 'text', text: 'two' }];
  const send = (all: object[]): void => writeFileSync(join(home, 'sent-ext-abc123.json'), JSON.stringify({ format: 'outline-sent/1', app: 'ext', name: 'An extension', at, items: all }));
  // The other app has put the first in already.
  other.pieces[id].b.sitem0001 = { id: 'sitem0001', ...Object.fromEntries(Object.entries({ parent: 'head', pos: 't', kind: 'p', text: 'one', gone: false }).map(([k, v]) => [k, [v, `${String(Date.parse(at)).padStart(16, '0')}-0000-sent`]])) }; other.write(); send(items);
  await settled(o, other);
  assert.deepEqual(lines(`l:${id}`), ['h1:Wheels', 'under it', 'one', 'two']);
  other.set(id, 'sitem0002', { gone: true }); o.store.change([['line', 'sitem0001', { gone: Date.now() }]]);
  await settled(o, other); send([...items, { id: 'item0003', at, outline: id, kind: 'text', text: 'three' }]); await settled(o, other);
  assert.deepEqual([lines(`l:${id}`), read(other, id)], [['h1:Wheels', 'under it', 'three'], ['h:Wheels', '>p:under it', '>p:three']]);
});

test('a file that is broken, or only half there, changes nothing until it is whole', async () => {
  const { o, other, home, lines } = await both(), id = outline(o, 'Gears', [['a', '', 'one']]), theirs = join(home, 'hub-outlines.json');
  await settled(o, other);
  other.set(id, 'a', { text: 'one, there' }); other.write();
  const whole = readFileSync(theirs, 'utf8');
  for (const part of ['', whole.slice(0, whole.length >> 1), '{"format":"outlines/1","pieces":[]}', '[]']) { writeFileSync(theirs, part); await looks(o); assert.deepEqual(lines(`l:${id}`), ['one'], part.slice(0, 40)); }
  rmSync(theirs); await looks(o);
  assert.deepEqual(lines(`l:${id}`), ['one'], 'and one that is gone takes nothing away');
  writeFileSync(theirs, whole); await looks(o);
  assert.deepEqual(lines(`l:${id}`), ['one, there']);
});

test('with both apps open, what is written in one is in the other by itself, and the window is told of what came', async () => {
  const { o, other, lines } = await both({ follow: true }), id = outline(o, 'Gears', [['a', '', 'one']]), came: Came[] = [];
  o.onCame = (c) => came.push(c);
  await until(() => { other.read(); return there(other, id).length; }, 'there');
  other.put(id, 'wnew', '', 1, { kind: 'p', text: 'typed there' }); other.put(id, 'wlink', '', 2, { kind: 'e', emb: { kind: 'link', href: 'https://gears.localhost/new', docTitle: 'Brought in' } }); other.write();
  const t = Date.now();
  await until(() => lines(`l:${id}`).length === 3 && came.length, 'here');
  assert.ok(Date.now() - t < 1000, `after ${Date.now() - t} ms`);
  assert.deepEqual(came.map(({ page, lines: l }) => [page, l]), [[`l:${id}`, ['wlink']]], 'not of what was only typed');
  o.store.change([['line', 'wnew', { words: 'and mended here' }]]);
  await until(() => { other.read(); return there(other, id)[1]?.endsWith('and mended here'); }, 'back there');
});

test('whatever is done on both sides at once, both come to the same, and are quiet then', { timeout: 60_000 }, async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = dice(seed), { o, other } = await both(), id = o.newLibrary('Gears').id, two = o.newLibrary('Toys').id, page = `l:${id}`, did: string[] = [];
    for (let i = 0; i < 6; i++) doesHere(r, o, page);
    await settled(o, other);
    for (let round = 0; round < 7; round++) {
      for (let k = 1 + r.int(4); k; k--) { did.push(r.is(.5) ? `here: ${doesHere(r, o, page, [page, page, page, `l:${two}`])}` : `there: ${doesThere(r, other, id)}`); for (const t = Date.now(); Date.now() === t;); }
      const n = await settled(o, other), why = `seed ${seed}, round ${round}: ${did.join('; ')}`;
      assert.ok(n > 0, `never quiet, ${why}`); assert.equal(o.sent.shared.failed, '', why);
      for (const q of [id, two]) assert.deepEqual(here(o, `l:${q}`), there(other, q), why);
      did.push('--');
    }
    o.close();
  }
});

// An app that says it knows more: numbers, to-dos, code, tables, marks and what words were made of -----------------------------

test('a number, a to-do, a piece of code, a line across and a table are the same in both, and stay what they are when they are changed', async () => {
  const { o, other, lines } = await both(), id = outline(o, 'Gears', [['num', 'ol', 'one'], ['do', 'todo', 'oil it'], ['code', 'code:js', 'let a = 1;\n  a\\_b;'], ['hr', 'hr', '']]), page = `l:${id}`;
  other.knows = true; other.write();
  const { line } = await o.put({ to: page, quiet: true, html: '<table><tr><th>Teeth</th><th>Turns</th></tr><tr><td>12</td><td>a|b</td></tr></table>' });
  await settled(o, other);
  const at = other.pieces[id].b, as = (n: string) => [at[n].kind[0], at[n].look?.[0] ?? '', at[n].text[0]];
  assert.deepEqual([as('num'), as('do'), as('code'), as('hr'), as(line)], [['li', 'ol', 'one'], ['li', '', '\\[ \\] oil it'], ['p', '', '```js\nlet a = 1;\n  a_b;\n```'], ['p', '', '---'], ['p', '', '| Teeth | Turns |\n| --- | --- |\n| 12 | a\\|b |']]);
  other.set(id, 'do', { text: '\\[x\\] oil it well' }); other.set(id, 'code', { text: '```js\nlet a = 2;\n  a_b;\n```' }); other.set(id, line, { text: '| Teeth | Turns |\n| --- | --- |\n| 13 | a\\|b |' });
  // The same kinds, begun there.
  other.put(id, 'more', '', 5, { kind: 'li', look: 'ol', text: 'two' }); other.put(id, 'run', '', 6, { kind: 'p', text: '````\nplain *words*\n````' }); other.put(id, 'rows', '', 7, { kind: 'p', text: '|a|b|\n|--|--|\n|1|2|' }); other.put(id, 'cut', '', 8, { kind: 'p', text: '---' });
  await settled(o, other);
  assert.deepEqual(lines(page), ['ol:one', 'todo:oil it well', 'code:js:let a \\= 2;\n  a\\_b;', 'hr:', '<piece Teeth\tTurns\n13\ta|b>', 'ol:two', 'code:plain \\*words\\*', '<piece a\tb\n1\t2>', 'hr:']);
  assert.ok(o.store.seen(o.store.lines.get('do')!).done);
  assert.deepEqual([at.run.text[0], at.rows.text[0]], ['````\nplain *words*\n````', '|a|b|\n|--|--|\n|1|2|'], 'how it was written there stays, as long as nobody here changes it');
  // Made something else here, it is that there.
  o.store.change([['line', 'num', { look: '' }], ['line', 'more', { look: 'todo' }], ['line', 'cut', { look: '', words: 'no line across' }]]);
  await settled(o, other);
  assert.deepEqual([as('num'), as('more'), as('cut')], [['p', '', 'one'], ['li', '', '\\[ \\] two'], ['p', '', 'no line across']]);
});

test('what is marked, struck, code or larger among words goes there and comes back, and signs that are only letters stay letters', async () => {
  const { o, other } = await both(), id = outline(o, 'Gears', [['a', '', 'a ==marked== word, ~~struck~~, `co_de` and {1.4|bigger}'], ['b', '', '\\*no star\\* and 3 < 4'], ['c', '', '\\# no heading']]), l = (n: string) => o.store.lines.get(n)!.words;
  other.knows = true; other.write();
  await settled(o, other);
  const at = other.pieces[id].b, before = [l('a'), l('b'), l('c')];
  assert.deepEqual([at.a.text[0], at.b.text[0]], ['a ==marked== word, ~~struck~~, `co_de` and bigger', '\\*no star\\* and 3 < 4']);
  other.set(id, 'a', { text: 'a ==marked== word, ~~struck out~~, `co_de` and bigger' }); other.set(id, 'b', { text: '==**\\*no star\\***== and 3 < 4' });
  await settled(o, other);
  assert.deepEqual([l('a'), l('b'), l('c')], ['a ==marked== word, ~~struck out~~, `co_de` and {1.4|bigger}', '**==\\*no star\\*==** and 3 < 4', before[2]], 'a size there is no word for there stays as it was here');
});

test('an outline or a line that is named among words leads to the same one in the other app, both ways', async () => {
  const { o, other } = await both(), toys = outline(o, 'Toys', [['wheel', '', 'a wheel']]), id = outline(o, 'Gears', [['a', '', `see [[l:${toys}]] and [[n:wheel]]`]]);
  other.knows = true; other.write();
  await settled(o, other);
  const text = other.pieces[id].b.a.text[0];
  assert.equal(text, `see [Toys](#writing=${toys}) and [a wheel](#writing=${toys}&line=wheel)`);
  other.set(id, 'a', { text: `${text}, and [that one](#writing=${toys})` });
  other.begin('wponds001', 'Ponds'); other.set('wponds001', 'w1', { kind: 'p', text: `from [Gears](#writing=${id}&line=a)`, pos: 'i', parent: '' });
  await settled(o, other);
  assert.equal(o.store.lines.get('a')!.words, `see [[l:${toys}]] and [[n:wheel]], and [that one](l:${toys})`);
  assert.equal(o.store.lines.get('w1')!.words, 'from [Gears](n:a)', 'named with other words than its own, it keeps those');
  // Named by its own name, it goes with that name when it is called something else.
  other.set('wponds001', 'w1', { text: `from [Gears](#writing=${id})` });
  await settled(o, other);
  assert.equal(o.store.lines.get('w1')!.words, `from [[l:${id}]]`);
});

test('a document of the hub’s that is named among words goes there with its whole address', async () => {
  const { o, other } = await both({ files: { 'Reading/old ponds (1).md': '# Old ponds\n\nWater.' } }), id = outline(o, 'Gears', [['a', '', 'one']]);
  const { line } = await o.put({ to: `l:${id}`, quiet: true, url: 'hub:Reading/old ponds (1).md' }), thing = o.store.lines.get(line)!.things[0];
  for (const knows of [false, true]) {
    other.knows = knows; other.write();
    o.store.change([['line', 'a', { words: `${knows ? 'two' : 'one'}, from [[t:${thing}]]` }]]);
    await settled(o, other);
    assert.match(other.pieces[id].b.a.text[0], /^(one|two), from \[Old ponds\]\(<?Reading\/old( |%20)ponds( |%20)(\(1\)|%281%29)\.md>?\)$/);
  }
});

test('an app that knows none of that hears what it can read, and nothing of the rest is lost by it', async () => {
  const { o, other, file } = await both(), id = outline(o, 'Gears', [['num', 'ol', 'one'], ['m', '', 'a ==marked== word'], ['code', 'code', 'a\nb']]);
  await settled(o, other);
  const b = JSON.parse(file()).pieces[id].b;
  assert.ok(!('look' in b.num) && !('of' in b.m), 'and nothing is said to it that it does not know');
  assert.equal(b.m.text[0], 'a marked word');
  other.set(id, 'num', { text: 'one more' });
  await settled(o, other);
  assert.deepEqual([o.store.lines.get('num')!.look, o.store.lines.get('num')!.words, o.store.lines.get('m')!.words, o.store.lines.get('code')!.look], ['ol', 'one more', 'a ==marked== word', 'code']);
  // The same app, a newer one: from then on all of it.
  other.knows = true; other.write();
  await settled(o, other);
  const now = other.pieces[id].b;
  assert.deepEqual([now.num.look[0], now.m.text[0], codeIn(now.code.text[0])], ['ol', 'a ==marked== word', { code: 'a\nb', lang: '' }]);
});

test('written in both in the same line before either heard of it, both are in it; where both put something else, the other version can be chosen on either side', async () => {
  const { o, other } = await both(), id = outline(o, 'Gears', [['a', '', 'The mill has two wheels'], ['b', '', 'It stands by the river'], ['c', '', 'It is old']]), l = (n: string) => o.store.lines.get(n)!, of = (n: string) => other.pieces[id].b[n].of?.[0];
  other.knows = true; other.write();
  await settled(o, other);
  o.store.change([['line', 'a', { words: 'The old mill has two wheels' }], ['line', 'b', { words: 'It stands by the lake' }], ['line', 'c', { words: 'It is very old' }]]);
  await rest(3);
  other.set(id, 'a', { text: 'The mill has two wheels of oak' }); other.set(id, 'b', { text: 'It stands by the sea' }); other.set(id, 'c', { text: 'It is old' });
  await settled(o, other);
  assert.deepEqual([l('a').words, other.pieces[id].b.a.text[0], l('a').others], ['The old mill has two wheels of oak', 'The old mill has two wheels of oak', []]);
  assert.deepEqual([l('b').words, other.pieces[id].b.b.text[0], l('b').others.map((x) => x.words), of('b').or], ['It stands by the sea', 'It stands by the sea', ['It stands by the lake'], ['It stands by the lake']], 'the later one stands');
  // Chosen here: it is said there, and no longer offered.
  o.store.change([['line', 'b', { words: 'It stands by the lake', others: [] }]]);
  await settled(o, other);
  assert.deepEqual([other.pieces[id].b.b.text[0], of('b')?.or ?? [], l('b').others], ['It stands by the lake', [], []]);
});

test('two computers whose files a cloud carries now and then, and the other app on one of them, all come to the same', { timeout: 60_000 }, async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = dice(seed), pcs = [await both({ who: 'linux-aaaaaa' }), await both({ who: 'linux-bbbbbb' })], [{ other }] = pcs, id = pcs[0].o.newLibrary('Gears').id, page = `l:${id}`, did: string[] = [];
    const carry = async (a: number, p = 1): Promise<boolean> => {
      const from = pcs[a], to = pcs[1 - a], own = from.o.settings.now.who;
      await from.o.store.flush();
      let any = false;
      for (const f of [...readdirSync(join(from.home, 'log')).filter((n) => n.startsWith(own)).map((n) => join('log', n)), from.o.sent.shared.own, ...(a ? [] : ['hub-outlines.json'])]) {
        const x = join(from.home, f), y = join(to.home, f);
        if (!existsSync(x) || !r.is(p) || (existsSync(y) && readFileSync(x).equals(readFileSync(y)))) continue;
        mkdirSync(dirname(y), { recursive: true }); copyFileSync(x, y); any = true;
      }
      if (any) await to.o.store.look();
      return any;
    };
    const quiet = async (): Promise<number> => { for (let n = 0; n < 25; n++) { let any = false; for (const i of [0, 1]) { any = await carry(i) || any; await looks(pcs[1 - i].o); } await looks(pcs[0].o); const a = other.read(), b = other.write(); if (!any && !a && !b && n) return n; } return -1; };
    for (let i = 0; i < 5; i++) doesHere(r, pcs[0].o, page);
    await quiet();
    for (let round = 0; round < 3; round++) {
      for (let k = 3 + r.int(4); k; k--) {
        const who = r.int(3);
        did.push(who < 2 ? `computer ${who}: ${doesHere(r, pcs[who].o, page)}` : `there: ${doesThere(r, other, id)}`); for (const t = Date.now(); Date.now() === t;);
        if (r.is(.3)) await carry(r.int(2), .6); if (r.is(.3)) await looks(pcs[r.int(2)].o);
      }
      const n = await quiet(), why = `seed ${seed}, round ${round}: ${did.join('; ')}`;
      assert.ok(n > 0, `never quiet, ${why}`);
      assert.deepEqual(here(pcs[0].o, page), here(pcs[1].o, page), `the computers differ, ${why}`); assert.deepEqual(here(pcs[0].o, page), there(other, id), why);
      did.push('--');
    }
    for (const { o } of pcs) o.close();
  }
});
