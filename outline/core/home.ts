// Where things are: the shared folder the apps write to, and the small private folder of this computer.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { newId } from './bits.ts';
import { extensionsIn } from './extension.ts';

/** How it looks, as one kept it: put on again with one press. */
export interface Look {
  name: string; theme: string; mine: string; theirs: string;
  /** The colour one's own words, and what one reads, stand on: '#rrggbb', or none but the paper's. */
  paperOn: string; mineOn: string; theirsOn: string;
  solid: number; behind: string;
  /** Colours that drift slowly behind everything, where there is no paper: '#rrggbb' with commas between. Two are made into a whole run of them; more are taken as they are. */
  flow: string;
}
/** Something that floats over the other apps: which place or thing, and where. */
export interface Card { what: string; x: number; y: number; w: number; h: number; /** An item in the viewer, not by itself. */ view?: boolean }
/** What is this computer's alone: who it is, where its edge is, which colours. Never in the shared folder. */
export interface Own {
  who: string; home: string;
  /** This very folder of settings: copied to another computer, it is another one, and that one writes under a name of its own. */
  on: string;
  /** The edge: its side, how far along it, and a spot on the screen it is on, "x,y". Whether the names are there; and a sign in the menu bar, or the tray, that leads to all of it. */
  side: 'left' | 'right' | 'top' | 'bottom'; pinScale: number; along: number; spot: string; names: boolean; icon: boolean;
  /** The sheet: its width; whether it stays when one goes to another app, and grows faint there. */
  width: number; stay: boolean; faint: boolean;
  /** How tall the sheet is: 'fits', as what is on it; 'whole', as the screen; or as it was pulled, "top,height". */
  tall: string;
  /** Where the desk was, "x,y,w,h", and the cards that float. */
  desk: string; cards: Card[];
  /** Pressed in any app: the sheet, keep what was copied, a piece of the screen. */
  keys: { open: string; keep: string; snip: string };
  theme: string; dark: 'auto' | 'light' | 'dark'; search: string;
  /** The letters of one's own words and of what one reads, and how large. */
  mine: string; theirs: string; size: number;
  /** The colour one's own words, and what one reads, stand on: '#rrggbb', or none but the paper's. */
  paperOn: string; mineOn: string; theirsOn: string;
  /** Words turn near-black or near-white under the pointer. */
  turns: boolean;
  /** The bar for bold, italic and the rest is there while one writes, not only over selected words. */
  bar: boolean;
  /** Things shown as one line with their name, on this computer. */
  hid: string[];
  /** Films and moving pictures stand still until one opens them. */
  still: boolean;
  /** The looks one kept. */
  looks: Look[];
  /** How much paper there is behind the words, 1 to 0. Below 1 every word brings its own colour with it. */
  solid: number;
  /** A picture behind everything, where there is no paper: a thing of ours. */
  behind: string;
  /** Colours that drift slowly behind everything, where there is no paper: as in a look. */
  flow: string;
  /** Films play in PiP Player when it is on this computer. */
  player: boolean;
  /** Turned off for a while: other apps' files are not read and ours for them not written. */
  paused: boolean;
  /** The hub's folder, or 'none' where none is wanted; '' while it is looked for where it usually is. */
  hub: string;
  /** The outlines here and the hub's are the same ones. */
  shares: boolean;
  /** The extensions of a browser that may send here, by what the browser calls each. */
  extensions: string[];
  /** Pages from the web: 'ask' each time whether to keep a copy, 'always' keep one, 'never' (and never ask). */
  web: 'ask' | 'always' | 'never';
}
const FIRST: Own = { who: '', home: '', on: '', side: 'right', pinScale: 1, along: 0.5, spot: '', names: true, icon: true, width: 460, stay: false, faint: true, bar: true, hid: [], tall: 'fits', desk: '', cards: [], keys: { open: 'Control+Alt+O', keep: 'Control+Alt+K', snip: 'Control+Alt+S' }, theme: 'paper', dark: 'auto', mine: 'space-grotesk', theirs: 'newsreader', size: 16, paperOn: '', mineOn: '', theirsOn: '', turns: true, still: false, looks: [], solid: 1, behind: '', flow: '', search: 'https://www.google.com/search?q=', player: true, paused: false, hub: '', shares: true, extensions: [], web: 'ask' };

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
    const on = String(statSync(dir).ino), other = !!this.now.on && this.now.on !== on, fresh = other || !/^[a-z0-9-]{4,40}$/.test(this.now.who);
    if (fresh || this.now.on !== on) this.set({ on, ...(fresh ? { who: `${{ darwin: 'mac', win32: 'windows' }[process.platform as string] ?? 'linux'}-${newId().slice(0, 6)}` } : {}) });
  }
  private take(given: Partial<Own>): void {
    const now = this.now as unknown as Record<string, unknown>;
    for (const k of Object.keys(FIRST) as (keyof Own)[]) if (typeof given[k] === typeof FIRST[k]) now[k] = k === 'looks' ? looksIn(given[k]) : k === 'cards' ? cardsIn(given[k]) : k === 'keys' ? keysIn(given[k]) : k === 'extensions' ? extensionsIn(given[k]) : k.endsWith('On') ? colourIn(given[k]) : k === 'flow' ? flowIn(given[k]) : given[k];
    if (!['left','right','top','bottom'].includes(this.now.side)) this.now.side = 'right';
    this.now.pinScale = Math.max(1, Math.min(2, this.now.pinScale || 1));
    if (!['ask', 'always', 'never'].includes(this.now.web)) this.now.web = 'ask';
  }
  set(given: Partial<Own>): void {
    this.take(given);
    const at = join(this.dir, 'own.json');
    writeFileSync(`${at}.part`, JSON.stringify(this.now, null, 2), { mode: 0o600 });
    renameSync(`${at}.part`, at);
  }
}

const colourIn = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');
/** The colours of a flow: two to eight of them, or none. */
export const flowIn = (v: unknown): string => { const all = typeof v === 'string' ? v.split(',').map(colourIn) : []; return all.length >= 2 && all.length <= 8 && all.every(Boolean) ? all.join(',') : ''; };
const looksIn = (v: unknown): Look[] => (Array.isArray(v) ? v : []).filter((l) => l && typeof l === 'object').slice(0, 80).map((l: Partial<Look>) => ({
  name: String(l.name ?? '').slice(0, 60), theme: String(l.theme ?? 'paper').slice(0, 40), mine: String(l.mine ?? FIRST.mine).slice(0, 80), theirs: String(l.theirs ?? FIRST.theirs).slice(0, 80),
  paperOn: colourIn(l.paperOn), mineOn: colourIn(l.mineOn), theirsOn: colourIn(l.theirsOn), solid: typeof l.solid === 'number' ? l.solid : 1, behind: String(l.behind ?? '').slice(0, 60), flow: flowIn(l.flow),
}));

const cardsIn = (v: unknown): Card[] => (Array.isArray(v) ? v : []).filter((c) => c && /^[dltn]:[\w-]{8,40}$/.test(c.what) && [c.x, c.y, c.w, c.h].every(Number.isFinite)).slice(0, 60).map(({ what, x, y, w, h, view }) => ({ what, x, y, w, h, ...(view === true && what[0] === 't' ? { view: true } : {}) }));
const keysIn = (v: unknown): Own['keys'] => { const k = (v && typeof v === 'object' ? v : {}) as Partial<Own['keys']>, one = (x: unknown, or: string): string => (typeof x === 'string' && x.length < 60 ? x : or); return { open: one(k.open, FIRST.keys.open), keep: one(k.keep, FIRST.keys.keep), snip: one(k.snip, FIRST.keys.snip) }; };

/** A folder of this computer that something keeps the same on one's others. */
export interface Cloud { name: string; dir: string }
/** Those there are here. Only whether each is there is asked: what is in it is looked at when one chooses it, since a system may ask the person first. */
export function clouds(home = homedir()): Cloud[] {
  const out: Cloud[] = [], add = (name: string, ...at: string[]): void => { const dir = join(home, ...at); if (existsSync(dir) && !out.some((c) => c.name === name)) out.push({ name, dir }); };
  add('iCloud Drive', 'Library', 'Mobile Documents', 'com~apple~CloudDocs'); add('iCloud Drive', 'iCloudDrive');
  const stored = join(home, 'Library', 'CloudStorage'); let names: string[] = [];
  try { names = readdirSync(stored); } catch { /* none, or not a Mac */ }
  for (const n of names) { const of = /^(Dropbox|OneDrive|Box|GoogleDrive|ProtonDrive|pCloud)/.exec(n)?.[1]; if (of) add(of.replace(/(\w)Drive$/, '$1 Drive').replace('One Drive', 'OneDrive'), 'Library', 'CloudStorage', n, ...(of === 'GoogleDrive' ? ['My Drive'] : [])); }
  add('Dropbox', 'Dropbox'); add('OneDrive', 'OneDrive'); add('Google Drive', 'Google Drive'); add('Google Drive', 'My Drive'); add('Nextcloud', 'Nextcloud'); add('Syncthing', 'Sync');
  return out;
}
/** The cloud a folder is in, by its name. */
export const cloudOf = (dir: string, all = clouds()): string => all.find((c) => dir === c.dir || dir.startsWith(c.dir + sep))?.name ?? '';
/** A path as people write it, and back. */
export const tilde = (dir: string, home = homedir()): string => { const c = clouds(home).find((x) => dir === x.dir || dir.startsWith(x.dir + sep)); return c ? `${c.name}${dir.slice(c.dir.length)}` : dir === home || dir.startsWith(home + sep) ? `~${dir.slice(home.length)}` : dir; };
export const untilde = (said: string, home = homedir()): string => { const s = said.trim().replace(/^file:\/\//, '').replace(/^(["'])(.*)\1$/, '$2'), c = clouds(home).find((x) => s === x.name || s.startsWith(`${x.name}/`)); return c ? join(c.dir, s.slice(c.name.length)) : s.replace(/^~(?=$|[\\/])/, home); };

const isWorkspace = (dir: string): boolean => isHub(dir) || existsSync(join(dir, 'Shared'));
/** The hub keeps its documents there. */
export const isHub = (dir: string): boolean => ['hub.json', 'FRONTPAGE.md', '.hub.tags.json'].some((n) => existsSync(join(dir, n)));
/** The hub's workspace this folder is in, when it is in one. */
export const workspaceOf = (home: string): string | null => { const shared = dirname(home), at = dirname(shared); return basename(shared) === 'Shared' && isWorkspace(at) ? at : null; };

/**
 * The folder the apps share: the one that was chosen, else the one the first Outline used, else the hub's when it is on
 * this computer, else a new one.
 */
export function findHome(own: Own, env = process.env, beside = BESIDE): string {
  if (env.OUTLINE_HOME) return resolve(env.OUTLINE_HOME);
  return own.home || join(usual(env, beside) ?? homedir(), 'Shared', 'Outline');
}
/** What is beside this program, where it was cloned. */
const BESIDE = resolve(import.meta.dirname, '..', '..', '..');
/** The first Outline's folder: what it remembers is there. */
export const firstHome = (env = process.env): string => env.GROUNDFLOOR_HOME ?? join(homedir(), '.groundfloor');
/** Where the hub is, by what the first Outline knew, or by where it was cloned. */
function usual(env: NodeJS.ProcessEnv, beside: string): string | null {
  try { const at = folderIn(JSON.parse(readFileSync(join(firstHome(env), 'state.json'), 'utf8')), 0); if (at) return at; } catch { /* never used */ }
  const hub = join(beside, 'cs-learning', 'data');
  return isWorkspace(hub) ? hub : null;
}
/**
 * The hub's folder, for its documents: the one that was chosen, else the one Outline's own folder is in, else where it
 * usually is. '' when there is none on this computer. With a folder of Outline's given at the start nothing is looked for.
 */
export function findHub(own: Own, home: string, env = process.env, beside = BESIDE): string {
  if (env.OUTLINE_HUB !== undefined) return env.OUTLINE_HUB && resolve(env.OUTLINE_HUB);
  if (own.hub) return own.hub === 'none' ? '' : own.hub;
  const at = [workspaceOf(home), ...(env.OUTLINE_HOME ? [] : [usual(env, beside)])];
  return at.find((d) => d && isHub(d)) ?? '';
}
function folderIn(v: unknown, deep: number): string | null {
  if (!v || typeof v !== 'object' || deep > 4) return null;
  const at = (v as Record<string, unknown>).folder;
  if (typeof at === 'string' && isWorkspace(at)) return at;
  for (const x of Object.values(v)) { const found = folderIn(x, deep + 1); if (found) return found; }
  return null;
}
