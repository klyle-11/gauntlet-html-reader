// Everything Outline knows, in memory: lines, things (a picture, a film, a page, a passage…) and libraries. Each is a set of
// fields; the later change wins, field by field, in whatever order changes arrive, so any number of apps and windows can
// write at once and all come to the same page. The app keeps one of these and so does its window, which therefore never
// has to ask for anything it is about to show.
import { alike, byWhom, dayAt, isDay, isPage, isStamp, newest, stampTime } from './bits.ts';
import { places } from './words.ts';

export type Kind = 'line' | 'thing' | 'place';

/** Where on something a line or a passage is: words of it, a spot on a picture, a page, a moment. All of it is optional. */
export interface Spot {
  /** The part of a document it is at, by the document's own heading. */
  block?: string; slug?: string; heading?: string;
  /** The words it is on, and the words either side of them, so they are found again when the document changes. */
  exact?: string; before?: string; after?: string;
  /** Where it was put: on a picture or a PDF's page, parts of its width and height; loose on a page, of the column's width and in pixels. */
  x?: number; y?: number; w?: number; h?: number;
  page?: number;
  t?: number; end?: number;
}

/** How large a heading is, 1 to 6; 0 for any other line. */
export const rank = (look: string): number => (/^h[1-6]$/.test(look) ? Number(look[1]) : 0);

export interface Line {
  id: string;
  /** The page it is on (d:<day>, l:<library>, o:<library> for what is said about it, t:<thing>, edge), the line it is under, and its place among its neighbours. */
  page: string; up: string; pos: string;
  /** '' a plain line, h1 to h6 headings, li a point, ol a numbered one, todo, quote, code (code:ts says in what), hr a rule. */
  look: string;
  /** Here, and here only: how many times as large its words are, and how wide each of its things, as a part of the column (size.ts). */
  size: number; wide: Record<string, number>;
  words: string; things: string[]; at: Spot | null;
  made: number; fold: boolean; done: boolean; gone: number;
  /** An outline this line is the item of stands open here, its lines under it (item.ts). */
  open: boolean;
  /**
   * The line this one also is. One line can stand in many places. It has the words it was put here with, and follows the
   * other's for as long as they still say the same thing; changed here (`grown`), it goes its own way, and the other keeps
   * what was written there. Done is done everywhere.
   */
  same: string; grown: boolean;
  /** Of these things of the line (or of itself), everything they remember is shown here, not only what was written here. */
  show: string[];
  /** Written on a thing: the line the thing stood in then. It is seen there; elsewhere it waits to be asked for. */
  in: string;
  /** The day it comes back, when it was asked to, and after how many days that is (again.ts). */
  back: string; gap: number;
  /** What others put for the same words without knowing of these, until someone chooses (both.ts). */
  others: Other[];
}
/** What a line says elsewhere: on which computer that was written, and when. */
export interface Other { words: string; by: string; at: number }
/**
 * Of which words others were made: the mark of the change that stood, 0 when it was one's own last; or all of them, where
 * several were put together. What came by way of another app has marks that may be in no log here: after "=" that of the
 * version these words are, after "~" one until which all that its writer wrote is in them.
 */
export type Of = 0 | string | (0 | string)[];
/** Those marks of what came by way of other apps, as they stand in a log. */
export const cameIn = (of: unknown): string[] => (Array.isArray(of) ? of.filter((x): x is string => typeof x === 'string' && /^[=~]/.test(x) && isStamp(x.slice(1))).slice(0, 60) : []);
/** Whether one of these, all the same words, is among what the writer of that mark had written by then. */
export const isIn = (these: string[], until: string): boolean => these.some((st) => byWhom(st) === byWhom(until) && st <= until);
/** What is in words made of ones with these marks. */
export const inThere = (came: string[]): string[] => newest(came.map((x) => x.slice(1))).map((x) => `~${x}`);
/** What a line said once, the mark of that change, and what it was made of: an older Outline does not say that. */
export interface Version { stamp: string; words: string; of?: Of }

export type ThingKind = 'picture' | 'film' | 'sound' | 'pdf' | 'doc' | 'page' | 'piece' | 'file';
export const THING_KINDS: ThingKind[] = ['picture', 'film', 'sound', 'pdf', 'doc', 'page', 'piece', 'file'];

export interface Thing {
  id: string; kind: ThingKind;
  /** The page it came from, and the address of the thing itself when that is another. */
  url: string; src: string;
  /** Its own copy here, as a path in the Outline folder. */
  file: string; hash: string; bytes: number; mime: string;
  title: string; by: string; site: string; about: string;
  w: number; h: number; secs: number;
  /** Its colours, the most of it first. */
  tint: string[];
  /** A small picture of it has been made. */
  thumb: number;
  /** A piece: of what, where in it, and its words. */
  of: string; spot: Spot | null; words: string;
  /** Words taken from a page, as they were formatted there: Markdown, read only by passage.ts. And, of a chat, who said what. */
  md: string; turns: Turn[];
  /** The app that brought it. */
  via: string;
  /** Looked at by itself, everything written on it before today is shown as well. */
  show: boolean;
  made: number; gone: number;
}

/** One turn of a chat: whose it is, what that one is called on the page (words only), and what was said, as Markdown. */
export interface Turn { role: 'user' | 'assistant'; by: string; md: string }
/** A passage as Markdown is no longer than this, and a chat has no more turns; longer, it is left out whole, never cut in the middle of a table. */
export const MOST_MD = 60_000, MOST_TURNS = 60;
/** The plain words of a passage are no longer than this: longer, they are cut there. */
export const MOST_WORDS = 100_000;
export const mdOf = (v: unknown): string | undefined => (typeof v !== 'string' ? undefined : v.length > MOST_MD ? '' : v.replace(/\0/g, ''));
/** Words that were changed are no longer formatted as the page had them: how they were formatted is forgotten with them, or the old words would go on being shown. */
export const stale = (t: Pick<Thing, 'md' | 'turns'>): { md?: string; turns?: Turn[] } => (t.md || t.turns.length ? { md: '', turns: [] } : {});
export function turnsOf(v: unknown): Turn[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const all = v.flatMap((x): Turn[] => (x && typeof x === 'object' && typeof x.md === 'string' && x.md.trim() ? [{ role: x.role === 'user' ? 'user' : 'assistant', by: (typeof x.by === 'string' ? x.by : '').replace(/[\0-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120), md: x.md.replace(/\0/g, '') }] : []));
  return all.length > MOST_TURNS || all.reduce((n, t) => n + t.md.length, 0) > MOST_MD ? [] : all;
}

export interface Place {
  id: string; name: string; tint: string; pos: string; made: number; gone: number;
  /** What is shown under its name of what was said about it: notes, refs, pieces. */
  show: string[];
}

export interface Kinds { line: Line; thing: Thing; place: Place }
export type Fields<K extends Kind = Kind> = Partial<Omit<Kinds[K], 'id'>>;
export type Op = { [K in Kind]: [K, string, Fields<K>] }[Kind];
/** What changed, for whoever is showing it. `from` is the window that did it, or '' for a file or the app itself. */
export interface Change { from: string; ops: Op[] }

// Everything read from a file is checked: another program, or a broken disk, could have written anything there.
const str = (most: number) => (v: unknown): string | undefined => (typeof v === 'string' ? v.slice(0, most) : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const yes = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const id = (v: unknown): string | undefined => (typeof v === 'string' && ID.test(v) ? v : v === '' ? '' : undefined);
const list = (most: number, each: (v: unknown) => string | undefined) => (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.slice(0, most).flatMap((x) => each(x) || []) : undefined;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const web = (v: unknown): string | undefined => (v === '' ? '' : typeof v === 'string' && v.length < 8000 && /^(https?|hub):\/*[^\s/]/i.test(v) ? v : undefined);
const inside = (v: unknown): string | undefined => (v === '' ? '' : typeof v === 'string' && v.length < 1000 && !/(^|\/)\.\.?(\/|$)|^\/|[\0\\]|^[a-z]:/i.test(v) ? v : undefined);
const colour = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) ? v : undefined);
const signed = (v: unknown): number | undefined => (typeof v === 'number' && Math.abs(v) < 1e6 ? v : undefined);
export function spotOf(v: unknown): Spot | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, unknown> = {}, from = v as Record<string, unknown>;
  for (const [k, most] of [['block', 80], ['slug', 300], ['heading', 300], ['exact', 20000], ['before', 300], ['after', 300]] as const) if (typeof from[k] === 'string') out[k] = (from[k] as string).slice(0, most);
  for (const k of ['x', 'y', 'w', 'h', 'page', 't', 'end']) { const n = signed(from[k]); if (n !== undefined) out[k] = n; }
  return out as Spot;
}

const others = (v: unknown): Other[] | undefined => (Array.isArray(v) ? v.slice(0, 9).flatMap((x) => (x && typeof x === 'object' && typeof x.words === 'string' ? [{ words: x.words.slice(0, 200_000), by: String(x.by ?? '').slice(0, 80), at: num(x.at) ?? 0 }] : [])) : undefined);
const wide = (v: unknown): Record<string, number> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, w]) => ID.test(k) && typeof w === 'number' && w > 0 && w <= 4).slice(0, 500)) as Record<string, number> : undefined);
const NONE: Record<string, number> = Object.freeze({});

type Check = (v: unknown) => unknown;
const FIELDS: { [K in Kind]: Record<string, Check> } = {
  line: { page: (v) => (isPage(v) ? v : undefined), up: id, pos: (v) => (typeof v === 'string' && /^[0-9a-z]{1,400}$/.test(v) ? v : undefined), look: (v) => (typeof v === 'string' && /^(|h[1-6]|li|ol|todo|quote|code(:[\w+#.-]{1,24})?|hr)$/.test(v) ? v : undefined), size: (v) => (typeof v === 'number' && v >= .4 && v <= 9 ? v : undefined), wide, words: str(200_000), things: list(500, id), at: spotOf, made: num, fold: yes, done: yes, gone: num, open: yes, same: id, grown: yes, show: list(500, id), in: id, back: (v) => (v === '' || (typeof v === 'string' && isDay(v)) ? v : undefined), gap: num, others },
  thing: { kind: (v) => (THING_KINDS.includes(v as ThingKind) ? v : undefined), url: web, src: web, file: inside, hash: str(80), bytes: num, mime: str(120), title: str(600), by: str(300), site: str(200), about: str(8000), w: num, h: num, secs: num, tint: list(8, colour), thumb: num, of: id, spot: spotOf, words: str(MOST_WORDS), md: mdOf, turns: turnsOf, via: str(60), show: yes, made: num, gone: num },
  place: { name: str(200), tint: (v) => (v === '' ? '' : colour(v)), pos: (v) => (typeof v === 'string' && /^[0-9a-z]{1,400}$/.test(v) ? v : undefined), made: num, gone: num, show: list(8, id) },
};
// With nothing else in them: a field called "constructor" is not one of ours.
for (const k of Object.keys(FIELDS) as Kind[]) FIELDS[k] = Object.assign(Object.create(null), FIELDS[k]);
/** All the fields there are, by name: what was kept by a version that knew fewer, or made something else of them, has to be read again. */
export const SHAPE = 'words after gone; ' + (Object.keys(FIELDS) as Kind[]).map((k) => `${k} ${Object.keys(FIELDS[k]).join(' ')}`).join('; ');
export function clean<K extends Kind>(kind: K, given: unknown): Fields<K> {
  const out: Record<string, unknown> = {}, checks = FIELDS[kind];
  if (given && typeof given === 'object') for (const k in given) {
    const v = checks[k]?.((given as Record<string, unknown>)[k]);
    if (v !== undefined) out[k] = v;
  }
  return out as Fields<K>;
}

export const EMPTY: { [K in Kind]: () => Kinds[K] } = {
  line: () => ({ id: '', page: '', up: '', pos: 'i', look: '', size: 1, wide: NONE, words: '', things: [], at: null, made: 0, fold: false, done: false, gone: 0, open: false, same: '', grown: false, show: [], in: '', back: '', gap: 0, others: [] }),
  thing: () => ({ id: '', kind: 'file', url: '', src: '', file: '', hash: '', bytes: 0, mime: '', title: '', by: '', site: '', about: '', w: 0, h: 0, secs: 0, tint: [], thumb: 0, of: '', spot: null, words: '', md: '', turns: [], via: '', show: false, made: 0, gone: 0 }),
  place: () => ({ id: '', name: '', tint: '', pos: 'i', made: 0, gone: 0, show: [] }),
};

const FIRST: { [K in Kind]: Record<string, unknown> } = { line: { ...EMPTY.line() }, thing: { ...EMPTY.thing() }, place: { ...EMPTY.place() } };
/** What of a record is not as it is at first: all there is to say of it to a window that opens. */
export function said(kind: Kind, r: Kinds[Kind]): Record<string, unknown> {
  const out: Record<string, unknown> = {}, first = FIRST[kind];
  for (const k in r) {
    const v = (r as unknown as Record<string, unknown>)[k];
    if (k === 'id' || v === first[k] || (Array.isArray(v) ? !v.length : k === 'wide' && !Object.keys(v as object).length)) continue;
    out[k] = v;
  }
  return out;
}

/** The same page under two addresses is one page: the parts of an address that only say how one got there are left out. */
export function canonical(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|igsh|igshid|mc_|ref_src|ref_url|si$|feature$|spm$|_ga|_gl)/i.test(k)) u.searchParams.delete(k);
    if (!/^#[!/]/.test(u.hash) && u.protocol !== 'hub:') u.hash = '';
    return u.href.replace(/^http:/, 'https:').replace('://www.', '://').replace(/\/$/, '');
  } catch { return url; }
}

const add = <K>(map: Map<K, Set<string>>, key: K, value: string): void => { const s = map.get(key); if (s) s.add(value); else map.set(key, new Set([value])); };
const drop = <K>(map: Map<K, Set<string>>, key: K, value: string): void => { const s = map.get(key); if (s?.delete(value) && !s.size) map.delete(key); };

const alikeIn = (a: unknown, b: unknown): boolean => a === b || (typeof b === 'object' && b !== null && JSON.stringify(a) === JSON.stringify(b));
/** Whether a change is to something that lines and things are listed by. Most are only to a line's words. */
const listed = (kind: Kind, r: Kinds[Kind], won: Record<string, unknown>): boolean => (kind === 'line'
  ? won.page !== undefined || won.gone !== undefined || won.made !== undefined || won.same !== undefined || won.back !== undefined || won.things !== undefined || (won.words !== undefined && ((r as Line).words.includes('[[') || (won.words as string).includes('[[')))
  : kind === 'thing' && (won.of !== undefined || won.gone !== undefined || won.kind !== undefined || won.url !== undefined || won.src !== undefined || won.file !== undefined || won.hash !== undefined));

/** Whether there can be such a record. */
export const isNamed = (kind: unknown, name: unknown): boolean => typeof kind === 'string' && Object.hasOwn(FIELDS, kind) && typeof name === 'string' && ID.test(name);
/** A change as it is kept and passed on: when and by whom, what, and the fields' new values. */
export type Row = [stamp: string, kind: Kind, id: string, fields: Record<string, unknown>];

export class Model {
  readonly lines = new Map<string, Line>();
  readonly things = new Map<string, Thing>();
  readonly libraries = new Map<string, Place>();
  /** Lines by page; what names a line, a thing, a library or a day; pieces by what they are of; lines by the day they were made. */
  readonly pages = new Map<string, Set<string>>();
  readonly uses = new Map<string, Set<string>>();
  readonly pieces = new Map<string, Set<string>>();
  readonly made = new Map<string, Set<string>>();
  /** The lines that are also another, by that one. */
  readonly twins = new Map<string, Set<string>>();
  /** The lines that were asked to come back. */
  readonly backs = new Set<string>();
  readonly byUrl = new Map<string, string>();
  readonly byHash = new Map<string, string>();
  /** When each field of each record was last changed, and by whom. */
  protected readonly stamps: { [K in Kind]: Map<string, Record<string, string>> } = { line: new Map(), thing: new Map(), place: new Map() };
  protected of(kind: Kind): Map<string, Kinds[Kind]> { return (kind === 'line' ? this.lines : kind === 'thing' ? this.things : this.libraries) as Map<string, Kinds[Kind]>; }

  /** A change that is new here is taken in; what of it was new comes back. `settled`: whoever tells of it knows all the others, and has said what comes of them. */
  take(stamp: string, kind: unknown, name: unknown, fields: unknown, settled = false): Row | null {
    if (!isNamed(kind, name)) return null;
    const won = this.apply(stamp, kind as Kind, name as string, clean(kind as Kind, fields), settled);
    return won && [stamp, kind as Kind, name as string, won];
  }

  private apply(stamp: string, kind: Kind, name: string, fields: Record<string, unknown>, settled: boolean): Record<string, unknown> | null {
    const map = this.of(kind), all = this.stamps[kind], was = map.get(name);
    let stamps = all.get(name);
    if (!stamps) all.set(name, stamps = {});
    if (!was) { for (const k in fields) stamps[k] = stamp; this.begin(kind, name, fields, stamp); return fields; }
    const won: Record<string, unknown> = {}, had = was as unknown as Record<string, unknown>;
    let any = false;
    for (const k in fields) {
      if (stamps[k] !== undefined && stamps[k] >= stamp) continue;
      stamps[k] = stamp;
      if (alikeIn(had[k], fields[k])) continue;
      won[k] = fields[k]; any = true;
    }
    // Someone wrote in a line that another had taken away before, and did not know of that: it is there again, with the words.
    if (!settled && kind === 'line' && (won.gone ?? had.gone) && stamps.words > stamps.gone) { stamps.gone = stamps.words; if (had.gone) won.gone = 0; else delete won.gone; any = Object.keys(won).length > 0; }
    if (!any) return null;
    this.set(kind, was, won);
    return won;
  }
  /**
   * A record as the app has it, all of it: what is not said is as it is at first. Which of two changes is the later one the
   * app has settled, so nothing is remembered here of when they were made: whatever it says after this is newer.
   */
  whole(kind: Kind, name: string, fields: Record<string, unknown>): Record<string, unknown> | null {
    const was = this.of(kind).get(name) as unknown as Record<string, unknown> | undefined;
    this.stamps[kind].delete(name);
    if (!was) { this.begin(kind, name, fields); return fields; }
    const now: Record<string, unknown> = { ...EMPTY[kind](), ...fields }, won: Record<string, unknown> = {};
    let any = false;
    for (const k in now) if (k !== 'id' && !alikeIn(was[k], now[k])) { won[k] = now[k]; any = true; }
    if (!any) return null;
    this.set(kind, was as unknown as Kinds[Kind], won);
    return won;
  }
  /** A record as it was known when the logs were last read: its fields, and when each was changed, `stamp` where it is not said (Store.recall). */
  protected known(kind: unknown, name: unknown, fields: unknown, stamp: string, other: Record<string, string> = {}): void {
    if (!isNamed(kind, name)) return;
    const f = clean(kind as Kind, fields) as Record<string, unknown>, stamps: Record<string, string> = {};
    for (const k in f) stamps[k] = other[k] ?? stamp;
    this.stamps[kind as Kind].set(name as string, stamps);
    this.begin(kind as Kind, name as string, f, stamp);
  }
  /** Nothing is known any more. */
  protected clear(): void { for (const all of [this.lines, this.things, this.libraries, this.pages, this.uses, this.pieces, this.made, this.twins, this.backs, this.byUrl, this.byHash, ...Object.values(this.stamps)]) all.clear(); }
  private begin(kind: Kind, name: string, fields: Record<string, unknown>, stamp = ''): void {
    const now = Object.assign(EMPTY[kind](), fields) as Kinds[Kind];
    now.id = name;
    if (!now.made && stamp) now.made = stampTime(stamp);
    this.of(kind).set(name, now);
    this.enlist(kind, now);
  }
  /** Pages that a line was taken from, since it was last told what changed. */
  readonly left = new Set<string>();
  private set(kind: Kind, r: Kinds[Kind], won: Record<string, unknown>): void {
    const lists = listed(kind, r, won);
    if (won.page !== undefined) this.left.add((r as Line).page);
    if (lists) this.unlist(kind, r);
    Object.assign(r, won);
    if (lists) this.enlist(kind, r);
  }

  private enlist(kind: Kind, r: Kinds[Kind]): void {
    if (kind === 'line') {
      const l = r as Line;
      if (l.same) add(this.twins, l.same, l.id);
      if (l.back) this.backs.add(l.id); else this.backs.delete(l.id);
      if (l.gone || !l.page) return;
      add(this.pages, l.page, l.id);
      add(this.made, dayAt(l.made), l.id);
      for (const to of named(l)) add(this.uses, to, l.id);
    } else if (kind === 'thing') {
      const t = r as Thing;
      if (t.of) add(this.pieces, t.of, t.id);
      if (t.gone) return;
      // What came as a file of its own has the address of where it was seen. It is not that page, unless it says where it is itself; nor while the file is still being written, when only its size is known.
      if (t.url && t.kind !== 'piece' && (t.src || !(t.file || t.bytes))) this.byUrl.set(canonical(t.src || t.url), t.id);
      if (t.hash) this.byHash.set(t.hash, t.id);
    }
  }
  private unlist(kind: Kind, r: Kinds[Kind]): void {
    if (kind === 'line') {
      const l = r as Line;
      if (l.same) drop(this.twins, l.same, l.id);
      drop(this.pages, l.page, l.id);
      drop(this.made, dayAt(l.made), l.id);
      for (const to of named(l)) drop(this.uses, to, l.id);
    } else if (kind === 'thing') {
      const t = r as Thing;
      if (t.of) drop(this.pieces, t.of, t.id);
      if (t.url && this.byUrl.get(canonical(t.src || t.url)) === t.id) this.byUrl.delete(canonical(t.src || t.url));
      if (t.hash && this.byHash.get(t.hash) === t.id) this.byHash.delete(t.hash);
    }
  }

  // reading ------------------------------------------------------------------------------------------------------------

  /**
   * A page's lines in reading order, each with how deep it is. A line whose parent was taken away stays where its parent
   * was; one that is under itself (two apps moved two lines into each other) stands at the top, with what is under it.
   */
  page(page: string, cut?: Set<string>): { line: Line; depth: number }[] {
    const under = new Map<string, { key: string; line: Line }[]>(), here = this.pages.get(page) ?? new Set<string>(), over = (l: Line): string => (cut?.has(l.id) ? '' : l.up);
    for (const n of here) {
      const line = this.lines.get(n)!;
      let up = over(line), key = line.pos;
      for (let at = up, live = false, steps = 0; at; steps++) {
        if (at === n || steps > 200) { if (!cut) return this.page(page, this.round(here)); up = ''; break; }
        const l = this.lines.get(at);
        if (!l) { if (!live) up = ''; break; }
        if (!live && here.has(at)) { up = at; live = true; }
        if (!live) { key = `${l.pos}!${key}`; up = over(l); }   // "!" sorts before every place
        at = over(l);
      }
      const kin = under.get(up);
      if (kin) kin.push({ key, line }); else under.set(up, [{ key, line }]);
    }
    const out: { line: Line; depth: number }[] = [];
    const go = (up: string, depth: number): void => {
      const kin = under.get(up);
      if (!kin) return;
      kin.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.line.id < b.line.id ? -1 : 1));
      for (const { line } of kin) { out.push({ line: this.seen(line), depth }); go(line.id, depth + 1); }
    };
    go('', 0);
    return out;
  }

  /** Lines whose parent does not count, because going up from them leads back to them. One that was taken away has the least to say about where the others stand. */
  private round(here: Set<string>): Set<string> {
    const cut = new Set<string>(), seen = new Set(['']);
    for (const n of here) {
      const way = new Set<string>();
      let at = n;
      while (!seen.has(at) && !way.has(at)) { way.add(at); at = this.lines.get(at)?.up ?? ''; }
      if (way.has(at)) { const all = [...way], ring = all.slice(all.indexOf(at)), away = ring.filter((id) => !here.has(id)).sort(); for (const id of away.length ? [away[0]] : ring) cut.add(id); }
      for (const id of way) seen.add(id);
    }
    return cut;
  }

  /** A line as it is read where it stands: its own words, or those of the line it also is. */
  line(id: string): Line | undefined { const l = this.lines.get(id); return l && this.seen(l); }
  seen(l: Line): Line {
    if (!l.same) return l;
    const of = this.lines.get(this.says(l.id)), done = this.lines.get(this.root(l.id))?.done ?? l.done;
    return !of || of === l ? (l.done === done ? l : { ...l, done }) : { ...l, words: of.words, things: of.things, done };
  }
  /** The line whose words a line shows. */
  says(id: string): string {
    for (let n = 0; n < 50; n++) {
      const l = this.lines.get(id), of = l?.same && !l.grown ? this.lines.get(l.same) : undefined;
      if (!of || !(l!.words || of.words ? alike(l!.words, of.words) : l!.things.some((t) => of.things.includes(t)))) break;
      id = of.id;
    }
    return id;
  }
  /** The line it was first. */
  root(id: string): string { for (let n = 0; n < 50; n++) { const l = this.lines.get(id); if (!l?.same || !this.lines.has(l.same)) break; id = l.same; } return id; }
  /** Every place a line stands, the first one first, those taken away left out. */
  family(id: string): Line[] {
    const all = [this.root(id)], seen = new Set(all);
    for (const n of all) for (const t of this.twins.get(n) ?? []) if (!seen.has(t)) { seen.add(t); all.push(t); }
    return all.map((n) => this.lines.get(n)!).filter((l) => !l.gone && l.page);
  }

  /** Every line under a line, however deep. */
  under(id: string): string[] {
    const l = this.lines.get(id), out: string[] = [];
    if (l) for (const { line } of this.page(l.page)) if (line.up === id || out.includes(line.up)) out.push(line.id);
    return out;
  }
  /** The last place on a page, to put something after everything else. */
  lastPos(page: string, up = ''): string | null {
    let last: string | null = null;
    for (const n of this.pages.get(page) ?? []) { const l = this.lines.get(n)!; if (l.up === up && (last === null || l.pos > last)) last = l.pos; }
    return last;
  }

  /** When one field of it was last changed, and by whom: '' when it never was. */
  stamp(kind: Kind, id: string, field: string): string { return this.stamps[kind].get(id)?.[field] ?? ''; }
  /** When a record was last changed, in any of its fields. */
  when(kind: Kind, id: string): number { const last = this.last(kind, id); return last ? stampTime(last) : 0; }
  /** And by whom. */
  by(kind: Kind, id: string): string { return this.last(kind, id).slice(22); }
  private last(kind: Kind, id: string): string { let last = ''; const all = this.stamps[kind].get(id); for (const k in all) if (all[k] > last) last = all[k]; return last; }

  /** Days with anything on them, in order. */
  days(): string[] { return [...this.pages.keys()].filter((p) => p.startsWith('d:')).map((p) => p.slice(2)).sort(); }

}

/** What a line names: its things, and the libraries, lines, things and days in its words. */
export const named = (l: Line): string[] => { const out = l.words.includes('[[') ? places(l.words) : []; for (const t of l.things) out.push(`t:${t}`); return out; };
