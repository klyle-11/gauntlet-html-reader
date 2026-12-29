// Notes on the hub's documents, both ways: what is written on one here is a note there at the same place, what becomes of
// it there is so here, and a section that was sent from there opens here with the pencil on it.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { Answers, type Go } from '../core/answers.ts';
import { api } from '../core/api.ts';
import { idOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { hubIn, notesIn, sittings } from '../core/notes.ts';
import { Outline } from '../core/outline.ts';
import { changed } from '../core/place.ts';
import { Sent } from '../core/sent.ts';
import type { Line, Spot } from '../core/store.ts';
import { kept, where } from '../core/where.ts';
import { dice, hears, looks, type Dice } from './beside.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'notes-'))); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const until = async (is: () => unknown, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };
const iso = (at: number): string => new Date(at).toISOString(), LOCK = { salt: 'c2FsdA==', hash: 'aGFzaA==' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADCAYjEwAkAAQBnyxu2QAAAABJRU5ErkJggg==', 'base64');

const GEARS = 'Books/gears.html', POND = 'Books/pond.md', DOCS: Record<string, string> = {
  [GEARS]: '<title>Gears</title><h1>Gears</h1><p>A wheel turns when another one does.</p><h2>To think with</h2><p>What the hand has turned, the head can use.</p><p>Two of them, one large and one small.</p><h2>To think with</h2><p>Said twice.</p>',
  [POND]: '# Still water\n\nA stone makes rings.\n',
};
interface Told { id: string; at: string; edited: string; page: string; doc: string; title: string; heading: string; slug: string; quote: string; before: string; after: string; text: string; lines: string[] }
interface File { format: string; app: string; name: string; writer: string; notes: Told[]; removed: { id: string; at: string }[]; seen: string }

/** The hub's half, written from what WIRE.md says of the two files, and only from that. */
class Hub {
  readonly dir: string;
  docs = Object.keys(DOCS);
  notes = new Map<string, { doc: string; slug: string; quote: string; text: string; at: number }>();
  now: object | null = null;
  private said = new Map<string, { state: string; of: string }>();
  private was = '';
  constructor(ws: string) { this.dir = join(ws, 'Shared', 'Outline'); }
  get files(): File[] { return readdirSync(this.dir).filter((f) => /^outline-.*\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as File); }
  /** It reads what is there for it, one file after the other, and answers. Whether it said anything new. */
  pass(): boolean {
    const { files } = this, gone = new Map(files.flatMap((f) => f.removed.map((r): [string, number] => [r.id, Date.parse(r.at)]))), said = new Map<string, { state: string; of: string; edited?: string; text?: string }>();
    for (const { id, doc, slug, quote, text, edited } of files.flatMap((f) => f.notes)) {
      const at = Date.parse(edited), was = this.said.get(id);
      if (gone.has(id) || said.has(id)) continue;
      if (!this.docs.includes(doc)) { said.set(id, { state: 'nopage', of: edited }); continue; }
      if (!this.notes.has(id) && was && was.state !== 'nopage' && Date.parse(was.of) >= at) { said.set(id, { state: 'removed', of: edited }); continue; }
      const n = this.notes.get(id) ?? { doc, slug, quote, text, at };
      if (at > n.at) Object.assign(n, { text, at });
      this.notes.set(id, n);
      said.set(id, { state: quote ? 'words' : slug ? 'section' : 'page', of: edited, ...(n.at > at && n.text !== text ? { edited: iso(n.at), text: n.text } : {}) });
    }
    for (const [id, at] of gone) if ((this.notes.get(id)?.at ?? Infinity) <= at) this.notes.delete(id);
    this.said = said;
    const all = JSON.stringify({ format: 'outline-hub/1', app: 'the hub', now: this.now, notes: [...said].map(([id, s]) => ({ id, ...s })) });
    if (all === this.was) return false;
    writeFileSync(join(this.dir, 'hub.json'), this.was = all);
    return true;
  }
  /** Someone changes the words of a note there. */
  says(id: string, text: string): void { const n = this.notes.get(id)!; Object.assign(n, { text, at: Math.max(Date.now(), n.at + 1) }); }
}

interface Both { ws: string; home: string; o: Outline; hub: Hub; page: Record<string, string>; file(): File; lines(page?: string): string[] }
/** A workspace of the hub's with two documents, and Outline kept in it. `follow`: it looks by itself. */
async function both({ follow = false, who = 'linux-aaaaaa', ws = '', home = '' }: { follow?: boolean; who?: string; ws?: string; home?: string } = {}): Promise<Both> {
  const dir = ws || place(), at = home || join(dir, 'Shared', 'Outline'), own = new Settings(place());
  if (!ws) { mkdirSync(join(dir, 'Books'), { recursive: true }); mkdirSync(at, { recursive: true }); writeFileSync(join(dir, 'hub.json'), '{}'); for (const f in DOCS) writeFileSync(join(dir, f), DOCS[f]); }
  own.set({ who });
  const o = new Outline(at, own, '', false, dir);
  Object.assign(o, { sent: new Sent(o, { every: 150, menu: 15, pause: 10 }) });
  open.push(o);
  if (follow) o.follow(); else hears(o);
  await o.hub.ready();
  const page = Object.fromEntries(Object.keys(DOCS).map((f) => [f, `t:${o.taker.url(`hub:${f}`)}`]));
  return { ws: dir, home: at, o, hub: new Hub(dir), page, file: () => JSON.parse(readFileSync(join(at, o.sent.notes.own), 'utf8')) as File, lines: (p = page[GEARS]) => o.store.page(p).map(({ line: l, depth }) => `${'>'.repeat(depth)}${l.look && `${l.look}:`}${l.words}`) };
}
/** Each reads what the other says, until neither has anything new to say. How often that was; -1 for never. */
async function settled({ o, hub, home }: Both, most = 12): Promise<number> {
  const says = (): string => { const f = join(home, o.sent.notes.own); return existsSync(f) ? readFileSync(f, 'utf8').replace(/^ "at":.*$/m, '') : ''; };
  for (let n = 0; n < most; n++) { const was = says(); await looks(o); if (!hub.pass() && was === says() && n) return n; }
  return -1;
}
const NONE = { there: 0, waits: 0, away: 0, lost: 0, over: 0, nowhere: 0 };
const THINK: Spot = { block: 'b2', slug: 'to-think-with', heading: 'To think with', exact: 'What the hand has turned, the head can use.' };
let made = Date.now() - 60_000;
/** Lines on a document, each a little later than the one before. */
const write = (o: Outline, page: string, ...lines: [id: string, words: string, more?: object][]): void => { for (const [id, words, more = {}] of lines) o.store.change([['line', id, { page, up: '', pos: String.fromCharCode(98 + o.store.page(page).length), words, at: THINK, made: made += 1000, ...more }]]); };

test('what is written on a document is a note there, on the same section or the same words, by the names those have there', async () => {
  const t = await both(), { o, hub, file } = t, page = t.page[GEARS];
  await settled(t);
  assert.deepEqual([file().format, file().app, file().writer, file().notes, file().removed, file().seen], ['outline-notes/1', 'Outline', 'linux-aaaaaa', [], [], ''], 'it is there before anything is said, so that the hub knows of an Outline');
  write(o, page, ['firstline', 'the **hand** first'], ['secondline', 'then the head'], ['underline1', 'as in the _nursery_', { up: 'secondline', look: 'li', at: null }],
    ['otherplace', 'why twice?', { at: { block: 'b5', slug: 'to-think-with-2', heading: 'To think with', exact: 'Said twice.' } }],
    ['markedword', 'which?', { at: { ...THINK, exact: 'Two of them', before: 'can use.', after: ', one large', w: 1 } }], ['onlymarked', '', { at: { ...THINK, exact: 'the head', before: 'has turned, ', after: ' can use.', w: 1 } }]);
  assert.ok(await settled(t) > 0);
  assert.deepEqual(file().notes.map((n) => [n.id, n.slug, n.heading, n.quote, n.before, n.after, n.text]), [
    ['firstline', 'to-think-with', 'To think with', '', '', '', 'the **hand** first\n\nthen the head\n- as in the *nursery*'],
    ['otherplace', 'to-think-with-2', 'To think with', '', '', '', 'why twice?'],
    ['markedword', 'to-think-with', 'To think with', 'Two of them', 'canuse.', ',onelarge', 'which?'],
    ['onlymarked', 'to-think-with', 'To think with', 'the head', 'hasturned,', 'canuse.', ''],
  ]);
  const [n] = file().notes;
  assert.deepEqual([n.page, n.doc, n.title, n.at, n.lines], ['gears.html', GEARS, 'Gears', iso(o.store.lines.get('firstline')!.made), ['firstline', 'secondline', 'underline1']]);
  assert.deepEqual([...hub.notes].map(([id, x]) => [id, x.doc, x.slug]), file().notes.map((x) => [x.id, x.doc, x.slug]));
  assert.deepEqual(o.sent.notes.counts, { ...NONE, there: 4 });
  assert.ok(!readdirSync(t.home).some((f) => f.endsWith('.part')));
});

test('lines written at one spot in one go are one note with all that stands under them; marked words begin another, and so does coming back later', () => {
  const at = 1_000_000_000_000, h = 3_600_000, line = (id: string, by: number, more: Partial<Line> = {}): Line => ({ id, made: at + by * h, up: '', at: { block: 'b' }, ...more }) as Line, names = (rows: [Line, number?][], told?: (id: string) => string | undefined): string[] => sittings(rows.map(([l, depth = 0]) => ({ line: l, depth })), told).map((s) => `${s.name}:${s.rows.map((r) => r.line.id).join('')}`);
  const on: Spot = { block: 'b', exact: 'words', w: 1 };
  assert.deepEqual(names([[line('a', 0)], [line('b', 2)], [line('c', 2.1, { up: 'b', at: null }), 1], [line('d', 4)]]), [':abcd'], 'with no longer than three hours between two of them');
  assert.deepEqual(names([[line('a', 0)], [line('b', 4)]]), [':a', ':b']);
  assert.deepEqual(names([[line('a', 0)], [line('b', .1, { at: { block: 'other' } })], [line('c', .2)]]), [':ac', ':b']);
  assert.deepEqual(names([[line('a', 0)], [line('b', .1, { at: on })], [line('c', .2)], [line('d', .3, { at: { ...on, exact: 'more' } })]]), [':a', ':bc', ':d'], 'what is typed after marked words is about them');
  assert.deepEqual(names([[line('a', 0)], [line('b', 30)], [line('c', 60)]], (id) => (id === 'c' ? undefined : 'n')), ['n:ab', ':c'], 'what was one stays one');
  assert.deepEqual(names([[line('a', 0)], [line('b', 30)], [line('c', 60)]], (id) => (id === 'b' ? undefined : 'n')), ['n:abc'], 'what is written in the middle of it is in it, whenever that is');
});

test('its words changed there are changed here line by line, and what was written here meanwhile stays', async () => {
  const t = await both(), { o, hub, lines } = t, page = t.page[GEARS], gears = o.newLibrary('Toys').id;
  write(o, page, ['firstline', 'the hand first'], ['secondline', `see [[l:${gears}]] and {1.4|this}`], ['thirdline1', 'last', { look: 'todo', done: true }]);
  await settled(t);
  assert.equal(hub.notes.get('firstline')!.text, 'the hand first\n\nsee Toys and this\n- [x] last');
  const { made: first } = o.store.lines.get('firstline')!;
  hub.says('firstline', 'the left hand first\n\na new one between\n\nsee Toys and this\n\n- [ ] last\n    - and [under it](https://toys.localhost/top)');
  hub.pass();
  // Written here before that was read: both are in it.
  o.store.change([['line', 'firstline', { words: 'the hand first, always' }]]);
  assert.ok(await settled(t) > 0);
  assert.deepEqual(lines(), ['the left hand first, always', 'a new one between', `see [[l:${gears}]] and {1.4|this}`, 'todo:last', '>li:and [under it](https://toys.localhost/top)']);
  assert.equal(o.store.line('thirdline1')!.done, false);
  assert.equal(hub.notes.get('firstline')!.text.split('\n')[0], 'the left hand first, always');
  const [{ line: a }, { line: b }] = o.store.page(page);
  assert.deepEqual([a.made, b.at?.block, b.made], [first, 'b2', first + 1], 'what is new is at the same spot, and of the same sitting');
  // Moved about and shortened there.
  hub.says('firstline', '- last\n\nthe left hand first, always');
  await settled(t);
  assert.deepEqual(lines(), ['li:last', 'the left hand first, always']);
  assert.equal(hub.notes.size, 1);
});

test('addresses in it are what they lead to on either side: a document, a picture beside the files, a page of the web', async () => {
  const t = await both(), { o, hub } = t, page = t.page[GEARS], from = join(place(), 'a pond.png'), web = o.taker.url('https://toys.localhost/top', { title: 'A top' });
  writeFileSync(from, PNG);
  const pic = await o.taker.file(from);
  write(o, page, ['firstline', `like [[${t.page[POND]}]]`], ['aspicture1', '', { things: [pic] }], ['aspage0001', 'and this', { things: [web] }]);
  await settled(t);
  const at = `Shared/Outline/pictures/${pic}.png`;
  assert.equal(hub.notes.get('firstline')!.text, `like [Still water](${POND})\n\n![a pond](${at})\n\n[A top](https://toys.localhost/top)\n\nand this`);
  assert.deepEqual(readFileSync(join(t.ws, at)), PNG);
  hub.says('firstline', `like [Still water](${POND}) and [Gears](${GEARS}#to-think-with-2)\n\n![a pond](${at})\n\n[A top](https://toys.localhost/top)\n\nand this\n\nhttps://toys.localhost/kite`);
  await settled(t);
  assert.deepEqual(t.lines(), [`like [[${t.page[POND]}]] and [Gears](hub:${GEARS}#to-think-with-2)`, '', 'and this', '']);
  assert.deepEqual(o.store.page(page).map(({ line }) => line.things.map((id) => o.store.things.get(id)!.url || o.store.things.get(id)!.kind)), [[], ['picture'], ['https://toys.localhost/top'], ['https://toys.localhost/kite']]);
});

test('taken away on one side it is so on the other; moved to another place it is another note there', async () => {
  const t = await both(), { o, hub, file, lines } = t, page = t.page[GEARS], more = { at: { ...THINK, slug: 'gears', heading: 'Gears', block: 'b0' } };
  write(o, page, ['firstline', 'one'], ['otherplace', 'two', more], ['markedword', 'three', { at: { ...THINK, exact: 'one large', w: 1 } }]);
  await settled(t);
  o.store.change([['line', 'firstline', { gone: Date.now() }]]);
  await settled(t);
  assert.deepEqual([[...hub.notes.keys()], file().removed.map((r) => r.id)], [['otherplace', 'markedword'], ['firstline']]);
  hub.notes.delete('otherplace'); hub.pass();
  await settled(t);
  assert.deepEqual([lines(), file().notes.map((n) => n.id)], [['three'], ['markedword']]);
  // Written on again, it is there again, under its own name.
  o.store.change([['line', 'firstline', { gone: 0, words: 'one again' }]]);
  await settled(t);
  assert.equal(hub.notes.get('firstline')?.text, 'one again');
  o.store.change([['line', 'firstline', more]]);
  await settled(t);
  assert.deepEqual([hub.notes.has('firstline'), [...hub.notes.values()].filter((n) => n.slug === 'gears').map((n) => n.text), hub.notes.size], [false, ['one again'], 2], 'the hub leaves a note where it was put first, so it goes, and comes under another name');
});

test('many that are taken away there at once stay here, until someone says what is to become of them', async () => {
  const t = await both(), { o, hub, lines } = t, page = t.page[GEARS], all = [1, 2, 3, 4, 5, 6, 7];
  write(o, page, ...all.map((n): [string, string, object] => [`markedwor${n}`, `note ${n}`, { at: { ...THINK, exact: `what ${n}`, w: 1 } }]));
  await settled(t);
  hub.notes.clear(); hub.pass();
  await settled(t);
  assert.deepEqual([lines().length, hub.notes.size, kept(o).shared.notes.lost], [7, 0, 7]);
  const ask = async (away: boolean): Promise<number> => (await (await api(o, '', [where(o, () => {})])(new Request('http://x/api/notes', { method: 'POST', body: JSON.stringify({ away }) }))).json() as ReturnType<typeof kept>).shared.notes.lost;
  assert.equal(await ask(false), 0);
  await settled(t);
  assert.deepEqual([lines().length, hub.notes.size], [7, 7], 'they are there again');
  hub.notes.clear(); hub.pass();
  await settled(t);
  assert.equal(await ask(true), 0);
  await settled(t);
  assert.deepEqual([lines(), hub.notes.size, o.sent.notes.counts], [[], 0, NONE]);
});

test('a section that was sent opens once, with the pencil where it is, and is told as opened when a window has it', async () => {
  const t = await both(), { o, hub, file } = t, answers = new Answers(o), sent = (at: number, more: object = {}): string => { hub.now = { at: iso(at), doc: GEARS, page: 'gears.html', title: 'Gears', heading: 'To think with', slug: 'to-think-with-2', quote: '', before: '', after: '', sections: [], ...more }; hub.pass(); return iso(at); };
  const goes = async (): Promise<Go | undefined> => { await looks(o); await new Promise((r) => setTimeout(r, 20)); const { open: go } = answers.told('one', {}); await new Promise((r) => setTimeout(r, 20)); await looks(o); return go; };
  const now = Date.now(), at = sent(now - 5000);
  await looks(o); await new Promise((r) => setTimeout(r, 20));
  assert.equal(file().seen, '', 'no window is there yet');
  assert.deepEqual(await goes(), { at: t.page[GEARS], on: { slug: 'to-think-with-2', heading: 'To think with' } });
  assert.equal(file().seen, at);
  assert.equal(await goes(), undefined, 'and not again');
  const words = sent(now - 4000, { slug: 'gears', heading: 'Gears', quote: 'another one', before: 'when', after: 'does' });
  assert.deepEqual([await goes(), file().seen], [{ at: t.page[GEARS], on: { slug: 'gears', heading: 'Gears', exact: 'another one', before: 'when', after: 'does', w: 1 } }, words]);
  sent(now - 13 * 3_600_000);
  assert.equal(await goes(), undefined, 'what was sent yesterday stays shut');
  // A window that is there is told at once, and then it is said.
  const heard: unknown[] = [], follow = (await api(o, '')(new Request('http://x/api/follow?by=two'))).body!.getReader();
  void (async () => { for (;;) { const { value, done } = await follow.read(); if (done) return; for (const l of new TextDecoder().decode(value).split('\n').filter(Boolean)) { const said = JSON.parse(l) as { open?: Go }; if (said.open) heard.push(said.open); } } })();
  answers.told('two', { at: ['days'] });
  const last = sent(now - 3000, { doc: POND, page: 'pond.md', title: 'Still water', heading: 'Still water', slug: 'still-water' });
  await looks(o); await until(() => heard.length); await until(() => file().seen === last);
  assert.deepEqual(heard, [{ at: t.page[POND], on: { slug: 'still-water', heading: 'Still water' } }]);
  await follow.cancel();
  // One that is locked by now is not opened, nor named.
  writeFileSync(join(t.ws, 'hub.json'), JSON.stringify({ locks: { Books: LOCK } }));
  sent(now - 2000);
  assert.equal(await goes(), undefined);
});

test('a document that is not on this computer opens as its headings, and what is written there finds its section all the same', async () => {
  const dir = place(), home = join(dir, 'Shared', 'Outline');
  mkdirSync(home, { recursive: true });
  const own = new Settings(place()), o = new Outline(home, own, '', false, ''), shown: object[] = [];
  open.push(hears(o));
  o.sent.notes.onNow = (to, done) => { shown.push(to); done(); };
  writeFileSync(join(home, 'hub.json'), JSON.stringify({ format: 'outline-hub/1', notes: [], now: { at: iso(Date.now()), doc: GEARS, page: 'gears.html', title: 'Gears', heading: 'To think with', slug: 'to-think-with-2', quote: '', before: '', after: '', sections: [{ text: 'Gears', slug: 'gears', level: 1 }, { text: 'To think with', slug: 'to-think-with', level: 2 }, { text: 'To think with', slug: 'to-think-with-2', level: 2 }] } }));
  await looks(o); await until(() => shown.length);
  const id = idOf(`hub ${GEARS}`), [[page]] = [[...o.store.things.values()].map((x) => x.id)];
  assert.ok(id && page);
  assert.deepEqual(shown, [{ at: `t:${page}`, on: { slug: 'to-think-with-2', heading: 'To think with' } }]);
  assert.match((await o.taker.text(o.store.things.get(page)!)).text, /<h2[^>]*>To think with<\/h2>/);
  write(o, `t:${page}`, ['firstline', 'from another computer', { at: { slug: 'to-think-with-2', heading: 'To think with' } }]);
  await looks(o);
  const { notes } = JSON.parse(readFileSync(join(home, o.sent.notes.own), 'utf8')) as File;
  assert.deepEqual(notes.map((n) => [n.doc, n.slug, n.text]), [[GEARS, 'to-think-with-2', 'from another computer']]);
});

test('of a document that is locked there nothing is said, and all of it is said again when it is opened', async () => {
  const t = await both(), { o, file } = t, lock = (locks: object): void => { writeFileSync(join(t.ws, 'hub.json'), JSON.stringify({ locks })); };
  write(o, t.page[GEARS], ['firstline', 'on the gears'], ['secondline', `like [[${t.page[POND]}]]`]); write(o, t.page[POND], ['pondline01', 'on the pond', { at: null }]);
  await settled(t);
  assert.deepEqual(file().notes.map((n) => n.text), ['on the gears\n\nlike [Still water](Books/pond.md)', 'on the pond']);
  lock({ [POND]: LOCK }); o.sent.notes.again();
  await looks(o);
  assert.deepEqual([file().notes.map((n) => n.text), file().removed], [['on the gears\n\nlike Locked in the hub'], []], 'nor is it said to be taken away');
  assert.ok(!JSON.stringify(file()).includes('pond'));
  lock({}); o.sent.notes.again();
  await settled(t);
  assert.equal(file().notes.length, 2);
});

test('of two computers that have the same lines one says each note, and what a computer that is shut has said gives way', async () => {
  const a = await both(), { ws, hub } = a, far = place(), b = await both({ who: 'linux-bbbbbb', ws, home: far }), carry = async (from: Both, to: Both): Promise<void> => { await from.o.store.flush(); mkdirSync(join(to.home, 'log'), { recursive: true }); for (const f of readdirSync(join(from.home, 'log')).filter((n) => n.startsWith(from.o.settings.now.who))) writeFileSync(join(to.home, 'log', f), readFileSync(join(from.home, 'log', f))); await to.o.store.look(); };
  const said = (): string[][] => hub.files.map((f) => f.notes.map((n) => `${n.id} ${n.text}`));
  write(a.o, a.page[GEARS], ['firstline', 'one'], ['otherplace', 'two', { at: { ...THINK, slug: 'gears', heading: 'Gears', block: 'b0' } }]);
  await settled(a); await carry(a, b); await looks(b.o);
  assert.deepEqual(said(), [['firstline one', 'otherplace two'], []], 'the other has nothing to add');
  b.o.store.change([['line', 'firstline', { words: 'one, mended elsewhere' }]]);
  await looks(b.o); await carry(b, a); await settled(a); await looks(b.o); await looks(a.o);
  assert.deepEqual([hub.notes.get('firstline')!.text, said().flat().sort()], ['one, mended elsewhere', ['firstline one, mended elsewhere', 'otherplace two']]);
  // It says one more thing, and is shut.
  b.o.store.change([['line', 'firstline', { words: 'one, mended twice' }]]);
  await looks(b.o); await carry(b, a);
  b.o.close();
  const file = join(a.home, b.o.sent.notes.own);
  assert.match(readFileSync(file, 'utf8'), /mended twice/);
  utimesSync(file, Date.now() / 1000 - 300, Date.now() / 1000 - 300);
  await settled(a);
  assert.ok(existsSync(file), 'as long as what it says is so, it stays');
  a.o.store.change([['line', 'firstline', { words: 'one, mended here' }]]);
  await settled(a);
  assert.deepEqual([existsSync(file), hub.notes.get('firstline')!.text, hub.notes.size], [false, 'one, mended here', 2], 'of a note that is in two files the hub takes the one it comes to first');
});

test('kept apart, nothing is written for the hub and nothing of it is taken in', async () => {
  const t = await both(), { o, hub, lines } = t;
  await settled(t);
  o.settings.set({ shares: false });
  write(o, t.page[GEARS], ['firstline', 'mine alone']);
  await looks(o);
  assert.deepEqual(t.file().notes, []);
  hub.now = { at: iso(Date.now()), doc: GEARS, heading: 'Gears', slug: 'gears', sections: [] }; hub.pass();
  o.sent.notes.onNow = () => assert.fail('nothing opens');
  await looks(o);
  o.settings.set({ shares: true }); o.sent.again(); o.sent.notes.onNow = () => {};
  await settled(t);
  assert.deepEqual([hub.notes.get('firstline')?.text, lines()], ['mine alone', ['mine alone']]);
});

test('any program could have written those files: only what may be in them is taken', () => {
  const good = { id: 'goodname01', at: iso(1000), edited: iso(2000), doc: 'a.html', text: 'words' };
  assert.equal(notesIn('{'), null); assert.equal(notesIn('[]'), null); assert.equal(notesIn(JSON.stringify({ format: 'outline-hub/1' })), null); assert.equal(hubIn('null'), null);
  const all = notesIn(JSON.stringify({ format: 'outline-notes/1', notes: [good, { ...good, text: 'the same name again' }, { ...good, id: '../../etc' }, { ...good, id: 'nodate0001', edited: 'soon' }, { ...good, id: 'nowords001', text: '' }, { ...good, id: 'odd0000001', text: 'a\0b', heading: ['x'], quote: 5, lines: ['fine', '<b>', 7] }, null, 'x'], removed: [{ id: 'goodname02', at: iso(3000) }, { id: 'x', at: iso(1) }, 4], seen: 'never' }))!;
  assert.deepEqual([[...all.notes.values()].map((n) => [n.id, n.text, n.heading, n.quote, n.lines]), [...all.removed], all.seen], [[['goodname01', 'words', '', '', []], ['odd0000001', 'ab', '', '', ['fine']]], [['goodname02', { at: 3000, on: '' }]], 0]);
  const hub = hubIn(JSON.stringify({ format: 'outline-hub/1', now: { at: iso(5000), doc: '../out.html' }, notes: [{ id: 'goodname01', state: 'section', of: iso(2000), text: 'no time, so not said' }, { id: 'goodname02', state: 'words', of: iso(1), edited: iso(4000), text: 'later' }] }))!;
  assert.deepEqual([hub.now, [...hub.notes]], [null, [['goodname01', { state: 'section', of: 2000, edited: 0, text: null }], ['goodname02', { state: 'words', of: 1, edited: 4000, text: 'later' }]]], 'a document outside the folder is none');
});

test('what WIRE.md shows of both files is what is read, and what is written', async () => {
  const [ours, theirs] = [...readFileSync(join(import.meta.dirname, '..', 'WIRE.md'), 'utf8').split('## Notes on the same document')[1].matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]), t = await both();
  const { notes, removed, seen } = notesIn(ours)!, hub = hubIn(theirs)!;
  assert.deepEqual([[...notes.keys()], [...removed.keys()], seen], [['firstline1'], ['secondline'], hub.now!.at]);
  assert.deepEqual([hub.now!.sections, hub.notes.get('firstline1')], [[{ text: 'Gears', slug: 'gears', level: 1 }], { state: 'section', of: notes.get('firstline1')!.edited, edited: 0, text: null }]);
  write(t.o, t.page[GEARS], ['firstline1', 'What the **hand** has turned'], ['underline1', 'and the foot', { up: 'firstline1', look: 'li', at: null }], ['secondline', 'gone', { at: { ...THINK, exact: 'one', w: 1 } }]);
  await settled(t); t.o.store.change([['line', 'secondline', { gone: Date.now() }]]); await settled(t);
  const { lines: _l, thing: _t, spot: _s, ...said } = t.file().notes[0] as Told & { thing: string; spot: string }, shown = JSON.parse(ours) as File;
  assert.deepEqual([Object.keys(t.file()), Object.keys(said), { ...said, at: '', edited: '' }], [Object.keys(shown), Object.keys(shown.notes[0]), { ...shown.notes[0], at: '', edited: '' }]);
});

/** The file of the first Outline, as that writes it: it knows nothing of ours. */
class First {
  notes: Told[] = [];
  removed: { id: string; at: string }[] = [];
  private file: string;
  private at = Date.now() - 86_400_000;
  constructor({ ws }: { ws: string }, name = 'outline-mac-1a2b3c.json') { this.file = join(ws, 'Shared', 'Outline', name); }
  write(): void { writeFileSync(this.file, JSON.stringify({ format: 'outline-notes/1', app: 'Outline', name: 'Outline on a Mac', writer: '1a2b3c4d5e6f1a2b3c4d5e6f', at: iso(Date.now()), notes: this.notes, removed: this.removed, seen: '' }, null, 1)); }
  add(id: string, text: string, more: Partial<Told> = {}): this { const at = iso(this.at += 60_000); this.notes.push({ id: id.padEnd(24, '0'), at, edited: at, kind: 'note', page: 'gears.html', doc: GEARS, title: 'Gears', heading: 'To think with', slug: 'to-think-with', quote: '', before: '', after: '', text, ...more } as unknown as Told); this.write(); return this; }
  says(id: string, text: string, at = Date.now()): void { Object.assign(this.notes.find((n) => n.id.startsWith(id))!, { text, edited: iso(at) }); this.write(); }
  gone(id: string, at = Date.now()): void { this.notes = this.notes.filter((n) => !n.id.startsWith(id)); this.removed.push({ id: id.padEnd(24, '0'), at: iso(at) }); this.write(); }
}
const tick = (): void => { for (const t = Date.now(); Date.now() === t;); };

test('what was written in the first Outline is here, line by line, at the same place and under the names it has there', async () => {
  const t = await both(), { o, hub, file, page } = t, first = new First(t);
  mkdirSync(join(t.home, 'pictures'));
  writeFileSync(join(t.home, 'pictures', '2026-12-24-101500-a1b2c3.png'), PNG);
  first.add('aaaa', 'Which hand?\n\n- the left\n  - of whom?').add('bbbb', 'Both.', { quote: 'the head', before: 'hasturned,', after: 'canuse.' })
    .add('cccc', '[Ports, explained \\[a page\\]](https://ports.localhost/a%28b%29)\n\n![picture](Shared/Outline/pictures/2026-12-24-101500-a1b2c3.png)', { heading: 'Gears', slug: '' })
    // Of a page of a gauntlet's own it knows only what its file is called.
    .add('dddd', 'Rings of what?', { page: 'pond.md', doc: '', title: 'Still water', heading: 'Still water', slug: '' });
  const [a, b, c, d] = first.notes.map((n) => n.id);
  hub.pass();
  assert.ok(await settled(t) > 0);
  assert.deepEqual(t.lines(), ['Which hand?', 'li:the left', '>li:of whom?', 'Both.', '[Ports, explained \\[a page\\]](https://ports.localhost/a%28b%29)', '']);
  const all = o.store.page(page[GEARS]).map(({ line: l }) => l), [one, , , two, three, four] = all;
  assert.deepEqual([one, two, three].map((l) => l.id), [a, b, c]);
  assert.deepEqual([one.at, two.at], [{ slug: 'to-think-with', heading: 'To think with' }, { slug: 'to-think-with', heading: 'To think with', exact: 'the head', before: 'hasturned,', after: 'canuse.', w: 1 }]);
  assert.deepEqual([one.made, two.made, three.at!.slug], [Date.parse(first.notes[0].at), Date.parse(first.notes[1].at), 'gears']);
  assert.equal(o.store.things.get(four.things[0])?.kind, 'picture');
  assert.deepEqual(o.store.page(page[POND]).map(({ line: l }) => [l.id, l.words, l.at?.slug]), [[d, 'Rings of what?', 'still-water']]);
  // It is one note there, and the first Outline is who says it.
  assert.deepEqual([[...hub.notes.keys()].sort(), file().notes, file().removed], [[a, b, c], [], []]);
  assert.deepEqual(o.sent.notes.counts, { ...NONE, there: 3, away: 1, over: 4 });
  // What was changed there, and what was written there since.
  tick(); first.says('aaaa', 'Which hand?\n\n- the left\n  - of whom?\n- or the right'); first.add('eeee', 'And the foot?');
  await settled(t);
  assert.deepEqual(t.lines(), ['Which hand?', 'li:the left', '>li:of whom?', 'li:or the right', 'Both.', '[Ports, explained \\[a page\\]](https://ports.localhost/a%28b%29)', '', 'And the foot?']);
  assert.deepEqual(file().notes, []);
  // Started again, it knows all of them, and nothing comes twice.
  o.close();
  const again = await both({ ws: t.ws, who: 'linux-aaaaaa' }), said = readFileSync(join(t.home, again.o.sent.notes.own), 'utf8');
  await settled(again);
  assert.deepEqual([again.lines().length, readFileSync(join(t.home, again.o.sent.notes.own), 'utf8') === said], [8, true]);
});

test('changed on both sides, a note of the first Outline has both changes in it; taken away on one, it is gone on the other', async () => {
  const t = await both(), { o, hub, file, page } = t, first = new First(t), { store: s } = o;
  first.add('aaaa', 'One wheel.\n\nTwo wheels.').add('bbbb', 'Which of them?', { quote: 'the head' }).add('cccc', 'All.').add('dddd', 'None.');
  const [a, b, c, d] = first.notes.map((n) => n.id);
  await settled(t);
  s.change(changed(s, s.page(page[GEARS])[1].line.id, { words: 'Two wheels and a belt.' }));
  await settled(t);
  assert.deepEqual([file().notes.map((n) => [n.id, n.text]), hub.notes.get(a)?.text], [[[a, 'One wheel.\n\nTwo wheels and a belt.']], 'One wheel.\n\nTwo wheels and a belt.']);
  // The first one never heard of that: it goes on from what it has.
  tick(); first.says('aaaa', 'One large wheel.\n\nTwo wheels.');
  await settled(t);
  assert.deepEqual(t.lines().slice(0, 2), ['One large wheel.', 'Two wheels and a belt.']);
  assert.equal(hub.notes.get(a)?.text, 'One large wheel.\n\nTwo wheels and a belt.');
  // Sent again there, nothing is new; what was said here is still what counts.
  tick(); first.says('aaaa', 'One large wheel.\n\nTwo wheels.');
  await settled(t);
  assert.deepEqual([t.lines()[1], hub.notes.get(a)?.text], ['Two wheels and a belt.', 'One large wheel.\n\nTwo wheels and a belt.']);
  // Taken away there; here; in the hub.
  first.gone('bbbb'); s.change([['line', c, { gone: Date.now() }]]); hub.notes.delete(d);
  await settled(t);
  assert.deepEqual([t.lines(), [...hub.notes.keys()], file().removed.map((r) => r.id).sort()], [['One large wheel.', 'Two wheels and a belt.'], [a], [c, d]]);
  // It is written on again there: it is wanted.
  tick(); first.says('cccc', 'All of them.');
  await settled(t);
  assert.deepEqual([t.lines().at(-1), hub.notes.get(c)?.text, file().removed.map((r) => r.id)], ['All of them.', 'All of them.', [d]]);
  // Brought back here after it was taken away there, it is a note of our own.
  s.change([['line', b, { gone: 0 }]]);
  await settled(t);
  const own = file().notes.find((n) => n.text === 'Which of them?');
  assert.ok(own && own.id !== b);
  assert.equal(hub.notes.get(own.id)?.text, 'Which of them?');
});

test('of a note on a document that is locked, or not known here, nothing comes, and it comes later when that is over', async () => {
  const t = await both(), { o } = t, first = new First(t);
  const lock = (locks: object): void => { writeFileSync(join(t.ws, 'hub.json'), JSON.stringify({ locks })); };
  lock({ [POND]: LOCK });
  first.add('aaaa', 'Seen.').add('bbbb', 'Not seen.', { page: 'pond.md', doc: POND, title: 'Still water', heading: 'Still water', slug: 'still-water' }).add('cccc', 'Where?', { page: 'elsewhere.html', doc: '', title: 'Elsewhere', heading: 'Far', slug: '' }).add('dddd', 'On words that only the hub has.', { page: 'far.html', doc: 'Books/far.html', title: 'Far away', heading: 'Farther', slug: 'farther', quote: 'over there' });
  // One whose time has not come: the clock it was written by is wrong.
  first.add('eeee', 'Too early.', { edited: iso(Date.now() + 3_600_000) });
  await settled(t);
  assert.deepEqual([t.lines(), o.store.page(t.page[POND]).length, o.sent.notes.counts.nowhere], [['Seen.'], 0, 1]);
  assert.ok(!readFileSync(join(t.home, o.sent.notes.own), 'utf8').includes('bbbb'));
  // A document that is only elsewhere has its place all the same: as the other one says it.
  const far = [...o.store.things.values()].find((x) => x.url === 'hub:Books/far.html')!;
  assert.deepEqual([far.title, o.store.page(`t:${far.id}`).map(({ line: l }) => [l.words, l.at])], ['Far away', [['On words that only the hub has.', { slug: 'farther', heading: 'Farther', exact: 'over there', before: '', after: '', w: 1 }]]]);
  lock({}); o.sent.notes.again();
  await settled(t);
  assert.deepEqual(o.store.page(t.page[POND]).map(({ line: l }) => l.words), ['Not seen.']);
});

test('two computers that read the same file of the first Outline make the same lines of it', async () => {
  const t = await both(), first = new First(t);
  first.add('aaaa', 'One.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- two\n  - three').add('bbbb', 'Four.');
  await settled(t);
  const other = await both({ ws: t.ws, home: place(), who: 'mac-bbbbbb' });
  await settled(other);
  const rows = (o: Outline): unknown => o.store.page(t.page[GEARS]).map(({ line: l, depth }) => [l.id, l.pos, l.words, l.things, l.made, depth, (['words', 'pos', 'at', 'gone'] as const).map((f) => o.store.stamp('line', l.id, f))]);
  assert.equal(t.lines().length, 5);
  assert.deepEqual(rows(other.o), rows(t.o));
});

test('with both open it goes by itself, a moment after the last letter', async () => {
  const t = await both({ follow: true }), { o, hub } = t, beat = setInterval(() => hub.pass(), 25);
  try {
    write(o, t.page[GEARS], ['firstline', 'typed here']);
    await until(() => hub.notes.get('firstline')?.text === 'typed here', 'the note there');
    hub.says('firstline', 'typed here, and there');
    await until(() => t.lines()[0] === 'typed here, and there', 'its words here');
    // Once the hub has read that it is known here: until then, it would take it for a later one of ours.
    await until(() => t.file().notes[0]?.text === 'typed here, and there'); hub.pass();
    hub.notes.delete('firstline');
    await until(() => !t.lines().length, 'gone here');
  } finally { clearInterval(beat); }
});

const WORDS = 'gear wheel tooth clutch axle spin turn slow fast pond stone water'.split(' '), some = (r: Dice): string => Array.from({ length: 1 + r.int(4) }, () => r.of(WORDS)).join(' ');
const SPOTS: Spot[] = [THINK, { ...THINK, block: 'b3', exact: 'Two of them, one large and one small.' }, { block: 'b5', slug: 'to-think-with-2', heading: 'To think with', exact: 'Said twice.' }];
let nth = 0;
function doesHere(r: Dice, o: Outline, page: string): void {
  const s = o.store, rows = s.page(page), id = `rnd${String(++nth).padStart(8, '0')}`, end = String.fromCharCode(98 + rows.length % 24) + id.slice(-3), l = rows.length ? r.of(rows).line : null;
  if (!l || r.is(.3)) { const at = r.of(SPOTS); s.change([['line', id, { page, up: '', pos: end, words: some(r), at: r.is(.2) ? { ...at, exact: at.exact!.split(' ').slice(0, 2).join(' '), w: 1 } : at, made: Date.now() }]]); return; }
  switch (r.int(6)) {
    case 0: s.change([['line', id, { page, up: l.id, pos: end, look: r.of(['', 'li']), words: some(r), at: null, made: Date.now() }]]); break;
    case 1: s.change([['line', l.id, { gone: Date.now() }]]); break;
    case 2: s.change([['line', l.id, { look: r.of(['', 'li', 'todo', 'quote']) }]]); break;
    case 3: s.change([['line', l.id, { at: l.up ? null : r.of(SPOTS) }]]); break;
    default: s.change(changed(s, l.id, { words: r.is(.4) ? some(r) : `${l.words} ${r.of(WORDS)}`.trim() }));
  }
}
function doesThere(r: Dice, hub: Hub): void {
  if (!hub.notes.size) return;
  const [id, n] = r.of([...hub.notes]), all = n.text ? n.text.split('\n\n') : [];
  switch (r.int(6)) {
    case 0: hub.notes.delete(id); break;
    case 1: all.splice(r.int(all.length + 1), 0, some(r)); hub.says(id, all.join('\n\n')); break;
    case 2: all.splice(r.int(all.length + 1), 1); hub.says(id, all.join('\n\n')); break;
    case 3: hub.says(id, `${n.text}\n\n- ${some(r)}\n    - ${some(r)}`.trim()); break;
    default: hub.says(id, `${n.text} ${some(r)}`.trim());
  }
}
test('whatever is done on both sides at once, both come to the same, and are quiet then', { timeout: 60_000 }, async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = dice(seed), t = await both(), { o, hub } = t, page = t.page[GEARS];
    for (let i = 0; i < 5; i++) doesHere(r, o, page);
    await settled(t);
    for (let round = 0; round < 8; round++) {
      for (let k = 1 + r.int(4); k; k--) { if (r.is(.5)) doesHere(r, o, page); else { doesThere(r, hub); if (r.is(.4)) hub.pass(); } for (const now = Date.now(); Date.now() === now;); }
      const n = await settled(t), why = `seed ${seed}, round ${round}`, solid = (s: string): string => s.replace(/\s+/g, ' ');
      assert.ok(n > 0, `never quiet, ${why}`); assert.equal(o.sent.notes.failed, '', why);
      // One that was changed there after it was taken away here is the hub's own by now.
      const own = new Set(t.file().removed.map((x) => x.id)), theirs = new Map([...hub.notes].filter(([id]) => !own.has(id)).map(([id, x]) => [id, `${x.slug} ${x.quote} ${solid(x.text)}`]));
      assert.deepEqual([...theirs].sort(), t.file().notes.map((x) => [x.id, `${x.slug} ${x.quote} ${solid(x.text)}`]).sort(), why);
    }
    o.close();
  }
});
