// Pictures of the page at the edge standing clear of the names, at the right and at the left edge of the screen.
//   node build.mjs && node screenshots/gap.mjs <folder>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { rest, screen } from '../test/screen.mjs';
import { mill } from './open.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, 'open');
mkdirSync(out, { recursive: true });
const web = await open(), m = await mill(web); await rest(1200);
const on = await screen({ scale: 2 });
let app;
try {
  app = await on.start({ home: web.home }); await rest(2500);
  const shot = async (name) => { await rest(900); on.shot(join(out, `${name}.png`)); console.log(name); };
  await app.side((s, to) => s.sheet(to), m.to); await (await app.part('sheet')).getByText('What drives it').first().waitFor(); await on.point(500, 860, 4);
  await shot('edge-page-clear-of-the-names-right');
  await app.own({ side: 'left' }); await rest(1200); await app.side((s, to) => s.sheet(to), m.to);
  await shot('edge-page-clear-of-the-names-left');
  // One outline asked for twice is one tab: by its name at the edge, and by its name inside another outline.
  await app.own({ side: 'right' }); await rest(800); await app.side((s) => s.tuck());
  const other = (await web.put({ as: 'outline', to: 'Millstones', md: '- Where the stones came from\n- See [[The old mill]]' })).page; await rest(600);
  await app.side((s, to) => s.desk(to), m.to); const desk = await app.part('desk'); await rest(800);
  await app.side((s, to) => s.desk(to), other); await rest(800);
  const link = desk.locator('.pane:not([hidden]) a.place').first(); await link.waitFor();
  await on.point(...await app.spot('desk', link), 4); on.hand('click', 1); await rest(600);
  await app.side((s, to) => s.desk(to), m.to); await rest(500);
  console.log('tabs:', await desk.evaluate(() => [...document.querySelectorAll('.tabstop')].map((t) => t.textContent).join()));
  await on.point(500, 860, 4);
  await shot('one-outline-asked-for-twice-is-one-tab');
  // Find, in the real app.
  const line = desk.locator('.pane:not([hidden]) .paper [data-line]').filter({ hasText: 'What drives it' }).first();
  await on.point(...await app.spot('desk', line), 4); on.hand('click', 1); await rest(300); on.hand('key', 'ctrl+f'); await rest(300); on.hand('type', '--delay', 20, 'wheel');
  await shot('find-bar-in-the-app');
} finally { await app?.stop(); await on.stop(); await web.stop(); }
