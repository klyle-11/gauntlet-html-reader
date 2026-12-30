// The page in a real browser, with a made-up week in it: what one sees there, and what a hand and the keys do.
//   npm run test:page
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { day, fill, lived, paint } from '../screenshots/sample.mjs';
import { open } from './browser.mjs';
import { tight } from './tight.mjs';

/** Outline in a browser with the week in it, and how to get about in it. Nothing in it takes time to come or to go. */
async function week() {
  const o = await open({ cloud: true }), { page } = o, at = await fill(o, await paint(o.context));
  await lived(o, at.gears);
  await page.evaluate(due, at.turtle);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const again = async () => { await page.reload(); await page.waitForFunction(() => window.outline); };
  await page.waitForTimeout(700); await again();
  return {
    ...o, at, again,
    go: async (to, as = 'here') => { await page.evaluate(([t, a]) => window.outline.desk.go(t, a), [to, as]); await page.waitForTimeout(60); },
    own: async (now) => { await page.evaluate((x) => { window.outline.looks.keep(x); }, now); await page.waitForTimeout(60); },
    /** The pointer rests on one of them; the `n`th, and in sight. */
    rest: async (sel, n = 0) => { await page.locator(sel).locator('visible=true').nth(n).hover({ timeout: 2500 }); await page.waitForTimeout(40); },
  };
}

// what one sees ---------------------------------------------------------------------------------------------------------

/** Everywhere that words stand on a colour, and how to come there. Each looks at what it wants to have looked at. */
const PLACES = {
  'what is in no outline, on the day it came': async ({ page, go, rest, look }) => { await go(day()); await page.locator('.pane.main .sheet > header', { hasText: 'Not in any outline' }).waitFor(); await look(); await rest('.line .place'); await look('on a name'); },
  'what comes back, under an outline': async ({ at, page, go, rest, look }) => { await go(at.making); await page.evaluate(() => { const p = document.querySelector('.pane.main .page'); p.scrollTop = p.scrollHeight; }); await rest('.foot button'); await look('on its foot'); await page.locator('.foot').last().locator('[data-part="back"]').click(); await look('with what comes back'); await rest('.back .cover'); await look('on a cover'); },
  'an outline': async ({ at, go, rest, look }) => { await go(at.making); await look(); await rest('header.library h1'); await look('on its name'); await rest('.strip .lib'); await look('with another one looked into'); },
  'numbers and what names it': async ({ at, page, go, rest, look }) => { await go(at.gears); await look(); await rest('.num'); await look('on a number'); await page.evaluate(() => { const p = document.querySelector('.pane.main .page'); p.scrollTop = p.scrollHeight; }); for (const b of await page.locator('.foot > button').all()) await b.click(); await look('at its foot'); },
  'code': async ({ at, go, look }) => { await go(at.turtle); await look(); },
  'a table': async ({ at, page, go, rest, look }) => { await go(at.trip); await look(); await rest('.table td'); await look('on a cell'); await page.locator('.table td').first().click(); await look('in a cell'); await page.keyboard.press('Escape'); },
  'two beside each other': async ({ at, go, rest, look }) => { await go(at.gears); await go(`t:${at.essay}`, 'beside'); await look(); await rest('.pane:last-child .head .act'); await look('on a sign'); },
  'the names by the caret': async ({ at, page, go, look }) => { await go(at.turtle); await ends(page, 'never knew where the middle was'); await page.keyboard.type(' [[mill'); await page.locator('.names button').first().waitFor(); await look(); for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace'); await page.keyboard.press('Enter'); await page.keyboard.type('/'); await page.locator('.names button').first().waitFor(); await look('and what a line can be'); await page.keyboard.press('Escape'); },
  'selected words': async ({ at, page, go, rest, look }) => { await go(at.gears); await chosen(page, 'One can be a gear', 'turn'); await page.locator('.tools button').first().waitFor(); await look(); await rest('.tools button', 2); await look('on what can be done with them'); await page.keyboard.press('Control+b'); await look('made bold'); await page.keyboard.press('Control+z'); },
  'all that was kept': async ({ page, rest, look }) => { await page.keyboard.press('Control+k'); await page.locator('.tile').first().waitFor(); await look(); await rest('.librow'); await look('on an outline of it'); await rest('.libact'); await look('on what can be done'); await rest('.liblink'); await look('on where it is saved'); for (const by of ['time', 'source', 'kind', 'outline', 'time']) { await page.locator(`.sorts button[data-by="${by}"]`).click(); await page.waitForTimeout(120); await look(`grouped by ${by}`); } await rest('.libpart .librow'); await look('on what was done on a day'); await rest('.shelf > button'); await look('on a day of it'); await rest('.tile'); await look('on one of it'); await page.keyboard.type('gears'); await page.waitForTimeout(400); await look('with what was looked for'); await page.keyboard.press('Escape'); },
  'as it was before': async ({ at, page, go, rest, look }) => { await go(at.gears); await page.evaluate(() => window.outline.desk.main.view.page.versions()); await page.locator('.pulls input').evaluate((el) => { el.value = String(Math.round(Number(el.max) * .5)); el.dispatchEvent(new Event('input')); }); await page.waitForTimeout(300); await look(); await rest('.told button'); await look('on what to do with it'); await page.keyboard.press('Escape'); },
  'the settings': async ({ page, rest, look }) => { for (const [on, sel] of [['looks', '.looks .opt'], ['where', '.where-kept button'], ['can', '.can button']]) { await page.evaluate((x) => window.outline.looks.show(true, x), on); await page.waitForTimeout(250); await look(on); await rest(sel); await look(`${on}, on one of them`); } await page.evaluate(() => window.outline.looks.show(false)); },
  'where it can go': async ({ at, page, go, rest, look }) => { await go(at.gears); await page.evaluate(() => window.outline.desk.now.ways()); await rest('.ways button', 1); await look(); await page.keyboard.press('Escape'); },
  'headings while something is carried': async ({ at, page, go, look }) => { await go(at.gears); await page.evaluate(() => { const { strip } = window.outline, tab = strip.el.querySelector('.lib'); strip.unroll(strip.heads(tab), tab); }); await look(); await page.evaluate(() => window.outline.strip.unroll(null)); },
  'one of everything': async ({ at, page, put, go, rest, look }) => { const { page: to } = await put({ as: 'outline', md: '# Everything\n\nSome ==marked words==, some `code in it`, [[Gears]], and one that is longer than the line it stands on, so that ==what is marked goes over the end of it and on to the next one==.\n\n```js\nconst a = 1;\n  let b = a + 1;\n\nreturn b;\n```\n\n> A quotation that is said by someone' }); await page.evaluate(everything, [to, at]); await go(to); await look(); await rest('.line .sound'); await look('on a sound'); await page.evaluate(() => window.outline.desk.now.says('Something was put where it belongs')); await look('and something is said'); },
};
/** Two lines that come back today: one with a word marked, one with what it asks for under it. */
function due(page) {
  const d = new Date(Date.now() - 864e5), back = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, { mem } = window.outline, last = mem.lastPos(page), some = { back, gap: 1, made: Date.now() - 9e8 };
  mem.change([['line', 'duemarked', { ...some, page, pos: `${last}m`, words: 'What drives the ==small wheel==?' }], ['line', 'duecovered', { ...some, page, pos: `${last}t`, words: 'What is a gear?' }], ['line', 'dueunder', { page, up: 'duecovered', pos: 'm', words: 'A wheel with teeth', made: some.made }]], { keep: false });
}
/** A page with a film, a sound, a document, a page of the web, a file, code and a quotation from somewhere, and a moment of the film. */
function everything([to, at]) {
  const { mem } = window.outline, { file, thumb, w, h, tint, mime } = mem.things.get(at.pond), pic = { file, thumb, w, h, tint, mime }, ops = [];
  let last = mem.lastPos(to);
  const line = (id, f) => ops.push(['line', id, { page: to, pos: (last += 'm'), made: Date.now(), ...f }]), one = (id, t, f = {}) => { ops.push(['thing', `every${id}`, { made: Date.now(), ...t }]); line(`everyl${id}`, { things: [`every${id}`], ...f }); };
  one('film', { ...pic, kind: 'film', title: 'The wheel turns', secs: 754, url: 'https://films.localhost/a' });
  one('sound', { kind: 'sound', title: 'The wheel, heard from the bridge', secs: 93 }); one('doc', { kind: 'doc', title: 'What the miller wrote down', about: 'All the wheels, with their teeth' });
  one('page', { kind: 'page', title: 'A page with a picture', thumb, site: 'essays.localhost', url: 'https://essays.localhost/b', about: 'What it is about' }); one('file', { kind: 'file', title: 'teeth.csv', mime: 'text/csv' });
  one('code', { kind: 'piece', mime: 'code/js', words: 'function gear(n) {\n  return n * 2;\n}', of: at.essay }); one('quote', { kind: 'piece', words: 'A rule is short because somebody left something out.', of: at.essay, title: 'What a wheel knows' });
  line('everymoment', { words: 'Here one sees the small wheel', at: { t: 42, slug: 'everyfilm' }, things: ['everyfilm'] });
  mem.change(ops, { keep: false });
}
/** The caret after the last letter of the line that says this. */
const ends = (page, says) => page.locator('.pane.main .line').filter({ hasText: says }).first().locator('.words').evaluate((el) => { getSelection().selectAllChildren(el); getSelection().collapseToEnd(); el.closest('[contenteditable="true"]').focus(); });
/** These words of the line that says this are selected, with a hand. */
async function chosen(page, says, words) {
  const [x, y] = await page.locator('.pane.main .line').filter({ hasText: says }).first().locator('.words').evaluate((el, w) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let t = walk.nextNode(); t; t = walk.nextNode()) { const i = t.data.indexOf(w); if (i < 0) continue; const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } return [0, 0]; }, words);
  await page.mouse.dblclick(x, y);
}

test('a colour behind words is only behind the words: with paper, without it, at night, and with colours of one’s own', { timeout: 120_000 }, async () => {
  const wrong = new Set(), all = Object.entries(PLACES), one = async (name, how) => {
    const w = await week();
    try {
      await w.own(how(w.at));
      for (const [place, comes] of all) { await w.again(); await comes({ ...w, look: async (more = '') => { for (const x of await tight(w.page)) wrong.add(`${name}: ${place}${more && `, ${more}`}: ${x}`); } }); }
      assert.deepEqual(w.errors.filter((e) => !/Failed to load resource/.test(e)), []);
    } finally { await w.stop(); }
  };
  await Promise.all([one('with paper', () => ({ dark: 'light' })), one('without paper', (at) => ({ solid: 0, behind: at.dusk, dark: 'light' })), one('at night', () => ({ dark: 'dark' })), one('with colours of one’s own', () => ({ dark: 'light', mineOn: '#ffe9a8', theirsOn: '#dbe8ff' }))]);
  assert.deepEqual([...wrong], []);
});

// what the browser has to do for it -------------------------------------------------------------------------------------

/** How many parts of the page the browser works out the look of, for one more of these: the most of several. */
async function worked({ page, context }, key) {
  const cdp = await context.newCDPSession(page), all = [];
  cdp.on('Tracing.dataCollected', ({ value }) => all.push(...value.filter((e) => e.name === 'UpdateLayoutTree').map((e) => e.args.elementCount)));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline'] } });
  for (let i = 0; i < 5; i++) { await page.keyboard.press(key); await page.waitForTimeout(60); }
  const done = new Promise((r) => { cdp.once('Tracing.tracingComplete', r); }); await cdp.send('Tracing.end'); await done; await cdp.detach();
  assert.ok(all.length, 'nothing was worked out at all');
  return Math.max(...all);
}
test('however much stands on a page, one line more is only that line to work out', { timeout: 60_000 }, async () => {
  const o = await open(), { page } = o, went = async (to) => { await page.evaluate((x) => { window.outline.desk.go(x, 'here'); }, to); await page.waitForTimeout(500); }, said = {};
  try {
    const many = Array.from({ length: 400 }, (_, i) => `- Line ${i} of many`).join('\n'), text = await o.take(Buffer.from(Array.from({ length: 400 }, (_, i) => `The ${i}th part of what one reads.`).join('\n\n')), 'Long.md', 'text/markdown');
    const { page: outline } = await o.put({ as: 'outline', to: 'Many', md: many }); await o.put({ md: many }); await page.waitForTimeout(400);
    // One after the other in one window: what one page leaves behind, the next one has to bear.
    for (const [name, to] of [['an outline', outline], ['what is in no outline', day()]]) { await went(to); await page.locator('.pane.main .line .words').locator('visible=true').nth(3).click(); await page.keyboard.press('End'); await page.waitForTimeout(300); said[name] = [await worked(o, 'Enter'), await worked(o, 'a')]; }
    await went(`t:${text}`); const under = await page.locator('.theirs').locator('visible=true').nth(3).boundingBox(); await page.mouse.click(under.x + 60, under.y + under.height + 4); await page.waitForTimeout(400); await page.keyboard.type('Said of it'); await page.waitForTimeout(400);
    said['a text one reads'] = [await worked(o, 'Enter'), await worked(o, 'a')];
    assert.deepEqual(Object.entries(said).filter(([, n]) => Math.max(...n) > 60), [], `of 400 lines: ${JSON.stringify(said)}`);
    assert.deepEqual(o.errors, []);
    return said;
  } finally { await o.stop(); }
});
