// A made-up week for the pictures: someone who learns how gears, turtles and old mills work. Nothing in it is anybody's.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY = 86_400_000;
const dayOf = (at) => { const d = new Date(at), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** `n` days ago, at a time of that day. */
export const ago = (n, h = 9, m = 0) => { const d = new Date(Date.now() - n * DAY); d.setHours(h, m, 0, 0); return Math.min(d.getTime(), Date.now() - 60_000 * (30 - h)); };
export const day = (n = 0) => `d:${dayOf(Date.now() - n * DAY)}`;

// drawings --------------------------------------------------------------------------------------------------------------

/** The outline of a gear with `n` teeth, turned by `by` of a tooth. */
function gear(x, y, r, n, by = 0, deep = .1) {
  const at = (k, far) => { const a = ((k + by) / n) * 2 * Math.PI; return `${(x + Math.cos(a) * r * far).toFixed(1)},${(y + Math.sin(a) * r * far).toFixed(1)}`; };
  let d = '';
  for (let k = 0; k < n; k++) d += `${k ? 'L' : 'M'}${at(k - .3, 1 - deep)}L${at(k - .17, 1 + deep * .55)}L${at(k + .17, 1 + deep * .55)}L${at(k + .3, 1 - deep)}`;
  return `${d}Z`;
}
const wheel = (x, y, r, n, by, fill, line, arms = 6) => `<g fill="${fill}" stroke="${line}" stroke-width="3" stroke-linejoin="round"><path d="${gear(x, y, r, n, by, 2.2 / n)}"/><circle cx="${x}" cy="${y}" r="${r * .74}" fill="none" opacity=".5"/>${Array.from({ length: arms }, (_, i) => { const a = (i / arms) * 2 * Math.PI + by; return `<line x1="${x + Math.cos(a) * r * .2}" y1="${y + Math.sin(a) * r * .2}" x2="${x + Math.cos(a) * r * .74}" y2="${y + Math.sin(a) * r * .74}" stroke-width="${r * .07}" opacity=".55"/>`; }).join('')}<circle cx="${x}" cy="${y}" r="${r * .2}"/><circle cx="${x}" cy="${y}" r="${r * .07}" fill="${line}"/></g>`;
const svg = (w, h, inner, back) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${back}"/>${inner}</svg>`;
const hill = (y, tall, wave, fill, w = 1200, h = 800) => `<path d="M0 ${h}V${y}${Array.from({ length: 25 }, (_, i) => `L${(i / 24) * w} ${(y - tall * (Math.sin(i / 24 * wave + y) * .5 + Math.sin(i / 24 * wave * 2.7 + 1) * .3)).toFixed(1)}`).join('')}V${h}Z" fill="${fill}"/>`;

export const DRAWINGS = {
  mill: ['The big wheel and the small one', svg(1200, 760, `${wheel(430, 400, 300, 48, 0, '#d9a566', '#5a3719', 8)}${wheel(792, 400, 74, 12, .5, '#b5764a', '#4a2a14', 4)}${wheel(938, 500, 112, 18, .22, '#e3bd85', '#5a3719', 5)}`, '#f3e6cf')],
  dusk: ['The mill at dusk', svg(1200, 800, `<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#2b2c5a"/><stop offset=".45" stop-color="#a4567a"/><stop offset=".75" stop-color="#f2a56b"/><stop offset="1" stop-color="#fbd9a0"/></linearGradient></defs><rect width="1200" height="800" fill="url(#s)"/><circle cx="820" cy="470" r="58" fill="#ffe9bf"/>${hill(560, 90, 5, '#6c4a72')}${hill(620, 60, 8, '#4a3560')}<path d="M300 640v-210l95-78 95 78v210z" fill="#241d3a"/><rect x="372" y="470" width="44" height="54" fill="#f7c777"/>${wheel(520, 600, 92, 16, .1, '#2f2548', '#17122a', 8)}${hill(700, 26, 11, '#2a2146')}`, '#fff')],
  differential: ['A differential, seen from above', svg(1200, 760, `<g stroke="#bcd9ff" fill="none" stroke-width="3">${Array.from({ length: 23 }, (_, i) => `<path d="M${i * 54} 0V760M0 ${i * 54}H1200" stroke-width="1" opacity=".18"/>`).join('')}<path d="M120 380H470M730 380H1080" stroke-width="12"/><rect x="430" y="210" width="340" height="340" rx="26" stroke-dasharray="14 10"/><path d="M96 230v300M1104 230v300" stroke-width="34" stroke-linecap="round"/></g>${wheel(500, 380, 92, 16, 0, '#1d4f8c', '#cfe4ff', 4)}${wheel(700, 380, 92, 16, .5, '#1d4f8c', '#cfe4ff', 4)}${wheel(600, 262, 58, 10, 0, '#3f7cc4', '#e6f1ff', 3)}${wheel(600, 498, 58, 10, 0, '#3f7cc4', '#e6f1ff', 3)}`, '#123a6b')],
  pond: ['The pond above the mill', svg(1200, 800, `<defs><linearGradient id="p" x2="0" y2="1"><stop stop-color="#cfeadf"/><stop offset=".5" stop-color="#7fbfae"/><stop offset="1" stop-color="#1f6b69"/></linearGradient></defs><rect width="1200" height="800" fill="url(#p)"/>${hill(300, 60, 6, '#4f8f6a')}${hill(345, 40, 9, '#2f6f55')}<rect y="372" width="1200" height="428" fill="#2f8583" opacity=".75"/>${Array.from({ length: 34 }, (_, i) => `<ellipse cx="${(i * 377) % 1200}" cy="${400 + (i * 61) % 380}" rx="${60 + (i * 29) % 90}" ry="3" fill="#d6f2e6" opacity="${.12 + (i % 5) * .06}"/>`).join('')}${[[260, 640], [330, 690], [900, 560], [980, 600], [1040, 700]].map(([x, y]) => `<path d="M${x} ${y}a52 17 0 1 0 60 -8z" fill="#7fc06b"/>`).join('')}`, '#fff')],
  squares: ['Thirty-six squares, by hand', svg(900, 900, `<g fill="none" stroke="#b3202c" stroke-width="3" opacity=".85">${Array.from({ length: 36 }, (_, i) => `<rect x="450" y="450" width="250" height="250" transform="rotate(${i * 10} 450 450)"/>`).join('')}</g>`, '#fdf6f2')],
};

/** The drawings as pictures, painted by a browser. */
export async function paint(context) {
  const easel = await context.newPage(), all = {};
  for (const k in DRAWINGS) { await easel.setContent(`<style>*{margin:0}svg{display:block}</style>${DRAWINGS[k][1]}`); all[k] = await easel.locator('svg').screenshot({ scale: 'css' }); }
  await easel.close();
  return all;
}

/** The wheels of the mill at work, with the sound of their teeth: a film of a few seconds that goes round without a seam, recorded in a page. As a WebM, in base64. */
export const turning = (page) => page.evaluate(async ([W, H, wheels, teeth, secs]) => {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), film = c.captureStream(0), ears = new AudioContext(), out = ears.createMediaStreamDestination(), got = [];
  const draw = (t) => {
    g.fillStyle = '#f3e6cf'; g.fillRect(0, 0, W, H);
    for (const { x, y, r, n, by, way, fill, line, arms, d } of wheels) {
      const turn = way * t * teeth / n * 2 * Math.PI, ring = (at) => { g.beginPath(); g.arc(0, 0, at, 0, 7); };
      g.save(); g.translate(x, y); g.rotate(turn + by / n * 2 * Math.PI); g.fillStyle = fill; g.strokeStyle = line; g.lineWidth = 2; g.lineJoin = 'round'; const edge = new Path2D(d); g.fill(edge); g.stroke(edge);
      g.globalAlpha = .5; ring(r * .74); g.stroke(); g.lineWidth = r * .07; for (let i = 0; i < arms; i++) { const a = i / arms * 2 * Math.PI; g.beginPath(); g.moveTo(Math.cos(a) * r * .2, Math.sin(a) * r * .2); g.lineTo(Math.cos(a) * r * .74, Math.sin(a) * r * .74); g.stroke(); }
      g.globalAlpha = 1; g.lineWidth = 2; ring(r * .2); g.fill(); g.stroke(); g.fillStyle = line; ring(r * .07); g.fill(); g.restore();
    }
    film.getVideoTracks()[0].requestFrame();
  };
  film.addTrack(out.stream.getAudioTracks()[0]);
  for (let i = 0; i < teeth; i++) { const at = ears.currentTime + .1 + i / teeth * secs, tone = ears.createOscillator(), loud = ears.createGain(); tone.frequency.setValueAtTime(190, at); tone.frequency.exponentialRampToValueAtTime(70, at + .06); loud.gain.setValueAtTime(.4, at); loud.gain.exponentialRampToValueAtTime(.001, at + .09); tone.connect(loud).connect(out); tone.start(at); tone.stop(at + .1); }
  const to = new MediaRecorder(film, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 4e6 }), over = new Promise((done) => { to.onstop = done; });
  to.ondataavailable = (e) => got.push(e.data); draw(0); to.start();
  for (let i = 1, since = performance.now(); i <= secs * 12.5; i++) { await new Promise((r) => setTimeout(r, since + i * 80 - performance.now())); draw((i / (secs * 12.5)) % 1); }
  to.stop(); await over; void ears.close();
  const b = new Uint8Array(await new Blob(got).arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}, [640, 400, [[230, 210, 160, 48, 0, 1, '#d9a566', '#5a3719', 8], [423, 210, 39, 12, .5, -1, '#b5764a', '#4a2a14', 4], [500, 263, 60, 18, .22, 1, '#e3bd85', '#5a3719', 6]].map(([x, y, r, n, by, way, fill, line, arms]) => ({ x, y, r, n, by, way, fill, line, arms, d: gear(0, 0, r, n, 0, 2.2 / n) })), 6, 3]);

export const ESSAY = { url: 'https://essays.localhost/wheels', html: `<!doctype html><html lang="en"><head><title>What a wheel knows</title><meta name="author" content="A. Miller"><meta property="og:site_name" content="Notes from a mill"><meta name="description" content="On learning with the hands."></head><body><article><h1>What a wheel knows</h1>
<p>Stand beside a mill wheel for an afternoon and you will be able to say which way every shaft behind the wall is turning. Nobody told you. You worked it out with your shoulders.</p>
<h2>Turning first, words later</h2><p>We usually teach it the other way round. First the name of the thing, then its rule, and at the very end, if there is time, the thing itself. But a rule is short because somebody left out what it was like to find it.</p>
<p>Someone who has turned one gear with another has an answer waiting for every question about ratios. The rule, when it comes, only tells them what to call it.</p>
<h2>A body to think with</h2><p>What makes a gear so good to think with is that one can be it. Hold out your arms, turn, and ask which way your neighbour has to go. You do not calculate that. You feel the push.</p>
<p>The same is true of a turtle that walks over a page and draws as it goes. It has no idea where the middle of its circle is. It takes a step and turns a little, and it is surprised, as you are, to be back where it began.</p>
<h2>What follows from it</h2><p>Look for things that can be pushed. A number that can be pulled teaches more than a number that is printed, and a picture one has made more than one that was handed over.</p></article></body></html>` };

// the week --------------------------------------------------------------------------------------------------------------

/** Everything in it, put there as other apps put things. What the pictures need of it comes back by name. */
export async function fill(o, painted) {
  const { put, take, page } = o, at = {};
  for (const k in DRAWINGS) at[k] = await take(painted[k], `${DRAWINGS[k][0]}.png`, 'image/png');
  at.essay = (await o.ask('/api/take', { url: ESSAY.url, html: ESSAY.html })).id;
  const change = (ops) => page.evaluate((x) => { window.outline.mem.change(x, { keep: false }); }, ops);
  await change(Object.values(at).map((id, i) => ['thing', id, { made: ago(6 - i, 11 + i) }]));
  const thing = async (to, id, words = '', when = undefined) => { const { line } = await put({ to, text: words || 'x', at: when }); await change([['line', line, { things: [id], words }]]); return line; };

  // Outlines, the one that holds the others last.
  const gears = await put({ as: 'outline', md: `# Gears\n\n# To think with\n\n- What the hand has turned, the head can use\n- One can be a gear: turn, and feel which way the neighbour has to go\n- A rule is short because somebody left out what it was like to find it\n\n# In the mill\n\n- big wheel: 48 teeth\n- small wheel: 12 teeth\n- turns = big wheel / small wheel\n- stones = turns * 9\n\n# Still to find out\n\n- [x] Ask what the teeth are made of\n- [ ] Draw a differential with wheels of my own\n- [ ] Why the small wheel has the harder wood` });
  const turtle = await put({ as: 'outline', md: `# Turtle geometry\n\nA turtle that takes a step and turns one degree, 360 times, has drawn a circle. It never knew where the middle was.\n\n\`\`\`turtle\nrepeat 36 [\n  repeat 4 [ forward 90 right 90 ]\n  right 10\n]\n\`\`\`\n\nA word it has been taught can use itself:\n\n\`\`\`turtle\nto tree :size\n  if :size < 6 [ stop ]\n  forward :size\n  left 28 tree :size * 0.72\n  right 56 tree :size * 0.72\n  left 28 back :size\nend\ncolour 95\ntree 60\n\`\`\`` });
  const trip = await put({ as: 'outline', md: `# A day at the mill\n\n| What | Price | How many | Cost |\n| --- | --- | --- | --- |\n| Train | £8.40 | 2 | = price * how many |\n| The mill | £6.00 | 2 | = price * how many |\n| Lunch | £11.50 | 2 | = price * how many |\n| All of it | | | = |\n\n- [x] Look up when it is open\n- [ ] Bring the good pencil` });
  Object.assign(at, { gears: gears.page, turtle: turtle.page, trip: trip.page });
  at.making = (await put({ as: 'outline', md: `# Learning by making\n\nWhat one has made can be taken apart again, and that is most of what there is to learn from it.\n\n[[Gears]] things that push back\n\n[[Turtle geometry]] things that go where they are told\n\n[[A day at the mill]]` })).page;
  // Each its own colour, the same every time the pictures are taken.
  await change([[at.gears, '#e09a4a'], [at.turtle, '#5fae6b'], [at.trip, '#d977b0'], [at.making, '#5b95e0']].map(([p, tint]) => ['place', p.slice(2), { tint }]));
  await thing(at.gears, at.differential, 'Two wheels go at different speeds; the frame between them at half their sum');
  await thing(at.turtle, at.squares);

  // Notes on the essay, at the words they are about.
  const spot = (exact, before = '', after = '') => ({ exact, before, after });
  await put({ to: `t:${at.essay}`, text: 'I did this last summer without noticing', spot: spot('You worked it out with your shoulders.') });
  await put({ to: `t:${at.essay}`, text: 'This is the whole of [[Gears]]', spot: spot('a rule is short because somebody left out what it was like to find it') });
  await put({ to: `t:${at.essay}`, text: '[[Turtle geometry]]', spot: spot('It takes a step and turns a little') });

  // The days.
  await put({ to: day(5), text: 'What did I love taking apart as a child? The clock in the hall. It never ran again', at: ago(5) });
  await thing(day(4), at.dusk, 'Got there just before it closed', ago(4, 17));
  await put({ to: day(4), md: '- the wheel is older than the house\n- they grind on Thursdays', at: ago(4, 18) });
  await put({ to: day(2), quote: 'A number that can be pulled teaches more than a number that is printed', from: { url: ESSAY.url, title: 'What a wheel knows', by: 'A. Miller' }, text: '', at: ago(2) });
  await put({ to: day(2), text: 'So put the numbers where one can get hold of them: [[Gears]]', at: ago(2, 10) });
  await put({ to: day(1), md: '- [x] Write to the miller\n- [x] New lead for the pencil\n- [ ] Return the book about locks', at: ago(1) });
  at.pondLine = await thing(day(1), at.pond, 'The water stands two metres above the wheel, and that is all it takes', ago(1, 16));

  await put({ text: 'The miller let me turn the big wheel by hand. One turn of it, and the small one is a blur.' });
  at.millLine = await thing('', at.mill);
  await put({ to: `t:${at.mill}`, text: '48 teeth', spot: { x: .13, y: .12 } });
  await put({ to: `t:${at.mill}`, text: 'this one wears out first', spot: { x: .62, y: .2 } });
  await put({ md: '- big wheel: 48 teeth\n- small wheel: 12 teeth\n- turns = big wheel / small wheel' });
  await put({ text: 'So the small wheel does four times the work, and its teeth are the harder wood. [[Gears]]' });
  await put({ md: '- [x] Ask what the teeth are made of: ==apple==, so that a tooth breaks and not the wheel\n- [ ] Draw a differential with wheels of my own' });
  return at;
}

/** Sixteen weeks before that, a little on most days: first the mill, then what making is good for, then the turtle, then the wheels. */
export async function weeks({ page }, at) {
  await page.evaluate(([pages, day]) => {
    const { mem } = window.outline, all = ['Which way does the third wheel turn?', 'Count the teeth again, and slower', 'The hand knows it before the head does', 'Ask about it at the mill', 'Drawn first, and then worked out', 'It is the same thing, only turned round'], ops = [];
    let seed = 11, n = 0; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let d = 112; d > 6; d--) {
      if (r() < .3) continue;
      const main = pages[Math.min(3, Math.floor((112 - d) / 28))], some = [[main, 2 + Math.floor(r() * 7)], ...(r() < .4 ? [[pages[Math.floor(r() * 4)], 1 + Math.floor(r() * 3)]] : [])];
      for (const [to, many] of some) for (let i = 0; i < many; i++) ops.push(['line', `weeks${String(n).padStart(5, '0')}`, { page: to, pos: `zz${String(n).padStart(6, '0')}`, words: all[n++ % all.length], made: day - d * 864e5 + i * 6e4 }]);
    }
    mem.change(ops, { keep: false });
  }, [[at.trip, at.making, at.turtle, at.gears], new Date().setHours(11, 0, 0, 0)]);
}

/**
 * What came before: a page as it was written over some days, on another computer. That is a log of its own beside ours, as
 * a cloud would bring it; what was changed later, here, stands.
 */
export async function lived(o, page) {
  const lines = await o.page.evaluate((p) => window.outline.mem.page(p).map(({ line }) => line), page), who = 'mac-study', log = join(o.home, 'log'), rows = [];
  let n = 0;
  const say = (at, id, fields) => rows.push([`${String(at).padStart(16, '0')}-${String(n++ % 10000).padStart(4, '0')}-${who}`, 'line', id, fields]);
  lines.forEach((l, i) => {
    const { id, gone, ...own } = l, at = ago([5, 3, 1][Math.min(2, Math.floor(i / 5))], 16) + (/^\w+ ?\w*( = |: )/.test(l.words) ? 200_000 + i * 90 : (i % 5) * 70_000), some = l.words.split(' ');
    if (some.length > 6) say(at - 30_000, id, { ...own, words: some.slice(0, Math.ceil(some.length * .55)).join(' '), done: false, made: at });
    say(at, id, { ...own, done: false, made: at });
  });
  // One that was there for a while, and has gone.
  const after = lines[2], id = 'was0ther3once';
  say(ago(3, 16) - 60_000, id, { page, up: after.up, pos: `${after.pos}V`, look: after.look, words: 'Ask whether a clock is the same thing, only smaller', made: ago(3, 16) });
  say(ago(1, 16) + 600_000, id, { gone: ago(1, 16) });
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  writeFileSync(join(log, `${who}.json`), JSON.stringify({ name: 'Study' }));
  writeFileSync(join(log, `${who}.jsonl`), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  for (const f of readdirSync(log)) if (f.endsWith('.json') && !f.startsWith(who)) writeFileSync(join(log, f), JSON.stringify({ name: 'Laptop' }));
}

// what leaves -----------------------------------------------------------------------------------------------------------

/** A film as sites pack one: an upright frame with the picture in the middle of it and black above and below. As a WebM, in base64. */
export const barred = (page, { wide = 360, tall = 640, top = 150, bottom = 110, secs = 1.4 } = {}) => page.evaluate(async ({ wide, tall, top, bottom, secs }) => {
  const c = Object.assign(document.createElement('canvas'), { width: wide, height: tall }), g = c.getContext('2d'), film = c.captureStream(25), got = [], began = performance.now();
  const draw = setInterval(() => {
    const t = (performance.now() - began) / 1000 / secs, sky = g.createLinearGradient(0, top, 0, tall - bottom);
    g.fillStyle = '#000'; g.fillRect(0, 0, wide, tall);
    sky.addColorStop(0, '#3b3a6e'); sky.addColorStop(.6, '#c9677d'); sky.addColorStop(1, '#f6b979'); g.fillStyle = sky; g.fillRect(0, top, wide, tall - top - bottom);
    g.fillStyle = '#fbe3b1'; g.beginPath(); g.arc(wide * .7, top + 120 + t * 20, 34, 0, 7); g.fill();
    g.fillStyle = '#2a2140'; g.beginPath(); g.moveTo(0, tall - bottom); g.lineTo(0, tall - bottom - 90); g.lineTo(wide * .35, tall - bottom - 150); g.lineTo(wide * .6, tall - bottom - 70); g.lineTo(wide, tall - bottom - 120); g.lineTo(wide, tall - bottom); g.fill();
  }, 40);
  const to = new MediaRecorder(film, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 3e6 }), over = new Promise((done) => { to.onstop = done; });
  to.ondataavailable = (e) => got.push(e.data);
  to.start(); await new Promise((r) => setTimeout(r, secs * 1000)); to.stop(); await over; clearInterval(draw);
  const b = new Uint8Array(await new Blob(got).arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}, { wide, tall, top, bottom, secs });

/**
 * An outline as one stood after a first real session: plain lines set in under others, points, a post of X with a small
 * picture and one with a picture to look at, a film packed in black bars, a passage with its source, a picture with words
 * on it, two pictures side by side, a list with numbers. For trying how it leaves. `page`: its place; the things by name.
 */
export async function outing(o, painted) {
  const { page } = o, b64 = (b) => b.toString('base64');
  const { page: to } = await o.put({ as: 'outline', to: 'Test outline', md: 'notes from using it' }), { page: far } = await o.put({ as: 'outline', to: 'Sent from the browser', md: 'as they came' });
  await page.waitForFunction((t) => window.outline.mem.libraries.has(t.slice(2)) && window.outline.mem.page(t).length, to);
  const sign = await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 168, height: 112 }), g = c.getContext('2d'); g.fillStyle = '#20242c'; g.fillRect(0, 0, 168, 112); g.fillStyle = '#e8eef7'; g.fillRect(18, 26, 60, 70); g.fillStyle = '#4d8a57'; g.fillRect(70, 40, 50, 60); g.fillStyle = '#c3cad6'; g.fillRect(118, 22, 34, 78); return c.toDataURL('image/png').split(',')[1]; });
  const post = async (id, by, url, data) => (await o.put({ do: 'put', id, again: true, title: by, by, url, data, to: far })).thing;
  const at = {
    to, small: await post('out-small', '@ItzBasin', 'https://x.com/ItzBasin/status/2137788805445029918', sign), posted: await post('out-posted', '@SONPhotograph', 'https://x.com/SONPhotograph/status/2136601973655040409', b64(painted.dusk)),
    film: await o.take(await barred(page), 'On the way there.webm', 'video/webm'), mill: await o.take(b64(painted.mill), 'The big wheel and the small one.png', 'image/png'), pond: await o.take(b64(painted.pond), 'The pond above the mill.png', 'image/png'), squares: await o.take(b64(painted.squares), 'Thirty-six squares.png', 'image/png'),
    quote: 'outquote0001',
  };
  await page.evaluate(([to, at]) => {
    const { mem } = window.outline, now = Date.now(), first = mem.page(to)[0].line.id, up = [first], ops = [['thing', at.quote, { kind: 'piece', title: 'Constant vs Linear Time', site: 'AlgoMonster', words: 'The key question when analyzing code is: Does the number of operations depend on the input size?\n\nConstant time: Operations stay the same regardless of input size\nLinear time: Operations grow proportionally with input size', url: 'https://algo.monster/courses/foundation/constant_vs_linear', made: now }]];
    // Each: how far in, its look, its words, its things.
    const all = [
      [1, '', 'need a ctrl f to find'], [1, '', 'export by pdf should show :'],
      [0, '', '', [at.small]], [1, '', 'Needs to be easier to open a text input under something'],
      [0, 'li', 'Clicking on an x export like this should open the viewer: whatever thumbnail and metadata it has, link back to the source'], [1, 'li', 'The title should lead to the same, maybe an arrow next to x.com to go to other items from there'], [1, 'li', 'Double click to annotate directly on a picture, not one click'], [2, 'li', 'Also from the outline page, not just the viewer'],
      [0, '', '', [at.posted]], [1, '', 'only showed the picture in the viewer: it should show in the page'],
      [0, 'h2', 'On the way there'],
      [0, '', 'A film from a post, packed in black as they come', [at.film]],
      [0, '', '', [at.quote]], [1, '', 'this leads to a scrape of the page?'], [2, '', 'that is fine, but the source link should lead straight to that'], [2, '', 'text of quotes should be selectable'], [1, '', 'Items need a pop out button right by them in the page'],
      [0, 'h2', 'The mill'],
      [0, '', 'The miller let me turn the big wheel by hand. One turn of it, and the small one is a blur.'],
      [0, '', '', [at.mill]],
      [0, 'ol', 'big wheel: 48 teeth'], [0, 'ol', 'small wheel: 12 teeth'], [1, '', 'the harder wood'], [0, 'ol', 'so the small one turns four times'],
      [0, '', 'Seen from the path, and drawn at home', [at.pond, at.squares]],
      [0, 'todo', 'Ask what the teeth are made of', [], true], [0, 'todo', 'Draw a differential with wheels of my own'],
    ];
    all.forEach(([depth, look, words, things = [], done = false], i) => { const id = `outline${String(i + 1).padStart(5, '0')}`; ops.push(['line', id, { page: to, up: depth ? up[depth - 1] : '', pos: `m${String(i).padStart(3, '0')}`, look, words, things, done, made: now }]); up[depth] = id; up.length = depth + 1; });
    ops.push(['line', first, { pos: 'a' }]);
    mem.change(ops);
  }, [to, at]);
  // Words on the face of the picture, written in this outline.
  const { line: note } = await o.put({ to: `t:${at.mill}`, text: '48 teeth', spot: { x: .13, y: .12 } });
  await page.evaluate(([note, to]) => { const { mem } = window.outline; mem.change([['line', note, { in: mem.page(to).find(({ line }) => line.things.length === 1 && mem.things.get(line.things[0])?.title.startsWith('The big wheel')).line.id }]]); }, [note, to]);
  await page.waitForFunction((ids) => ids.every((id) => window.outline.mem.things.get(id)?.thumb > 1), [at.small, at.posted, at.film, at.mill, at.pond, at.squares]);
  await page.evaluate((t) => window.outline.desk.go(t, 'here'), to);
  await page.locator(`.pane.main figure[data-thing="${at.posted}"] img`).waitFor();
  await page.waitForTimeout(600);
  return at;
}
