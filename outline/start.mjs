#!/usr/bin/env node
// Starts Outline: builds the window if it was changed, then opens the app, or a browser's page with --browser. With a word,
// as in `outline put buy milk`, it asks the one that is open: `outline help` says what it can be asked.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname, at = (...p) => join(here, ...p), [first = '', ...rest] = process.argv.slice(2);
if (first === 'browser') {
  // A browser starts it so, for an extension that was let in.
  await (await import('./core/relay.ts')).relay(rest);
} else if (first && !first.startsWith('-') || first === '--help' || first === '-h') {
  const { terminal } = await import('./core/terminal.ts');
  process.exitCode = await terminal(first.replace(/^-+h(elp)?$/, 'help'), rest);
} else {
  if (!existsSync(at('node_modules'))) await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-fund', '--no-audit']);
  if (!existsSync(at('dist', 'app.js')) || Math.max(newest(at('ui')), newest(at('core')), existsSync(at('shell')) ? newest(at('shell')) : 0) > statSync(at('dist', 'app.js')).mtimeMs) await run(process.execPath, [at('build.mjs')]);
  if (process.argv.includes('--browser')) await inBrowser();
  else {
    const { default: electron } = await import('electron');
    spawn(electron, [here, ...process.argv.slice(2)], { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 0));
  }
}

async function inBrowser() {
  const { Outline } = await import('./core/outline.ts'), { Settings, findHome, findHub } = await import('./core/home.ts'), { api } = await import('./core/api.ts'), { serve } = await import('./core/serve.ts'), { where } = await import('./core/where.ts'), { connect } = await import('./core/answers.ts'), { extensions } = await import('./core/browsers.ts');
  const settings = new Settings();
  let o, handle;
  const open = () => { const home = findHome(settings.now); o = new Outline(home, settings, 'browser', false, findHub(settings.now, home)).follow(); handle = api(o, at('dist'), [where(o, () => { o.close(); open(); }), connect(o), extensions(o, at('start.mjs'))]); };
  open();
  const { url } = await serve((req) => handle(req), Number(process.env.PORT) || 0);
  console.log(url);
  process.on('SIGINT', () => { o.close(); process.exit(); }); process.on('SIGTERM', () => { o.close(); process.exit(); });
}
function newest(dir) { return Math.max(...readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => statSync(join(f.parentPath, f.name)).mtimeMs)); }
function run(what, args) { return new Promise((done, fail) => spawn(what, args, { cwd: here, stdio: 'inherit', shell: process.platform === 'win32' }).on('exit', (code) => (code ? fail(new Error(`${what} stopped with ${code}`)) : done()))); }
