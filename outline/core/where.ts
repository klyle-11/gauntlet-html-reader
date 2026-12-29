// Where it is all kept, who else writes there, and taking it to another folder: one a cloud drive keeps the same on one's
// other computers, or any other. All of it is copied, and nothing is taken from where it was. Where there is an Outline
// already the two become one: each brings its own logs, and a log is only ever added to.
import { constants, existsSync, statSync } from 'node:fs';
import { appendFile, copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { tellWindows, type More } from './api.ts';
import { markOf } from './files.ts';
import { cloudOf, clouds, findHub, isHub, tilde, untilde } from './home.ts';
import type { Outline } from './outline.ts';
import type { Sender } from './sent.ts';
import type { Writer } from './store.ts';

/** What the window shows of it. */
export interface Kept {
  /** The folder as people write it, the whole path, and the cloud it is in. */
  home: string; path: string; cloud: string;
  /** It was said when Outline was started, and is not to be changed here. */
  fixed: boolean;
  writers: Writer[]; now: number;
  /** Logs on their way from a cloud, and changes from a clock that is far ahead. */
  awaited: { logs: number; early: number };
  failed: string;
  to: { name: string; dir: string }[];
  /** Whether each page is a text too, where those are, and why one could not be read or written. */
  pages: { on: boolean; home: string; failed: string };
  /** Why something that was put into the folder In could not be taken in. */
  left: string;
  /** Who sends by a list in the folder, an extension of a browser above all; the folder to give one that asks; and why the menu for it could not be written. */
  sent: { from: Sender[]; path: string; ready: boolean; failed: string };
  /** The CS Learning hub's folder, when it is on this computer, and how many documents were found in it; `none`: it was said that none is wanted. */
  hub: { home: string; size: number; none: boolean; fixed: boolean; failed: string };
  /**
   * Whether the outlines here and the hub's are the same ones: `there` is where they meet, '' where there is no such folder; how many they are, and what of them could not be brought to the other side.
   * And the notes on its documents: how many are in the hub, wait for it, or are on a document it does not have; `lost`: taken away there, so many at once that someone is asked first.
   * `over`: how many of them were written in another Outline; `nowhere`: and how many there are of its that did not come, for their document is not known.
   */
  shared: { on: boolean; there: string; size: number; failed: string; notes: { there: number; waits: number; away: number; lost: number; over: number; nowhere: number } };
  /** What was written in the first Outline and is in its own file only: how much, and what became of it when it was asked for. */
  first: { waits: number; came: { on: number; in: string[] } | null };
}
export function kept(o: Outline): Kept {
  const all = clouds(), cloud = cloudOf(o.home, all), path = o.sent.gives;
  let ready = false;
  try { ready = !!statSync(path, { throwIfNoEntry: false })?.isDirectory(); } catch { /* show the error if asked to create it */ }
  return { home: tilde(o.home), path: o.home, cloud, fixed: !!process.env.OUTLINE_HOME, writers: o.store.writers(), now: Date.now(), awaited: o.store.awaited, failed: o.store.failed, to: all.filter((c) => c.name !== cloud).map(({ name, dir }) => ({ name, dir })), pages: { on: o.pages.on, home: tilde(o.pages.dir), failed: o.pages.failed }, left: o.in.failed, sent: { from: o.sent.senders, path, ready, failed: o.sent.failed }, hub: { home: o.hub.on ? tilde(o.hub.dir) : '', size: o.hub.size, none: o.settings.now.hub === 'none', fixed: process.env.OUTLINE_HUB !== undefined, failed: o.hub.failed }, shared: { on: o.settings.now.shares, there: o.sent.shared.there ? tilde(o.sent.shared.there) : '', size: o.sent.shared.size, failed: o.sent.shared.failed || o.sent.notes.failed, notes: o.sent.notes.counts }, first: { waits: o.first.waits, came: o.first.came } };
}

/** An Outline is kept there. */
const ours = async (dir: string): Promise<boolean> => (await readdir(join(dir, 'log')).catch(() => [])).some((n) => n.endsWith('.jsonl'));
/** The folder itself, when it is one of ours, or an empty one made for it; else one in it. */
export async function placeIn(dir: string, all = clouds()): Promise<{ dir: string; there: boolean }> {
  if (await ours(dir)) return { dir, there: true };
  const empty = !(await readdir(dir).catch(() => [])).some((n) => n !== '.DS_Store' && n !== 'desktop.ini'), at = !all.some((c) => c.dir === dir) && (empty || /outline/i.test(basename(dir))) ? dir : join(dir, 'Outline');
  return { dir: at, there: await ours(at) };
}

const apart = (to: string, from: string): string => (to === from ? 'It is kept there already.' : 'One of the two folders is inside the other.');
const inside = (dir: string, of: string): boolean => dir === of || dir.startsWith(of + sep);
/** The names it could have there, one after another: its own, then with a number. */
function *names(at: string): Generator<string> { const end = extname(at), stem = at.slice(0, at.length - end.length); yield at; for (let n = 2; ; n++) yield `${stem} ${n}${end}`; }
const same = async (a: string, b: string): Promise<boolean> => (await stat(a)).size === (await stat(b)).size && (await markOf(a)).hash === (await markOf(b)).hash;
/** Copied to one side and then put in its place, so that what a cloud finds there is whole. A disk that can clone takes no time for it. */
async function copy(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  const part = `${to}.part`;
  try { await copyFile(from, part, constants.COPYFILE_FICLONE); await rename(part, to); } finally { await rm(part, { force: true }); }
}

/** The things of one folder brought to another. Those whose name another has there already get a new one: which, it says. `other`: what it said before, when this is the second time. */
export async function bringThings(from: string, to: string, told: (done: number, of: number) => void = () => {}, other = new Map<string, string>()): Promise<Map<string, string>> {
  const all: string[] = [];
  for (const part of ['Things', '.small', 'In']) for (const f of await readdir(join(from, part), { recursive: true, withFileTypes: true }).catch(() => [])) if (f.isFile() && !f.name.endsWith('.part')) all.push(relative(from, join(f.parentPath, f.name)));
  let done = 0;
  for (const name of all) {
    const at = join(from, name), own = name.split(sep).join('/');
    if (other.has(own)) continue;
    for (const there of names(join(to, name))) {
      if (!existsSync(there)) await copy(at, there); else if (name.startsWith('Things') && !await same(at, there)) continue;
      if (there !== join(to, name)) other.set(own, relative(to, there).split(sep).join('/'));
      break;
    }
    if (++done % 20 === 0 || done === all.length) told(done, all.length);
  }
  return other;
}
/** The logs. Of one that is in both, the longer stays when it only goes on where the other ends; else both do. */
export async function bringLogs(from: string, to: string): Promise<void> {
  await mkdir(join(to, 'log'), { recursive: true });
  for (const name of await readdir(join(from, 'log')).catch(() => [])) {
    if (!/\.jsonl?$/.test(name)) continue;
    const at = join(from, 'log', name), own = await readFile(at);
    for (const there of names(join(to, 'log', name))) {
      const had = await readFile(there).catch(() => null);
      if (had && (name.endsWith('.json') || had.subarray(0, own.length).equals(own))) break;                 // all of it is there
      if (!had || own.subarray(0, had.length).equals(had)) { await copy(at, there); break; }                 // it is not, or goes on from there
    }
  }
}

/** All of it to another folder. After this Outline is opened there: `again` does that. */
export async function take(o: Outline, to: string, told: (done: number, of: number) => void = () => {}): Promise<void> {
  const from = o.home;
  if (inside(to, from) || inside(from, to)) throw new Error(apart(to, from));
  await mkdir(to, { recursive: true });
  const test = join(to, `.${o.store.clock.who}.test`);
  await writeFile(test, ''); await rm(test, { force: true });
  // What is large first, while one goes on writing; then what came meanwhile; the logs last, so that who reads there of a thing finds it.
  const other = await bringThings(from, to, told);
  await bringThings(from, to, undefined, other);
  await o.store.flush();
  if (o.store.failed) throw new Error(o.store.failed);
  await bringLogs(from, to);
  const rows = [...o.store.things.values()].flatMap((t) => { const file = other.get(t.file); return file ? [`${JSON.stringify([o.store.clock.stamp(), 'thing', t.id, { file }])}\n`] : []; });
  if (rows.length) await appendFile(join(to, 'log', basename(o.store.own)), `\n${rows.join('')}`);
}

const json = (v: unknown, status = 200): Response => Response.json(v, { status, headers: { 'cache-control': 'no-store' } });
/** Asked by the window. `again`: Outline is opened once more, in the folder its settings name now. */
export function where(o: Outline, again: () => void): More {
  let busy = false;
  return async (path, req) => {
    // The pages as texts: written, or taken away again.
    if (path === '/api/pages' && req.method === 'POST') { await o.pages.turn(!!(await req.json() as { on?: boolean }).on); return json(kept(o)); }
    // Only prepare the folder shown in settings. Never create a missing parent
    // (for instance when the hub lives on a drive that is not mounted).
    if (path === '/api/browser-folder' && req.method === 'POST') {
      const dir = o.sent.gives;
      if ((await req.json() as { path?: string }).path !== dir) return json({ error: 'The folder changed. Check the new path and try again.' }, 409);
      try {
        if (!existsSync(dir)) await mkdir(dir, { mode: 0o700 });
        if (!(await stat(dir)).isDirectory()) throw new Error('A file already uses that name.');
        o.sent.again();
        return json(kept(o));
      } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); }
    }
    // The hub's folder: another one, none, or where it usually is.
    if (path === '/api/hub' && req.method === 'POST') {
      const { to = '' } = await req.json() as { to?: string }, dir = to === 'none' || !to ? to : resolve(untilde(to));
      if (process.env.OUTLINE_HUB !== undefined) return json({ error: 'The hub’s folder was given when Outline was started (OUTLINE_HUB).' }, 409);
      if (dir && dir !== 'none' && !(isAbsolute(untilde(to)) && isHub(dir))) return json({ error: `The hub does not keep its documents in ${to}: there is no hub.json in it.` }, 400);
      o.settings.set({ hub: dir });
      await Promise.race([o.with(findHub(o.settings.now, o.home)).ready(), new Promise((r) => { setTimeout(r, 1500); })]);
      tellWindows(o, { shut: [...o.shut] });
      return json(kept(o));
    }
    // The many notes that were taken away in the hub: here too, or there once more.
    if (path === '/api/notes' && req.method === 'POST') { await o.sent.settle((await req.json() as { away?: boolean }).away === true); return json(kept(o)); }
    // What the first Outline has kept to itself.
    if (path === '/api/first' && req.method === 'POST') { try { await o.first.bring(); } catch (e) { return json({ error: `What is in the first Outline could not be brought here (${e instanceof Error ? e.message : String(e)}).` }, 500); } return json(kept(o)); }
    if (path !== '/api/where') return null;
    // They ask again soon: a hub that has not been looked through yet does not hold them up.
    if (req.method !== 'POST') { await Promise.race([o.first.look().catch(() => {}), new Promise((done) => { setTimeout(done, 400).unref(); })]); return json(kept(o)); }
    if (process.env.OUTLINE_HOME) return json({ error: 'The folder was given when Outline was started (OUTLINE_HOME).' }, 409);
    const { to = '', go = false } = await req.json() as { to?: string; go?: boolean }, said = untilde(to);
    if (!isAbsolute(said)) return json({ error: 'That is not a folder: give all of its path, or one that begins with ~.' }, 400);
    const { dir, there } = resolve(said) === o.home ? { dir: o.home, there: true } : await placeIn(resolve(said));
    if (inside(dir, o.home) || inside(o.home, dir)) return json({ error: apart(dir, o.home) }, 400);
    if (!go) return json({ dir, home: tilde(dir), there, cloud: cloudOf(dir) });
    if (busy) return json({ error: 'It is on its way already.' }, 409);
    busy = true;
    try { await take(o, dir, (done, of) => tellWindows(o, { moving: { done, of } })); o.settings.set({ home: dir, ...(o.hub.on && !o.settings.now.hub ? { hub: o.hub.dir } : {}) }); } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); } finally { busy = false; }
    // Answered first: then it is closed here and opened there.
    setTimeout(() => { tellWindows(o, { again: true }); again(); }, 60);
    return json({ home: tilde(dir) });
  };
}
