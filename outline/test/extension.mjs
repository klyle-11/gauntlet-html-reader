// An extension of a real browser, let in and talking to Outline: the browser starts the small program for it, and what it
// sends is on the page.
//   npm run test:extension
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { connect } from '../core/answers.ts';
import { hueOf } from '../core/bits.ts';
import { extensions } from '../core/browsers.ts';
import { HOST } from '../core/extension.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const { chromium } = createRequire(import.meta.url)('playwright'), dir = mkdtempSync(join(tmpdir(), 'outline-extension-')), at = (...p) => join(dir, ...p), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (is, what, most = 6000) => { for (const t = Date.now(); ;) { const r = await is(); if (r) return r; if (Date.now() - t > most) throw new Error(`it did not happen: ${what}`); await rest(10); } };
/** The extension: nothing but a worker, and a name the browser makes from its key. */
const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }), id = [...createHash('sha256').update(key).digest('hex').slice(0, 32)].map((c) => 'abcdefghijklmnop'[parseInt(c, 16)]).join('');
const env = { ...process.env, HOME: at('home'), WIRE_DIR: at('wire') }, profile = at('home', '.config', 'chromium'), told = join(profile, 'NativeMessagingHosts', `${HOST}.json`);

let web, worker, o, lets, sees;
const open = () => {
  process.env.WIRE_DIR = at('wire'); o = new Outline(at('outline'), new Settings(at('own')), '', false).follow();
  const wire = connect(o, [], { dir: at('wire') }), all = extensions(o, join(import.meta.dirname, '..', 'start.mjs'), { home: at('home'), env });
  lets = async (body) => (await all('/api/extensions', new Request('http://x/api/extensions', body ? { method: 'POST', body: JSON.stringify(body) } : {}))).json();
  sees = (what) => wire('/api/open', new Request('http://x/api/open', { method: 'POST', body: JSON.stringify({ by: 'a window', ...what }) }));
};
/** One message, one answer: the browser starts the program for each. */
const once = (m) => worker.evaluate(([to, x]) => chrome.runtime.sendNativeMessage(to, x).catch((e) => ({ failed: e.message })), [HOST, m]);
/** Asked on a line that stays open; how long each took. */
const line = (all) => worker.evaluate(async ([to, ms]) => {
  const port = globalThis.port ??= chrome.runtime.connectNative(to), out = [];
  port.onDisconnect.addListener(() => { globalThis.port = undefined; globalThis.gone = chrome.runtime.lastError?.message ?? 'closed'; });
  for (const m of ms) { const t = performance.now(), r = await new Promise((done) => { const hear = (x) => { port.onMessage.removeListener(hear); done(x); }; port.onMessage.addListener(hear); port.postMessage(m); }); out.push({ r, ms: performance.now() - t }); }
  return out;
}, [HOST, all]);
const said = (page) => o.store.page(page).map(({ line: l, depth }) => '>'.repeat(depth) + (l.look ? `${l.look}:` : '') + o.plain(l.words) + l.things.map((t) => { const x = o.store.things.get(t); return `<${x.kind} ${x.words || x.title}>`; }).join(''));

before(async () => {
  mkdirSync(at('ext')); mkdirSync(profile, { recursive: true });
  writeFileSync(at('ext', 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Clip', version: '1', key: key.toString('base64'), permissions: ['nativeMessaging'], background: { service_worker: 'worker.js' } }));
  writeFileSync(at('ext', 'worker.js'), '');
  open();
  web = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, env, args: [`--load-extension=${at('ext')}`, `--disable-extensions-except=${at('ext')}`] });
  worker = web.serviceWorkers()[0] ?? await web.waitForEvent('serviceworker');
  assert.equal(new URL(worker.url()).host, id);
}, { timeout: 30_000 });
after(async () => { await web?.close(); o?.close(); rmSync(dir, { recursive: true, force: true }); });

test('one that was not let in finds nothing to talk to', async () => {
  assert.match((await once({ do: 'places' })).failed, /not found|forbidden/);
  assert.equal(existsSync(told), false);
  assert.match((await lets({ id: 'an extension', on: true })).error, /not the id/);
});

test('let in, it is answered, and what it sends is on the page', async () => {
  // Pasted as the browser shows it, address and all.
  const now = await lets({ id: `chrome-extension://${id}/options.html`, on: true });
  assert.deepEqual([now.all.map((x) => x.id), now.browsers, now.failed], [[id], ['Chromium'], '']);
  assert.deepEqual(JSON.parse(readFileSync(told, 'utf8')).allowed_origins, [`chrome-extension://${id}/`]);
  assert.deepEqual(await once({ name: 'Clip in Chromium' }), { name: 'Outline' });
  const r = await once({ do: 'put', to: 'Gears', text: 'from the browser' });
  assert.equal(r.name, 'Gears'); assert.deepEqual(said(r.page), ['from the browser']);
  assert.equal((await lets()).all[0].name, 'Clip in Chromium');
});

test('on a line that stays open it hears where one writes, and is quick', async () => {
  const { page } = await once({ do: 'put', to: 'Gears', md: '# How they think\n\nwith the hand\n\n# Questions' });
  // The pencil is put down there, in Outline.
  await sees({ at: [page], pencil: { page, line: o.store.page(page).find(({ line: l }) => o.plain(l.words) === 'with the hand').line.id } });
  const t = Date.now(), all = await line([{ do: 'places' }, ...Array.from({ length: 40 }, (_, i) => ({ do: 'put', to: 'Gears', id: `mark ${i}`, quote: `a passage ${i}`, from: { url: 'https://essays.localhost/gears', title: 'How gears think' }, spot: { exact: `a passage ${i}`, heading: 'Hands', slug: 'hands' }, text: 'so' }))]), whole = Date.now() - t;
  assert.deepEqual(all[0].r.here, { at: page, name: 'Gears', hue: hueOf(o.library('Gears')), under: 'How they think' });
  assert.deepEqual(all[0].r.places[0].heads.map((h) => h.name), ['How they think', 'Questions']);
  const took = all.slice(1).map((x) => x.ms).sort((a, b) => a - b);
  console.log(`  the first answer after ${all[0].ms.toFixed(0)} ms, then each after ${took[20].toFixed(1)}, the slowest after ${took.at(-1).toFixed(1)}; all of it ${whole}`);
  assert.ok(took[20] < 50);
  assert.equal(said(page).filter((x) => x.startsWith('so<piece a passage')).length, 40);
  const piece = [...o.store.things.values()].find((x) => x.words === 'a passage 7'); assert.equal(piece.spot.slug, 'hands'); assert.equal(piece.via, 'Clip in Chromium');
});

test('what WIRE.md says to whoever makes an extension is what it takes', async () => {
  const code = /```js\n(let line[\s\S]*?)```/.exec(readFileSync(join(import.meta.dirname, '..', 'WIRE.md'), 'utf8'))[1].replace('example.org', 'essays.localhost'), { page } = o.pencil.here();
  const r = await worker.evaluate((c) => new (async () => {}).constructor(`${c}\nline.disconnect(); return { here, first: places[0].name };`)(), code).catch((e) => e.message);
  assert.deepEqual(r, { here: { at: page, name: 'Gears', hue: hueOf(o.library('Gears')), under: 'How they think' }, first: 'Gears' });
  assert.ok(said(page).includes('what a word processor never asks<piece What the hand has turned, the head can use>'), said(page).join('\n'));
});

test('a picture of 20 MB comes over it whole', async () => {
  // The browser makes it, so that nothing of it goes through this test: noise does not get smaller.
  const r = await worker.evaluate(async (to) => {
    const data = new Uint8Array(20 << 20), head = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
    data.set(head);
    return chrome.runtime.sendNativeMessage(to, { do: 'put', to: 'Gears', data: data.toBase64?.() ?? await new Promise((done) => { const f = new FileReader(); f.onload = () => done(f.result.split(',')[1]); f.readAsDataURL(new Blob([data])); }), name: 'noise.png' }).catch((e) => ({ failed: e.message }));
  }, HOST);
  await until(() => o.store.things.get(r.thing?.slice(2))?.file, JSON.stringify(r).slice(0, 200));
  assert.equal(statSync(o.taker.path(o.store.things.get(r.thing.slice(2)))).size, 20 << 20);
});

test('Outline is closed and opened again, and the line goes on; let go, it ends', async () => {
  o.close(); await rest(50);
  const [closed, waits] = await line([{ do: 'places' }, { do: 'put', to: 'Gears', text: 'while it was closed' }]);
  assert.deepEqual([closed.r.closed, closed.r.places[0].name, waits.r], [true, 'Gears', { waiting: true }]);
  open();
  await until(() => said(closed.r.places[0].at).includes('while it was closed'), 'it was taken in');
  await until(async () => !(await line([{ do: 'places' }]))[0].r.closed, 'it is answered by Outline again');
  assert.deepEqual((await lets({ id, on: false })).all, []);
  assert.match((await line([{ do: 'places' }]))[0].r.error, /was not let in/);
  assert.equal(existsSync(told), false);
  assert.match((await once({ do: 'places' })).failed, /not found|forbidden/);
});
