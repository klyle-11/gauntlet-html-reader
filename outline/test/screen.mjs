// A screen that nobody sees, with a pointer and keys, and the app at its side: for test/shell.mjs and screenshots/screen.mjs.
// It needs Linux with Xvfb, openbox and xdotool; picom to see through windows, feh for a picture behind them, ffmpeg to
// take what is on it.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const need = createRequire(import.meta.url), { _electron } = need('playwright');
export const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const TRY = { Xvfb: '-help', openbox: '--version', xdotool: 'version', picom: '--version', feh: '--version', ffmpeg: '-version', 'dbus-daemon': '--version', 'xfce4-panel': '--version' };
/** What is not on this computer, of what is needed. */
export const missing = (...names) => names.filter((n) => spawnSync(n, [TRY[n]], { stdio: 'ignore' }).error);

/** `w` and `h` are in points; `scale` is how many dots of the screen go into one. `behind`: a picture, as a PNG. `pointer`: its size. */
export async function screen({ w = 1440, h = 900, scale = 1, behind = null, pointer = 24 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'outline-screen-')), name = `:${90 + (process.pid % 900)}`, env = { ...process.env, DISPLAY: name, HOME: dir, XDG_CONFIG_HOME: join(dir, '.config'), XCURSOR_THEME: 'Adwaita', XCURSOR_SIZE: String(pointer * scale) }, running = [];
  const run = (what, ...args) => { running.push(spawn(what, args, { stdio: 'ignore', env })); };
  const hand = (...what) => { const r = spawnSync('xdotool', what.map(String), { env }); if (r.status) throw new Error(`xdotool ${what.join(' ')}: ${r.stderr}`); };
  mkdirSync(join(dir, '.config'), { recursive: true });
  run('Xvfb', name, '-screen', '0', `${w * scale}x${h * scale}x24`, '-nolisten', 'tcp'); await rest(600);
  run('openbox'); await rest(300);
  if (behind) { writeFileSync(join(dir, 'behind.png'), behind); spawnSync('feh', ['--no-fehbg', '--bg-fill', join(dir, 'behind.png')], { env }); }
  if (!missing('picom').length) { run('picom', '--backend', 'xrender', '--config', '/dev/null'); await rest(300); }
  const at = { x: w / 2, y: h / 2 }, apps = [];
  const it = {
    dir, env, w, h, scale, at, hand,
    /** The title of the window that has the keys. A page cannot be asked: Playwright lets each believe that it has them. */
    keys: () => String(spawnSync('xdotool', ['getwindowfocus', 'getwindowname'], { env }).stdout).trim(),
    /** The pointer goes there, in points. */
    point: async (x, y, steps = 1) => { const from = { ...at }; for (let i = 1; i <= steps; i++) { hand('mousemove', Math.round((from.x + (x - from.x) * i / steps) * scale), Math.round((from.y + (y - from.y) * i / steps) * scale)); await rest(16); } Object.assign(at, { x, y }); },
    /** What is on the screen now, the pointer too, as a PNG. */
    shot: (path) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '1', '-video_size', `${w * scale}x${h * scale}`, '-i', name, '-frames:v', '1', path], { env }); if (r.status) throw new Error(String(r.stderr)); },
    /** All that is on it from now on, the pointer too, as a film in which nothing is lost. `at` says how many seconds of it there are. */
    film: async (path, fps = 30) => {
      const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-progress', 'pipe:1', '-stats_period', '0.1', '-f', 'x11grab', '-draw_mouse', '1', '-framerate', fps, '-video_size', `${w * scale}x${h * scale}`, '-i', name, '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-tune', 'zerolatency', '-qp', '0', path], { env, stdio: ['pipe', 'pipe', 'inherit'] });
      const over = new Promise((done) => { p.on('exit', done); }), zero = await new Promise((done, fail) => { p.stdout.on('data', (d) => { const m = /out_time_us=(\d+)/.exec(d); if (Number(m?.[1])) done(Date.now() - Number(m[1]) / 1000); }); p.on('exit', () => fail(new Error('nothing was filmed'))); });
      return { at: () => (Date.now() - zero) / 1000, stop: () => { p.stdin.write('q'); return over; } };
    },
    /** The app, on this screen, with a folder of its own. */
    start: async ({ home = join(dir, 'home'), args = [], more = {} } = {}) => {
      const app = await _electron.launch({ executablePath: need('electron'), args: ['--no-sandbox', '--ozone-platform=x11', `--force-device-scale-factor=${scale}`, ...args, join(import.meta.dirname, '..')], env: { ...env, OUTLINE_HOME: home, OUTLINE_OWN: join(dir, 'own'), WIRE_DIR: join(dir, 'wire'), ...more } });
      apps.push(app);
      const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((x) => x.isVisible()).map((x) => ({ as: new URL(x.webContents.getURL()).searchParams.get('as') ?? '', ...x.getBounds() })));
      /** One of its windows, once it is there: the edge, the sheet, the peek, the desk, a card. */
      const part = async (as, most = 10_000) => { for (const t = Date.now(); Date.now() - t < most; await rest(50)) { const w = app.windows().find((x) => x.url().endsWith(`as=${as}`)); if (w) return w; } throw new Error(`there is no ${as}`); };
      const edge = await part('edge');
      await edge.waitForFunction(() => window.outlineEdge && document.querySelector('.tab'));
      return {
        app, edge, windows, part, home,
        /** Something is done by the window at the edge: `fn` is given it, and what else is passed. */
        side: (fn, more) => edge.evaluate(`(${fn})(window.outlineEdge, ${JSON.stringify(more ?? null)})`),
        /** Its settings, as its panel would change them. */
        own: (now) => edge.evaluate((x) => fetch('/api/own', { method: 'POST', body: JSON.stringify(x) }).then(() => {}), now),
        /** Where the middle of something in one of its windows is on the screen, as soon as it stands still. */
        spot: async (as, el) => {
          const at = async () => { const b = (await windows()).find((x) => x.as === as), r = await el.boundingBox({ timeout: 8000 }); return b && r && [b.x + r.x + r.width / 2, b.y + r.y + r.height / 2]; };
          for (let was = null, n = 0; n < 60; n++) { const now = await at(); if (now && was && now.every((v, i) => v === was[i])) return now; was = now; await rest(16); }
          throw new Error(`it never stands still in ${as}`);
        },
        stop: async () => { apps.splice(apps.indexOf(app), 1); await app.close(); },
      };
    },
    stop: async () => { for (const a of apps) await a.close().catch(() => {}); for (const p of running.reverse()) p.kill(); await rest(300); rmSync(dir, { recursive: true, force: true }); },
  };
  return it;
}
