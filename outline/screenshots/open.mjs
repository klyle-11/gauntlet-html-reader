// Pictures of how an item of a page is selected, written under and opened: the return arrow under an item, an item
// selected by one press, the line begun under it.
//   node build.mjs && node screenshots/open.mjs <folder>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { paint, turning } from './sample.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, 'open');
mkdirSync(out, { recursive: true });

/** An outline as one is kept in a real week: words, a picture, a film, a post of X with its picture, a passage with its source. */
export async function mill(o) {
  const { page } = o, drawn = await paint(o.context), b64 = (b) => b.toString('base64');
  const { page: to } = await o.put({ as: 'outline', to: 'The old mill', md: '# The old mill\n\n- What drives it\n- The wheels, counted\n- Seen on the way there\n- What was said of it\n- Still to find out' });
  await page.waitForFunction((t) => window.outline.mem.libraries.has(t.slice(2)) && window.outline.mem.page(t).length, to);
  const pic = await o.take(b64(drawn.mill), 'The big wheel and the small one.png', 'image/png'), dusk = await o.take(b64(drawn.dusk), 'The mill at dusk.png', 'image/png'), film = await o.take(await turning(page), 'The wheels at work.webm', 'video/webm');
  const face = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#39507a'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#f2a56b'; g.beginPath(); g.arc(230, 70, 34, 0, 7); g.fill(); g.fillStyle = '#22314f'; g.fillRect(0, 140, 320, 60); return c.toDataURL('image/jpeg'); });
  const post = (await o.ask('/api/take', { url: 'http://x.localhost:9/millwright/status/2137788805', html: '<title>@millwright</title>', face, hint: { title: '@millwright', by: '@millwright', site: 'x.com', about: 'The wheel ran again this morning, for the first time since the flood.' } })).id;
  await page.waitForFunction((id) => window.outline.mem.things.has(id), post);
  await page.evaluate(([to, pic, dusk, film, post]) => {
    const { mem } = window.outline, lines = mem.page(to).map(({ line }) => line), at = (says) => lines.find((l) => l.words.includes(says)).id, now = Date.now();
    mem.change([
      ['thing', post, { site: 'x.com' }],
      ['thing', 'millquote001', { kind: 'piece', title: 'On mills', by: 'A. Miller', words: 'A mill turns by the water that runs under it, and the miller takes a sixteenth of what he grinds.', url: 'http://mills.localhost:9/on-mills', site: 'mills.example', made: now }],
      ['line', 'millline0001', { page: to, up: at('What drives it'), pos: 'k', words: '', things: [pic], made: now }],
      ['line', 'millline0002', { page: to, up: at('The wheels, counted'), pos: 'k', words: '', things: [film], made: now }],
      ['line', 'millline0003', { page: to, up: at('Seen on the way there'), pos: 'k', words: '', things: [post], made: now }],
      ['line', 'millline0004', { page: to, up: at('What was said of it'), pos: 'k', words: '', things: ['millquote001'], made: now }],
      ['line', 'millline0005', { page: to, up: at('Still to find out'), pos: 'k', words: '', things: [dusk], made: now }],
    ], { keep: false });
  }, [to, pic, dusk, film, post]);
  await page.evaluate((t) => window.outline.desk.go(t, 'here'), to);
  await page.locator(`.pane.main figure[data-thing="${post}"] img`).waitFor();
  await page.waitForTimeout(700);
  return { to, pic, dusk, film, post, quote: 'millquote001' };
}
export const fig = (page, id) => page.locator(`.pane.main figure.thing[data-thing="${id}"]`);
export const shot = async (page, name) => { await page.waitForTimeout(350); await page.screenshot({ path: join(out, `${name}.png`) }); };

if (import.meta.filename === process.argv[1]) {
  const o = await open({ width: 1180, height: 820, scale: 2 }), { page } = o;
  try {
    const m = await mill(o);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The pointer on the post: its buttons over it, and the return arrow under it at its left.
    await fig(page, m.post).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
    await fig(page, m.post).hover(); await page.locator('.pane.main .underbtn:not([hidden])').waitFor();
    await shot(page, 'arrow-by-the-pointer');
    // One press: the post is selected, nothing opens, and the arrow stays with the pointer away.
    const at = await fig(page, m.post).boundingBox(); await page.mouse.click(at.x + 120, at.y + 20); await page.mouse.move(900, 700);
    await shot(page, 'selected-by-one-press');
    // Enter: the pencil is in a line right under it.
    await page.keyboard.press('Enter'); await page.keyboard.type('He says the sluice was cleared by hand');
    await shot(page, 'line-under-by-enter');
    // The same at a picture: the arrow pressed.
    await fig(page, m.pic).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
    const p = await fig(page, m.pic).boundingBox(); await page.mouse.click(p.x + 200, p.y + 120); await page.mouse.move(900, 400);
    await shot(page, 'picture-selected');
    const a = await page.locator('.pane.main .underbtn:not([hidden])').boundingBox(); await page.mouse.move(a.x + 12, a.y + 10); await shot(page, 'arrow-under-a-picture');
    await page.mouse.click(a.x + 12, a.y + 10); await page.keyboard.type('Forty-eight teeth on the big one'); await page.mouse.move(900, 400);
    await shot(page, 'line-under-by-the-arrow');
    await page.keyboard.press('Escape'); await page.mouse.click(1100, 780);
    // Two rapid presses on the picture: a viewer beside it.
    const twice = async (id, fx = .5, fy = .5) => { await fig(page, id).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200); const b = await fig(page, id).boundingBox(); await page.mouse.dblclick(b.x + b.width * fx, b.y + b.height * fy); await page.waitForTimeout(400); };
    await twice(m.pic, .2, .3); await page.locator('.flyout').waitFor(); await page.mouse.move(1150, 800);
    await shot(page, 'one-viewer-after-a-double-press');
    // Again, on the film and on the post: another viewer each time, none in the place of one that is open.
    for (const id of [m.film, m.post]) await page.evaluate(([id, to]) => { const f = document.querySelector(`.pane.main figure[data-thing="${id}"]`); f.scrollIntoView({ block: 'center' }); const r = f.getBoundingClientRect(); window.outline.desk.view(id, { page: to, line: f.closest('[data-line]').dataset.line, run: [...document.querySelectorAll('.pane.main figure.thing[data-thing]')].map((x) => x.dataset.thing), at: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }); }, [id, m.to]);
    await page.waitForTimeout(500); await shot(page, 'three-viewers-in-a-browser');
    // A later press on a spot of the picture, in a viewer: a note there, with its mark.
    await page.evaluate(() => { for (const f of window.outline.desk.flies.slice(1)) f.close(); });
    const v = await page.locator('.flyout .flystage figure img').boundingBox(); await page.mouse.click(v.x + v.width * .3, v.y + v.height * .4); await page.waitForTimeout(500);
    await page.mouse.click(v.x + v.width * .62, v.y + v.height * .58); await page.locator('.flyout .flystage .note .ink:focus').waitFor(); await page.keyboard.type('The small wheel: twelve teeth');
    await shot(page, 'note-on-a-spot-in-a-viewer');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await shot(page, 'mark-of-the-note-in-a-viewer');
    await page.evaluate(() => { for (const f of [...window.outline.desk.flies]) f.close(); });
    // And in the page: the picture is selected by one press; a later press on a spot of it begins a note there.
    await fig(page, m.dusk).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(250);
    const d = await fig(page, m.dusk).boundingBox(); await page.mouse.click(d.x + d.width * .5, d.y + d.height * .3); await page.waitForTimeout(500);
    await page.mouse.click(d.x + d.width * .7, d.y + d.height * .55); await page.locator('.pane.main figure .note .ink:focus').waitFor(); await page.keyboard.type('Light in the upper window'); await page.mouse.move(1150, 800);
    await shot(page, 'note-on-a-spot-in-the-page');
    await page.keyboard.press('Escape'); await page.mouse.click(1150, 800); await shot(page, 'mark-of-the-note-in-the-page');
  } finally { await o.stop(); }
}
