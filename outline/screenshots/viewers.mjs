// Pictures of the viewers in the app itself: each a window of its own beside the main one, with its tab there.
//   node build.mjs && node screenshots/viewers.mjs <folder>
// The screen is one that nobody sees (test/screen.mjs). Without picom the corners of a window are not seen through.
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
  const shot = async (name) => { await rest(700); on.shot(join(out, `${name}.png`)); console.log(name); };
  await app.side((s, to) => s.desk(to), m.to); const desk = await app.part('desk'); await desk.locator(`figure[data-thing="${m.post}"] img`).waitFor(); await rest(800);
  // The main window smaller than the screen, so that what is beside it is seen to be outside it.
  await app.side((s) => s.large.w.shell.place({ x: 60, y: 70, w: 860, h: 720 })); await rest(900);
  const spot = (id) => app.spot('desk', desk.locator(`.pane:not([hidden]) figure.thing[data-thing="${id}"]`));
  const viewers = () => app.side((s) => [...s.cards.values()].filter((c) => c.part.viewer).sort((a, b) => a.n - b.n).map((c) => ({ x: c.w.screenX, y: c.w.screenY, w: c.w.innerWidth, h: c.w.innerHeight })));
  // One press: selected, nothing opens.
  { const [x, y] = await spot(m.pic); await on.point(x - 60, y - 40, 5); on.hand('click', 1); await on.point(x + 250, y + 300, 5); await shot('app-selected-by-one-press'); }
  // Two rapid presses: a viewer, a window of its own beside it.
  { const [x, y] = await spot(m.pic); await on.point(x - 60, y - 40, 5); on.hand('click', '--repeat', 2, '--delay', 60, 1); await rest(900); await on.point(640, 860, 5); await shot('app-one-viewer-after-a-double-press'); }
  // Two more: the film and the post.
  for (const id of [m.film, m.post]) { await desk.locator(`.pane:not([hidden]) figure.thing[data-thing="${id}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' })); await rest(400); const [x, y] = await spot(id); await on.point(x - 80, y, 5); on.hand('click', 1); await rest(700); on.hand('click', '--repeat', 2, '--delay', 60, 1); await rest(1100); }
  await on.point(640, 860, 5); console.log(JSON.stringify(await viewers())); await shot('app-three-viewers-with-their-tabs');
  // One put away by its tab.
  { const tab = desk.locator('.tabstop.viewtab').nth(1).locator('.ink'); await on.point(...await app.spot('desk', tab), 5); on.hand('click', 1); await shot('app-one-put-away-by-its-tab'); on.hand('click', 1); await rest(500); }
  // A later press on a spot of the picture in its viewer: a note there.
  { const [v] = await viewers(); await on.point(v.x + 110, v.y + 190, 5); on.hand('click', 1); await rest(700); await on.point(v.x + 190, v.y + 215, 5); on.hand('click', 1); await rest(600); on.hand('type', 'The small wheel: twelve teeth'); await shot('app-note-on-a-spot-in-a-viewer'); on.hand('key', 'Escape'); await rest(300); }
} finally { await app?.stop(); await on.stop(); await web.stop(); }
