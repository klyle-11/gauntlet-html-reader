// How long one waits for the page, with few lines and with very many, in a real browser: the middle of several tries, and the
// longest in brackets. `node bench/page.mjs`, or with other numbers of lines: `node bench/page.mjs 2000 200000`.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';

const WORDS = 'the gear turns slowly while light falls on the stair and a hand keeps the rhythm of water over old wood between two rooms where nobody waits for rain'.split(' '), PER = 100, DAY = 864e5;
const day = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let seed = 7;
const some = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; }, sentence = () => Array.from({ length: 8 + some(14) }, () => WORDS[some(WORDS.length)]).join(' ');

/** A folder with so many lines in it, in outlines of a hundred each, a fifth of them on the days of a year: as another computer would have written them. */
function filled(home, lines) {
  mkdirSync(join(home, 'log'), { recursive: true });
  const now = Date.now(), began = now - 366 * DAY, outlines = Math.max(20, Math.ceil(lines * .8 / PER)), rows = [];
  const add = (at, kind, id, fields) => rows.push(JSON.stringify([`${String(at).padStart(16, '0')}-0000-study1`, kind, id, fields]));
  for (let i = 0; i < outlines; i++) add(began + i, 'place', name(i), { name: `Outline ${i}`, pos: `m${String(i).padStart(6, '0')}`, made: began + i });
  for (let i = 0; i < lines; i++) { const at = began + DAY + Math.floor(i / lines * 364 * DAY), daily = i % 5 === 4; add(at, 'line', `line${String(i).padStart(7, '0')}`, { page: daily ? `d:${day(at)}` : `l:${name(i % outlines)}`, pos: String(i).padStart(8, '0'), look: daily ? '' : 'li', words: sentence(), made: at }); }
  writeFileSync(join(home, 'log', 'study1.jsonl'), `${rows.join('\n')}\n`); writeFileSync(join(home, 'log', 'study1.json'), '{"name":"Study"}');
}
const name = (i) => `outline${String(i).padStart(5, '0')}`, said = (all) => { const s = all.toSorted((a, b) => a - b), n = (x) => (x < 10 ? x.toFixed(1) : String(Math.round(x))); return `${n(s[s.length >> 1])} (${n(s.at(-1))})`; };

async function measured(lines) {
  const dir = mkdtempSync(join(tmpdir(), 'outline-bench-')), home = join(dir, 'home'), out = {};
  filled(home, lines);
  const o = await open({ home }), { page } = o, times = async (n, one) => { const all = []; for (let i = 0; i < n; i++) all.push(await one(i)); return said(all); };
  const go = (i) => page.evaluate(async (to) => { const t = performance.now(); window.outline.desk.go(to, 'here'); await new Promise((f) => requestAnimationFrame(() => setTimeout(f))); return performance.now() - t; }, `l:${name(i)}`);
  out['Opening the page'] = await times(7, async () => { await page.reload(); const t = await page.evaluate(async () => { while (!document.querySelector('.pane.main .sheet .line')) await new Promise((f) => requestAnimationFrame(f)); await new Promise((f) => requestAnimationFrame(() => setTimeout(f))); return performance.now(); }); await page.waitForTimeout(400); return t; });
  out['Going to another outline'] = await times(15, async (i) => { const t = await go(i + 1); await page.waitForTimeout(60); return t; });
  // From the key to the picture that shows it.
  await page.evaluate(() => addEventListener('keydown', (e) => requestAnimationFrame(() => setTimeout(() => (window.took ??= []).push(performance.now() - e.timeStamp))), true));
  const keys = async (key, n) => { await page.evaluate(() => { window.took = []; }); for (let i = 0; i < n; i++) { await page.keyboard.press(key); await page.waitForTimeout(45); } return said(await page.evaluate(() => window.took)); };
  const spot = await page.locator('.pane.main .line .words').nth(8).boundingBox(); await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2); await page.waitForTimeout(100);
  out['A letter, until it is seen'] = await keys('a', 40); out['Enter, until the new line is seen'] = await keys('Enter', 20);
  out['What was looked for, found'] = await times(12, (i) => page.evaluate(async (q) => { const t = performance.now(); await (await fetch(`/api/find?q=${q}`)).json(); return performance.now() - t; }, ['gear', 'slow light', 'water', 'rain nobody', 'st', 'hand keeps'][i % 6]));
  // Another computer: its log is longer, and the line is on the page that is open.
  await go(3); await page.waitForTimeout(600);
  out['A line from another computer, once its file is here'] = await times(5, async (i) => {
    const words = `from the study, number ${i}`, seen = page.evaluate(async (w) => { while (!document.querySelector('.pane.main').textContent.includes(w)) await new Promise((f) => requestAnimationFrame(f)); return Date.now(); }, words), at = Date.now();
    appendFileSync(join(home, 'log', 'study1.jsonl'), `${JSON.stringify([`${String(at).padStart(16, '0')}-0000-study1`, 'line', `late${lines}n${i}`, { page: `l:${name(3)}`, pos: '0', look: 'li', words, made: at }])}\n`);
    const t = await seen - at; await page.waitForTimeout(500); return t;
  });
  out['Memory of the page, in MB'] = String(Math.round(await page.evaluate(() => performance.memory.usedJSHeapSize) / 1e6));
  if (o.errors.length) console.error(o.errors);
  await o.stop(); rmSync(dir, { recursive: true, force: true });
  return out;
}

const all = process.argv.slice(2).map(Number).filter(Boolean), many = all.length ? all : [2000, 20_000, 100_000], columns = [];
for (const n of many) columns.push(await measured(n));
console.log(`| In milliseconds | ${many.map((n) => `${n.toLocaleString('en')} lines`).join(' | ')} |\n| --- |${many.map(() => ' --- |').join('')}`);
for (const row of Object.keys(columns[0])) console.log(`| ${row} | ${columns.map((c) => c[row]).join(' | ')} |`);
