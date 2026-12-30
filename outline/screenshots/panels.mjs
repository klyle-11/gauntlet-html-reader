// Pictures of the Library and the settings as panels beside the page in the main window, their two small tabs, and the
// same tabs over the page at the edge.
//   node build.mjs && node screenshots/panels.mjs <folder>
// The screen is one that nobody sees (test/screen.mjs). Without picom the corners of a window are not seen through.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { rest, screen } from '../test/screen.mjs';
import { mill } from './open.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, 'open');
mkdirSync(out, { recursive: true });
const web = await open(), m = await mill(web); await rest(1200);
const more = [];
for (const [to, md] of [['Millstones', '- Where the stones came from\n- French burr, from La Ferté\n- See [[The old mill]]'], ['Bread, by hand', '- Flour, water, salt\n- A long first rise'], ['Rivers of the county', '- The Lea\n- The Stort'], ['Letters to answer', '- The miller’s grandson'], ['Books for the winter', '- Mills of England'], ['Things to mend', '- The gate']]) more.push((await web.put({ as: 'outline', to, md })).page);
await rest(600);
const on = await screen({ scale: 2 });
let app;
try {
  app = await on.start({ home: web.home }); await rest(2500);
  const shot = async (name) => { await on.point(700, 880, 3); await rest(700); on.shot(join(out, `${name}.png`)); console.log(name); };
  const side = (fn, x) => app.side(fn, x);
  await side((s, to) => s.desk(to), m.to); const desk = await app.part('desk'); await desk.locator(`figure[data-thing="${m.post}"] img`).waitFor(); await rest(800);
  await side((s) => s.large.w.shell.place({ x: 70, y: 40, w: 1240, h: 800 })); await rest(900);
  const press = async (as, el) => { await on.point(...await app.spot(as, el), 5); on.hand('click', 1); await rest(500); };
  await shot('main-both-small-tabs-outline-in-front');
  await press('desk', desk.locator('.fixedtab[data-panel="wall"]')); await rest(900);
  await shot('main-library-panel-open');
  await side((s) => s.large.part.desk.go('when')); await rest(900);
  await shot('main-library-by-date-in-the-panel');
  for (const by of ['source', 'kind', 'outline']) { await desk.locator(`.slot .sorts button[data-by="${by}"]`).click(); await rest(700); await shot(`main-library-panel-by-${by}`); }
  await desk.locator('.slot .sorts button[data-by="time"]').click(); await rest(300);
  // The divider, pulled wide and narrow.
  const pull = async (dx) => { const [x, y] = await app.spot('desk', desk.locator('.slotbar')); await on.point(x, y, 4); on.hand('mousedown', 1); await on.point(x + dx / 2, y, 6); await on.point(x + dx, y, 6); on.hand('mouseup', 1); await rest(500); };
  await pull(-260); await shot('main-divider-pulled-wide');
  await pull(700); await shot('main-divider-pulled-narrow');
  await desk.locator('.slotbar').dblclick(); await rest(400);
  await press('desk', desk.locator('.fixedtab[data-panel="looks"]')); await rest(900);
  await shot('main-settings-panel-open');
  // Many tabs, the two fixed ones in sight at the right.
  for (const to of more) await side((s, to) => s.desk(to), to);
  await side((s, to) => s.desk(to), m.to); await rest(600);
  await shot('main-many-tabs-settings-open');
  await press('desk', desk.locator('.fixedtab[data-panel="looks"]'));
  await shot('main-many-tabs-both-small');
  // No outline tab: the panel beside a quiet empty state.
  await side((s) => { const t = s.large.part.desk.tabs; while (t.all.length) t.close(t.at, false); }); await rest(300);
  await press('desk', desk.locator('.fixedtab[data-panel="wall"]')); await rest(800);
  await shot('main-panel-with-no-outline-tab');
  // The page at the edge, with the tabs over it.
  await side((s) => { s.settled(s.large.w, true); }); await rest(500);
  await side((s, to) => s.sheet(to), m.to); const sheet = await app.part('sheet'); await sheet.getByText('What drives it').first().waitFor(); await rest(600);
  await shot('edge-page-one-tab');
  for (const to of more.slice(0, 2)) { await side((s, to) => s.sheet(to), to); await rest(400); }
  await side((s, to) => s.sheet(to), m.to); await rest(600);
  await shot('edge-page-tabs-outline-in-front');
  await press('sheet', sheet.locator('.fixedtab[data-panel="wall"]')); await rest(900);
  await shot('edge-page-library-by-its-tab');
  await press('sheet', sheet.locator('.fixedtab[data-panel="looks"]')); await rest(900);
  await shot('edge-page-settings-by-its-tab');
  for (const to of more.slice(2)) { await side((s, to) => s.sheet(to), to); await rest(400); }
  await shot('edge-page-many-tabs');
} finally { await app?.stop(); await on.stop(); await web.stop(); }
