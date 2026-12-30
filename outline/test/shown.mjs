// What the browser extension sends (ig-rb-ext, `putOf` in its src/lib/library/outline.ts) is seen in the page it lands in,
// not only in the viewer: a post with a picture of its own shows that picture wherever its line stands.
//   npm run test:page
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paint } from '../screenshots/sample.mjs';
import { open } from './browser.mjs';

/** Where pictures of what was tried are written, when one asks for them. */
const SHOTS = process.env.OUTLINE_SHOTS;

test('a post sent from the browser shows its picture in the page, wherever its line stands', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: 700, scale: SHOTS ? 2 : 1 }), { page } = o;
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
    await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.get(id)?.thumb > 1), [x, ig, top].map((r) => r.thing));
    await page.waitForTimeout(300);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}.png` });
    for (const [name, r] of [['under a line', x], ['two lines in', ig], ['at the top', top]]) {
      const img = fig(r).locator('img');
      assert.equal(await img.count(), 1, `${name}: its picture stands in the page`);
      const seen = await img.evaluate(async (el) => { await el.decode().catch(() => {}); const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, drawn: el.naturalWidth }; });
      assert.ok(seen.drawn > 0 && seen.w >= 60 && seen.h >= 40 && seen.w <= 240, `${name}: at a modest size, ${JSON.stringify(seen)}`);
      assert.match(await fig(r).innerText(), /@\w+[\s\S]*(x|instagram)\.com/, `${name}: with its name and where it is from`);
    }
    assert.equal(await fig(bare).locator('img').count(), 0, 'what has no picture stays a line');
    assert.ok(await fig(bare).evaluate((el) => el.matches('.lead')), 'what has no picture stays a line');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});
