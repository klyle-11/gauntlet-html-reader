// The line to an extension of a browser that was let in: what it can say and what it hears, in which order things land,
// and what becomes of them when Outline is closed or the extension was let go. A real browser is in extension.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, test } from 'node:test';
import { connect } from '../core/answers.ts';
import { extensions, SAID, starter, tellBrowsers } from '../core/browsers.ts';
import { addDays, dayOf, hueOf } from '../core/bits.ts';
import { extensionIn, HOST, MENU, nameOnWire } from '../core/extension.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { asked, fitted, framed, messages, relay } from '../core/relay.ts';

const ID = 'abcdefghijklmnopabcdefghijklmnop', FOX = 'clip@essays.localhost', PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const dirs: string[] = [], open: (() => void)[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'relay-')); dirs.push(d); return d; };
after(() => { for (const f of open) f(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const until = async <T>(is: () => T, what: string): Promise<NonNullable<T>> => { for (const t = Date.now(); ;) { const r = is(); if (r) return r; if (Date.now() - t > 4000) throw new Error(`it did not happen: ${what}`); await new Promise((r) => setTimeout(r, 5)); } };

/** A computer: Outline on it, open or closed, and a browser that starts the small program for an extension. */
function computer(): { dir: string; own: string; home: string; wire: string; start(): Outline; lets(id: string, on?: boolean): Promise<any>; let(): Promise<any>; carried(what: object): Promise<any>; browser(id?: string): { ask(...all: any[]): Promise<any[]>; tell(...all: any[]): void; got: any[]; shut(): Promise<void> } } {
  const dir = place(), at = (n: string): string => join(dir, n);
  let set: ReturnType<typeof extensions> | null = null, wired: ReturnType<typeof connect> | null = null;
  process.env.WIRE_DIR = at('wire');
  return { dir, own: at('own'), home: at('outline'), wire: at('wire'),
    start: () => { process.env.WIRE_DIR = at('wire'); const o = new Outline(at('outline'), new Settings(at('own'))); wired = connect(o, [], { dir: at('wire'), again: 50 }); set = extensions(o, '/where/outline/start.mjs', { home: at('person'), system: 'linux', env: {} }); open.push(() => o.close()); return o; },
    lets: async (id, on) => (await set!('/api/extensions', new Request('http://x', { method: 'POST', body: JSON.stringify({ id, on }) }), new URL('http://x')))!.json(),
    /** What the settings show of those that are let in. */
    let: async () => (await set!('/api/extensions', new Request('http://x'), new URL('http://x')))!.json(),
    /** What a window asks when something lands in it: what an app said it is. */
    carried: async (what) => (await wired!('/api/carried', new Request('http://x', { method: 'POST', body: JSON.stringify(what) }), new URL('http://x')))!.json(),
    browser: (id = ID) => {
      const input = new PassThrough(), output = new PassThrough(), got: any[] = [], done = relay(['/manifest.json', `chrome-extension://${id}/`], input, output, at('wire'), at('own'));
      void (async () => { for await (const m of messages(output)) got.push(m); })();
      let n = 0;
      const shut = async (): Promise<void> => { input.end(); await done; };
      open.push(() => input.end());
      return { got, shut, tell: (...all) => { for (const m of all) input.write(framed(m)); }, ask: async (...all) => { const ns = all.map(() => ++n); all.forEach((m, i) => input.write(framed({ ...m, n: ns[i] }))); return Promise.all(ns.map((k) => until(() => got.find((g) => g.n === k), `an answer to ${JSON.stringify(all[ns.indexOf(k)]).slice(0, 80)}`).then(({ n: _, ...r }) => r))); } };
    } };
}
const says = (o: Outline, page: string): string[] => o.store.page(page).map(({ line: l, depth }) => '>'.repeat(depth) + o.plain(l.words) + l.things.map((t) => `<${o.store.things.get(t)!.kind}>`).join(''));
/** An Outline that is on the wire, with one extension let in. */
async function ready(): Promise<ReturnType<typeof computer> & { o: Outline }> { const c = computer(), o = c.start(); await until(() => existsSync(join(c.wire, 'outline.sock')) && existsSync(join(c.wire, 'outline.json')), 'Outline is on the wire'); await c.lets(ID, true); return { ...c, o }; }

test('what one wrote never reaches it, nor where anything is kept; what was kept from a page does', async () => {
  const { o, dir, browser } = await ready(), b = browser(), url = 'https://essays.localhost/gears';
  writeFileSync(join(dir, 'mine.png'), Buffer.from(PNG, 'base64'));
  const { page } = await o.put({ to: 'Gears', md: '# How they think\n\na secret of mine\n\n# Questions' });
  await o.put({ to: 'Gears', quote: 'the hand turns', from: { url, title: 'How gears think' }, spot: { exact: 'the hand turns', heading: 'Hands', slug: 'hands' }, text: 'my own thought about it' });
  await o.put({ to: `t:${[...o.store.things.values()].find((t) => t.kind === 'page')!.id}`, text: 'written in its margin' });
  await o.put({ to: 'Gears', file: join(dir, 'mine.png'), title: 'Drawn by me' });
  const [read, places, ...no] = await b.ask({ do: 'read', at: url, as: 'md' }, { do: 'places' }, { do: 'read', at: 'Gears' }, { do: 'read', at: page }, { do: 'read' }, { do: 'read', at: 'here' }, { do: 'find', q: 'secret' }, { do: 'follow', what: 'open' }, { do: 'constructor' }, { do: 'put', file: join(dir, 'mine.png') }, { do: 'put', url: 'file:///etc/passwd' }, { do: 'put', quote: 'x', from: { url: 'javascript:1' } }, { do: 'put', src: '/etc/passwd', text: 'x' }, { do: 'change', at: `n:${o.store.page(page)[1].line.id}`, text: 'theirs' }, { do: 'take back', at: page });
  assert.deepEqual([read.thing.title, read.thing.url, read.pieces.length, read.pieces[0].text, read.pieces[0].spot.slug, read.pieces[0].in], ['How gears think', url, 1, 'the hand turns', 'hands', [{ at: `n:${o.store.page(page)[3].line.id}`, page, name: 'Gears' }]]);
  assert.deepEqual(places.places.map((p: any) => [p.name, p.heads?.map((h: any) => h.name)]), [['Saved for later', undefined], ['Gears', ['How they think', 'Questions']]]);
  assert.deepEqual(places.places.map((p: any) => p.later), [true, undefined], 'and it says which of them is “Saved for later”');
  assert.deepEqual(no.map((r) => Object.keys(r)), no.map(() => ['error']));
  const all = JSON.stringify(b.got);
  for (const mine of ['secret of mine', 'my own thought', 'written in its margin', dir, 'Drawn by me']) assert.equal(all.includes(mine), false, mine);
});

test('what it sends says all that such a thing can say', async () => {
  const { o, browser } = await ready(), b = browser();
  await b.ask({ name: '  Clip \n in Chromium ' });
  const [mark, pic, post, words] = await b.ask(
    { do: 'put', to: 'Gears', id: 'mark-0001', quote: 'the hand turns', from: { url: 'https://essays.localhost/gears', title: 'How gears think', cookie: 'x' }, spot: { exact: 'the hand turns', before: 'as ', after: ', so', slug: 'hands' }, text: 'so', tint: '#CFE0F5', about: 'Question' },
    { do: 'put', to: 'Gears', data: PNG, name: 'pond.png', title: 'A pond', about: 'at noon', src: 'https://pictures.localhost/pond.png', from: { url: 'https://essays.localhost/ponds' } },
    { do: 'put', to: 'Gears', url: 'https://social.localhost/p/1', data: PNG, title: 'A post', by: 'someone', about: 'what it says of itself', kind: 'page' },
    { do: 'put', to: 'Gears', text: 'one\n- two', secret: 1 });
  const t = (r: any): any => o.store.things.get(r.thing.slice(2));
  assert.deepEqual([t(mark).kind, t(mark).words, t(mark).spot.slug, t(mark).via, o.store.things.get(t(mark).of)!.title], ['piece', 'the hand turns', 'hands', 'Clip in Chromium', 'How gears think']);
  assert.deepEqual([t(mark).tint, t(mark).about], [['#cfe0f5'], 'Question'], 'in the colour it was marked in there');
  await until(() => t(pic).file, 'the picture is a file');
  assert.deepEqual([t(pic).kind, t(pic).title, t(pic).about, t(pic).src, t(pic).url], ['picture', 'A pond', 'at noon', 'https://pictures.localhost/pond.png', 'https://essays.localhost/ponds']);
  // Of a page, the picture is what that looks like.
  assert.deepEqual([t(post).kind, t(post).url, t(post).by, t(post).about, existsSync(join(o.home, '.small', `${t(post).id}.jpg`)) || readdirSync(o.home, { recursive: true }).some((f) => String(f).includes(t(post).id))], ['page', 'https://social.localhost/p/1', 'someone', 'what it says of itself', true]);
  assert.deepEqual(says(o, words.page), ['so<piece>', '<picture>', '<page>', 'one', 'two'], 'words by themselves are read for their lines');
});

test('a place chosen in the browser is where the next goes, whichever extension sends it, until the pencil is put down elsewhere', async () => {
  const { o, browser, lets } = await ready(), a = browser(), other = 'ponmlkjihgfedcbaponmlkjihgfedcba', b = browser((await lets(other, true), other));
  const { page: gears } = await o.put({ to: 'Gears', md: '# How they think\n\n# Questions' }), { page: toys } = await o.put({ to: 'Toys', text: 'a top' }), under = `n:${o.heads(gears)[0].id}`;
  o.pencil!.went(toys, '');
  const place = async (x: typeof a): Promise<string[]> => { const [{ here }] = await x.ask({ do: 'places' }); return [here.name, here.under].filter(Boolean); };
  assert.deepEqual([await place(a), await place(b)], [['Toys'], ['Toys']]);
  await a.ask({ do: 'put', to: gears, under, here: true, id: 'mark-0001', quote: 'the hand turns' });
  assert.deepEqual([await place(a), await place(b)], [['Gears', 'How they think'], ['Gears', 'How they think']]);
  await b.ask({ do: 'put', to: 'here', id: 'mark-0002', text: 'and so does the head' });
  assert.deepEqual(says(o, gears), ['How they think', '<piece>', 'and so does the head', 'Questions']);
  // Without a word of it, a thing sent elsewhere is only that.
  await a.ask({ do: 'put', to: toys, id: 'mark-0003', text: 'a yo-yo' });
  assert.deepEqual(await place(b), ['Gears', 'How they think']);
  o.pencil!.went(toys, '');
  assert.deepEqual(await place(a), ['Toys']);
});

test('it can ask what became of what it put there: where that stands now, and not what others put or what was taken away', async () => {
  const { o, browser } = await ready(), b = browser(), url = 'https://essays.localhost/gears', from = { url, title: 'How gears think' };
  const [one, two] = await b.ask({ do: 'put', to: 'Gears', id: 'mark-0001', quote: 'the hand turns', from }, { do: 'put', to: 'Gears', id: 'mark-0002', quote: 'the head follows', from }, { do: 'put', to: 'Gears', id: 'mark-0003', quote: 'a third', from });
  const { page: toys } = await o.put({ to: 'Toys', text: 'a top' });
  o.store.change([['line', two.at.slice(2), { page: toys }], ['line', 'smark-0003', { gone: Date.now() }]]);
  const [read, none] = await b.ask({ do: 'read', at: url, ids: ['mark-0001', 'mark-0002', 'mark-0003', 'mark-0004', '../x', 5, o.store.page(toys)[0].line.id] }, { do: 'read', at: 'https://essays.localhost/ponds', ids: ['mark-0001'] });
  assert.deepEqual(read.mine, [{ id: 'mark-0001', at: one.at, page: one.page, name: 'Gears' }, { id: 'mark-0002', at: two.at, page: toys, name: 'Toys' }]);
  assert.deepEqual([read.thing.title, read.pieces.length], ['How gears think', 3], 'and with it what is kept of the page');
  assert.deepEqual([none.mine.length, none.pieces, none.thing], [1, [], undefined], 'nothing is kept of that one yet');
});

test('a place is said as one would say it, and in the colour it has at the edge of the screen', async () => {
  const { o, browser } = await ready(), b = browser(), day = dayOf(Date.now());
  await o.put({ to: 'Gears', text: 'three to one' });
  o.store.change([['place', 'nameless01', { name: '', pos: 'zz', made: 1, tint: '#cfe0f5' }], ['line', 'first-line', { page: 'l:nameless01', words: 'Wheels that **turn** by themselves', pos: 'a', made: 1 }]]);
  o.pencil!.went(`d:${day}`, '');
  const [{ here, places }, put] = await b.ask({ do: 'places' }, { do: 'put', to: 'here', text: 'so' });
  assert.deepEqual([here, put.name], [{ at: `d:${day}`, name: 'Saved for later', later: true }, 'Saved for later']);
  assert.deepEqual(places.map((p: any) => [p.name, p.hue]).sort(), [['Gears', hueOf(o.library('Gears')!)], ['Saved for later', undefined], ['Wheels that turn by themselves', hueOf({ id: 'nameless01', tint: '#cfe0f5' })]].sort());
  assert.deepEqual([hueOf({ id: '', tint: '#ff0000' }), hueOf({ id: '', tint: '#cfe0f5' }), hueOf({ id: 'gears00001', tint: '' }), hueOf({ id: 'toys000001', tint: '' })], [29, 254, 52, 155]);
});

test('it lies in the order it was sent, whatever takes longer; changed and taken back by its own name', async () => {
  const { o, browser } = await ready(), b = browser(), all = Array.from({ length: 30 }, (_, i) => (i % 3 ? { do: 'put', to: 'Gears', id: `item-${1000 + i}`, text: `${i}` } : { do: 'put', to: 'Gears', html: `<p>${i}</p><p><img src="data:image/png;base64,${PNG}"></p>`, id: `item-${1000 + i}` }));
  const r = await b.ask(...all, { do: 'change', id: 'item-1001', text: 'changed' }, { do: 'take back', id: 'item-1002' }, { do: 'change', id: 'item-1004', done: true });
  assert.deepEqual(r.slice(-3), [{ at: 'n:sitem-1001' }, {}, { at: 'n:sitem-1004' }], 'nothing is heard but where');
  assert.deepEqual(says(o, r[0].page).filter((x) => x && !x.startsWith('<')), Array.from({ length: 30 }, (_, i) => (i === 1 ? 'changed' : String(i))).filter((x) => x !== '2'));
});

test('sent on the line and in a list as well, it is there once', async () => {
  const { o, home, browser } = await ready(), b = browser(), at = new Date().toISOString(), dir = join(home, 'Shared', 'Outline');
  const [r] = await b.ask({ do: 'put', to: 'Gears', id: '0c7e1f52-clip', text: 'sent twice', when: at });
  mkdirSync(dir, { recursive: true });
  const list = (id: string, text: string): void => writeFileSync(join(dir, 'sent-clip-1.json'), JSON.stringify({ format: 'outline-sent/1', app: 'clip', name: 'Clip', extension: `chrome-extension://${ID}/`, at, items: [{ id: '0c7e1f52-clip', at, outline: r.page.slice(2), name: 'Gears', kind: 'text', text: 'sent twice' }, { id, at, outline: r.page.slice(2), name: 'Gears', kind: 'text', text }] }));
  o.follow(); list('1c7e1f52-clip', 'by the list'); void (o.sent as any).glance(0);
  await until(() => says(o, r.page).includes('by the list'), 'the list was read');
  assert.deepEqual(says(o, r.page), ['sent twice', 'by the list']);
  // And the other way round. The list says whose it is, so it can be let in with one press.
  await b.ask({ do: 'put', to: 'Gears', id: '1c7e1f52-clip', text: 'by the list' });
  assert.deepEqual([says(o, r.page).length, o.sent.senders[0].extension], [2, ID]);
});

test('what it carries can say the name the line is to have, and what it is: it lands by the name “put” would give it', async () => {
  const { o, carried, browser } = await ready(), b = browser(), url = 'https://films.localhost/reel', page = 'https://films.localhost/';
  assert.deepEqual(asked({ do: 'carry', id: 'card-0007', kind: 'film', t: 12, end: 20, url, to: 'Gears', data: PNG, again: true }), { do: 'carry', id: 'card-0007', kind: 'film', t: 12, end: 20, url }, 'and nothing of where it would go');
  assert.deepEqual(await b.ask({ name: 'Clip' }, { do: 'carry', id: 'card-0007', kind: 'film', t: 12, end: 20, url, title: 'A reel', about: 'Said of it', by: '@maker', from: { url: page } }), [{ name: 'Outline' }, {}]);
  const { id, what, t, end, about, by, via, title } = await carried({ url });
  assert.deepEqual([id, what, t, end, about, by, via, title], ['scard-0007', 'film', 12, 20, 'Said of it', '@maker', 'Clip', 'A reel']);
  assert.equal(o.store.lines.has(id), false, 'nothing is put by it');
  // Put by the same name, it is that line; asked for by it, it is found.
  const [put] = await b.ask({ do: 'put', to: 'Gears', id: 'card-0007', url, title: 'A reel' }), [{ mine }] = await b.ask({ do: 'read', ids: ['card-0007'] });
  assert.deepEqual([put.at, mine.map((m: any) => [m.id, m.at])], [`n:${id}`, [['card-0007', `n:${id}`]]]);
  assert.deepEqual(await b.ask({ do: 'carry', id: 7, url }), [{ error: '“id” has to be words, whatever you call it by.' }]);
});

test('with Outline closed it sees what there was to choose from, and what it sends waits', async () => {
  const c = await ready(), { o, own, wire, home, browser } = c;
  await o.put({ to: 'Gears', md: '# How they think\n\na secret of mine' });
  await o.store.flush(); o.close();
  await until(() => !existsSync(join(wire, 'outline.sock')), 'it is closed');
  const b = browser(), [places, one, read, put, opens] = await b.ask({ do: 'places' }, { do: 'places', most: 1 }, { do: 'read', at: 'https://essays.localhost/gears' }, { do: 'put', to: 'Gears', text: 'while it was closed' }, { do: 'open', at: 'Gears' });
  assert.deepEqual([places.closed, places.places.map((p: any) => p.name), places.places[1].heads.map((h: any) => h.name), one.places.length], [true, ['Saved for later', 'Gears'], ['How they think'], 1]);
  assert.deepEqual([read, put, opens], [{ error: 'Outline is closed.' }, { waiting: true }, { waiting: true }]);
  assert.deepEqual(await b.ask({ do: 'carry', quote: 'the hand turns' }, { do: 'carry', url: 'file:///etc/passwd' }, { do: 'carry', data: PNG, file: '/etc/passwd', text: 'x' }), [{}, { error: 'An address has to be one on the web.' }, { error: 'An extension names no file on this computer. It sends what is in one as “data”.' }], 'there is nothing it could land in');
  assert.equal(readFileSync(join(own, MENU), 'utf8').includes('secret'), false);
  assert.equal(statSync(join(own, MENU)).mode & 0o77, 0, 'for this person alone');
  // A day later: what was today is not it any more, and nothing stands on the one that is.
  const left = JSON.parse(readFileSync(join(own, MENU), 'utf8')), day = dayOf(Date.now());
  writeFileSync(join(own, MENU), JSON.stringify({ places: left.places.map((p: any) => (p.at === `d:${day}` ? { ...p, at: `d:${addDays(day, -1)}`, heads: [{ at: 'n:x', name: 'Plans' }] } : p)) }));
  assert.deepEqual((await b.ask({ do: 'places' })).map((p) => [p.here, p.places[0]]), [[{ at: `d:${day}`, name: 'Saved for later', later: true }, { at: `d:${day}`, name: 'Saved for later', later: true }]]);
  await b.ask({ do: 'put', to: 'here', text: 'on the day it was sent' });
  assert.equal(JSON.parse(readFileSync(join(wire, 'outline.jsonl'), 'utf8').trim().split('\n').at(-1)!).to, `d:${day}`);
  const again = c.start();
  await until(() => says(again, `l:${again.library('Gears')!.id}`).includes('while it was closed'), 'it was taken in');
  assert.equal((await b.ask({ do: 'places' }))[0].closed, undefined, 'the same line goes on');
  assert.ok(existsSync(home));
});

test('let go, it is not heard any more: at once, and with what it left', async () => {
  const c = await ready(), { o, own, wire, lets, browser } = c, b = browser(), app = nameOnWire(ID);
  await b.ask({ name: 'Clip' }, { do: 'put', to: 'Gears', text: 'heard' });
  o.close(); await until(() => !existsSync(join(wire, 'outline.sock')), 'it is closed');
  assert.deepEqual(await b.ask({ do: 'put', to: 'Gears', text: 'left behind' }), [{ waiting: true }]);
  // Someone lets it go before Outline is opened again: that is written in the settings.
  const s = new Settings(own); s.set({ extensions: [] });
  assert.match((await b.ask({ do: 'places' }))[0].error, /was not let in/);
  const again = c.start(); await until(() => existsSync(join(wire, 'outline.sock')), 'it is open');
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(says(again, `l:${again.library('Gears')!.id}`), ['heard']);
  await lets(ID, true); assert.ok(existsSync(join(own, MENU))); assert.deepEqual((await b.ask({ name: 'Clip' }))[0], { name: 'Outline' });
  await c.lets(ID, false);
  assert.deepEqual([existsSync(join(own, MENU)), existsSync(join(own, 'browser')), existsSync(join(wire, `${app}.json`))], [false, false, false]);
});

test('a large file goes beside the line; a path in what it sends is not followed', async () => {
  const { o, dir, own, browser } = await ready(), b = browser(), big = Buffer.concat([Buffer.from(PNG, 'base64'), Buffer.alloc(9 << 20, 7)]);
  writeFileSync(join(dir, 'secret.png'), Buffer.from(PNG, 'base64'));
  const [r, html, long] = await b.ask({ do: 'put', to: 'Gears', data: big.toString('base64'), name: 'a/large\\one.png' }, { do: 'put', to: 'Gears', html: `<p>look</p><img src="file://${dir}/secret.png"><img src="${dir}/secret.png">`, md: undefined }, { do: 'put', text: 'x'.repeat(16 << 20) });
  const t = await until(() => { const x = o.store.things.get(r.thing.slice(2)); return x?.file ? x : null; }, 'it is a file here');
  assert.equal(statSync(o.taker.path(t)!).size, big.length);
  await until(() => !readdirSync(join(own, 'left')).length, 'it was taken from there');
  assert.equal([...o.store.things.values()].some((x) => x.kind === 'picture' && x.id !== t.id), false, JSON.stringify(html));
  assert.match(long.error, /more than fits/);
});

test('what a browser would not take is cut down to what it does', () => {
  const heads = Array.from({ length: 200 }, (_, i) => ({ at: `n:${i}`, name: 'x'.repeat(60) })), places = Array.from({ length: 2000 }, (_, i) => ({ at: `l:${i}`, name: `Outline ${i}`, heads })), size = (v: unknown): number => framed(v).length;
  const cut = fitted({ here: { at: 'd:1' }, places }) as any;
  assert.ok(size(cut) < 1 << 20); assert.deepEqual([cut.more, cut.places[0].heads.length, cut.places.at(-1).heads, cut.places.length], [true, 200, undefined, 2000]);
  const pieces = Array.from({ length: 900 }, (_, i) => ({ at: `t:${i}`, text: 'y'.repeat(4000) })), read = fitted({ at: 't:x', thing: {}, pieces, in: [] }) as any;
  assert.ok(size(read) < 1 << 20); assert.equal(read.pieces.at(-1).at, 't:899'); assert.ok(read.pieces.length > 200);
  assert.deepEqual(asked({ do: 'open', at: 'Gears', as: 'card', key: 'x', i: 'outline' }), { do: 'open', at: 'Gears', as: 'card' });
});

test('messages are put together again however they come, and nonsense is answered', async () => {
  const input = new PassThrough(), all = [{ a: 'ä'.repeat(500) }, { b: 2 }, { c: 'x'.repeat(70_000) }], bytes = Buffer.concat(all.map(framed)), got: unknown[] = [];
  const done = (async () => { for await (const m of messages(input)) got.push(m); })();
  for (let i = 0; i < bytes.length; i += 1777) input.write(bytes.subarray(i, i + 1777));
  const wrong = Buffer.from('{"a":'), head = Buffer.alloc(4); head.writeUInt32LE(wrong.length);
  input.write(head); input.write(wrong); input.end(framed({ d: 1 })); await done;
  assert.deepEqual(got, [...all, null, { d: 1 }]);
  const b = (await ready()).browser(); b.tell(null, [1], 'x', { do: 7 });
  await until(() => b.got.length === 4, 'each has an answer');
});

test('the browsers that are here are told, and only of those that are let in', async () => {
  const dir = place(), at = (...p: string[]): string => join(dir, ...p), mac = ['Library', 'Application Support'], how = { home: dir, system: 'darwin', env: {} }, read = (...p: string[]): any => JSON.parse(readFileSync(at(...p, 'NativeMessagingHosts', `${HOST}.json`), 'utf8'));
  for (const d of [['Google', 'Chrome'], ['Firefox'], ['Orion']]) mkdirSync(at(...mac, ...d), { recursive: true });
  assert.deepEqual(await tellBrowsers([ID, FOX], "/an app's/start.mjs", at('own'), how), { told: ['Google Chrome', 'Orion', 'Firefox'], failed: [] });
  assert.deepEqual([read(...mac, 'Google', 'Chrome').allowed_origins, read(...mac, 'Google', 'Chrome').allowed_extensions], [[`chrome-extension://${ID}/`], undefined]);
  assert.deepEqual([read(...mac, 'Mozilla').allowed_extensions, read(...mac, 'Mozilla').allowed_origins], [[FOX], undefined]);
  assert.deepEqual([read(...mac, 'Orion').allowed_extensions, read(...mac, 'Orion').allowed_origins.length], [[FOX], 1]);
  assert.equal(statSync(read(...mac, 'Mozilla').path).mode & 0o777, 0o700);
  assert.equal(existsSync(at(...mac, 'Chromium')), false, 'nothing is made for a browser that is not here');
  await tellBrowsers([FOX], '/x/start.mjs', at('own'), how);
  assert.equal(existsSync(at(...mac, 'Google', 'Chrome', 'NativeMessagingHosts', `${HOST}.json`)), false);
  await tellBrowsers([], '/x/start.mjs', at('own'), how);
  assert.deepEqual([existsSync(at('own', 'browser')), readdirSync(at(...mac, 'Mozilla', 'NativeMessagingHosts'))], [false, []]);
  // Whatever a folder is called, it stays one word for the shell.
  assert.match(starter("/an app's/$(x) `y`/start.mjs", '/own', {}, 'linux', '/bin/node'), /exec '\/bin\/node' '\/an app'\\''s\/\$\(x\) `y`\/start\.mjs' browser "\$@"/);
  assert.match(starter('C:\\100% mine\\start.mjs', 'C:\\own', {}, 'win32', 'C:\\node.exe'), /"C:\\100%% mine\\start\.mjs" browser %\*/);
  // What that program says when it cannot go on is kept beside it, each time anew: a browser shows it to nobody.
  assert.match(starter('/x/start.mjs', "/it's own", {}, 'linux', '/bin/node'), /browser "\$@" 2>'\/it'\\''s own\/browser\/said\.txt'\n$/);
  assert.match(starter('C:\\x\\start.mjs', 'C:\\100% own', {}, 'win32', 'C:\\node.exe'), /browser %\* 2>"C:\\100%% own\\browser\\said\.txt"\r\n$/);
  for (const [said, id] of [[`chrome-extension://${ID}/options.html`, ID], [` ${ID} `, ID], [FOX, FOX], ['{7B0f6a8e-1234-4abc-9def-0123456789ab}', '{7B0f6a8e-1234-4abc-9def-0123456789ab}'], ['Clip', ''], [ID.slice(1), ''], [`${ID}a`, ''], [7, '']] as const) assert.equal(extensionIn(said), id);
});

test('a browser whose folder cannot be written in does not keep the others from being told, and what the started program said is shown', { skip: process.platform === 'win32' }, async () => {
  const dir = place(), at = (...p: string[]): string => join(dir, ...p), mac = ['Library', 'Application Support'], how = { home: dir, system: 'darwin', env: {} }, hosts = 'NativeMessagingHosts';
  for (const d of [['Google', 'Chrome'], ['BraveSoftware', 'Brave-Browser'], ['Vivaldi']]) mkdirSync(at(...mac, ...d), { recursive: true });
  // Another program left something there that is no folder: nothing can be written in it.
  writeFileSync(at(...mac, 'Google', 'Chrome', hosts), '');
  const { told, failed } = await tellBrowsers([ID], '/x/start.mjs', at('own'), how);
  assert.deepEqual([told, failed.length], [['Brave', 'Vivaldi'], 1]);
  assert.match(failed[0], /^Google Chrome could not be told: /);
  for (const b of [['BraveSoftware', 'Brave-Browser'], ['Vivaldi']]) assert.deepEqual(JSON.parse(readFileSync(at(...mac, ...b, hosts, `${HOST}.json`), 'utf8')).allowed_origins, [`chrome-extension://${ID}/`]);
  // The settings say all of it: who was told, who could not be, and whether each extension was ever heard from.
  const c = computer(); c.start();
  mkdirSync(join(c.dir, 'person', '.config', 'chromium'), { recursive: true }); mkdirSync(join(c.dir, 'person', '.config', 'vivaldi'), { recursive: true }); writeFileSync(join(c.dir, 'person', '.config', 'chromium', hosts), '');
  const first = await c.lets(ID, true);
  assert.deepEqual([first.all, first.browsers, first.said], [[{ id: ID, name: '' }], ['Vivaldi'], '']);
  assert.match(first.failed, /^Chromium could not be told: /);
  await until(() => existsSync(join(c.wire, 'outline.sock')) && existsSync(join(c.wire, 'outline.json')), 'Outline is on the wire');
  assert.deepEqual(await c.browser().ask({ name: 'Clip' }), [{ name: 'Outline' }]);
  assert.deepEqual((await c.let()).all, [{ id: ID, name: 'Clip' }], 'it has connected, and is known by its name');
  // The program as a browser starts it, when it cannot run: what it said lies beside it, and the settings have it.
  const run = join(c.own, 'browser', 'outline'), broken = join(c.dir, 'gone.mjs');
  writeFileSync(broken, "console.error('Outline was moved from here.'); process.exit(1);");
  writeFileSync(run, starter(broken, c.own, {}, 'linux', process.execPath)); chmodSync(run, 0o700);
  assert.throws(() => execFileSync(run, [`chrome-extension://${ID}/`], { stdio: 'pipe' }));
  assert.equal(readFileSync(join(c.own, 'browser', SAID), 'utf8').trim(), 'Outline was moved from here.');
  assert.equal((await c.let()).said, 'Outline was moved from here.');
  // Started well the next time, nothing of it is left.
  writeFileSync(broken, ''); execFileSync(run, [`chrome-extension://${ID}/`], { stdio: 'pipe' });
  assert.equal((await c.let()).said, '');
});

test('an extension hears what of a passage was cut, with Outline open and while what it sent waits', async () => {
  const c = await ready(), b = c.browser(), long = { do: 'put', to: 'Gears', quote: 'the hand turns', quoteMd: 'x'.repeat(60_001), from: { url: 'https://essays.localhost/long' } };
  const [whole, cut] = await b.ask({ do: 'put', to: 'Gears', quote: 'short', quoteMd: '**short**', from: { url: 'https://essays.localhost/long' } }, long);
  assert.deepEqual([whole.cut, cut.cut, !!cut.at], [undefined, ['quoteMd'], true]);
  await c.o.store.flush(); c.o.close();
  await until(() => !existsSync(join(c.wire, 'outline.sock')), 'Outline is closed');
  const [later] = await b.ask({ ...long, quote: 'said while it was closed' });
  assert.deepEqual([later.waiting, later.cut], [true, ['quoteMd']]);
  await b.shut();
});
