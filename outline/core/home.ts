// Where things are: the shared folder the apps write to, and the small private folder of this computer.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { newId } from './bits.ts';

/** What is this computer's alone: who it is, where its edge is, which colours. Never in the shared folder. */
export interface Own {
  who: string; home: string;
  side: 'left' | 'right'; along: number; width: number; stay: boolean;
  theme: string; dark: 'auto' | 'light' | 'dark'; search: string;
  /** The letters of one's own words and of what one reads, and how large. */
  mine: string; theirs: string; size: number;
  /** How much paper there is behind the words, 1 to 0. Below 1 every word brings its own colour with it. */
  solid: number;
  /** A picture behind everything, where there is no paper: a thing of ours. */
  behind: string;
  /** Films play in PiP Player when it is on this computer. */
  player: boolean;
  /** Turned off for a while: other apps' files are not read and ours for them not written. */
  paused: boolean;
}
const FIRST: Own = { who: '', home: '', side: 'right', along: 0.5, width: 460, stay: false, theme: 'paper', dark: 'auto', mine: 'space-grotesk', theirs: 'newsreader', size: 16, solid: 1, behind: '', search: 'https://www.google.com/search?q=', player: true, paused: false };

export function ownDir(env = process.env): string {
  if (env.OUTLINE_OWN) return resolve(env.OUTLINE_OWN);
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Outline');
  if (process.platform === 'win32') return join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Outline');
  return join(env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'outline');
}

export class Settings {
  readonly dir: string;
  readonly now: Own;
  constructor(dir = ownDir()) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    let had: Partial<Own> = {};
    try { had = JSON.parse(readFileSync(join(dir, 'own.json'), 'utf8')); } catch { /* the first time */ }
    this.now = { ...FIRST };
    this.take(had);
    if (!/^[a-z0-9-]{4,40}$/.test(this.now.who)) this.set({ who: `${{ darwin: 'mac', win32: 'windows' }[process.platform as string] ?? 'linux'}-${newId().slice(0, 6)}` });
  }
  private take(given: Partial<Own>): void { for (const k of Object.keys(FIRST) as (keyof Own)[]) if (typeof given[k] === typeof FIRST[k]) (this.now as unknown as Record<string, unknown>)[k] = given[k]; }
  set(given: Partial<Own>): void {
    this.take(given);
    const at = join(this.dir, 'own.json');
    writeFileSync(`${at}.part`, JSON.stringify(this.now, null, 2), { mode: 0o600 });
    renameSync(`${at}.part`, at);
  }
}

const isWorkspace = (dir: string): boolean => ['hub.json', 'FRONTPAGE.md', 'Shared'].some((n) => existsSync(join(dir, n)));
/** The hub's workspace this folder is in, when it is in one. */
export const workspaceOf = (home: string): string | null => { const shared = dirname(home), at = dirname(shared); return basename(shared) === 'Shared' && isWorkspace(at) ? at : null; };

/**
 * The folder the apps share: the one that was chosen, else the one the first Outline used, else the hub's when it is on
 * this computer, else a new one.
 */
export function findHome(own: Own, env = process.env, beside = resolve(import.meta.dirname, '..', '..', '..')): string {
  if (env.OUTLINE_HOME) return resolve(env.OUTLINE_HOME);
  if (own.home) return own.home;
  const old = env.GROUNDFLOOR_HOME ?? join(homedir(), '.groundfloor');
  try { const at = folderIn(JSON.parse(readFileSync(join(old, 'state.json'), 'utf8')), 0); if (at) return join(at, 'Shared', 'Outline'); } catch { /* never used */ }
  const hub = join(beside, 'cs-learning', 'data');
  return isWorkspace(hub) ? join(hub, 'Shared', 'Outline') : join(homedir(), 'Shared', 'Outline');
}
function folderIn(v: unknown, deep: number): string | null {
  if (!v || typeof v !== 'object' || deep > 4) return null;
  const at = (v as Record<string, unknown>).folder;
  if (typeof at === 'string' && isWorkspace(at)) return at;
  for (const x of Object.values(v)) { const found = folderIn(x, deep + 1); if (found) return found; }
  return null;
}
