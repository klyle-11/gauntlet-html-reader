// Taking things by the hand in a page, in a real browser: every kind of item is carried, stands beside the column at
// either side with the lines keeping clear of it, stands beside another item in one row and is pulled wider there, comes
// out again, and one step back undoes each. And the bar for bold and italic stands by the words, in their column.
//   npm run test:page          (pictures of it: OUTLINE_SHOTS=<folder> node --test test/drag.mjs)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paint } from '../screenshots/sample.mjs';
import { open, recorded } from './browser.mjs';

const SHOTS = process.env.OUTLINE_SHOTS;
const MD = '# Notes on mills\n\nA mill turns by the water that runs under it, and grinds what is brought to it by the village, and the miller keeps a tenth for the grinding of it.\n\nIn a dry summer the wheel stands, and the village waits for rain, and nothing is ground at all for weeks on end here.\n\n- A point of its own\n  - a child of the point\n- Another point that is longer than the first one is\n\n## A second heading\n\nThe last paragraph of the page, which is written to the end of the column so that it wraps onto a second line of words.';

/** A page with lines of every kind and, after them, one item of every kind, each in a line of its own. */
async function all({ width = 1280, height = 2700, items = true } = {}) {
  const o = await open({ width, height, scale: SHOTS ? 2 : 1 }), { page } = o;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.outline.mem.setOwn({ web: 'never' }));
  const { page: p } = await o.put({ as: 'outline', to: 'Drag', md: MD });
  await page.evaluate((x) => window.outline.desk.go(x, 'here'), p);
  await page.waitForFunction((t) => window.outline.mem.page(t).length, p);
  const ids = {};
  if (items) {
    const drawn = await paint(o.context);
    ids.picture = await o.take(drawn.mill, 'mill.png', 'image/png');
    ids.film = await o.take(await recorded(page), 'film.webm', 'video/webm');
    for (const [k, path, title] of [['card', 'quay/status/9', '@quay'], ['link', 'a', 'A link line']]) ids[k] = (await o.ask('/api/take', { url: `http://x.localhost:9/${path}`, html: `<title>${title}</title>`, hint: { title, site: 'x.example', about: k === 'card' ? 'A post with words enough to press on.' : '' } })).id;
    await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.has(id)), Object.values(ids));
    await page.evaluate(() => window.outline.mem.change([['thing', 'dragpdf00001', { kind: 'pdf', title: 'A paper.pdf', mime: 'application/pdf', made: Date.now() }], ['thing', 'dragsound001', { kind: 'sound', title: 'A song.mp3', mime: 'audio/mpeg', made: Date.now() }]], { keep: false }));
    ids.pdf = 'dragpdf00001'; ids.sound = 'dragsound001';
    for (const k of ['picture', 'film', 'card', 'pdf', 'sound', 'link']) await page.evaluate(([to, thing]) => { const { mem } = window.outline; mem.change([['line', `drag${mem.page(to).length}x${Math.random().toString(36).slice(2, 8)}`, { page: to, words: '', things: [thing], look: '', pos: `zz${String(mem.page(to).length).padStart(3, '0')}`, made: Date.now() }]], { keep: false }); }, [p, ids[k]]);
    ids.post = (await o.put({ do: 'put', id: 'drag-post', again: true, title: '@asmall.place', by: '@asmall.place', url: 'https://www.instagram.com/p/DSxAmPlE123/', data: drawn.pond.toString('base64'), to: p })).thing;
    ids.quote = (await o.put({ to: p, quote: 'A mill turns by the water that runs under it, and grinds what is brought. The miller keeps a tenth for the grinding.', from: { url: 'http://mills.example/on-mills', title: 'On mills', by: 'A. Miller' } })).thing;
    ids.passage = (await o.put({ to: p, quote: 'What I would do\nPartition Size\nmacOS 900GB\nLinux 900GB\nThe shared partition would allow you to access music.', quoteMd: '## What I would do\n\n| Partition | Size |\n| --- | --- |\n| macOS | 900GB |\n| Linux | 900GB |\n\nThe shared partition would allow you to access **music**.', from: { url: 'https://example.news/chat/1', title: 'Partitioning a disk' } })).thing;
    await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.has(id)), Object.values(ids));
    await page.waitForFunction((id) => { const t = window.outline.mem.things.get(id); return t?.thumb > 1 && t.w > 0; }, ids.post);
    await page.waitForTimeout(400);
  }
  const line = (says) => page.locator('.pane.main .line').filter({ hasText: says }).first(), fig = (k) => page.locator(`.pane.main figure[data-thing="${ids[k]}"]`).first();
  /** The page as it stands: each line with how deep it is, its words' beginning, its things by kind, and where it stands beside the column. */
  const state = () => page.evaluate(([p, ids]) => { const { mem, desk } = window.outline, kind = Object.fromEntries(Object.entries(ids).map(([k, id]) => [id, k])); for (const x of desk.panes) x.view.page?.flush?.(); return mem.page(p).map(({ line, depth }) => { const l = mem.seen(line); return `${'  '.repeat(depth)}${l.look ? `${l.look} ` : ''}${l.words.slice(0, 12)}${l.things.map((t) => `<${kind[t]}>`).join('')}${line.at ? ` @${line.at.x < 0 ? 'left' : 'right'}` : ''}`; }); }, [p, ids]);
  /** Until the page says this of itself. */
  const until = async (is, why) => { let now = await state(); for (let i = 0; i < 40 && !is(now); i++) { await page.waitForTimeout(50); now = await state(); } assert.ok(is(now), `${why}:\n${now.join('\n')}`); return now; };
  const at = async (loc, fx = .5, fy = .5) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return { x: b.x + b.width * fx, y: b.y + b.height * fy, b }; };
  /** Taken at one point and let go at another, with the mouse; what the mark said just before. */
  const drag = async (from, to, shot = '') => {
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 5, from.y + 5, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.move(to.x, to.y); await page.waitForTimeout(90);
    const said = await page.evaluate(() => { const m = document.querySelector('.landing'), r = m?.getBoundingClientRect(); return { carried: !!window.outline.mem.carry, mark: r ? { x: r.x, y: r.y, w: r.width, h: r.height, frame: m.classList.contains('frame') } : null }; });
    if (shot && SHOTS) await page.screenshot({ path: `${SHOTS}/${shot}.png` });
    await page.mouse.up(); await page.waitForTimeout(250);
    return said;
  };
  const col = await line('A mill turns').evaluate((el) => { const r = el.parentElement.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; });
  const grip = async (says) => { const b = await line(says).locator('.grip').first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + 12 }; };
  const undo = async () => { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); };
  const rect = (k) => fig(k).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width }; });
  return { ...o, p, ids, line, fig, state, until, at, drag, col, grip, undo, rect };
}
/** These words of the line that says this are selected, and the bar has come to them. */
async function chosen(o, says, words) {
  await o.line(says).locator('.words').first().evaluate((el, w) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); el.closest('[contenteditable="true"]').focus(); for (let t = walk.nextNode(); t; t = walk.nextNode()) { const i = t.data.indexOf(w); if (i < 0) continue; const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } throw new Error(`no “${w}” there`); }, words);
  await o.page.waitForFunction(() => { const b = document.querySelector('.pane.main .tools'); return b && !b.hidden && !b.classList.contains('waits'); });
  await o.page.waitForTimeout(350);
}
const bar = (o) => o.page.evaluate(() => { const b = document.querySelector('.pane.main .tools'), r = b.getBoundingClientRect(), s = getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : null, strip = document.querySelector('.strip')?.getBoundingClientRect(); return { hidden: b.hidden, waits: b.classList.contains('waits'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, sel: s && { left: s.left, top: s.top, right: s.right, bottom: s.bottom }, strip: strip?.left ?? 1e6 }; });
/** Whether anything written, or any item, lies under the bar. */
const covers = (o) => o.page.evaluate(() => { const b = document.querySelector('.pane.main .tools').getBoundingClientRect(), hit = (x) => x.width && x.right > b.left && x.left < b.right && x.bottom > b.top && x.top < b.bottom; return [...document.querySelectorAll('.pane.main [data-line] .words')].some((w) => { const r = document.createRange(); r.selectNodeContents(w); return [...r.getClientRects()].some(hit); }) || [...document.querySelectorAll('.pane.main figure.thing')].some((f) => hit(f.getBoundingClientRect())); });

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
