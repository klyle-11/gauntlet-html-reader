// How an outline leaves, in a real browser: what "Share or export" makes for the one web page and for paper is the page
// as it stands. A card has its picture, its name and where it is from; a film is its frame without the black it was
// packed in, no taller than half a sheet; points are points; the page's colour reaches every edge of every sheet, or it
// is left white when that is chosen.
//   npm run test:page          OUTLINE_SHOTS=<folder> writes pictures there
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { leave, printed } from '../screenshots/export.mjs';
import { outing, paint } from '../screenshots/sample.mjs';
import { open } from './browser.mjs';

const SHOTS = process.env.OUTLINE_SHOTS, PAPER = '#f99e45';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let o, page, paper;
before(async () => {
  o = await open({ width: 1180, height: 900 }); ({ page } = o);
  await page.evaluate((c) => window.outline.mem.setOwn({ paperOn: c }), PAPER);
  const at = await outing(o, await paint(o.context));
  // Words on the film, written on its whole frame as the page shows it: over the moon, 218 lines down of 640.
  const { line: note } = await o.put({ to: `t:${at.film}`, text: 'the moon', spot: { x: .55, y: 218 / 640 } });
  await page.evaluate(([note, to, film]) => { const { mem } = window.outline; mem.change([['line', note, { in: mem.page(to).find(({ line }) => line.things.includes(film)).line.id }]]); }, [note, at.to, at.film]);
  await page.evaluate(() => localStorage.removeItem('out white'));
  // What is printed, laid out as on a sheet: 8.5 inches wide.
  paper = await o.context.newPage();
  await paper.setViewportSize({ width: 816, height: 1056 });
  await paper.emulateMedia({ media: 'print' });
}, { timeout: 60_000 });
after(async () => { await o?.stop(); });
/** The page that "PDF" prints, drawn as a sheet. */
const sheet = async () => { const { html } = await printed(o); await paper.setContent(html); await paper.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth)); return html; };

test('for paper, things are as they stand in the page: a card, a post’s picture, a film’s frame without its black, a quote, points', async () => {
  const html = await sheet();
  if (SHOTS) await paper.screenshot({ path: join(SHOTS, 'leaves for paper.png'), fullPage: true });
  const seen = await paper.evaluate(async () => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) }; }, main = document.querySelector('main'), words = main.getBoundingClientRect().width - parseFloat(getComputedStyle(main).paddingLeft) * 2;
    const card = document.querySelector('.card'), posted = document.querySelector('figure.posted'), film = [...document.querySelectorAll('figure')].find((f) => /On the way there/.test(f.querySelector('figcaption')?.textContent ?? '')), img = film.querySelector('img');
    // How dark the frame is along its top and bottom: a bar is black from side to side.
    const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }).getContext('2d'); c.drawImage(img, 0, 0);
    const lit = (y) => { const d = c.getImageData(0, y, img.naturalWidth, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 90) n++; return n / img.naturalWidth; };
    return {
      words: Math.round(words), pad: getComputedStyle(main).padding, clone: getComputedStyle(main).boxDecorationBreak, ground: getComputedStyle(document.documentElement).backgroundColor,
      card: { face: box(card.querySelector('img.face')), name: card.querySelector('strong').textContent, from: card.querySelector('small a').textContent, to: card.querySelector('small a').href, beside: card.querySelector('strong').getBoundingClientRect().left > card.querySelector('img').getBoundingClientRect().right },
      posted: { pic: box(posted.querySelector('img')), name: posted.querySelector('figcaption strong').textContent, to: posted.querySelector('figcaption small a').href },
      film: { pic: box(img), real: [img.naturalWidth, img.naturalHeight], top: lit(2), bottom: lit(img.naturalHeight - 3), says: film.querySelector('figcaption').textContent },
      quote: { words: document.querySelector('blockquote').textContent.slice(0, 30), rule: parseFloat(getComputedStyle(document.querySelector('blockquote')).borderLeftWidth), from: document.querySelector('blockquote + .from').textContent },
      wide: [...document.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).filter((r) => r.width > words + 1 || r.height > 461).length,
      points: [...document.querySelectorAll('li')].filter((li) => getComputedStyle(li).listStyleType !== 'none').map((li) => li.firstChild.textContent.trim()).slice(0, 3),
      note: [...document.querySelectorAll('figure .pic')].some((p) => /48 teeth/.test(p.textContent)),
      moon: parseFloat(film.querySelector('.note')?.style.top ?? '-1'),
      last: document.querySelector('main').lastElementChild.previousElementSibling?.textContent,
    };
  });
  assert.equal(seen.ground, 'rgb(249, 158, 69)');
  assert.equal(seen.clone, 'clone', 'the margin is kept on every sheet');
  assert.ok(parseFloat(seen.pad) > 55, `a margin within the colour: ${seen.pad}`);
  assert.match(html, /@page\{margin:0\}/);
  assert.deepEqual([seen.card.name, seen.card.from, seen.card.to, seen.card.beside], ['@ItzBasin', 'x.com/ItzBasin/status/213…', 'https://x.com/ItzBasin/status/2137788805445029918', true]);
  assert.deepEqual([seen.card.face.w, seen.card.face.h], [84, 56]);
  assert.equal(seen.posted.name, '@SONPhotograph'); assert.match(seen.posted.to, /^https:\/\/x\.com\/SONPhotograph\/status\//);
  assert.ok(Math.abs(seen.posted.pic.w - seen.words) <= 1 && seen.posted.pic.h <= 460, JSON.stringify(seen.posted));
  // The film was 360 by 640 with black over 150 lines of its top and 110 of its foot.
  const [w, h] = seen.film.real;
  assert.ok(Math.abs(h / w - 380 / 360) < .04, `its frame has the picture's own shape: ${w} by ${h}`);
  assert.ok(seen.film.top > .9 && seen.film.bottom > .5, `no black at its top or foot: ${seen.film.top} ${seen.film.bottom}`);
  assert.ok(seen.film.pic.h <= 460 && seen.film.pic.w <= seen.words && Math.abs(seen.film.pic.h / seen.film.pic.w - h / w) < .02, JSON.stringify(seen.film.pic));
  assert.match(seen.film.says, /^On the way there · 0:0\d$/);
  assert.ok(seen.quote.rule >= 2 && /^The key question/.test(seen.quote.words) && /Constant vs Linear Time, AlgoMonster/.test(seen.quote.from), JSON.stringify(seen.quote));
  assert.equal(seen.wide, 0, 'nothing wider than the words or taller than half a sheet');
  assert.deepEqual(seen.points, ['need a ctrl f to find', 'export by pdf should show :', 'Needs to be easier to open a text input under something']);
  assert.ok(seen.note, 'what was written on a picture is on it');
  // On the frame without its 150 lines of black above: 68 lines down of the 380 that are left, not 218 of 640.
  assert.ok(Math.abs(seen.moon - 68 / 380 * 100) < 1.5, `what was written on the film is where it was written: ${seen.moon}%`);
  assert.equal(seen.last, 'Sources');
  assert.deepEqual(o.errors, []);
});

test('printed, every sheet is the page’s colour from edge to edge, and no picture is cut in two', async () => {
  await sheet();
  const pdf = await paper.pdf({ printBackground: true, preferCSSPageSize: true }), pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  assert.ok(doc.numPages >= 3, `${doc.numPages} sheets`);
  let pictures = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), ops = await p.getOperatorList(), fill = ops.fnArray.indexOf(pdfjs.OPS.setFillRGBColor), path = ops.fnArray.indexOf(pdfjs.OPS.constructPath);
    assert.equal(ops.argsArray[fill][0], PAPER, `sheet ${n}`);
    assert.deepEqual(Object.values(ops.argsArray[path][2]).map(Math.round), [0, 0, 816, 1056], `the whole of sheet ${n}`);
    pictures += ops.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject).length;
  }
  // The card's, the post's, the film's frame, the mill, the two side by side: each drawn once, on one sheet.
  assert.equal(pictures, 6);
});

test('“on white” is chosen where the page leaves, kept, and takes the colour out of the web page and the paper alike', async () => {
  await page.evaluate(() => { if (!document.querySelector('.ways')) window.outline.desk.now.ways(); });
  const tone = page.locator('.ways .tone');
  assert.equal(await tone.textContent(), 'Web page and PDF: in the page’s colour');
  assert.equal(await tone.getAttribute('aria-checked'), 'true');
  await tone.click();
  assert.equal(await tone.textContent(), 'Web page and PDF: on white');
  assert.equal(await page.locator('.ways').count(), 1, 'the ways out stay, to be chosen from');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'leaves on white or in colour.png') });
  const html = await sheet();
  assert.doesNotMatch(html, /--paper:|--ink:/);
  assert.equal(await paper.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(255, 255, 255)');
  assert.ok(await paper.evaluate(() => { const [r, g, b] = getComputedStyle(document.body).color.match(/\d+/g).map(Number); return r + g + b < 200; }), 'dark letters on it');
  const got = page.waitForEvent('download');
  await leave(page, 'Web page');
  const file = join(o.dir, 'left.html'), { readFileSync } = await import('node:fs');
  await (await got).saveAs(file);
  const web = readFileSync(file, 'utf8');
  assert.doesNotMatch(web, /--paper:/); assert.match(web, /class="card"/);
  // In the web page the film plays: in the shape of its picture, the black it was packed in cut off at top and foot.
  const shown = await o.context.newPage();
  await shown.setViewportSize({ width: 420, height: 800 }); await shown.goto(`file://${file}`);
  await shown.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  const film = await shown.evaluate(() => { const v = document.querySelector('video'), r = v.getBoundingClientRect(); return { of: r.height / r.width, real: v.videoHeight / v.videoWidth, fit: getComputedStyle(v).objectFit, wide: r.width <= document.querySelector('main').clientWidth }; });
  await shown.close();
  assert.ok(Math.abs(film.real - 640 / 360) < .02 && Math.abs(film.of - 380 / 360) < .04 && film.fit === 'cover' && film.wide, JSON.stringify(film));
  // Kept on this computer: asked again after a reload, it is still on white; pressed again, the colour is back.
  await page.reload(); await page.waitForFunction(() => window.outline?.desk?.now);
  await page.evaluate(() => window.outline.desk.now.ways());
  assert.equal(await tone.textContent(), 'Web page and PDF: on white');
  await tone.click();
  assert.equal(await tone.textContent(), 'Web page and PDF: in the page’s colour');
  assert.match((await printed(o)).html, new RegExp(`--paper:\\s*${PAPER}`));
});
