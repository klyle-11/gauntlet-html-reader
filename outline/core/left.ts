// What is left for Outline: whatever someone, another app, or a phone that has the same folder puts into its folder In is
// taken in, and is not there any more. A short text becomes lines, an address the page it leads to, anything else a thing;
// on the day it was written, or, out of a folder in there, in the outline called that.
//
// Two computers may both find it before they hear of each other. What they make of it has the same names and was made at
// the same time, so it is one; and whoever was at work last goes first.
import { existsSync, statSync, watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { dayOf, idOf, isDay, squash } from './bits.ts';
import { extOf, markOf } from './files.ts';
import type { Outline, Put } from './outline.ts';

/** How long things take; a test is in more of a hurry. */
export interface Rest {
  /** From opening to the first look; a file is whole when nothing was written in it for so long; it is looked there this often, whatever is said about it. */
  open: number; still: number; every: number;
  /** So long it is left to the computer that was at work last; and so long what was taken in there, and away again, may be on its way here. */
  turn: number; back: number;
  /** Something written so long before Outline last looked was put there by hand: it is of today. */
  late: number;
}
const REST: Rest = { open: 2500, still: 1500, every: 30_000, turn: 20_000, back: 600_000, late: 600_000 };
/** A text no longer than this is lines; a longer one is a document. */
const SHORT = 4000, FEW = 60;
/** Something that is on its way still, or is none of ours. */
const PART = /^(\.|~\$|desktop\.ini$|thumbs\.db$)|\.(part|partial|crdownload|download|tmp|temp|icloud|opdownload|!ut|aria2)$|~$/i;
/** To the system these are one file, and folders to anyone else. */
const PACK = /\.(app|bundle|framework|plugin|pages|key|numbers|rtfd|textbundle|band|logicx|photoslibrary|musiclibrary|tvlibrary|fcpbundle|imovielibrary|xcodeproj|xcworkspace|playground|scriv|sparsebundle|lproj)$/i;
/** Names that a program gives, which say nothing of what is in it. */
const PLAIN = /^(untitled|unnamed|text|note|notes|new|document|paste|pasted|clipboard|clip|clipping|dictated|dictation|shared|share|message|file|memo|my|output|snippet)\b(?: ?(text|note|file|document|text file|text document|shortcut))?[\s\d.,:_()-]*$|^[\s\d.,:_()T-]*$/i;

interface There { file: string; size: number; mtime: number }
/** Since when it is as it is; when it was last looked before it was seen the first time; why it could not be taken; and that there is nothing in it to be taken. */
interface Seen { size: number; mtime: number; at: number; before: number; wrong: string; empty: boolean }

export class Left {
  private o: Outline;
  private rest: Rest;
  private seen = new Map<string, Seen>();
  /** The texts taken out of a file: whoever only ever adds to it, and has not heard that it was taken, has them in it still. */
  private took = new Map<string, string>();
  /** When it was last looked, in the time before this one too. */
  private looked: number;
  private timer: { t: NodeJS.Timeout; at: number } | null = null;
  private beat: NodeJS.Timeout | null = null;
  private watcher: FSWatcher | null = null;
  private last: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(o: Outline, rest: Partial<Rest> = {}) { this.o = o; this.rest = { ...REST, ...rest }; this.looked = this.wrote || o.store.lastOf(() => true) || Date.now(); }
  /** When this one last wrote anything. */
  private get wrote(): number { return statSync(this.o.store.own, { throwIfNoEntry: false })?.mtimeMs ?? 0; }
  get dir(): string { return join(this.o.home, 'In'); }
  /** What could not be taken in, and why; '' when all could. */
  get failed(): string { for (const [file, { wrong }] of this.seen) if (wrong) return `${file}: ${wrong}`; return ''; }

  start(): void { if (!this.beat) { this.beat = setInterval(() => this.glance(0), this.rest.every).unref(); this.glance(this.rest.open); } }
  stop(): void {
    this.closed = true;
    if (this.beat) clearInterval(this.beat);
    if (this.timer) clearTimeout(this.timer.t);
    this.watcher?.close();
    this.beat = this.timer = this.watcher = null;
  }
  private glance(after: number): void {
    const at = Date.now() + after;
    if (this.closed || (this.timer && this.timer.at <= at)) return;
    if (this.timer) clearTimeout(this.timer.t);
    this.timer = { at, t: setTimeout(() => { this.timer = null; this.last = this.last.then(() => this.look()).catch(() => {}); }, after).unref() };
  }
  private watched(): void {
    if (this.watcher) return;
    const stop = (): void => { this.watcher?.close(); this.watcher = null; };
    try { this.watcher = watch(this.dir, { recursive: true, persistent: false }, () => this.glance(20)); this.watcher.on('error', stop); } catch { stop(); /* looked at now and then all the same */ }
  }

  private async list(dir = '', out: There[] = []): Promise<There[]> {
    for (const f of await readdir(join(this.dir, dir), { withFileTypes: true }).catch(() => [])) {
      const file = dir ? `${dir}/${f.name}` : f.name;
      if (PART.test(f.name)) continue;
      if (f.isDirectory()) { if (!PACK.test(f.name) && file.split('/').length < 5) await this.list(file, out); continue; }
      // Of a file that is being copied the Finder says that it was made on the day of the first Mac.
      const s = f.isFile() ? await lstat(join(this.dir, file)).catch(() => null) : null;
      if (s?.size && !dayOf(s.birthtimeMs).startsWith('1984-01')) out.push({ file, size: s.size, mtime: s.mtimeMs });
    }
    return out;
  }
  /** Take in what is whole, the oldest first; look again for the rest. */
  private async look(): Promise<void> {
    if (this.closed || this.o.settings.now.paused || !existsSync(this.o.home)) return;
    await mkdir(this.dir, { recursive: true });
    this.watched();
    const now = Date.now(), all = await this.list(), ready: There[] = [], names = new Set(all.map((f) => f.file)), wait = this.rest.still + (this.second() ? this.rest.turn : 0);
    let next = Infinity;
    for (const file of [...this.seen.keys()]) if (!names.has(file)) this.seen.delete(file);
    for (const f of all) {
      const had = this.seen.get(f.file);
      if (had?.size !== f.size || had.mtime !== f.mtime) { this.seen.set(f.file, { size: f.size, mtime: f.mtime, at: now, before: had?.before ?? this.looked, wrong: '', empty: false }); next = Math.min(next, wait); continue; }
      const left = had.at + wait - now;
      if (left > 0) next = Math.min(next, left); else if (!had.empty) ready.push(f);
    }
    for (const f of ready.sort((a, b) => a.mtime - b.mtime || (a.file < b.file ? -1 : 1))) {
      if (this.closed) return;
      const s = this.seen.get(f.file)!;
      try { next = Math.min(next, await this.take(f, s)); s.wrong = ''; } catch (e) { s.wrong = e instanceof Error ? e.message : String(e); }
    }
    this.looked = now;
    if (next < Infinity) this.glance(next);
  }
  /** Another one was at work after this, and just now: what is there is first of all for that one. */
  private second(): boolean { const { store } = this.o, last = store.lastOf((who) => who !== store.clock.who); return last > Date.now() - this.rest.back && last > this.wrote; }

  /** Taken in, and away; or how long to wait yet. */
  private async take(f: There, s: Seen): Promise<number> {
    const { o } = this, path = join(this.dir, f.file), folder = f.file.includes('/') ? f.file.split('/')[0] : '', stem = squash(basename(f.file, extname(f.file))), hand = f.mtime < s.before - this.rest.late, at = Math.floor(hand ? Date.now() : Math.min(f.mtime, Date.now())), { hash } = await markOf(path), all = await this.words(path, f), what = all === null ? { file: path } : this.says(all, f.file, stem);
    if (all === '') { s.empty = true; return Infinity; }
    // The same wherever it is found, and not the same as one that was put there another day.
    let id = idOf(`left ${f.file.normalize('NFC').toLowerCase()}\n${Math.floor(f.mtime / 1000)}\n${hash}${hand ? `\n${dayOf(at)}` : ''}`);
    for (let l = o.store.lines.get(id); l?.gone; l = o.store.lines.get(id)) {
      // It was taken in before, and taken away from the page: on another computer, from where it is on its way; or it was put here once more.
      const left = s.at + this.rest.back - Date.now();
      if (left > 0 && o.store.lastOf((who) => who !== o.store.clock.who) > l.gone - this.rest.back) return left;
      id = idOf(`again ${id}`);
    }
    const to = !folder ? `d:${dayOf(at)}` : isDay(folder) ? `d:${folder}` : `l:${o.newLibrary(folder, at).id}`, { text } = what as Put;
    // What a text is called says something too, when a person called it that.
    const named = text !== undefined && !PLAIN.test(stem) && !isDay(stem) && !squash(text.replace(/^[#>*\s-]+/, '')).toLowerCase().startsWith(stem.toLowerCase());
    if (named) await o.put({ id, to, at, text: stem, one: true, then: true });
    await o.put(named ? { ...what, id: idOf(`in ${id}`), under: id, at, then: true } : { ...what, id, to, at, then: true });
    o.onCame({ page: to, lines: [id], via: 'In' });
    if (all) this.took.set(f.file, all);
    // Only when it is written down here is it gone from there.
    await o.store.flush();
    if (o.store.failed) throw new Error(o.store.failed);
    const is = await lstat(path).catch(() => null);
    if (is?.size === f.size && is.mtimeMs === f.mtime) { await rm(path, { force: true }); this.seen.delete(f.file); }
    return Infinity;
  }
  /** What a file says, when it is a short text, or only an address; null for everything else. */
  private async words(path: string, { size }: There): Promise<string | null> {
    const ext = extOf(path), raw = /^(txt|text|md|markdown|url|webloc)$/.test(ext) && size < 64 << 10 ? await readFile(path) : null;
    if (!raw) return null;
    if (/^(url|webloc)$/.test(ext)) return [...raw.toString('latin1').matchAll(/https?:\/\/[!-~]+?(?=[\0-\x20"'<>\x7f-\xff]|$)/gi)].map(([u]) => u.replace(/&amp;/g, '&')).find((u) => !/^https?:\/\/www\.apple\.com\/DTDs\//i.test(u)) ?? null;
    const all = (raw[0] === 0xff && raw[1] === 0xfe ? raw.toString('utf16le') : raw.toString('utf8')).replace(/^\ufeff/, '').trim();
    return all.includes('\0') || all.length > SHORT || all.split('\n').length > FEW ? null : all;
  }
  /** What that is put in as. */
  private says(all: string, file: string, stem: string): Put {
    const had = this.took.get(file), text = had && all.startsWith(had) && /^\r?\n/.test(all.slice(had.length)) ? all.slice(had.length).trim() : all;
    if (/^<?https?:\/\/\S+>?$/i.test(text)) return { url: text.replace(/^<|>$/g, ''), ...(/\.(url|webloc)$/i.test(file) && !PLAIN.test(stem) && /\s/.test(stem) ? { title: stem } : {}) };
    return { text, ...(/\.m\w+$/i.test(file) ? { md: text } : {}) };
  }
}
