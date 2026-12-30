// Finding in the page, a point under an item, the sources at the foot, a quote in the Library, room beside what stands at
// the side, and an accent that stands apart from the paper: in a real browser.
//   npm run test:page          OUTLINE_SHOTS=<folder> writes pictures of each step there
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { open } from './browser.mjs';
import { fig, mill } from '../screenshots/open.mjs';

const SHOTS = process.env.OUTLINE_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: join(SHOTS, `${name}.png`) }); } };
const flushed = (p, to) => p.evaluate((x) => { const { mem, desk } = window.outline; for (const pane of desk.panes) pane.view.page?.flush?.(); return mem.page(x).map(({ line, depth }) => ({ id: line.id, depth, look: line.look, words: line.words, things: line.things })); }, to);
const lit = (p, name) => p.evaluate((n) => [...(CSS.highlights.get(n) ?? [])].map((r) => r.toString()), name);
const clean = (o) => o.errors.filter((e) => !/Failed to load resource|ERR_/.test(e));

test('Ctrl/⌘F finds in the page: every place marked, “n of m”, Enter and Shift+Enter step, what is folded opens, Escape gives the pencil back', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1180, height: 820, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const m = await mill(o);
    // A part is folded: a match inside it is found all the same.
    await p.evaluate((to) => { const { mem } = window.outline, l = mem.page(to).find(({ line }) => line.words.includes('The wheels, counted')).line; mem.change([['line', l.id, { fold: true }]]); }, m.to);
    await p.getByText('Still to find out').click(); await p.keyboard.press('End');
    // The page is longer than the window since a post is drawn by its picture: from its top, the first place is the first in sight.
    await p.evaluate(() => { for (const el of document.querySelectorAll('.pane.main, .pane.main *')) if (el.scrollTop) el.scrollTop = 0; });
    await p.keyboard.press('ControlOrMeta+f');
    const bar = p.locator('.pane.main .findbar'); await bar.waitFor();
    assert.equal(await p.evaluate(() => document.activeElement?.closest('.findbar') && document.activeElement.tagName), 'INPUT');
    assert.deepEqual(await bar.locator('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent)), ['Previous match', 'Next match', 'Close']);
    await p.keyboard.type('wheel');
    await p.waitForFunction(() => /^1 of \d+$/.test(document.querySelector('.findn')?.textContent ?? ''));
    const n = Number((await bar.locator('.findn').innerText()).split(' of ')[1]);
    // In a line, in a post's words, and the film that is called so (it has no words in sight: it is ringed).
    assert.ok(n >= 3, `places: ${n}`);
    assert.equal((await lit(p, 'found')).length + (await lit(p, 'foundat')).length + await p.locator('.pane.main [data-thing]:is(.found, .foundat)').count(), n);
    // It stands in the page, beside the names at the edge, not under them.
    { const [b, names] = await Promise.all([bar.boundingBox(), p.locator('.strip').boundingBox()]); assert.ok(b.x + b.width <= names.x, `the bar ends before the names: ${b.x + b.width} > ${names.x}`); }
    await shot(p, 'find-bar-with-matches');
    const seen = new Set();
    for (let i = 0; i < n; i++) { seen.add(await bar.locator('.findn').innerText()); const at = await p.evaluate(() => { const r = [...(CSS.highlights.get('foundat') ?? [])][0], el = r ? r.startContainer.parentElement : document.querySelector('.pane.main [data-thing].foundat'), b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, away: !!el.closest('.away') }; }); assert.ok(!at.away && at.bottom > 0 && at.top < 820, `place ${i + 1} is in sight: ${JSON.stringify(at)}`); await p.keyboard.press('Enter'); await p.waitForTimeout(120); }
    assert.equal(seen.size, n, 'Enter went through every one');
    assert.equal(await bar.locator('.findn').innerText(), `1 of ${n}`, 'and round to the first');
    await p.keyboard.press('Shift+Enter'); assert.equal(await bar.locator('.findn').innerText(), `${n} of ${n}`);
    await p.keyboard.press('ArrowDown'); assert.equal(await bar.locator('.findn').innerText(), `1 of ${n}`);
    // What was folded holds one: it is open now.
    assert.equal((await flushed(p, m.to)).length > 0 && await p.evaluate((to) => window.outline.mem.page(to).find(({ line }) => line.words.includes('The wheels, counted')).line.fold, m.to), false);
    // Nothing found says so.
    await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('zzzz'); await p.waitForFunction(() => document.querySelector('.findn')?.textContent === 'Not found');
    // Escape: the bar goes, the marks go, and one writes on where one was.
    await p.keyboard.press('Escape');
    assert.equal(await bar.isVisible(), false); assert.equal((await lit(p, 'found')).length + (await lit(p, 'foundat')).length, 0);
    await p.keyboard.type(' yet');
    assert.ok((await flushed(p, m.to)).some((l) => l.words === 'Still to find out yet'));
    // The pane shows something else: the bar that looked through what stood there goes with it.
    await p.keyboard.press('ControlOrMeta+f'); await bar.waitFor(); await p.evaluate(() => window.outline.desk.main.show('wall')); await p.locator('.tile').first().waitFor();
    assert.equal(await bar.isVisible(), false, 'no bar is left over what it did not look through');
    await p.evaluate((to) => window.outline.desk.main.show(to), m.to); await p.getByText('Still to find out').waitFor();
    // Ctrl/⌘K is still the search of everything.
    await p.keyboard.press('ControlOrMeta+k'); await p.waitForFunction(() => !!document.activeElement?.closest('.ask, .wall, .asks, [role="search"], header') && document.activeElement.tagName === 'INPUT');
    assert.equal(await bar.isVisible(), false);
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});

test('what is written under an item among points is a point: Enter on it, the arrow under it, and Enter at its line', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1180, height: 820, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const m = await mill(o), under = async (words) => { const all = await flushed(p, m.to); return all.find((l) => l.words === words); };
    // Selected, Enter: a line under the item.
    await fig(p, m.post).click(); await p.keyboard.press('Enter'); await p.keyboard.type('By Enter');
    assert.equal((await under('By Enter')).look, 'li');
    // The return arrow at its foot.
    await fig(p, m.quote).click(); await shot(p, 'arrow-under-an-item');
    await p.locator('.pane.main .underbtn:not([hidden])').first().click(); await p.keyboard.type('By the arrow');
    assert.equal((await under('By the arrow')).look, 'li');
    await shot(p, 'arrow-under-an-item-new-line');
    // Enter in a point goes on with a point, and one under an item's own line (the pencil put there by the keys) too.
    await p.keyboard.press('Enter'); await p.keyboard.type('And on');
    assert.equal((await under('And on')).look, 'li');
    // A paragraph one chose stays one: among plain lines nothing becomes a point.
    const plain = await o.put({ as: 'outline', to: 'Plain', text: 'One plain line' });
    await o.put({ url: 'http://pics.localhost:9/a.html', title: 'A page', to: plain.page });
    await p.evaluate((x) => window.outline.desk.go(x, 'here'), plain.page);
    const card = p.locator('.pane.main figure.thing').first(); await card.click(); await p.keyboard.press('Enter'); await p.keyboard.type('Plain under');
    assert.equal((await flushed(p, plain.page)).find((l) => l.words === 'Plain under').look, '');
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});

test('the sources at the foot are open until they are shut, and that is remembered', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1180, height: 820, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const m = await mill(o), word = p.locator('.pane.main .foot button[data-part="sources"]');
    await word.scrollIntoViewIfNeeded();
    assert.equal(await word.getAttribute('aria-expanded'), 'true');
    assert.ok(await p.locator('.pane.main .foot ol li').count() >= 1);
    await shot(p, 'sources-open-at-the-foot');
    await word.click(); assert.equal(await word.getAttribute('aria-expanded'), 'false'); assert.equal(await p.locator('.pane.main .foot ol').count(), 0);
    await p.reload(); await p.waitForFunction(() => window.outline); await p.evaluate((x) => window.outline.desk.go(x, 'here'), m.to);
    await word.waitFor(); assert.equal(await word.getAttribute('aria-expanded'), 'false', 'shut, it stays shut');
    await word.click(); assert.equal(await word.getAttribute('aria-expanded'), 'true');
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});

test('in the Library a quote is its words, with “Copy” and where it is from; a site’s own picture is not an item’s', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1180, height: 820, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const m = await mill(o);
    // Two posts of one site came with the very same picture: the site's, not theirs. A third has its own.
    const png = (r, g, b) => p.evaluate(([r, g, b]) => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const x = c.getContext('2d'); x.fillStyle = `rgb(${r},${g},${b})`; x.fillRect(0, 0, 600, 400); x.fillStyle = '#fff'; x.fillRect(200, 120, 200, 160); return c.toDataURL('image/png').split(',')[1]; }, [r, g, b]);
    const splash = await png(230, 60, 120), own = await png(40, 120, 200);
    const a = await o.put({ url: 'https://insta.example/p/AAA111/', title: 'asmall.place', data: splash, to: m.to }), b = await o.put({ url: 'https://insta.example/p/BBB222/', title: 'another.place', data: splash, to: m.to }), c = await o.put({ url: 'https://insta.example/p/CCC333/', title: 'third.place', data: own, to: m.to });
    await p.waitForFunction(([a, b, c]) => { const t = window.outline.mem.things; return t.get(a).thumb === 1 && t.get(b).thumb === 1 && t.get(c).thumb > 1; }, [a.thing, b.thing, c.thing], { timeout: 20_000 });
    await p.evaluate(() => window.outline.desk.go('wall', 'here'));
    const tile = p.locator(`.tile[data-thing="${m.quote}"]`).first(); await tile.waitFor();
    assert.match(await tile.locator('blockquote').innerText(), /A mill turns by the water/);
    assert.equal(await tile.locator('img').count(), 0, 'no picture in place of its words');
    await tile.locator('button.copies').click();
    await tile.locator('button.copies', { hasText: /^Copied$/ }).waitFor(); // The clipboard answers when it can.
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^A mill turns by the water that runs under it, and the miller takes a sixteenth of what he grinds\.\nOn mills · http:\/\/mills/);
    const asks = p.locator('.askkeep').getByRole('button', { name: 'Not now' }); if (await asks.count()) await asks.click();
    await shot(p, 'library-quote-with-copy');
    // The two with the site's picture: their name and their address, no picture; the third shows its own.
    for (const id of [a.thing, b.thing]) { const t = p.locator(`.tile[data-thing="${id}"]`).first(); await t.waitFor(); assert.equal(await t.locator('img').count(), 0); assert.match(await t.innerText(), /insta\.example\/p\//); }
    assert.equal(await p.locator(`.tile[data-thing="${c.thing}"] img`).count(), 1);
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});

test('lines beside something that stands at the side and reaches into the column make room for it, at either side', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1280, height: 860, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const m = await mill(o), text = 'A long line that would run the whole width of the column were nothing in its way, and so it has to break before what stands beside it, every time, with its point. ';
    const made = await o.put({ as: 'outline', to: 'Beside', md: ['- First of them', ...[1, 2, 3, 4, 5, 6].map((i) => `- ${i}. ${text}`)].join('\n') });
    await p.evaluate((x) => window.outline.desk.go(x, 'here'), made.page);
    await p.getByText('First of them').waitFor();
    const col = await p.locator('.pane.main .line').filter({ hasText: 'First of them' }).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; });
    const overlaps = () => p.evaluate(() => { const loose = [...document.querySelectorAll('.pane.main .line.loose')].map((l) => l.getBoundingClientRect()), out = []; for (const w of document.querySelectorAll('.pane.main .line:not(.loose)')) { const r = w.getBoundingClientRect(), grip = w.querySelector('.words').getBoundingClientRect(); for (const b of loose) if (b.bottom > r.top + 2 && b.top < r.bottom - 2 && b.right > Math.min(r.left, grip.left) + 2 && b.left < r.right - 2) out.push(w.textContent.slice(0, 20)); } return out; });
    for (const side of ['right', 'left']) {
      // The picture, put at the side so that it reaches well into the column.
      const first = (await flushed(p, made.page))[1].id;
      await p.evaluate(([page, up, pic, x]) => { const { mem } = window.outline; mem.change([['line', `side${x < 0 ? 'l' : 'r'}00001`, { page, up, pos: 'z', words: '', things: [pic], at: { x, y: 6, w: 220 }, made: Date.now() }]]); }, [made.page, first, m.pic, side === 'right' ? Math.round(col.width - 200) : -40]);
      await p.locator('.pane.main .line.loose img').last().waitFor();
      await p.waitForFunction(() => document.querySelectorAll('.pane.main .line.shy').length > 0);
      await p.waitForTimeout(250);
      assert.deepEqual(await overlaps(), [], `nothing is written under it at the ${side}`);
      await shot(p, `item-at-the-${side}-text-wraps`);
      await p.evaluate((x) => { const { mem } = window.outline; mem.change([['line', x, { gone: Date.now() }]]); }, `side${side === 'left' ? 'l' : 'r'}00001`);
      await p.waitForFunction(() => document.querySelectorAll('.pane.main .line.shy').length === 0);
    }
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});

test('on a paper of one’s own colour the accent is worked out to stand apart from it: no orange points on orange', { timeout: 90_000 }, async () => {
  const o = await open({ width: 1180, height: 820, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    await mill(o);
    // The Library beside it: its links and marks are in the accent.
    await p.evaluate(() => window.outline.desk.go('wall')); await p.locator('.tile').first().waitFor();
    const hue = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; return !d ? -1 : (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; };
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    for (const [name, paper] of [['orange', '#f99d45'], ['blue', '#2456a6'], ['green', '#cfe3c0'], ['dark', '#1b1b22']]) {
      await p.evaluate((c) => window.outline.mem.setOwn({ paperOn: c }), paper);
      await p.waitForFunction((c) => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim().toLowerCase() === c, paper);
      const got = await p.evaluate(() => { const probe = document.createElement('i'); document.body.append(probe); const read = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; }; const out = { mark: read('--mark'), accent: read('--accent'), paper: read('--paper') }; probe.remove(); return out; });
      assert.ok(ratio(got.mark, got.paper) >= 3.2, `${name}: the mark is seen (${ratio(got.mark, got.paper).toFixed(2)})`);
      assert.ok(ratio(got.accent, got.paper) >= 4.3, `${name}: the accent can be read (${ratio(got.accent, got.paper).toFixed(2)})`);
      if (name === 'orange') { const d = Math.abs(hue(got.mark) - hue(got.paper)) % 360; assert.ok(Math.min(d, 360 - d) > 90, `the points are not orange on orange: ${got.mark} on ${got.paper}`); }
      await shot(p, `accent-on-${name}`);
    }
    assert.deepEqual(clean(o), []);
  } finally { await o.stop(); }
});
