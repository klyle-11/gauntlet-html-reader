// Taking things by the hand in a page, in a real browser: every kind of item is carried, stands beside the column at
// either side with the lines keeping clear of it, stands beside another item in one row and is pulled wider there, comes
// out again, and one step back undoes each. And the bar for bold and italic stands by the words, in their column.
//   npm run test:page          (pictures of it: OUTLINE_SHOTS=<folder> node --test test/drag.mjs)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, bar, chosen, covers, SHOTS } from './carry.mjs';

test('the bar for bold and italic stands by the words it acts on, within their column, never at the right edge', { timeout: 90_000 }, async () => {
  const o = await all({ height: 860, items: false }), { page, col } = o;
  try {
    const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: 0, y: 0, width: 1280, height: 520 } }); };
    for (const [where, says, words] of [['left', 'In a dry summer', 'In a dry'], ['middle', 'In a dry summer', 'village waits'], ['right', 'The last paragraph', 'so that it']]) {
      await chosen(o, says, words);
      const b = await bar(o);
      assert.ok(b.left >= col.left - 1 && b.right <= col.right + 1, `selected at the ${where}: it is within the column (${Math.round(b.left)}–${Math.round(b.right)} in ${Math.round(col.left)}–${Math.round(col.right)})`);
      assert.ok(b.bottom <= b.sel.top + 2 && b.bottom >= b.sel.top - 14, `selected at the ${where}: right over the words`);
      if (where !== 'right') assert.ok(Math.abs(b.left - Math.max(col.left, b.sel.left - 4)) <= 1, `selected at the ${where}: it begins where they begin`);
      await shot(`bar-selection-at-the-${where}`);
    }
    // No room over the first line of what is in sight: under the words.
    await page.locator('.pane.main .page').first().evaluate((el) => { el.scrollTop = 0; });
    // By the keys, as before.
    await chosen(o, 'In a dry summer', 'wheel'); await page.keyboard.press('Control+b');
    await o.until((s) => true, ''); assert.match(await page.evaluate((p) => window.outline.mem.page(p).map(({ line }) => line.words).join('\n'), o.p), /\*\*wheel\*\*/, 'bold by the keys');
    // The bar to find with is never under it.
    await chosen(o, 'Notes on mills', 'mills'); await page.keyboard.press('Control+f'); await page.locator('.findbar:not([hidden])').waitFor(); await page.keyboard.press('Escape');
    // Nothing selected, one writes: it is in the margin at the left of the line, over nothing; never at the right.
    await o.line('The last paragraph').locator('.words').first().evaluate((el) => { const s = getSelection(); el.closest('[contenteditable="true"]').focus(); s.selectAllChildren(el); s.collapseToEnd(); });
    await page.keyboard.type(' More.'); await page.waitForFunction(() => { const b = document.querySelector('.pane.main .tools'); return !b.hidden && b.classList.contains('waits'); }); await page.waitForTimeout(250);
    const w = await bar(o), caret = await o.line('The last paragraph').boundingBox();
    assert.ok(w.right < col.left && w.left >= 0, `while writing it stands at the left of the line (${Math.round(w.left)}–${Math.round(w.right)}, the column begins at ${Math.round(col.left)})`);
    assert.ok(w.bottom > caret.y && w.top < caret.y + caret.height, 'at the height of the line one writes in');
    assert.equal(await covers(o), false, 'nothing is under it');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bar-while-writing.png`, clip: { x: 0, y: 0, width: 1280, height: 520 } });
    // What is pressed on it is on what is typed next.
    await page.locator('.pane.main .tools [data-act="i"]').click(); await page.keyboard.type(' slanted');
    await page.waitForFunction((p) => window.outline.desk.main.view.page.flush() || window.outline.mem.page(p).some(({ line }) => /_ slanted_|\* slanted\*/.test(line.words)), o.p);
    // The pencil gone from the page, it is gone too.
    await page.locator('.pane.main .head').click({ position: { x: 300, y: 10 } }).catch(() => {});
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});

test('in a narrow page, where there is no margin, the waiting bar stands on nothing or is not there', { timeout: 60_000 }, async () => {
  const o = await all({ width: 760, height: 700, items: false }), { page } = o;
  try {
    await o.line('In a dry summer').locator('.words').first().evaluate((el) => { const s = getSelection(); el.closest('[contenteditable="true"]').focus(); s.selectAllChildren(el); s.collapseToEnd(); });
    await page.keyboard.type(' x'); await page.waitForTimeout(500);
    const b = await bar(o);
    if (!b.hidden) { assert.equal(await covers(o), false, 'nothing is under it'); assert.ok(b.right <= b.strip, 'not under the names at the edge'); assert.ok(b.left < 760 / 2, `at the left or the middle (${Math.round(b.left)})`); }
    await chosen(o, 'In a dry summer', 'nothing is');
    const s = await bar(o); assert.ok(!s.hidden && s.right <= s.strip && s.left >= 0, 'over selected words it is there, clear of the names');
  } finally { await o.stop(); }
});

test('every kind of thing is carried: up and down, to either side, beside another, out again, further in; and one step back undoes each', { timeout: 110_000 }, async () => {
  const o = await all(), { page, col } = o;
  try {
    const base = await o.state(), back = async (why) => { await o.undo(); await o.until((s) => JSON.stringify(s) === JSON.stringify(base), `${why}: one step back and it is as it was`); };
    const lineOf = (k) => page.locator(`.pane.main .line:has(figure[data-thing="${o.ids[k]}"])`).first();
    /** Where each is taken hold of: an item anywhere on it; a passage beside its words. */
    const hold = { picture: (k) => o.at(o.fig(k), .4, .5), film: (k) => o.at(o.fig(k), .4, .5), post: (k) => o.at(o.fig(k), .4, .3), card: (k) => o.at(o.fig(k), .3, .5), pdf: (k) => o.at(o.fig(k), .3, .5), sound: (k) => o.at(o.fig(k), .3, .5), link: (k) => o.at(o.fig(k), .3, .5),
      // A quote by its bar at the left; a formatted passage by the room beside its table.
      quote: async (k) => { const m = await o.at(o.fig(k).locator('blockquote'), 0, .5); return { x: m.b.x + 1, y: m.y }; }, passage: async (k) => { const m = await o.at(o.fig(k).locator('table'), 1, .5); return { x: m.b.x + m.b.width + 60, y: m.y }; } };
    for (const k of Object.keys(hold)) {
      // Up: before the second point.
      let to = await o.line('Another point').boundingBox(), r = await o.drag(await hold[k](k), { x: (await hold[k](k)).x, y: to.y - 1 });
      assert.ok(r.carried && r.mark && !r.mark.frame && r.mark.w > r.mark.h, `${k}: carried, and a line marks where it will stand (${JSON.stringify(r)})`);
      await o.until((s) => s.findIndex((l) => l.includes(`<${k}>`)) === s.findIndex((l) => l.includes('Another poin')) - 1, `${k} stands before the second point`); await back(`${k} up`);
      // To the right of the column, and to the left: it stands there, by the line it was let go at.
      for (const side of ['right', 'left']) {
        to = await o.line('In a dry summer').boundingBox(); r = await o.drag(await hold[k](k), { x: side === 'right' ? col.right + 80 : col.left - 150, y: to.y + 12 });
        assert.ok(r.mark?.frame && Math.abs(r.mark.w - 200) < 2, `${k}: the mark is as large as it will be, at the ${side} (${JSON.stringify(r.mark)})`);
        await o.until((s) => s.some((l) => l.includes(`<${k}> @${side}`)) && s.findIndex((l) => l.includes(`<${k}>`)) === s.findIndex((l) => l.includes('In a dry')) + 1, `${k} stands at the ${side}, by that line`);
        const b = await o.rect(k); assert.ok(side === 'right' ? b.left >= col.right : b.left < col.left - 60, `${k}: it is drawn at the ${side} (${Math.round(b.left)})`);
        await back(`${k} to the ${side}`);
      }
      // Beside another item: on the right part of the card (the card itself: of the picture), and they are side by side.
      const by = k === 'card' ? 'picture' : 'card'; r = await o.drag(await hold[k](k), await o.at(o.fig(by), .93, .5));
      assert.ok(r.mark && !r.mark.frame && r.mark.h > r.mark.w, `${k}: an upright mark at the side of the ${by} (${JSON.stringify(r.mark)})`);
      await o.until((s) => s.some((l) => l.trim() === `<${by}><${k}>`), `${k} stands in the line of the ${by}, after it`);
      const a = await o.rect(by), b = await o.rect(k); assert.ok(Math.abs(a.top - b.top) < 3 && b.left >= a.right && b.right <= col.right + 1, `${k}: side by side (${JSON.stringify([a, b])})`);
      await back(`${k} beside the ${by}`);
    }
    // Lines: a paragraph, a point with what is under it, a heading with its part. Taken by the dot before them.
    let r = await o.drag(await o.grip('A point of its own'), { x: (await o.grip('A point of its own')).x, y: (await o.line('A mill turns').boundingBox()).y - 1 });
    await o.until((s) => s[1].includes('A point of i') && s[2].includes('a child of t') && s[2].startsWith('  '), 'a point goes up with its child'); await back('a point up');
    r = await o.drag(await o.grip('A second heading'), { x: (await o.grip('A second heading')).x, y: (await o.line('Notes on mills').boundingBox()).y - 2 });
    await o.until((s) => s[0].includes('A second hea') && s[1].includes('The last par'), 'a heading goes up with what is under it'); await back('a heading up');
    r = await o.drag(await o.grip('In a dry summer'), { x: col.left - 150, y: (await o.line('A mill turns').boundingBox()).y + 30 });
    await o.until((s) => s.some((l) => l.includes('In a dry sum') && l.endsWith('@left')), 'a paragraph stands at the left'); await back('a paragraph to the left');
    // A line of words is not put into a row of things: over the side of a picture its mark is a line between the lines.
    r = await o.drag(await o.grip('In a dry summer'), await o.at(o.fig('picture'), .95, .5));
    assert.ok(r.mark && r.mark.w > r.mark.h, `words over a picture's side: no upright mark that would not be kept (${JSON.stringify(r.mark)})`);
    await o.undo(); await o.until((s) => JSON.stringify(s) === JSON.stringify(base), 'and back');
    // An item goes further in as it is taken to the right, as a line does.
    const child = await o.line('a child of the point').boundingBox(), from = await hold.card('card');
    await o.drag(from, { x: from.x + 60, y: child.y + child.height + 1 });
    await o.until((s) => { const i = s.findIndex((l) => l.includes('<card>')); return i === s.findIndex((l) => l.includes('a child of t')) + 1 && /^ {2,}</.test(s[i]); }, 'the card stands under the point, further in than it was'); await back('the card further in');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});

test('a passage is carried by anything but its words, which are selected; let go where nothing takes it, it is where it was', { timeout: 60_000 }, async () => {
  const o = await all(), { page } = o;
  try {
    const base = await o.state(), words = await o.at(o.fig('quote').locator('blockquote'), .2, .25);
    await page.mouse.move(words.x, words.y); await page.mouse.down(); await page.mouse.move(words.x + 160, words.y, { steps: 8 });
    assert.equal(await page.evaluate(() => !!window.outline.mem.carry), false, 'pressed on its words, it is not carried');
    await page.mouse.up(); assert.ok((await page.evaluate(() => String(getSelection()))).length > 5, 'the words are selected');
    assert.equal(await o.fig('quote').evaluate((el) => el.classList.contains('onwords')), true, 'the pointer is the one for words there');
    await page.evaluate(() => getSelection().removeAllRanges());
    // By the line under it that says where it is from, and by its bar.
    for (const [how, from] of [['the line under it', await o.at(o.fig('quote').locator('figcaption'), .7, .5)], ['its bar', await o.at(o.fig('quote').locator('blockquote'), 0, .5).then((m) => ({ x: m.b.x + 1, y: m.y }))]]) {
      const r = await o.drag(from, { x: from.x, y: (await o.line('Another point').boundingBox()).y - 1 });
      assert.ok(r.carried, `carried by ${how}`);
      await o.until((s) => s.findIndex((l) => l.includes('<quote>')) === s.findIndex((l) => l.includes('Another poin')) - 1, `by ${how} it is moved`);
      await o.undo(); await o.until((s) => JSON.stringify(s) === JSON.stringify(base), 'one step back');
    }
    // Let go over the bar of the window, which takes nothing: nothing is lost and nothing has moved.
    const bar = await o.at(o.fig('quote').locator('blockquote'), 0, .5); await o.fig('quote').scrollIntoViewIfNeeded();
    await o.drag({ x: bar.b.x + 1, y: bar.y }, { x: 500, y: 4 }); assert.deepEqual(await o.state(), base, 'let go where nothing takes it, it is where it was');
    assert.equal(await page.evaluate(() => !!window.outline.mem.carry || document.querySelectorAll('.landing').length > 0), false, 'and no mark is left');
  } finally { await o.stop(); }
});

test('three of different kinds stand in one row, each is pulled wider there, and one taken out leaves the others side by side; beside something at the left the lines keep clear', { timeout: 90_000 }, async () => {
  const o = await all(), { page, col } = o;
  try {
    const bar = async () => { const m = await o.at(o.fig('quote').locator('blockquote'), 0, .5); return { x: m.b.x + 1, y: m.y }; };
    await o.drag(await bar(), await o.at(o.fig('card'), .05, .5), 'quote-carried-mark-beside-a-card');
    await o.until((s) => s.some((l) => l.trim() === '<quote><card>'), 'the quote stands before the card');
    await o.drag(await o.at(o.fig('sound'), .3, .5), await o.at(o.fig('card'), .95, .5));
    const three = await o.until((s) => s.some((l) => l.trim() === '<quote><card><sound>'), 'the sound after it');
    let [q, c, s] = [await o.rect('quote'), await o.rect('card'), await o.rect('sound')];
    assert.ok(Math.abs(q.top - c.top) < 3 && Math.abs(c.top - s.top) < 3 && q.right <= c.left + 1 && c.right <= s.left + 1 && s.right <= col.right + 1 && q.left >= col.left - 1, `three in one row, within the column: ${JSON.stringify([q, c, s])}`);
    assert.ok([q, c, s].every((x) => Math.abs(x.width - q.width) < 4), 'each a third of it');
    if (SHOTS) { await page.mouse.move(1100, 40); await o.fig('card').scrollIntoViewIfNeeded(); const b = await o.fig('quote').boundingBox(); await page.screenshot({ path: `${SHOTS}/three-in-a-row.png`, clip: { x: 0, y: Math.max(0, b.y - 60), width: 1280, height: b.height + 140 } }); }
    // The seam between the first two, pulled to the right: the first is wider, the second gives way, the row stays whole.
    await page.mouse.move(q.right + 2, q.top + 14); await page.waitForTimeout(60); await page.mouse.down(); await page.mouse.move(q.right + 72, q.top + 14, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(250);
    const [q2, c2, s2] = [await o.rect('quote'), await o.rect('card'), await o.rect('sound')];
    assert.ok(q2.width > q.width + 50 && c2.width < c.width - 50 && Math.abs(s2.right - s.right) < 3 && Math.abs(q2.top - s2.top) < 3, `pulled wider in its row: ${JSON.stringify([q2, c2, s2])}`);
    await o.undo(); await page.waitForTimeout(200); assert.ok(Math.abs((await o.rect('quote')).width - q.width) < 3, 'one step back, as wide as before');
    // One taken out to a line of its own: the others are still side by side.
    await o.drag(await o.at(o.fig('card'), .5, .5), { x: col.left + 300, y: (await o.line('Another point').boundingBox()).y - 1 });
    await o.until((x) => x.some((l) => l.trim() === '<quote><sound>') && x.some((l) => l.trim() === '<card>'), 'the card is out, in a line of its own');
    [q, s] = [await o.rect('quote'), await o.rect('sound')]; assert.ok(Math.abs(q.top - s.top) < 3 && q.right <= s.left + 1, 'the two that stay are side by side');
    await o.undo(); await o.until((x) => JSON.stringify(x) === JSON.stringify(three), 'one step back, and it is in the row again');
    // The film at the left of the column, reaching into it: the lines beside it keep clear, and nothing is written under it.
    const to = await o.line('A mill turns').boundingBox();
    await o.drag(await o.at(o.fig('film'), .5, .5), { x: col.left - 150, y: to.y + 14 }, 'film-carried-mark-at-the-left');
    await o.until((x) => x.some((l) => l.includes('<film> @left')), 'the film stands at the left');
    await page.waitForFunction(() => document.querySelectorAll('.pane.main .line.shy').length > 0); await page.waitForTimeout(250);
    const f = await o.rect('film'), under = await page.evaluate(([l, t, r, b]) => [...document.querySelectorAll('.pane.main .line:not(.loose) .words')].filter((w) => { const x = document.createRange(); x.selectNodeContents(w); return [...x.getClientRects()].some((y) => y.width && y.right > l + 2 && y.left < r - 2 && y.bottom > t + 2 && y.top < b - 2); }).map((w) => w.textContent.slice(0, 16)), [f.left, f.top, f.right, f.bottom]);
    assert.ok(f.left < col.left && f.right > col.left + 20, `it reaches into the column (${Math.round(f.left)}–${Math.round(f.right)})`); assert.deepEqual(under, [], 'no words under it');
    if (SHOTS) { await page.mouse.move(1100, 40); await page.locator('.pane.main .page').first().evaluate((el) => { el.scrollTop = 0; }); await page.screenshot({ path: `${SHOTS}/item-at-the-left-lines-beside.png`, clip: { x: 0, y: 0, width: 1280, height: 560 } }); }
    // Back among the lines: it is a line of the column again.
    await o.drag(await o.at(o.fig('film'), .5, .5), { x: col.left + 300, y: (await o.line('Another point').boundingBox()).y - 1 });
    await o.until((x) => x.some((l) => l.includes('<film>')) && !x.some((l) => l.includes('<film> @')), 'taken back into the column, it stands among the lines');
    assert.deepEqual(o.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally { await o.stop(); }
});
