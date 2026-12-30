// What is left for Outline: whatever someone, another app, or a phone that has the same folder puts into its folder In is
// taken in, and is not there any more. A short text becomes lines, an address the page it leads to, anything else a thing;
// on the day it was written, or, out of a folder in there, in the outline called that. A clip says itself what it is, where
// it is from and where it goes (given.ts).
//
// What says itself that it is whole is taken the moment it is there, and a few words when nobody has gone on writing for a
// moment. Those stay lying there a little longer: whoever does go on is heard.
//
// Two computers may both find it before they hear of each other. What they make of it has the same names and was made at
// the same time, so it is one; and whoever was at work last goes first.
import { existsSync, statSync, watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { dayOf, idOf, isDay, isLater, squash } from './bits.ts';
import { ended } from './ended.ts';
import { extOf, markOf } from './files.ts';
import { clipIn, isWords } from './given.ts';
import type { Outline, Put } from './outline.ts';
import type { Pencil } from './place.ts';

/** How long things take; a test is in more of a hurry. */
export interface Rest {
  /** From opening to the first look; a file is whole when nothing was written in it for so long; it is looked there this often, whatever is said about it. */
  open: number; still: number; every: number;
  /** A few words are read after so long; and what says that there is more of it to come is waited for so long after the last that came. */
  brief: number; more: number;
  /** So long it is left to the computer that was at work last; and so long what was taken in there, and away again, may be on its way here. */
  turn: number; back: number;
  /** Something written so long before Outline last looked was put there by hand: it is of today. */
  late: number;
}
const REST: Rest = { open: 2500, still: 1500, every: 30_000, brief: 120, more: 15_000, turn: 20_000, back: 600_000, late: 600_000 };
/** A text no longer than this is lines; a longer one is a document. */
const SHORT = 4000, FEW = 60;
/** Something that is on its way still, or is none of ours. */
const PART = /^(\.|~\$|desktop\.ini$|thumbs\.db$)|\.(part|partial|crdownload|download|tmp|temp|icloud|opdownload|!ut|aria2)$|~$/i;
/** To the system these are one file, and folders to anyone else. */
const PACK = /\.(app|bundle|framework|plugin|pages|key|numbers|rtfd|textbundle|band|logicx|photoslibrary|musiclibrary|tvlibrary|fcpbundle|imovielibrary|xcodeproj|xcworkspace|playground|scriv|sparsebundle|lproj)$/i;
/** Names that a program gives, which say nothing of what is in it. */
const PLAIN = /^(untitled|unnamed|text|note|notes|new|document|paste|pasted|clipboard|clip|clipping|dictated|dictation|shared|share|message|file|memo|my|output|snippet)\b(?: ?(text|note|file|document|text file|text document|shortcut))?[\s\d.,:_()-]*$|^[\s\d.,:_()T-]*$/i;

interface There { file: string; size: number; mtime: number }
/** Words that were read out of a file, and the lines they became. */
interface Made { text: string; lines: { id: string; words: string }[] }
/** Since when it is as it is; when it was last looked before it was seen the first time; why it could not be taken; and that there is nothing in it to be taken. */
interface Seen {
  size: number; mtime: number; at: number; before: number; wrong: string; empty: boolean;
  /** What it says itself: that it is whole, that it is not yet, or nothing. */
  whole: boolean | null;
  /** It was read, and lies there only until it is sure that nobody goes on writing in it; and what was read out of it before somebody did. */
  made: Made | null; was: Made | null;
}
const isShort = ({ file, size }: There): boolean => /^(txt|text|md|markdown|url|webloc)$/.test(extOf(file)) && size < 64 << 10;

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
    try { this.watcher = watch(this.dir, { recursive: true, persistent: false }, () => this.glance(12)); this.watcher.on('error', stop); } catch { stop(); /* looked at now and then all the same */ }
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
    const now = Date.now(), all = await this.list(), ready: There[] = [], names = new Set(all.map((f) => f.file)), second = this.second();
    let next = Infinity;
    for (const file of [...this.seen.keys()]) if (!names.has(file)) this.seen.delete(file);
    for (const f of all) {
      let s = this.seen.get(f.file);
      if (s?.size !== f.size || s.mtime !== f.mtime) this.seen.set(f.file, s = { size: f.size, mtime: f.mtime, at: now, before: s?.before ?? this.looked, wrong: '', empty: false, whole: await ended(join(this.dir, f.file), f.size), made: null, was: s?.made ?? s?.was ?? null });
      if (s.empty) continue;
      const left = s.at + this.rests(f, s, second) - Date.now();
      if (left > 0) next = Math.min(next, left); else ready.push(f);
    }
    for (const f of ready.sort((a, b) => a.mtime - b.mtime || (a.file < b.file ? -1 : 1))) {
      if (this.closed) return;
      const s = this.seen.get(f.file)!;
      try { next = Math.min(next, await this.take(f, s)); s.wrong = ''; } catch (e) { s.wrong = e instanceof Error ? e.message : String(e); }
    }
    this.looked = now;
    if (next < Infinity) this.glance(next);
  }
  /** How long it is left alone after it was first seen as it is. */
  private rests(f: There, s: Seen, second: boolean): number {
    const { still, brief, more } = this.rest;
    if (s.made) return still;
    // Written long before it came here, it was only moved.
    const own = s.whole ? 0 : s.whole === false ? more : isShort(f) || s.at - f.mtime > still ? brief : still;
    return second ? Math.max(own, still) : own;
  }
  /** Another one was at work after this, and just now: what is there is first of all for that one. */
  private second(): boolean { const { store } = this.o, last = store.lastOf((who) => who !== store.clock.who); return last > Date.now() - this.rest.back && last > this.wrote; }

  /** Taken in, and away; or how long to wait yet. */
  private async take(f: There, s: Seen): Promise<number> {
    const { o } = this, path = join(this.dir, f.file);
    if (s.made) return this.clear(f, path, s.made.text);
    const folder = f.file.includes('/') ? f.file.split('/')[0] : '', stem = squash(basename(f.file, extname(f.file))), hand = f.mtime < s.before - this.rest.late, at = Math.floor(hand ? Date.now() : Math.min(f.mtime, Date.now())), all = await this.words(path, f), clip = s.whole && extOf(path) === 'json' ? clipIn(JSON.parse((await readFile(path, 'utf8')).replace(/^\ufeff/, ''))) : null;
    if (all === '') { s.empty = true; return Infinity; }
    // A text that is too long for lines is a document, and is waited for like one.
    if (all === null && isShort(f) && !s.whole) { const left = Math.min(s.at, f.mtime) + this.rest.still - Date.now(); if (left > 0) return left; }
    const what: Put = clip ? { ...clip.put, ...(clip.asset ? { file: await this.asset(clip.asset) } : {}) } : all === null ? { file: path } : this.says(all, f.file, stem);
    // Of several computers that have this folder, one makes files here and asks for pages: the one that was at work last.
    if (!isWords(what) && this.second()) { const left = s.at + this.rest.still + this.rest.turn - Date.now(); if (left > 0) return left; }
    const { was } = s, { hash } = await markOf(path);
    if (was && was.text === all) { s.made = was; return s.at + this.rest.still - Date.now(); }
    // Somebody went on writing in it: it is read as if for the first time, and what was made of its beginning goes, unless someone has changed that since.
    if (was) o.store.change(was.lines.flatMap(({ id, words }) => { const l = o.store.lines.get(id); return l && !l.gone && l.words === words ? [['line', id, { gone: Date.now() }]] : []; }));
    // The same wherever it is found, and not the same as one that was put there another day.
    let id = what.id ?? idOf(`left ${f.file.normalize('NFC').toLowerCase()}\n${Math.floor(f.mtime / 1000)}\n${hash}${hand ? `\n${dayOf(at)}` : ''}`);
    for (let l = o.store.lines.get(id); !what.id && l?.gone; l = o.store.lines.get(id)) {
      // It was taken in before, and taken away from the page: on another computer, from where it is on its way; or it was put here once more.
      const left = s.at + this.rest.back - Date.now();
      if (left > 0 && o.store.lastOf((who) => who !== o.store.clock.who) > l.gone - this.rest.back) return left;
      id = idOf(`again ${id}`);
    }
    const lines: string[] = [], when = what.at ?? at, { page: to, pencil } = this.where(what.to ?? '', clip?.name ?? '', folder, when), { text } = what, own = { at: when, then: true, ...(pencil ? { pencil } : {}) }, put = async (p: Put): Promise<void> => { const { undo, last } = await o.put(p); lines.push(...undo); if (undo.length && pencil?.line && !pencil.before) o.pencil?.went(to, last); };
    // What a text is called says something too, when a person called it that.
    const named = !clip && text !== undefined && !PLAIN.test(stem) && !isDay(stem) && !squash(text.replace(/^[#>*\s-]+/, '')).toLowerCase().startsWith(stem.toLowerCase());
    if (named) await put({ id, to, ...own, text: stem, one: true });
    await put(named ? { ...what, id: idOf(`in ${id}`), under: id, ...own } : { ...what, id, to, ...own });
    if (lines.length) o.came({ page: to, lines, via: what.via ?? 'In' });
    // Words may go on: their file stays until nobody has written in it for as long as in any other.
    const left = all === null || s.whole ? 0 : Math.min(s.at, f.mtime) + this.rest.still - Date.now();
    if (left > 0) { s.made = { text: all!, lines: lines.map((l) => ({ id: l, words: o.store.lines.get(l)?.words ?? '' })) }; return left; }
    return this.clear(f, path, all ?? '');
  }
  /** Where it goes: where it says itself, else where it lies. */
  private where(to: string, name: string, folder: string, at: number): { page: string; pencil?: Pencil } {
    const { o } = this, here = /^here$/i.test(to), pencil = here ? o.pencil?.here() : undefined;
    if (pencil) return { page: pencil.page, pencil };
    const page = !to || here ? null : /^https?:/i.test(to) ? `t:${o.taker.url(to)}` : o.where(to) ?? (name ? o.where(name) : null);
    return { page: page ?? (!folder ? `d:${dayOf(at)}` : isDay(folder) ? `d:${folder}` : isLater(folder) ? `d:${dayOf(at)}` : `l:${o.newLibrary(folder, at).id}`) };
  }
  /** A picture that lies where Outline 2 puts those that go with a clip. */
  private async asset(name: string): Promise<string> {
    const at = join(this.o.home, 'Outline2', 'assets', name);
    if (!(await lstat(at).catch(() => null))?.isFile()) throw new Error(`There is no ${name} in Outline2/assets.`);
    return at;
  }
  /** Away, when nobody has written in it since: and only when what it said is written down here. */
  private async clear(f: There, path: string, text: string): Promise<number> {
    const { store } = this.o;
    if (text) this.took.set(f.file, text);
    await store.flush();
    if (store.failed) throw new Error(store.failed);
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
