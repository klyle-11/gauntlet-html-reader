// Takes the pictures in this folder: Outline in a browser, with a made-up week in it. All of them, or those that are named:
//   npm run screenshots
//   npm run screenshots -- today night
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { day, DRAWINGS, fill, lived } from './sample.mjs';

const here = import.meta.dirname, asked = process.argv.slice(2);

/** What each shows, said under it in README.md, and how to come to it. */
const PICTURES = {
  today: ['A day', 'One writes, and numbers work themselves out. The picture has notes on it, at the wheels they are about.', async ({ page, go, top }) => { await go(day()); await top('.sheet:last-child header, .sheet:last-child h1'); }],
  outline: ['Outlines in an outline', 'Each is one line, and opens in its place. It is the same outline as on its own page.', async ({ page, at, go }) => { await go(at.making); for (const name of ['Gears', 'A day at the mill']) { await page.evaluate((n) => { const { mem } = window.outline, lib = [...mem.libraries.values()].find((l) => l.name === n), line = [...mem.lines.values()].find((l) => l.words.startsWith(`[[l:${lib.id}]]`) && l.page.startsWith('l:')); mem.change([['line', line.id, { open: true }]]); }, name); } }],
  reading: ['Reading', 'A page from the web beside one’s own. What one writes on it stands between its lines, at the words it is about.', async ({ at, go }) => { await go(at.gears); await go(`t:${at.essay}`, 'beside'); }],
  turtle: ['The turtle', 'It goes where it is told and draws its way. Any number can be taken hold of and pulled, and the drawing follows.', async ({ page, at, go }) => {
    await go(at.turtle); await page.waitForTimeout(900);
    const n = page.locator('.line.code .num').nth(3), b = await n.boundingBox();
    await page.mouse.move(b.x + 5, b.y + 7); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y + 7, { steps: 8 }); await page.waitForTimeout(500);
    return () => page.mouse.up();
  }],
  names: ['A name leads somewhere', 'Two brackets, or a # sign, and a few letters. What is chosen is a link, both ways.', async ({ page, at, go }) => { await go(at.turtle); await page.locator('.pane.main .line').filter({ hasText: 'never knew where the middle was' }).locator('.words').evaluate((el) => { getSelection().selectAllChildren(el); getSelection().collapseToEnd(); el.closest('[contenteditable="true"]').focus(); }); await page.keyboard.type(' The same at the [[mill', { delay: 12 }); return async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(700); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); }; }],
  words: ['On words', 'Select some, and what can be done with them stands over them.', async ({ page, at, go }) => { await go(at.gears); const w = page.locator('.pane.main .line:has-text("feel which way")').first().locator('.words'), b = await w.boundingBox(); await page.mouse.dblclick(b.x + 150, b.y + b.height / 2); }],
  find: ['Find', 'Everything by its words, its colour, its kind, its time; and everything that can be done.', async ({ page }) => { await page.keyboard.press('Control+k'); await page.waitForTimeout(300); await page.keyboard.type('gears', { delay: 20 }); return () => page.keyboard.press('Escape'); }],
  wall: ['Everything kept', 'What was collected, on shelves: by outline, source, time or kind.', async ({ page }) => { await page.keyboard.press('Control+k'); await page.waitForTimeout(500); return () => page.keyboard.press('Escape'); }],
  before: ['As it was before', 'The clock pulls a page back to any moment it has had.', async ({ page, at, go }) => { await go(at.gears); await page.evaluate(() => window.outline.desk.main.view.page.versions()); await page.locator('.pulls input').evaluate((el) => { el.value = String(Math.round(Number(el.max) * .62)); el.dispatchEvent(new Event('input')); }); await page.mouse.move(700, 420); return async () => { await page.keyboard.press('Escape'); }; }],
  looks: ['How it looks', 'Themes, typefaces, colours to stand one’s words on. Pass over one, and the page is that.', async ({ page, go }) => { await go(day()); await page.evaluate(() => window.outline.looks.show(true, 'looks')); return () => page.evaluate(() => window.outline.looks.show(false)); }],
  where: ['Where it is kept', 'A folder. Put in iCloud Drive or another cloud’s, it is on one’s other computers and phone too.', async ({ page }) => { await page.evaluate(() => window.outline.looks.show(true, 'where')); return () => page.evaluate(() => window.outline.looks.show(false)); }],
  can: ['What it can do', 'All of it, each with its keys.', async ({ page }) => { await page.evaluate(() => window.outline.looks.show(true, 'can')); return () => page.evaluate(() => window.outline.looks.show(false)); }],
  bare: ['No paper', 'Each word on its own colour, over a picture or whatever is behind.', async ({ page, at, go, own }) => { await own({ solid: 0, behind: at.dusk }); await go(at.gears); return () => own({ solid: 1, behind: '' }); }],
  night: ['Night', '', async ({ at, go, own }) => { await own({ dark: 'dark' }); await go(at.gears); await go(`t:${at.essay}`, 'beside'); return () => own({ dark: 'light' }); }],
  phone: ['A narrow window', 'The same page, where there is little room.', async ({ page, go, top }) => { await page.setViewportSize({ width: 390, height: 780 }); await page.waitForTimeout(300); await go(day()); await top('.sheet:last-child header, .sheet:last-child h1'); return () => page.setViewportSize({ width: 1280, height: 820 }); }],
};

const wanted = asked.length ? asked : Object.keys(PICTURES);
for (const n of wanted) if (!PICTURES[n]) { console.error(`There is no picture called ${n}. There are: ${Object.keys(PICTURES).join(', ')}`); process.exit(1); }

const o = await open({ scale: 2, cloud: true }), { page } = o, painted = {}, easel = await o.context.newPage();
for (const k in DRAWINGS) { await easel.setContent(`<style>*{margin:0}svg{display:block}</style>${DRAWINGS[k][1]}`); painted[k] = await easel.locator('svg').screenshot({ scale: 'css' }); }
await easel.close();
const at = await fill(o, painted);
await lived(o, at.gears);
await page.waitForTimeout(1500);
// As it is when one opens it again: nothing under way, nothing to take back.
const again = async () => { await page.reload(); await page.waitForFunction(() => window.outline); await page.waitForTimeout(700); };
const how = {
  page, at,
  go: async (to, as = 'here') => { await page.evaluate(([t, a]) => window.outline.desk.go(t, a), [to, as]); await page.waitForTimeout(500); },
  own: (now) => page.evaluate((x) => { window.outline.looks.keep(x); }, now),
  /** The page scrolled so that something stands at its top. */
  top: async (sel) => { await page.evaluate((s) => { const el = window.outline.desk.main.view.page.el, to = [...el.querySelectorAll(s)].at(-1); if (to) el.scrollTop += to.getBoundingClientRect().top - el.getBoundingClientRect().top - 8; }, sel); await page.waitForTimeout(150); },
};
for (const n of wanted) {
  await again();
  const back = await PICTURES[n][2](how);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(here, `${n}.png`) });
  await back?.();
  await page.waitForTimeout(150);
}
if (o.errors.length || o.wrong()) console.error('Something went wrong in the page:\n', o.errors.join('\n'), o.wrong());
await o.stop();

const there = new Set(readdirSync(here)), told = Object.entries(PICTURES).filter(([n]) => there.has(`${n}.png`)).map(([n, [title, words]]) => `## ${title}\n\n${words ? `${words}\n\n` : ''}![${title}](${n}.png)\n`);
writeFileSync(join(here, 'README.md'), `# Outline, in pictures\n\nTaken by \`npm run screenshots\` in the folder \`outline\`, with a made-up week in it. \`npm run screenshots -- today night\` takes only those again.\n\n${told.join('\n')}`);
console.log(wanted.map((n) => `screenshots/${n}.png`).join('\n'));
