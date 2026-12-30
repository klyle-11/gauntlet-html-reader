// What a hand and the keys do on the page, in a real browser: all that the guide (../ui/guide.ts) and the list of what it can
// do (../ui/does.ts) promise, each tried on an outline of its own. After every part all of it is there again, opened anew.
//   npm run test:page
// Or one part of it: PART='What moves' node --test test/hand.mjs
// Or, of that part, only what says this: ONLY='opens the viewer' PART='Names' node --test test/hand.mjs
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { idOf } from '../core/bits.ts';
import { Wire } from '../core/wire.ts';
import { open, recorded } from './browser.mjs';
import { gif } from './moves.ts';
import { tight } from './tight.mjs';

/** Outline in a browser, and hands for it. `hub`: the folder of a hub, which is thrown away afterwards. `finger`: only a finger, on a phone's screen. */
async function hands({ hub = '', finger = false } = {}) {
  const o = await open({ ...(finger ? { width: 390, height: 844 } : { width: 1360, height: 860 }), hub, finger }), { page, put } = o, made = [];
  if (process.env.STACK) page.on('pageerror', (e) => console.log(`STACK after ${made.length} pages: ${e.stack}`));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const key = async (...keys) => { for (const k of keys) await page.keyboard.press(k); }, type = (words) => page.keyboard.type(words);
  const go = async (to, how = 'here') => { await page.evaluate(([t, h]) => window.outline.desk.go(t, h), [to, how]); await page.waitForTimeout(60); };
  /** The line that says this, on the page one writes on. */
  const line = (says, n = 0) => page.locator('.pane.main .line').filter({ hasText: says }).nth(n);
  let nth = 0;
  return {
    ...o, key, type, go, line, made, hub,
    stop: async () => { await o.stop(); if (hub) rmSync(hub, { recursive: true, force: true }); },
    /** On this page, a line with these things in it, under these words. */
    holds: async (to, words, ...things) => { await page.evaluate(([to, words, things]) => { const { mem } = window.outline; mem.change([['line', `holds${mem.page(to).length}x${Math.random().toString(36).slice(2, 8)}`, { page: to, words, things, look: '', pos: `zz${mem.page(to).length}`, made: Date.now() }]], { keep: false }); }, [to, words, things]); },
    /** Pictures of one colour each, taken in: their ids. */
    painted: (colours) => page.evaluate(async (colours) => { const out = []; for (const c of colours) { const v = document.createElement('canvas'); v.width = 600; v.height = 400; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 600, 400); const b = await new Promise((r) => { v.toBlob(r, 'image/png'); }); out.push((await fetch(`/api/take?name=${c.slice(1)}.png`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: b }).then((r) => r.json())).id); } return out; }, colours),
    /** Until this is so in the page. */
    so: (is, more) => page.waitForFunction(is, more),
    /** Whether what stands there is another picture from one moment to the next. */
    moves: async (at) => { const seen = new Set(); for (let i = 0; i < 6; i++) { seen.add((await at.screenshot()).toString('base64')); await page.waitForTimeout(70); } return seen.size > 1; },
    /** An outline with this on it, open; its name. */
    begin: async (md, name = `Page ${++nth}`) => { const { page: to } = await put({ to: name, md }); made.push(to); await page.waitForFunction((t) => window.outline.mem.libraries.has(t.slice(2)) && window.outline.mem.page(t).length, to); await go(to); return to; },
    /** The caret in the line that says this: after its last letter, or before its first. */
    caret: (says, end = true, n = 0) => line(says, n).locator('.words').first().evaluate((el, e) => { const s = getSelection(); el.closest('[contenteditable="true"]').focus(); s.selectAllChildren(el); if (e) s.collapseToEnd(); else s.collapseToStart(); }, end),
    /** These words of the line that says this are selected. */
    chosen: async (says, words) => { await line(says).locator('.words').first().evaluate((el, w) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); el.closest('[contenteditable="true"]').focus(); for (let t = walk.nextNode(); t; t = walk.nextNode()) { const i = t.data.indexOf(w); if (i < 0) continue; const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } throw new Error(`no “${w}” there`); }, words); await page.waitForTimeout(30); },
    /** What stands on it: under what, as what, its words, and what else is in the line. */
    is: async (to, want, why) => {
      const now = () => page.evaluate((p) => {
        const { mem, desk } = window.outline;
        for (const x of desk.panes) x.view.page?.flush?.();
        return mem.page(p).map(({ line, depth }) => { const l = mem.seen(line), look = l.look === 'todo' ? (mem.lines.get(mem.root(line.id)).done ? '[x] ' : '[ ] ') : l.look ? `${l.look} ` : ''; return `${'  '.repeat(depth)}${look}${l.words.replace(/\\(.)/g, '$1').replace(/\[\[([^\]]+)\]\]/g, (_, t) => `[[${t[0] === 'l' ? mem.libraries.get(t.slice(2))?.name : t[0]}]]`)}${l.things.map((t) => ` <${mem.things.get(t).kind}>`).join('')}`; });
      }, to);
      let got = await now();
      for (let i = 0; i < 20 && JSON.stringify(got) !== JSON.stringify(want); i++) { await page.waitForTimeout(50); got = await now(); }
      assert.deepEqual(got, want, why);
    },
  };
}

// A sheet with pictures of all kinds, each at a place of its own: from left and top, as a share of it. Photographs are looked at where they are dark, and then at what is easily missed.
const STANDS = { photo: [.15, .15], strips: [.5, .15], round: [.83, .15], through: [.15, .4], 'words on it': [.5, .4], scan: [.83, .4], chart: [.15, .65], formula: [.5, .65], paper: [.83, .65], letters: [.2, .9], sign: [.83, .88] };
const LOOK = { ...Object.fromEntries(Object.entries(STANDS).map(([is, [x, y]], i) => [is, [x, i < 5 ? y + .035 : y]])), 'the light strip': [.5, .1], 'what stands beside the round one': [.73, .0894] };
/** How much of the one that lets the paper through is its own colour. */
const SEEN = .64;
async function sheet(context) {
  const p = await context.newPage(); await p.goto('about:blank');
  await p.evaluate(([stands, seen]) => {
    const canvas = (w, h, does) => { const c = document.createElement('canvas'); c.width = w; c.height = h; does(c.getContext('2d'), w, h); return c; };
    const grain = (g, w, h, much) => { const d = g.getImageData(0, 0, w, h); let n = 7; for (let i = 0; i < d.data.length; i += 4) { n = (n * 16807) % 2147483647; for (let k = 0; k < 3; k++) d.data[i + k] += ((n % 1000) / 1000 - .5) * much; } g.putImageData(d, 0, 0); };
    const photo = canvas(360, 280, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#f4f1ee'); a.addColorStop(.19, '#f0e8e0'); a.addColorStop(.3, '#e0b48c'); a.addColorStop(.5, '#b4602c'); a.addColorStop(1, '#3a1c0c'); g.fillStyle = a; g.fillRect(0, 0, w, h); grain(g, w, h, 30); });
    const paper = (g, w, h, colour) => { g.fillStyle = colour; g.fillRect(0, 0, w, h); }, lines = (g, w, h) => { g.fillStyle = '#222'; for (let y = 14; y < h; y += 18) g.fillRect(14, y, w - 28, 5); };
    const put = (is, w, h, inside, more = '') => { const [x, y] = stands[is], el = document.createElement('div'); el.style.cssText = `position:absolute;left:${x * 210 - w / 2}mm;top:${y * 297 - h / 2}mm;width:${w}mm;height:${h}mm;${more}`; for (const i of inside) { if (i instanceof HTMLCanvasElement) { const img = new Image(); img.src = i.toDataURL('image/png'); img.style.cssText = `display:block;width:${w}mm;height:${h * i.height / inside.reduce((s, c) => s + (c.height ?? 0), 0)}mm;${more}`; el.append(img); } else el.insertAdjacentHTML('beforeend', i); } document.body.append(el); };
    document.head.innerHTML = '<style>@page{size:210mm 297mm;margin:0}body{margin:0;height:296mm;position:relative;font:14pt serif}b{position:absolute;left:2mm;top:32mm;color:#fff}</style>';
    put('photo', 50, 40, [photo]); put('strips', 50, 40, [0, 1, 2, 3, 4].map((n) => canvas(360, 56, (g) => g.drawImage(photo, 0, -56 * n)))); put('round', 50, 40, [photo], 'border-radius:50%;'); document.body.insertAdjacentHTML('beforeend', `<u style="position:absolute;left:${stands.round[0] * 210 - 25}mm;top:${stands.round[1] * 297 - 20}mm;width:8mm;height:4mm;background:#000"></u>`); put('through', 50, 40, [photo], `opacity:${seen};`); put('words on it', 50, 40, [photo, '<b>words on it</b>']);
    put('scan', 50, 40, [canvas(360, 280, (g, w, h) => { paper(g, w, h, '#ece7da'); lines(g, w, h); grain(g, w, h, 20); })]); put('chart', 50, 40, [canvas(360, 280, (g, w, h) => { paper(g, w, h, '#fff'); g.fillStyle = '#4472c4'; g.fillRect(30, 180, 60, 90); g.fillRect(270, 160, 60, 110); })]);
    put('formula', 50, 20, [canvas(400, 160, (g, w, h) => { g.fillStyle = '#000'; for (let x = 10; x < w; x += 24) g.fillRect(x, 20, 11, h - 40); })]); put('sign', 40, 30, [canvas(400, 300, (g, w, h) => { g.beginPath(); g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 7); g.fill(); })]); put('letters', 70, 10, ['<p style="margin:0;font:bold 30pt/10mm serif">MMMMM</p>']);
  }, [STANDS, Math.sqrt(SEEN)]);
  await p.waitForTimeout(150); const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true, pageRanges: '1' }); await p.close(); return pdf.toString('base64');
}
/** The colour at each of these places, as it is seen: a little around it, taken together. `parted`: at which height the sheet is open. */
async function colours(page, parted = 0) {
  const seen = {};
  for (const [part, el] of (await page.locator('.pdfpage[data-n="1"]').all()).entries()) {
    const shot = (await el.screenshot()).toString('base64'), [from, to] = !parted ? [0, 1] : part ? [parted, 1] : [0, parted], here = Object.entries(LOOK).filter(([, [, y]]) => y >= from && y < to).map(([is, [x, y]]) => [is, x, (y - from) / (to - from)]);
    Object.assign(seen, await page.evaluate(async ([shot, here]) => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); return Object.fromEntries(here.map(([is, x, y]) => { const d = g.getImageData(Math.round(x * b.width) - 12, Math.round(y * b.height) - 4, 24, 8).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] / (d.length / 4); return [is, s.map(Math.round)]; })); }, [shot, here]));
  }
  return seen;
}
const light = ([r, g, b]) => r * .3 + g * .59 + b * .11, near = (a, b, most) => a.every((x, i) => Math.abs(x - b[i]) <= most);

const ALL = {
  'External drops': {
    'a linked movie goes into the named outline, a batch and a passage on the grid stay in the library': async (o) => {
      const target = await o.begin('Field notes', 'Research');
      // The browser offers a picture file as well as the destination of a linked thumbnail.
      const drop = (selector, data, pictures) => dropped(o, selector, data, pictures);
      const pin = '[data-to="' + target + '"]', film = 'https://media.localhost/clip.mp4?key=123';
      assert.ok(await drop(pin, { 'text/uri-list': film, 'text/html': '<img src="https://media.localhost/poster.png">' }, ['poster.png']));
      await o.so(t => outline.mem.page(t).some(({ line }) => line.things.some(id => outline.mem.things.get(id)?.kind === 'film')), target);
      assert.ok(await drop(pin, { 'text/html': '<a href="https://source.localhost/art">Art</a>' }));
      await o.so(t => outline.mem.page(t).some(({ line }) => line.things.some(id => outline.mem.things.get(id)?.url === 'https://source.localhost/art')), target);
      assert.ok(await drop(pin, {}, ['Study.png']));
      await o.so(t => outline.mem.page(t).some(({ line }) => line.things.some(id => outline.mem.things.get(id)?.kind === 'picture')), target);
      const lines = () => o.page.evaluate(() => [...outline.mem.lines.values()].map(l => [l.page, l.id, l.things]));
      const before = await lines();
      assert.ok(await drop('.tab.all', { 'text/uri-list': '# web links\r\nhttps://a.localhost/1\r\nhttps://b.localhost/2\r\nhttps://a.localhost/1' }));
      await o.so(() => [...outline.mem.things.values()].some(t => t.url === 'https://b.localhost/2'));
      assert.ok(await drop('.tab.all', { 'text/plain': 'Collected passage' }));
      await o.so(() => [...outline.mem.things.values()].some(t => t.words === 'Collected passage'));
      assert.deepEqual(await lines(), before);
      const things = await o.page.evaluate(() => [...outline.mem.things.values()]);
      assert.equal(things.filter(t => t.kind === 'picture').length, 1);
      for (const url of [film, 'https://a.localhost/1', 'https://b.localhost/2']) assert.equal(things.filter(t => t.url === url).length, 1);
    },
    'what an app said it carries lands as the line that app would have put, and is found by its name': async (o) => {
      const target = await o.begin('Brought in', 'Clippings'), pin = '[data-to="' + target + '"]', url = 'https://shop.localhost/lamp', name = idOf('clipper card-42');
      const app = new Wire({ app: 'clipper', name: 'Clipper', takes: [] }, () => ({}), join(o.dir, 'wire'));
      await app.start();
      try {
        assert.equal((await app.ask('outline', { do: 'carry', id: 'card-42', url, title: 'A lamp', about: 'Brass, 1930', by: '@seller' })).error, undefined);
        // The drag itself says another name, as any page could: that is not heard.
        assert.ok(await dropped(o, pin, { 'text/uri-list': url, 'text/html': `<a href="${url}" data-outline='{"id":"mine-0001","from":{"url":"https://shop.localhost/"}}'>A lamp</a>` }));
        const lines = () => o.page.evaluate(([t, u]) => outline.mem.page(t).filter(({ line }) => line.things.some(id => outline.mem.things.get(id)?.url === u)).map(({ line }) => line.id), [target, url]);
        await o.so(([t, n]) => outline.mem.page(t).some(({ line }) => line.id === n), [target, name]);
        assert.deepEqual(await lines(), [name]);
        const thing = await o.page.evaluate(u => [...outline.mem.things.values()].find(t => t.url === u), url);
        assert.deepEqual([thing.about, thing.by, thing.via], ['Brass, 1930', '@seller', 'Clipper']);
        for (let n = 0; n < 40 && !(await app.ask('outline', { do: 'read', ids: ['card-42'] })).mine?.length; n++) await o.page.waitForTimeout(100);
        assert.deepEqual((await app.ask('outline', { do: 'read', ids: ['card-42'] })).mine.map(m => [m.id, m.at]), [['card-42', `n:${name}`]]);
        // While that line stands, nothing else takes its name: what the app calls the same is a line like any other.
        const again = 'https://shop.localhost/lamp?shade=green';
        await app.ask('outline', { do: 'carry', id: 'card-42', url: again });
        assert.ok(await dropped(o, pin, { 'text/uri-list': again }));
        await o.so(([t, u]) => outline.mem.page(t).some(({ line }) => line.things.some(id => outline.mem.things.get(id)?.url === u)), [target, again]);
        const all = await o.page.evaluate(t => outline.mem.page(t).filter(({ line }) => line.things.length).map(({ line }) => line.id), target);
        assert.deepEqual([all.length, all.filter(id => id === name).length], [2, 1]);
        // Taken away, and brought again: it is the line of that name once more, and the app finds it.
        await o.page.evaluate(id => outline.mem.change([['line', id, { gone: Date.now() }]]), name);
        assert.deepEqual(await lines(), []);
        assert.ok(await dropped(o, pin, { 'text/uri-list': url }));
        await o.so(([t, n]) => outline.mem.page(t).some(({ line }) => line.id === n), [target, name]);
        assert.deepEqual(await lines(), [name]);
      } finally { app.close(); }
    },
    'let go in the gap between two outlines’ names, it goes to the nearer one; kept at the edge only where no name is': async (o) => {
      const first = await o.begin('The upper one', 'Upper'), second = await o.begin('The lower one', 'Lower');
      const gap = await o.page.evaluate(([a, b]) => { const r = t => document.querySelector(`.strip .lib[data-to="${t}"]`).getBoundingClientRect(), [x, y] = [r(a), r(b)].sort((p, q) => p.top - q.top); return { x: x.left + x.width / 2, top: x.bottom, bottom: y.top, upper: r(a).top < r(b).top ? a : b, lower: r(a).top < r(b).top ? b : a, between: document.elementFromPoint(x.left + x.width / 2, (x.bottom + y.top) / 2)?.className }; }, [first, second]);
      assert.ok(gap.bottom - gap.top >= 4, 'there is a gap'); assert.equal(gap.between, 'libs');
      const has = (t, u) => o.so(([t, u]) => outline.mem.page(t).some(({ line }) => line.things.some(id => outline.mem.things.get(id)?.url === u)), [t, u]), edge = () => o.page.evaluate(() => outline.mem.page('edge').length), kept = await edge();
      assert.ok(await dropped(o, '.libs', { 'text/uri-list': 'https://near.localhost/upper' }, [], { x: gap.x, y: gap.top + 1 }));
      await has(gap.upper, 'https://near.localhost/upper');
      assert.ok(await dropped(o, '.libs', { 'text/uri-list': 'https://near.localhost/lower' }, [], { x: gap.x, y: gap.bottom - 1 }));
      await has(gap.lower, 'https://near.localhost/lower');
      assert.equal(await edge(), kept, 'nothing was kept at the edge for it');
      // Under the last name, by the “+”, it is kept at the edge as ever.
      const under = await o.page.evaluate(() => { const all = [...document.querySelectorAll('.strip .lib')], last = all.at(-1).getBoundingClientRect(), plus = document.querySelector('.strip .tab.new').getBoundingClientRect(); return { x: last.left + last.width / 2, y: (last.bottom + plus.top) / 2 }; });
      assert.ok(await dropped(o, '.libs', { 'text/uri-list': 'https://near.localhost/kept' }, [], under));
      await o.so(k => outline.mem.page('edge').length === k + 1, kept);
    },
    'carried from another app and rested on a name, that page opens, and a line of it takes what is carried': async (o) => {
      const far = await o.begin('- a line to let go on\n- and one more', 'Rested on'), near = await o.begin('Elsewhere', 'Looked at');
      assert.equal(await o.page.evaluate(() => outline.desk.main.view.place), near);
      // It is over the name and stays there: the browser says so again and again.
      await o.page.locator(`.strip .lib[data-to="${far}"]`).evaluate((el) => { const dt = new DataTransfer(); dt.setData('text/plain', 'Let go on a line'); for (const type of ['dragenter', 'dragover', 'dragover']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })); });
      await o.so((t) => outline.desk.main.view.place === t, far);
      const line = o.line('a line to let go on');
      await line.waitFor();
      await line.evaluate((el) => { const dt = new DataTransfer(), r = el.getBoundingClientRect(), at = { clientX: r.left + 40, clientY: r.bottom - 2 }; dt.setData('text/plain', 'Let go on a line'); for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...at })); });
      await o.so((t) => outline.mem.page(t).some(({ line }) => /Let go on a line/.test(line.words)), far);
      assert.equal(await o.page.evaluate((t) => outline.mem.page(t).length, far), 3);
    },
    'the settings say of a direct connection what is so: not allowed yet, allowed and heard from or not, which browsers were told, what went wrong': async (o) => {
      const { page } = o, heard = 'a'.repeat(32), silent = 'b'.repeat(32), asked = 'c'.repeat(32);
      let now = { all: [{ id: heard, name: 'Clip' }, { id: silent, name: '' }], browsers: ['Brave', 'Vivaldi'], failed: 'Google Chrome could not be told: no leave to write there', said: 'Outline was moved from here.' };
      // Answered here: nothing is written into the browsers of whoever runs this.
      await page.route('**/api/extensions', (r) => r.fulfill({ json: r.request().method() === 'POST' ? { is: JSON.parse(r.request().postData()).id } : now }));
      try {
        await page.locator('.tab.set').click(); await page.locator('.looks .where-kept').waitFor();
        const direct = page.locator('.where-kept .route').filter({ hasText: 'Direct connection' }), rows = () => direct.locator('.writers > div').evaluateAll(all => all.map(d => [d.textContent, !!d.querySelector('i.on')]));
        await direct.locator('.writers').waitFor();
        assert.deepEqual(await rows(), [['Clipallowed · has connectedDisconnect', true], [`${silent}allowed · not heard from yetDisconnect`, false]]);
        assert.deepEqual(await direct.locator('p.wrong').allTextContents(), ['Google Chrome could not be told: no leave to write there', 'The last time a browser started Outline’s program for an extension, that said: Outline was moved from here.']);
        assert.equal(await direct.locator('p', { hasText: 'This was told to: Brave, Vivaldi.' }).count(), 1);
        assert.equal(await direct.locator('p', { hasText: 'Not allowed yet.' }).count(), 0);
        await direct.locator('.review-id input').fill(asked); await direct.locator('button', { hasText: 'Review' }).click();
        await direct.locator('.would').waitFor();
        assert.deepEqual(await direct.locator('.would > p, .would > code, .would button').allTextContents(), ['Allow this extension to send directly?', asked, 'It can add items, open pages and see outline names, headings and what you saved from a web page. Your private notes stay in Outline.', 'Not allowed yet.', 'Allow direct sending', 'Cancel']);
        await direct.locator('.would button', { hasText: 'Cancel' }).click();
        // With no browser to tell, that is said, and nothing of a program that ran well.
        now = { all: [{ id: silent, name: '' }], browsers: [], failed: '', said: '' };
        await direct.locator('p.wrong', { hasText: 'No browser was found on this computer to tell.' }).waitFor();
        assert.deepEqual(await direct.locator('p.wrong').allTextContents(), ['No browser was found on this computer to tell.']);
      } finally { await page.unroute('**/api/extensions'); }
      await page.locator('.tab.set').click(); await page.locator('.looks').waitFor({ state: 'hidden' });
    },
  },
  'Writing': {
    'press anywhere below and write': async (o) => {
      const p = await o.begin('One');
      const box = await o.page.locator('.pane.main .page').boundingBox();
      await o.page.mouse.click(box.x + box.width / 2, box.y + box.height - 60); await o.type('Two');
      await o.is(p, ['One', 'Two']);
    },
    'Enter begins the next line, Tab puts it under the one above, Shift and Tab take it out': async (o) => {
      const p = await o.begin('- One');
      await o.caret('One'); await o.key('Enter'); await o.type('Two'); await o.key('Tab', 'Enter'); await o.type('Three'); await o.key('Enter', 'Shift+Tab'); await o.type('Four');
      await o.is(p, ['li One', '  li Two', '  li Three', 'li Four']);
      await o.caret('Three', false); await o.key('Tab'); await o.is(p, ['li One', '  li Two', '    li Three', 'li Four']);
    },
    'Enter in the middle makes two of a line, Backspace at its beginning one of two': async (o) => {
      const p = await o.begin('One and two');
      await o.caret('One and two'); await o.key('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Enter'); await o.is(p, ['One and ', 'two']); await o.key('Backspace'); await o.is(p, ['One and two']);
    },
    'Enter on an empty point ends the list': async (o) => {
      const p = await o.begin('- One');
      await o.caret('One'); await o.key('Enter', 'Enter'); await o.type('After it'); await o.is(p, ['li One', 'After it']);
    },
    'words taken in what one reads beside, and back at the very same place: what is typed is there': async (o) => {
      const read = await o.begin('Something that is read here', 'Read beside'), p = await o.begin('- One\n- Two', 'Written beside'), { page } = o; await o.go(read, 'beside');
      const spot = (pane, says) => page.locator(`${pane} .line`, { hasText: says }).locator('.words').first().evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return [b.right + 24, b.top + b.height / 2, b.left + 12]; });
      const [x, y] = await spot('.pane.main', 'Two'), [, yy, xx] = await spot('.pane:not(.main)', 'Something'); await page.mouse.click(x, y); await o.type('.');
      await page.mouse.dblclick(xx, yy); assert.equal(await page.evaluate(() => String(getSelection())), 'Something'); await page.waitForTimeout(520); await page.mouse.click(x, y); await o.type('x'); await o.is(p, ['li One', 'li Two.x']);
      await page.locator('.tab.how').click(); await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('.looks .leaves'))); await page.waitForTimeout(520); await page.mouse.click(x, y); await o.type('y'); await o.is(p, ['li One', 'li Two.xy']);
      await page.evaluate(() => { const { desk } = window.outline; desk.shut(desk.panes.at(-1)); });
    },
    'the signs make of a line what they say': async (o) => {
      const p = await o.begin('x');
      await o.caret('x'); await o.key('Backspace');
      for (const [sign, says] of [['# ', 'Large'], ['## ', 'Smaller'], ['### ', 'Smallest']]) { await o.type(sign + says); await o.key('Enter'); }
      await o.type('- a point'); await o.key('Enter', 'Enter'); await o.type('1. a step'); await o.key('Enter', 'Enter'); await o.type('[] to do'); await o.key('Enter', 'Enter'); await o.type('> said'); await o.key('Enter', 'Enter'); await o.type('---'); await o.type('And on');
      await o.is(p, ['h1 Large', 'h2 Smaller', 'h3 Smallest', 'li a point', 'ol a step', '[ ] to do', 'quote said', 'hr ', 'And on']);
    },
    'a slash has all that a line can be, narrowed as one types': async (o) => {
      const p = await o.begin('x'); await o.caret('x'); await o.key('Backspace');
      for (const [q, says] of [['heading', 'So'], ['to do', 'Do it'], ['numbered', 'First'], ['quota', 'Said']]) { await o.type(`/${q}`); await o.page.locator('.names button').first().waitFor(); await o.key('Enter'); await o.type(says); await o.key('Enter'); if (q !== 'heading') await o.key('Enter'); }
      await o.type('/only'); await o.key('Escape'); await o.type(' words');
      await o.is(p, ['h1 So', '[ ] Do it', 'ol First', 'quote Said', '/only words']);
    },
    'the day and the time, by their names': async (o) => {
      const p = await o.begin('It is');
      await o.caret('It is'); await o.type(' /today'); await o.page.locator('.names button').first().waitFor(); await o.key('Enter');
      const [got] = await o.page.evaluate((x) => { window.outline.desk.main.view.page.flush(); return window.outline.mem.page(x).map(({ line }) => line.words); }, p);
      assert.match(got, /^It is \[\[d:\d{4}-\d\d-\d\d\]\]/);
    },
    'what can be done with some words stands over them, and the keys do the same': async (o) => {
      const p = await o.begin('One two three four five six');
      await o.chosen('One two', 'two'); await o.page.locator('.tools button').first().waitFor(); await o.page.locator('.tools button[title^="Bold"], .tools button[aria-label^="Bold"]').first().click();
      for (const [word, keys] of [['three', 'Control+i'], ['four', 'Control+Shift+h'], ['five', 'Control+Shift+x'], ['six', 'Control+e']]) { await o.chosen('One two', word); await o.key(keys); }
      await o.is(p, ['One **two** _three_ ==four== ~~five~~ `six`']);
      await o.chosen('One two', 'two'); await o.key('Control+b'); await o.is(p, ['One two _three_ ==four== ~~five~~ `six`']);
    },
    'signs around words as one types them': async (o) => {
      const p = await o.begin('x'); await o.caret('x'); await o.key('Backspace'); await o.type('So **bold** and _slanted_ and `code` it is');
      await o.is(p, ['So **bold** and _slanted_ and `code` it is']);
      assert.equal(await o.page.locator('.pane.main .line strong, .pane.main .line b').count(), 1, 'it is bold, not two stars');
    },
    'taken back, whatever it was, and done again': async (o) => {
      const p = await o.begin('- One\n- Two\n- Three');
      await o.caret('Two'); await o.key('Tab'); await o.is(p, ['li One', '  li Two', 'li Three']); await o.key('Alt+ArrowUp'); await o.caret('Three'); await o.type(' more'); await o.is(p, ['li One', '  li Two', 'li Three more']);
      await o.key('Control+z'); await o.is(p, ['li One', '  li Two', 'li Three']); await o.key('Control+z'); await o.is(p, ['li One', 'li Two', 'li Three']);
      await o.key('Control+Shift+z', 'Control+Shift+z'); await o.is(p, ['li One', '  li Two', 'li Three more']);
      // A line taken away with all under it.
      await o.caret('One', false); await o.key('Shift+End', 'Backspace'); await o.key('Control+z'); await o.is(p, ['li One', '  li Two', 'li Three more']);
    },
    'up and down, with what is under it': async (o) => {
      const p = await o.begin('- One\n  - Under one\n- Two\n- Three');
      await o.caret('One'); await o.key('Alt+ArrowDown'); await o.is(p, ['li Two', 'li One', '  li Under one', 'li Three']); await o.key('Alt+ArrowDown'); await o.is(p, ['li Two', 'li Three', 'li One', '  li Under one']); await o.key('Alt+ArrowUp', 'Alt+ArrowUp'); await o.is(p, ['li One', '  li Under one', 'li Two', 'li Three']);
    },
    'folded away, and open again': async (o) => {
      await o.begin('- One\n  - Under one\n- Two'); const seen = () => o.line('Under one').isVisible().catch(() => false);
      await o.caret('One'); await o.key('Control+.'); assert.equal(await seen(), false); await o.key('Control+.'); assert.equal(await seen(), true);
      const q = await o.begin('# A\n\nin a\n\n# B\n\nin b'); await o.caret('in a'); await o.key('Control+Shift+.'); await o.page.waitForTimeout(60); assert.deepEqual([await o.line('A').isVisible(), await o.line('in a').isVisible(), await o.line('in b').isVisible()], [true, true, false], 'the headings, and the line one is on'); await o.key('Control+Shift+.'); await o.page.waitForTimeout(60); assert.equal(await o.line('in b').isVisible(), true); await o.is(q, ['h1 A', 'in a', 'h1 B', 'in b']);
    },
    'something to do is done with a press, or with the keys': async (o) => {
      const p = await o.begin('- [ ] Buy oak\n- [ ] Cut it');
      await o.line('Buy oak').locator('.grip').click(); await o.is(p, ['[x] Buy oak', '[ ] Cut it']); await o.caret('Cut it'); await o.key('Control+Enter'); await o.is(p, ['[x] Buy oak', '[x] Cut it']); await o.key('Control+Enter'); await o.is(p, ['[x] Buy oak', '[ ] Cut it']);
    },
    'the next heading, after all that is under this one': async (o) => {
      const p = await o.begin('# A\n\nin a\n\n# B\n\nin b'); await o.caret('in a'); await o.key('Control+Enter'); await o.type('And'); await o.is(p, ['h1 A', 'in a', 'h1 And', 'h1 B', 'in b']);
    },
  },
  'Names': {
    'two brackets and a name lead there; one that is not there yet is made': async (o) => {
      const gears = await o.begin('Teeth', 'Gears'), p = await o.begin('See');
      await o.caret('See'); await o.type(' [[gea'); await o.page.locator('.names button').first().waitFor(); await o.key('Enter'); await o.type('and [[Mills'); await o.page.locator('.names button').first().waitFor(); await o.key('Enter');
      await o.is(p, ['See [[Gears]] and [[Mills]] ']);
      const [, mills] = await o.page.locator('.pane.main .line .place').all(); await mills.click(); await o.page.waitForFunction(() => /^l:/.test(window.outline.desk.main.view.place)); await o.type('First words');
      const at = await o.page.evaluate(() => window.outline.desk.main.view.place); assert.notEqual(at, p); await o.is(at, ['First words']);
      await o.key('Control+['); await o.page.waitForTimeout(60); await o.page.locator('.pane.main .line .place').first().click({ modifiers: ['Control'] }); await o.page.locator('.pane:not(.main) .line', { hasText: 'Teeth' }).waitFor(); assert.equal(await o.page.evaluate(() => window.outline.desk.main.view.place), p, 'it is beside this one'); void gears;
    },
    'the bar for bold and italic is there while one writes, over no words, and what is pressed on it is on what is typed next': async (o) => {
      const p = await o.begin('First line here\n\nSecond line'), bar = o.page.locator('.tools.waits');
      await o.caret('First line here'); await o.type(' and more');
      await o.page.waitForFunction(() => document.querySelector('.tools.waits:not([hidden])'));
      if (process.env.SHOTS) await o.page.screenshot({ path: `${process.env.SHOTS}/bar.png` });
      const over = await o.page.evaluate(() => { const b = document.querySelector('.tools').getBoundingClientRect(); return [...document.querySelectorAll('.pane.main [data-line] .words')].some((w) => { const r = document.createRange(); r.selectNodeContents(w); return [...r.getClientRects()].some((x) => x.width && x.right > b.left && x.left < b.right && x.bottom > b.top && x.top < b.bottom); }); });
      assert.equal(over, false, 'no words are under it');
      await bar.locator('[data-act="b"]').click(); await o.page.waitForFunction(() => document.querySelector('.tools [data-act="b"].on')); await o.type(' strong');
      await o.is(p, ['First line here and more** strong**', 'Second line']);
      await o.page.evaluate(() => { window.outline.mem.own.bar = false; }); await o.type('er'); await o.page.waitForFunction(() => document.querySelector('.tools').hidden);
      await o.page.evaluate(() => { window.outline.mem.own.bar = true; });
    },
    'a picture pressed twice, rapidly, opens a viewer: small, beside it, over nothing else; the next is a key or a press away; in it one press selects, a later one on a spot notes, two rapid ones open another viewer; Escape closes the one that has the keys': async (o) => {
      const { page } = o, p = await o.begin('Lit:'), ids = await o.painted(['#7a9a6b', '#a06b5a', '#5a6ba0']);
      for (const [i, id] of ids.entries()) await o.holds(p, ['One', 'Two', 'Three'][i], id);
      await page.locator(`.pane.main figure[data-thing="${ids[0]}"] img`).dblclick(); const fly = page.locator('.flyout');
      await fly.locator(`.flystage figure[data-thing="${ids[0]}"]`).waitFor(); if (process.env.SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOTS}/viewer.png` }); }
      // Modest, inside its window, and the page under it is as it was: nothing lies over the rest of it.
      const box = await fly.boundingBox(), win = page.viewportSize(); assert.ok(box.width <= win.width * .7 + 1 && box.height <= win.height * .7 + 1 && box.width >= 400 && box.width <= 560, `its size: ${box.width} by ${box.height}`);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= win.width && box.y + box.height <= win.height, 'inside the window');
      assert.equal(await page.locator('.lightbox').count(), 0); assert.equal(await fly.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), true, 'it does not scroll itself');
      for (const name of ['Fill the window', 'Close', 'Open as a page']) await fly.locator(`.flyhead [aria-label="${name}"]`).waitFor();
      assert.equal(await fly.locator('[aria-label="Pop out"], [aria-label="Dock"]').count(), 0, 'one kind of viewer: nothing to pop out or dock');
      assert.equal(await fly.locator('.flynth').textContent(), '1 of 3'); assert.equal(await fly.locator('.flythumb').count(), 3); assert.equal(await fly.locator('.flythumb[aria-current]').getAttribute('data-i'), '0');
      await page.keyboard.press('ArrowRight'); await fly.locator(`.flystage figure[data-thing="${ids[1]}"]`).waitFor(); assert.equal(await fly.locator('.flynth').textContent(), '2 of 3');
      await fly.locator('.flythumb[data-i="2"]').click(); await fly.locator(`.flystage figure[data-thing="${ids[2]}"]`).waitFor(); await fly.locator('.flystep[data-by="-1"]').click(); await fly.locator(`.flystage figure[data-thing="${ids[1]}"]`).waitFor();
      // In the viewer the presses are as on a page. One selects it and writes nothing.
      const pic = await fly.locator('.flystage figure img').boundingBox(), kept = () => page.evaluate((t) => window.outline.mem.page(`t:${t}`).filter(({ line }) => !line.gone).map(({ line }) => [line.words, Math.round(line.at.x * 100)]), ids[1]);
      await page.mouse.click(pic.x + 40, pic.y + 40); await fly.locator('.flystage figure.chosen').waitFor(); await page.waitForTimeout(450); assert.equal(await fly.locator('.flystage .note').count(), 0, 'one press writes nothing'); assert.equal(await page.locator('.flyout').count(), 1);
      // A later press on a spot of it: a note there, the pencil in it, its mark on the spot.
      await page.mouse.click(pic.x + pic.width * .25, pic.y + pic.height * .5); await fly.locator('.flystage .note .ink:focus').waitFor(); await page.keyboard.type('Said of it');
      // While something is written in it, Escape ends the writing and the viewer stays.
      await page.keyboard.press('Escape'); await fly.locator('.flystage .note', { hasText: 'Said of it' }).waitFor(); assert.equal(await fly.count(), 1);
      const at = await kept(); assert.deepEqual(at.map((x) => x[0]), ['Said of it']); assert.ok(Math.abs(at[0][1] - 25) <= 2, `where it was pressed: ${at[0][1]}`);
      const m = await fly.locator('.flystage .note .spot').boundingBox(); assert.ok(Math.abs(m.x + m.width / 2 - (pic.x + pic.width * .25)) <= 8 && Math.abs(m.y + m.height / 2 - (pic.y + pic.height * .5)) <= 10, `its mark is on the spot: ${JSON.stringify(m)}`);
      await fly.locator('.saidnote', { hasText: 'Said of it' }).waitFor();
      // Two rapid presses on it (it is selected): another viewer, a little off from this one, and no stray note or mark.
      const one = await fly.boundingBox(); await page.mouse.dblclick(pic.x + pic.width * .7, pic.y + pic.height * .75); await o.so(() => document.querySelectorAll('.flyout').length === 2); await page.waitForTimeout(450);
      assert.deepEqual((await kept()).map((x) => x[0]), ['Said of it'], 'two rapid presses leave no note'); assert.equal(await page.locator('.flyout .flystage .note').count(), 2, 'the one note, seen in both');
      const boxes = await page.locator('.flyout').evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), el.dataset.thing, el.contains(document.activeElement)]; })); assert.equal(boxes.length, 2);
      assert.ok(Math.abs(boxes[0][0] - boxes[1][0]) + Math.abs(boxes[0][1] - boxes[1][1]) >= 20, `a little off from one another: ${JSON.stringify(boxes)}`); assert.deepEqual(boxes.map((x) => x[2]), [ids[1], ids[1]], 'the same item again is another viewer'); assert.ok(boxes.some((x) => Math.abs(x[0] - one.x) <= 1 && Math.abs(x[1] - one.y) <= 1), 'the first stays where it was');
      assert.deepEqual(boxes.map((x) => x[3]), [true, false], 'the new one has the keys');
      // Escape closes the one that has the keys, only.
      await page.keyboard.press('Escape'); await o.so(() => document.querySelectorAll('.flyout').length === 1); await page.waitForTimeout(150); assert.equal(await fly.count(), 1, 'the other stays');
      await fly.locator('.flyhead h2').click(); await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      await page.locator(`.pane.main figure[data-thing="${ids[1]}"] .note`, { hasText: 'Said of it' }).waitFor();
    },
    'a double press again opens another viewer and never takes the place of one that is open; over eight, the oldest that was not written in gives way': async (o) => {
      const { page } = o, p = await o.begin('Many:'), ids = await o.painted(['#335577', '#775533', '#557733']); for (const [i, id] of ids.entries()) await o.holds(p, ['One', 'Two', 'Three'][i], id);
      const img = (id) => page.locator(`.pane.main figure[data-thing="${id}"] img`), shown = () => page.locator('.flyout').evaluateAll((all) => all.map((el) => el.dataset.thing)), n = () => page.locator('.flyout').count();
      /** Two rapid presses at a place of an item that no viewer lies over. */
      const twice = async (id) => { await img(id).evaluate((el) => el.scrollIntoView({ block: 'center' })); let at = null; for (let i = 0; i < 40 && !at; i++) { await page.waitForTimeout(50); at = await spot(id); } assert.ok(at, 'a place of it is free'); await page.mouse.dblclick(at[0], at[1]); }, spot = (id) => img(id).evaluate((el) => { const r = el.getBoundingClientRect(); if (!el.complete || r.width < 40) return null; for (let y = r.top + 8; y < r.bottom; y += 12) for (let x = r.left + 8; x < r.right; x += 24) if (document.elementFromPoint(x, y)?.closest('figure') === el.closest('figure')) return [x, y]; return null; });
      await twice(ids[0]); await o.so(() => document.querySelectorAll('.flyout').length === 1); await twice(ids[1]); await o.so(() => document.querySelectorAll('.flyout').length === 2); await twice(ids[2]); await o.so(() => document.querySelectorAll('.flyout').length === 3);
      assert.deepEqual((await shown()).sort(), [...ids].sort(), 'three viewers, one for each');
      // None hides another: no two stand at the same place, and each is all inside the window.
      const boxes = await page.locator('.flyout').evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; })), win = page.viewportSize();
      for (const [i, a] of boxes.entries()) { assert.ok(a[0] >= 0 && a[1] >= 0 && a[2] <= win.width + 1 && a[3] <= win.height + 1, 'inside'); for (const b of boxes.slice(i + 1)) assert.ok(Math.abs(a[0] - b[0]) >= 18 || Math.abs(a[1] - b[1]) >= 18, `off from one another: ${JSON.stringify(boxes)}`); }
      if (process.env.SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOTS}/three-viewers.png` }); }
      // One pressed is in front of the others.
      const back = page.locator(`.flyout[data-thing="${ids[0]}"]`); await back.locator('.flyhead h2').click({ position: { x: 3, y: 3 }, force: true }).catch(() => {}); await back.evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
      assert.equal(await page.evaluate((id) => { const all = [...document.querySelectorAll('.flyout')], top = all.reduce((a, b) => (Number(a.style.zIndex) > Number(b.style.zIndex) ? a : b)); return top.dataset.thing === id; }, ids[0]), true, 'pressed, it is in front');
      // Something written in the first; then as many more as there may be, and one over.
      await back.locator('.notebox [aria-label="Write a note"]').click(); await page.keyboard.type('Kept open'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
      for (let i = 3; i < 8; i++) { await page.evaluate(([id, p]) => window.outline.desk.view(id, { page: p }), [ids[1], p]); } assert.equal(await n(), 8);
      const second = await page.evaluate(() => window.outline.desk.flies.filter((f) => !f.wrote)[0].el.dataset.n = 'oldest');
      await page.evaluate(([id, p]) => window.outline.desk.view(id, { page: p }), [ids[2], p]); assert.equal(await n(), 8, 'never more than eight');
      assert.equal(await page.locator('.flyout[data-n="oldest"]').count(), 0, 'the oldest that was not written in gave way'); assert.equal(await back.count(), 1, 'the one that was written in stays'); void second;
      await page.evaluate(() => { for (const f of [...window.outline.desk.flies]) f.close(); }); assert.equal(await n(), 0);
    },
    'the viewer is pulled larger at any side or corner and moved by its head; it opens that size again': async (o) => {
      const { page } = o, p = await o.begin('Size:'), [id] = await o.painted(['#7a9a6b']); await o.holds(p, 'One', id); await page.evaluate(() => localStorage.removeItem('viewer size'));
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); const fly = page.locator('.flyout'); await fly.waitFor(); const a = await fly.boundingBox();
      assert.equal(await fly.locator('.tug').count(), 8); assert.equal(await fly.locator('.tug').first().evaluate((el) => { const s = getComputedStyle(el); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.borderStyle === 'none' && !el.childElementCount; }), true, 'nothing is drawn where it is pulled');
      await page.mouse.move(a.x + 5, a.y + a.height - 5); await page.mouse.down(); await page.mouse.move(a.x - 58, a.y + a.height + 38, { steps: 4 }); await page.mouse.up(); const b = await fly.boundingBox();
      assert.ok(Math.abs(b.width - a.width - 60) <= 3 && Math.abs(b.height - a.height - 40) <= 3 && Math.abs(b.x + b.width - a.x - a.width) <= 2, `pulled at a corner: ${JSON.stringify(b)} from ${JSON.stringify(a)}`);
      await page.mouse.move(b.x + b.width / 2, b.y + 3); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y - 27, { steps: 3 }); await page.mouse.up(); const c = await fly.boundingBox(); assert.ok(Math.abs(c.height - b.height - 30) <= 3, 'pulled at a side');
      await page.mouse.move(c.x + 80, c.y + 20); await page.mouse.down(); await page.mouse.move(c.x + 40, c.y + 50, { steps: 4 }); await page.mouse.up(); const d = await fly.boundingBox(); assert.ok(Math.abs(d.x - c.x + 40) <= 2 && Math.abs(d.y - c.y - 30) <= 2 && Math.abs(d.width - c.width) <= 1, 'moved by its head');
      // Never smaller than can be read, never over more than seven tenths of its window.
      await page.mouse.move(d.x + d.width - 5, d.y + d.height - 5); await page.mouse.down(); await page.mouse.move(d.x + 2000, d.y + 2000, { steps: 3 }); await page.mouse.up(); const big = await fly.boundingBox(), win = page.viewportSize(); assert.ok(big.x + big.width <= win.width + 1 && big.y + big.height <= win.height + 1, 'kept inside the window');
      await page.mouse.move(big.x + big.width - 5, big.y + big.height - 5); await page.mouse.down(); await page.mouse.move(big.x + 260, big.y + 300, { steps: 3 }); await page.mouse.up(); const e = await fly.boundingBox();
      await fly.locator('[aria-label="Close"]').click(); await fly.waitFor({ state: 'detached' });
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); await fly.waitFor(); const again = await fly.boundingBox(); assert.ok(Math.abs(again.width - e.width) <= 2 && Math.abs(again.height - e.height) <= 2, `the size it was left at: ${again.width} by ${again.height}, not ${e.width} by ${e.height}`);
      // Narrow, the notes are under the item.
      const narrow = await fly.evaluate((el) => { el.style.width = '330px'; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { const s = el.querySelector('.flystage').getBoundingClientRect(), n = el.querySelector('.flynotes').getBoundingClientRect(); r(n.top >= s.bottom - 1 && Math.abs(n.left - s.left) <= 1); }))); });
      assert.equal(narrow, true, 'narrow: the notes under the item'); await page.evaluate(() => localStorage.removeItem('viewer size'));
    },
    'the viewer is small until one makes it large: Fill the window and Back to small, by the button and by two presses on its head; pulled by hand it is all of its window; in a window made smaller it is still all in sight': async (o) => {
      const { page } = o, p = await o.begin('Fill:'), [id] = await o.painted(['#7a9a6b']); await o.holds(p, 'One', id); await page.evaluate(() => localStorage.removeItem('viewer size'));
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); const fly = page.locator('.flyout'); await fly.waitFor(); await page.waitForTimeout(200);
      const a = await fly.boundingBox(), desk = await page.locator('.desk').boundingBox(), win = page.viewportSize(), same = (x, y, why) => assert.ok(['x', 'y', 'width', 'height'].every((k) => Math.abs(x[k] - y[k]) <= 1), `${why}: ${JSON.stringify(x)}, not ${JSON.stringify(y)}`);
      assert.ok(a.width <= win.width * .7 + 1 && a.height <= win.height * .7 + 1, 'it opens small');
      // The keys are its own from the first.
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.flyout')), true, 'the keys are in it');
      await fly.locator('.flyhead [aria-label="Fill the window"]').click(); await fly.locator('.flyhead [aria-label="Back to small"]').waitFor(); const whole = await fly.boundingBox();
      assert.ok(whole.x <= desk.x + 1 && whole.y <= desk.y + 1 && whole.height >= desk.height - 1 && whole.width >= desk.width - 60, `all of its window: ${JSON.stringify(whole)} in ${JSON.stringify(desk)}`);
      assert.equal(await fly.evaluate((el) => !el.querySelector('.tug').offsetWidth), true, 'nothing to pull at while it fills');
      // The window made smaller: still all of it, and all in it.
      await page.setViewportSize({ width: 900, height: 620 }); await o.so(() => { const r = document.querySelector('.flyout').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight + 1 && r.height >= innerHeight - 1; });
      await page.setViewportSize(win); await page.waitForTimeout(150);
      await fly.locator('.flyhead [aria-label="Back to small"]').click(); await fly.locator('.flyhead [aria-label="Fill the window"]').waitFor(); same(await fly.boundingBox(), a, 'back where and as large as it was');
      // Two presses on its head do the same, both ways.
      await page.mouse.dblclick(a.x + 200, a.y + 14); await fly.locator('.flyhead [aria-label="Back to small"]').waitFor(); const w2 = await fly.boundingBox(); await page.mouse.dblclick(w2.x + 300, w2.y + 14); await fly.locator('.flyhead [aria-label="Fill the window"]').waitFor(); same(await fly.boundingBox(), a, 'two presses on its head');
      // Small, in a window made smaller than where it stood: it comes in.
      await page.setViewportSize({ width: 700, height: 500 }); await o.so(() => { const r = document.querySelector('.flyout').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
      await page.setViewportSize(win); await page.waitForTimeout(150);
      // By hand, at its corners, as large as all of its window; that is not what it opens at next time.
      let b = await fly.boundingBox(); await page.mouse.move(b.x + 3, b.y + 3); await page.mouse.down(); await page.mouse.move(-50, -50, { steps: 3 }); await page.mouse.up();
      b = await fly.boundingBox(); await page.mouse.move(b.x + b.width - 3, b.y + b.height - 3); await page.mouse.down(); await page.mouse.move(win.width + 50, win.height + 50, { steps: 3 }); await page.mouse.up(); b = await fly.boundingBox();
      assert.ok(b.x <= desk.x + 1 && b.y <= desk.y + 1 && b.height >= desk.height - 1 && b.width >= desk.width - 60, `pulled to all of its window: ${JSON.stringify(b)}`);
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); await fly.waitFor(); const again = await fly.boundingBox(); assert.ok(again.width <= win.width * .7 + 1 && again.height <= win.height * .7 + 1, `it opens small again: ${JSON.stringify(again)}`);
      assert.equal(await fly.locator('.flyhead [aria-label="Fill the window"]').count(), 1, 'and not filling');
      // Opened as a page, it is that page: the viewer does not lie over it.
      await fly.locator('.flyhead [aria-label="Open as a page"]').click(); await fly.waitFor({ state: 'detached' }); await o.so((id) => window.outline.desk.places.includes(`t:${id}`), id);
      await page.evaluate(() => localStorage.removeItem('viewer size'));
    },
    'one press selects an item and opens nothing; the return arrow stands in the page under it, at its left, by the pointer and while it is selected; pressed, or Enter, the pencil is in a line right under it: every kind of item': async (o) => {
      const { page } = o, p = await o.begin('Under:\n- A point before'), [pic] = await o.painted(['#7a9a6b']), film = await o.take(await recorded(page), 'under.webm', 'video/webm'); o.films = [film];
      const card = (await o.ask('/api/take', { url: 'http://x.localhost:9/quay/status/9', html: '<title>@quay</title>', hint: { title: '@quay', by: '@quay', site: 'x.example', about: 'A post with words enough to press on.' } })).id; await o.so((id) => window.outline.mem.things.has(id), card);
      await page.evaluate(() => window.outline.mem.change([['thing', 'underquote01', { kind: 'piece', title: 'A passage', words: 'Words that were said somewhere, kept as a passage.', url: 'http://x.localhost:9/said', site: 'x.example', made: Date.now() }], ['thing', 'underpdf0001', { kind: 'pdf', title: 'A paper.pdf', mime: 'application/pdf', made: Date.now() }], ['thing', 'undersound01', { kind: 'sound', title: 'A song.mp3', mime: 'audio/mpeg', made: Date.now() }]], { keep: false }));
      const kinds = { picture: pic, film, card, quote: 'underquote01', pdf: 'underpdf0001', sound: 'undersound01' };
      for (const [kind, id] of Object.entries(kinds)) await o.holds(p, '', id);
      const arrows = page.locator('.pane.main .underbtn:not([hidden])'), lineOf = (id) => page.evaluate(([p, id]) => window.outline.mem.page(p).find(({ line }) => line.things.includes(id)).line.id, [p, id]);
      /** The line that says this is set in under the item's line, the first there. */
      const first = (id, words) => o.so(([p, id, words]) => { const { mem, desk } = window.outline; for (const x of desk.panes) x.view.page?.flush?.(); const all = mem.page(p), k = all.findIndex(({ line }) => line.things.includes(id)), next = all[k + 1]; return !!next && next.line.words === words && next.depth === all[k].depth + 1 && next.line.up === all[k].line.id; }, [p, id, words]);
      await page.mouse.move(5, 5); assert.equal(await arrows.count(), 0, 'no arrow where no item has the pointer or is selected');
      for (const [kind, id] of Object.entries(kinds)) {
        const fig = page.locator(`.pane.main figure.thing[data-thing="${id}"]`), seen = () => fig.evaluate((el) => el.scrollIntoView({ block: 'center' })); await seen(); await page.waitForTimeout(120);
        // By the pointer: the arrow is in the page, under the item, at its left edge.
        await fig.hover(); await arrows.waitFor(); const a = await arrows.boundingBox(), f = await fig.boundingBox();
        assert.ok((Math.abs(a.x - f.x) <= 4 && a.y >= f.y + f.height - 8 && a.y <= f.y + f.height + 4) || (a.x + a.width <= f.x && a.x >= f.x - 34 && Math.abs(a.y + a.height - (f.y + f.height)) <= 4), `${kind}: the arrow is at its foot, at its left (beside it, or under it where there is no room): ${JSON.stringify(a)} at ${JSON.stringify(f)}`);
        assert.equal(await arrows.getAttribute('aria-label'), 'Write under this'); assert.equal(await arrows.locator('svg path').getAttribute('d'), 'M4 2.500v6.500h8.500M9.500 6l3 3l-3 3', 'a stroke down that turns right');
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2, { steps: 3 }); assert.equal(await arrows.count(), 1, `${kind}: it stays while the pointer goes to it`);
        await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2); await page.keyboard.type(`By the arrow, ${kind}`); await first(id, `By the arrow, ${kind}`);
        // By the keys: one press selects it, nothing opens, the arrow is there with the pointer away; Enter is the same line under it.
        await seen(); await page.waitForTimeout(80); const at = await fig.boundingBox(); await page.mouse.click(at.x + Math.min(30, at.width / 2), at.y + Math.min(20, at.height / 2)); await fig.and(page.locator('.chosen')).waitFor(); await page.mouse.move(5, 5);
        await page.waitForTimeout(450); assert.equal(await page.locator('.flyout').count(), 0, `${kind}: one press opens nothing`); assert.equal(await arrows.count(), 1, `${kind}: selected, it has its arrow`);
        if (kind === 'film') await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return v && !v.paused; });
        await page.keyboard.press('Enter'); await page.keyboard.type(`By Enter, ${kind}`); await first(id, `By Enter, ${kind}`);
        assert.equal(await page.locator('.flyout').count(), 0, `${kind}: Enter is never the viewer`); assert.equal(await page.locator('.pane.main figure.chosen').count(), 0);
        if (kind === 'film') await page.evaluate(() => window.outline.player?.stop?.());
      }
      // It is a point where its neighbours are points.
      const under = await page.evaluate(([p, id]) => { const { mem } = window.outline, all = mem.page(p), k = all.findIndex(({ line }) => line.things.includes(id)); return all[k + 1].line.look; }, [p, pic]); assert.equal(under, 'li', 'a point like its neighbours');
      // An empty line that stands under it already is the one: no second is made.
      const fig = page.locator(`.pane.main figure.thing[data-thing="${card}"]`); await fig.scrollIntoViewIfNeeded(); await fig.hover(); const a = await arrows.boundingBox(); await page.mouse.click(a.x + 8, a.y + 8); await page.mouse.move(5, 5); await fig.hover(); const b = await arrows.boundingBox(); await page.mouse.click(b.x + 8, b.y + 8); await page.keyboard.type('Once');
      await first(card, 'Once'); assert.equal(await page.evaluate((p) => window.outline.mem.page(p).filter(({ line }) => !line.words && !line.things.length).length, p) <= 1, true, 'no empty lines left behind');
      if (process.env.SHOTS) { await page.locator(`.pane.main figure.thing[data-thing="${pic}"]`).scrollIntoViewIfNeeded(); await page.locator(`.pane.main figure.thing[data-thing="${pic}"] img`).click(); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/arrow.png` }); }
    },
    'a card pressed twice, rapidly, opens the viewer and begins no line; pressed once it is selected and nothing opens': async (o) => {
      const { page } = o, p = await o.begin('Twice:'), made = (await o.ask('/api/take', { url: 'http://x.localhost:9/quay/status/9', html: '<title>@quay</title>', hint: { title: '@quay', by: '@quay', site: 'x.example', about: 'A post with words enough to press on.' } })).id;
      await o.so((id) => window.outline.mem.things.has(id), made); await o.holds(p, '', made);
      const name = page.locator(`.pane.main figure[data-thing="${made}"] .said strong`); await name.waitFor(); await page.waitForTimeout(400); /* The row is drawn anew as what the card has comes in. */ let at = null; for (let i = 0; i < 40 && !at; i++) { at = await name.boundingBox().catch(() => null); if (!at) await page.waitForTimeout(50); }
      const lines = () => page.evaluate((p) => { const { mem, desk } = window.outline; for (const x of desk.panes) x.view.page?.flush?.(); return mem.page(p).length; }, p), n = await lines();
      await page.mouse.click(at.x + 10, at.y + 6); await page.locator(`.pane.main figure.chosen[data-thing="${made}"]`).waitFor(); await page.waitForTimeout(500); assert.equal(await page.locator('.flyout').count(), 0, 'pressed once: selected, no viewer');
      await page.mouse.click(5, 300); await page.waitForTimeout(50); assert.equal(await page.locator('.pane.main figure.chosen').count(), 0, 'a press elsewhere takes the selection away');
      await page.mouse.dblclick(at.x + 10, at.y + 6); await page.locator(`.flyout .flystage figure[data-thing="${made}"]`).waitFor(); await page.waitForTimeout(400); assert.equal(await lines(), n, 'pressed twice: no line was begun');
    },
    'a post opens the viewer by its picture and by its name: what it has, where it is from, the way back, and more from there': async (o) => {
      const { page } = o, p = await o.begin('Posts:'), faceOf = (n) => page.evaluate((n) => { const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'); g.fillStyle = ['#39507a', '#7a3950', '#507a39'][n - 1]; g.fillRect(0, 0, 320, 200); return c.toDataURL('image/jpeg'); }, Number(n));
      // Each post has a picture of its own: the same one for different posts of a site would be the site's, and not shown (face.ts).
      const made = []; for (const [n, by] of [['1', '@quayside'], ['2', '@quayside'], ['3', '@other']]) made.push((await o.ask('/api/take', { url: `http://x.localhost:9/${by.slice(1)}/status/${n}`, html: `<title>${by}</title>`, face: await faceOf(n), hint: { title: by, by, site: 'x.example', about: `Post ${n} of ${by}.` } })).id);
      await o.so((ids) => ids.every((id) => window.outline.mem.things.has(id)), made); await page.evaluate((ids) => window.outline.mem.change(ids.map((id) => ['thing', id, { site: 'x.example' }])), made);
      const [pic] = await o.painted(['#a06b5a']); await o.holds(p, 'A post', made[0]); await o.holds(p, 'A picture', pic); await o.holds(p, 'More', made[1], made[2]);
      const card = page.locator(`.pane.main figure[data-thing="${made[0]}"]`), fly = page.locator('.flyout'); await card.waitFor();
      // By its name.
      await card.locator('.said b, .said strong, .said .name, .said a').first().dblclick(); await fly.locator(`.flystage [data-thing="${made[0]}"]`).waitFor(); assert.equal(await o.page.evaluate(() => window.outline.desk.main.view.place.slice(0, 2)), 'l:', 'the page stays');
      assert.match(await fly.locator('.flyhead h2').textContent(), /@quayside/); assert.match(await fly.locator('.flyfrom').textContent(), /x\.example/); assert.match(await fly.locator('.flystage').textContent(), /Post 1 of @quayside/);
      assert.equal(await fly.locator('.flyfrom a').getAttribute('href'), 'http://x.localhost:9/quayside/status/1'); await fly.locator('.flyhead [aria-label="Open in browser"]').waitFor(); await fly.locator('.notebox [aria-label="Write a note"]').waitFor();
      assert.equal(await fly.locator('.flynth').textContent(), '1 of 4');
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // By its picture.
      await page.waitForTimeout(450); await card.locator('img').first().dblclick(); await fly.locator(`.flystage [data-thing="${made[0]}"]`).waitFor();
      // More from where it is from: the Library by source, at that shelf, with what is by the same one.
      assert.match(await fly.locator('.morefrom').getAttribute('aria-label'), /^More from /); await fly.locator('.morefrom').click();
      const wall = page.locator('.pane .wall, .wall').first(); await wall.waitFor(); await o.so(() => localStorage.getItem('wall by') === 'source' && !localStorage.getItem('wall to'));
      await o.so((ids) => { const keys = [...document.querySelectorAll('.wall [data-key^="t:"]')].map((x) => x.dataset.key.slice(2)); return keys.includes(ids[0]) && keys.includes(ids[1]) && !keys.includes(ids[2]); }, made);
      assert.match(await wall.textContent(), /x\.example/);
      // On the card in the page there is the same arrow.
      await o.go(p); await card.locator('button.more').click(); await wall.waitFor(); await o.so((ids) => [...document.querySelectorAll('.wall [data-key^="t:"]')].some((x) => x.dataset.key.slice(2) === ids[1]), made);
    },
    'the viewer says all that was said of an item: a part for each outline it stands in, each note with its time, the latest first, a long one opened in place; one written there is kept': async (o) => {
      const { page } = o, p = await o.begin('First home:', 'First home'), [id] = await o.painted(['#6b8f7a']), long = `${'A long note that goes on. '.repeat(24)}The very end of it.`;
      const q = (await o.put({ to: 'Second home', md: 'Elsewhere:' })).page; await o.so((t) => window.outline.mem.libraries.has(t.slice(2)), q);
      await page.evaluate(([p, q, id, long]) => { const { mem } = window.outline, now = Date.now(), D = 864e5; mem.change([
        ['line', 'saidhome0001', { page: p, up: '', pos: 'zx', words: 'In the first', things: [id], made: now - 9 * D }],
        ['line', 'saidhome001a', { page: p, up: 'saidhome0001', pos: 'a', words: 'An early note under it', things: [], made: now - 8 * D }],
        ['line', 'saidhome001b', { page: p, up: 'saidhome0001', pos: 'b', words: 'A later note under it', things: [], made: now - 2 * D }],
        ...Array.from({ length: 10 }, (_, i) => ['line', `saidmany00${i}`, { page: p, up: 'saidhome0001', pos: `c${i}`, words: `Point ${i + 1} of ten`, things: [], made: now - 7 * D + i * 1000 }]),
        ['line', 'saidhome0002', { page: q, up: '', pos: 'zx', words: '', things: [id], made: now - 5 * D }],
        ['line', 'saidhome002a', { page: q, up: 'saidhome0002', pos: 'a', words: long, things: [], made: now - 4 * D }],
      ], { keep: false }); }, [p, q, id, long]);
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); const fly = page.locator('.flyout'); await fly.waitFor();
      const parts = fly.locator('.saidin'); await o.so(() => document.querySelectorAll('.flyout .saidin').length === 2);
      assert.deepEqual(await parts.locator('.saidwhere').allTextContents(), ['First home', 'Second home'], 'the one last written in first');
      // Every note, not the first eight; the latest first; each with its time.
      const first = await parts.nth(0).locator('.saidnote p').allTextContents(); assert.equal(first.length, 13, `all of them: ${first.length}`); assert.equal(first[0], 'A later note under it'); assert.deepEqual(first.slice(-2), ['An early note under it', 'In the first']); assert.ok(first.includes('Point 10 of ten'));
      assert.equal(await parts.nth(0).locator('.saidnote time').count(), 13); assert.match(await parts.nth(0).locator('.saidnote time').first().textContent(), /^\d{1,2} \w{3} \d{4}, \d\d:\d\d$/);
      // The list scrolls in its column; the viewer does not.
      assert.equal(await fly.locator('.saidlist').evaluate((el) => el.scrollHeight > el.clientHeight + 20 && getComputedStyle(el).overflowY === 'auto'), true, 'the notes scroll'); assert.equal(await fly.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), true);
      // A long one is cut, and opens where it is.
      const cut = parts.nth(1).locator('.saidnote.cut'); await cut.waitFor(); const low = await cut.locator('p').evaluate((el) => el.clientHeight), more = cut.locator('.showmore'); assert.equal(await more.textContent(), 'Show more'); assert.equal(await cut.locator('p').evaluate((el) => el.scrollHeight > el.clientHeight + 4), true, 'cut');
      await more.scrollIntoViewIfNeeded(); await more.click(); const whole = parts.nth(1).locator('.saidnote').first(); assert.equal(await whole.evaluate((el) => el.classList.contains('cut')), false); assert.ok(await whole.locator('p').evaluate((el) => el.clientHeight) > low + 20); assert.match(await whole.locator('p').textContent(), /The very end of it\.$/); assert.equal(await whole.locator('.showmore').textContent(), 'Show less');
      // Written in its box, it is a note on the item, in the outline it was opened from.
      await fly.locator('.notebox [aria-label="Write a note"]').click(); await page.keyboard.type('Written in the viewer'); await page.keyboard.press('Enter');
      await o.so((id) => window.outline.mem.page(`t:${id}`).some(({ line }) => line.words === 'Written in the viewer' && line.in === 'saidhome0001'), id); assert.equal(await parts.nth(0).locator('.saidnote p').first().textContent(), 'Written in the viewer');
      // While one writes there, the arrows are the caret's and Escape only ends the writing.
      await fly.locator('.notebox [aria-label="Write a note"]').click(); await page.keyboard.type('ab'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Escape'); assert.equal(await fly.count(), 1); await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // The name of an outline leads to it.
      await page.locator(`.pane.main figure[data-thing="${id}"] img`).dblclick(); await fly.waitFor(); await fly.locator('.saidwhere', { hasText: 'Second home' }).click(); await o.so((q) => window.outline.desk.main.view.place === q, q);
      // It stays until it is closed, small, also with another page under it.
      await page.waitForTimeout(200); assert.equal(await fly.count(), 1, 'it stays open'); assert.equal(await fly.locator('.flyhead [aria-label="Fill the window"]').count(), 1);
      // One that fills the window is small again when one is led elsewhere from it: what was asked for is not hidden under it.
      await fly.locator('.flyhead [aria-label="Fill the window"]').click(); await fly.locator('.flyhead [aria-label="Back to small"]').waitFor(); await fly.locator('.saidwhere', { hasText: 'First home' }).click(); await o.so((p) => window.outline.desk.main.view.place === p, p); await fly.locator('.flyhead [aria-label="Fill the window"]').waitFor();
      await fly.locator('.flyhead [aria-label="Close"]').click(); await fly.waitFor({ state: 'detached' });
    },
    'the arrow of an item that is selected stays at its foot when the page grows over it; the buttons of an item do not come back by a pointer that has left the page': async (o) => {
      const { page } = o, p = await o.begin('Stays:\n- A point before'), [a, b] = await o.painted(['#7a9a6b', '#6b7a9a']); await o.holds(p, '', a); await o.holds(p, '', b);
      const fig = (id) => page.locator(`.pane.main figure.thing[data-thing="${id}"]`), arrow = page.locator('.pane.main .underbtn:not([hidden])'), acts = page.locator('.pane.main .itemacts:not([hidden])');
      await fig(a).locator('img').waitFor(); await fig(a).evaluate((el) => el.scrollIntoView({ block: 'start' })); await page.waitForTimeout(150);
      const fa = await fig(a).boundingBox(); await page.mouse.click(fa.x + 60, fa.y + 40); await arrow.waitFor(); await page.mouse.move(5, 300);
      const off = async () => { const r = await arrow.boundingBox(), f = await fig(a).boundingBox(); return Math.round(r.y + r.height - (f.y + f.height)); }, was = await off();
      // Lines come over it (written on another computer, say): the item is lower, and its arrow with it.
      await page.evaluate((p) => { const { mem } = window.outline; mem.change([1, 2, 3].map((n) => ['line', `stays${n}${Math.random().toString(36).slice(2, 8)}`, { page: p, words: `Come over it ${n}`, look: 'li', pos: `a${n}`, made: Date.now() }]), { keep: false }); }, p);
      await page.locator('.pane.main .line').filter({ hasText: 'Come over it 3' }).waitFor(); await page.waitForTimeout(250);
      assert.equal(await off(), was, 'the arrow is at the foot of its item still');
      // The pointer on the other item brings its buttons; gone from the page (to the names at the side) they go, and the page moving does not bring them back.
      await fig(b).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(150); await fig(b).hover(); await acts.waitFor();
      const side = page.viewportSize().width - 4; await page.mouse.move(side, 300); await acts.waitFor({ state: 'hidden' });
      await page.locator('.pane.main .page').first().evaluate((el) => { el.scrollTop += 6; }); await page.waitForTimeout(250);
      assert.equal(await acts.count(), 0, 'no buttons by a pointer that is not there');
    },
    'three presses that are not taken for one another, in the page: one selects; two rapid ones open the viewer and leave no note; a later one on a spot of a picture that is selected begins a note there; a film plays at one press': async (o) => {
      const { page } = o, p = await o.begin('Presses:'), [id] = await o.painted(['#7a9a6b']); o.films = [await o.take(await recorded(page), 'twice.webm', 'video/webm')]; await o.holds(p, 'A picture', id); await o.holds(p, 'A film', o.films[0]);
      const img = page.locator(`.pane.main figure[data-thing="${id}"] img`); await img.waitFor(); const pic = await img.boundingBox(), notes = () => page.evaluate((id) => window.outline.mem.page(`t:${id}`).filter(({ line }) => !line.gone).length, id), fly = page.locator('.flyout');
      // One press: selected, a clear mark, nothing opens and nothing is written.
      await page.mouse.click(pic.x + pic.width * .5, pic.y + pic.height * .25); await page.locator(`.pane.main figure.chosen[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(500);
      assert.equal(await fly.count(), 0, 'one press opens nothing'); assert.equal(await page.locator('.pane.main figure .note').count(), 0, 'and writes nothing');
      assert.notEqual(await page.locator(`.pane.main figure.chosen[data-thing="${id}"]`).evaluate((el) => getComputedStyle(el).outlineStyle), 'none', 'the mark of what is selected');
      // A later press on a spot of it: a note there, the pencil in it, and its mark stays on the spot.
      await page.mouse.click(pic.x + pic.width * .5, pic.y + pic.height * .25); await page.locator('.pane.main figure .note .ink:focus').waitFor(); await page.keyboard.type('On the spot'); await page.keyboard.press('Escape');
      await o.so((id) => window.outline.mem.page(`t:${id}`).some(({ line }) => line.words === 'On the spot' && Math.abs(line.at.x - .5) < .03 && Math.abs(line.at.y - .25) < .05), id);
      const spot = page.locator(`.pane.main figure[data-thing="${id}"] .note .spot`); await spot.waitFor(); const m = await spot.boundingBox(); assert.ok(Math.abs(m.x + m.width / 2 - (pic.x + pic.width * .5)) <= 8 && Math.abs(m.y + m.height / 2 - (pic.y + pic.height * .25)) <= 14, `the mark is on the spot that was pressed: ${JSON.stringify(m)}`);
      assert.equal(await fly.count(), 0, 'and no viewer');
      // A press elsewhere takes the selection away.
      await page.mouse.click(5, 400); await o.so(() => !document.querySelector('.pane.main figure.chosen'));
      // Two rapid presses, on one that is not selected and on one that is: the viewer, and never a stray note or mark.
      const n = await notes();
      await page.mouse.dblclick(pic.x + pic.width * .2, pic.y + pic.height * .7); await fly.locator(`.flystage figure[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(500); assert.equal(await notes(), n, 'two rapid presses leave no note'); assert.equal(await page.locator('.pane.main figure .note').count(), 1, 'nor a mark');
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      await page.mouse.click(pic.x + pic.width * .2, pic.y + pic.height * .7); await page.locator(`.pane.main figure.chosen[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(450); assert.equal(await notes(), n);
      await page.mouse.dblclick(pic.x + pic.width * .2, pic.y + pic.height * .7); await fly.locator(`.flystage figure[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(500); assert.equal(await notes(), n, 'two rapid presses on what is selected: the viewer, no note'); assert.equal(await page.locator('.pane.main figure .note').count(), 1);
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // The second of two presses comes after the note was begun, yet soon enough for the system to call them a double press: the empty note is put away, and it is the viewer.
      await page.mouse.click(5, 400); await page.mouse.click(pic.x + pic.width * .6, pic.y + pic.height * .6); await page.locator(`.pane.main figure.chosen[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(700);
      await page.mouse.click(pic.x + pic.width * .6, pic.y + pic.height * .6); await page.locator('.pane.main figure .note .ink:focus').waitFor(); await page.mouse.click(pic.x + pic.width * .6, pic.y + pic.height * .6, { clickCount: 2 });
      await fly.locator(`.flystage figure[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(400); assert.equal(await notes(), n, 'a slow double press leaves no note either'); assert.equal(await page.locator('.pane.main figure .note').count(), 1, 'nor an empty one on the picture');
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // Space on what is selected opens the viewer from the keys.
      await page.mouse.click(5, 400); await page.mouse.click(pic.x + pic.width * .2, pic.y + pic.height * .7); await page.locator(`.pane.main figure.chosen[data-thing="${id}"]`).waitFor(); await page.keyboard.press(' '); await fly.locator(`.flystage figure[data-thing="${id}"]`).waitFor(); await page.waitForTimeout(450); assert.equal(await notes(), n, 'Space opens, and the press that selected writes nothing');
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // A film: one press plays it where it stands, and selects it.
      const film = page.locator(`.pane.main figure[data-thing="${o.films[0]}"]`); await film.scrollIntoViewIfNeeded(); await film.click(); await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return v && !v.paused; });
      await page.locator(`.pane.main figure.chosen[data-thing="${o.films[0]}"]`).waitFor(); assert.equal(await fly.count(), 0);
      // A later press on a spot of the film, selected and playing: a note on that spot at the moment it shows; it stands still for it, and the press did not stop and start it.
      await page.waitForTimeout(500); const fb = await film.boundingBox(); await page.mouse.click(fb.x + fb.width * .3, fb.y + fb.height * .5); await page.locator('.pane.main figure .note .ink:focus').waitFor(); assert.equal(await page.evaluate(() => document.querySelector('.pane.main .screen video').paused), true, 'still while it is written on');
      await page.keyboard.type('In the film'); await page.keyboard.press('Escape');
      const on = await page.evaluate((id) => window.outline.mem.page(`t:${id}`).filter(({ line }) => !line.gone).map(({ line }) => [line.words, Math.round(line.at.x * 10), typeof line.at.t]), o.films[0]); assert.deepEqual(on, [['In the film', 3, 'number']]);
      // Two rapid presses on the film open a viewer for it, and leave no note.
      await page.mouse.dblclick(fb.x + fb.width * .7, fb.y + fb.height * .3); await fly.locator(`.flystage figure[data-thing="${o.films[0]}"]`).waitFor(); await page.waitForTimeout(450);
      assert.equal(await page.evaluate((id) => window.outline.mem.page(`t:${id}`).filter(({ line }) => !line.gone).length, o.films[0]), 1, 'no stray note on the film');
    },
    'with an item of a page stand its buttons, in plain words, by the pointer and by the keys: open, a line under it, the web and its copy, more from there': async (o) => {
      const { page } = o, p = await o.begin('Buttons:'), [kept] = await o.painted(['#7a9a6b']);
      await page.evaluate(([p, kept]) => { const { mem } = window.outline; mem.change([['thing', kept, { url: 'http://pics.localhost:9/kept', site: 'pics.example' }], ['thing', 'onlyweb00001', { kind: 'picture', title: 'Only on the web', src: 'http://pics.localhost:9/a.png', url: 'http://pics.localhost:9/a', site: 'pics.example', mime: 'image/png', w: 600, h: 400, made: Date.now() }], ['line', 'buttons00001', { page: p, up: '', pos: 'zx', words: 'Kept', things: [kept], made: Date.now() }], ['line', 'buttons00002', { page: p, up: '', pos: 'zy', words: 'Not kept', things: ['onlyweb00001'], made: Date.now() }]], { keep: false }); }, [p, kept]);
      const it = page.locator(`.pane.main figure[data-thing="${kept}"]`), acts = page.locator('.pane.main .itemacts'); await it.locator('img').waitFor(); await it.hover();
      await acts.locator('[aria-label="Open"]').waitFor(); const names = await acts.locator('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
      assert.deepEqual(names, ['Open', 'Write under this', 'Open in browser', 'Kept on this computer', 'More from pics.example', 'Hide', 'Remove…']);
      assert.equal(await acts.locator('button').evaluateAll((all) => all.every((b) => b.title && b.getAttribute('aria-label') && !/^\W*$/.test(b.title))), true, 'each says what it does');
      assert.equal(await acts.locator('.keeps').getAttribute('data-state'), 'kept');
      // The globe opens where it is from, in one's own browser.
      await page.evaluate(() => { window.went = []; window.was = window.open; window.open = (u, ...how) => { window.went.push([u, ...how]); return null; }; }); await acts.locator('[aria-label="Open in browser"]').click(); assert.deepEqual(await page.evaluate(() => { window.open = window.was; return window.went; }), [['http://pics.localhost:9/kept', '_blank', 'noopener,noreferrer']], 'and tells the site nothing of where one came from');
      // One that is only on the web: asked for, it is being fetched; this site is not there, and that is said, to be tried again.
      const web = page.locator('.pane.main figure[data-thing="onlyweb00001"]'); await web.scrollIntoViewIfNeeded(); const keep = acts.locator('.keeps'); for (let n = 0; n < 5; n++) { await page.mouse.move(5, 5); await web.hover(); if (await acts.locator('[aria-label="Keep a copy"]').waitFor({ timeout: 1200 }).then(() => true, () => false)) break; } await acts.locator('[aria-label="Keep a copy"]').waitFor(); assert.equal(await keep.getAttribute('data-state'), 'web');
      await keep.click(); await o.so(() => document.querySelector('.pane.main .itemacts .keeps')?.getAttribute('aria-label') === 'It could not be fetched. Try again');
      // Without a pointer: the menu key on the line the pencil is in, then the arrows; Escape puts them away.
      await page.mouse.move(5, 5); await o.caret('Kept'); await page.keyboard.press('Shift+F10'); await o.so(() => document.activeElement?.getAttribute('aria-label') === 'Open' && !document.querySelector('.pane.main .itemacts').hidden);
      await page.keyboard.press('ArrowRight'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Write under this'); await page.keyboard.press('Escape'); await o.so(() => document.querySelector('.pane.main .itemacts').hidden);
      // "Open" is the viewer, with the same two in its head.
      await page.keyboard.press('Shift+F10'); await page.keyboard.press('Enter'); const fly = page.locator('.flyout'); await fly.locator(`.flystage figure[data-thing="${kept}"]`).waitFor();
      assert.equal(await fly.locator('.flyhead .keeps').getAttribute('aria-label'), 'Kept on this computer'); await fly.locator('.flyhead [aria-label="Open in browser"]').waitFor(); await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
      // "Write under this" is the return arrow's line under it, the pencil in it.
      await it.hover(); await acts.locator('[aria-label="Write under this"]').click(); await page.keyboard.type('From the button'); await o.so((p) => { const { mem, desk } = window.outline; for (const x of desk.panes) x.view.page?.flush?.(); return mem.page(p).some(({ line }) => line.words === 'From the button' && line.up === 'buttons00001'); }, p);
    },
    'in the Library an item pressed once is selected and nothing opens; pressed twice, or Space, opens the viewer beside it, with the others as they are shown there a step away': async (o) => {
      const { page } = o, p = await o.begin('Shelves:'), ids = await o.painted(['#335577', '#775533', '#557733']); for (const [i, id] of ids.entries()) await o.holds(p, `Shelf ${i}`, id);
      await page.evaluate((ids) => { localStorage.setItem('wall by', 'time'); window.outline.mem.change(ids.map((id, i) => ['thing', id, { title: `Shelfpicture ${i}` }])); }, ids); await o.go('wall:Shelfpicture'); const wall = page.locator('.pane .wall').first(); await wall.locator(`[data-key="t:${ids[0]}"]`).first().waitFor();
      const shown = await wall.locator('[data-key^="t:"]').evaluateAll((all) => [...new Set(all.map((x) => x.dataset.key.slice(2)))]), at = shown.indexOf(ids[1]); assert.ok(at >= 0);
      await wall.locator(`[data-key="t:${ids[1]}"]`).first().dblclick(); const fly = page.locator('.flyout'); await fly.locator(`.flystage figure[data-thing="${ids[1]}"]`).waitFor();
      assert.equal(await wall.isVisible(), true, 'the Library stays'); assert.match(await fly.locator('.flynth').textContent(), /^\d+ of \d+$/);
      const run = await page.evaluate(() => window.outline.desk.fly.seen.run); assert.ok(run.includes(ids[0]) && run.includes(ids[2]) && run.indexOf(ids[1]) >= 0, 'the run is what the Library shows');
      const next = run[run.indexOf(ids[1]) + 1], before = run[run.indexOf(ids[1]) - 1];
      if (next) { await page.keyboard.press('ArrowRight'); await fly.locator(`.flystage [data-thing="${next}"]`).waitFor(); await page.keyboard.press('ArrowLeft'); }
      if (before) { await page.keyboard.press('ArrowLeft'); await fly.locator(`.flystage [data-thing="${before}"]`).waitFor(); }
      await page.keyboard.press('Escape'); await fly.waitFor({ state: 'detached' });
    },
    'a film in the viewer is the page’s one film: it goes on from its moment there, at the next item it is still, and back on the page it is where it was': async (o) => {
      const { page } = o, p = await o.begin('Film:'), [pic] = await o.painted(['#335577']), film = await o.take(await recorded(page, { secs: 4 }), 'viewed.webm', 'video/webm'); await o.holds(p, 'A film', film); await o.holds(p, 'A picture', pic);
      const fig = page.locator(`.pane.main figure[data-thing="${film}"]`); await fig.waitFor(); await fig.click(); await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return v && !v.paused && v.currentTime > .3; });
      await page.evaluate(() => { window.film = document.querySelector('.screen video'); });
      await fig.hover(); await page.locator('.pane.main .itemacts [aria-label="Open"]').click(); const fly = page.locator('.flyout'); await fly.locator(`.flystage figure[data-thing="${film}"]`).waitFor();
      await o.so(() => document.querySelector('.flyout .flystage video') === window.film && !window.film.paused && window.film.currentTime > .3); assert.equal(await page.evaluate(() => document.querySelectorAll('video.playing, .screen video').length), 1, 'one film');
      // One press on it selects it, and it stands still (a press plays a film or stops it, as on a page).
      const stage = fly.locator('.flystage figure'); await stage.click({ position: { x: 50, y: 40 } }); await fly.locator('.flystage figure.chosen').waitFor(); await o.so(() => window.film.paused); await page.waitForTimeout(450);
      const t0 = await page.evaluate(() => window.film.currentTime);
      // A later press on a spot of it, selected: a note on that spot at the moment it shows; the press does not play it.
      const fb = await stage.boundingBox(); await page.mouse.click(fb.x + fb.width * .6, fb.y + fb.height * .4); await fly.locator('.flystage .note .ink:focus').waitFor(); assert.equal(await page.evaluate(() => window.film.paused), true, 'the press did not play it');
      await page.keyboard.type('At this moment'); await page.keyboard.press('Escape'); await fly.locator('.flystage .note .spot').waitFor();
      const on = await page.evaluate((id) => window.outline.mem.page(`t:${id}`).filter(({ line }) => !line.gone).map(({ line }) => [line.words, Math.round(line.at.x * 10), line.at.t]), film); assert.equal(on.length, 1); assert.deepEqual(on[0].slice(0, 2), ['At this moment', 6]); assert.equal(on[0][2], Math.floor(t0), 'the moment it showed');
      assert.equal(await fly.count(), 1); assert.equal(await page.evaluate(() => window.film.paused), true);
      // The next item: the film is on its page again, still, at its moment.
      await page.keyboard.press('ArrowRight'); await fly.locator(`.flystage figure[data-thing="${pic}"]`).waitFor(); await o.so(() => !!document.querySelector('.pane.main .line video') && document.querySelector('.pane.main .line video') === window.film);
      const t1 = await page.evaluate(() => [window.film.paused, window.film.currentTime]); assert.equal(t1[0], true); assert.ok(t1[1] >= t0 - .05 && t1[1] < t0 + 1.2, `where it was: ${t1[1]}, from ${t0}`);
      // Back to it, and closed while it plays: it plays on, on the page.
      await page.keyboard.press('ArrowLeft'); await o.so(() => document.querySelector('.flyout .flystage video') === window.film); await fly.locator('.flystage figure').click({ position: { x: 50, y: 40 } }); await o.so(() => !window.film.paused);
      await fly.locator('[aria-label="Close"]').click(); await fly.waitFor({ state: 'detached' }); await o.so(() => document.querySelector('.pane.main .line video') === window.film && !window.film.paused);
    },
    'over an item stand hide and remove; removing asks first and can be taken back': async (o) => {
      const p = await o.begin('Words before'), { page } = o;
      const id = await page.evaluate(async (at) => { const { mem } = window.outline, id = 'itemtest01'; mem.change([['thing', id, { kind: 'page', url: 'https://a.test/x', title: 'A thing to remove', site: 'a.test', made: Date.now() }], ['line', 'itemline01', { page: at, up: '', pos: 'zz', words: '', things: [id], made: Date.now() }]]); return id; }, p);
      const it = page.locator(`.pane.main figure[data-thing="${id}"]`), acts = page.locator('.itemacts');
      await it.waitFor(); await it.hover(); await acts.locator('[aria-label="Hide"]').waitFor();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/item.png` });
      await acts.locator('[aria-label="Hide"]').click(); await page.locator(`.pane.main figure.lead[data-thing="${id}"]`).waitFor();
      await it.hover(); await acts.locator('[aria-label="Show it again"]').click(); await page.locator(`.pane.main figure:not(.lead)[data-thing="${id}"]`).waitFor();
      await page.mouse.move(5, 5); await it.hover(); await acts.locator('[aria-label="Remove…"]').click(); await acts.locator('button', { hasText: 'Cancel' }).click(); assert.equal(await it.count(), 1);
      await acts.locator('[aria-label="Remove…"]').click();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask.png` });
      await acts.locator('.sure').click(); await it.waitFor({ state: 'detached' });
      await page.locator('.undoes button').click(); await it.waitFor();
    },
    'the gear after Aa and the grid opens where it is kept, and closes it again': async (o) => {
      const { page } = o, last = await page.evaluate(() => [...document.querySelectorAll('.strip .last > .tab')].map((t) => t.className.replace(/^tab /, '').split(' ')[0]));
      assert.deepEqual(last.slice(-3), ['how', 'all', 'set']);
      await page.locator('.tab.set').click(); await page.locator('.looks .where-kept').waitFor();
      await page.locator('.tab.set').click(); await page.locator('.looks').waitFor({ state: 'hidden' });
    },
    'the bar over a page is one bar from side to side, also behind the names, and lies over nothing of the page': async (o) => {
      await o.begin('Gears', 'Barred');
      // In the app the names lie over the side of the page at the edge, 54 px wide at the size they were seen at: here the room for them is given by hand.
      const read = (edge) => o.page.evaluate((edge) => { document.body.style.setProperty('--edge', edge); const p = [...document.querySelectorAll('.desk > .pane')].at(-1), r = p.getBoundingClientRect(), h = p.querySelector('.head').getBoundingClientRect(), b = p.querySelector('.body').getBoundingClientRect(), last = [...p.querySelectorAll('.head .act')].at(-1).getBoundingClientRect(), out = { head: [h.left - r.left, r.right - h.right], under: b.top - h.bottom, body: r.right - b.right, last: r.right - last.right, over: document.elementFromPoint(h.left + 40, h.bottom + 6)?.closest('.head, .body')?.className }; document.body.style.removeProperty('--edge'); return out; }, edge);
      const a = await read('54px'), b = await read('0px');
      assert.deepEqual([a.head, b.head], [[0, 0], [0, 0]], 'it begins and ends where the pane does, with names beside it or without');
      assert.ok(a.under >= 0 && a.over === 'body', `the page begins under it: ${JSON.stringify(a)}`);
      assert.ok(Math.abs(a.body - 54) < 1 && Math.abs(a.last - b.last - 54) < 1, `what is on the page, and the last sign of the bar, keep clear of the names: ${JSON.stringify([a, b])}`);
    },
    'a day kept at the edge by an older Outline is no outline: it says “Library”, once, never its date, and leads to the Library by date': async (o) => {
      await o.begin('Gears', 'Pinned');
      await o.page.evaluate(() => window.outline.mem.change([['line', 'daypin000001', { page: 'edge', pos: 'k', words: '[[d:2026-12-29]]', made: Date.now() }], ['line', 'daypin000002', { page: 'edge', pos: 'l', words: '[[d:2026-12-28]]', made: Date.now() }]], { keep: false }));
      const pin = o.page.locator('.strip .sliver[data-to="when"]'); await pin.first().waitFor();
      assert.equal(await pin.count(), 1, 'one name for it, however many days were kept');
      assert.equal((await pin.innerText()).trim(), 'Library');
      assert.deepEqual((await o.page.locator('.strip').evaluate((el) => [...el.querySelectorAll('.tab')].map((t) => `${t.textContent} ${t.getAttribute('aria-label') ?? ''} ${t.title} ${t.dataset.to}`))).filter((x) => /2026-12-2\d/.test(x)), [], 'no date as a name at the edge');
      await pin.click(); await o.page.locator('.wall .sorts button.on[data-by="time"]').waitFor();
    },
    'an outline is pinned to the edge once, however often the sign for it is pressed, and has one name there': async (o) => {
      const to = await o.begin('Gears', 'Pinned'), pins = o.page.locator(`.strip .sliver[data-to="${to}"]`), pin = o.page.locator('.pane.main .head .act[aria-label="Pin to the strip"]');
      // What each sign over the page does is said under it.
      await pin.hover(); await o.page.locator('.tip', { hasText: 'Pin to the strip' }).waitFor(); await o.page.mouse.move(400, 500); await o.page.locator('.tip').waitFor({ state: 'detached' });
      for (let i = 0; i < 3; i++) { await pin.click(); await o.page.waitForTimeout(120); }
      assert.equal(await pins.count(), 1); assert.equal(await o.page.locator(`.strip [data-to="${to}"]`).count(), 1, 'and not once more among the outlines'); await o.page.locator('.pane.main .says', { hasText: 'pinned to the strip already' }).waitFor();
      // Pinned three times by an older Outline: one name, and taken off, all of them are.
      const made = () => o.page.evaluate((to) => window.outline.mem.page('edge').filter(({ line }) => line.words === `[[${to}]]`).length, to);
      await o.page.evaluate((to) => { const { mem } = window.outline; mem.change([1, 2].map((n) => ['line', `again${n}`, { page: 'edge', pos: `zz${n}`, words: `[[${to}]]`, made: Date.now() }]), { keep: false }); }, to);
      await o.so((to) => window.outline.mem.page('edge').filter(({ line }) => line.words === `[[${to}]]`).length === 3, to); await o.page.waitForTimeout(150); assert.equal(await pins.count(), 1);
      await o.page.evaluate((id) => window.outline.unhand(id), await pins.getAttribute('data-line'));
      await o.so((to) => !window.outline.mem.page('edge').some(({ line }) => line.words === `[[${to}]]`), to); assert.equal(await made(), 0); assert.equal(await o.page.locator(`.strip .lib[data-to="${to}"]`).count(), 1, 'its name is among the outlines again');
    },
    'a name shows what is behind it to a pointer that rests on it': async (o) => {
      await o.begin('Said behind it', 'Behind'); await o.begin('Look at [[Behind]]'); await o.line('Look at').locator('.place').hover(); await o.page.locator('.peek', { hasText: 'Said behind it' }).waitFor(); await o.page.mouse.move(5, 5);
    },
    'the lines that name an outline are at its foot, and those that only say it are linked with a press': async (o) => {
      const cogs = await o.begin('What they are', 'Cogs'), a = await o.begin('We need [[Cogs]] here'), b = await o.begin('Cogs are everywhere'); await o.go(cogs);
      const foot = o.page.locator('.pane.main .foot'); await foot.locator('button', { hasText: 'named in 1 line' }).click(); await foot.locator('.said', { hasText: 'We need' }).waitFor();
      await foot.locator('button', { hasText: 'said in 1 more' }).click(); await foot.locator('.join').first().click(); await o.is(b, ['[[Cogs]] are everywhere']); await foot.locator('button', { hasText: 'named in 2 lines' }).waitFor(); await o.key('Control+z'); await o.is(b, ['Cogs are everywhere']); void a;
    },
    'an outline is made of the line one is on, and a name of some words': async (o) => {
      const p = await o.begin('- Wheels\n  - Oak\n  - Iron\n- The mill turns'); await o.caret('Wheels'); await o.key('Control+Shift+Enter'); await o.is(p, ['li [[Wheels]]', 'li The mill turns']);
      const wheels = await o.page.evaluate(() => `l:${[...window.outline.mem.libraries.values()].find((l) => l.name === 'Wheels').id}`); await o.is(wheels, ['li Oak', 'li Iron']);
      await o.chosen('The mill turns', 'mill'); await o.key('Control+Shift+Enter'); await o.is(p, ['li [[Wheels]]', 'li The [[mill]] turns']);
      await o.key('Control+z', 'Control+z'); await o.is(p, ['li Wheels', '  li Oak', '  li Iron', 'li The mill turns']);
    },
    'a line dragged to another outline stands in both, and is one line': async (o) => {
      const to = await o.begin('Here already', 'Other'), p = await o.begin('Carried over\n\nStays'), grip = await o.line('Carried over').locator('.grip').boundingBox(), tab = await o.page.locator(`.strip [data-to="${to}"]`).boundingBox();
      await o.page.mouse.move(grip.x + grip.width / 2, grip.y + 12); await o.page.mouse.down(); await o.page.mouse.move(grip.x + 60, grip.y + 40, { steps: 4 }); await o.page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2, { steps: 8 }); await o.page.waitForTimeout(80); await o.page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2 + 1); await o.page.mouse.up();
      await o.is(to, ['Here already', 'Carried over']); await o.is(p, ['Carried over', 'Stays']); await o.caret('Carried over'); await o.type(', and on'); await o.is(to, ['Here already', 'Carried over, and on']);
    },
  },
  'Numbers': {
    'a line with an equals sign is worked out, and what is pulled changes all that hangs on it': async (o) => {
      const p = await o.begin('- Flour: 500 g\n- water = 70% of flour\n- dough = flour + water'), sum = async (says) => (await o.line(says).locator('.sum').innerText()).replace(/\s+/g, ' ').trim();
      assert.match(await sum('water'), /350 g/); assert.match(await sum('dough'), /850 g/);
      const n = await o.line('Flour').locator('.num').first().boundingBox(); await o.page.mouse.move(n.x + n.width / 2, n.y + n.height / 2); await o.page.mouse.down(); await o.page.mouse.move(n.x + n.width / 2 + 60, n.y + n.height / 2, { steps: 12 }); await o.page.mouse.up();
      const flour = Number(/([\d.]+) g/.exec(await o.line('Flour').innerText())[1]); assert.ok(flour > 500, `pulled to the right it is more: ${flour}`); assert.match(await sum('dough'), new RegExp(`^=? ?${String(Math.round(flour * 1.7 * 100) / 100).replace('.', '\\.')} g`));
      await o.key('Control+z'); await o.is(p, ['li Flour: 500 g', 'li water = 70% of flour', 'li dough = flour + water'], 'one step to take back');
    },
    'a list has its total under it, or over it': async (o) => {
      await o.begin('- Materials =\n  - Oak, £64\n  - Brass screws, £7.50\n  - Oil, £12'); assert.match(await o.line('Materials').locator('.sum').innerText(), /£83\.50/);
    },
    'a table by its name, written in with the keys, and worked out': async (o) => {
      const p = await o.begin('x'); await o.caret('x'); await o.key('Backspace'); await o.type('/table'); await o.page.locator('.names button').first().waitFor(); await o.key('Enter'); await o.page.locator('.pane.main .table').waitFor(); await o.page.waitForTimeout(80);
      for (const cell of ['What', 'Price', 'Apples', '3', 'Pears', '4']) { await o.type(cell); await o.key('Tab'); } await o.key('Escape'); await o.page.waitForTimeout(80);
      const words = () => o.page.evaluate((x) => { const { mem } = window.outline; return mem.things.get(mem.page(x)[0].line.things[0]).words; }, p); assert.equal((await words()).trimEnd(), 'What\tPrice\nApples\t3\nPears\t4');
      // Taken back step by step, until the table itself goes: out of the line, and as a thing, in one step.
      const there = () => o.page.evaluate((x) => { const { mem } = window.outline, [first] = mem.page(x), all = [...mem.things.values()].filter((t) => t.mime === 'table' && !t.gone).length; return [first?.line.things.length ?? 0, all]; }, p);
      for (let i = 0; i < 14 && (await there())[0]; i++) await o.key('Control+z'); assert.deepEqual(await there(), [0, 0]);
    },
  },
  'The turtle, remembering, and as it was': {
    'a drawing is made as it is written, and its numbers can be pulled': async (o) => {
      const p = await o.begin('x'); await o.caret('x'); await o.key('Backspace'); await o.type('```turtle '); await o.type('repeat 4 [ forward 90 right 90 ]');
      const drawn = o.page.locator('.pane.main .line.makes'), way = () => drawn.locator('svg, canvas').first().evaluate((x) => x.outerHTML.length + (x.width?.baseVal?.value ?? x.width)); await drawn.locator('svg, canvas').first().waitFor(); await way();
      await o.is(p, ['code:turtle repeat 4 [ forward 90 right 90 ]']);
      const n = await drawn.locator('.num').nth(1).boundingBox(); await o.page.mouse.move(n.x + n.width / 2, n.y + n.height / 2); await o.page.mouse.down(); await o.page.mouse.move(n.x + n.width / 2 + 50, n.y + n.height / 2, { steps: 8 }); await o.page.mouse.up(); await o.is(p, ['code:turtle repeat 4 [ forward 100 right 90 ]']);
    },
    'a formula is set as it is written': async (o) => {
      await o.begin('x'); await o.caret('x'); await o.key('Backspace'); await o.type('/maths'); await o.page.locator('.names button').first().waitFor(); await o.key('Enter'); await o.type('a^2 + b^2 = c^2'); await o.page.locator('.pane.main .line.makes math').first().waitFor();
    },
    'a line comes back at the foot of today with what is marked in it covered, and waits longer once it was known': async (o) => {
      const p = await o.begin('The language was called ==Logo==\n\nAnother line'); await o.caret('Logo'); await o.key('Control+Alt+r'); const back = () => o.page.evaluate((x) => { const { mem } = window.outline, l = mem.page(x)[0].line; return [l.back, l.gap]; }, p); const [first] = await back(); assert.match(first, /^\d{4}-\d\d-\d\d$/);
      // As if a day had gone by.
      await o.page.evaluate((x) => { const { mem } = window.outline, d = new Date(Date.now() - 864e5), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; mem.change([['line', mem.page(x)[0].line.id, { back: day }]], { keep: false }); }, p);
      await o.page.evaluate(() => { const d = new Date(); window.outline.desk.go(`d:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); });
      const foot = o.page.locator('.pane.main .foot'); await foot.locator('button', { hasText: '1 line comes back today' }).click(); await foot.locator('mark.covered').waitFor(); await foot.locator('button', { hasText: 'Show it' }).click(); assert.equal(await foot.locator('mark.covered').count(), 0);
      await foot.locator('.choose button').nth(1).click(); const [then, gap] = await back(); assert.ok(then > first && gap > 1, `${then}, after ${gap} days`); await foot.locator('text=That is all for today').waitFor();
    },
    'pulled back in time it is as it was; Escape, or going elsewhere, leaves it as it is': async (o) => {
      const p = await o.begin('First'); await o.caret('First'); await o.key('Enter'); await o.type('Second'); await o.is(p, ['First', 'Second']); await o.page.waitForTimeout(2100); await o.key('Enter'); await o.type('Third'); await o.is(p, ['First', 'Second', 'Third']); await o.page.waitForTimeout(150);
      const clock = o.page.locator('.pane.main .head .act[aria-label^="History"], .pane.main .head .act[title^="History"]').first(), past = o.page.locator('.pane.main .then'); await clock.click(); await past.waitFor(); await o.key('Home'); assert.equal(await past.locator('.line', { hasText: 'Third' }).count(), 0); assert.equal(await past.locator('.line', { hasText: 'Second' }).count(), 1);
      await o.key('Escape'); assert.equal(await past.count(), 0); await o.is(p, ['First', 'Second', 'Third']);
      await clock.click(); await past.waitFor(); await clock.click(); assert.equal(await past.count(), 0, 'pressed again it is put away'); await clock.click(); await past.waitFor();
      const other = await o.begin('Elsewhere'); assert.equal(await past.count(), 0); await o.caret('Elsewhere'); await o.type(' /'); await o.page.locator('.names button').first().waitFor(); await o.key('Escape'); await o.page.locator('.names').waitFor({ state: 'hidden' }); await o.is(other, ['Elsewhere /']);
      await o.go(p); await clock.click(); await past.waitFor(); await o.key('Home'); await past.locator('button', { hasText: 'Have it like this again' }).click(); await o.is(p, ['First', 'Second']); await o.key('Control+z'); await o.is(p, ['First', 'Second', 'Third']);
    },
    'as it was, pressed again before it has come: it is there, or the page is, and never both': async (o) => {
      const p = await o.begin('First'); await o.caret('First'); await o.key('Enter'); await o.type('Second'); await o.is(p, ['First', 'Second']);
      const clock = o.page.locator('.pane.main .head .act[aria-label^="History"], .pane.main .head .act[title^="History"]').first(), all = o.page.locator('.pane.main .then'), page = () => o.page.locator('.pane.main .page:not(.was)').evaluate((x) => getComputedStyle(x).visibility);
      const fast = async (times) => { await clock.evaluate((b, n) => { for (let i = 0; i < n; i++) b.click(); }, times); await o.page.waitForTimeout(400); return [await all.count(), await page()]; };
      assert.deepEqual(await fast(2), [0, 'visible'], 'twice'); assert.deepEqual(await fast(3), [1, 'hidden'], 'three times'); assert.deepEqual(await fast(1), [0, 'visible'], 'and once more');
      const other = await o.begin('Elsewhere'); await o.go(p); await clock.evaluate((b, to) => { b.click(); window.outline.desk.go(to, 'here'); }, other); await o.page.waitForTimeout(400); assert.deepEqual([await all.count(), await page()], [0, 'visible'], 'gone on from there at once'); await o.is(other, ['Elsewhere']);
      await o.go(p); assert.deepEqual(await fast(1), [1, 'hidden']); await o.key('Escape'); assert.deepEqual([await all.count(), await page()], [0, 'visible']); await o.caret('Second'); await o.type(' said'); await o.is(p, ['First', 'Second said']);
    },
  },
  'What was collected': {
    'pasted: several lines, cells, code, a picture': async (o) => {
      const p = await o.begin('x'); await o.caret('x'); await o.key('Backspace');
      const paste = async (what) => { await o.page.evaluate(async (all) => { const blob = async (type, x) => (type === 'image/png' ? new Promise((done) => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const g = c.getContext('2d'); g.fillStyle = x; g.fillRect(0, 0, 60, 40); c.toBlob(done); }) : new Blob([x], { type })); const item = {}; for (const [type, x] of Object.entries(all)) item[type] = await blob(type, x); await navigator.clipboard.write([new ClipboardItem(item)]); }, what); await o.key('Control+v'); await o.page.waitForTimeout(150); };
      await paste({ 'text/plain': '# A heading\n\n- one\n  - under it\n- [x] done\n\nWith **bold** in it.' }); await o.is(p, ['h1 A heading', 'li one', '  li under it', '[x] done', 'With **bold** in it.']);
      await o.key('Enter'); await paste({ 'text/html': '<h2>From a page</h2><p>Its <b>first</b> words, and <a href="https://essays.localhost/b">more</a>.</p>', 'text/plain': 'From a page\nIts first words, and more.' });
      await o.is(p, ['h1 A heading', 'li one', '  li under it', '[x] done', 'With **bold** in it.', 'h2 From a page', 'Its **first** words, and [more](https://essays.localhost/b).']);
      await o.key('Enter'); await paste({ 'text/plain': 'What\tHow many\nOak\t4\nBrass\t12' }); await o.page.locator('.pane.main .table td', { hasText: 'Brass' }).waitFor();
      const q = await o.begin('Look:'); await o.caret('Look:'); await o.key('Enter'); await paste({ 'image/png': '#3a7bd5' }); await o.page.locator('.pane.main .line .thing img, .pane.main .line [data-thing] img').first().waitFor(); await o.is(q, ['Look:', ' <picture>']);
    },
    'written on a picture, and taken back': async (o) => {
      const p = await o.begin('Look:'), id = await o.page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#7a9a6b'; g.fillRect(0, 0, 600, 400); const b = await new Promise((done) => c.toBlob(done)); return (await (await fetch('/api/take?name=mill.png', { method: 'POST', body: b, headers: { 'content-type': 'image/png' } })).json()).id; });
      await o.go(`t:${id}`); const pic = await o.page.locator('.viewer img, .look img').first().boundingBox();
      // One press selects it; a later one on a spot of it begins a note there.
      await o.page.mouse.click(pic.x + pic.width * .6, pic.y + pic.height * .3); await o.page.waitForTimeout(500); assert.equal(await o.page.evaluate((t) => window.outline.mem.page(`t:${t}`).length, id), 0, 'one press writes nothing'); await o.page.mouse.click(pic.x + pic.width * .25, pic.y + pic.height * .5); await o.page.locator('.note .ink:focus').waitFor(); await o.type('The sails'); await o.page.waitForTimeout(700);
      const said = await o.page.evaluate((t) => window.outline.mem.page(`t:${t}`).map(({ line }) => [line.words, Math.round(line.at.x * 100), Math.round(line.at.y * 100)]), id); assert.equal(said.length, 1); const [[words, x, y]] = said; assert.equal(words, 'The sails'); assert.ok(Math.abs(x - 25) <= 1 && Math.abs(y - 50) <= 4, `where it was pressed: ${x}, ${y}`); await o.key('Control+z'); assert.equal(await o.page.evaluate((t) => window.outline.mem.page(`t:${t}`).filter(({ line }) => line.words).length, id), 0); void p;
    },
    'found by its words, and by what can be done': async (o) => {
      await o.begin('The miller of Dordrecht', 'Millers'); await o.key('Control+k'); await o.type('dordrecht'); await o.page.locator('.wall .tile, .wall [data-to]', { hasText: 'Dordrecht' }).first().waitFor(); await o.key('Escape');
      await o.key('Control+k'); await o.type('without paper'); await o.page.locator('.wall button, .wall [role="button"]', { hasText: 'Toggle paper' }).first().click(); await o.page.waitForFunction(() => document.documentElement.hasAttribute('data-bare')); await o.key('Control+Shift+b'); await o.page.waitForFunction(() => !document.documentElement.hasAttribute('data-bare'));
    },
    'a passage leads back to its words, lit, and out to the page itself at the same place': async (o) => {
      const html = `<!doctype html><title>On wheels</title><article><h1>On wheels</h1>${Array.from({ length: 60 }, (_, i) => `<p>Paragraph ${i} says that a wheel turns when another one does, and so on for ${i + 3} times more than one would think it does.</p>`).join('')}</article>`, web = createServer((_, a) => { a.setHeader('content-type', 'text/html'); a.end(html); }); await new Promise((done) => web.listen(0, '127.0.0.1', done));
      try {
        const url = `http://wheels.localhost:${web.address().port}/essay`; await o.ask('/api/take', { url, html }); await o.put({ quote: 'Paragraph 52 says that a wheel turns', from: { url, title: 'On wheels' }, text: 'So it is.' });
        await o.page.waitForFunction(() => [...window.outline.mem.things.values()].some((x) => x.kind === 'piece' && /52/.test(x.words))); await o.go(await o.page.evaluate(() => `t:${[...window.outline.mem.things.values()].find((x) => x.kind === 'piece' && /52/.test(x.words)).id}`));
        await o.page.locator('.viewer p.from a').first().click(); const at = o.page.locator('.theirs p', { hasText: 'Paragraph 52 says' }); await at.waitFor(); await o.page.waitForFunction(() => { const r = [...document.querySelectorAll('.theirs p')].find((x) => /Paragraph 52 says/.test(x.textContent)).getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
        assert.equal(await o.page.evaluate(() => [...(CSS.highlights.get('shown') ?? [])].map(String).join()), 'Paragraph 52 says that a wheel turns');
        const [out] = await Promise.all([o.context.waitForEvent('page'), o.page.locator('[aria-label="Open in browser"]').first().click()]); await out.waitForLoadState(); await out.waitForFunction(() => scrollY > 0);
        const top = await out.evaluate(() => [...document.querySelectorAll('p')].find((x) => /Paragraph 52 says/.test(x.textContent)).getBoundingClientRect()); assert.ok(top.top >= 0 && top.bottom <= 860, 'it is in sight there'); await out.close();
      } finally { web.close(); }
    },
    'what is chosen in a page one reads becomes a note on it by typing': async (o) => {
      const url = 'https://essays.localhost/teeth', html = '<!doctype html><title>Teeth</title><article><h1>Teeth</h1><p>A wheel with an odd number of teeth wears more evenly than one with an even number.</p><p>The mill at the bridge had one of each, and the miller changed them over in spring.</p></article>', { id } = await o.ask('/api/take', { url, html }); await o.go(`t:${id}`);
      const at = o.page.locator('.theirs p', { hasText: 'odd number' }); await at.waitFor(); await at.evaluate((el) => { const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode(), i = t.data.indexOf('odd number'), r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 10); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); await o.page.waitForTimeout(50);
      await o.type('Why?'); await o.page.waitForTimeout(700); assert.deepEqual(await o.page.evaluate((t) => window.outline.mem.page(`t:${t}`).map(({ line }) => [line.words, line.at.exact]), id), [['Why?', 'odd number']]);
    },
  },
  'What moves': {
    'a film in sight plays by itself, without its sound and round and round; pressed, that very film is heard from where it is, and hushed it goes on': async (o) => {
      o.film = await recorded(o.page); o.mute = await recorded(o.page, { sound: false }); o.films = [await o.take(o.film, 'with sound.webm', 'video/webm'), await o.take(o.mute, 'without.webm', 'video/webm')];
      const p = await o.begin('Look:'), at = (n) => o.page.locator('.pane.main figure.film').nth(n); await o.holds(p, 'Two films', ...o.films);
      await o.so(() => { const all = [...document.querySelectorAll('.pane.main figure.film video')]; return all.length === 2 && all.every((v) => !v.paused && v.muted && v.loop && v.played.length && v.played.end(0) > 1.2); });
      await at(0).locator('.time.loud').waitFor(); assert.equal(await at(1).locator('.time.loud').count(), 0, 'only one has a sound');
      await o.page.evaluate(() => { window.film = document.querySelector('.pane.main figure.film video'); window.was = window.film.played.end(0); }); await at(0).click();
      await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return v === window.film && !v.muted && !v.paused; });
      await at(0).hover(); await o.page.locator('.hush').click(); await o.so(() => { const v = document.querySelector('.pane.main figure.film video.runs'); return v === window.film && v.muted && !v.paused && !document.querySelector('.screen'); });
      // The other has no sound: a press plays it as well (and selects it). A press on one that is not selected plays it or stops it: with the selection taken away by a press elsewhere, another stops it, and one more lets it go on.
      const off = async () => { await o.page.mouse.click(8, 500); await o.so(() => !document.querySelector('.pane.main figure.chosen')); await o.page.waitForTimeout(550); };
      await off(); await at(1).click(); await o.so(() => document.querySelector('.pane.main .screen video')?.paused === false); await off(); await at(1).click(); await o.so(() => document.querySelector('.pane.main .screen video')?.paused === true); await off(); await at(1).click(); await o.so(() => document.querySelector('.pane.main .screen video')?.paused === false);
    },
    'what is heard goes along to the next page, in the corner, and back into its place; stopped, it stays so there': async (o) => {
      const p = await o.begin('Look:'); await o.holds(p, 'One film', o.films[0]); await o.page.locator('.pane.main figure.film').click(); await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return v && !v.paused && !v.muted; }); await o.page.evaluate(() => { window.film = document.querySelector('.screen video'); });
      const q = await o.begin('Elsewhere'), there = () => document.querySelector('.dock:not([hidden]) .screen video') === window.film; await o.so(there); await o.so(() => !window.film.paused && !window.film.muted);
      await o.go(p); await o.so(() => document.querySelector('.pane.main figure.film .screen video') === window.film && !window.film.paused && document.querySelector('.dock').hidden);
      await o.page.locator('.pane.main figure.film').click(); await o.so(() => window.film.paused); await o.go(q); await o.so(there); await o.page.waitForTimeout(250); assert.equal(await o.page.evaluate(() => window.film.paused), true); await o.page.locator('.dock [aria-label="Stop"]').click(); await o.so(() => document.querySelector('.dock').hidden);
    },
    'out of sight it rests, and goes on from there; a line written beside it leaves it as it is': async (o) => {
      const p = await o.begin(Array.from({ length: 70 }, (_, i) => `- point ${i}`).join('\n')); await o.page.evaluate((to) => { const { mem } = window.outline; mem.change([['line', 'filmtop1', { page: to, words: 'Up here', things: [mem.page(to).length && [...mem.things.values()].find((t) => t.kind === 'film').id], look: '', pos: '01', made: Date.now() }]], { keep: false }); }, p);
      const plays = () => { const v = document.querySelector('.pane.main figure.film video'); return !!v && !v.paused && v.currentTime > .2; }; await o.so(plays);
      await o.page.evaluate(() => { window.film = document.querySelector('.pane.main figure.film video'); document.querySelector('.pane.main .page').scrollTop = 9999; }); await o.so(() => window.film.paused); const was = await o.page.evaluate(() => window.film.currentTime);
      await o.page.evaluate(() => { document.querySelector('.pane.main .page').scrollTop = 0; }); await o.so(() => !window.film.paused); assert.ok(await o.page.evaluate((t) => window.film.currentTime >= t || window.film.currentTime < .8, was), 'from where it was, or round once more');
      await o.caret('Up here'); await o.type(', and on'); await o.key('Enter'); await o.type('Under it'); await o.so(() => window.film.isConnected && !window.film.paused); assert.equal(await o.page.evaluate(() => document.querySelector('.pane.main figure.film video') === window.film), true);
    },
    'a GIF moves where it is small too, also one that was made to stop': async (o) => {
      const [once, always] = [undefined, 0].map((times) => gif(['#c03a2b', '#2b6fc0'], { wide: 640, tall: 400, times })); o.gifs = [await o.take(once.toString('base64'), 'once.gif', 'image/gif'), await o.take(always.toString('base64'), 'always.gif', 'image/gif')];
      const p = await o.begin('Look:'); await o.holds(p, 'Two that move', ...o.gifs); for (const n of [0, 1]) await o.so((i) => { const x = document.querySelectorAll('.pane.main figure.picture img')[i]; return x?.complete && x.naturalWidth > 0; }, n);
      await o.page.waitForTimeout(700); for (const n of [0, 1]) assert.ok(await o.moves(o.page.locator('.pane.main figure.picture').nth(n)), `the ${n ? 'second' : 'first'} moves`);
      // Beside a name that leads to them they are smaller still.
      await o.begin(`See [[${await o.page.evaluate((t) => window.outline.mem.libraries.get(t.slice(2)).name, p)}]]`); await o.page.locator('.pane.main .paper a.place').first().hover(); const small = o.page.locator('.peek .pics img').first(); await small.waitFor(); await o.page.waitForTimeout(300); assert.ok(await o.moves(small)); await o.page.mouse.move(5, 500);
    },
    'told to stand still, all of it does, until it is told to move again': async (o) => {
      const p = await o.begin('Look:'); await o.holds(p, 'A film and a GIF', o.films[0], o.gifs[1]); await o.so(() => document.querySelector('.pane.main figure.film video')?.paused === false);
      await o.page.evaluate(() => window.outline.mem.setOwn({ still: true })); await o.so(() => document.querySelector('.pane.main figure.film video')?.paused !== false && /[?&]still$/.test(document.querySelector('.pane.main figure.picture img').src)); await o.page.waitForTimeout(300);
      assert.ok(!await o.moves(o.page.locator('.pane.main .line', { hasText: 'A film and a GIF' })), 'nothing moves'); await o.page.locator('.pane.main figure.film').click(); await o.so(() => document.querySelector('.pane.main .screen video')?.paused === false);   // opened, it plays
      await o.page.evaluate(() => window.outline.mem.setOwn({ still: false })); await o.page.waitForTimeout(400); assert.ok(await o.moves(o.page.locator('.pane.main figure.picture')));
    },
    'in a document one reads they do as well, and a press on a film has it heard': async (o) => {
      writeFileSync(join(o.hub, 'clip.webm'), Buffer.from(o.film, 'base64')); writeFileSync(join(o.hub, 'round.gif'), gif(['#c03a2b', '#2b6fc0'], { wide: 200, tall: 120 })); writeFileSync(join(o.hub, 'wheels.md'), '# Wheels\n\nHow it turns:\n\n![Turning](clip.webm)\n\n- ![](round.gif)\n\n<video><source src="clip.xyz" type="video/strange"><source src="clip.webm" type="video/webm"></video>\n');
      await o.go('hub:wheels.md'); await o.so(() => { const all = [...document.querySelectorAll('.theirs video')]; return all.length === 2 && all.every((v) => !v.paused && v.muted && v.played.length && v.played.end(0) > .6 && v.nextSibling.matches('.loud')); });
      await o.page.waitForTimeout(600); assert.ok(await o.moves(o.page.locator('.theirs li img')), 'the GIF, which says it goes round once');
      const at = (n) => o.page.locator('.theirs .clip').nth(n); await at(0).click(); await o.so(() => { const v = document.querySelector('.theirs video'); return !v.muted && !v.paused && v.controls; });
      await at(1).click(); await o.so(() => { const [a, b] = document.querySelectorAll('.theirs video'); return a.muted && !a.controls && !a.paused && !b.muted; }); assert.equal(await o.page.locator('.theirs p', { hasText: 'How it turns' }).count(), 1);
    },
    'and in an article from the web, where a film may say in several ways where it is': async (o) => {
      const asked = [], film = Buffer.from(o.film, 'base64'), html = `<!doctype html><title>On turning</title><article><h1>On turning</h1><p>${'It turns, and goes on turning. '.repeat(20)}</p><video><source src="a.xyz" type="video/strange"><source src="a.webm" type="video/webm"></video><video data-src="/b.webm" poster=""></video><p><img src="https://films.localhost/c.gif"></p><p>That is all.</p></article>`;
      await o.page.route('**/web?u=*', (r) => { const u = new URL(new URL(r.request().url()).searchParams.get('u')); asked.push(u.href); return r.fulfill(u.pathname.endsWith('.gif') ? { body: gif(['#c03a2b', '#2b6fc0'], { times: 0 }), contentType: 'image/gif' } : { body: film, contentType: 'video/webm' }); });
      const { id } = await o.ask('/api/take', { url: 'https://films.localhost/on/turning', html }); await o.go(`t:${id}`);
      await o.so(() => { const all = [...document.querySelectorAll('.theirs video')]; return all.length === 2 && all.every((v) => !v.paused && v.muted && v.currentTime > .3); });
      assert.deepEqual([...new Set(asked)].sort(), ['https://films.localhost/b.webm', 'https://films.localhost/c.gif', 'https://films.localhost/on/a.webm']); await o.page.unroute('**/web?u=*');
    },
    // media: a film from the web plays where it stands, from its copy here or passed on from its site; and says so when it cannot.
    'a film whose copy here will not play is read from where it is from instead; when that fails too it says so, with a way to its page and one to try again': async (o) => {
      const film = Buffer.from(o.film, 'base64'), page = 'https://films.localhost/watch/7', { id } = await o.ask(`/api/take?name=far.webm&url=${encodeURIComponent(page)}&src=${encodeURIComponent('https://films.localhost/7.webm')}`, o.film, 'video/webm'), asked = [], its = (u) => u.pathname === `/thing/${id}`;
      let far = true; await o.page.route(its, (r) => { const { search } = new URL(r.request().url()); asked.push(search); return search === '?src' && far ? r.fulfill({ body: film, contentType: 'video/webm' }) : r.fulfill({ status: 404, body: 'gone' }); });
      const p = await o.begin('Look:'); await o.holds(p, 'A film from the web', id); await o.page.locator('.pane.main figure.film').click();
      await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return !!v && /\?src$/.test(v.src) && !v.paused && v.currentTime > .3; }); assert.ok(asked.includes(''), 'its copy here was asked for first');
      far = false; await o.page.evaluate(() => { window.opened = []; window.opens = window.open; window.open = (u) => { window.opened.push(u); return null; }; document.querySelector('.pane.main .screen video').load(); });
      const says = o.page.locator('.pane.main .screen .nofilm'); await says.waitFor({ timeout: 15_000 }); assert.match(await says.innerText(), /This film cannot be played\.\s*Try again\s*Open in browser/);
      await says.getByText('Open in browser').click(); assert.deepEqual(await o.page.evaluate(() => window.opened), [page]);
      far = true; await says.getByText('Try again').click(); await o.so(() => { const v = document.querySelector('.pane.main .screen video'); return !!v && !v.paused && v.currentTime > .2 && !document.querySelector('.nofilm'); });
      await o.page.evaluate(() => { window.open = window.opens; }); await o.page.locator('.pane.main figure.film').hover(); await o.page.locator('.hush').click(); await o.page.unroute(its);
    },
    'a link in what one reads, and words looked up, open in the browser: no page of the web comes up beside': async (o) => {
      writeFileSync(join(o.hub, 'mills.md'), '# Mills\n\nSee [the mill of Dordrecht](https://mills.localhost/dordrecht) for more.\n'); await o.go('hub:mills.md'); const link = o.page.locator('.theirs a', { hasText: 'the mill of Dordrecht' }); await link.waitFor();
      const panes = await o.page.locator('.pane').count(); await o.page.evaluate(() => { window.opened = []; window.opens = window.open; window.open = (u) => { window.opened.push(u); return null; }; });
      await link.click(); await o.page.evaluate(() => window.outline.desk.go('web:https://mills.localhost/kept')); await o.page.evaluate(() => window.outline.desk.lookUp('water wheel')); await o.page.waitForTimeout(150);
      const opened = await o.page.evaluate(() => { window.open = window.opens; return window.opened; }); assert.deepEqual(opened.slice(0, 2), ['https://mills.localhost/dordrecht', 'https://mills.localhost/kept']); assert.match(opened[2], /^https:\/\/[^/]+\/.*water(\+|%20)wheel/); assert.equal(opened.length, 3);
      assert.deepEqual([await o.page.locator('.pane').count(), await o.page.locator('.pane.web, .site').count()], [panes, 0]);
    },
  },
  'A PDF at night': {
    'its letters are light on dark, and so are a scan, a chart and a formula; its photographs stay as they are, also in strips, cut round, seen through, and with words on them': async (o) => {
      const { page } = o, pdf = await sheet(o.context); o.pdf = await o.take(pdf, 'Pictures.pdf', 'application/pdf'); await page.evaluate(() => window.outline.mem.setOwn({ dark: 'light' })); await o.go(`t:${o.pdf}`); await page.locator('.textLayer span').first().waitFor(); await page.waitForTimeout(300);
      const day = await colours(page); await page.evaluate(() => window.outline.mem.setOwn({ dark: 'dark' })); await page.locator('.pdfpage canvas + canvas').waitFor(); await page.waitForTimeout(300); const night = await colours(page);
      for (const is of ['photo', 'strips', 'the light strip', 'round', 'words on it']) assert.ok(near(night[is], day[is], 24), `${is} by day ${day[is]}, at night ${night[is]}`);
      const mixed = night.photo.map((x, k) => x * SEEN + night.paper[k] * (1 - SEEN)); assert.ok(near(night.through, mixed, 12), `seen through at night ${night.through}, with the paper behind it ${mixed}`);
      for (const is of ['scan', 'chart', 'paper']) assert.ok(light(day[is]) > light(night[is]) + 60 && light(night[is]) < 110, `${is} by day ${day[is]}, at night ${night[is]}`);
      for (const is of ['formula', 'letters', 'sign', 'what stands beside the round one']) assert.ok(light(night[is]) > light(night.paper) + 25 && light(day[is]) < light(day.paper) - 25, `${is} by day ${day[is]}, at night ${night[is]}`);
      await page.evaluate(() => window.outline.mem.setOwn({ dark: 'light' })); await page.locator('.pdfpage canvas + canvas').waitFor({ state: 'detached' }); const again = await colours(page); for (const is of Object.keys(day)) assert.ok(near(again[is], day[is], 6), `${is} by day ${day[is]}, and again ${again[is]}`);
    },
    'opened between two of its lines it is the same in both parts': async (o) => {
      const { page } = o; await page.evaluate(() => window.outline.mem.setOwn({ dark: 'dark' })); await page.locator('.pdfpage canvas + canvas').waitFor(); const whole = await colours(page);
      await page.evaluate((id) => { window.outline.mem.change([['line', 'betweenitslines', { page: `t:${id}`, words: 'Between two lines', look: '', pos: 'm', at: { page: 1, y: .2 } }]], {}); }, o.pdf); await page.waitForFunction(() => document.querySelectorAll('.pdfpage[data-n="1"]').length === 2 && document.querySelectorAll('.pdfpage canvas + canvas').length === 2); await page.waitForTimeout(200);
      const parted = await colours(page, .2); for (const is of Object.keys(whole)) assert.ok(near(parted[is], whole[is], 10), `${is} whole ${whole[is]}, parted ${parted[is]}`);
      await page.evaluate(() => window.outline.mem.setOwn({ dark: 'auto' })); await page.evaluate(() => { const { desk } = window.outline; if (desk.panes.length > 1) desk.shut(desk.panes.at(-1)); });
    },
  },
  'With a finger': {
    'all that can be pressed is there without a pointer, and large enough to be hit': async (o) => {
      await o.begin('## In the mill\n\n- big wheel: 48 teeth\n- [ ] Draw it', 'Touched'); await o.line('big wheel').locator('.words').tap();
      const small = await o.page.evaluate(() => [...document.querySelectorAll('.pane.main .act, .tab, .grip, .asked button')].flatMap((el) => {
        const b = el.getBoundingClientRect(), says = `${el.className} ${el.title || el.textContent}`; if (!b.width || b.bottom > innerHeight) return [];
        const hit = (x, y) => { const at = document.elementFromPoint(x, y); return !!at && (at === el || el.contains(at)); }, x = b.left + b.width / 2, y = b.top + b.height / 2, far = (dx, dy) => { let n = 0; while (n < 40 && hit(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
        let seen = 1; for (let e = el; e; e = e.parentElement) seen *= Number(getComputedStyle(e).opacity);
        const wide = far(-1, 0) + far(1, 0) + 1, tall = far(0, -1) + far(0, 1) + 1;
        return seen > .9 && wide >= 30 && tall >= 28 ? [] : [`${says}: ${wide} by ${tall}, seen ${seen}`];
      }));
      assert.deepEqual(small, []); assert.deepEqual(await tight(o.page), []);
    },
    'a tap puts the pencil in a line, ticks its box, folds what is under it, and goes where a name says': async (o) => {
      const to = await o.begin('Elsewhere', 'Millpond'), p = await o.begin('One [[Millpond]]\n\n- [ ] Two\n- Three\n  - Under it', 'Tapped');
      // Twice at one place in a moment would be a double tap.
      await o.page.waitForTimeout(400); await o.line('Two').locator('.words').tap(); await o.so(() => document.querySelector('.line.here')?.textContent.includes('Two')); await o.type(' and more'); await o.is(p, ['One [[Millpond]]', '[ ] Two and more', 'li Three', '  li Under it']);
      await o.line('Two').locator('.grip').tap(); await o.is(p, ['One [[Millpond]]', '[x] Two and more', 'li Three', '  li Under it']);
      await o.line('Three').locator('.grip').tap(); await o.line('Under it').waitFor({ state: 'hidden' }); await o.line('Three').locator('.grip').tap(); await o.line('Under it').waitFor();
      await o.line('One').locator('a.place').tap(); await o.so((t) => window.outline.desk.main.view.place === t, to);
      await o.page.locator('.tab.lib', { hasText: 'Tapped' }).tap(); await o.so((t) => window.outline.desk.main.view.place === t, p);
    },
    'the panels open and close, and what one can press in them is on a colour as tight as anywhere': async (o) => {
      await o.begin('What is said', 'Panels'); const { page } = o, seen = async (sel) => { await page.locator(sel).first().waitFor(); await page.waitForTimeout(180); assert.deepEqual(await tight(page), [], sel); };
      await page.locator('.tab.how').tap(); await seen('.looks select.typeface'); for (const [says, sel] of [['Storage', '.where-kept button'], ['Commands', '.can button']]) { await page.locator('.leaves button', { hasText: says }).tap(); await seen(sel); }
      await page.locator('.tab.how').tap(); await page.locator('.looks').waitFor({ state: 'hidden' });
      await page.locator('.pane.main .act[aria-label="Share or export"]').tap(); await seen('.ways button'); await page.locator('.ways button', { hasText: 'Copy all' }).tap(); await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('What is said')); await page.locator('.ways').waitFor({ state: 'detached' });
      await page.locator('.pane.main .act[aria-label="History"]').tap(); await seen('.then .told'); await page.locator('.then button', { hasText: 'Done' }).tap(); await page.locator('.then').waitFor({ state: 'detached' });
      await page.locator('.tab.all').tap(); await o.so(() => window.outline.desk.main.view.place.startsWith('wall')); await o.go(await page.evaluate(() => `l:${[...window.outline.mem.libraries.values()].find((l) => l.name === 'Panels').id}`)); await page.locator('.tab.today').tap(); await o.so(() => window.outline.desk.main.view.place.startsWith('wall')); await seen('.sorts button.on[data-by="time"]');
    },
  },
  'Another computer': {
    'what it writes in the line one is typing in is there as well, and the pencil goes on at its word': async (o) => {
      const p = await o.begin('The mill has two wheels', 'Mill'), other = study(o), was = await other.last('two wheels');
      await o.caret('two wheels'); await o.page.keyboard.type(' and a dam', { delay: 30 }); other.writes(was, 'The old mill has two wheels'); await o.page.keyboard.type(' of stone', { delay: 45 });
      await o.is(p, ['The old mill has two wheels and a dam of stone']);
      for (let n = 1; n < 4; n++) { const now = await other.last('two'); other.writes(now, now[3].words.replace(/^The\d*/, `The${n}`)); await o.page.keyboard.type(` w${n}`, { delay: 30 }); await o.page.waitForTimeout(90); }
      await o.type('!'); await o.is(p, ['The3 old mill has two wheels and a dam of stone w1 w2 w3!']);
    },
    'taken back is only what was written here': async (o) => {
      const p = await o.begin('The mill turns', 'Mill two'), other = study(o), was = await other.last('The mill turns');
      await o.caret('The mill turns'); await o.type(' fast'); await o.page.waitForTimeout(700); other.writes(was, 'The old mill turns'); await o.is(p, ['The old mill turns fast']);
      await o.key('Control+z'); await o.is(p, ['The old mill turns']);
    },
    'where both changed the same words the other version stands under the line, to be taken or left': async (o) => {
      const p = await o.begin('Water turns the large one\n\nThe small one', 'Mill three'), other = study(o), was = await other.last('Water turns'), under = o.page.locator('.pane.main .otherwise');
      await o.chosen('Water turns', 'large one'); await o.type('great wheel'); await o.is(p, ['Water turns the great wheel', 'The small one']); await o.page.waitForTimeout(400);
      other.writes(was, 'Water turns the upper one', true); await under.waitFor(); assert.match(await under.innerText(), /On Study\s+Water turns the upper one\s+take this\s+leave it/); assert.equal(await under.locator('mark').innerText(), 'upper one');
      await under.locator('button', { hasText: 'take this' }).click(); await o.is(p, ['Water turns the upper one', 'The small one']); await under.waitFor({ state: 'detached' });
      await o.key('Control+z'); await under.waitFor(); await o.is(p, ['Water turns the great wheel', 'The small one']);
      await under.locator('button', { hasText: 'leave it' }).click(); await under.waitFor({ state: 'detached' }); await o.is(p, ['Water turns the great wheel', 'The small one']);
    },
  },
  'The Library and its days': {
    'the date at the edge opens the Library by date and makes nothing; a day says which outlines were made on it, and a row opens one': async (o) => {
      const p = await o.begin('## Wheels\n\n- The big one\n- The small one', 'Cogs'), { page } = o; await o.begin('A tooth', 'Sprockets'); const had = await page.evaluate(() => [window.outline.mem.lines.size, [...window.outline.mem.pages.keys()].filter((k) => k[0] === 'd').length]);
      const sign = page.locator('.tab.today'); assert.match(await sign.getAttribute('aria-label'), /^Library by date/); assert.equal(await sign.getAttribute('data-to'), 'when');
      await sign.click(); await o.so(() => window.outline.desk.panes.some((x) => x.view.wall)); await page.locator('.sorts button.on[data-by="time"]').waitFor();
      assert.deepEqual(await page.evaluate(() => [window.outline.mem.lines.size, [...window.outline.mem.pages.keys()].filter((k) => k[0] === 'd').length]), had, 'no line and no page of a day is made for it');
      assert.equal(await page.locator('.wall .shelf > button').first().locator('.ink').first().innerText(), 'Today');
      const row = page.locator('.wall .libpart .librow', { hasText: 'Created' }).filter({ hasText: 'Cogs' }).first(); assert.match(await row.innerText(), /^Created\s+Cogs$/);
      assert.ok(!(await page.evaluate(() => window.outline.desk.panes.map((x) => x.view.place))).includes(p)); await row.click(); await o.so((t) => window.outline.desk.panes.some((x) => x.view.place === t), p);
      // The keys for it, and an empty day asked for by its name: the Library by date, never a page of that day.
      await o.key('Control+Alt+t'); await page.waitForTimeout(80);
      await o.go('d:2020-02-02'); await o.so(() => window.outline.desk.panes.some((x) => x.view.wall)); assert.equal(await page.evaluate(() => window.outline.mem.pages.has('d:2020-02-02')), false);
    },
    'an outline edited on three days stands under each of them, once, and is only created on its first': async (o) => {
      const p = await o.begin('One tooth', 'Teeth'), { page } = o, days = await page.evaluate((to) => {
        const { mem } = window.outline, day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, all = [day(9), day(5), day(2)];
        for (const d of all) mem.active.add(to.slice(2), d);
        return all;
      }, p);
      // Written in today as well, many times: that is one row, and on the day it was made it says Created.
      await o.caret('One tooth'); await o.type(' and another'); await o.key('Enter'); await o.type('A second line'); await page.waitForTimeout(300);
      await o.go('when'); await page.locator('.sorts button.on[data-by="time"]').waitFor(); await page.locator('.wall .libpart .librow', { hasText: 'Teeth' }).first().waitFor();
      const said = await page.evaluate(() => { const { mem } = window.outline, wall = window.outline.desk.panes.find((x) => x.view.wall).view.wall; return wall.groups.filter((g) => g.rows.some((r) => r.name === 'Teeth') && g.key[0] !== ':').map((g) => [g.key, g.rows.filter((r) => r.name === 'Teeth').map((r) => r.verb).join()]); });
      assert.deepEqual(said, [[TODAY().slice(2), 'Created'], [days[2], 'Edited'], [days[1], 'Edited'], [days[0], 'Edited']], 'the latest day first');
      assert.equal(await page.locator('.wall .shelf > button .ink', { hasText: /^Today$/ }).count(), 1);
    },
    'what is kept with no outline chosen is under “Saved for later”, once, with how many; grouped as the Library is; an item opens its viewer, words their day; “Move to…” puts it in an outline, and back': async (o) => {
      const p = await o.begin('Spokes', 'Hubs'), { page } = o, [filed, alone] = await o.painted(['#7a3b2e', '#2e5d7a']), wall = () => page.evaluate(() => { const w = window.outline.desk.panes.find((x) => x.view.wall).view.wall, of = (late) => w.groups.filter((g) => g.key.startsWith('later:') === late && g.key[0] !== ':'); return { label: w.groups.find((g) => g.label === 'Saved for later')?.n, later: of(true).map((g) => [g.name, g.tiles.map((t) => t.key)]), items: of(false).flatMap((g) => g.tiles.map((t) => t.key)) }; });
      await o.holds(p, '', filed);
      // Sent by an app with no outline chosen: a page with all it says of itself, and words. And a picture that is only in the Library.
      const sent = await o.put({ to: 'Saved for later', url: 'https://essays.localhost/later', title: 'For a quiet hour', by: 'Ada Reader', about: 'An essay to read when there is time', via: 'Marginalia', quiet: true }), essay = sent.thing;
      // A passage sent the same way: its page was put nowhere by anyone, and is no item beside it.
      const quote = await o.put({ quote: 'What waits is read in a quiet hour.', from: { url: 'https://essays.localhost/quiet', title: 'On waiting', by: 'Ada Reader' }, via: 'Marginalia', quiet: true }), source = await page.evaluate((id) => window.outline.mem.things.get(id).of, quote.thing);
      await page.evaluate((day) => { window.outline.mem.change([['line', 'caughtloose1', { page: day, pos: 'zzq1', words: 'Caught while reading', made: Date.now() }]], { keep: false }); }, TODAY());
      assert.equal(sent.page, TODAY(), 'it stands on the day it came, as before'); assert.equal(await page.evaluate(() => [...window.outline.mem.libraries.values()].filter((l) => /saved for later/i.test(l.name)).length), 0, 'no outline is made for it');
      assert.deepEqual(await page.evaluate((id) => { const t = window.outline.mem.things.get(id); return [t.url, t.title, t.by, t.about, t.via, t.kind, t.made > 0]; }, essay), ['https://essays.localhost/later', 'For a quiet hour', 'Ada Reader', 'An essay to read when there is time', 'Marginalia', 'page', true]);
      await o.key('Control+k'); const label = page.locator('.wall .liblabel', { hasText: 'Saved for later' }); await label.waitFor(); await label.locator('.libhint').waitFor();
      await o.so((keys) => { const w = window.outline.desk.panes.find((x) => x.view.wall).view.wall, late = w.groups.filter((g) => g.key.startsWith('later:')).flatMap((g) => g.tiles.map((t) => t.key)); return keys.every((k) => late.includes(k)); }, [`t:${essay}`, `t:${alone}`, 'n:caughtloose1']);
      const first = await wall(), all = first.later.flatMap(([, keys]) => keys), n = all.length;
      assert.equal(first.label, String(n)); assert.equal(await label.locator('span .ink').first().innerText(), String(n));
      for (const k of [`t:${essay}`, `t:${alone}`, 'n:caughtloose1']) assert.ok(all.includes(k), `${k} is saved for later`);
      assert.ok(!all.includes(`t:${filed}`) && first.items.includes(`t:${filed}`), 'what is in an outline is among the items');
      assert.deepEqual(all.filter((k) => first.items.includes(k)), [], 'and nothing is in both');
      assert.ok(quote.page === TODAY() && all.includes(`t:${quote.thing}`) && source && !all.includes(`t:${source}`) && !first.items.includes(`t:${source}`), 'a passage sent with no place said is saved for later, and the page it is from is not an item beside it');
      assert.equal(await page.locator('.wall .liblabel h2').evaluateAll((all) => all.map((x) => x.innerText).join()), 'Outlines,Saved for later,In outlines, and activity by date');
      // Grouped as the Library is: by date, by kind, by source; by outline it is one run, for none of it is in one.
      assert.equal(first.later[0][0], 'Today');
      const by = async (how) => { await page.locator(`.sorts button[data-by="${how}"]`).click(); await page.locator(`.sorts button.on[data-by="${how}"]`).waitFor(); return (await wall()).later; };
      const kinds = Object.fromEntries(await by('kind')); assert.ok(kinds.Pictures.includes(`t:${alone}`) && kinds.Pages.includes(`t:${essay}`) && kinds['Your own words'].includes('n:caughtloose1'), JSON.stringify(kinds));
      const sources = Object.fromEntries(await by('source')); assert.ok(sources['essays.localhost'].includes(`t:${essay}`) && sources['This computer'].includes(`t:${alone}`), JSON.stringify(sources));
      assert.deepEqual((await by('outline')).map(([name]) => name), ['']);
      await by('time');
      // One press on an item selects it, two open its viewer; words that were caught open the day they stand on, headed “Saved for later”.
      const tile = (k) => page.locator(`.wall .tile[data-key="${k}"]`);
      assert.equal(await tile(`t:${essay}`).count(), 1, 'it is there once'); await tile(`t:${essay}`).click(); await page.locator(`.wall .tile.picked[data-key="t:${essay}"]`).waitFor();
      await tile(`t:${essay}`).dblclick(); await page.locator(`.flyout[data-thing="${essay}"]`).waitFor(); await o.key('Escape'); await o.so(() => !document.querySelector('.flyout'));
      // Words too: one press selects them and the Library stays; two go to the day they stand on, which is called “Saved for later” over it and in its bar.
      await tile('n:caughtloose1').click(); await page.locator('.wall .tile.picked[data-key="n:caughtloose1"]').waitFor(); await page.waitForTimeout(250); assert.ok(await page.evaluate((t) => window.outline.desk.main.view.place !== t && !!document.querySelector('.wall'), TODAY()), 'one press on words goes nowhere');
      assert.equal(await page.locator('.wall .libtotal').innerText().then((x) => x.split(' ')[0]), String(n + first.items.length), 'over all of it: what is saved for later and what is in outlines, together');
      await tile('n:caughtloose1').dblclick(); await o.so((t) => window.outline.desk.main.view.place === t, TODAY());
      await page.locator('.pane.main .sheet > header', { hasText: 'Saved for later' }).waitFor(); assert.equal(await page.locator('.pane.main .sheet').count(), 1, 'that day alone, and no run of days');
      assert.equal(await page.locator('.pane.main .where .ink').innerText(), 'Saved for later', 'its bar says so, and not the date as it is written in a file');
      // “Move to…”: Outline's own list, “Saved for later” first; there already, that row says so and cannot be chosen.
      await o.key('Control+k'); await tile('n:caughtloose1').waitFor(); await page.evaluate(() => window.outline.desk.panes.find((x) => x.view.wall).view.wall.pick([])); await tile('n:caughtloose1').click({ modifiers: ['Shift'] }); await tile(`t:${essay}`).click({ modifiers: ['Shift'] }); await page.locator('.wall .tile.picked').nth(1).waitFor();
      await label.locator('button.libmove').click(); const list = page.locator('.whither'); await list.waitFor();
      const rows = await list.locator('.whitherlist button').evaluateAll((all) => all.map((b) => [b.dataset.to, b.innerText.replace(/\s+/g, ' ').trim(), b.getAttribute('aria-disabled')]));
      assert.deepEqual(rows[0], ['later', 'Saved for later they are here', 'true']); assert.deepEqual(rows.at(-1), ['new', 'A new outline', null]); assert.ok(rows.some(([to, name]) => to === p && name === 'Hubs'));
      assert.match(await list.innerText(), /2 items selected/);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/move-to.png` });
      // By the keys: typed, it is narrowed to the outline; Enter sends there.
      await page.keyboard.type('hub'); assert.deepEqual(await list.locator('.whitherlist button').evaluateAll((all) => all.map((b) => b.dataset.to)), [p]); await o.key('Enter'); await list.waitFor({ state: 'detached' });
      await o.so(() => document.activeElement?.matches('.wall'), undefined); // the keys stay in the Library, though the button the list came from is drawn anew
      await o.so(([t, e]) => window.outline.mem.lines.get('caughtloose1').page === t && window.outline.mem.page(t).some(({ line }) => line.things.includes(e)), [p, essay]);
      assert.ok(!(await page.evaluate(([day, e]) => window.outline.mem.page(day).some(({ line }) => line.things.includes(e)), [TODAY(), essay])), 'it left the day it stood on');
      await o.so((k) => !document.querySelector(`.wall .tile[data-key="n:caughtloose1"]`) && window.outline.desk.panes.find((x) => x.view.wall).view.wall.groups.every((g) => !g.key.startsWith('later:') || !g.tiles.some((t) => t.key === k)), `t:${essay}`);
      const then = await wall(); assert.equal(then.label, String(n - 2)); assert.ok(then.items.includes(`t:${essay}`), 'moved, it is among the items in outlines');
      // And back: taken out of the outline, it waits again.
      await tile(`t:${essay}`).click(); await page.locator('.wall .liblabel', { hasText: 'In outlines' }).locator('button.libmove').click(); await list.locator('button[data-to="later"]:not([aria-disabled])').click();
      await o.so(([t, e]) => !window.outline.mem.page(t).some(({ line }) => line.things.includes(e)), [p, essay]);
      await o.so((k) => window.outline.desk.panes.find((x) => x.view.wall).view.wall.groups.some((g) => g.key.startsWith('later:') && g.tiles.some((t) => t.key === k)), `t:${essay}`);
      // Nothing selected: the list says so, and nothing in it can be chosen.
      await page.evaluate(() => window.outline.desk.panes.find((x) => x.view.wall).view.wall.pick([])); await o.so(() => !document.querySelector('.wall .tile.picked'));
      await label.locator('button.libmove').click(); assert.match(await list.innerText(), /Nothing is selected/); assert.equal(await list.locator('.whitherlist, .whitherfind').count(), 0, 'no list of places that cannot be chosen'); await o.key('Enter'); await list.waitFor({ state: 'detached' });
      // The list stands by its button: scrolled away from, it is put away, and it is never taller than the room under it.
      await tile(`t:${alone}`).click(); await label.locator('button.libmove').click(); await list.waitFor();
      assert.ok(await list.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight), 'all of it is within the window');
      await page.evaluate(() => { document.querySelector('.wall').scrollTop += 300; }); await list.waitFor({ state: 'detached' });
    },
    '“Saved for later” is a name at the edge, before the outlines: pressed, the Library is at that part; what is let go on it waits there, and a line of an outline leaves that outline for it': async (o) => {
      const p = await o.begin('Keep this\n\nAnd for later, this', 'Axles'), { page } = o, tab = page.locator('.strip .tab.later');
      assert.equal(await page.locator('.strip .libs > .tab').first().getAttribute('data-to'), 'later'); assert.equal(await tab.innerText(), 'Saved for later'); assert.match(await tab.getAttribute('aria-label'), /^Saved for later: what was kept with no outline chosen/);
      await tab.click(); await o.so(() => window.outline.desk.panes.some((x) => x.view.wall)); const label = page.locator('.wall .liblabel', { hasText: 'Saved for later' }); await label.waitFor();
      await o.so(() => { const w = document.querySelector('.wall'), l = [...w.querySelectorAll('.liblabel')].find((x) => x.textContent.includes('Saved for later')).getBoundingClientRect(), head = w.querySelector('.asking').getBoundingClientRect(); return w.scrollTop === 0 || Math.abs(l.top - head.bottom) < 60; });
      assert.ok(await dropped(o, '.tab.later', { 'text/uri-list': 'https://later.localhost/read-me', 'text/plain': 'https://later.localhost/read-me' }));
      await o.so(() => [...window.outline.mem.things.values()].some((t) => t.url === 'https://later.localhost/read-me'));
      const id = await page.evaluate(() => [...window.outline.mem.things.values()].find((t) => t.url === 'https://later.localhost/read-me').id);
      await page.locator('.askkeep button', { hasText: 'Not now' }).click(); await page.locator('.askkeep').waitFor({ state: 'detached' });
      await o.so((k) => window.outline.desk.panes.find((x) => x.view.wall).view.wall.groups.some((g) => g.key.startsWith('later:') && g.tiles.some((t) => t.key === k)), `t:${id}`);
      assert.equal(await page.evaluate(() => [...window.outline.mem.libraries.values()].filter((l) => !l.gone && /saved for later/i.test(l.name)).length), 0);
      // A line of an outline, carried onto the name: it leaves the outline and waits on today.
      const line = await page.evaluate((t) => { const { mem } = window.outline, l = mem.page(t).find(({ line }) => line.words.startsWith('And for later')).line.id; mem.carry = { lines: [l], things: [] }; return l; }, p);
      assert.ok(await dropped(o, '.tab.later', { 'application/x-outline': JSON.stringify({ lines: [line], things: [] }) })); await page.evaluate(() => { window.outline.mem.carry = null; });
      await o.so(([l, day]) => window.outline.mem.lines.get(l).page === day, [line, TODAY()]); await o.is(p, ['Keep this']);
      await o.so((k) => window.outline.desk.panes.find((x) => x.view.wall).view.wall.groups.some((g) => g.key.startsWith('later:') && g.tiles.some((t) => t.key === k)), `n:${line}`);
      // What waits there already, let go on the name: it stays on the day it came, and is not made today's.
      const old = await page.evaluate(() => { const { mem } = window.outline; mem.change([['line', 'waitsalready1', { page: 'd:2026-11-03', up: '', pos: 'b', words: 'Kept in November', things: [], made: Date.parse('2026-11-03T10:00:00') }]], { keep: false }); mem.carry = { lines: ['waitsalready1'], things: [] }; return 'waitsalready1'; });
      assert.ok(await dropped(o, '.tab.later', { 'application/x-outline': JSON.stringify({ lines: [old], things: [] }) })); await page.evaluate(() => { window.outline.mem.carry = null; }); await page.waitForTimeout(300);
      assert.equal(await page.evaluate((l) => window.outline.mem.lines.get(l).page, old), 'd:2026-11-03');
      // The command for it.
      assert.ok(await page.evaluate(() => window.outline.desk.can('saved for later').some((c) => c.name.startsWith('Saved for later'))));
    },
    'the Library says what it is: its name and how much, a field to search everything, the ways to group it by their words, the outlines, and where it is saved': async (o) => {
      await o.begin('A rim', 'Rims'); const { page } = o; await o.key('Control+k'); const wall = page.locator('.wall'); await wall.locator('.libname').waitFor();
      assert.equal(await wall.locator('.libname').innerText(), 'Library'); assert.match(await wall.locator('.libtotal').innerText(), /^\d+ items? · \d+ outlines?$/);
      assert.equal(await wall.locator('input.ask').getAttribute('placeholder'), 'Search everything');
      assert.deepEqual(await wall.locator('.sorts').evaluate((el) => [el.querySelector('.groupby').innerText, ...[...el.querySelectorAll('button')].map((b) => b.innerText)]), ['Group by', 'Date', 'Source', 'Kind', 'Outline']);
      const outlines = wall.locator('.liblabel', { hasText: /^Outlines/ }); assert.equal(await outlines.locator('.libact').innerText(), 'New outline'); await o.so(() => Number([...document.querySelectorAll('.wall .liblabel')].find((x) => x.innerText.startsWith('Outlines')).querySelector('span .ink').innerText) === [...window.outline.mem.libraries.values()].filter((l) => !l.gone).length);
      assert.match(await wall.locator('.librows').first().locator('.librow', { hasText: 'Rims' }).innerText(), /Rims\s+1 line · edited today/);
      assert.deepEqual(await wall.locator('.liblabel', { hasText: /^Saved for later/ }).locator('.libact').allInnerTexts(), ['Add files…', 'Move to…'], 'always there, also with nothing in it'); assert.deepEqual(await wall.locator('.liblabel', { hasText: /^In outlines/ }).locator('.libact').allInnerTexts(), ['Move to…']);
      assert.match(await wall.locator('.libsaved').innerText(), /Storage & sync/);
      assert.deepEqual(await tight(page), []);
      for (const by of ['source', 'kind', 'outline', 'time']) { await wall.locator(`.sorts button[data-by="${by}"]`).click(); await wall.locator(`.sorts button.on[data-by="${by}"]`).waitFor(); await wall.locator('.liblabel', { hasText: /^Outlines/ }).waitFor(); assert.deepEqual(await tight(page), [], by); }
      // Nothing found says so, and what to do.
      await wall.locator('input.ask').fill('zzqqxxnothing'); await wall.locator('.libhint', { hasText: 'Nothing matches' }).waitFor(); await wall.locator('input.ask').fill(''); await outlines.waitFor();
      await wall.locator('.libsaved .liblink').click(); await page.locator('.where-kept').first().waitFor(); await page.evaluate(() => window.outline.looks.show(false));
      const before = await page.evaluate(() => window.outline.mem.libraries.size); await outlines.locator('.libact').click(); await o.so((k) => window.outline.mem.libraries.size === k + 1 && window.outline.desk.main.view.place.startsWith('l:'), before);
    },
    'a line that comes back today is said under an outline, wherever it stands': async (o) => {
      const p = await o.begin('What drives the ==small wheel==?', 'Drives'); await o.page.evaluate((to) => { const { mem } = window.outline, d = new Date(Date.now() - 864e5); mem.change([['line', mem.page(to)[0].line.id, { back: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, gap: 1 }]]); }, p);
      await o.begin('Nothing of that here', 'Elsewhere'); const foot = o.page.locator('.pane.main .foot').last(); await foot.locator('[data-part="back"]').click(); await foot.locator('.back', { hasText: 'What drives the' }).waitFor();
      await foot.locator('[data-part$=" show"]').first().click(); await foot.locator('[data-part$=" enough"]').first().click(); await foot.locator('.back', { hasText: 'What drives the' }).waitFor({ state: 'detached' });
    },
  },
};
/** Another computer, whose log comes into the folder: it writes these words in a line, made of what it knew of it. `then`: right after that, before what was written here since. */
const study = (o) => {
  const log = join(o.home, 'log'), rows = () => readdirSync(log).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(log, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((r) => r[1] === 'line' && r[3].words !== undefined).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  writeFileSync(join(log, 'study001.json'), '{"name":"Study"}');
  return {
    last: async (says) => { for (let n = 0; n < 80; n++) { const row = rows().filter((r) => r[3].words.includes(says)).at(-1); if (row) return row; await o.page.waitForTimeout(25); } },
    writes: ([stamp, , id], words, then = false) => appendFileSync(join(log, 'study001.jsonl'), `${JSON.stringify([`${String(then ? Number(stamp.slice(0, 16)) + 1 : Date.now()).padStart(16, '0')}-0000-study001`, 'line', id, { words }, stamp])}\n`),
  };
};
/** Something from another app let go on this part of the edge, as a browser offers it. `at`: where the pointer is then. */
const dropped = (o, selector, data, pictures = [], at = null) => o.page.locator('.strip ' + selector).first().evaluate((el, [data, names, at]) => {
  const dt = new DataTransfer();
  for (const [type, value] of Object.entries(data)) dt.setData(type, value);
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  for (const name of names) dt.items.add(new File([png], name, { type: 'image/png' }));
  const send = type => !el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...(at ? { clientX: at.x, clientY: at.y } : {}) }));
  return send('dragenter') && send('dragover') && send('drop');
}, [data, pictures, at]);
const TODAY = () => { const d = new Date(); return `d:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('what a hand and the keys do', { concurrency: 4, timeout: 110_000 }, (t) => Promise.all(Object.entries(ALL).filter(([part]) => !process.env.PART || part === process.env.PART).map(([part, all]) => t.test(part, async (t) => {
  const hub = part === 'What moves' ? mkdtempSync(join(tmpdir(), 'outline-hub-')) : '';
  if (hub) writeFileSync(join(hub, 'hub.json'), '{}');
  const o = await hands({ hub, finger: part === 'With a finger' });
  try {
    for (const [says, does] of Object.entries(all)) if (!process.env.ONLY || says.includes(process.env.ONLY)) await t.test(says, { timeout: 15_000 }, async () => { /* A viewer stays until it is closed: each begins with none. */ await o.page.evaluate(() => { for (const f of [...(window.outline?.desk?.flies ?? [])]) f.close(); }); await does(o); });
    await t.test('and all of it is there again, opened anew', async () => {
      const said = () => o.page.evaluate((all) => { for (const x of window.outline.desk.panes) x.view.page?.flush?.(); return all.map((p) => JSON.stringify(window.outline.mem.page(p).map(({ line: { id, words, look, done, things, fold, size }, depth }) => [id, words, look, done, things, fold, size, depth]))); }, o.made), was = await said();
      await o.page.waitForTimeout(200); await o.page.reload(); await o.page.waitForFunction(() => window.outline);
      assert.deepEqual(await said(), was); assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
    });
  } finally { await o.stop(); }
}))));
