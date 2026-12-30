// Pictures of “Saved for later”: the Library with it and its count, grouped by date, kind and source; “Move to…” with
// Outline's own list of places; the name at the edge.
//   node build.mjs && node screenshots/later.mjs <folder>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { mill } from './open.mjs';
import { ago, day, DRAWINGS, paint } from './sample.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, 'later');
mkdirSync(out, { recursive: true });
const shot = async (page, name) => { await page.waitForTimeout(450); await page.screenshot({ path: join(out, `${name}.png`) }); };

const o = await open({ width: 1280, height: 900, scale: 2 }), { page } = o;
try {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mill(o);
  await o.put({ as: 'outline', to: 'Bridges', md: '# Bridges\n\n- Arches\n- What a cantilever carries' });
  await o.put({ as: 'outline', to: 'Reading list', md: '# Reading list\n\n- This month' });
  // What waits: sent by the two extensions and dropped, on three days, with what each says of itself.
  const drawn = await paint(o.context), b64 = (b) => b.toString('base64'), face = (a, b) => page.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = 480; c.height = 300; const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 480, 300); g.fillStyle = b; g.beginPath(); g.moveTo(0, 300); g.lineTo(170, 120); g.lineTo(300, 230); g.lineTo(390, 90); g.lineTo(480, 300); g.fill(); return c.toDataURL('image/jpeg'); }, [a, b]);
  const pics = [];
  for (const n of ['differential', 'pond', 'squares']) pics.push(await o.take(b64(drawn[n]), `${DRAWINGS[n][0]}.png`, 'image/png'));
  const post = (await o.ask('/api/take', { url: 'http://x.localhost:9/weirkeeper/status/2137788999', html: '<title>@weirkeeper</title>', face: await face('#2f4858', '#f6ae2d'), hint: { title: '@weirkeeper', by: '@weirkeeper', site: 'x.com', about: 'High water at the weir tonight. The old gate held.' } })).id;
  const insta = (await o.ask('/api/take', { url: 'http://instagram.localhost:9/p/Cmill01', html: '<title>stone.and.water</title>', face: await face('#6b4226', '#e8d5b7'), hint: { title: 'stone.and.water', by: 'stone.and.water', site: 'instagram.com', about: 'Millstones, dressed by hand.' } })).id;
  await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.has(id)), [post, insta, ...pics]);
  const sent = [];
  sent.push(await o.put({ to: 'Saved for later', quote: 'The overshot wheel wants little water and a good fall; the undershot wheel wants much water and will work with almost none.', from: { url: 'http://mills.localhost:9/wheels-compared', title: 'Wheels compared', by: 'J. Smeaton' }, via: 'Marginalia', quiet: true }));
  sent.push(await o.put({ to: 'Saved for later', url: 'http://essays.localhost:9/what-a-wheel-knows', title: 'What a wheel knows', by: 'A. Miller', about: 'On learning with the hand before the head', via: 'Clip', quiet: true }));
  sent.push(await o.put({ to: 'Saved for later', quote: 'A cantilever carries its load by being held at one end only.', from: { url: 'http://bridges.localhost:9/cantilever', title: 'How a cantilever stands', by: 'M. Baker' }, via: 'Marginalia', quiet: true }));
  await page.evaluate(([today, pics, post, insta, things, at]) => {
    const { mem } = window.outline, now = Date.now();
    mem.change([
      ['thing', post, { site: 'x.com', made: at[1] }], ['thing', insta, { site: 'instagram.com', made: at[2] }],
      ['thing', pics[0], { made: now - 3e6 }], ['thing', pics[1], { made: at[1] + 4e6 }], ['thing', pics[2], { made: at[2] + 2e6 }],
      ['thing', things[0], { site: 'mills.example' }], ['thing', things[1], { site: 'essays.example' }], ['thing', things[2], { site: 'bridges.example', made: at[1] + 1e6 }],
      ['line', 'laterline001', { page: today, pos: 'zz1', words: 'Ask at the museum whether the sluice plans survive', made: now - 6e5 }],
      ['line', 'laterline002', { page: at[3], pos: 'zz2', words: 'The second wheel may have been added after the flood: check the date stone', made: at[1] + 5e6 }],
    ], { keep: false });
  }, [day(), pics, post, insta, sent.map((s) => s.thing), [0, ago(1, 10), ago(3, 15), day(1)]]);
  await page.keyboard.press('Control+k');
  const label = page.locator('.wall .liblabel', { hasText: 'Saved for later' }); await label.waitFor();
  const by = async (how) => { await page.locator(`.sorts button[data-by="${how}"]`).click(); await page.locator(`.sorts button.on[data-by="${how}"]`).waitFor(); await page.mouse.move(640, 20); await page.waitForTimeout(500); };
  const openAll = async () => { for (let i = 0; i < 12; i++) { const shut = page.locator('.wall .shelf > button[aria-expanded="false"]'); if (!(await shut.count())) break; const b = await page.evaluate(() => { const w = window.outline.desk.panes.find((x) => x.view.wall).view.wall; for (const g of w.groups) if (g.key.startsWith('later:') && g.name && !w.open(g)) { w.toggle(g); return true; } return false; }); if (!b) break; } };
  await by('time'); await shot(page, 'library-saved-for-later-by-date');
  await by('kind'); await openAll(); await shot(page, 'saved-for-later-by-kind');
  await by('source'); await openAll(); await shot(page, 'saved-for-later-by-source');
  await by('outline'); await shot(page, 'saved-for-later-while-grouped-by-outline');
  // Three selected, and “Move to…”: Outline's own list, “Saved for later” first.
  await by('time');
  const tile = (id) => page.locator(`.wall .tile[data-key="t:${id}"]`).first();
  await tile(post).click(); await tile(pics[0]).click({ modifiers: ['Shift'] }); await tile(sent[0].thing).click({ modifiers: ['Shift'] });
  await label.locator('button.libmove').click(); await page.locator('.whither').waitFor(); await page.keyboard.press('ArrowDown');
  await shot(page, 'move-to-with-three-selected');
  await page.keyboard.type('br'); await shot(page, 'move-to-narrowed-by-typing');
  await page.keyboard.press('Enter'); await page.locator('.whither').waitFor({ state: 'detached' }); await page.waitForTimeout(500);
  await shot(page, 'after-the-move-three-fewer');
  // From the items that are in outlines: there “Saved for later” can be chosen, first.
  const filed = page.locator('.wall .liblabel', { hasText: 'In outlines' }); await filed.scrollIntoViewIfNeeded();
  await tile(post).scrollIntoViewIfNeeded(); await tile(post).click(); await filed.locator('button.libmove').click(); await page.locator('.whither').waitFor();
  await shot(page, 'picker-saved-for-later-first');
  await page.keyboard.press('Escape');
  // The name at the edge, with what it says when the pointer rests on it.
  await page.locator('.strip .tab.later').hover(); await page.waitForTimeout(700); await shot(page, 'the-name-at-the-edge');
  // Words that were caught, opened: the day they stand on, headed “Saved for later”.
  await page.evaluate((d) => window.outline.desk.go(d, 'here'), day()); await page.locator('.pane.main .sheet > header', { hasText: 'Saved for later' }).waitFor(); await page.mouse.move(640, 500);
  await shot(page, 'the-day-page-headed-saved-for-later');
} finally { await o.stop(); }
