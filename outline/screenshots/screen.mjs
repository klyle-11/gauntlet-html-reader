// Takes the pictures of the app itself, at the side of a screen, over another app. All of them, or those that are named:
//   npm run screenshots:app
//   npm run screenshots:app -- edge peek
// The screen is one that nobody sees (stage.mjs), so that nothing of yours is in them.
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
  float: async ({ at, app }) => {
    await app.side((s, [a, b]) => { s.float({ lines: [], things: [a] }, 120, 560); s.float({ lines: [], things: [], place: b }, 800, 330); }, [at.differential, at.trip]); await rest(1500);
    return () => app.side((s) => { for (const c of [...s.cards.keys()]) s.settled(c, true); });
  },
  clear: async ({ at, app, rests, press, other }) => { await other(false); await app.own({ solid: 0 }); await rests(at.gears); await press(); return async () => { await app.own({ solid: 1 }); await other(true); }; },
  desk: async ({ at, app }) => { await app.side((s, [a, b]) => s.desk(a, b), [at.gears, `t:${at.essay}`]); await rest(1200); return () => app.side((s) => s.settled(s.large.w, true)); },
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
