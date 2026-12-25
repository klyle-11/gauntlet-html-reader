// Puts the window together: what is in ui/ into dist/, with the typefaces and the PDF reader's files.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname, dist = join(here, 'dist'), at = (...p) => join(here, ...p);
rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'fonts', 'pdf'), { recursive: true });
const t = performance.now();
await build({ entryPoints: { app: at('ui/main.ts') }, outdir: dist, bundle: true, splitting: true, format: 'esm', target: 'chrome130', minify: true, legalComments: 'none', logLevel: 'warning' });
await build({ entryPoints: { app: at('ui/app.css') }, outdir: dist, bundle: true, minify: true, external: ['/fonts/*'], logLevel: 'warning' });
cpSync(at('ui/index.html'), join(dist, 'index.html'));
for (const [font, name] of [['space-grotesk/files/space-grotesk-latin-wght-normal', 'own'], ['newsreader/files/newsreader-latin-wght-normal', 'theirs'], ['newsreader/files/newsreader-latin-wght-italic', 'theirs-italic']]) cpSync(at(`node_modules/@fontsource-variable/${font}.woff2`), join(dist, 'fonts', `${name}.woff2`));
cpSync(at('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(dist, 'pdf.worker.js'));
cpSync(at('node_modules/pdfjs-dist/cmaps'), join(dist, 'cmaps'), { recursive: true });
cpSync(at('node_modules/pdfjs-dist/standard_fonts'), join(dist, 'fonts', 'pdf'), { recursive: true });
if (existsSync(at('shell/main.ts'))) for (const name of ['main', 'preload']) await build({ entryPoints: { [name === 'main' ? 'shell' : name]: at(`shell/${name}.ts`) }, outdir: dist, outExtension: { '.js': '.cjs' }, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], define: { 'import.meta.dirname': '__dirname' }, logLevel: 'warning' });
console.log(`built in ${Math.round(performance.now() - t)} ms`);
