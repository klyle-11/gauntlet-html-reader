// What the browser extension sends (ig-rb-ext, `putOf` in its src/lib/library/outline.ts) is seen in the page it lands in,
// not only in the viewer: a post with a picture of its own shows that picture wherever its line stands, as large as a
// picture is, with its name and where it is from under it.
//   npm run test:page
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paint } from '../screenshots/sample.mjs';
import { open } from './browser.mjs';

/** Where pictures of what was tried are written, when one asks for them. */
const SHOTS = process.env.OUTLINE_SHOTS;

test('a post sent from the browser shows its picture in the page as a picture, wherever its line stands', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: SHOTS ? 2100 : 700, scale: SHOTS ? 2 : 1 }), { page } = o;
  try {
    const drawn = await paint(o.context), [mill, pond] = [drawn.mill, drawn.pond].map((b) => b.toString('base64'));
    const { page: outline } = await o.put({ as: 'outline', to: 'Test outline', md: '# Notes from using it\n\n- Double click to annotate directly on an image\n  - Also from the outline page, not just the viewer\n- A link with no picture of its own' });
    await page.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
    const line = (says) => page.locator('.pane.main .line').filter({ hasText: says }).first().getAttribute('data-line');
    // As its `putOf` says a post that leads somewhere: its address, whose it is, and a small picture of it.
    const post = (id, by, url, data, to, more = {}) => o.put({ do: 'put', id, again: true, title: by, by, url, data, to, ...more });
    const x = await post('ig-x', '@sonnysehra', 'https://x.com/sonnysehra/status/2137788805445029918', mill, `n:${await line('Double click')}`);
    const ig = await post('ig-ig', '@asmall.place', 'https://www.instagram.com/p/DSxAmPlE123/', pond, `n:${await line('Also from')}`);
    const top = await post('ig-top', '@ItzBasin', 'https://x.com/ItzBasin/status/2137788805445029919', pond, outline);
    const bare = await o.put({ do: 'put', id: 'ig-bare', again: true, title: 'A page with nothing to show', url: 'https://nothing.localhost/a', to: `n:${await line('A link with no picture')}` });
    const fig = (r) => page.locator(`.pane.main figure[data-thing="${r.thing}"]`);
    // A link whose picture is only a small mark of its site: 120 by 80.
    const dot = await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 120, height: 80 }), g = c.getContext('2d'); g.fillStyle = '#c8442b'; g.fillRect(0, 0, 120, 80); return c.toDataURL('image/png').split(',')[1]; });
    const mark = await post('ig-mark', 'A site with a small sign', 'https://sign.localhost/a', dot, outline);
    await page.waitForFunction((ids) => ids.every((id) => { const t = window.outline.mem.things.get(id); return t?.thumb > 1 && t.w > 0; }), [x, ig, top, mark].map((r) => r.thing));
    await page.waitForTimeout(300);
    for (const [name, r] of [['under a line', x], ['two lines in', ig], ['at the top', top]]) {
      const img = fig(r).locator('img');
      assert.equal(await img.count(), 1, `${name}: its picture stands in the page`);
      await page.waitForFunction((el) => el.complete && el.naturalWidth > 720, await img.elementHandle());
      const column = await fig(r).evaluate((el) => el.closest('.row').getBoundingClientRect().width);
      const seen = await img.evaluate(async (el) => { await el.decode().catch(() => {}); const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, drawn: el.naturalWidth, tall: el.naturalHeight, src: el.getAttribute('src') }; });
      // As a picture is: as wide as there is room, no wider than the column, in its own proportions, and from the picture it came with (the small one is 720 across at most).
      assert.ok(seen.w >= 400 && seen.w <= column + 1, `${name}: as a picture, ${JSON.stringify(seen)} in ${column}`);
      assert.ok(Math.abs(seen.w / seen.h - seen.drawn / seen.tall) < .02, `${name}: in its own proportions, ${JSON.stringify(seen)}`);
      assert.match(seen.src, /^\/face\//, `${name}: the picture it came with, not the small one`);
      assert.match(await fig(r).innerText(), /@\w+[\s\S]*(x|instagram)\.com/, `${name}: with its name and where it is from`);
      assert.equal(await fig(r).locator('button.more').count(), 1, `${name}: and the arrow to more from there`);
      assert.ok(await fig(r).evaluate((el) => el.parentElement.matches('.seen')), `${name}: among the pictures of its line, where it is made larger and smaller`);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}.png` });
    // Pulled by its corner, it is smaller, as any picture.
    await fig(top).locator('.said').scrollIntoViewIfNeeded();
    const face = await fig(top).locator('.face').boundingBox();
    await page.mouse.move(face.x + face.width - 4, face.y + face.height - 4); await page.mouse.down(); await page.mouse.move(face.x + face.width - 204, face.y + face.height - 104, { steps: 6 }); await page.mouse.up();
    await page.waitForFunction(([id, w]) => document.querySelector(`.pane.main figure[data-thing="${id}"] .face`).getBoundingClientRect().width < w - 100, [top.thing, face.width]);
    assert.match(await fig(top).innerText(), /@ItzBasin[\s\S]*x\.com/, 'made smaller, it keeps its name');
    // A small mark is no picture to look at: it stays small beside its name.
    const small = await fig(mark).locator('img').boundingBox();
    assert.ok(small.width <= 120 && !(await fig(mark).evaluate((el) => el.matches('.posted'))), `a small mark stays small beside its name, ${JSON.stringify(small)}`);
    assert.match(await fig(mark).innerText(), /A site with a small sign[\s\S]*sign\.localhost/);
    // The picture it came with is not to be had (its file is away, as on another computer): the small one stands there, not an empty frame.
    await page.setViewportSize({ width: 420, height: SHOTS ? 1700 : 800 });
    await page.route('**/face/**', (r) => r.abort());
    await page.reload(); await page.waitForFunction(() => window.outline); await page.evaluate((to) => window.outline.desk.go(to, 'here'), outline);
    const again = fig(ig).locator('img');
    await page.waitForFunction((id) => { const el = document.querySelector(`.pane.main figure[data-thing="${id}"] img`); return el?.complete && el.naturalWidth > 0 && /^\/small\//.test(el.getAttribute('src')); }, ig.thing);
    // On a narrow page a picture is no wider than the page.
    const narrow = await fig(x).locator('img').boundingBox(), room = (await page.locator('.pane.main').boundingBox()).width;
    assert.ok(narrow.width > 150 && narrow.x >= 0 && narrow.x + narrow.width <= room, `on a narrow page it fits, ${JSON.stringify(narrow)} in ${room}`);
    assert.ok((await again.boundingBox()).width > 150, 'the small one is shown as large as the picture was');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}-narrow.png` });
    assert.equal(await fig(bare).locator('img').count(), 0, 'what has no picture stays a line');
    assert.ok(await fig(bare).evaluate((el) => el.matches('.lead')), 'what has no picture stays a line');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});

test('a picture that cannot be had is a line with its name, not an empty frame', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: 700, scale: SHOTS ? 2 : 1 }), { page } = o;
  try {
    const { page: outline } = await o.put({ as: 'outline', to: 'Test outline', md: '# Notes from using it\n\n- Double click to annotate directly on an image' });
    await page.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
    // As its `putWithoutFile` says a picture whose file the browser could not read: the post's address, and the picture's own
    // for the app to fetch. No such site is there (`.invalid` never is), as when the site refuses.
    const lost = await o.put({ do: 'put', id: 'ig-lost', again: true, title: '@asmall.place', by: '@asmall.place', url: 'https://www.instagram.invalid/p/DSxAmPlE123/', src: 'https://scontent.instagram.invalid/v/t51/abc.jpg', to: outline });
    const fig = page.locator(`.pane.main figure[data-thing="${lost.thing}"]`);
    await page.waitForFunction((id) => document.querySelector(`.pane.main figure[data-thing="${id}"]`)?.matches('.lead'), lost.thing);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}-lost.png` });
    assert.equal(await fig.locator('img').count(), 0, 'no frame with nothing in it');
    assert.match(await fig.innerText(), /@asmall\.place[\s\S]*instagram\.invalid/, 'its name and where it is from');
    assert.ok((await fig.boundingBox()).height < 40, 'one line');
  } finally { await o.stop(); }
});

test('several posts in one line: each keeps its source on one line with its arrow, its number among the sources stands on its picture, and a slow picture has its room from the start', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: 900 }), { page } = o;
  try {
    const drawn = await paint(o.context), { page: outline } = await o.put({ as: 'outline', to: 'Mills', md: '# Posts' });
    await page.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
    const post = (id, by, url, data, more = {}) => o.put({ do: 'put', id, again: true, title: by, by, url, data: data.toString('base64'), to: outline, ...more });
    const all = [await post('row-a', '@one', 'https://x.com/one/status/1', drawn.mill), await post('row-b', '@two', 'https://www.instagram.com/p/a-long-address-of-a-post/', drawn.pond), await post('row-c', '@three with a much longer name that goes on', 'https://x.com/three/status/3', drawn.squares)];
    await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.get(id)?.w > 0), all.map((r) => r.thing));
    // As when they were dropped together: the three are the things of one line.
    await page.evaluate(([l, ts]) => window.outline.mem.change([['line', l, { things: ts }], ['line', 'row-b', { gone: Date.now() }], ['line', 'row-c', { gone: Date.now() }]], { keep: false }), [all[0].line, all.map((r) => r.thing)]);
    const figs = page.locator('.pane.main .seen > figure.posted');
    const fits = async (what) => {
      await page.waitForFunction(() => document.querySelectorAll('.pane.main .seen > figure.posted').length === 3 && document.querySelector('.pane.main .cited, .pane.main.cited, .cited .pane.main') !== null);
      await page.waitForTimeout(200);
      for (const at of await figs.evaluateAll((els) => els.map((el) => { const b = (x) => x.getBoundingClientRect(), f = b(el.querySelector('.face')), s = b(el.querySelector('small')), a = b(el.querySelector('button.more')), n = getComputedStyle(el, '::before'), top = parseFloat(n.top), tall = parseFloat(n.height);
        return { name: el.innerText.split('\n')[0], pic: [f.left, f.right, f.top, f.bottom].map(Math.round), line: Math.round(s.height), arrow: [Math.round(a.right), Math.round(a.top - s.top)], n: n.content, at: Math.round(b(el).top + top + tall) }; }))) {
        assert.ok(at.line < 30, `${what}: where it is from is one line, ${JSON.stringify(at)}`);
        assert.ok(at.arrow[0] <= at.pic[1] + 1 && Math.abs(at.arrow[1]) < 12, `${what}: the arrow stands on that line, within the picture's width, ${JSON.stringify(at)}`);
        assert.match(at.n, /^"\d"$/, `${what}: it has its number among the sources`);
        assert.ok(at.at <= at.pic[3], `${what}: the number stands on the picture, not on the line that says where it is from, ${JSON.stringify(at)}`);
      }
    };
    await fits('side by side');
    await page.setViewportSize({ width: 420, height: 900 });
    await fits('on a narrow page');
    assert.ok((await figs.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right))).every((r) => r <= 420), 'none is wider than the page');
    assert.match(await page.locator('.pane.main .foot ol, .pane.main ol').last().innerText(), /^@one\n@two\n@three with a much longer name that goes on$/, 'a post named by whose it is is said once among the sources');
    // Slow: the picture takes its time, and its place is there before it.
    await page.setViewportSize({ width: 900, height: 900 });
    await page.route(/\/(face|small)\//, async (r) => { await new Promise((d) => setTimeout(d, 1500)); await r.continue().catch(() => {}); });
    await page.reload(); await page.waitForFunction(() => window.outline); await page.evaluate((to) => window.outline.desk.go(to, 'here'), outline);
    await figs.first().waitFor();
    const tall = () => figs.evaluateAll((els) => els.map((el) => [el.querySelector('img').complete && el.querySelector('img').naturalWidth > 0, Math.round(el.getBoundingClientRect().height)]));
    const before = await tall();
    assert.ok(before.every(([there, h]) => !there && h > 150), `its room is kept while it comes, ${JSON.stringify(before)}`);
    await page.waitForFunction(() => [...document.querySelectorAll('.pane.main .seen > figure.posted img')].every((i) => i.complete && i.naturalWidth > 0));
    assert.deepEqual((await tall()).map(([, h]) => h), before.map(([, h]) => h), 'nothing moves when it has come');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});

test('a card with no picture has its number among the sources after its name, not on its address; and all of a title is selected in the title', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: 700 }), { page } = o;
  try {
    const { page: outline } = await o.put({ as: 'outline', to: 'Mills', md: '# Notes\n\n- one' });
    await page.evaluate((x) => window.outline.desk.go(x, 'here'), outline);
    const { thing } = await o.put({ do: 'put', id: 'card', again: true, title: '@quay', by: '@quay', url: 'https://x.localhost/quay/status/9', to: outline });
    const card = page.locator(`.pane.main .thing[data-thing="${thing}"]`);
    await page.waitForFunction((id) => document.querySelector(`.pane.main .thing[data-thing="${id}"]`)?.dataset.n === '1', thing);
    assert.deepEqual(await card.evaluate((el) => [getComputedStyle(el, '::before').content, getComputedStyle(el.querySelector('.said > strong'), '::after').content]), ['none', '"1"']);
    const title = page.locator('.pane.main header.library h1'), lines = () => page.locator('.pane.main .line').allInnerTexts(), before = await lines();
    await title.click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Water mills');
    assert.equal(await title.innerText(), 'Water mills', 'what is typed takes the place of the name');
    assert.deepEqual(await lines(), before, 'and no line of the page has changed');
  } finally { await o.stop(); }
});
