// An extension of a browser that the person at this computer let in. A browser starts a small program for it (relay.ts),
// and only for the extensions that are named in a file it finds in a folder of its own: Outline writes that file, when the
// first one is let in, and takes it away with the last. Nothing is written for a browser that is not on this computer.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { placesOf } from './answers.ts';
import type { More } from './api.ts';
import { extensionIn, HOST, isFox, LEFT, MENU, nameOnWire } from './extension.ts';
import type { Outline } from './outline.ts';
import { wireDir } from './wire.ts';

/** A browser, and the folder in which it looks for such programs. `fox`: it names its extensions as Firefox does. */
interface Browser { name: string; dir: string; fox?: boolean }

const MAC = { 'Google Chrome': ['Google/Chrome', 'Google/Chrome Beta', 'Google/Chrome Dev', 'Google/Chrome Canary', 'Google/ChromeForTesting'], Chromium: ['Chromium'], Edge: ['Microsoft Edge', 'Microsoft Edge Beta', 'Microsoft Edge Dev', 'Microsoft Edge Canary'], Brave: ['BraveSoftware/Brave-Browser', 'BraveSoftware/Brave-Browser-Beta', 'BraveSoftware/Brave-Browser-Nightly'], Vivaldi: ['Vivaldi'], Arc: ['Arc/User Data'], Orion: ['Orion'] };
const LINUX = { 'Google Chrome': ['google-chrome', 'google-chrome-beta', 'google-chrome-unstable', 'google-chrome-for-testing'], Chromium: ['chromium'], Edge: ['microsoft-edge', 'microsoft-edge-beta', 'microsoft-edge-dev'], Brave: ['BraveSoftware/Brave-Browser', 'BraveSoftware/Brave-Browser-Beta', 'BraveSoftware/Brave-Browser-Nightly'], Vivaldi: ['vivaldi'] };
/** Those there are here. */
export function browsers(home = homedir(), system: string = process.platform, env = process.env): Browser[] {
  if (system === 'win32') return [];
  const mac = system === 'darwin', at = mac ? join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || join(home, '.config');
  const all = Object.entries(mac ? MAC : LINUX).flatMap(([name, dirs]) => dirs.map((d) => ({ name, in: join(at, d), dir: join(at, d, 'NativeMessagingHosts') })));
  return [...all, { name: 'Firefox', in: mac ? join(at, 'Firefox') : join(home, '.mozilla', 'firefox'), dir: mac ? join(at, 'Mozilla', 'NativeMessagingHosts') : join(home, '.mozilla', 'native-messaging-hosts'), fox: true }].filter((b) => existsSync(b.in)).map(({ in: _, ...b }) => b);
}
/** Where Windows has it written down which file to read, for each kind of browser. */
const KEYS: [key: string, fox: boolean][] = [['Google\\Chrome', false], ['Chromium', false], ['Microsoft\\Edge', false], ['Mozilla', true]];

/** What the program a browser starts said when it could not go on, the last time it was started: a browser shows that to nobody. It lies beside the program. */
export const SAID = 'said.txt';
/**
 * The program a browser starts. It can be told nothing but who asks, so where everything is stands in it. What it says
 * when something is wrong (Outline was moved, the system lets the browser read nothing there) is kept in a file beside
 * it, each time anew, for the settings to show.
 */
export function starter(start: string, own: string, env = process.env, system: string = process.platform, run = process.execPath): string {
  const set = Object.entries({ ELECTRON_RUN_AS_NODE: process.versions.electron ? '1' : '', OUTLINE_OWN: own, WIRE_DIR: wireDir(env), OUTLINE_HOME: env.OUTLINE_HOME ?? '', OUTLINE_HUB: env.OUTLINE_HUB ?? '' }).filter(([, v]) => v);
  if (system === 'win32') { const said = (s: string): string => s.replaceAll('%', '%%'); return ['@echo off', ...set.map(([k, v]) => `set "${k}=${said(v)}"`), `"${said(run)}" "${said(start)}" browser %* 2>"${said(`${own}\\browser\\${SAID}`)}"`, ''].join('\r\n'); }
  const said = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
  return ['#!/bin/sh', '# A browser starts this for an extension that was let in, in Outline’s settings.', ...set.map(([k, v]) => `export ${k}=${said(v)}`), `exec ${said(run)} ${said(start)} browser "$@" 2>${said(join(own, 'browser', SAID))}`, ''].join('\n');
}
const manifest = (path: string, ids: string[], fox: boolean, both = false): string => JSON.stringify({ name: HOST, description: 'Outline: what an extension sends goes to it on this computer', path, type: 'stdio', ...(!fox || both ? { allowed_origins: ids.filter((id) => !isFox(id)).map((id) => `chrome-extension://${id}/`) } : {}), ...(fox || both ? { allowed_extensions: ids.filter(isFox) } : {}) }, null, 2);

/** Written whole, and only when it says something else than it did. */
async function write(at: string, text: string): Promise<void> {
  if (existsSync(at) && readFileSync(at, 'utf8') === text) return;
  await writeFile(`${at}.part`, text, { mode: 0o600 });
  await rename(`${at}.part`, at);
}
/**
 * Every browser that is here told who was let in, or that nobody is. `start`: Outline's own start.mjs. Answers which
 * browsers were told, and which could not be and why: a folder of one browser that cannot be written in (another program
 * made it, as someone else) does not keep the others from being told.
 */
export async function tellBrowsers(ids: string[], start: string, own: string, { home = homedir(), system = process.platform as string, env = process.env } = {}): Promise<{ told: string[]; failed: string[] }> {
  const dir = join(own, 'browser'), windows = system === 'win32', path = join(dir, windows ? 'outline.bat' : 'outline'), told: string[] = [], failed: string[] = [];
  if (ids.length) { await mkdir(dir, { recursive: true, mode: 0o700 }); await write(path, starter(start, own, env, system)); await chmod(path, 0o700); }
  for (const b of browsers(home, system, env)) {
    const at = join(b.dir, `${HOST}.json`), any = b.name === 'Orion' ? ids : ids.filter((id) => isFox(id) === !!b.fox);
    try {
      if (any.length) { await mkdir(b.dir, { recursive: true }); await write(at, manifest(path, any, !!b.fox, b.name === 'Orion')); told.push(b.name); } else await rm(at, { force: true });
    } catch (e) { failed.push(`${b.name} could not be told: ${e instanceof Error ? e.message : String(e)}`); }
  }
  if (windows) for (const [key, fox] of KEYS) {
    const any = ids.filter((id) => isFox(id) === fox), at = join(dir, `${HOST}${fox ? '.firefox' : ''}.json`), where = `HKCU\\Software\\${key}\\NativeMessagingHosts\\${HOST}`;
    if (any.length) await write(at, manifest(path, any, fox));
    await new Promise<void>((done) => { execFile('reg', any.length ? ['add', where, '/ve', '/t', 'REG_SZ', '/d', at, '/f'] : ['delete', where, '/f'], { windowsHide: true }, () => done()); });
    if (any.length && !told.includes('the browsers here')) told.push('the browsers here');
  }
  if (!ids.length) await rm(dir, { recursive: true, force: true });
  return { told: [...new Set(told)], failed: [...new Set(failed)] };
}

/**
 * What the settings show: who was let in, by the name each gives itself, and in which browsers. An extension says its name
 * on the line when it first has it, so one with a name has connected, from one browser or another, at some time. `said`:
 * what the program a browser starts said the last time, when it could not go on.
 */
export interface LetIn { all: { id: string; name: string }[]; browsers: string[]; failed: string; said: string }
/** Asked by the window: who was let in, whether something is the id of one, and to let one in or out. `start`: Outline's own start.mjs, for a browser to start it by. */
export function extensions(o: Outline, start: string, how: Parameters<typeof tellBrowsers>[3] = {}): More {
  const { settings } = o, menu = join(settings.dir, MENU), card = (id: string): string => join(wireDir(), `${nameOnWire(id)}.json`), any = (): boolean => settings.now.extensions.length > 0;
  let failed = '', told: string[] = [], last: Promise<unknown> = Promise.resolve(), soon: NodeJS.Timeout | null = null;
  const tell = (): Promise<unknown> => (last = last.then(async () => { try { const now = await tellBrowsers(settings.now.extensions, start, settings.dir, how); told = now.told; failed = now.failed.join(' '); } catch (e) { failed = e instanceof Error ? e.message : String(e); } }));
  // Another browser may be here since, or Outline may have been moved. With nobody let in there is nothing to be told.
  if (any()) void tell();
  // What there is to choose from lies there while someone is let in, for when Outline is closed.
  const leave = (): void => { if (any()) try { writeFileSync(`${menu}.part`, JSON.stringify({ places: placesOf(o, 2000) }), { mode: 0o600 }); renameSync(`${menu}.part`, menu); } catch { /* it is asked again when Outline is open */ } };
  const off = o.store.on(({ rows }) => { if (any() && rows.some(([, kind]) => kind !== 'thing')) soon ??= setTimeout(() => { soon = null; void o.offers().then(leave); }, 30_000).unref(); });
  o.closing.push(() => { off(); if (soon) clearTimeout(soon); leave(); });
  const name = (id: string): string => { try { return String((JSON.parse(readFileSync(card(id), 'utf8')) as { name?: string }).name ?? ''); } catch { return ''; } };
  const said = (): string => { try { return any() ? readFileSync(join(settings.dir, 'browser', SAID), 'utf8').trim().slice(0, 600) : ''; } catch { return ''; } };
  const now = (): LetIn => ({ all: settings.now.extensions.map((id) => ({ id, name: name(id) })), browsers: told, failed, said: said() });
  return async (path, req) => {
    if (path !== '/api/extensions') return null;
    if (req.method === 'POST') {
      const { id: said, on } = await req.json() as { id?: string; on?: boolean }, id = extensionIn(said);
      if (!id) return Response.json({ error: 'That is not the id of an extension. A browser shows it where its extensions are: 32 letters, or, in Firefox, a name with an @ in it.' }, { status: 400 });
      if (on === undefined) return Response.json({ is: id });
      settings.set({ extensions: [...settings.now.extensions.filter((x) => x !== id), ...(on ? [id] : [])] });
      if (!on) rmSync(card(id), { force: true });
      if (any()) leave(); else for (const x of [MENU, LEFT]) rmSync(join(settings.dir, x), { recursive: true, force: true });
      await tell();
    }
    await last;
    return Response.json(now(), { headers: { 'cache-control': 'no-store' } });
  };
}
