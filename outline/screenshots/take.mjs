// Takes the pictures in this folder: Outline in a browser, with a made-up week in it. All of them, or those that are named:
//   npm run screenshots
//   npm run screenshots -- today night
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { gallery, wanted } from './gallery.mjs';
import { day, fill, lived, paint, weeks } from './sample.mjs';

/** How to come to each. What it shows is said in gallery.mjs. What comes back puts things as they were. */
const PICTURES = {
  today: async ({ page, go, top }) => { await go(day()); await top('.sheet:last-child header, .sheet:last-child h1'); },
  outline: async ({ page, at, go }) => { await go(at.making); for (const name of ['Gears', 'A day at the mill']) { await page.evaluate((n) => { const { mem } = window.outline, lib = [...mem.libraries.values()].find((l) => l.name === n), line = [...mem.lines.values()].find((l) => l.words.startsWith(`[[l:${lib.id}]]`) && l.page.startsWith('l:')); mem.change([['line', line.id, { open: true }]]); }, name); } },
  reading: async ({ at, go }) => { await go(at.gears); await go(`t:${at.essay}`, 'beside'); },
  turtle: async ({ page, at, go }) => {
    await go(at.turtle); await page.waitForTimeout(900);
    const n = page.locator('.line.code .num').nth(3), b = await n.boundingBox();
    await page.mouse.move(b.x + 5, b.y + 7); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y + 7, { steps: 8 }); await page.waitForTimeout(500);
    return () => page.mouse.up();
  },
  names: async ({ page, at, go }) => { await go(at.turtle); await page.locator('.pane.main .line').filter({ hasText: 'never knew where the middle was' }).locator('.words').evaluate((el) => { getSelection().selectAllChildren(el); getSelection().collapseToEnd(); el.closest('[contenteditable="true"]').focus(); }); await page.keyboard.type(' The same at the [[mill', { delay: 12 }); return async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(700); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); }; },
  words: async ({ page, at, go }) => { await go(at.gears); const w = page.locator('.pane.main .line:has-text("feel which way")').first().locator('.words'), b = await w.boundingBox(); await page.mouse.dblclick(b.x + 150, b.y + b.height / 2); },
  find: async ({ page }) => { await page.keyboard.press('Control+k'); await page.waitForTimeout(300); await page.keyboard.type('gears', { delay: 20 }); return () => page.keyboard.press('Escape'); },
  wall: async ({ page }) => { await page.keyboard.press('Control+k'); await page.waitForTimeout(500); return () => page.keyboard.press('Escape'); },
  before: async ({ page, at, go }) => { await go(at.gears); await page.evaluate(() => window.outline.desk.main.view.page.versions()); await page.locator('.pulls input').evaluate((el) => { el.value = String(Math.round(Number(el.max) * .62)); el.dispatchEvent(new Event('input')); }); await page.mouse.move(700, 420); return async () => { await page.keyboard.press('Escape'); }; },
  looks: async ({ page, go }) => { await go(day()); await page.evaluate(() => window.outline.looks.show(true, 'looks')); return () => page.evaluate(() => window.outline.looks.show(false)); },
  where: async ({ page, home }) => {
    // An extension that has sent something by a list, and says which one it is.
    const dir = join(home, 'Shared', 'Outline'), id = 'abcdefghijklmnopabcdefghijklmnop'; mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'sent-clip-1.json'), JSON.stringify({ format: 'outline-sent/1', app: 'clip', name: 'Clip in Chrome', extension: id, at: new Date(Date.now() - 7e6).toISOString(), items: [] }));
    await page.evaluate(() => window.outline.looks.show(true, 'where')); await page.locator('.where-kept').getByText('Clip in Chrome').waitFor({ timeout: 15_000 });
    return () => page.evaluate(() => window.outline.looks.show(false));
  },
  can: async ({ page }) => { await page.evaluate(() => window.outline.looks.show(true, 'can')); return () => page.evaluate(() => window.outline.looks.show(false)); },
  bare: async ({ page, at, go, own }) => { await own({ solid: 0, behind: at.dusk }); await go(at.gears); return () => own({ solid: 1, behind: '' }); },
  night: async ({ at, go, own }) => { await own({ dark: 'dark' }); await go(at.gears); await go(`t:${at.essay}`, 'beside'); return () => own({ dark: 'light' }); },
  // The last of all: from here on there is more in the outlines.
  days: async ({ page, at, go, again }) => {
    await weeks({ page }, at); await page.waitForTimeout(900); await again(); await go(day());
    await page.locator('.foot').last().locator('[data-part="also"]').click(); await page.evaluate(() => { const el = window.outline.desk.main.view.page.el, to = [...el.querySelectorAll('.foot .also')].at(-1); el.scrollTop += to.getBoundingClientRect().top - el.getBoundingClientRect().top - 210; });
    const box = await page.locator('.weave canvas').boundingBox(); await page.mouse.move(box.x + box.width - 4 * 26.5, box.y + 14);
  },
};

/** And with the hub's folder beside it. The Gauntlet's volumes, which are in this repository, stand in for what is there. */
const BESIDE = {
  margin: async ({ page, go }) => { await go(day()); await page.evaluate(() => window.outline.desk.main.view.page.write()); await page.keyboard.type('With a service worker the app opens without a network'); await page.waitForSelector('.echoes:not([hidden]) [data-to^="h:"]'); },
  hub: async ({ page, go, ask }) => {
    await go(day());
    const [part] = (await ask('/api/find?q=service%20worker%20app%20shell%20install')).hits.filter((x) => x.key[0] === 'h');
    await go(part.key, 'beside');
    const on = page.locator('.theirs li, .theirs p').filter({ hasText: 'service worker' }).first();
    await on.scrollIntoViewIfNeeded(); await on.click(); await page.keyboard.type('So it opens on the train to the mill as well');
  },
};

/** And on a small screen that is touched. */
const HELD = {
  phone: async ({ page, at, go, again, top }) => { await weeks({ page }, at); await page.waitForTimeout(900); await again(); await go(day()); await top('.sheet:last-child header, .sheet:last-child h1'); },
};

const names = wanted({ ...PICTURES, ...BESIDE, ...HELD });
/** One Outline with that week in it, and those pictures of it that are wanted. */
async function take(pictures, more) {
  const mine = names.filter((n) => pictures[n]);
  if (!mine.length) return;
  const o = await open({ scale: 2, cloud: true, ...more }), { page } = o, at = await fill(o, await paint(o.context));
  await lived(o, at.gears);
  await page.waitForTimeout(1500);
  // As it is when one opens it again: nothing under way, nothing to take back.
  const again = async () => { await page.reload(); await page.waitForFunction(() => window.outline); await page.waitForTimeout(700); };
  const how = {
    page, at, ask: o.ask, home: o.home, again,
    go: async (to, as = 'here') => { await page.evaluate(([t, a]) => window.outline.desk.go(t, a), [to, as]); await page.waitForTimeout(500); },
    own: (now) => page.evaluate((x) => { window.outline.looks.keep(x); }, now),
    /** The page scrolled so that something stands at its top. */
    top: async (sel) => { await page.evaluate((s) => { const el = window.outline.desk.main.view.page.el, to = [...el.querySelectorAll(s)].at(-1); if (to) el.scrollTop += to.getBoundingClientRect().top - el.getBoundingClientRect().top - 8; }, sel); await page.waitForTimeout(150); },
  };
  for (const n of mine) {
    await again();
    const back = await pictures[n](how);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(import.meta.dirname, `${n}.png`) });
    await back?.();
    await page.waitForTimeout(150);
  }
  if (o.errors.length || o.wrong()) console.error('Something went wrong in the page:\n', o.errors.join('\n'), o.wrong());
  await o.stop();
}

const hub = mkdtempSync(join(tmpdir(), 'outline-hub-'));
cpSync(join(import.meta.dirname, '..', '..', 'docs'), join(hub, 'Volumes'), { recursive: true }); writeFileSync(join(hub, 'hub.json'), '{}');
await Promise.all([take(PICTURES, {}), take(BESIDE, { hub }), take(HELD, { width: 390, height: 780, finger: true })]);
rmSync(hub, { recursive: true, force: true });

gallery();
console.log(names.map((n) => `screenshots/${n}.png`).join('\n'));
