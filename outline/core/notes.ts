// Notes on the hub's documents, both ways. What is written here on one is a note on the same words, or under the same
// heading, there; its words changed there are changed here, and what is taken away on one side is taken away on the other.
// And a section that was sent from there opens here, with the pencil on it.
//
// Two files in Shared/Outline, each written by one side alone and only read by the other: outline-2-<who>.json is ours,
// hub.json is the hub's, which says in it what became of each note. Of two versions the later one counts. Every computer
// that has our lines could say the same notes: each says only those that no other file has as late as it.
//
// Another Outline, such as the first one, writes a file like ours. What is in it is here too, line by line and under the
// names it has there: so it is one note for the hub, whoever says it.
import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { between, cut, hubAt, hubTo, idOf, isPage, spread, squash, stampTime } from './bits.ts';
import { pathOf, pathTo } from './blocks.ts';
import { merged } from './both.ts';
import { meant, saidIn, under } from './doc.ts';
import { headings } from './hub.ts';
import { pathIn } from './locks.ts';
import { canonical, Model, type Fields, type Line, type Op, type Row, type Spot, type Thing } from './model.ts';
import type { Outline } from './outline.ts';
import { changed } from './place.ts';
import { theirs } from './take.ts';
import { addresses, parts, taken, webOf, written, type How, type Names, type Written } from './text.ts';
import { plain, read, typed, write } from './words.ts';

/** The files that notes are in: one for each Outline. */
export const NOTES = /^outline-[^/\\]+\.json$/i;
/** Those of ours, on any computer: what is in them came of the same lines. */
const OURS = /^outline-2-/i;
/** The documents that can have notes there; and the pictures that can be in one. */
const TEXTS = /\.(?:x?html?|docx|md|markdown|txt)$/i, PICTURE = /\.(?:png|jpe?g|gif|webp)$/i;
/** A picture beside these files, in the words of a note. */
export const LAID = /\]\((Shared\/Outline\/pictures\/[\w-]+\.\w+)\)/g;
export const NAME = /^[A-Za-z0-9_-]{8,36}$/;
const MOST = { bytes: 20 << 20, notes: 20_000, text: 200_000, quote: 4000 };
/** So far ahead of now something waits until its time has come: the clock it was written by is wrong. */
const AHEAD = 5 * 60_000;
/** That a note was taken away is said for so long. */
const KEPT = 90 * 86_400_000;
/** A section sent longer ago than this does not open by itself any more; and what an address leads to is not looked up at once. */
const LATE = 12 * 3_600_000;
/** What is written at one spot with no longer than this in between is one note. */
const SITTING = 3 * 3_600_000;
/** So many may be taken away there at a time and are taken away here by themselves; with more, someone is asked. */
const FEW = 5;
/** A computer that has not written its file for so long is not at work. */
const QUIET = 60_000;

/** A note, as the file of an Outline says it. */
export interface Note {
  id: string; at: number; edited: number;
  page: string; doc: string; title: string; heading: string; slug: string;
  quote: string; before: string; after: string; text: string;
  /** Only in our own files: which lines it is, on which thing and under which heading, by our names; and which text of ours says the same as this one, when that is the hub's. */
  lines: string[]; thing: string; spot: string; own: string;
}
/** One that was taken away: when, and where it was, in a sign. */
export interface Gone { at: number; on: string }
/** A note of another Outline that is lines here: which version of it, which text of ours says the same as that, and which lines it is, on which thing and under which heading. `text`: what it says there, while it says something else here. */
export type Over = Pick<Note, 'edited' | 'own' | 'lines' | 'thing' | 'spot' | 'text'>;
export interface Given { notes: Map<string, Note>; removed: Map<string, Gone>; seen: number; over: Map<string, Over> }
/** What the hub says became of a note; and its words, while they are later there. */
export interface Fate { state: string; of: number; edited: number; text: string | null }
/** The section that was sent from it last. */
export interface Now { at: number; doc: string; title: string; heading: string; slug: string; quote: string; before: string; after: string; sections: { text: string; slug: string; level: number }[] }
/** Where someone is to go, and where on it the pencil is wanted. */
export interface Shown { at: string; on: Spot }

// reading both files: any program on the computer could have written them ----------------------------------------------

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const line = (v: unknown, most: number): string => (typeof v === 'string' ? squash(v.replace(/[\0-\x1f\x7f]+/g, ' ')).slice(0, most) : '');
export const words = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]+/g, '').slice(0, most) : '');
export const time = (v: unknown): number => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return t > 0 ? t : 0; };
const whole = (text: string, format: string): Record<string, unknown> | null => { try { const all: unknown = JSON.parse(text); return isObject(all) && all.format === format ? all : null; } catch { return null; } };
export const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, MOST.notes).filter(isObject) : []);
/** What only our own files say of a note. */
const ours = (n: Record<string, unknown>): Omit<Over, 'edited' | 'text'> => ({ lines: Array.isArray(n.lines) ? n.lines.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,40}$/.test(x)).slice(0, 2000) : [], thing: line(n.thing, 40), spot: line(n.spot, 300), own: line(n.own, 20) });

/** The file of an Outline; null when it is none, or only a part of one. */
export function notesIn(text: string): Given | null {
  const all = whole(text, 'outline-notes/1');
  if (!all) return null;
  const notes = new Map<string, Note>(), removed = new Map<string, Gone>(), over = new Map<string, Over>();
  for (const n of list(all.notes)) {
    const id = String(n.id), edited = time(n.edited), one: Note = {
      id, at: time(n.at) || edited, edited, page: line(n.page, 300), doc: line(n.doc, 1000), title: line(n.title, 300), heading: line(n.heading, 300), slug: line(n.slug, 300),
      quote: squash(words(n.quote, MOST.quote)), before: words(n.before, 200), after: words(n.after, 200), text: words(n.text, MOST.text).trim(), ...ours(n),
    };
    if (NAME.test(id) && edited && !notes.has(id) && (one.text || one.quote)) notes.set(id, one);
  }
  for (const r of list(all.removed)) if (typeof r.id === 'string' && NAME.test(r.id) && time(r.at)) removed.set(r.id, { at: time(r.at), on: line(r.on, 20) });
  for (const o of list(all.over)) if (typeof o.id === 'string' && NAME.test(o.id) && time(o.edited)) over.set(o.id, { edited: time(o.edited), text: words(o.text, MOST.text).trim(), ...ours(o) });
  return { notes, removed, seen: time(all.seen), over };
}
/** The hub's file. */
export function hubIn(text: string): { now: Now | null; notes: Map<string, Fate> } | null {
  const all = whole(text, 'outline-hub/1'), notes = new Map<string, Fate>();
  if (!all) return null;
  for (const n of list(all.notes)) if (typeof n.id === 'string' && NAME.test(n.id)) notes.set(n.id, { state: line(n.state, 20), of: time(n.of), edited: time(n.edited), text: typeof n.text === 'string' && time(n.edited) ? words(n.text, MOST.text).trim() : null });
  const n = isObject(all.now) ? all.now : null, doc = pathIn(line(n?.doc, 1000));
  return {
    notes, now: n && doc && time(n.at) ? {
      at: time(n.at), doc, title: line(n.title, 300), heading: line(n.heading, 300), slug: line(n.slug, 300), quote: words(n.quote, MOST.quote).trim(), before: words(n.before, 200), after: words(n.after, 200),
      sections: list(n.sections).slice(0, 2000).map((s) => ({ text: line(s.text, 300), slug: line(s.slug, 300), level: Math.min(6, Math.max(1, Math.round(Number(s.level)) || 2)) })).filter((s) => s.text),
    } : null,
  };
}

// which notes there are -------------------------------------------------------------------------------------------------

export interface Stands { line: Line; depth: number }
/** Lines that are one note, and what it goes by, when that was said before. */
export interface Sitting { name: string; rows: Stands[] }
/** It is on some words, not only at the paragraph they are in. */
const isOn = (l: Line): boolean => l.at?.w === 1 && !!l.at.exact;
const spotOf = ({ at }: Line): string => (at ? at.block ?? `${at.slug ?? ''}\n${at.exact ?? ''}` : '');
/**
 * The lines on a document as the notes they are. What was written at one spot in one go is one, with all that is under it;
 * marked words begin another, and so does coming back to the spot another day. `told`: the note a line was said to be part
 * of: it stays in that.
 */
export function sittings(rows: Stands[], told: (id: string) => string | undefined = () => undefined): Sitting[] {
  const tops: Stands[][] = [], spots = new Map<string, Sitting[]>(), out: Sitting[] = [];
  for (const r of rows) if (r.depth && tops.length) tops.at(-1)!.push(r); else tops.push([r]);
  // Where the last line of each note that was told of stands: what is written before that at the same spot is in the middle of it.
  const ends = new Map<string, number>(), key = (spot: string, name: string): string => `${spot}\n${name}`;
  tops.forEach(([{ line: l }], i) => { const name = told(l.id); if (name) ends.set(key(spotOf(l), name), i); });
  tops.forEach((top, i) => {
    const l = top[0].line, spot = spotOf(l), name = told(l.id) ?? '', all = spots.get(spot) ?? [], last = all.at(-1), near = (by: number): boolean => last!.rows.some(({ line: x, depth }) => !depth && Math.abs(x.made - l.made) <= by);
    let to = name ? all.find((s) => s.name === name) : undefined;
    if (!to && last && !(name && last.name) && (isOn(l) ? !last.name && near(1) : near(SITTING) || (!!last.name && (ends.get(key(spot, last.name)) ?? -1) > i))) to = last;
    if (to) { to.rows.push(...top); to.name ||= name; return; }
    const made = { name, rows: top };
    out.push(made); all.push(made); spots.set(spot, all);
  });
  return out;
}
/** What a note is called there: as its line is here, when that can be a name there too. */
const nameOf = (id: string): string => (NAME.test(id) ? id : idOf(`hub ${id}`));

/** Where a note is, in a sign: what the hub has of one stays there, and one that is elsewhere now goes by another name. */
const signOf = (thing: string, quote: string, spot: string): string => idOf(`${thing}\n${quote ? `“${quote}` : spot}`);

/** A note as it is on its page now. `last`: when any of it was changed last. */
interface Here { page: string; rows: Stands[]; last: number; note: Note }
const squeezed = (s: string | undefined): string => (s ?? '').replace(/\s+/g, '');
const quoted = (at: Spot | null | undefined): string => words(squash(at?.exact ?? ''), MOST.quote).trim();
const say = (w: Written): string => words(w.text, MOST.text).trim();
/** It was said so already. */
const same = (a: Note, text: string): boolean => (a.own ? a.own === idOf(text) : a.text === text);
const bodyOf = ({ notes, removed, seen, over = [] }: Record<string, unknown>): string => JSON.stringify({ notes, removed, seen, over });
/** How a file looks from outside: another one when anything was written in it. '' for what is none. */
const markOf = (s: { size: number; mtimeMs: number; ino: number; isFile(): boolean } | null): string => (s?.isFile() ? `${s.size} ${s.mtimeMs} ${s.ino}` : '');
/** The address of a document as a note has it. */
const leadsTo = (path: string, slug: string): string => `${pathTo(path)}${slug && `#${slug.replace(/[\s()<>%]/g, encodeURIComponent)}`}`;
const plainly = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

export class Notes {
  private o: Outline;
  /** Where both files are; '' where there is no hub. */
  dir = '';
  /** What our file says, and how it looked when it was read or written. `twin`: those that another window of ours said, with what is not known here yet. */
  private mine: Given | null = null;
  private mark = '';
  private wrote = '';
  private twin = new Set<string>();
  /** The others' files. */
  private files = new Map<string, { mark: string; at: number; all: Given }>();
  private hub: { mark: string; tries: number; now: Now | null; notes: Map<string, Fate> } = { mark: '', tries: 0, now: null, notes: new Map() };
  /** The documents whose notes are to be looked at again; null for all of them. And the notes on each. */
  private due: Set<string> | null = null;
  private pages = new Map<string, Here[]>();
  /** The heading of the hub's that what was cut out of a document of its is under. */
  private slugs = new Map<string, string>();
  /** The text of a note as the hub has it, piece by piece; and when the words that were taken over from it are of. */
  private had = new Map<string, Written>();
  private heardAt = new Map<string, number>();
  /** Taken away there, many at once: not here, until someone says so. */
  private lost = new Set<string>();
  /** Someone wants to write on that: `done` when it is in sight. */
  onNow: (to: Shown, done: () => void) => void = () => {};
  private showing = 0;
  /** Why our file could not be written. */
  failed = '';
  /** Notes of another Outline that are not here, for their document is not known. */
  private nowhere = 0;

  constructor(o: Outline) { this.o = o; }
  get own(): string { return `outline-2-${this.o.settings.now.who}.json`; }
  get on(): boolean { return !!this.dir && this.o.settings.now.shares && !this.o.settings.now.paused; }
  /**
   * What became of them: how many are in the hub, how many are on the way, and how many are on a document that it does not
   * have; and how many were taken away there that are here still. `over`: how many of them are from another Outline, and
   * `nowhere`, how many of that one's are on a document that is not known here.
   */
  get counts(): { there: number; waits: number; away: number; lost: number; over: number; nowhere: number } {
    const out = { there: 0, waits: 0, away: 0, lost: this.lost.size, over: 0, nowhere: this.on ? this.nowhere : 0 };
    if (this.on) for (const all of this.pages.values()) for (const { note: { id } } of all) {
      const f = this.hub.notes.get(id), s = f?.state, late = !!f && Math.max(f.of, f.edited) < (this.mine?.notes.get(id)?.edited ?? 0);
      if (this.mine?.over.has(id)) out.over++;
      if (s === 'nopage') out.away++; else if (s && s !== 'removed' && !late) out.there++; else if (!this.lost.has(id)) out.waits++;
    }
    return out;
  }

  // the files ------------------------------------------------------------------------------------------------------------

  /** What is new in them is taken in. Whether something may have to be written then, and how long until they are to be read again. */
  async read(dirs: string[]): Promise<{ due: boolean; next: number }> {
    const { hub, home } = this.o, at = hub.on ? join(hub.dir, 'Shared', 'Outline') : '', { dir } = this;
    this.dir = at && (at === home || existsSync(dirname(at))) ? at : dirs.find((d) => existsSync(join(d, 'hub.json'))) ?? '';
    if (this.dir !== dir) { this.mine = null; this.mark = this.wrote = ''; this.files.clear(); this.hub = { mark: '', tries: 0, now: null, notes: new Map() }; this.due = null; }
    if (!this.on) return { due: false, next: Infinity };
    const there = new Set<string>(), file = (name: string): string => join(this.dir, name);
    // Also when a document can be read again that was locked: what others wrote on it has not come yet.
    let next = Infinity, any = !this.mine || !this.due;
    for (const name of (await readdir(this.dir).catch((): string[] => [])).filter((n) => NOTES.test(n)).slice(0, 50)) {
      const s = await lstat(file(name)).catch(() => null), mark = markOf(s);
      if (!mark || s!.size > MOST.bytes) continue;
      there.add(name);
      if (mark === (name === this.own ? this.mark : this.files.get(name)?.mark)) continue;
      const text = await readFile(file(name), 'utf8').catch(() => ''), all = notesIn(text);
      // One that is being written is whole a moment later, and that is told as well.
      if (!all) continue;
      if (name !== this.own) this.files.set(name, { mark, at: s!.mtimeMs, all });
      // The same Outline can be open twice, as an app and in a browser: what the other has said is said.
      else { this.mark = mark; this.wrote = bodyOf(JSON.parse(text)); if (this.mine) this.joins(this.mine, all, true); else this.mine = all; }
      any = true;
    }
    for (const name of this.files.keys()) if (!there.has(name)) { this.files.delete(name); any = true; }
    this.mine ??= { notes: new Map(), removed: new Map(), seen: 0, over: new Map() };
    if (any) for (const { notes } of this.others) for (const [id, n] of notes) { const o = this.mine.over.get(id); if (o) Object.assign(n, { lines: o.lines, thing: o.thing, spot: o.spot, own: o.edited === n.edited ? o.own : '-' }); }
    const s = await lstat(file('hub.json')).catch(() => null), mark = markOf(s);
    if (mark && (mark !== this.hub.mark || this.hub.tries)) {
      const all = s!.size <= MOST.bytes ? hubIn(await readFile(file('hub.json'), 'utf8').catch(() => '')) : null, tries = mark === this.hub.mark ? this.hub.tries + 1 : 1;
      if (all) { this.hub = { mark, tries: 0, ...all }; any = true; } else { this.hub = { ...this.hub, mark, tries: tries < 7 ? tries : 0 }; if (tries < 7) next = 60 * 2 ** tries; }
    }
    if (any) await this.heed();
    return { due: any || !there.has(this.own) || this.stale().length > 0, next };
  }
  /** What another file of ours says is said by us too, where nothing later is. */
  private joins(to: Given, from: Given, twin = false): void {
    const at = (id: string): number => Math.max(to.notes.get(id)?.edited ?? 0, to.removed.get(id)?.at ?? 0);
    for (const [id, n] of from.notes) if (n.edited > at(id)) { to.notes.set(id, n); to.removed.delete(id); if (twin) this.twin.add(id); }
    for (const [id, r] of from.removed) if (r.at > at(id)) { to.removed.set(id, r); to.notes.delete(id); }
    for (const [id, o] of from.over) if (o.edited > (to.over.get(id)?.edited ?? 0)) to.over.set(id, o);
    to.seen = Math.max(to.seen, from.seen);
  }
  /** Files that say what is not so any more, of another computer of ours that is shut. Of a note that is in two files the hub takes the one it comes to first, not the later, so they stand in the way of what is said here. */
  private stale(): string[] {
    const { mine } = this;
    return !mine ? [] : [...this.files].flatMap(([name, { at, all }]) => (OURS.test(name) && Date.now() - at > QUIET && ([...all.notes.values()].some((n) => Math.max(mine.notes.get(n.id)?.edited ?? 0, mine.removed.get(n.id)?.at ?? 0) > n.edited) || [...all.removed].some(([id, r]) => (mine.notes.get(id)?.edited ?? 0) > r.at)) ? [name] : []));
  }

  /** Our file, when it would say something else than it does. */
  async tell(on: () => boolean = () => true): Promise<void> {
    if (!this.on || !this.mine) return;
    await this.look();
    if (!on()) return;
    const { mine, others } = this, s = this.o.store, now = new Map<string, Note>(), here = new Map([...this.pages.values()].flat().map((h) => [h.note.id, h]));
    /** When a note was changed last: also by a line that was in it and is not any more. */
    const last = (h: Here, n: Note | null): number => Math.max(h.last, n ? this.last(n.lines) : 0);
    // All that such a file says is said by us from now on, once all of it has come here.
    const known = (n: Note): boolean => { const h = here.get(n.id); return (mine.removed.get(n.id)?.at ?? 0) >= n.edited || (h ? last(h, n) >= n.edited || same(n, h.note.text) : n.lines.length > 0 && n.lines.every((id) => s.lines.has(id)) && this.last(n.lines) >= n.edited); };
    const stale = this.stale().flatMap((name) => { const { mark, all } = this.files.get(name)!; if (![...all.notes.values()].every(known)) return []; this.files.delete(name); this.joins(mine, all); return [{ file: join(this.dir, name), mark }]; });
    for (const h of here.values()) {
      const { id, text } = h.note, told = this.latest(id), ours = mine.notes.get(id), other = this.other(id), at = last(h, told), over = mine.over.get(id), there = over && others.map((f) => f.notes.get(id)).find((n) => n?.edited === over.edited);
      mine.removed.delete(id);
      // What both had before it was changed here is kept: changed there too, later on, both changes can be in it.
      if (there) over.text = same(there, text) ? '' : there.text;
      let note = { ...h.note, edited: at };
      if (told) {
        note = { ...note, at: told.at, heading: told.heading, slug: told.slug };
        if (same(told, text)) { Object.assign(note, { edited: told.edited, text: told.text, own: told.own }); this.twin.delete(id); }
        // Another of ours has said more than has come here yet: that is not to be taken back. Of one of another Outline's all has come, once it was heard.
        else if (at <= told.edited) { if (told !== ours && over?.edited !== told.edited) continue; if (told === ours && this.twin.has(id)) note = ours; else note.edited = told.edited + 1; }
      }
      if (!other || other.note.edited < note.edited || (other.note.edited === note.edited && OURS.test(other.file) && this.own < other.file)) now.set(id, note);
    }
    // What was a note and is none any more: its lines were taken away, or are somewhere else. Of what is locked, or not here yet, nothing is known.
    for (const { notes } of [mine, ...[...this.files.values()].map(({ all }) => all)]) for (const n of notes.values()) {
      if (here.has(n.id) || mine.removed.has(n.id) || !n.lines.length) continue;
      if (this.o.hub.locked(n.doc) || (!n.doc && this.o.isShut(n.thing)) || n.lines.some((id) => !s.lines.has(id))) continue;
      const told = this.latest(n.id)!, at = this.last(n.lines);
      if (told === mine.notes.get(n.id) || at > told.edited) mine.removed.set(n.id, { at: Math.max(at, told.edited), on: n.thing && signOf(n.thing, n.quote, n.spot) });
    }
    // Written on again elsewhere, it is there again; and after a long time nobody asks any more.
    for (const [id, { at }] of mine.removed) { const other = this.other(id)?.note; if (other ? other.edited > at : Date.now() - at > KEPT) mine.removed.delete(id); }
    for (const id of mine.over.keys()) if (!here.has(id) && !this.other(id)) mine.over.delete(id);
    mine.notes = now;
    await this.write();
    if (!this.failed) for (const { file, mark } of stale) if (markOf(await lstat(file).catch(() => null)) === mark) await rm(file, { force: true }).catch(() => {});
  }
  private async write(): Promise<void> {
    const { o, mine, dir } = this, iso = (at: number): string => new Date(at).toISOString(), file = join(dir, this.own), part = join(dir, `.${this.own}.${o.store.clock.who}.part`);
    const all = [...mine!.notes.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-MOST.notes).map(({ id, at, edited, own, ...n }) => ({ id, at: iso(at), edited: iso(edited), kind: 'note', ...n, ...(own ? { own } : {}) }));
    // A file that is too large is not read there: what was written long ago has been.
    let size = 0;
    const notes = all.slice(all.findLastIndex((n) => (size += 400 + 3 * n.text.length + n.quote.length) > MOST.bytes) + 1), said = { notes, removed: [...mine!.removed].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, { at, on }]) => ({ id, at: iso(at), ...(on ? { on } : {}) })), seen: mine!.seen ? iso(mine!.seen) : '', ...(mine!.over.size ? { over: [...mine!.over].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, { edited, own, lines, thing, spot, text }]) => ({ id, edited: iso(edited), own, lines, thing, spot, ...(text ? { text } : {}) })) } : {}) }, body = bodyOf(said);
    if (body === this.wrote && existsSync(file)) return;
    try {
      if (!existsSync(dir)) await mkdir(dir);
      await writeFile(part, `${JSON.stringify({ format: 'outline-notes/1', app: 'Outline', name: `Outline on ${o.store.writers().find((w) => w.own)?.name ?? 'this computer'}`.slice(0, 80), writer: o.settings.now.who, at: iso(Date.now()), ...said }, null, 1)}\n`);
      const s = await lstat(part);
      await rename(part, file);
      this.mark = markOf(s); this.wrote = body; this.failed = '';
    } catch (e) { this.failed = e instanceof Error ? e.message : String(e); await rm(part, { force: true }).catch(() => {}); }
  }

  /** What is in the files of other Outlines, which know nothing of our lines. */
  private get others(): Given[] { return [...this.files].flatMap(([name, { all }]) => (OURS.test(name) ? [] : [all])); }
  /** What the others say of a note: the later of them, and in which file. */
  private other(id: string): { note: Note; file: string } | null {
    let out: { note: Note; file: string } | null = null;
    for (const [file, { all }] of this.files) { const note = all.notes.get(id); if (note && (!out || note.edited > out.note.edited || (note.edited === out.note.edited && file < out.file))) out = { note, file }; }
    return out;
  }
  /** What was said of it last, by us or by another. */
  private latest(id: string): Note | null { const ours = this.mine?.notes.get(id), other = this.other(id)?.note; return ours && !(other && other.edited > ours.edited) ? ours : other ?? null; }

  // which there are here --------------------------------------------------------------------------------------------------

  /** Something was changed: whether it is on a document that has notes, or can have. */
  heard({ rows, left }: { rows: Row[]; left: string[] }): boolean {
    if (!this.on || !this.mine) return false;
    const s = this.o.store;
    let any = false;
    const turn = (page: string): void => { if (page[0] === 't' && this.isHere(page)) { this.due?.add(page); any = true; } };
    left.forEach(turn);
    for (const [, kind, id] of rows) {
      if (kind === 'line') { turn(s.lines.get(id)!.page); for (const l of s.twins.has(id) || s.lines.get(id)!.same ? s.family(id) : []) turn(l.page); continue; }
      if (kind === 'thing') turn(`t:${id}`);
      for (const n of s.uses.get(`${kind === 'thing' ? 't' : 'l'}:${id}`) ?? []) turn(s.lines.get(n)!.page);
    }
    return any;
  }
  /** What is locked in the hub has changed, or whether this is wanted. */
  again(): void { this.due = null; }
  private isHere(page: string): boolean { const t = page[0] === 't' && isPage(page) ? this.o.store.things.get(page.slice(2)) : undefined; return !!t && theirs(t) && TEXTS.test(hubAt(t.url)!.path); }
  /** When any of these lines was changed last, in a way that a note shows. */
  private last(ids: string[]): number {
    const s = this.o.store;
    let last = '';
    for (const id of ids) for (const [n, fields] of [[id, ['words', 'things', 'look', 'done', 'up', 'pos', 'gone', 'page', 'at']], [s.says(id), ['words', 'things']], [s.root(id), ['done']]] as const) for (const f of fields) { const at = s.stamp('line', n, f); if (at > last) last = at; }
    return last ? stampTime(last) : 0;
  }

  /** The notes on those documents that something was changed on. */
  private async look(): Promise<void> {
    const s = this.o.store, pages = this.due ? [...this.due] : [...s.pages.keys()].filter((p) => this.isHere(p));
    if (!this.due) this.pages.clear();
    this.due = new Set();
    for (const page of pages) { const all = await this.on1(page); if (all.length) this.pages.set(page, all); else this.pages.delete(page); }
  }
  private async on1(page: string): Promise<Here[]> {
    const { store: s, hub, taker } = this.o, t = s.things.get(page.slice(2))!, { path } = hubAt(t.url)!, out: Here[] = [];
    if (!s.pages.get(page)?.size || hub.locked(path)) return [];
    await this.o.sent.shared.lends(s.pages.get(page)!, this.dir);
    for (const id of s.pages.get(page)!) for (const n of [...s.line(id)!.things, ...[...s.line(id)!.words.matchAll(/\[\[t:([\w-]+)/g)].map((m) => m[1])]) {
      const x = s.things.get(n), at = x && hubAt(x.url), doc = at && x.spot?.slug && !this.hidden(x) ? await hub.parts(at.path).catch(() => null) : null;
      if (doc) this.slugs.set(n, under(doc, x!.spot!.slug!, x!.spot!.heading ?? '').slug);
    }
    // Where each is: by the names the hub has for the headings. It is asked only for those that were not told of yet.
    const doc = this.named(page).some(({ id }) => !this.latest(id)) ? await hub.parts(path).catch(() => null) ?? await readFile(join(taker.small, `${t.id}.html`), 'utf8').then((x) => saidIn(x, 'html'), () => null) : null;
    for (const { id, rows } of this.named(page)) {
      const text = this.text(page, rows), tops = rows.filter((r) => !r.depth).map((r) => r.line), on = tops.find(isOn)?.at, at = on ?? tops[0].at, quote = quoted(on), lines = rows.map((r) => r.line.id);
      if (!text && !quote) continue;
      const { slug, heading } = !at?.slug && !at?.heading ? { slug: '', heading: '' } : doc ? under(doc, at.slug ?? '', at.heading ?? '') : { slug: at.slug ?? '', heading: at.heading ?? '' };
      out.push({ page, rows, last: this.last(lines), note: { id, at: Math.min(...tops.map((l) => l.made)), edited: 0, page: basename(path), doc: path, title: cut(squash(t.title) || basename(path), 300), heading, slug, quote, before: quote && squeezed(on!.before).slice(-24), after: quote && squeezed(on!.after).slice(0, 24), text, lines, thing: t.id, spot: at?.slug ?? '', own: '' } });
    }
    return out;
  }
  /** The notes on a page, each by its name. What was said there of one stays where it was: one that was moved elsewhere is another there. */
  private named(page: string): { id: string; rows: Stands[] }[] {
    const { others } = this, s = this.o.store, thing = page.slice(2), { path } = hubAt(s.things.get(thing)!.url)!, told = new Map<string, string>(), out = new Map<string, Stands[]>(), is = (n: Note): boolean => (n.thing ? n.thing === thing : n.doc === path);
    // Of two that have a line the one that was written on last has it, whoever says so; and one that a note is called after can be part of another by now.
    const said = [...[...this.files.values()].map(({ all }) => all), this.mine!].flatMap((g) => [...g.notes.values()].filter(is)).sort((a, b) => a.edited - b.edited || (a.id < b.id ? 1 : -1));
    for (const n of said) told.set(n.id, n.id);
    for (const n of said) for (const id of n.lines) told.set(id, n.id);
    const all = sittings(s.page(page), (id) => { const n = nameOf(id); return told.get(id) ?? told.get(n) ?? (this.hub.notes.has(n) ? n : undefined); }), owns = (x: Sitting): boolean => x.rows.some((r) => nameOf(r.line.id) === x.name);
    // Of two that were one, the one that has the line it is called after keeps its name.
    for (const x of [...all].sort((a, b) => Number(owns(b)) - Number(owns(a)))) {
      const tops = x.rows.filter((r) => !r.depth).map((r) => r.line), on = tops.find(isOn), first = on ?? tops.reduce((a, b) => (b.made < a.made ? b : a)), spot = (on ?? tops[0]).at?.slug ?? '', quote = quoted(on?.at);
      /** It was never said, or of this place. One that another Outline has taken away, and that was changed here after that, is another one: the hub does not take it any more. */
      const free = (id: string): boolean => { const had = this.latest(id); return !out.has(id) && !others.some(({ removed }) => removed.has(id) && removed.get(id)!.at < this.last(x.rows.map((r) => r.line.id))) && (had ? is(had) && (had.quote ? had.quote === quote : !quote && (!had.thing || had.spot === spot)) : [this.mine!, ...[...this.files.values()].map(({ all }) => all)].every(({ removed }) => { const on = removed.get(id)?.on; return !on || on === signOf(thing, quote, spot); })); };
      let id = x.name && free(x.name) ? x.name : nameOf(first.id);
      for (let n = 0; n < 100 && !free(id); n++) id = idOf(`${first.id} ${thing} ${quote || spot} ${n}`);
      out.set(id, x.rows);
    }
    return [...out].map(([id, rows]) => ({ id, rows }));
  }
  private text(page: string, rows: Stands[]): string { return say(written(this.view(page, rows).view, page, this.names)); }

  // their words there -----------------------------------------------------------------------------------------------------

  /**
   * The lines of a note as a page of their own, in the words the hub reads: an outline or a day goes by its name there, and
   * a document by where it is. A thing that has no address there is named before what is said of it: `called` says how.
   */
  private view(page: string, rows: Stands[]): { view: Model; called: Map<string, string> } {
    const view = new Model(), called = new Map<string, string>(), s = this.o.store, open: string[] = [], places = spread(null, null, rows.length);
    rows.forEach(({ line: l, depth }, i) => {
      const things = l.things.flatMap((id) => { const t = s.things.get(id); return t && !t.gone && !this.hidden(t) ? [t] : []; }), there = things.filter((t) => (t.kind === 'piece' && t.words) || this.names.file(t) || webOf(t)), name = typed(things.filter((t) => !there.includes(t)).map((t) => squash(t.title || t.site || t.kind)).join('\n'));
      open.length = Math.min(open.length, depth);
      if (name) called.set(l.id, name);
      for (const t of there) view.things.set(t.id, t);
      view.whole('line', l.id, { page, up: open.at(-1) ?? '', pos: places[i], look: l.look, words: [name, this.says(l.words)].filter(Boolean).join('\n'), things: there.map((t) => t.id), done: l.done, made: l.made });
      open.push(l.id);
    });
    return { view, called };
  }
  /** Nothing may be said of it: it is locked in the hub, or part of what is. */
  private hidden(t: Thing): boolean { return this.o.isShut(t.id) || (!!t.of && this.o.isShut(t.of)); }
  private says(words: string): string {
    return !words.includes('[[') && !words.includes('](hub:') ? words : write(read(words).map(({ to, href, ...r }) => {
      const t = to?.[0] === 't' ? this.o.store.things.get(to.slice(2)) : undefined, at = href ? hubAt(href) : null, leads = t ? (this.hidden(t) ? '' : this.leads(t)) : at ? (this.o.hub.locked(at.path) ? '' : leadsTo(at.path, at.slug)) : href;
      return { ...r, ...(to ? { text: squash(this.o.name(to)) || '…' } : {}), ...(leads ? { href: leads } : {}) };
    }));
  }
  /** Where something leads there: to a document of the hub's, or into the web. */
  private leads(t: Thing): string { const at = hubAt(t.url); return at ? leadsTo(at.path, at.slug || (this.slugs.get(t.id) ?? '')) : webOf(t); }
  private names: Names = { page: () => '', name: (to) => this.o.name(to), file: (t) => { const path = this.o.sent.shared.lentAs(t.id); return path && PICTURE.test(path) ? pathTo(path) : /^hub:/.test(t.url) ? this.leads(t) : ''; } };

  // what the hub says of them ---------------------------------------------------------------------------------------------

  private async heed(): Promise<void> {
    this.show();
    // Started again, it says each picture as it was said: by where it lies there.
    if (!this.due) for (const { notes } of [this.mine!, ...this.others]) for (const n of notes.values()) for (const [, path] of n.text.matchAll(LAID)) await this.o.sent.shared.picture(path, '', n.at, false).catch(() => '');
    await this.look();
    await this.over();
    const all = (): Here[] => [...this.pages.values()].flat(), now = Date.now();
    for (const { page, note: { id } } of all()) { const f = this.hub.notes.get(id), last = this.latest(id); if (f && last && f.text !== null && f.edited > last.edited && f.edited <= now + AHEAD) await this.hear(page, id, f.text, f.edited); }
    // Also when what it says that of is older, but the later words are its own.
    const lost = all().filter(({ note: { id, text } }) => { const f = this.hub.notes.get(id), last = this.latest(id); return f?.state === 'removed' && !!last && same(last, text) && (f.of >= last.edited || this.heardAt.get(id) === last.edited); });
    this.lost = new Set(lost.length > FEW ? lost.map((h) => h.note.id) : []);
    if (lost.length && !this.lost.size) this.drop(lost);
  }
  /** Taken away there, they are taken away here. */
  private drop(all: Here[]): void { this.o.store.change(all.flatMap((h) => h.rows.map(({ line: l }): Op => ['line', l.id, { gone: Date.now() }]))); }
  /** What someone says of those that were many: to be taken away here too, or put there once more. */
  async settle(away: boolean): Promise<void> {
    const all = [...this.pages.values()].flat().filter((h) => this.lost.has(h.note.id));
    this.lost.clear();
    if (away) this.drop(all); else for (const { note: { id } } of all) { const last = this.latest(id); if (last) this.mine!.notes.set(id, { ...last, edited: Math.max(Date.now(), last.edited + 1) }); }
    await this.tell();
  }

  /** Notes of the first Outline that are in no file of the folder, and that someone wants here: as if they were in one. */
  async bring(all: Note[]): Promise<void> {
    const { mine } = this, name = 'outline-asked-for.json';
    // Also while nothing is shared with the hub: then they are here, and stay here.
    this.mine ??= { notes: new Map(), removed: new Map(), seen: 0, over: new Map() };
    this.files.set(name, { mark: '', at: 0, all: { notes: new Map(all.map((n) => [n.id, n])), removed: new Map(), seen: 0, over: new Map() } });
    try { this.due = null; await this.look(); await this.over(); } finally { this.files.delete(name); if (!mine) { this.mine = null; this.due = null; this.pages.clear(); } }
  }

  /** Its words were changed there: they are here, line by line, and what was written here meanwhile stays. `knew`: what it said until then, where that is not what was told of it last. */
  private async hear(page: string, id: string, text: string, at: number, knew?: Note): Promise<void> {
    const { store: s } = this.o, found = await this.found(text, at);
    // From here on nothing is waited for: what is read is what stands there.
    const rows = this.named(page).find((n) => n.id === id)?.rows, last = knew ?? this.latest(id);
    if (!rows || !last) return;
    const { view, called } = this.view(page, rows), how: How = { names: this.names, place: () => null, thing: (a) => found.get(a) ?? '', now: at }, ours = written(view, page, this.names), untold = !same(last, say(ours)), had = this.had.get(id);
    const was = had && say(had) === last.text ? had : say(ours) === last.text ? ours : taken(view, page, ours, last.text, how).now, both: Op[] = [], got = taken(view, page, was, text, { ...how, both, mark: idOf(`${id}\n${last.text}`) });
    const tops = rows.filter((r) => !r.depth).map((r) => r.line), head = tops.find(isOn) ?? tops[0], bare = isOn(head) && !head.words && !head.things.length && !rows.some((r) => r.line.up === head.id);
    // Words that were only marked: what is said first is said on their line.
    const first = bare && got.now.rows[0] && !view.lines.has(got.now.rows[0][0]) ? got.now.rows[0][0] : '', as = (name: string): string => (name && name === first ? head.id : name), now: [id: string, depth: number][] = [], away: number[] = [];
    // One that was put elsewhere here, or taken away, after that was written there, stays so; what is under it is not.
    const left = (name: string): boolean => !!name && s.lines.has(name) && !view.lines.has(name) && (['page', 'at', 'gone'] as const).some((f) => stampTime(s.stamp('line', name, f) || '0') > at);
    for (const [n, depth] of got.now.rows) { while (away.length && away.at(-1)! >= depth) away.pop(); if (left(n)) away.push(depth); else now.push([as(n), depth - away.length]); }
    const lines = new Map<string, Fields<'line'>>(), ops: Op[] = [];
    for (const [kind, name, f] of [...got.ops, ...both.filter(([, n]) => stampTime(s.stamp('line', s.says(n), 'words') || '0') < at)]) {
      if (kind === 'thing') { ops.push([kind, name, f.words === undefined ? f : { ...f, words: this.back(f.words) }]); continue; }
      if (kind !== 'line' || left(name)) continue;
      const { ...says } = f as Fields<'line'>;
      if (name === first) { delete says.up; delete says.pos; }
      lines.set(as(name), { ...lines.get(as(name)), ...says });
    }
    this.placed(page, now, lines, head.id);
    // Each of them that stands by itself is at that spot; and the words that are marked are marked by the first, when the line that did is not one of these any more.
    const { w: _, before: _b, after: _a, ...spot } = head.at ?? {}, alone = now.flatMap(([n, depth]) => (depth ? [] : [n])), marks = !isOn(head) ? '' : alone.includes(head.id) ? head.id : alone[0] ?? head.id, on = (name: string): Spot | null => (!head.at || !(alone.includes(name) || name === marks) ? null : name === marks ? head.at : spot);
    for (const [name] of now) { const l = s.line(name); if (l && view.lines.has(name) && (name === marks ? l.at !== head.at : isOn(l) || (alone.includes(name) && spotOf(l) !== spotOf(head)))) lines.set(name, { ...lines.get(name), at: on(name) }); }
    for (const [name, { ...f }] of lines) {
      const l = s.line(name), shown = view.lines.get(name), keeps = l && shown ? l.things.filter((t) => !shown.things.includes(t)) : [];
      if (f.words !== undefined) { const n = called.get(name), own = (w: string): string => (!n ? w : w === n ? '' : w.startsWith(`${n}\n`) ? w.slice(n.length + 1) : w); const there = l && shown ? own(f.words) : f.words, both = l && shown ? merged(own(shown.words), l.words, there, true) ?? there : there; f.words = this.back(both === there || squash(plain(this.says(both))) === squash(plain(there)) ? both : there); }
      if (f.things) f.things = [...f.things, ...keeps];
      // The words it is on are still marked there; and what the hub cannot show is not taken away by it.
      if (f.gone && l && (name === marks || keeps.length)) ops.push(...changed(s, name, { words: '', things: keeps, look: '', ...(isOn(l) && name !== marks ? { at: spot } : {}) }));
      else if (l && shown) { delete f.page; delete f.made; ops.push(...changed(s, name, f)); }
      // One that is new is of the same sitting.
      else ops.push(['line', name, { ...f, page, at: on(name), made: head.made + 1, gone: 0 }]);
    }
    // Whatever is changed here from now on comes after it.
    s.clock.saw(`${String(at).padStart(16, '0')}-0000-hub`);
    const said = { ...last, edited: at, lines: [...new Set([...last.lines.filter((n) => !left(n)), ...rows.map((r) => r.line.id), ...now.map(([n]) => n)])] };
    this.mine!.notes.set(id, said); this.heardAt.set(id, at);
    if (ops.length) s.change(ops, '', untold ? 0 : at);
    // All of its text, also what is not here any more: its pieces are told by which of its lines they are.
    this.had.set(id, { ...got.now, text, rows: got.now.rows.map(([n, depth]) => [as(n), depth]) });
    const stands = this.named(page).find((n) => n.id === id)?.rows, says = stands ? this.text(page, stands) : text;
    this.mine!.notes.set(id, { ...said, text, own: says === text ? '' : untold || got.now.rows.length !== now.length ? '-' : idOf(says) });
    this.due?.add(page);
    await this.look();
  }
  /** Where the new lines of a note stand, and those that were moved: each after the one that is before it there, among all that is on the page. */
  private placed(page: string, now: [id: string, depth: number][], lines: Map<string, Fields<'line'>>, head: string): void {
    type At = { up: string; pos: string; id: string };
    const s = this.o.store, kin = new Map<string, string[]>(), before = new Map<string, At>(), over: string[] = [], up = now.map(([id, depth]) => { over.length = Math.min(over.length, depth); const to = over.at(-1) ?? ''; over.push(id); return to; }), of = (id: string): string[] => { let all = kin.get(id); if (!all) kin.set(id, all = []); return all; };
    /** One whose parent was taken away stands where that was. */
    const stand = (l: Line): At => { let x = l; for (let n = 0; x.up && n < 200; n++) { const p = s.lines.get(x.up); if (!p) break; if (!p.gone && p.page === page) return { up: p.id, pos: x.pos, id: x.id }; x = p; } return { up: '', pos: x.pos, id: x.id }; };
    const stays = now.map(([id]) => { const l = s.lines.get(id); return l && !l.gone && l.page === page && lines.get(id)?.pos === undefined ? stand(l) : null; });
    for (const n of s.pages.get(page) ?? []) { const at = stand(s.lines.get(n)!); of(at.up).push(at.pos); }
    for (const all of kin.values()) all.sort();
    // Where nothing of it is left at the top, it goes on where it was.
    if (!now.some(([id]) => id === head)) before.set('', stand(s.lines.get(head)!));
    now.forEach(([id], i) => {
      const at = stays[i], last = before.get(up[i]);
      if (at && at.up === up[i] && (!last || at.pos > last.pos || (at.pos === last.pos && at.id > last.id))) { before.set(up[i], at); return; }
      // Before the first of them that stays where it is, when none that is before this one does.
      const all = of(up[i]), next = stays.find((x, k) => k > i && x?.up === up[i])?.pos, low = last?.pos ?? (next === undefined ? undefined : all.findLast((p) => p < next)), high = low === undefined ? next ?? all[0] : all.find((p) => p > low), pos = between(low ?? null, high ?? null);
      lines.set(id, { ...lines.get(id), up: up[i], pos });
      all.push(pos); all.sort(); before.set(up[i], { up: up[i], pos, id });
    });
  }
  /** Words as they come from there: an address with nothing before it is a file of the hub's. */
  private back(words: string): string { return !words.includes('](') ? words : write(read(words).map((r) => { const path = r.href ? pathOf(r.href) : ''; return path ? { ...r, href: hubTo(path, plainly(/#(.*)$/s.exec(r.href!)?.[1] ?? '')) } : r; })); }
  /** The things that are at the addresses in a note. */
  private async found(text: string, at: number): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const p of parts(text)) if (!/^(code|table|quote|hr)/.test(p.look)) for (const a of addresses(p.text)) if (!out.has(a)) { const t = await this.thing(a, at, p.text).catch(() => ''); if (t) out.set(a, t); }
    return out;
  }
  private async thing(address: string, at: number, text = ''): Promise<string> {
    const { store: s, taker, hub, sent } = this.o, own = /^Shared\/Outline\/pictures\/([\w-]+)\.\w+$/.exec(pathOf(address))?.[1], quiet = Date.now() - at > LATE;
    if (own && s.things.has(own)) return own;
    if (/^https?:/i.test(address)) return s.byUrl.get(canonical(address)) ?? taker.url(address, { via: 'The hub' }, undefined, idOf(`link ${canonical(address)}`), quiet);
    const path = address.includes('#') ? '' : pathIn(pathOf(address));
    // One that another app has put beside these files is none of the documents. It is called as it is there, if that is a name.
    if (own) { const i = text.indexOf(`](${address}`), name = plain(text.slice(text.lastIndexOf('![', i) + 2, Math.max(0, i))); return path ? sent.shared.picture(path, /^picture$/i.test(name) ? '' : name, at) : ''; }
    return path && !hub.locked(path) && await hub.get(path) ? taker.url(hubTo(path)) : '';
  }

  // what was written in another Outline -----------------------------------------------------------------------------------

  /**
   * The notes of another Outline, the first one or any that writes such a file: each is lines here too, at the same place and
   * under the name it has. What is changed or taken away there is so here, but for what was changed here after that. Each
   * change has the time it was made at there, so every computer comes to the same, and what is later here stays the later.
   */
  private async over(): Promise<void> {
    const { o, hub } = this, s = o.store, mine = this.mine!, soon = Date.now() + AHEAD, all = new Map<string, Note>(), dead = new Map<string, number>(), docs = new Map<string, string>();
    for (const f of this.others) {
      for (const n of f.notes.values()) if (n.edited < soon) { if (n.edited > (all.get(n.id)?.edited ?? 0)) all.set(n.id, n); if (n.doc) docs.set(n.page, n.doc); }
      for (const [id, { at }] of f.removed) if (at < soon && at > (dead.get(id) ?? 0)) dead.set(id, at);
    }
    this.nowhere = 0;
    const here = (): Map<string, Here> => new Map([...this.pages.values()].flat().map((h) => [h.note.id, h])), was = here(), heard: Note[] = [], made = new Set<Note>(), tops = new Map<string, Fields<'line'>[]>(), rows: Row[] = [];
    this.drop([...dead].flatMap(([id, at]) => { const h = was.get(id); return h && at >= Math.max(h.last, all.get(id)?.edited ?? 0) ? [h] : []; }));
    // One document after the other, each read once; and those on one in the order they were written.
    const on = (n: Note): string => n.doc || docs.get(n.page) || n.page;
    for (const n of [...all.values()].sort((a, b) => (on(a) === on(b) ? a.at - b.at || (a.id < b.id ? -1 : 1) : on(a) < on(b) ? -1 : 1))) {
      const h = was.get(n.id), l = s.lines.get(n.id), f = hub.notes.get(n.id), had = mine.over.get(n.id);
      if ((l && (had?.edited ?? 0) >= n.edited) || Math.max(dead.get(n.id) ?? 0, mine.removed.get(n.id)?.at ?? 0) >= n.edited || (f?.state === 'removed' && f.of >= n.edited)) continue;
      heard.push(n);
      if (h) {
        // With what both said before, what each has done to it is in it; without that, the later is right.
        const { text } = h.note, still = !!had?.own && had.own === idOf(text), knew = had?.text || (still ? text : ''), says = n.text !== text && (knew ? n.text !== knew : n.edited > h.last);
        n.own = still || (!knew && h.last === n.edited) ? idOf(text) : '';
        if (says) { await this.hear(h.page, n.id, n.text, n.edited, { ...h.note, text: knew || text, edited: h.last }); this.heardAt.delete(n.id); n.own = mine.notes.get(n.id)?.own ?? ''; }
        continue;
      }
      // Taken away here since, or put elsewhere: that is said of it, and it does not come again.
      if (l && this.last([n.id]) >= n.edited) { if (!n.lines.length) Object.assign(n, { lines: [n.id], thing: l.page[0] === 't' ? l.page.slice(2) : '' }); continue; }
      const path = pathIn(n.doc || docs.get(n.page) || ((await o.hub.get(n.page)) ?? (await o.hub.moved(n.page)))?.path || ''), doc = path ? await o.hub.parts(path).catch(() => null) : null;
      if (o.hub.locked(path)) { heard.pop(); continue; }
      if (!TEXTS.test(path)) { heard.pop(); this.nowhere++; continue; }
      const sec = doc && meant(doc, n.slug, n.heading), thing = o.taker.url(hubTo(path), doc ? {} : { title: n.title || basename(path) }), page = `t:${thing}`, spot: Spot = { slug: sec?.slug ?? n.slug, heading: sec?.heading ?? n.heading, ...(n.quote ? { exact: n.quote } : {}) };
      // Its first line has its name, and marks the words it is on.
      const found = await this.found(n.text, n.edited), view = new Model(), got = taken(view, page, written(view, page, this.names), n.text, { names: this.names, place: () => null, thing: (a) => found.get(a) ?? '', now: n.at, mark: n.id }), first = got.now.rows[0]?.[0] ?? n.id, as = (id: string): string => (id === first ? n.id : id), stamp = `${String(n.edited).padStart(16, '0')}-0000-over`;
      for (const [kind, id, f] of got.now.rows.length ? got.ops : [['line', n.id, { page, up: '', words: '', made: n.at }] as Op]) {
        const says = kind === 'line' ? f as Fields<'line'> : null, line = says && { ...says, ...(says.words ? { words: this.back(says.words) } : {}), up: as(says.up ?? ''), at: says.up ? null : as(id) === n.id && n.quote ? { ...spot, before: n.before, after: n.after, w: 1 } : spot, made: n.at + Number(as(id) !== n.id), gone: 0 };
        if (line && !says!.up) tops.set(page, [...tops.get(page) ?? [], line]);
        rows.push([stamp, kind, line ? as(id) : id, line ?? f]);
      }
      Object.assign(n, { thing, spot: spot.slug, lines: got.now.rows.length ? got.now.rows.map(([id]) => as(id)) : [n.id], own: '-' });
      this.due?.add(page); made.add(n);
    }
    // After what is on the page already, in the order they were written.
    for (const [page, all] of tops) for (const [i, pos] of spread(s.lastPos(page), null, all.length).entries()) all[i].pos = pos;
    if (rows.length) s.settle(rows);
    if (!heard.length) return;
    await this.look();
    const now = here();
    for (const n of heard) {
      const h = now.get(n.id);
      // One that has just come says the same as there, though it may be written in another way: unless something stands under it that is not of there.
      if (h) Object.assign(n, { own: !made.has(n) ? n.own : h.last > n.edited || h.rows.some((r) => !n.lines.includes(r.line.id)) ? '' : idOf(h.note.text), lines: h.rows.map((r) => r.line.id), thing: h.note.thing, spot: h.note.spot });
      mine.over.set(n.id, { edited: n.edited, own: n.own, lines: n.lines, thing: n.thing, spot: n.spot, text: '' });
    }
  }

  // a section that was sent -----------------------------------------------------------------------------------------------

  /** It is shown once, while it is still what someone is reading. */
  private show(): void {
    const { now } = this.hub, at = now?.at ?? 0, t = Date.now(), seen = Math.max(this.mine!.seen, ...[...this.files.values()].map(({ all }) => all.seen));
    if (!now || at <= seen || at <= this.showing || t - at > LATE || at > t + AHEAD || this.o.hub.locked(now.doc)) return;
    this.showing = at;
    void this.section(now).then((to) => this.onNow(to, () => { if (this.mine && this.mine.seen < at) { this.mine.seen = at; void this.write(); } })).catch(() => { this.showing = 0; });
  }
  /** The document as a thing of ours, and where on it that is. */
  private async section(now: Now): Promise<Shown> {
    const { hub, taker } = this.o, title = now.title || basename(now.doc), id = taker.url(hubTo(now.doc), { title });
    let doc = await hub.parts(now.doc).catch(() => null);
    if (!doc) {
      // It is not on this computer: its headings are all there is of it.
      const html = headings(title, now.sections);
      await mkdir(taker.small, { recursive: true });
      await writeFile(join(taker.small, `${id}.html`), html);
      doc = saidIn(html, 'html');
    }
    const s = meant(doc, now.slug, now.heading), at: Spot = { slug: s?.slug ?? '', heading: s?.heading ?? now.heading };
    return { at: `t:${id}`, on: now.quote ? { ...at, exact: now.quote, before: now.before, after: now.after, w: 1 } : at };
  }
}
