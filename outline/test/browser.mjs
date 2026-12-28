// Outline in a real browser, on a folder of its own that is thrown away afterwards: for trying the page (page.mjs) and for
// its pictures (../screenshots/take.mjs). It needs Playwright, which is not one of Outline's own parts.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = join(import.meta.dirname, '..');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('This needs a browser to try things in:\n  npm install --no-save playwright && npx playwright install chromium'); process.exit(1); }

/**
 * `home`: a folder that is there already, which is left alone; without one it is a new one. `cloud`: as on a computer that
 * has iCloud Drive, and Outline in it. `hub`: the folder of the CS Learning hub. `finger`: a screen that is touched, with no pointer.
 */
export async function open({ width = 1280, height = 820, scale = 1, home, wire, hub = '', cloud = false, finger = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'outline-page-')), at = home ?? (cloud ? join(dir, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'Outline') : join(dir, 'home')), own = join(dir, 'own');
  if (cloud) { mkdirSync(at, { recursive: true }); mkdirSync(own); writeFileSync(join(own, 'own.json'), JSON.stringify({ home: at })); }
  const app = spawn(process.execPath, [join(APP, 'start.mjs'), '--browser'], { cwd: APP, env: { ...process.env, ...(cloud ? { HOME: dir, USERPROFILE: dir, OUTLINE_HOME: '' } : { OUTLINE_HOME: at }), OUTLINE_OWN: own, OUTLINE_HUB: hub, WIRE_DIR: wire ?? join(dir, 'wire') } });
  let said = '', wrong = '';
  app.stderr.on('data', (d) => { wrong += d; });
  const url = await new Promise((done, fail) => { const late = setTimeout(() => fail(new Error(`Outline did not start: ${wrong}`)), 20_000); app.stdout.on('data', (d) => { said += d; const m = /http:\/\/\S+/.exec(said); if (m) { clearTimeout(late); done(m[0]); } }); });
  const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: finger, isMobile: finger, permissions: ['clipboard-read', 'clipboard-write'] }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.outline);
  const ask = (path, body, type) => page.evaluate(async ([p, b, t]) => (await fetch(p, b === undefined ? {} : { method: 'POST', body: t ? Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) : JSON.stringify(b), headers: { 'content-type': t || 'application/json' } })).json(), [path, type ? body.toString('base64') : body, type]);
  return {
    page, context, url, errors, home: at, dir,
    /** What the window asks of Outline, asked for it. */
    ask,
    put: (what) => ask('/api/put', what),
    take: (bytes, name, type) => ask(`/api/take?name=${encodeURIComponent(name)}`, bytes, type).then((r) => r.id),
    wrong: () => wrong,
    async stop() {
      await browser.close();
      app.kill('SIGTERM');
      await new Promise((done) => { app.on('exit', done); setTimeout(done, 1500); });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** A film with a sound, or without, drawn and recorded in a page: as a WebM, in base64. `noisy`: so much is drawn that it takes a megabyte or two in a second. */
export const recorded = (page, { secs = 1.6, sound = true, wide = 160, tall = 90, noisy = false } = {}) => page.evaluate(async ({ secs, sound, wide, tall, noisy }) => {
  const c = Object.assign(document.createElement('canvas'), { width: wide, height: tall }), g = c.getContext('2d'), film = c.captureStream(25), got = [], began = performance.now(), px = g.createImageData(wide, tall);
  let ears, tone;
  if (sound) { ears = new AudioContext(); tone = ears.createOscillator(); const to = ears.createMediaStreamDestination(); tone.connect(to); tone.start(); film.addTrack(to.stream.getAudioTracks()[0]); }
  const draw = setInterval(() => {
    if (noisy) { const all = new Uint32Array(px.data.buffer); for (let i = 0; i < all.length; i++) all[i] = 0xff000000 | Math.random() * 0xffffff; g.putImageData(px, 0, 0); return; }
    g.fillStyle = '#d9a441'; g.fillRect(0, 0, wide, tall); g.fillStyle = '#2b4a6f'; g.fillRect((performance.now() - began) / 1000 / secs * wide, 0, wide / 6, tall);
  }, 40);
  const to = new MediaRecorder(film, { mimeType: `video/webm;codecs=vp8${sound ? ',opus' : ''}`, ...(noisy ? { videoBitsPerSecond: 40e6 } : {}) });
  to.ondataavailable = (e) => got.push(e.data);
  const over = new Promise((done) => { to.onstop = done; });
  to.start(); await new Promise((r) => setTimeout(r, secs * 1000)); to.stop(); await over;
  clearInterval(draw); tone?.stop(); void ears?.close();
  const b = new Uint8Array(await new Blob(got).arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}, { secs, sound, wide, tall, noisy });
