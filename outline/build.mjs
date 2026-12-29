// Puts the window together: what is in ui/ into dist/, with the typefaces and the PDF reader's files.
import { build } from 'esbuild';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { FACES } from './ui/faces.ts';

// It is made to one side and put in its place when all of it is there: a build that fails leaves the one that works, and two
// that are started at once don't get in each other's way.
const here = import.meta.dirname, at = (...p) => join(here, ...p), dist = at('node_modules', '.cache', `outline-${process.pid}`);
process.on('exit', () => { for (const d of [dist, `${dist}-old`]) rmSync(d, { recursive: true, force: true }); });
mkdirSync(join(dist, 'fonts', 'pdf'), { recursive: true });
const t = performance.now();
await build({ entryPoints: { app: at('ui/main.ts') }, outdir: dist, bundle: true, splitting: true, format: 'esm', target: 'chrome130', minify: true, legalComments: 'none', logLevel: 'warning' });
await build({ entryPoints: { app: at('ui/app.css') }, outdir: dist, bundle: true, minify: true, external: ['/fonts/*'], logLevel: 'warning' });
cpSync(at('ui/index.html'), join(dist, 'index.html'));
// The typefaces: only the files for the letters of western Europe, each with the same height above and below its line.
for (const f of FACES) {
  const from = at('node_modules', f.files === 'each' ? '@fontsource' : '@fontsource-variable', f.id), weights = f.files === 'each' ? ['400', '700'] : [/font-weight: (\d+ \d+)/.exec(readFileSync(join(from, 'index.css'), 'utf8'))[1]];
  for (const weight of weights) for (const style of f.upright ? ['normal'] : ['normal', 'italic']) {
    const file = `${f.id}-latin-${f.files === 'each' ? weight : f.files}-${style}.woff2`;
    cpSync(join(from, 'files', file), join(dist, 'fonts', file));
    appendFileSync(join(dist, 'app.css'), `@font-face{font-family:"o-${f.id}";src:url(/fonts/${file}) format("woff2");font-weight:${weight};font-style:${style};font-display:block;size-adjust:${f.by * 100}%;ascent-override:${(93 / f.by).toFixed(2)}%;descent-override:${(27 / f.by).toFixed(2)}%;line-gap-override:0%}`);
  }
}
cpSync(at('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(dist, 'pdf.worker.js'));
cpSync(at('node_modules/pdfjs-dist/cmaps'), join(dist, 'cmaps'), { recursive: true });
cpSync(at('node_modules/pdfjs-dist/standard_fonts'), join(dist, 'fonts', 'pdf'), { recursive: true });
if (existsSync(at('shell/main.ts'))) for (const name of ['main', 'preload']) await build({ entryPoints: { [name === 'main' ? 'shell' : name]: at(`shell/${name}.ts`) }, outdir: dist, outExtension: { '.js': '.cjs' }, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], define: { 'import.meta.dirname': '__dirname' }, logLevel: 'warning' });
try { renameSync(at('dist'), `${dist}-old`); } catch { /* there was none, or another has just taken it away */ }
try { renameSync(dist, at('dist')); } catch (e) { if (!existsSync(at('dist', 'app.js'))) throw e; }   // another was put there in the meantime: it is the same
console.log(`built in ${Math.round(performance.now() - t)} ms`);
