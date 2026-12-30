// "Keep a copy of this page?": the small question that comes when something from a page of the web is added, in a real
// browser, against a site on this computer that counts what it is asked. Nothing is asked of it until someone says so.
//   npm run test:page          OUTLINE_SHOTS=<folder> writes pictures of each step there
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const SHOTS = process.env.OUTLINE_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const page = (title) => `<!doctype html><html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>A mill turns by the water that runs under it, and grinds what is brought. The miller keeps a tenth for the grinding.</p><p>In a dry summer the wheel stands, and the village waits for rain.</p></article></body></html>`;
/** The web, as Outline reaches it here: every site is this one, and it writes down what it was asked. */
const asked = [], web = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  asked.push(`${req.method} ${u.hostname}${u.pathname}`);
  if (u.pathname === '/gone') { res.writeHead(404).end(); return; }
  if (u.pathname.endsWith('.png')) { res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length }).end(PNG); return; }
  setTimeout(() => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(decodeURIComponent(u.pathname.slice(1)).replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()))), 500);
});
let open;
before(async () => {
  await new Promise((done) => web.listen(0, '127.0.0.1', done));
  // Outline asks the web through this, as it would through any proxy of the computer's; the browser that shows its page does not.
  const at = `http://127.0.0.1:${web.address().port}`;
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) process.env[k] = at;
  for (const k of ['NO_PROXY', 'no_proxy']) process.env[k] = '127.0.0.1,localhost';
  ({ open } = await import('./browser.mjs'));
});
after(() => web.close());

const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: join(SHOTS, `${name}.png`) }); } };
const Q = '.askkeep';
/** An outline with a few lines, in sight, the pencil at the end of one of them. */
async function writing(o, name = 'Mills') {
  const { page: outline } = await o.put({ as: 'outline', to: name, md: '# What I read about mills\n\n- How a mill is driven\n- What the miller takes\n- Notes go here' });
  await o.page.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
  const line = o.page.locator('.pane.main .line').filter({ hasText: 'Notes go here' }).first();
  await line.locator('.words').click();
  await o.page.keyboard.press('End');
  await o.page.keyboard.type(' and I am writing');
  return { outline, under: await o.page.locator('.pane.main .line').filter({ hasText: 'How a mill is driven' }).first().getAttribute('data-line') };
}
const quote = (o, to, path, words = 'A mill turns by the water that runs under it', title) => o.put({ quote: words, from: { url: `http://mills.example/${path}`, title: title ?? path.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), by: 'A. Miller' }, to, via: 'Marginalia' });
const writes = (p) => p.evaluate(() => ({ editing: !!document.activeElement?.isContentEditable, inQuestion: !!document.activeElement?.closest('.askkeep'), at: getSelection()?.anchorNode?.textContent ?? '' }));

test('a quote is added: the question comes beside it, takes no keys, and “Keep a copy” fetches the page then and not before', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const { under } = await writing(o), n = asked.length;
    const put = await quote(o, `n:${under}`, 'on-mills');
    const q = p.locator(Q);
    await q.waitFor();
    assert.match(await q.innerText(), /Keep a copy of this page\?[\s\S]*On mills[\s\S]*mills\.example[\s\S]*Keep a copy[\s\S]*Not now/);
    assert.deepEqual(await q.locator('button').allInnerTexts(), ['Keep a copy', 'Not now']);
    assert.equal(await q.getAttribute('data-at'), 'item', 'beside the item');
    // The pencil is where it was, and what is typed goes on into the line.
    assert.partialDeepStrictEqual(await writes(p), { editing: true, inQuestion: false });
    await p.keyboard.type(' still');
    assert.match(await p.locator('.pane.main .line').filter({ hasText: 'Notes go here' }).first().innerText(), /and I am writing still/);
    // It is small, near the quote, and not on the line one writes in.
    const box = await q.boundingBox(), item = await p.locator(`.pane.main figure[data-thing="${put.thing}"]`).boundingBox(), pen = await p.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects()[0]; return { x: r.left, y: r.top, h: r.height }; });
    assert.ok(Math.abs(box.width - 280) < 2 && box.height < 170, `small: ${JSON.stringify(box)}`);
    assert.ok(Math.abs(box.y - (item.y + item.height)) < 20 || Math.abs(box.y + box.height - item.y) < 20, `near the item: ${JSON.stringify([box, item])}`);
    assert.ok(!(pen.x > box.x - 8 && pen.x < box.x + box.width + 8 && pen.y + pen.h > box.y && pen.y < box.y + box.height), 'not on the pencil');
    await shot(p, '1-beside-the-quote');
    assert.equal(asked.length, n, `nothing was asked of the site: ${asked.slice(n)}`);

    // A press on it leaves the pencil where it is; the page is fetched now, it says so, and then "Kept".
    await q.getByRole('button', { name: 'Keep a copy' }).click();
    assert.equal(await q.getAttribute('data-state'), 'busy');
    assert.match(await q.innerText(), /Fetching a copy/);
    assert.partialDeepStrictEqual(await writes(p), { editing: true, inQuestion: false });
    await p.waitForSelector(`${Q}[data-state="kept"]`);
    assert.match(await q.innerText(), /^Kept\b/);
    assert.deepEqual(asked.slice(n), ['GET mills.example/on-mills']);
    await shot(p, '4-kept');
    // The item's own button says the same, and it goes by itself.
    const page = await p.evaluate((id) => window.outline.mem.things.get(id).of, put.thing);
    assert.partialDeepStrictEqual(await o.ask(`/api/kept?id=${page}`), { kept: true });
    // (While the pointer rests on it, it stays.)
    await p.mouse.move(40, 600);
    await q.waitFor({ state: 'detached', timeout: 6000 });
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});

test('with the item out of sight it is at the lower corner; F6 goes to it, Escape puts it away; left alone it goes by itself', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    await writing(o);
    const { page: other } = await o.put({ as: 'outline', to: 'Elsewhere', md: '- kept on another page' }), n = asked.length, q = p.locator(Q);
    await quote(o, other, 'the-wheel');
    await q.waitFor();
    assert.equal(await q.getAttribute('data-at'), 'corner');
    const box = await q.boundingBox();
    // Of the page: beside the names at the side, not under them.
    assert.ok(box.x + box.width > 1000 - 80 && box.x + box.width <= 1000 - 28 && box.y + box.height > 720 - 40, `at the lower corner: ${JSON.stringify(box)}`);
    assert.partialDeepStrictEqual(await writes(p), { editing: true, inQuestion: false });
    await shot(p, '2-at-the-corner');
    // With the keys: F6 goes to it, Tab along it, Escape puts it away and the pencil is back in the line.
    await p.keyboard.press('F6');
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Keep a copy');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Not now');
    await p.keyboard.press('Escape');
    await q.waitFor({ state: 'detached' });
    assert.partialDeepStrictEqual(await writes(p), { editing: true, inQuestion: false });
    // Said "Not now", that page is not asked about again; another is, and left alone it goes after about twelve seconds.
    await quote(o, other, 'the-wheel', 'and grinds what is brought');
    await p.waitForTimeout(900);
    assert.equal(await q.count(), 0, 'not asked about twice');
    // The pointer lies where it comes up, and is not moved, as when one writes: it goes all the same.
    await p.mouse.move(box.x + 100, box.y + 40);
    await quote(o, other, 'the-race');
    await q.waitFor();
    const began = Date.now();
    await q.waitFor({ state: 'detached', timeout: 16_000 });
    assert.ok(Date.now() - began > 9000, `it stood for a while: ${Date.now() - began} ms`);
    assert.equal(asked.length, n, `and nothing was fetched: ${asked.slice(n)}`);
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});

test('several pages at once are one question that counts them; one that cannot be had says why', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const { outline } = await writing(o), n = asked.length, q = p.locator(Q);
    await Promise.all([quote(o, outline, 'on-mills'), quote(o, outline, 'the-wheel', 'In a dry summer the wheel stands'), o.put({ url: 'http://mills.example/gone', title: 'A page that is gone', to: outline })]);
    await q.waitFor();
    await p.waitForTimeout(500);
    assert.equal(await q.count(), 1, 'one question');
    assert.match(await q.innerText(), /3 pages: keep a copy of each\?/);
    assert.deepEqual(await q.locator('button').allInnerTexts(), ['Show the 3 pages', 'Keep all', 'Not now']);
    await q.getByRole('button', { name: 'Show the 3 pages' }).click();
    assert.equal(await q.locator('.list .what').count(), 3);
    assert.match(await q.locator('.list').innerText(), /On mills[\s\S]*The wheel[\s\S]*A page that is gone/);
    await shot(p, '3-three-at-once');
    assert.equal(asked.length, n);
    await q.getByRole('button', { name: 'Keep all' }).click();
    await p.waitForSelector(`${Q}[data-state="failed"]`);
    assert.match(await q.innerText(), /Kept 2 of 3[\s\S]*The site says this page is not there any more \(404\)[\s\S]*Try again/);
    assert.deepEqual(asked.slice(n).sort(), ['GET mills.example/gone', 'GET mills.example/on-mills', 'GET mills.example/the-wheel']);
    await shot(p, '3b-one-could-not-be-kept');
    await q.getByRole('button', { name: 'Try again' }).click();
    await p.waitForFunction((k) => k < 0 || true, 0);
    await p.waitForSelector(`${Q}[data-state="failed"]`);
    assert.equal(asked.slice(n).filter((x) => x.endsWith('/gone')).length, 2, 'asked for once more');
    assert.deepEqual(o.errors.filter((e) => !/404/.test(e)), []);
  } finally { await o.stop(); }
});

test('a page kept meanwhile by its own button is not asked about, and leaves a question that stands', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720 }), { page: p } = o;
  try {
    const { outline } = await writing(o), q = p.locator(Q), keep = async (id) => { await o.ask(`/api/keep?id=${id}`, {}); await p.waitForFunction(async (x) => (await (await fetch(`/api/kept?id=${x}`)).json()).kept, id); await p.evaluate((x) => window.outline.mem.say({ kept: x }), id); };
    // Kept before the question could come: none comes.
    const first = await o.put({ url: 'http://mills.example/kept-at-once', title: 'Kept at once', to: outline });
    await o.ask(`/api/keep?id=${first.thing}`, {});
    await p.waitForTimeout(1500);
    assert.equal(await q.count(), 0, 'not asked about what is being kept');
    // Two are asked about; one is kept by its own button: the question is about the other only. That one kept too, it goes.
    const [a, b] = await Promise.all([o.put({ url: 'http://mills.example/one', title: 'One', to: outline }), o.put({ url: 'http://mills.example/other', title: 'Other', to: outline })]);
    await q.waitFor();
    await p.waitForFunction(() => /2 pages/.test(document.querySelector('.askkeep')?.textContent ?? ''));
    await keep(a.thing);
    await p.waitForFunction(() => /Keep a copy of this page\?/.test(document.querySelector('.askkeep')?.textContent ?? ''));
    assert.match(await q.innerText(), /Other/);
    await keep(b.thing);
    await q.waitFor({ state: 'detached', timeout: 3000 });
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});

test('the source of a quote whose page is not kept: nothing is fetched, and “Keep a copy” and “Open in browser” are offered there', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const { under } = await writing(o), n = asked.length, put = await quote(o, `n:${under}`, 'on-mills'), q = p.locator(Q);
    await q.waitFor();
    await q.getByRole('button', { name: 'Not now' }).click();
    await q.waitFor({ state: 'detached' });
    // Opened in the viewer, and its source pressed there.
    await p.locator(`.pane.main figure[data-thing="${put.thing}"]`).dblclick();
    const source = p.locator('.flyout .flyfrom a.ink').first();
    await source.waitFor();
    await source.click();
    const offer = p.locator('.unkept');
    await offer.waitFor();
    assert.match(await offer.innerText(), /This page is not kept on this computer[\s\S]*On mills[\s\S]*mills\.example/);
    assert.deepEqual(await offer.locator('button').allInnerTexts(), ['Keep a copy', 'Open in browser']);
    await p.waitForTimeout(600);
    assert.equal(asked.length, n, `nothing was fetched for pressing it: ${asked.slice(n)}`);
    await shot(p, '5-source-of-an-unkept-quote');
    // "Open in browser" goes to its address, at the words that were taken; here that is another tab, and Outline fetches nothing.
    const [tab] = await Promise.all([o.context.waitForEvent('page'), offer.getByRole('button', { name: 'Open in browser' }).click()]);
    assert.match(tab.url(), /^http:\/\/mills\.example\/on-mills#:~:text=/);
    await tab.close();
    const m = asked.filter((x) => x.startsWith('GET')).length;
    // "Keep a copy" there: the page is fetched, and stands where the offer stood.
    await offer.getByRole('button', { name: 'Keep a copy' }).click();
    await p.locator('.pane .theirs').filter({ hasText: 'The miller keeps a tenth' }).first().waitFor();
    assert.equal(await offer.count(), 0);
    assert.ok(asked.slice(n).includes('GET mills.example/on-mills') && asked.filter((x) => x.startsWith('GET')).length >= m + 1);
    await shot(p, '5b-kept-and-read');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource|ERR_/.test(e)), []);
  } finally { await o.stop(); }
});

test('under a quote in the page: its source’s name opens Outline’s copy at those words, marked; the globe opens the live page; “Copy” copies the words with the source; the words can be selected', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const { under, outline } = await writing(o), put = await quote(o, `n:${under}`, 'on-mills'), q = p.locator(Q);
    await q.waitFor(); await q.getByRole('button', { name: 'Not now' }).click(); await q.waitFor({ state: 'detached' });
    const fig = p.locator(`.pane.main figure[data-thing="${put.thing}"]`); let n = asked.length;
    // Its words first; under them where it is from, by name, and a globe.
    assert.match(await fig.locator('blockquote').innerText(), /A mill turns by the water/);
    assert.match(await fig.locator('figcaption a.from').innerText(), /On mills/);
    assert.equal(await fig.locator('figcaption button[aria-label="Open in browser"]').count(), 1);
    // The globe: the live page, at the words, in the browser. Outline asks nothing of the site for it.
    const [tab] = await Promise.all([o.context.waitForEvent('page'), fig.locator('figcaption button[aria-label="Open in browser"]').click()]);
    assert.match(tab.url(), /^http:\/\/mills\.example\/on-mills#:~:text=/); await tab.close();
    // (The tab asked its site, as a browser does; from here on nothing more is asked.)
    await p.waitForTimeout(300); n = asked.length;
    // "Copy", with its buttons: the words, and the source as a second line; it says so in place.
    await fig.hover(); const copy = p.locator('.pane.main .itemacts button[aria-label="Copy"]'); await copy.waitFor();
    assert.equal(await copy.innerText(), 'Copy'); await shot(p, '6a-quote-with-copy-source-and-globe'); await copy.click();
    await p.locator('.pane.main .itemacts .wasdone').filter({ hasText: 'Copied' }).waitFor();
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), 'A mill turns by the water that runs under it\nOn mills · http://mills.example/on-mills');
    await shot(p, '6-quote-copied');
    // Its words are selected by dragging over them, and copied as they are.
    const box = await fig.locator('blockquote').boundingBox();
    await p.mouse.move(box.x + 20, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + 150, box.y + box.height / 2, { steps: 6 }); await p.mouse.up();
    const picked = await p.evaluate(() => String(getSelection()));
    assert.ok(picked.length > 4 && 'A mill turns by the water that runs under it'.includes(picked.trim()), `selected: “${picked}”`);
    await p.keyboard.press('ControlOrMeta+c');
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), picked);
    await p.evaluate(() => getSelection().removeAllRanges());
    // The name: with no copy kept, the offer, and nothing fetched.
    await fig.locator('figcaption a.from').click();
    const offer = p.locator('.unkept'); await offer.waitFor();
    assert.deepEqual(await offer.locator('button').allInnerTexts(), ['Keep a copy', 'Open in browser']);
    await p.waitForTimeout(400); assert.equal(asked.length, n, `nothing was fetched for pressing it: ${asked.slice(n)}`);
    // Kept from there: the page, at the passage.
    await offer.getByRole('button', { name: 'Keep a copy' }).click();
    const read = p.locator('.pane .theirs').filter({ hasText: 'The miller keeps a tenth' }).first(); await read.waitFor();
    // Back, and its name again: straight to the copy, the passage in sight and marked.
    await p.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
    await fig.locator('figcaption a.from').click(); await read.waitFor();
    await p.waitForFunction(() => { const lit = [...(CSS.highlights.get('shown') ?? []), ...(CSS.highlights.get('taken') ?? [])]; return lit.some((r) => 'A mill turns by the water that runs under it'.includes(r.toString().trim()) && r.toString().trim().length > 3); });
    const r = await read.boundingBox(); assert.ok(r.y > 0 && r.y < 720, 'the passage is in sight');
    await shot(p, '6b-kept-page-at-the-quote');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource|ERR_/.test(e)), []);
  } finally { await o.stop(); }
});

test('Settings, Storage & sync: pages from the web are asked about, always kept, or never', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1000, height: 720, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const { outline } = await writing(o), q = p.locator(Q), choice = (is) => p.locator(`.where-kept [data-web="${is}"]`);
    await p.evaluate(() => window.outline.looks.show(true, 'where'));
    await choice('ask').waitFor();
    assert.deepEqual(await p.locator('.where-kept .choice button').allInnerTexts(), ['Ask each time', 'Always keep a copy', 'Never keep']);
    assert.deepEqual(await Promise.all(['ask', 'always', 'never'].map((is) => choice(is).getAttribute('aria-checked'))), ['true', 'false', 'false']);
    await shot(p, '6-the-setting');
    // Never: neither asked nor fetched.
    await choice('never').click();
    await p.waitForFunction(() => window.outline.mem.own.web === 'never');
    let n = asked.length;
    const never = await quote(o, outline, 'never-kept');
    await p.waitForTimeout(1200);
    assert.deepEqual([await q.count(), asked.length], [0, n]);
    assert.partialDeepStrictEqual(await o.ask(`/api/kept?id=${await p.evaluate((id) => window.outline.mem.things.get(id).of, never.thing)}`), { kept: false, can: true });
    // Always: fetched at once, and not asked about.
    await choice('always').click();
    await p.waitForFunction(() => window.outline.mem.own.web === 'always');
    n = asked.length;
    const always = await quote(o, outline, 'always-kept'), of = await p.evaluate((id) => window.outline.mem.things.get(id).of, always.thing);
    await p.waitForFunction(async (id) => (await (await fetch(`/api/kept?id=${id}`)).json()).kept, of);
    assert.deepEqual([await q.count(), asked.slice(n)], [0, ['GET mills.example/always-kept']]);
    // Ask each time, again.
    await choice('ask').click();
    await p.waitForFunction(() => window.outline.mem.own.web === 'ask');
    await quote(o, outline, 'asked-about');
    await q.waitFor();
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});
