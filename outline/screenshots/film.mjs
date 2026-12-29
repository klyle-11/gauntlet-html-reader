// Films the app at work beside another one, as action.gif:
//   npm run screenshots:film
// Nothing in it is made up but the week it is shown with: a pointer and keys do all of it, on a screen that nobody sees
// (stage.mjs), and it is as fast as it is. The words under it are put there afterwards, and the rings where something was pressed.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rest } from '../test/screen.mjs';
import { gallery } from './gallery.mjs';
import { turning } from './sample.mjs';
import { stage } from './stage.mjs';

/** The screen in points, how wide the film of it is, how tall the words under it, and how many pictures a second. */
const W = 960, H = 640, WIDE = 1200, SAID = 58, FAST = 25;
const HIGH = Math.round(H * WIDE / W), dir = mkdtempSync(join(tmpdir(), 'outline-film-')), raw = join(dir, 'raw.mkv');
const s = await stage({ w: W, h: H, scale: 2, pointer: 30, other: [28, 30, 760, 580], page: 'margin:36px 44px;max-width:500px' }), { at, on, app, reader } = s;

const said = [], pressed = [];
let film, long = 0, odd = 7;
try {
  /** The words under what comes now. */
  const say = (words) => { said.push([film.at(), words]); };
  /** The pointer goes there as a hand would: off slowly, and slowly there. */
  const go = async ([x, y], ms = 650) => { const from = { ...on.at }, since = performance.now(); for (let t = 0; t < 1;) { t = Math.min(1, (performance.now() - since) / ms); const k = t * t * (3 - 2 * t); await on.point(from.x + (x - from.x) * k, from.y + (y - from.y) * k); } };
  const by = (x, y, ms) => go([on.at.x + x, on.at.y + y], ms);
  const down = async () => { if (film) pressed.push([film.at(), on.at.x, on.at.y]); on.hand('mousedown', 1); await rest(60); };
  const up = async () => { on.hand('mouseup', 1); await rest(60); };
  const press = async () => { await down(); await up(); };
  /** Written as a hand writes, one key a little sooner than the other. */
  const write = async (words) => { for (const c of words) { on.hand('type', '--delay', 0, c); odd = (odd * 31 + 17) % 101; await rest(30 + odd * .55); } };
  const tab = (to) => app.spot('edge', app.edge.locator(`.tab[data-to="${to}"]`));

  // One of the outlines has a film of the wheels on it.
  { const { web } = s, id = await web.take(Buffer.from(await turning(web.page), 'base64'), 'The wheels, turning.webm', 'video/webm'), { line } = await web.put({ to: at.trip, text: 'x' }); await web.page.evaluate(([line, id]) => { window.outline.mem.change([['line', line, { things: [id], words: '', size: .62, pos: '01' }]], { keep: false }); }, [line, id]); await rest(1500); }
  // The part of the essay from which something is carried is in sight, and the keys are with it.
  await reader.evaluate(() => { const h = [...document.querySelectorAll('h2')].find((e) => /body to think/.test(e.textContent)); scrollTo(0, h.getBoundingClientRect().top + scrollY - 130); });
  const idle = [330, 330];
  await on.point(...idle); await press(); await rest(600);
  film = await on.film(raw);

  say('At the side stand the names of your outlines. Rest on one, and there it is.');
  await rest(900); await go(await tab(at.gears), 800); await rest(1500);

  say('Press it, and write. Pull a number: whatever hangs on it follows.');
  await press(); await rest(800);
  const sheet = await app.part('sheet');
  await go(await app.spot('sheet', sheet.locator('.line .num').first()), 600); await rest(150);
  await down(); await by(62, 0, 1100); await rest(450); await up(); await rest(450);

  say('Sums are worked out while you write them.');
  { const [, y] = await app.spot('sheet', sheet.locator('.line', { hasText: 'stones = turns' }).first()); await go([W - 60, y], 500); }
  await press(); await rest(200); on.hand('key', 'End'); on.hand('key', 'Return'); await rest(250);
  await write('sacks = stones * 3'); await rest(1000);

  say('Words from any other app are carried to the heading they belong under.');
  const [from, to] = await s.words('You feel the push.');
  await go(from, 700); await rest(100); await press(); await rest(400);
  await down(); await go(to, 500); await up(); await rest(250);
  await by(-40, 2, 200); await rest(100); await down(); await rest(80);
  await by(36, -10, 250); await go(await tab(at.gears), 800); await rest(600);
  { const [x, y] = await app.spot('peek', (await app.part('peek')).locator('.heads button', { hasText: 'To think with' })); await go([x, y], 450); await rest(350); await on.point(x + 1, y); await on.point(x, y); await rest(100); await up(); }
  await rest(500); await go(await tab(at.gears), 400); await press(); await rest(1500);

  say('What moves, moves by itself: a film without its sound, until you press it.');
  await go(await tab(at.trip), 450); await press(); await rest(2300);
  await go(await app.spot('sheet', sheet.locator('.pane.main figure.film')), 600); await press(); await rest(1500);
  await go(await app.spot('sheet', sheet.locator('.hush')), 450); await press(); await rest(500);

  say('A turtle draws what it is told. Pull its number, and the drawing changes with it.');
  await go(await tab(at.turtle), 450); await press(); await rest(1100);
  await go(await app.spot('sheet', sheet.locator('.line.code .num').nth(3)), 600); await rest(150);
  await down(); await by(-150, 0, 2300); await rest(500); await by(75, 0, 1200); await rest(700); await up(); await rest(300);

  say('And back to what you were reading.');
  await go(idle, 650); await press(); await rest(1300);
  long = film.at();
  await film.stop();
  // The words, in the app's own typeface.
  const page = await s.web.context.newPage(), face = readFileSync(join(import.meta.dirname, '..', 'dist', 'fonts', 'space-grotesk-latin-wght-normal.woff2')).toString('base64');
  await page.setViewportSize({ width: WIDE, height: SAID });
  await page.setContent(`<style>@font-face{font-family:g;src:url(data:font/woff2;base64,${face})}*{margin:0}body{display:grid;place-items:center;height:${SAID}px;background:#201d19;color:#f7f1e8;font:500 23px g}</style><p></p>`);
  await page.evaluate(() => document.fonts.load('500 23px g'));
  for (const [i, [, words]] of said.entries()) { await page.locator('p').evaluate((p, w) => { p.textContent = w; }, words); await page.screenshot({ path: join(dir, `${i}.png`) }); }
  for (const [name, r, o] of [['ring', 17, .5], ['rung', 25, .28]]) { await page.setViewportSize({ width: 60, height: 60 }); await page.setContent(`<svg width="60" height="60"><circle cx="30" cy="30" r="${r}" fill="rgba(32,29,25,${o / 3})" stroke="rgba(32,29,25,${o})" stroke-width="3"/></svg><style>*{margin:0;display:block}</style>`); await page.screenshot({ path: join(dir, `${name}.png`), omitBackground: true }); }
} finally { await s.stop(); }

const inputs = [raw, ...said.map((_, i) => join(dir, `${i}.png`)), join(dir, 'ring.png'), join(dir, 'rung.png')].flatMap((f) => ['-i', f]), k = WIDE / W, steps = [`[0:v]fps=${FAST},scale=${WIDE}:${HIGH}:flags=lanczos,pad=${WIDE}:${HIGH + SAID}[v]`];
const over = (n, x, y, a, b) => { steps.push(`[v][${n}:v]overlay=${Math.round(x)}:${Math.round(y)}:enable='gte(t,${a.toFixed(3)})*lt(t,${b.toFixed(3)})'[v]`); };
said.forEach(([t], i) => over(i + 1, 0, HIGH, i ? t : 0, said[i + 1]?.[0] ?? long + 1));
steps.push(`[${said.length + 1}:v]split=${pressed.length}${pressed.map((_, i) => `[a${i}]`).join('')}`, `[${said.length + 2}:v]split=${pressed.length}${pressed.map((_, i) => `[b${i}]`).join('')}`);
pressed.forEach(([t, x, y], i) => { for (const [n, a, b] of [['a', 0, .12], ['b', .12, .28]]) steps.push(`[v][${n}${i}]overlay=${Math.round(x * k - 30)}:${Math.round(y * k - 30)}:enable='gte(t,${(t + a).toFixed(3)})*lt(t,${(t + b).toFixed(3)})'[v]`); });
steps.push('[v]split[v][p]', '[p]palettegen=stats_mode=full[p]', '[v][p]paletteuse=dither=none:diff_mode=rectangle');
const gif = join(import.meta.dirname, 'action.gif'), made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', steps.join(';'), gif]);
rmSync(dir, { recursive: true, force: true });
if (made.status) { console.error(String(made.stderr)); process.exit(1); }
gallery();
console.log(`screenshots/action.gif, ${long.toFixed(1)} s`);
