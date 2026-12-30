// The mark that says where what is carried will land tells no lie, and a row of things is never too crowded to read.
//   npm run test:page
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all } from './carry.mjs';

test('the mark of where it would land goes when what is carried leaves the page, and follows the page when that rolls under it', { timeout: 60_000 }, async () => {
  const o = await all({ height: 700 }), { page } = o;
  try {
    const base = await o.state(), mark = () => page.evaluate(() => { const m = document.querySelector('.landing')?.getBoundingClientRect(); return m ? [m.x, m.y, m.width, m.height].map(Math.round).join() : ''; });
    const from = await o.grip('A mill turns');
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 5, from.y + 5, { steps: 3 }); await page.mouse.move(from.x, 500, { steps: 10 }); await page.mouse.move(from.x, 500); await page.waitForTimeout(150);
    const first = await mark(); assert.ok(first, 'a mark while it is carried over the page');
    // The page rolls on by itself at its foot while one holds still: the mark is where it would land now, not where it would have.
    await page.locator('.pane.main .page').first().evaluate((el) => { el.scrollTop += 150; }); await page.waitForTimeout(200);
    const rolled = await mark(); await page.mouse.move(from.x, 500); await page.waitForTimeout(200);
    assert.notEqual(rolled, first, 'the mark has moved with the page'); assert.equal(rolled, await mark(), 'and is where the next move of the hand puts it');
    // Over the bar of the window, which takes nothing: no mark says that it would land in the page.
    await page.mouse.move(600, 20, { steps: 5 }); await page.mouse.move(600, 20); await page.waitForTimeout(150);
    assert.equal(await mark(), '', 'off the page, no mark is left on it');
    await page.mouse.up(); await page.waitForTimeout(300); assert.deepEqual(await o.state(), base, 'let go there, everything is where it was');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});

test('a fifth beside four begins a row under them, a quarter each; in a narrow page none is too narrow to read', { timeout: 110_000 }, async () => {
  for (const width of [1280, 430]) {
    const o = await all({ width, height: 1500 }), { page } = o;
    try {
      const base = await o.state();
      /** Taken, then carried to a part of another, which is brought into sight meanwhile. */
      const beside = async (k, by, f) => { const a = k === 'quote' ? await o.at(o.fig(k).locator('figcaption'), .8, .5) : await o.at(o.fig(k), .3, .5); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 5, a.y + 5, { steps: 3 }); await o.fig(by).scrollIntoViewIfNeeded(); const b = await o.fig(by).boundingBox(), t = { x: b.x + b.width * f, y: b.y + b.height / 2 }; await page.mouse.move(t.x, t.y, { steps: 10 }); await page.mouse.move(t.x, t.y); await page.waitForTimeout(100); await page.mouse.up(); await page.waitForTimeout(250); };
      await beside('quote', 'card', .05); await beside('sound', 'card', .95); await beside('pdf', 'sound', .95); await beside('link', 'pdf', .95);
      await o.until((s) => s.some((l) => l.trim() === '<quote><card><sound><pdf><link>'), 'five stand in one line');
      const col = await o.line('A mill turns').evaluate((el) => { const r = el.parentElement.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; }), all = []; for (const k of ['quote', 'card', 'sound', 'pdf', 'link']) all.push(await o.rect(k));
      assert.ok(all.every((r) => r.width >= 139 && r.left >= col.left - 1 && r.right <= col.right + 1), `${width}: each can be read, within the column: ${JSON.stringify(all.map((r) => Math.round(r.width)))}`);
      assert.ok(all[4].top > all[0].top + 20 && Math.abs(all[4].left - col.left) < 2, `${width}: the fifth begins a row under the first`);
      if (width === 1280) assert.ok(all.slice(0, 4).every((r) => Math.abs(r.top - all[0].top) < 3 && Math.abs(r.width - (col.width - 18) / 4) < 3), 'four across, a quarter each');
      else assert.ok(Math.abs(all[1].top - all[0].top) < 3 && all[2].top > all[0].top + 20, 'two across where the page is narrow');
      for (let i = 0; i < 4; i++) await o.undo(); await o.until((s) => JSON.stringify(s) === JSON.stringify(base), 'four steps back, as it was');
      assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
    } finally { await o.stop(); }
  }
});
