// What test/drag.mjs and test/marks.mjs share: a page with lines of every kind and one item of every kind, and the hand
// that takes them and lets them go.
import assert from 'node:assert/strict';
import { paint } from '../screenshots/sample.mjs';
import { open, recorded } from './browser.mjs';

export const SHOTS = process.env.OUTLINE_SHOTS;
const MD = '# Notes on mills\n\nA mill turns by the water that runs under it, and grinds what is brought to it by the village, and the miller keeps a tenth for the grinding of it.\n\nIn a dry summer the wheel stands, and the village waits for rain, and nothing is ground at all for weeks on end here.\n\n- A point of its own\n  - a child of the point\n- Another point that is longer than the first one is\n\n## A second heading\n\nThe last paragraph of the page, which is written to the end of the column so that it wraps onto a second line of words.';

/** A page with lines of every kind and, after them, one item of every kind, each in a line of its own. */
export async function all({ width = 1280, height = 2700, items = true } = {}) {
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
export async function chosen(o, says, words) {
  await o.line(says).locator('.words').first().evaluate((el, w) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); el.closest('[contenteditable="true"]').focus(); for (let t = walk.nextNode(); t; t = walk.nextNode()) { const i = t.data.indexOf(w); if (i < 0) continue; const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } throw new Error(`no “${w}” there`); }, words);
  await o.page.waitForFunction(() => { const b = document.querySelector('.pane.main .tools'); return b && !b.hidden && !b.classList.contains('waits'); });
  await o.page.waitForTimeout(350);
}
export const bar = (o) => o.page.evaluate(() => { const b = document.querySelector('.pane.main .tools'), r = b.getBoundingClientRect(), s = getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : null, strip = document.querySelector('.strip')?.getBoundingClientRect(); return { hidden: b.hidden, waits: b.classList.contains('waits'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, sel: s && { left: s.left, top: s.top, right: s.right, bottom: s.bottom }, strip: strip?.left ?? 1e6 }; });
/** Whether anything written, or any item, lies under the bar. */
export const covers = (o) => o.page.evaluate(() => { const b = document.querySelector('.pane.main .tools').getBoundingClientRect(), hit = (x) => x.width && x.right > b.left && x.left < b.right && x.bottom > b.top && x.top < b.bottom; return [...document.querySelectorAll('.pane.main [data-line] .words')].some((w) => { const r = document.createRange(); r.selectNodeContents(w); return [...r.getClientRects()].some(hit); }) || [...document.querySelectorAll('.pane.main figure.thing')].some((f) => hit(f.getBoundingClientRect())); });
