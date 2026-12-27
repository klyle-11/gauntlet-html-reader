// Where the app is shown at work, for its pictures (screen.mjs) and the film of it (film.mjs): a screen that nobody sees, an
// essay open in another app, and Outline at the side with the made-up week in it. What is done there is done with a pointer
// and keys, as a hand would.
import { createRequire } from 'node:module';
import { open } from '../test/browser.mjs';
import { missing, rest, screen } from '../test/screen.mjs';
import { DRAWINGS, ESSAY, fill, lived } from './sample.mjs';

/** `w`, `h`, `scale` and `pointer` are those of the screen; `other` is where the other app's window stands: x, y, width, height; `page` is how the essay is laid out in it. */
export async function stage({ w = 1440, h = 900, scale = 2, pointer, other: [x, y, wide, high] = [150, 60, 1010, 790], page = 'margin:46px auto;max-width:660px' } = {}) {
  const none = missing('Xvfb', 'openbox', 'xdotool', 'picom', 'feh', 'ffmpeg');
  if (none.length) { console.error(`This needs ${none.join(', ')}:\n  sudo apt install xvfb openbox xdotool picom feh ffmpeg`); process.exit(1); }

  // The made-up week, put into a folder through a browser. The app opens that folder.
  const web = await open(), painted = {}, easel = await web.context.newPage();
  for (const k in DRAWINGS) { await easel.setContent(`<style>*{margin:0}svg{display:block}</style>${DRAWINGS[k][1]}`); painted[k] = await easel.locator('svg').screenshot(); }
  await easel.close();
  const at = await fill(web, painted);
  await lived(web, at.gears); await rest(1200);

  const on = await screen({ w, h, scale, pointer, behind: painted.pond });
  let other, app;
  const stop = async () => { await app?.stop(); await other?.close(); await on.stop(); await web.stop(); };
  try {
    other = await createRequire(import.meta.url)('playwright').chromium.launch({ headless: false, env: on.env, args: [`--force-device-scale-factor=${on.scale}`, `--window-position=${x},${y}`, `--window-size=${wide},${high}`, '--no-first-run', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
    const reader = await (await other.newContext({ viewport: null })).newPage(), its = await reader.context().newCDPSession(reader);
    await reader.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: ESSAY.html.replace('</head>', `<style>body{font:20px/1.6 Georgia,"DejaVu Serif",serif;${page};color:#222;background:#fffdf8}h1{font-size:40px;line-height:1.15}h2{font-size:25px;margin-top:1.6em}</style></head>`) }));
    await reader.goto('http://essays.localhost/wheels');
    app = await on.start({ home: web.home });
    await rest(3000);
    return {
      at, on, app, web, reader, stop, painted,
      /** The other app is there, or put away. */
      other: async (there) => { const { windowId } = await its.send('Browser.getWindowForTarget'); await its.send('Browser.setWindowBounds', { windowId, bounds: { windowState: there ? 'normal' : 'minimized' } }); await rest(700); },
      /** Where some words of the essay begin and end, on the screen: the middle of the first letter and of the last. */
      words: (some) => reader.evaluate((s) => {
        const text = [...document.querySelectorAll('p')].find((e) => e.textContent.includes(s)).firstChild, from = text.data.indexOf(s), r = document.createRange();
        r.setStart(text, from); r.setEnd(text, from + s.length);
        const all = [...r.getClientRects()], [a, b] = [all[0], all.at(-1)], put = (px, py) => [screenX + (outerWidth - innerWidth) / 2 + px, screenY + outerHeight - innerHeight + py];
        return [put(a.left + 1, a.top + a.height / 2), put(b.right - 1, b.top + b.height / 2)];
      }, some),
    };
  } catch (e) { await stop(); throw e; }
}
