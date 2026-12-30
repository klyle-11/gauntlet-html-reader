// Nothing of a page is asked of its site unasked, by any way in or for being looked at: a PDF or a file known by its
// address is not passed on from its site to be shown, a page that was sent as it stood fetches nothing it names, a start
// with such things on the pages asks nothing; and what was sent with a quote stays when its page is kept.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { api } from '../core/api.ts';
import type { Ask, Got } from '../core/get.ts';
import { Settings, type Own } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const PAGE = '<!doctype html><html><head><title>On mills</title><meta property="og:image" content="/mill.png"></head><body><article><h1>On mills</h1><p>A mill turns by the water that runs under it, and grinds what is brought.</p></article></body></html>';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const asked: string[] = [], dirs: string[] = [], open: { close(): void }[] = [];
const site = http.createServer((req, res) => {
  asked.push(`${req.method} ${req.url}`);
  if (/\.png$/.test(req.url!)) { res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length }).end(PNG); return; }
  if (/\.pdf$/.test(req.url!)) { res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': PDF.length }).end(PDF); return; }
  if (/\.mp4$/.test(req.url!)) { res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': 8 }).end(Buffer.alloc(8)); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
});
before(() => new Promise<void>((done) => { site.listen(0, '127.0.0.1', done); }));
after(() => { for (const o of open) o.close(); site.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const web = (address: string, a: Ask = {}): Promise<Got> => new Promise((done, fail) => {
  const u = new URL(address), { port } = site.address() as AddressInfo;
  http.get({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: { accept: a.accept ?? '*/*' } }, (res) => done({ url: address, status: res.statusCode!, type: String(res.headers['content-type'] ?? ''), size: Number(res.headers['content-length'] ?? 0), headers: res.headers, body: res, stop: () => res.destroy() })).on('error', fail);
});
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (is: () => boolean, what: string): Promise<void> => { for (let n = 0; n < 400 && !is(); n++) await wait(10); assert.ok(is(), what); };

function computer(own: Partial<Own> = {}, dir = mkdtempSync(join(tmpdir(), 'unasked-'))): { o: Outline; dir: string; said: string[]; ask: (path: string, post?: boolean, body?: object) => Promise<Response> } {
  const settings = new Settings(join(dir, 'own')), said: string[] = [];
  settings.set(own);
  const o = new Outline(join(dir, 'home'), settings), answer = api(o, dir);
  if (!dirs.includes(dir)) dirs.push(dir);
  open.push(o);
  o.taker.get = web; o.taker.pause = 1;
  o.taker.onAsk = (id) => said.push(id);
  return { o, dir, said, ask: (path, post = false, body) => answer(new Request(`http://outline.test${path}`, post ? { method: 'POST', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) } : {})) };
}

test('a PDF known by its address is not passed on from its site for being shown, only once it is kept', async () => {
  const { o, said, ask } = computer(), n = asked.length;
  const id = String((await (await ask('/api/take', true, { url: 'https://mills.example/paper.pdf' })).json() as { id: string }).id);
  assert.equal(o.store.things.get(id)!.kind, 'pdf');
  for (const path of [`/thing/${id}`, `/thing/${id}?src`, `/thing/${id}?drawn`, `/small/${id}`, `/read/${id}`, `/api/kept?id=${id}`]) { const r = await ask(path); await r.arrayBuffer().catch(() => {}); }
  await ask(`/api/short?id=${id}&why=x`, true);
  await wait(200);
  assert.deepEqual(asked.slice(n), [], 'its site was asked nothing');
  assert.equal((await ask(`/thing/${id}`)).status, 404, 'it is not here, and says so');
  assert.deepEqual(said, [id], 'and it was asked about');
  await ask(`/api/keep?id=${id}`, true);
  await until(() => !!o.store.things.get(id)!.file, 'kept when asked');
  assert.deepEqual(asked.slice(n), ['GET /paper.pdf']);
  assert.equal((await ask(`/thing/${id}`)).status, 200);
});

test('a page sent as it stood is kept from that, and nothing it names is fetched: no picture, no film', async () => {
  const { o, ask } = computer(), n = asked.length;
  const html = '<!doctype html><html><head><title>A film page</title><meta property="og:image" content="https://mills.example/face.png"><meta property="og:video" content="https://mills.example/film.mp4"><meta property="og:video:type" content="video/mp4"></head><body><p>The wheel turns in the film above.</p></body></html>';
  const id = String((await (await ask('/api/take', true, { url: 'https://mills.example/with-film', html })).json() as { id: string }).id);
  await until(() => o.taker.kept(o.store.things.get(id)!).kept, 'its words are here');
  for (const path of [`/thing/${id}`, `/small/${id}`, `/read/${id}`]) { const r = await ask(path); await r.arrayBuffer().catch(() => {}); }
  await wait(250);
  assert.deepEqual(asked.slice(n), [], 'its site was asked nothing');
  assert.equal(o.store.things.get(id)!.kind, 'page');
});

test('what was sent with a quote stays when its page is kept', async () => {
  const { o, ask } = computer();
  const put = await o.put({ quote: 'A mill turns by the water', from: { url: 'https://mills.example/on-mills', title: 'Mills, as sent', by: 'A. Miller' } }), page = o.store.things.get(put.thing)!.of;
  assert.equal(o.store.things.get(page)!.by, 'A. Miller');
  await ask(`/api/keep?id=${page}`, true);
  await until(() => o.taker.kept(o.store.things.get(page)!).kept && !o.taker.kept(o.store.things.get(page)!).busy, 'kept');
  assert.deepEqual([o.store.things.get(page)!.by, o.store.things.get(page)!.title], ['A. Miller', 'Mills, as sent']);
});

test('opened again with pages that are not kept on it, Outline asks their sites nothing and asks about none', async () => {
  const first = computer(), n = asked.length;
  await first.o.put({ quote: 'A mill turns', from: { url: 'https://mills.example/a', title: 'A' } });
  await first.o.put({ url: 'https://mills.example/b' });
  await first.o.put({ url: 'https://mills.example/c.pdf' });
  await first.o.put({ md: 'See [the mill](https://mills.example/d) and https://mills.example/e' });
  await first.o.put({ html: '<p>See <a href="https://mills.example/f">the mill</a></p>' });
  await wait(200);
  first.o.close();
  const again = computer({}, first.dir);
  await again.o.ready();
  for (const t of again.o.store.things.values()) for (const path of [`/thing/${t.id}`, `/small/${t.id}`, `/read/${t.id}`, `/api/kept?id=${t.id}`]) { const r = await again.ask(path); await r.arrayBuffer().catch(() => {}); }
  await again.ask('/api/make');
  await wait(300);
  assert.deepEqual(asked.slice(n), [], 'no site was asked anything');
  assert.deepEqual(again.said, [], 'and nothing is asked about for having been there');
});
