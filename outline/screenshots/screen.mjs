// Takes the pictures of the app itself, at the side of a screen, over another app. All of them, or those that are named:
//   npm run screenshots:app
//   npm run screenshots:app -- edge peek
// The screen is one that nobody sees, so that nothing of yours is in them. What is done there is done with a pointer and
// keys, as a hand would.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { missing, rest, screen } from '../test/screen.mjs';
import { gallery, wanted } from './gallery.mjs';
import { DRAWINGS, ESSAY, fill, lived } from './sample.mjs';

/** How to come to each, from a screen on which nothing is out. What comes back puts things as they were. */
const PICTURES = {
  edge: async () => {},
  peek: async ({ at, rests }) => { await rests(at.gears); },
  sheet: async ({ at, rests, press }) => { await rests(at.gears); await press(); },
  carried: async ({ at, take, rests, drop }) => { await take('You feel the push.'); await rests(at.gears); return drop; },
  kept: async ({ at, take, rests, onto, press }) => { await take('You feel the push.'); await rests(at.gears); await onto('To think with'); await rests(at.gears); await press(); },
  float: async ({ at, app }) => {
    await app.side((s, [a, b]) => { s.float({ lines: [], things: [a] }, 120, 560); s.float({ lines: [], things: [], place: b }, 800, 330); }, [at.differential, at.trip]); await rest(1500);
    return () => app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); });
  },
  clear: async ({ at, app, rests, press, other }) => { await other(false); await app.own({ solid: 0 }); await rests(at.gears); await press(); return async () => { await app.own({ solid: 1 }); await other(true); }; },
  desk: async ({ at, app }) => { await app.side((s, [a, b]) => s.desk(a, b), [at.gears, `t:${at.essay}`]); await rest(1200); return () => app.side((s) => s.settled(s.large.w, true)); },
};

const names = wanted(PICTURES), none = missing('Xvfb', 'openbox', 'xdotool', 'picom', 'feh', 'ffmpeg');
if (none.length) { console.error(`This needs ${none.join(', ')}:\n  sudo apt install xvfb openbox xdotool picom feh ffmpeg`); process.exit(1); }

// The made-up week, put into a folder through a browser. The app opens that folder.
const web = await open(), painted = {}, easel = await web.context.newPage();
for (const k in DRAWINGS) { await easel.setContent(`<style>*{margin:0}svg{display:block}</style>${DRAWINGS[k][1]}`); painted[k] = await easel.locator('svg').screenshot(); }
await easel.close();
const at = await fill(web, painted);
await lived(web, at.gears); await rest(1200);

const on = await screen({ scale: 2, behind: painted.pond });
try {
  const other = await createRequire(import.meta.url)('playwright').chromium.launch({ headless: false, env: on.env, args: [`--force-device-scale-factor=${on.scale}`, '--window-position=150,60', '--window-size=1010,790', '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] }), reader = await (await other.newContext({ viewport: null })).newPage(), its = await reader.context().newCDPSession(reader);
  await reader.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: ESSAY.html.replace('</head>', '<style>body{font:20px/1.6 Georgia,"DejaVu Serif",serif;margin:46px auto;max-width:660px;color:#222;background:#fffdf8}h1{font-size:40px;line-height:1.15}h2{font-size:25px;margin-top:1.6em}</style></head>') }));
  await reader.goto('http://essays.localhost/wheels');
  const app = await on.start({ home: web.home });
  await rest(3000);
  const how = {
    at, app,
    rests: async (to) => { await on.point(...await app.spot('edge', app.edge.locator(`.tab[data-to="${to}"]`)), 6); await rest(700); },
    press: async () => { on.hand('click', 1); await rest(900); },
    other: async (there) => { const { windowId } = await its.send('Browser.getWindowForTarget'); await its.send('Browser.setWindowBounds', { windowId, bounds: { windowState: there ? 'normal' : 'minimized' } }); await rest(700); },
    /** Some words of the other app are chosen, and carried away from there. */
    take: async (words) => {
      const [x, y] = await reader.evaluate((w) => {
        const p = [...document.querySelectorAll('p')].find((e) => e.textContent.includes(w)), text = p.firstChild, from = text.data.indexOf(w), r = document.createRange();
        p.scrollIntoView({ block: 'center' }); r.setStart(text, from); r.setEnd(text, from + w.length); getSelection().removeAllRanges(); getSelection().addRange(r);
        const b = r.getBoundingClientRect(); return [screenX + (outerWidth - innerWidth) / 2 + b.right - 8, screenY + outerHeight - innerHeight + b.top + b.height / 2];
      }, words);
      await rest(300); await on.point(x, y); await rest(150); on.hand('mousedown', 1); await rest(150);
      await on.point(x + 30, y + 12, 5); await rest(200); await on.point(on.w - 320, on.h / 2, 10); await rest(150);
    },
    /** Let go under one of the headings that are shown beside the name. No hand is ever quite still, and Linux counts on that. */
    onto: async (name) => { const [x, y] = await app.spot('peek', (await app.part('peek')).locator('.heads button', { hasText: name })); await on.point(x, y, 8); await on.point(x + 1, y); await on.point(x, y); await rest(200); on.hand('mouseup', 1); await rest(1000); },
    drop: async () => { await on.point(700, on.h - 20, 6); on.hand('key', 'Escape'); on.hand('mouseup', 1); await rest(500); },
  };
  const ready = async () => { await app.side((s) => { s.tuck(); s.peek(null, null); }); await on.point(300, 700); on.hand('click', 1); await on.point(640, on.h - 40); await rest(700); };
  for (const n of names) {
    await ready();
    const back = await PICTURES[n](how);
    on.shot(join(import.meta.dirname, `${n}.png`)); console.log(`screenshots/${n}.png`);
    await back?.();
  }
  await app.stop(); await other.close();
} finally { await on.stop(); await web.stop(); }
gallery();
