// A page of the web is fetched when the person says "Keep a copy", and not because something from it was added: put over
// the wire, a quote with its source asks nothing of the site. The site here is a real one on this computer that counts
// what it is asked.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { connect } from '../core/answers.ts';
import { api } from '../core/api.ts';
import type { Ask, Got } from '../core/get.ts';
import { Settings, type Own } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { Wire, type Message } from '../core/wire.ts';

const PAGE = '<!doctype html><html><head><title>On mills</title><meta property="og:image" content="/mill.png"></head><body><article><h1>On mills</h1><p>A mill turns by the water that runs under it, and grinds what is brought.</p></article></body></html>';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const asked: string[] = [], dirs: string[] = [], open: { close(): void }[] = [];
/** The site: a page, its picture, and nothing at /gone. */
const site = http.createServer((req, res) => {
  asked.push(`${req.method} ${req.url}${req.headers.cookie || req.headers.referer ? ' told' : ''}`);
  if (req.url === '/gone') { res.writeHead(404).end(); return; }
  if (req.url === '/mill.png') { res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length }).end(PNG); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
});
before(() => new Promise<void>((done) => { site.listen(0, '127.0.0.1', done); }));
after(() => { for (const o of open) o.close(); site.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** The web, for Outline: whatever site it names is this one. Asked as Outline asks: with what it would send, and nothing else. */
const web = (address: string, a: Ask = {}): Promise<Got> => new Promise((done, fail) => {
  const u = new URL(address), { port } = site.address() as AddressInfo;
  http.get({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: { accept: a.accept ?? '*/*' } }, (res) => done({ url: address, status: res.statusCode!, type: String(res.headers['content-type'] ?? ''), size: Number(res.headers['content-length'] ?? 0), headers: res.headers, body: res, stop: () => res.destroy() })).on('error', fail);
});
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (is: () => boolean, what: string): Promise<void> => { for (let n = 0; n < 400 && !is(); n++) await wait(10); assert.ok(is(), what); };

function computer(own: Partial<Own> = {}): { o: Outline; said: string[]; ask: (path: string, post?: boolean, body?: object) => Promise<Record<string, unknown>>; sends: (m: Message) => Promise<Record<string, unknown>> } {
  const dir = mkdtempSync(join(tmpdir(), 'asks-')), settings = new Settings(join(dir, 'own')), said: string[] = [];
  settings.set(own);
  const o = new Outline(join(dir, 'home'), settings), wires = connect(o, [], { dir: join(dir, 'wire') }), answer = api(o, dir, [wires]), other = new Wire({ app: 'marginalia', name: 'Marginalia', takes: [] }, () => {}, join(dir, 'wire'));
  dirs.push(dir); open.push(o, other);
  o.taker.get = web; o.taker.pause = 1;
  // After api(), which tells the windows: here the test is the window.
  o.taker.onAsk = (id) => said.push(id);
  return {
    o, said,
    ask: async (path, post = false, body) => (await answer(new Request(`http://outline.test${path}`, post ? { method: 'POST', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) } : {}))).json() as Promise<Record<string, unknown>>,
    async sends(m) { await other.start(); for (let n = 0; n < 200 && !other.here().includes('outline'); n++) await wait(10); return other.ask('outline', m) as Promise<Record<string, unknown>>; },
  };
}

test('a quote with its source, put over the wire, asks nothing of the site until “Keep a copy”', async () => {
  const { o, said, ask, sends } = computer(), before = asked.length;
  const put = await sends({ do: 'put', quote: 'A mill turns by the water that runs under it', from: { url: 'https://mills.example/on-mills', title: 'On mills', by: 'A. Miller' } });
  const piece = o.store.things.get(String(put.thing).replace(/^t:/, ''))!, page = o.store.things.get(piece.of)!;
  await wait(250);
  assert.equal(asked.length, before, `the site was asked nothing: ${asked.slice(before)}`);
  // The item is there at once, with what was sent; its page is known by its address only.
  assert.deepEqual([piece.kind, piece.words, piece.title, piece.by, piece.site], ['piece', 'A mill turns by the water that runs under it', 'On mills', 'A. Miller', 'mills.example']);
  assert.deepEqual([page.kind, page.url, page.title, page.file], ['page', 'https://mills.example/on-mills', 'On mills', '']);
  assert.partialDeepStrictEqual(await ask(`/api/kept?id=${page.id}`), { kept: false, can: true, busy: false, failed: false });
  assert.deepEqual(said, [page.id], 'and a window is told, to ask whether to keep it');
  // Opened, it is still not fetched: it says nothing.
  assert.partialDeepStrictEqual(await ask(`/read/${page.id}`), { text: '' });
  assert.equal(asked.length, before, 'nor for being opened');
  // A second quote from the same page is the same page, asked about once more, and still nothing is fetched.
  await sends({ do: 'put', quote: 'and grinds what is brought', from: { url: 'https://mills.example/on-mills', title: 'On mills' } });
  await wait(100);
  assert.deepEqual([asked.length, said], [before, [page.id, page.id]]);

  // "Keep a copy": now the page is fetched, with no cookie and nothing that says where it was found, and its picture with it.
  await ask(`/api/keep?id=${page.id}`, true);
  await until(() => o.taker.kept(o.store.things.get(page.id)!).kept && !o.taker.kept(o.store.things.get(page.id)!).busy, 'it is kept');
  assert.deepEqual(asked.slice(before).sort(), ['GET /mill.png', 'GET /on-mills']);
  assert.ok(existsSync(join(o.taker.small, `${page.id}.html`)));
  assert.match(String((await ask(`/read/${page.id}`)).text), /grinds what is brought/);
  // Kept, nothing more is asked about it.
  const n = said.length;
  await sends({ do: 'put', quote: 'A mill', from: { url: 'https://mills.example/on-mills' } });
  assert.equal(said.length, n);
});

test('a link sent, dropped or written on is its address until it is kept; a picture is fetched as before', async () => {
  const { o, said, sends, ask } = computer(), before = asked.length;
  const link = await sends({ do: 'put', url: 'https://mills.example/another', title: 'Another page' });
  const dropped = String((await ask('/api/take', true, { url: 'https://mills.example/dropped' })).id);
  // Written on a page of the web by its address: that page is made, and is its address.
  await sends({ do: 'put', to: 'https://mills.example/looked-up', text: 'a note on it' });
  await wait(250);
  assert.equal(asked.length, before, `nothing was asked of the site: ${asked.slice(before)}`);
  assert.ok(said.includes(String(link.thing).replace(/^t:/, '')) && said.includes(dropped));
  assert.partialDeepStrictEqual(await ask(`/api/kept?id=${dropped}`), { kept: false, can: true });
  // What came long ago is not asked about either.
  const n = said.length;
  await o.put({ url: 'https://mills.example/old', quiet: true });
  assert.equal(said.length, n);
  // A picture: fetched by itself, as it was, and never asked about.
  const pic = await o.put({ url: 'https://mills.example/page', src: 'https://mills.example/mill.png', what: 'picture' });
  await until(() => !!o.store.things.get(pic.thing)?.file, 'the picture is kept');
  assert.deepEqual([asked.slice(before), said.length], [['GET /mill.png'], n]);
});

test('pages from the web: always keep a copy, or never, which asks nothing either', async () => {
  const always = computer({ web: 'always' }), never = computer({ web: 'never' });
  let before = asked.length;
  const a = await always.o.put({ quote: 'A mill turns', from: { url: 'https://mills.example/always', title: 'On mills' } }), page = always.o.store.things.get(a.thing)!.of;
  await until(() => always.o.taker.kept(always.o.store.things.get(page)!).kept, 'fetched at once');
  assert.deepEqual([asked.slice(before).sort(), always.said], [['GET /always', 'GET /mill.png'], []]);
  before = asked.length;
  const b = await never.o.put({ quote: 'A mill turns', from: { url: 'https://mills.example/never', title: 'On mills' } }), other = never.o.store.things.get(never.o.store.things.get(b.thing)!.of)!;
  await wait(200);
  assert.deepEqual([asked.length, never.said, never.o.taker.kept(other).can], [before, [], true], 'neither fetched nor asked about, and its own button can still keep it');
  // What the settings say is what a folder of settings keeps; anything else is "ask".
  assert.deepEqual([computer().o.settings.now.web, always.o.settings.now.web, computer({ web: 'sometimes' as never }).o.settings.now.web], ['ask', 'always', 'ask']);
});

test('a page that cannot be had says why in words, and can be tried again', async () => {
  const { o, ask } = computer();
  const { thing } = await o.put({ url: 'https://mills.example/gone', title: 'Gone' });
  await ask(`/api/keep?id=${thing}`, true);
  await until(() => !o.taker.kept(o.store.things.get(thing)!).busy, 'it was tried');
  assert.partialDeepStrictEqual(await ask(`/api/kept?id=${thing}`), { kept: false, can: true, failed: true, said: 'The site says this page is not there any more (404).' });
  const n = asked.length;
  await ask(`/api/keep?id=${thing}`, true);
  await until(() => asked.length > n, 'asked for again');
});
