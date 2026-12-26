// Everything Outline knows, in memory: lines, things (a picture, a film, a page, a passage…) and libraries. Each is a set of
// fields; the later change wins, field by field, in whatever order changes arrive, so any number of apps and windows can
// write at once and all come to the same page. The app keeps one of these and so does its window, which therefore never
// has to ask for anything it is about to show.
import { alike, dayOf, isDay, isPage, stampTime } from './bits.ts';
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
}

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
  /** The app that brought it. */
  via: string;
  /** Looked at by itself, everything written on it before today is shown as well. */
  show: boolean;
  made: number; gone: number;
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

const wide = (v: unknown): Record<string, number> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, w]) => ID.test(k) && typeof w === 'number' && w > 0 && w <= 4).slice(0, 500)) as Record<string, number> : undefined);
const NONE: Record<string, number> = Object.freeze({});

type Check = (v: unknown) => unknown;
const FIELDS: { [K in Kind]: Record<string, Check> } = {
  line: { page: (v) => (isPage(v) ? v : undefined), up: id, pos: (v) => (typeof v === 'string' && /^[0-9a-z]{1,400}$/.test(v) ? v : undefined), look: (v) => (typeof v === 'string' && /^(|h[1-6]|li|ol|todo|quote|code(:[\w+#.-]{1,24})?|hr)$/.test(v) ? v : undefined), size: (v) => (typeof v === 'number' && v >= .4 && v <= 9 ? v : undefined), wide, words: str(200_000), things: list(500, id), at: spotOf, made: num, fold: yes, done: yes, gone: num, open: yes, same: id, grown: yes, show: list(500, id), in: id, back: (v) => (v === '' || (typeof v === 'string' && isDay(v)) ? v : undefined), gap: num },
  thing: { kind: (v) => (THING_KINDS.includes(v as ThingKind) ? v : undefined), url: web, src: web, file: inside, hash: str(80), bytes: num, mime: str(120), title: str(600), by: str(300), site: str(200), about: str(8000), w: num, h: num, secs: num, tint: list(8, colour), thumb: num, of: id, spot: spotOf, words: str(100_000), via: str(60), show: yes, made: num, gone: num },
  place: { name: str(200), tint: (v) => (v === '' ? '' : colour(v)), pos: (v) => (typeof v === 'string' && /^[0-9a-z]{1,400}$/.test(v) ? v : undefined), made: num, gone: num, show: list(8, id) },
};
export function clean<K extends Kind>(kind: K, given: unknown): Fields<K> {
  const out: Record<string, unknown> = {};
  if (given && typeof given === 'object') for (const [k, check] of Object.entries(FIELDS[kind])) {
    if (!Object.hasOwn(given, k)) continue;
    const v = check((given as Record<string, unknown>)[k]);
    if (v !== undefined) out[k] = v;
  }
  return out as Fields<K>;
}

export const EMPTY: { [K in Kind]: () => Kinds[K] } = {
  line: () => ({ id: '', page: '', up: '', pos: 'i', look: '', size: 1, wide: NONE, words: '', things: [], at: null, made: 0, fold: false, done: false, gone: 0, open: false, same: '', grown: false, show: [], in: '', back: '', gap: 0 }),
  thing: () => ({ id: '', kind: 'file', url: '', src: '', file: '', hash: '', bytes: 0, mime: '', title: '', by: '', site: '', about: '', w: 0, h: 0, secs: 0, tint: [], thumb: 0, of: '', spot: null, words: '', via: '', show: false, made: 0, gone: 0 }),
  place: () => ({ id: '', name: '', tint: '', pos: 'i', made: 0, gone: 0, show: [] }),
};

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
  protected stamps = new Map<string, Record<string, string>>();

  /** A change that is new here is taken in; what of it was new comes back. */
  take(stamp: string, kind: unknown, name: unknown, fields: unknown): Row | null {
    if (typeof kind !== 'string' || !Object.hasOwn(FIELDS, kind) || typeof name !== 'string' || !ID.test(name)) return null;
    const won = this.apply(stamp, kind as Kind, name, clean(kind as Kind, fields));
    return won && [stamp, kind as Kind, name, won];
  }

  private apply(stamp: string, kind: Kind, name: string, fields: Record<string, unknown>): Record<string, unknown> | null {
    const map = (kind === 'line' ? this.lines : kind === 'thing' ? this.things : this.libraries) as Map<string, Kinds[Kind]>;
    const key = `${kind}/${name}`, stamps = this.stamps.get(key) ?? {}, was = map.get(name);
    const won: Record<string, unknown> = {};
    let any = false;
    for (const [k, v] of Object.entries(fields)) {
      if (stamps[k] && stamps[k] >= stamp) continue;
      stamps[k] = stamp;
      const old = (was as unknown as Record<string, unknown> | undefined)?.[k];
      if (was && (old === v || (typeof v === 'object' && JSON.stringify(old) === JSON.stringify(v)))) continue;
      won[k] = v; any = true;
    }
    this.stamps.set(key, stamps);
    if (!any && was) return null;
    if (was) this.unlist(kind, was);
    const now = Object.assign(was ?? { ...EMPTY[kind](), id: name }, won) as Kinds[Kind];
    if (!now.made) now.made = stampTime(stamp);
    map.set(name, now);
    this.enlist(kind, now);
    return won;
  }

  private enlist(kind: Kind, r: Kinds[Kind]): void {
    if (kind === 'line') {
      const l = r as Line;
      if (l.same) add(this.twins, l.same, l.id);
      if (l.back) this.backs.add(l.id); else this.backs.delete(l.id);
      if (l.gone || !l.page) return;
      add(this.pages, l.page, l.id);
      add(this.made, dayOf(l.made), l.id);
      for (const to of named(l)) add(this.uses, to, l.id);
    } else if (kind === 'thing') {
      const t = r as Thing;
      if (t.of) add(this.pieces, t.of, t.id);
      if (t.gone) return;
      if (t.url && t.kind !== 'piece') this.byUrl.set(canonical(t.src || t.url), t.id);
      if (t.hash) this.byHash.set(t.hash, t.id);
    }
  }
  private unlist(kind: Kind, r: Kinds[Kind]): void {
    if (kind === 'line') {
      const l = r as Line;
      if (l.same) drop(this.twins, l.same, l.id);
      drop(this.pages, l.page, l.id);
      drop(this.made, dayOf(l.made), l.id);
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
   * was; one that is under itself (two apps moved two lines into each other) stands at the top.
   */
  page(page: string): { line: Line; depth: number }[] {
    const under = new Map<string, { key: string; line: Line }[]>(), here = this.pages.get(page) ?? new Set<string>();
    for (const n of here) {
      const line = this.lines.get(n)!;
      let up = line.up, key = line.pos;
      for (let at = up, live = false, steps = 0; at; steps++) {
        const over = this.lines.get(at);
        if (!over || at === n || steps > 200) { up = ''; break; }
        if (!live && here.has(at)) { up = at; live = true; }
        if (!live) { key = `${over.pos}!${key}`; up = over.up; }   // "!" sorts before every place
        at = over.up;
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

  /** Days with anything on them, in order. */
  days(): string[] { return [...this.pages.keys()].filter((p) => p.startsWith('d:')).map((p) => p.slice(2)).sort(); }

}

/** What a line names: its things, and the libraries, lines, things and days in its words. */
export const named = (l: Line): string[] => [...l.things.map((t) => `t:${t}`), ...places(l.words)];
