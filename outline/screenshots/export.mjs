// Pictures of how an outline leaves: the one web page, and each sheet of the PDF the app makes of it.
//   node build.mjs && node screenshots/export.mjs <folder>
// The PDF is made by Electron from the very page the app prints, with the app's own settings for it (PRINT in core/send.ts);
// its sheets are made pictures by pdftoppm (poppler), which this needs.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { open } from '../test/browser.mjs';
import { outing, paint } from './sample.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, 'export'), PAPER = '#f99e45';

/** The ways out, and one of them pressed. */
export const leave = async (page, name) => { await page.evaluate(() => { if (!document.querySelector('.ways')) window.outline.desk.now.ways(); }); await page.locator('.ways button', { hasText: name }).first().click(); await page.locator('.ways').waitFor({ state: 'detached' }); };
/** The page that is printed when "PDF" is pressed: in a browser it is put in a frame to be printed; in the app the same address is made a PDF. */
export async function printed(o) {
  const { page } = o, asked = page.waitForRequest((r) => /\/out\/[^/]+\/.*\.html$/.test(new URL(r.url()).pathname));
  await leave(page, 'PDF');
  const url = (await asked).url();
  return { url, html: await page.evaluate(async (u) => (await fetch(u)).text(), url) };
}
/** A page made a PDF as the app does it (`answer('pdf')` in shell/main.ts): the same Electron, no scripts, the same settings. */
export function pdfOf(html, to) {
  const dir = join(to, '..'), from = join(dir, 'printed.html'), main = join(dir, 'print.cjs'), how = /export const PRINT = (\{[^}]+\})/.exec(readFileSync(join(import.meta.dirname, '..', 'core', 'send.ts'), 'utf8'))[1];
  writeFileSync(from, html);
  writeFileSync(main, `const { app, BrowserWindow } = require('electron'); const { writeFileSync } = require('fs');\napp.whenReady().then(async () => { const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } }); await w.loadFile(${JSON.stringify(from)}); writeFileSync(${JSON.stringify(to)}, await w.webContents.printToPDF(${how})); app.quit(); });\n`);
  const r = spawnSync('xvfb-run', ['-a', createRequire(import.meta.url)('electron'), '--no-sandbox', main], { encoding: 'utf8' });
  rmSync(main); rmSync(from);
  if (r.status) throw new Error(`no PDF: ${r.stderr}`);
}

if (import.meta.filename === process.argv[1]) {
  mkdirSync(out, { recursive: true });
  const o = await open({ width: 1180, height: 900, scale: 2 }), { page } = o;
  try {
    await page.evaluate((c) => window.outline.mem.setOwn({ paperOn: c }), PAPER);
    await outing(o, await paint(o.context));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('button', { hasText: 'Not now' }).click({ timeout: 3000 }).catch(() => {});
    await page.screenshot({ path: join(out, 'in-the-app.png'), fullPage: false });
    await page.evaluate(() => window.outline.desk.now.ways()); await page.locator('.ways .tone').waitFor(); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, 'ways-out.png'), clip: { x: 660, y: 0, width: 520, height: 420 } });

    for (const white of [false, true]) {
      const tag = white ? '-on-white' : '';
      await page.evaluate((w) => (w ? localStorage.setItem('out white', '1') : localStorage.removeItem('out white')), white);
      // The one web page.
      const got = page.waitForEvent('download');
      await leave(page, 'Web page');
      const file = join(out, `web-page${tag}.html`);
      await (await got).saveAs(file);
      if (!white) {
        const web = await o.context.newPage();
        await web.setViewportSize({ width: 1180, height: 900 }); await web.goto(`file://${file}`); await web.waitForTimeout(700);
        await web.screenshot({ path: join(out, 'web-page.png'), fullPage: true });
        await web.screenshot({ path: join(out, 'web-page-top.png') });
        await web.close();
      }
      // The PDF, and its sheets.
      const { html } = await printed(o), pdf = join(out, `outline${tag}.pdf`);
      pdfOf(html, pdf);
      const r = spawnSync('pdftoppm', ['-r', '192', '-png', pdf, join(out, `pdf${tag}-page`)], { encoding: 'utf8' });
      if (r.status || r.error) throw new Error(`pdftoppm: ${r.error ?? r.stderr}`);
    }
    if (o.errors.length) console.error(o.errors.join('\n'));
  } finally { await o.stop(); }
}
