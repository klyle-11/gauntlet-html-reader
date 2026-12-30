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
