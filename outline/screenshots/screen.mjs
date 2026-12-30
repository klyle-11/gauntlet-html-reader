// Takes the pictures of the app itself, at the side of a screen, over another app. All of them, or those that are named:
//   npm run screenshots:app
//   npm run screenshots:app -- edge peek
// The screen is one that nobody sees (stage.mjs), so that nothing of yours is in them.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rest } from '../test/screen.mjs';
import { gallery, wanted } from './gallery.mjs';
import { stage } from './stage.mjs';

/** How to come to each, from a screen on which nothing is out. What comes back puts things as they were. */
const PICTURES = {
  edge: async () => {},
  peek: async ({ at, rests }) => { await rests(at.gears); },
  sheet: async ({ at, rests, press }) => { await rests(at.gears); await press(); },
  carried: async ({ at, take, rests, drop }) => { await take('You feel the push.'); await rests(at.gears); return drop; },
  kept: async ({ at, take, rests, onto, press }) => { await take('You feel the push.'); await rests(at.gears); await onto('To think with'); await rests(at.gears); await press(); },
  sent: ({ at, sends }) => sends(at.gears, 'To think with', 'What a wheel knows', 'differential'),
  float: async ({ at, app }) => {
    await app.side((s, [a, b]) => { s.float({ lines: [], things: [a] }, 120, 560); s.float({ lines: [], things: [], place: b }, 800, 330); }, [at.differential, at.trip]); await rest(1500);
    return () => app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); });
  },
  clear: async ({ at, app, rests, press, other }) => { await other(false); await app.own({ solid: 0 }); await rests(at.gears); await press(); return async () => { await app.own({ solid: 1 }); await other(true); }; },
  faint: async ({ at, app, rests, press }) => { await app.own({ stay: true }); await rests(at.gears); await press(); await on.point(560, 470, 5); on.hand('click', 1); await rest(700); return () => app.own({ stay: false }); },
  bar: async () => { const { at: [x, y], away } = await s.bar(); await on.point(x, y, 5); on.hand('click', 3); await rest(900); await on.point(x - 230, y + 88, 5); await rest(400); return async () => { on.hand('key', 'Escape'); await rest(300); await away(); }; },
  focus: async ({ at, app }) => { await app.own({ solid: 0, flow: '#ff69b4,#ff1493,#ff6347,#ff4500,#ffa500,#ff8c00,#ff69b4' }); await app.side((s, [a, b]) => s.desk(a, b), [at.gears, `t:${at.essay}`]); await rest(1500); return async () => { await app.side((s) => s.settled(s.large.w, true)); await app.own({ solid: 1, flow: '' }); }; },
  desk: async ({ at, app }) => { await app.side((s, [a, b]) => s.desk(a, b), [at.gears, `t:${at.essay}`]); await rest(1200); return () => app.side((s) => s.settled(s.large.w, true)); },
  // Last, since what comes there stays on the page.
  waits: async ({ at, rests, clips }) => { await clips([{ to: 'Gears', under: 'Still to find out', text: 'Which way does the third wheel turn?' }, { to: 'Gears', under: 'Still to find out', quote: 'Three wheels in a ring do not turn at all.', from: { url: 'https://essays.localhost/wheels', title: 'What a wheel knows' }, text: 'try it' }, { to: 'Learning by making', text: 'The kite, once more' }]); await rests(at.gears); },
};

const names = wanted(PICTURES), s = await stage(), { at, on, app, reader, other } = s;
try {
  const how = {
    at, app, other,
    rests: async (to) => { await on.point(...await app.spot('edge', app.edge.locator(`.tab[data-to="${to}"]`)), 6); await rest(700); },
    press: async () => { on.hand('click', 1); await rest(900); },
    /** Some words of the other app are chosen, and carried away from there. */
    take: async (words) => {
      await reader.evaluate((w) => { const p = [...document.querySelectorAll('p')].find((e) => e.textContent.includes(w)), text = p.firstChild, from = text.data.indexOf(w), r = document.createRange(); p.scrollIntoView({ block: 'center' }); r.setStart(text, from); r.setEnd(text, from + w.length); getSelection().removeAllRanges(); getSelection().addRange(r); }, words);
      const [, [x, y]] = await s.words(words);
      await rest(300); await on.point(x - 7, y); await rest(150); on.hand('mousedown', 1); await rest(150);
      await on.point(x + 23, y + 12, 5); await rest(200); await on.point(on.w - 320, on.h / 2, 10); await rest(150);
    },
    /** A picture is sent under a heading as an extension of the browser does it, by a list in the folder; and is taken off the page again. */
    sends: async (page, under, title, which) => {
      const home = join(s.web.home, 'Shared', 'Outline'); mkdirSync(home, { recursive: true });
      for (const t = Date.now(); !readdirSync(home).some((f) => /^outlines-/.test(f)) && Date.now() - t < 5000;) await rest(50);
      const menu = JSON.parse(readFileSync(join(home, readdirSync(home).find((f) => /^outlines-/.test(f))), 'utf8')).menu.find((x) => x.id === page.slice(2)), id = `sent-${Date.now()}`;
      mkdirSync(join(home, 'pictures'), { recursive: true }); writeFileSync(join(home, 'pictures', `${id}.png`), s.painted[which]);
      writeFileSync(join(home, 'sent-clip-1.json'), JSON.stringify({ format: 'outline-sent/1', app: 'clip', at: new Date().toISOString(), items: [{ id, at: new Date().toISOString(), outline: menu.id, name: menu.title, under: menu.heads.find((h) => h.text === under).id, kind: 'picture', title, picture: `Shared/Outline/pictures/${id}.png`, from: { url: 'https://essays.localhost/wheels', title } }] }));
      await rest(1300);
      return () => app.edge.evaluate((line) => fetch('/api/change', { method: 'POST', body: JSON.stringify({ ops: [['line', line, { gone: Date.now() }]] }) }).then(() => {}), `s${id}`);
    },
    /** Clips are left in the folder In, as a shortcut on a phone does it; and nobody has looked yet. */
    clips: async (all) => { await s.web.page.evaluate(() => fetch('/api/own', { method: 'POST', body: '{"paused":true}' }).then(() => {})); for (const [i, c] of all.entries()) { writeFileSync(join(s.web.home, 'In', `clip ${i}.json`), JSON.stringify({ do: 'put', ...c })); await rest(120); } await rest(3200); },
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
} finally { await s.stop(); }
gallery();
