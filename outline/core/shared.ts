// The outlines here and the hub's are the same ones. Each of the apps keeps a file in Shared/Outline that it writes whole,
// outlines-2-<who>.json is ours, and only reads the others' (blocks.ts says what is in one). What is written in the hub is
// on the page here a moment later, under the same names, and the other way round; and so with any other app that keeps such
// a file, as the first Outline does.
//
// A line here is a block there. Of each thing said about it the later one counts, by the time that stands beside it there
// and in our logs: what is taken over keeps the time it had, so nobody takes it for a change of ours. Both sides know
// things the other has no word for: how large words are, that a line stands elsewhere too, a hub's note as the hub keeps
// it. Those stay as they are when the words round them change on the other side.
//
// Where the same line was changed in both, the words are put together (met.ts), as far as the other app says that it can
// do so too, and that it reads numbers, marks, code and tables (`knows`). An older one is written to as it always was.
import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { agreed, calm, headed, seated, type Heads, type Seat, type Their } from './agree.ts';
import { after, between, clamp, cut, dayName, hubAt, hubNote, hubTo, idOf, isDay, since, squash, stampTime } from './bits.ts';
import { asWords, blockText, fenced, heard, heardAll, into, isOn, kindOf, MOST, pathsIn, piecesIn, pieceTo, tabled, told, toldAll, tree, whole, wholly, type Block, type Emb, type Field, type Pic, type Piece, type Reg, type Stood } from './blocks.ts';
import { merged } from './both.ts';
import { headOf, isOdd, keep, markOf, sniff } from './files.ts';
import { has, holds, madeOf, marksOf, meet, wrote } from './met.ts';
import type { Came, Outline } from './outline.ts';
import { changed } from './place.ts';
import { canonical, rank, stale, type Change, type Line, type Other, type Row, type Thing } from './store.ts';
import { told as cellsOf, worded } from './table.ts';
import { cellsBack, webOf } from './text.ts';
import { places, plain, typed, write } from './words.ts';

export const OUTLINES = /^(?:hub-outlines|outlines-[^/\\]+)\.json$/i;
const PICTURES = 'Shared/Outline/pictures', PICTURE = 25 << 20;
/** Said longer ago than this, nobody is waiting for it: what an address leads to is not looked up at once, and nobody is told that it came. */
const LONG = 86_400_000;
/** Another computer of ours has written that something was moved, and its log is not here yet: so long that is waited for. */
const LOG = 600_000;

/** What a card of theirs, or its pictures, are here. */
interface Made { things: string[]; words: string }
/** What a line is there: what each field says, since when its words or things have been so, and since when all that shows in it has. */
type View = Partial<Record<Field, [value: unknown, own: string, all: string]>>;
/** A file as it was read last: how it looked then, what it keeps back, when to read it again though it is the same, and how often that failed. Of the hub's: whether all that ours says can be read there. Of ours: what it says of each outline. */
interface File { mark: string; held: Set<string>; again: number; tries: number; knows?: boolean; says?: Map<string, string> }

const last = (...all: (string | undefined)[]): string => { let out = ''; for (const s of all) if (s && s > out) out = s; return out; };
const isWords = (kind: string): boolean => kind !== 'e' && kind !== 'pic';
/** What the words of a line say it is, there: something to do, a line across, code. */
const isSaid = (look: string): boolean => /^(todo|hr|code)/.test(look);
/** So many other versions of a line's words are told. */
const BESIDE = 3;
/** Our file first, then the hub's, which says what can be read there; then all others. */
const nth = (name: string, own: string): number => (name === own ? 0 : /^hub-/i.test(name) ? 1 : 2);
const BOX = /^\\?\[([ xX]?)\\?\](?:\s+|$)/;
/** How a file looks from outside: another one when anything was written in it. */
const markFor = (s: { size: number; mtimeMs: number; ino: number }): string => `${s.size} ${s.mtimeMs} ${s.ino}`;
const altOf = (x: Pic | undefined): string => squash(x?.alt ?? '');

export class Shared {
  private o: Outline;
  /** The folders there is a hub for, or was. */
  private dirs: string[] = [];
  private files = new Map<string, File>();
  /** Every outline, with all that any of them says of it and that is the latest. */
  private all = new Map<string, Piece>();
  /** Which of them have something to say to each other: all of it, or only what these lines say. */
  private due = new Map<string, Set<string> | null>();
  /** Those in which something was moved there that is not here yet. */
  private moved = new Set<string>();
  private begun = false;
  /** What cards of theirs are here, by what they say; the hub's own card of a thing; and where a picture is there. */
  private cards = new Map<string, Made>();
  private embs = new Map<string, Emb>();
  private paths = new Map<string, string>();
  private smalls = new Map<string, string>();
  /** Lines whose block has another name there. */
  private alias = new Map<string, string>();
  /** Blocks and outlines as they are written, for as long as they say that. */
  private texts = new WeakMap<Block, { text: string; held: boolean }>();
  private bodies = new Map<string, { text: string; held: string[] }>();
  /** What the words of a line are there, for as long as they are these. */
  private words = new Map<string, [words: string, told: string]>();
  private came = new Map<string, string[]>();
  /** Blocks of an outline whose words were changed there, as they were when the line here said the same: until that is in the line, too. */
  private old = new Map<string, Map<string, Block>>();
  private ours = new Set<string>();
  /** All that ours says can be read there: numbers, marks, code, tables, links to other outlines, and what words were made of. */
  private knows = false;
  /** The files have been read once, ours among them. */
  looked = false;
  /** What could not be brought here, or there. */
  failed = '';

  constructor(o: Outline) { this.o = o; }
  /** Whether there is anyone to share with, and it is wanted. */
  get on(): boolean { return this.dirs.length > 0 && this.o.settings.now.shares && !this.o.settings.now.paused; }
  /** Where that is; '' for nowhere. */
  get there(): string { return this.dirs[0] ?? ''; }
  /** Our file's name. */
  get own(): string { return `outlines-2-${this.o.settings.now.who}.json`; }
  /** How many outlines there are in it, and how many of them are the other apps'. */
  get size(): number { let n = 0; for (const p of this.all.values()) if (isOn(p)) n++; return n; }
  private get who(): string { return this.o.store.clock.who; }
  private foreign(stamp: string): boolean { return !this.ours.has(stamp.slice(22)); }
  /** Someone else changed it, and later than that. */
  private later(r: Reg | undefined, mine: string): r is Reg { return !!r && this.foreign(r[1]) && since(r[1]) > since(mine); }
  /** The same moment, for our own log. */
  private as(stamp: string): string { return `${stamp.slice(0, 22)}${this.who}`; }

  // the files --------------------------------------------------------------------------------------------------------

  /** Is one of those that are read. A file of another computer of ours says nothing that its log does not. */
  private reads(name: string): boolean { const who = /^outlines-2-(.+)\.json$/i.exec(name)?.[1]; return OUTLINES.test(name) && (name === this.own || !who || !(this.ours.has(who) || this.ours.has(`${who}-browser`))); }
  /** The files, as far as they are not what they were. Whether something is due then, and how long until one is to be read again. */
  async read(dirs: string[]): Promise<{ due: boolean; next: number }> {
    this.dirs = dirs.filter((d) => ['hub.json', 'hub-outlines.json'].some((n) => existsSync(join(d, n))));
    let next = Infinity;
    if (!this.on) { this.looked = true; return { due: false, next }; }
    this.ours = this.o.store.whos;
    const there = new Set<string>();
    for (const dir of this.dirs) for (const name of (await readdir(dir).catch((): string[] => [])).filter((n) => this.reads(n)).sort((a, b) => nth(a, this.own) - nth(b, this.own)).slice(0, 50)) {
      const file = join(dir, name), s = await lstat(file).catch(() => null), had = this.files.get(file), mark = s ? markFor(s) : '';
      if (!s?.isFile() || s.size > MOST.bytes) continue;
      there.add(file);
      if (had?.mark === mark && !had.tries && had.again > Date.now()) continue;
      const said = piecesIn(await readFile(file, 'utf8').catch(() => ''));
      // One that is being written is whole a moment later.
      if (!said) { const tries = had?.mark === mark ? had.tries + 1 : 1; this.files.set(file, { mark, held: had?.held ?? new Set(), again: Infinity, tries: tries < 7 ? tries : 0, ...(had?.knows === undefined ? {} : { knows: had.knows }) }); if (tries < 7) next = Math.min(next, 60 * 2 ** tries); continue; }
      const ours = name === this.own;
      this.files.set(file, { mark, held: ours ? new Set() : said.held, again: said.wait === Infinity ? Infinity : Date.now() + said.wait, tries: 0, ...(/^hub-/i.test(name) ? { knows: said.knows } : {}) });
      this.learned();
      if (ours) this.files.get(file)!.says = new Map([...said.all.values()].map((p) => [p.id, this.body(p).text]));
      next = Math.min(next, said.wait);
      for (const [id, from] of said.all) {
        const had = this.all.get(id), p = had ?? { id, made: from.made, f: {}, b: new Map() };
        if (!had) this.all.set(id, p);
        // Ours is read first: what the others say beyond that is news.
        const old = !ours && this.knows ? this.old.get(id) ?? new Map<string, Block>() : undefined, news = into(p, from, old);
        if (old?.size) this.old.set(id, old);
        if (news || !had) this.turn(id);
        if (news === 2 && !ours) this.moved.add(id);
      }
      if (!ours) this.freed(had?.held, said.held);
    }
    for (const [file, { held }] of this.files) if (!there.has(file)) { this.files.delete(file); this.freed(held); }
    this.learned();
    this.looked = true;
    if (!this.begun) { this.begun = true; for (const l of this.o.store.libraries.values()) if (!l.gone || this.all.has(l.id)) this.turn(l.id); }
    return { due: this.due.size > 0, next };
  }
  /** Blocks that are not kept back any more, or are now: what is said of them is said anew. */
  private freed(was: Set<string> = new Set(), now: Set<string> = new Set()): void {
    const ids = [...was, ...now].filter((id) => was.has(id) !== now.has(id));
    if (ids.length) for (const p of this.all.values()) for (const id of ids) { const b = p.b.get(id); if (b) { this.texts.delete(b); this.turn(p.id); } }
  }
  /** Whether the hub reads all of it, as far as its file is there to say so. When that is not what it was, all is said once more, in the way that is read there. */
  private learned(): void {
    const all = [...this.files.values()].filter((f) => f.knows !== undefined), knows = all.every((f) => f.knows);
    if (!all.length || knows === this.knows) return;
    this.knows = knows; this.words.clear(); this.cards.clear(); this.again();
  }
  /** All of an outline is to be held against the others' once more. */
  private turn(id: string): void { this.due.set(id, null); this.bodies.delete(id); }
  /** What is locked has changed, or whether this is wanted. */
  again(): void { this.texts = new WeakMap(); this.bodies.clear(); if (this.begun) for (const id of this.all.keys()) this.turn(id); }

  /** An outline as our file has it, and what of it is kept back. */
  private body(p: Piece): { text: string; held: string[] } {
    const had = this.all.get(p.id) === p ? this.bodies.get(p.id) : undefined;
    if (had) return had;
    const held: string[] = [], on = isOn(p), text = `{"id":${JSON.stringify(p.id)},"made":${p.made},"f":${JSON.stringify({ title: on ? p.f.title : undefined, state: p.f.state, outline: p.f.outline })},"b":{${(on ? [...p.b.keys()].sort() : []).map((id) => {
      const b = p.b.get(id)!;
      let t = this.texts.get(b);
      if (!t) { const held = !b.gone?.[0] && this.hides(b); this.texts.set(b, t = { text: `${JSON.stringify(id)}:${blockText(this.open(b), held, this.knows)}`, held }); }
      if (t.held) held.push(id);
      return t.text;
    }).join(',')}},"vers":{}}`, now = { text, held };
    if (this.all.get(p.id) === p) this.bodies.set(p.id, now);
    return now;
  }
  /** It names something that is locked in the hub. */
  private hides(b: Block): boolean {
    if ([...this.files.values()].some((f) => f.held.has(b.id))) return true;
    const e = b.emb?.[0], named = [...['path', 'doc', 'roundupPath', 'pic'].flatMap((k) => (typeof e?.[k] === 'string' ? [e[k] as string] : [])), ...(b.pics?.[0] ?? []).map((x) => x.path), ...pathsIn(b.text?.[0] ?? '')];
    return named.length > 0 && this.o.hub.shut(named).size > 0;
  }
  /** The same block without what its words were made of, when one of those names something that is locked now. */
  private open(b: Block): Block {
    const of = b.of?.[0], named = of ? [...of.was.map(([t]) => t), ...of.or ?? []].flatMap(pathsIn) : [];
    return named.length && this.o.hub.shut(named).size ? { ...b, of: undefined } : b;
  }
  /** Whether our file in that folder says anything of the outlines, and not only what they are called. */
  keeps(dir: string): boolean { return this.on && this.dirs.includes(dir); }
  /** What it is to say of them. Null while that is not known yet. `same`: that is in it already. `wrote`: it is now. */
  file(dir: string): { same: boolean; text: () => string; wrote: () => Promise<void> } | null {
    if (!this.begun) return null;
    const at = join(dir, this.own), has = this.files.get(at)?.says, bodies = new Map([...this.all.values()].map((p) => [p.id, this.body(p)]));
    let room = MOST.bytes - (2 << 20);
    for (const b of bodies.values()) room -= b.text.length;
    // More than the hub reads: those that nobody has touched for the longest time are left out.
    if (room < 0) for (const { id } of [...this.all.values()].map((p) => ({ id: p.id, at: last(p.f.title?.[1], ...[...p.b.values()].map((b) => last(b.text?.[1], b.pos?.[1], b.gone?.[1]))) })).sort((a, b) => (a.at < b.at ? -1 : 1))) { room += bodies.get(id)!.text.length; bodies.delete(id); if (room >= 0) break; }
    const says = new Map([...bodies].map(([id, b]) => [id, b.text])), held = [...bodies.values()].flatMap((b) => b.held);
    return {
      same: has?.size === says.size && [...says].every(([id, t]) => has.get(id) === t),
      text: () => `"pieces":{${[...says].map(([id, t]) => `${JSON.stringify(id)}:${t}`).join(',')}},"withheld":${JSON.stringify(held)}`,
      wrote: async () => { const s = await lstat(at).catch(() => null); if (s) this.files.set(at, { mark: markFor(s), held: new Set(), again: Infinity, tries: 0, says }); },
    };
  }

  // what is due -----------------------------------------------------------------------------------------------------------

  /** Something was changed here. Whether anyone else is to hear of it. */
  heard({ rows, left }: Pick<Change, 'left' | 'rows'>): boolean {
    if (!this.on || !this.begun) return false;
    const s = this.o.store, its = (page: string): string => (page[0] === 'l' || (page[0] === 'd' && this.all.has(page.slice(2))) ? page.slice(2) : ''), whole = (page: string): void => { const id = its(page); if (id) this.due.set(id, null); };
    const line = (id: string): void => { const l = s.lines.get(id), p = l ? its(l.page) : '', had = p ? this.due.get(p) : null; if (!p || had === null) return; if (had) had.add(id); else this.due.set(p, new Set([id])); };
    for (const page of left) whole(page);
    for (const [, kind, id, f] of rows) {
      if (kind === 'line') {
        if (['page', 'up', 'pos', 'look', 'gone', 'things'].some((k) => k in f)) whole(s.lines.get(id)!.page); else if (['words', 'done', 'same', 'grown', 'others'].some((k) => k in f)) line(id);
        if (s.twins.has(id) && ['words', 'done', 'things'].some((k) => k in f)) for (const x of s.family(id)) line(x.id);
      } else if (kind === 'place') { whole(`l:${id}`); if ('name' in f) for (const n of s.uses.get(`l:${id}`) ?? []) line(n); }
      else if (['title', 'words', 'about', 'url', 'file', 'thumb', 'gone', 'mime'].some((k) => k in f)) for (const n of s.uses.get(`t:${id}`) ?? []) line(n);
    }
    return this.due.size > 0;
  }
  /** All that is due is brought to one, a few thousandths of a second at a time. How long until it is worth to try once more what could not be; Infinity when there is nothing. */
  async meet(on: () => boolean = () => true): Promise<number> {
    if (!this.on || !this.begun) return Infinity;
    this.ours = this.o.store.whos; this.failed = '';
    let t = performance.now(), next = Infinity;
    const again = new Set<string>();
    for (let n = 0; this.due.size && on() && n < 100_000; n++) {
      const [id, lines] = this.due.entries().next().value!;
      this.due.delete(id);
      try { const wait = await this.one(id, lines); if (wait) { again.add(id); next = Math.min(next, wait); } } catch (e) { this.failed = e instanceof Error ? e.message : String(e); }
      if (performance.now() - t > 6) { await new Promise((r) => { setImmediate(r); }); t = performance.now(); }
    }
    for (const id of again) this.due.set(id, null);
    for (const [page, lines] of this.came) this.o.came({ page, lines, via: 'The hub' } satisfies Came);
    this.came.clear();
    return next;
  }

  /** One outline. How long to wait when something of it is not here yet; 0 when all is done. */
  private async one(id: string, only: Set<string> | null): Promise<number> {
    const { store: s } = this.o, day = isDay(id), page = `${day ? 'd' : 'l'}:${id}`, lib = s.libraries.get(id);
    let p = this.all.get(id);
    if (!p) { if (day || !lib || lib.gone) return 0; this.all.set(id, p = { id, made: lib.made, f: {}, b: new Map() }); only = null; }
    if (p.f.outline?.[0] === false || (!day && !this.named(p))) return 0;
    const b = p.b;
    if (only && [...only].some((n) => !b.has(this.alias.get(n) ?? n))) only = null;
    const stood = only ? [] : tree(p);
    let wait = await this.bring(p, stood);
    await this.copies(only ?? s.pages.get(page) ?? []);
    // From here on nothing is waited for: what is read is what stands there.
    if (!only) {
      const was = new Map([...s.pages.get(page) ?? []].map((n) => [n, rank(s.lines.get(n)!.look)]));
      this.take(p, page, stood);
      if (this.lay(p, page, was, stood)) this.take(p, page, stood);
      const old = this.old.get(id);
      for (const n of old?.keys() ?? []) { const b = p.b.get(n); if (!b || !(this.o.both.waits(this.lineOf(p, n)) || this.hides(b))) old!.delete(n); }
      if (!old?.size) this.old.delete(id);
    }
    const more = this.tell(p, page, only);
    if (more) wait = Math.min(wait || Infinity, more);
    if (!only && !wait) this.moved.delete(id);
    return wait;
  }

  // what an outline is called -------------------------------------------------------------------------------------------

  /** Its name, and whether it is there: each as it was said last. False when it is not. */
  private named(p: Piece): boolean {
    const { store: s } = this.o, { id } = p, { title, state } = p.f, gone = state?.[0] === 'gone', lib = s.libraries.get(id), rows: Row[] = [];
    if (!lib) {
      const at = last(title?.[1], state?.[1], p.f.outline?.[1]);
      // One that was begun there and has nothing in it, not even a name, is not one yet.
      if (gone || !at || (!title?.[0].trim() && ![...p.b.values()].some((b) => !b.gone?.[0] && (b.text?.[0].trim() || b.emb?.[0] || b.pics?.[0].length)))) return false;
      const end = [...s.libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null);
      rows.push([this.as(title?.[1] ?? at), 'place', id, { name: squash(title?.[0] ?? ''), pos: between(end, null), made: p.made || stampTime(at) }]);
    } else {
      if (this.later(title, s.stamp('place', id, 'name')) && squash(title[0]) !== lib.name) rows.push([this.as(title[1]), 'place', id, { name: squash(title[0]) }]);
      if (this.later(state, s.stamp('place', id, 'gone')) && gone !== !!lib.gone) rows.push([this.as(state[1]), 'place', id, { gone: gone ? stampTime(state[1]) : 0 }]);
    }
    if (rows.length) s.settle(rows);
    const now = s.libraries.get(id)!, made = s.stamp('place', id, 'made') || this.moment(now.made), at = s.stamp('place', id, 'name') || made, { f } = p;
    // One without a name goes by its first words, there as here.
    const first = now.name ? null : s.page(`l:${id}`).find(({ line }) => squash(this.o.plain(line.words))), name = now.name || (first ? cut(squash(this.o.plain(first.line.words)), 60) : ''), since0 = first ? last(at, this.at(first.line, 'words')) : at;
    const f1 = { title: squash(title?.[0] ?? '') === name && title ? title : this.say(title, name, at, since0), state: !!now.gone === gone && state ? state : this.say(state, now.gone ? 'gone' : 'draft', s.stamp('place', id, 'gone') || made), outline: f.outline ?? [true, made] as Reg<boolean> };
    if (f1.title !== f.title || f1.state !== f.state || f1.outline !== f.outline) { p.f = f1 as Piece['f']; this.bodies.delete(id); }
    return !now.gone;
  }
  private moment(ms: number): string { return `${String(Math.max(1, Math.floor(ms))).padStart(16, '0')}-0000-${this.who}`; }

  // what a line is there ---------------------------------------------------------------------------------------------------

  /** Since when a line has these words, or things, or is done: where it stands elsewhere too, those may have been changed there. */
  private at(l: Line, field: 'words' | 'things' | 'done'): string {
    const { store: s } = this.o, own = s.stamp('line', l.id, field), of = !l.same ? l.id : field === 'done' ? s.root(l.id) : s.says(l.id);
    return of === l.id ? own : last(own, s.stamp('line', of, field));
  }
  private things(l: Line): Thing[] { const { things } = this.o.store; return this.o.store.seen(l).things.flatMap((id) => { const t = things.get(id); return t && !t.gone ? [t] : []; }); }
  /** Nothing may be said of it: it is locked in the hub, or part of what is. */
  private hidden(id: string): boolean { const t = this.o.store.things.get(id); return !!t && (this.o.isShut(id) || (!!t.of && this.o.isShut(t.of))); }
  /** Our words as they are written there; and theirs as ours. */
  private theirs(words: string): string { return this.knows ? toldAll(words, this.of) : told(words, this.of); }
  private mine(text: string): string { return this.knows ? heardAll(text, this.place, (to) => this.of(to).name) : heard(text); }
  /** A place that is named among words: what it is called, always the same, and where that leads. */
  private of = (to: string): { name: string; href?: string } => {
    const id = to.slice(2), t = to[0] === 't' ? this.o.store.things.get(id) : undefined, at = t && this.address(t), href = at?.startsWith('hub:') ? this.link('', at).slice(4, -1) : at || (this.knows ? this.leads(to) : '');
    return { name: to[0] === 'd' ? dayName(id, '') : to[0] === 'l' ? this.o.name(to) || squash(this.all.get(id)?.f.title?.[0] ?? '') || 'an outline' : this.o.name(to) || '…', ...(href ? { href } : {}) };
  };
  /** The address among words of an outline that is there too, of a day that is one there, or of a line in one of them; '' for none. */
  private leads(to: string): string {
    const { lines, libraries } = this.o.store, id = to.slice(2), l = to[0] === 'n' ? lines.get(id) : undefined, on = (n: string): boolean => { const p = this.all.get(n); return isDay(n) ? !!p && isOn(p) : !!libraries.get(n) && !libraries.get(n)!.gone && p?.f.outline?.[0] !== false; };
    if (to[0] === 'n') return l && !l.gone && /^[ld]/.test(l.page) && on(l.page.slice(2)) ? pieceTo(l.page.slice(2), this.alias.get(id) ?? id) : '';
    return /^[ld]/.test(to) && on(id) ? pieceTo(id) : '';
  }
  /** And back: '' for one that is not here. */
  private place = (id: string, line: string): string => {
    const { lines, libraries } = this.o.store, p = this.all.get(id), n = line && p ? this.lineOf(p, line) : line;
    return line ? (lines.has(n) ? `n:${n}` : '') : isDay(id) ? `d:${id}` : libraries.has(id) || (p && isOn(p)) ? `l:${id}` : '';
  };
  private address(t: Thing): string { const at = hubAt(t.url); return at ? hubTo(at.path) : webOf(t); }
  /** Words that lead somewhere, as they are written there. */
  private link(name: string, href: string): string { return this.theirs(write([{ text: name || 'x', ...(href ? { href } : {}) }])); }
  /** A thing among words: a passage and where it is from, a table, a piece of code, or only what it is called. */
  private said(t: Thing): string {
    const link = this.link(squash(t.title || t.site || t.kind), this.address(t)), from = this.address(t) ? `\n— ${link}` : '';
    if (t.kind !== 'piece' || !t.words) return link;
    return t.mime === 'table' ? cellsOf(t.words).map((r) => r.map((c) => this.theirs(c)).join(' | ')).join('\n') : /^code/.test(t.mime) ? this.theirs(write([{ text: t.words, c: true }])) + from : this.theirs(typed(t.words.trim())) + from;
  }
  /** One that is all there is in a line, where a paragraph can be that: a table, or code. '' for any other. */
  private alone(t: Thing | undefined): string {
    if (!this.knows || t?.kind !== 'piece' || !t.words) return '';
    return t.mime === 'table' ? tabled(cellsOf(t.words).map((r) => r.map((c) => this.theirs(c)))) : /^code/.test(t.mime) && !this.address(t) ? fenced(t.words, t.mime.slice(5).slice(0, 24)) : '';
  }
  /** What the words of a block say it is, beside what kind it is: something to do, a line across, code or a table; and what of them is left to be read. */
  private signed(k: string, text: string): { look: string; rest: string; done?: boolean; rows?: string[][] } {
    const box = k === 'li' ? BOX.exec(text) : null, w = k !== 'p' ? null : this.knows ? wholly(text) : text.trim() === '---' ? { is: 'rule' as const } : null;
    if (box) return { look: 'todo', rest: text.slice(box[0].length), done: /x/i.test(box[1]) };
    return !w ? { look: '', rest: text } : w.is === 'rule' ? { look: 'hr', rest: '' } : w.is === 'code' ? { look: `code${w.lang && `:${w.lang}`}`, rest: w.code } : { look: '', rest: '', rows: w.rows };
  }
  /** The words of a block as ours, without those signs. */
  private wordsIn(k: string, text: string): string { const { look, rest, rows } = this.signed(k, text); return /^code/.test(look) ? typed(rest) : this.mine(rows ? text : rest); }
  /** Our words with the signs that say what a line is. */
  private wordsAs({ look, done }: Pick<Line, 'look' | 'done'>, said: string, words: string): string {
    if (look === 'hr') return '---';
    if (/^code/.test(look)) return this.knows ? fenced(plain(words), look.slice(5)) : said;
    return look === 'todo' ? `\\[${done ? 'x' : ' '}\\] ${said}` : this.knows && !/^(li|ol|quote)$/.test(look) ? asWords(said) : said;
  }
  /** Other versions of a line's words, as they are written there. */
  private beside(l: Line, x: Line): string[] { return l.others.slice(-BESIDE).map(({ words }) => this.wordsAs(x, this.theirs(words), words)); }

  /** What a line says there. Null when nothing may be said of it. */
  private view(l: Line, b?: Block): View | null {
    const { store: s } = this.o, x = s.seen(l), things = this.things(l), named = x.words.includes('[[') ? places(x.words) : [], size = rank(x.look);
    if (things.some((t) => this.hidden(t.id)) || named.some((to) => to[0] === 't' && this.hidden(to.slice(2)))) return null;
    const words = this.at(l, 'words'), had = this.at(l, 'things'), look = s.stamp('line', l.id, 'look'), own = last(words, had), kind = last(look, had);
    const all = last(words, had, look, x.look === 'todo' ? this.at(l, 'done') : '', ...things.flatMap((t) => ['title', 'words', 'url', 'about', 'thumb', 'file'].map((k) => s.stamp('thing', t.id, k))), ...named.map((to) => (to[0] === 'l' ? s.stamp('place', to.slice(2), 'name') : to[0] === 't' ? s.stamp('thing', to.slice(2), 'title') : '')));
    if (things.length && !size && !/^(hr|code)/.test(x.look)) {
      if (things.length <= MOST.pics && things.every((t) => t.kind === 'picture' && this.paths.has(t.id))) {
        const pics = things.map((t, i): Pic => {
          const path = this.paths.get(t.id)!, there = b?.pics?.[0].find((y) => y.path === path), alt = i && there ? altOf(there) : cut(squash((!i && this.o.plain(x.words)) || t.about), MOST.alt), sized = Number.isInteger(t.w) && Number.isInteger(t.h) && t.w && t.h ? t : there;
          return { path, ...(alt ? { alt } : {}), ...(sized?.w && sized.h ? { w: sized.w, h: sized.h } : {}) };
        });
        return { kind: ['pic', kind, kind], pics: [pics, own, all] };
      }
      const emb = things.length === 1 ? this.card(things[0], x.words, b) : null;
      if (emb) return { kind: ['e', kind, kind], emb: [emb, own, b?.emb && this.foreign(b.emb[1]) ? own : all] };
    }
    const quote = x.look === 'quote' || (!x.look && things.some((t) => t.kind === 'piece' && t.words && !t.mime)), only = things.length === 1 && !x.look && !x.words.trim() ? this.alone(things[0]) : '';
    const says = /^code/.test(x.look) ? this.theirs(write([{ text: plain(x.words), c: true }])) : this.telling(l.id, x.words);
    const text = size ? (says || things.map((t) => this.theirs(typed(t.title))).join(' ')).replace(/\s*\n\s*/g, ' ') : only || this.wordsAs(quote ? { look: 'quote', done: false } : x, [...things.map((t) => this.said(t)), says].filter(Boolean).join('\n'), x.words);
    return { kind: [size ? 'h' : /^(li|ol|todo)$/.test(x.look) ? 'li' : quote ? 'q' : 'p', kind, kind], ...(x.look === 'ol' || b?.look ? { look: [x.look === 'ol' ? 'ol' : '', look, look] } : {}), text: [text.slice(0, MOST.text), words, all] };
  }
  /** Words that name no place say the same as long as they are the same. */
  private telling(id: string, words: string): string {
    if (/\[\[|\]\([lnd]:/.test(words)) return this.theirs(words);
    const had = this.words.get(id);
    if (had?.[0] === words) return had[1];
    const now = this.theirs(words);
    this.words.set(id, [words, now === words ? words : now]);
    return now;
  }
  /** The card of one thing. The hub's own of it stays as the hub has it; its files and notes can only be named where one of its outlines does already. */
  private card(t: Thing, words: string, b?: Block): Emb | null {
    const was = b?.emb?.[0], same = !!was && this.cards.get(JSON.stringify(was))?.things.join() === t.id, known = this.embs.get(t.id);
    if (same && was.kind !== 'link') return was;
    if (!same && known) return known;
    if (!/^https?:/i.test(t.url) || t.kind === 'piece') return null;
    const theirs = same && this.foreign(b!.emb![1]), small = this.smalls.get(t.id), said = words ? this.theirs(words) : theirs ? was.text : this.theirs(typed(t.about)), pic = theirs ? was.pic ?? small : small, title = theirs ? was.docTitle : t.title;
    return { kind: 'link', href: same ? was.href : t.url, ...(pic ? { pic } : {}), ...(title ? { docTitle: cut(String(title), 1000) } : {}), ...(said ? { text: String(said).slice(0, MOST.emb) } : {}) };
  }

  /** A text of theirs, in the way ours is written. */
  private like(text: string, kind: string): string {
    if (!this.knows) return told(heard(text));
    const { look, rest, done = false, rows } = this.signed(kind, text);
    if (rows) return tabled(rows.map((r) => r.map((c) => this.theirs(this.mine(c)))));
    const said = /^(hr|code)/.test(look) ? '' : this.theirs(this.mine(rest));
    return kind === 'h' ? said.replace(/\s*\n\s*/g, ' ') : this.wordsAs({ look: look || (kind === 'p' ? '' : 'li'), done }, said, typed(rest));
  }
  /** The same, though it may be written in another way. `kind`: of what block a text is. */
  private same(k: Field, a: unknown, b: unknown, kind = 'li'): boolean {
    if (a === b) return true;
    if (k === 'text') return this.like(String(a), kind) === b;
    if (k === 'pics') { const x = a as Pic[], y = b as Pic[]; return x.length === y.length && x.every((p, i) => p.path === y[i].path && altOf(p) === altOf(y[i])); }
    if (k !== 'emb' || !a || !b) return false;
    const x = a as Emb, y = b as Emb;
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((f) => (x[f] || '') === (y[f] || '') || JSON.stringify(x[f]) === JSON.stringify(y[f]));
  }
  /**
   * What a field is to say there. It has the time of what was changed here, when that is later than what it says; whoever
   * changed it later there is right. What it says is ours and yet not what we would say now: then it is as little later as can be.
   */
  private say<T>(had: Reg<T> | undefined, v: T, own: string, all = own, must = false): Reg<T> | undefined {
    const at = !had || since(own) > since(had[1]) ? own : since(all) > since(had[1]) ? all : must || had[1].slice(22) === this.who ? after(had[1], this.who) : '';
    if (!at) return had;
    this.o.store.clock.saw(at);
    return [v, at];
  }

  /**
   * The words of a block as they are to be: what the line says, since when, and what that was made of; and the other
   * versions that someone still has to choose from. Where the line has taken theirs over and says more than that, there was
   * no sign for it when they were told: then it is said as little later as can be.
   */
  private texted(b: Block, l: Line, v: View, born = ''): Block {
    if (this.behind(l, b)) return b;
    const [text, own, all] = v.text as [string, string, string], was = b.text, k = kindOf(b), same = !!was && this.same('text', was[0], text, k);
    if (!this.knows) { const now = same ? was : this.say(was, text, own || born, all || born); return now === was ? b : { ...b, text: now }; }
    const had = madeOf(b)?.or ?? [], or = this.beside(l, this.o.store.seen(l)), as = had.length === or.length && had.every((x, i) => this.same('text', x, or[i], k)), chosen = this.o.store.stamp('line', l.id, 'others');
    if (same && (as || since(chosen) <= since(was[1]))) return b;
    const now = same ? this.say(was, was[0], chosen) : this.say(was, text, own || born, all || born, !!was && this.foreign(was[1]) && since(own) === since(was[1]));
    // What other computers of ours wrote until now is in the line, and so in this; and what those took from other apps.
    return now && now !== was ? has(wrote(b, now[0], now[1], as ? had : or), [...this.o.store.heard, ...(this.o.store.came.get(l.id) ?? []).map((x) => x.slice(1))]) : b;
  }

  // what cards are here ---------------------------------------------------------------------------------------------------

  /** The things that cards and pictures of theirs are. Those that are to be taken over are made; of the others it is only found out which they are. How long to wait for what is not there yet. */
  private async bring(p: Piece, stood: Stood[]): Promise<number> {
    const { store: s } = this.o;
    let wait = 0;
    for (const { b } of stood) {
      const k = kindOf(b), reg: Reg<Emb | null> | Reg<Pic[]> | undefined = k === 'e' ? b.emb : k === 'pic' ? b.pics : undefined, key = reg?.[0] ? JSON.stringify(reg[0]) : '';
      if (!reg || !key || key === '[]' || this.cards.has(key) || this.hides(b)) continue;
      const l = s.lines.get(this.lineOf(p, b.id)), wants = !l || this.later(reg, this.at(l, 'things')) || this.later(reg, this.at(l, 'words')), made = await (Array.isArray(reg[0]) ? this.pictures(reg[0], wants, stampTime(reg[1])) : this.brought(reg[0]!, wants, stampTime(reg[1])));
      if (made) this.cards.set(key, made); else if (wants) wait = 10_000;
    }
    return wait;
  }
  private async brought(e: Emb, wants: boolean, at: number): Promise<Made | null> {
    const { store: s, taker } = this.o, word = (k: string): string => (typeof e[k] === 'string' ? e[k] as string : ''), quiet = Date.now() - at > LONG, made = clamp(at, 1, Date.now()), title = squash(word('docTitle')), hint = { via: 'The hub', made, ...(title ? { title } : {}) }, text = this.mine(word('text').trim());
    const again = (id: string): string => { if (wants && s.things.get(id)?.gone) s.change([['thing', id, { gone: 0 }]]); return id; };
    if (e.kind === 'application') return { things: [], words: [title && write([{ text: squash(word('where')) || title, b: true }]), text].filter(Boolean).join('\n') };
    if (e.kind === 'link') {
      const href = word('href');
      if (!/^https?:\/\/[^\s/]/i.test(href) || !URL.canParse(href)) return null;
      const id = s.byUrl.get(canonical(href)) ?? idOf(`link ${canonical(href)}`);
      if (!s.things.has(id)) { if (!wants) return null; taker.url(href, { ...hint, ...(word('text') ? { about: plain(text) } : {}) }, undefined, id, quiet); }
      const pic = wants && word('pic') ? await this.fileOf(word('pic')) : '';
      if (pic) await taker.wear(id, pic).catch(() => {});
      return { things: [again(id)], words: '' };
    }
    const path = word('path') || word('doc');
    if (path && (/^\/|(^|\/)\.\.?(\/|$)/.test(path) || this.o.hub.locked(path))) return null;
    const doc = path ? taker.url(hubTo(path), hint) : '';
    if (e.kind !== 'note') { if (!doc) return null; this.embs.set(doc, e); return { things: [doc], words: text }; }
    // A note of the hub's: the passage it is on, in its colour, and what is said there.
    const quote = plain(this.mine(word('quote'))).trim(), id = hubNote(word('id') || `${path} ${quote}`), tint = /^#[0-9a-f]{6}$/i.test(word('colour')) ? word('colour').toLowerCase() : '', more = (Array.isArray(e.replies) ? e.replies as { text?: unknown }[] : []).flatMap((r) => (typeof r.text === 'string' && r.text.trim() ? [`↳ ${this.mine(r.text.trim())}`] : []));
    const words = [text, ...more].filter(Boolean).join('\n');
    if (!quote) return doc ? { things: [doc], words } : words ? { things: [], words } : null;
    const t = s.things.get(id);
    if (!t) this.o.piece(quote, doc ? { url: hubTo(path), title } : {}, 'The hub', word('where') ? { heading: word('where') } : {}, undefined, undefined, id, quiet); else if (wants && t.words !== quote) s.change([['thing', id, { words: quote, ...stale(t) }]]);
    if (tint && s.things.get(id)?.tint[0] !== tint) this.o.marks(id, { tint });
    this.embs.set(id, e);
    return { things: [again(id)], words };
  }
  private async pictures(all: Pic[], wants: boolean, at: number): Promise<Made | null> {
    const things: string[] = [];
    for (const x of all) { const id = await this.picture(x.path, altOf(x), at, wants); if (!id) return null; things.push(id); }
    return { things, words: typed(altOf(all[0])) };
  }
  /** What a picture of theirs is here, by where it lies there: '' when it is not to be had, or not here yet and not wanted. */
  async picture(path: string, alt: string, at: number, wants = true): Promise<string> {
    const { store: s, taker, hub } = this.o, beside = /^(?:shared\/outline|apps)\//i.test(path), own = /^Shared\/Outline\/pictures\/([A-Za-z0-9_-]{1,40})\.\w+$/i.exec(path)?.[1] ?? '', hint = { via: 'The hub', made: clamp(at, 1, Date.now()), title: cut(alt, 200) };
    let id = own && s.things.get(own)?.kind === 'picture' ? own : idOf(`picture ${path}`);
    if (!s.things.has(id) || (wants && s.things.get(id)!.gone)) {
      if (hub.locked(path)) return '';
      const file = beside ? await this.fileOf(path) : '', same = file && s.byHash.get((await markOf(file)).hash);
      // A picture among the hub's documents is that document. One of an app's own, or of ours, is copied: nothing else shows it.
      if (same) id = same; else if (file) { if (!wants) return ''; id = await taker.file(file, hint, false, id); } else if (beside || (!wants && !s.byUrl.has(canonical(hubTo(path))))) return ''; else id = taker.url(hubTo(path), { kind: 'picture', ...hint });
    }
    this.paths.set(id, path);
    return id;
  }
  /** The file of a picture that is not among the hub's documents: only a picture, and only where such pictures lie. '' when it is not there. */
  private async fileOf(path: string): Promise<string> {
    if (/(^|\/)\.\.?(\/|$)|[\0\\:]|^\//.test(path)) return '';
    for (const root of [...this.dirs.map((d) => dirname(dirname(d))), ...(this.o.hub.on ? [this.o.hub.dir] : [])]) {
      const own = this.dirs.find((d) => dirname(dirname(d)) === root), file = /^shared\/outline\//i.test(path) && own ? join(own, path.slice(15)) : join(root, path), real = await realpath(file).catch(() => ''), s = real ? await stat(real).catch(() => null) : null;
      if (s?.isFile() && s.size && s.size <= PICTURE && (real.startsWith(await realpath(root) + sep) || (own && real.startsWith(await realpath(own) + sep))) && sniff(await headOf(real, 4096)).kind === 'picture') return real;
    }
    return '';
  }

  /** What our pictures are to be there: files beside the outlines, which both apps read. */
  private async copies(lines: Iterable<string>, dirs = this.dirs): Promise<void> {
    const { store: s, taker } = this.o;
    for (const n of [...lines]) {
      const l = s.lines.get(n);
      if (!l || l.gone || !s.seen(l).things.length) continue;
      for (const t of this.things(l)) {
        if (this.hidden(t.id)) continue;
        if (t.kind === 'picture' && !this.paths.has(t.id) && (t.file || /^hub:/.test(t.url))) {
          const own = await taker.sought(t).catch(() => null), as = own && existsSync(own) ? isOdd(t.mime) ? await taker.drawn(t, own) : own : null, is = as ? sniff(await headOf(as, 4096), as) : null;
          if (as && is?.kind === 'picture' && /^(png|jpe?g|gif|webp|avif|svg)$/.test(is.ext) && (await stat(as)).size <= PICTURE && await this.lent(as, `${t.id}.${is.ext}`, dirs)) this.paths.set(t.id, `${PICTURES}/${t.id}.${is.ext}`);
        } else if (t.thumb > 1 && /^https?:/i.test(t.url) && t.kind !== 'piece' && !this.smalls.has(t.id)) {
          const at = join(taker.small, t.id);
          if (existsSync(at) && await this.lent(at, `${t.id}-small.webp`, dirs)) this.smalls.set(t.id, `${PICTURES}/${t.id}-small.webp`);
        }
      }
    }
  }
  /** The same for lines that are nowhere among the outlines, the notes on a document: also in the folder that those go by, whether or not the other app has written there yet. */
  async lends(lines: Iterable<string>, dir: string): Promise<void> { await this.copies(lines, [...new Set([...this.dirs, dir])]); }
  /** Where a picture is there; '' while it is not. */
  lentAs(id: string): string { return this.paths.get(id) ?? ''; }
  private async lent(from: string, name: string, dirs: string[]): Promise<boolean> {
    try { for (const dir of dirs) { const to = join(dir, 'pictures', name); if (!existsSync(to)) { await mkdir(join(dir, 'pictures'), { recursive: true }); await keep(from, to); } } return true; } catch { return false; }
  }

  // taking over what they say --------------------------------------------------------------------------------------------

  /** The line a block is here. One that stands in two of their outlines is a line of its own in the second. */
  private lineOf(p: Piece, id: string): string {
    const { lines } = this.o.store, l = lines.get(id);
    if (!l || l.page.slice(2) === p.id) return id;
    const own = idOf(`${p.id} ${id}`);
    if (!lines.has(own)) return id;
    this.alias.set(own, id);
    return own;
  }
  /** They have put it there after it was put elsewhere here. */
  private claims(b: Block, l: Line): boolean { const { store: s } = this.o, at = last(...[b.parent, b.pos, b.gone].flatMap((r) => (r && this.foreign(r[1]) ? [r[1]] : []))); return since(at) > since(s.stamp('line', l.id, 'page')) && (!l.gone || since(at) >= since(s.stamp('line', l.id, 'gone'))); }

  /** What was changed there later in lines that are here: what they say, what is in them, and whether they are there at all. */
  private take(p: Piece, page: string, stood: Stood[]): void {
    const { store: s } = this.o, rows: Row[] = [], sizes = this.sizes(p, stood), torn: string[] = [], old = this.old.get(p.id), from = new Map<string, string[]>();
    for (let b of p.b.values()) {
      const id = this.lineOf(p, b.id), l = s.lines.get(id), stamp = (k: string): string => s.stamp('line', id, k);
      if (!l || (l.page !== page && this.claims(b, l))) continue;
      // One that was written on here after it was taken out there comes back, with what else was changed there.
      if (b.gone?.[0]) { if (l.gone || l.page !== page) continue; if (this.later(b.gone, last(this.at(l, 'words'), this.at(l, 'things'), stamp('gone'), stamp('page')))) { rows.push([this.as(b.gone[1]), 'line', id, { gone: stampTime(b.gone[1]) }]); continue; } }
      if (l.gone && l.page === page && this.later(b.gone, stamp('gone'))) rows.push([this.as(b.gone[1]), 'line', id, { gone: 0 }]);
      const was = old?.get(b.id), free = !this.hides(b) && !this.o.both.waits(id), behind = free && this.behind(l, b), comes = !!was && free;
      if (comes) old!.delete(b.id);
      if (comes && !behind) { const now = this.joined(l, was, b); if (now !== b) { p.b.set(b.id, b = now); this.bodies.delete(p.id); } }
      if (!comes && !behind && (this.known(l, b) || this.hides(b))) continue;
      const all = this.taken(l, b, sizes.get(b.id) ?? 1, behind || (comes && b.text?.[1] !== was.text?.[1]));
      rows.push(...all);
      if (all.some(([, k, , f]) => k === 'line' && !!(f as Partial<Line>).others?.length)) torn.push(l.id);
      if (b.text) from.set(id, marksOf(b));
    }
    if (rows.length) s.settle(rows, from);
    // Someone has to choose: the page is marked until it was looked at.
    if (torn.length) this.o.both.onClash(torn);
  }
  /** What was changed there, and what was written here meanwhile, as one. `was`: the block as it was when both said the same. */
  private joined(l: Line, was: Block, b: Block): Block {
    const v = isWords(kindOf(b)) && isWords(kindOf(was)) ? this.view(l, was) : null, own = v?.text ? this.texted(was, l, v) : was;
    return own === was || own.text?.[1] === was.text?.[1] ? b : { ...b, ...meet(own, b) };
  }
  /** What a line says is an older version of that block, as a computer of ours took it over, and nothing was written in it since: it comes back by our own logs, and is no news. */
  private behind(l: Line, b: Block): boolean {
    const came = this.o.store.came.get(l.id), is = came?.find((x) => x[0] === '=')?.slice(1);
    // Ticked since, or made something else, it says there what is in none of them.
    if (last(this.at(l, 'done'), this.o.store.stamp('line', l.id, 'look')) > this.at(l, 'words')) return false;
    return !!is && !!b.text && is !== b.text[1] && holds(b, came!.map((x) => x.slice(1)));
  }
  /** Nothing was said of it there that could be new here. */
  private known(l: Line, b: Block): boolean {
    const { store: s } = this.o, k = kindOf(b), { text: t } = b, x = s.seen(l), had = this.at(l, 'things'), look = s.stamp('line', l.id, 'look');
    if (this.later(b.kind, last(look, had)) || this.renumbered(x, b, look)) return false;
    if (!isWords(k)) return !this.later(k === 'e' ? b.emb : b.pics, had) && !this.later(k === 'e' ? b.emb : b.pics, this.at(l, 'words'));
    if (!t || !this.foreign(t[1])) return true;
    const is = this.signed(k, t[0]);
    return !x.things.length && !is.rows && is.look === (isSaid(x.look) ? x.look : '') && (is.done === undefined || is.done === x.done) && !this.later(t, this.at(l, 'words'));
  }
  /** A point has a number there, or none any more. */
  private renumbered(x: Line, b: Block, look: string): boolean { return kindOf(b) === 'li' && /^(li|ol)$/.test(x.look) && (b.look?.[0] === 'ol') !== (x.look === 'ol') && this.later(b.look, look); }
  /** Which computer a version of a line's words is from, and since when it is so. */
  private whose(b: Block, text: string): Omit<Other, 'words'> { const v = madeOf(b)?.was.find(([t]) => t === text), who = v?.[1].slice(22) ?? ''; return { by: this.ours.has(who) ? this.o.store.nameOf(who) : 'The hub', at: stampTime(v?.[1] ?? b.text![1]) }; }
  /** A table of theirs that is none here yet: a thing of its own, called the same on every computer. */
  private newTable(b: Block, rows: string[][], at: string): { id: string; row: Row } {
    const id = idOf(`table ${b.id}`);
    return { id, row: [this.as(at), 'thing', id, { kind: 'piece', mime: 'table', words: worded(rows.map((r) => r.map((c) => this.mine(c)))), via: 'The hub', made: clamp(stampTime(at), 1, Date.now()), gone: 0 }] };
  }
  /** What of a block goes into its line. `comes`: all that was written here is in its words already, so they count, whenever that was. */
  private taken(l: Line, b: Block, size: number, comes = false): Row[] {
    const { store: s } = this.o, later = (r: Reg | undefined, mine: string): r is Reg => (comes && !!r && r === b.text) || this.later(r, mine), v = this.view(l, b), x = s.seen(l), k = kindOf(b), rows: Row[] = [], f: Record<string, [unknown, string]> = {}, look = s.stamp('line', l.id, 'look'), words = this.at(l, 'words'), had = this.at(l, 'things');
    if (!v) return [];
    if (!isWords(k)) {
      const reg = (k === 'e' ? b.emb : b.pics) as Reg | undefined, made = reg?.[0] ? this.cards.get(JSON.stringify(reg[0])) : undefined;
      if (!reg || !made) return [];
      if (/^(h|code)/.test(x.look) && this.later(b.kind, last(look, had))) f.look = ['', b.kind[1]];
      const other = made.things.join() !== this.things(l).map((t) => t.id).join();
      if (other && this.later(reg, had)) f.things = [made.things, reg[1]];
      if (k === 'pic') { if (this.later(reg, words) && altOf((reg[0] as Pic[])[0]) !== altOf((v.pics?.[0] as Pic[] | undefined)?.[0])) f.words = [made.words, reg[1]]; }
      // On that of a page of the web both write.
      else if (!other && (reg[0] as Emb).kind === 'link') { const now = this.mine(String((reg[0] as Emb).text ?? '').trim()); if (this.later(reg, words) && squash(plain(now)) !== squash(x.words ? this.o.plain(x.words) : this.things(l)[0].about)) f.words = [now, reg[1]]; }
      // What is said on a card of the hub's is the hub's, until someone writes something else on it here.
      else if (made.words && x.words !== made.words && this.later(reg, words) && since(words) <= since(had)) { f.words = [made.words, reg[1]]; f.things = [made.things, reg[1]]; }
      return this.dated(l, f);
    }
    const kind = v.kind![0] as string, turns = k !== kind && this.later(b.kind, last(look, had)), t = b.text;
    if (turns) f.look = [k === 'h' ? `h${size}` : k === 'li' ? b.look?.[0] || 'li' : k === 'q' ? 'quote' : '', b.kind![1]]; else if (this.renumbered(x, b, look)) f.look = [b.look![0] || 'li', b.look![1]];
    if (!t) { if (turns && !isWords(kind)) f.things = [[], b.kind![1]]; return this.dated(l, f); }
    const is = this.signed(k, t[0]), at = last(t[1], turns ? b.kind![1] : ''), lives = later(t, look), news = later(t, words);
    if (!isWords(kind)) {
      if (!turns) return this.dated(l, f);
      const table = is.rows && this.newTable(b, is.rows, at);
      if (is.look) f.look = [is.look, at];
      if (is.done !== undefined) f.done = [is.done, t[1]];
      f.things = [table ? [table.id] : [], b.kind![1]]; f.words = [is.look === 'hr' || table ? '' : this.wordsIn(k, t[0]), at];
      return [...(table ? [table.row] : []), ...this.dated(l, f)];
    }
    // Other versions of these words: there are some to choose from now, or someone has chosen there. What a computer of ours
    // said of that is in its log; if none has said anything since it wrote these words, what is beside them there is news.
    const chosen = s.stamp('line', l.id, 'others'), unsaid = !this.foreign(t[1]) && since(t[1]) === since(words) && since(chosen) < since(words) && !!madeOf(b)?.or?.length;
    if (this.knows && (unsaid || (this.foreign(t[1]) && later(t, last(words, chosen))))) {
      const or = madeOf(b)?.or ?? [], here = this.beside(l, x);
      if (or.length !== here.length || or.some((y, i) => !this.same('text', y, here[i], k))) f.others = [or.map((y): Other => ({ words: this.wordsIn(k, y), ...this.whose(b, y) })), t[1]];
    }
    if (this.same('text', t[0], v.text![0], k)) return this.dated(l, f, comes);
    const was = turns ? f.look[0] as string : x.look, things = rank(x.look) ? [] : this.things(l);
    if (is.look) { if (was !== is.look && (turns || lives)) f.look = [is.look, at]; } else if (lives && (was === 'todo' ? k === 'li' : isSaid(was) && k === 'p')) f.look = [k === 'li' ? b.look?.[0] || 'li' : '', t[1]];
    if (is.done !== undefined && is.done !== x.done && later(t, this.at(l, 'done'))) f.done = [is.done, t[1]];
    const now = (f.look?.[0] ?? x.look) as string;
    if (now === 'hr' || is.look === 'hr') { if (f.look && now === 'hr') f.words = ['', t[1]]; return this.dated(l, f, comes); }
    if (/^code/.test(now)) { const there = /^code/.test(is.look) ? typed(is.rest) : typed(plain(this.mine(is.rest))); if (plain(there) !== plain(x.words) && news) f.words = [there, t[1]]; return this.dated(l, f, comes); }
    // All there is in it is a table, or code that is a thing here: that is what was changed.
    const only = things.length === 1 && this.alone(things[0]) ? things[0] : null;
    if (is.rows && !only) { if (news && later(t, had)) { const { id, row } = this.newTable(b, is.rows, t[1]); rows.push(row); f.things = [[id], t[1]]; f.words = ['', t[1]]; } return [...rows, ...this.dated(l, f, comes)]; }
    if (only && (is.rows ? only.mime === 'table' : /^code/.test(is.look) && /^code/.test(only.mime))) {
      const own = is.rows ? cellsOf(only.words).map((r) => r.map((c) => this.theirs(c)).join('\t')).join('\n') : '', mended = is.rows ? cellsBack(only.words, own, is.rows.map((r) => r.map((c) => c.replace(/\s*[\t\n]+\s*/g, ' ')).join('\t')).join('\n'), (c) => this.mine(c)) : is.rest;
      if (mended !== only.words && later(t, s.stamp('thing', only.id, 'words'))) rows.push([this.when(t[1], s.stamp('thing', only.id, 'words')), 'thing', only.id, { words: mended }]);
      if (x.words.trim() && news) f.words = ['', t[1]];
      return [...rows, ...this.dated(l, f, comes)];
    }
    const { left, words: rest, rows: more } = this.apart(/^code/.test(is.look) ? t[0] : is.rest, things, (mine) => later(t, mine), t[1]);
    rows.push(...more);
    if (left.length < things.length && later(t, had)) f.things = [left.map((y) => y.id), t[1]];
    const ours = rank(x.look) ? v.text![0] as string : this.theirs(x.words);
    if (!this.same('text', rest, ours) && news) { const mine = whole(x.words), old = this.mine(ours), there = this.mine(rest), both = old === mine ? there : merged(old, mine, there, true) ?? there; f.words = [both === there || this.same('text', this.theirs(both), rest) ? both : there, t[1]]; }
    return [...rows, ...this.dated(l, f, comes)];
  }
  /** What is left of a text without the things that stand in it. One whose address is there no more is not among them; the words of a passage may have been mended. */
  private apart(text: string, things: Thing[], later: (mine: string) => boolean, at: string): { left: Thing[]; words: string; rows: Row[] } {
    const { store: s } = this.o, left: Thing[] = [], rows: Row[] = [], mend = (x: Thing, words: string): void => { const mine = s.stamp('thing', x.id, 'words'); if (words && words !== x.words && later(mine)) rows.push([this.when(at, mine), 'thing', x.id, { words }]); };
    let rest = text;
    for (const x of things) {
      const own = this.said(x), at = this.address(x), href = at && /\]\(([^)]*)\)$/.exec(this.link('', at))![1], all = rest.split('\n');
      if (rest === own || rest.startsWith(`${own}\n`)) { left.push(x); rest = rest.slice(own.length + 1); continue; }
      let end = -1;
      if (x.kind === 'piece' && x.mime === 'table') {
        const was = own.split('\n').map((r) => r.split(' | '));
        end = all.findIndex((r) => (was[0].length > 1 ? !r.includes(' | ') : !was.some(([c]) => c === r))) - 1;
        if (end === -2) end = all.length - 1;
        if (end >= 0) mend(x, cellsBack(x.words, was.map((r) => r.join('\t')).join('\n'), all.slice(0, end + 1).map((r) => r.split(' | ').join('\t')).join('\n'), (c) => this.mine(c)));
      } else if (href) { end = all.findIndex((r) => r.includes(`](${href})`)); if (end >= 0 && x.kind === 'piece' && x.words) mend(x, plain(this.mine(all.slice(0, end).join('\n'))).trim()); else if (end > 0 || (end === 0 && !/^\[[^\]\n]*\]\([^)\s]*\)$/.test(all[0]))) end = -1; }
      if (end >= 0) { left.push(x); rest = all.slice(end + 1).join('\n'); }
    }
    return { left, words: rest, rows };
  }
  /** When something that comes is said here: at its own time, or as little later than what stands here as can be. */
  private when(at: string, mine: string): string { return since(at) > since(mine) ? this.as(at) : after(mine, this.who); }
  /** Changes to a line, each at its own time. One that is also another gets words of its own with the first of them. `comes`: they count, whenever that was. */
  private dated(l: Line, f: Record<string, [unknown, string]>, comes = false): Row[] {
    const { store: s } = this.o, all = Object.entries(f);
    if (!all.length) return [];
    if (!l.same || l.grown) return all.map(([k, [v, at]]): Row => { const id = k === 'done' ? s.root(l.id) : l.id; return [comes ? this.when(at, s.stamp('line', id, k)) : this.as(at), 'line', id, { [k]: v }]; });
    const at = this.as(last(...all.map(([, [, t]]) => t))), mine = last(...['look', 'words', 'things', 'grown'].map((k) => s.stamp('line', l.id, k)));
    return changed(s, l.id, Object.fromEntries(all.map(([k, [v]]) => [k, v]))).map(([kind, id, g]): Row => [id !== l.id || since(at) > since(mine) ? at : after(mine, this.who), kind, id, g as Record<string, unknown>]);
  }
  /** How large headings of theirs are here that are none yet: as those beside them there, else one step smaller than the one they are under. */
  private sizes(p: Piece, stood: Stood[]): Map<string, number> {
    const { lines } = this.o.store, out = new Map<string, number>(), over = new Map<string, number>([['', 0]]), kin = new Map<string, string[]>();
    const own = (id: string): number => { const l = lines.get(this.lineOf(p, id)); return l && !l.gone ? rank(l.look) : 0; };
    if (!stood.some(({ b }) => kindOf(b) === 'h' && !own(b.id))) return out;
    for (const { b, up } of stood) if (kindOf(b) === 'h') { const all = kin.get(up); if (all) all.push(b.id); else kin.set(up, [b.id]); }
    for (const { b, up } of stood) {
      const above = over.get(up) ?? 0;
      if (kindOf(b) !== 'h') { over.set(b.id, above); continue; }
      let size = own(b.id);
      if (!size) { const all = kin.get(up)!, i = all.indexOf(b.id), near = all.slice(0, i).reverse().map((id) => out.get(id) ?? 0).find(Boolean) ?? all.slice(i + 1).map(own).find(Boolean) ?? 0; size = Math.min(6, Math.max(near, above + 1)); }
      out.set(b.id, size); over.set(b.id, size);
    }
    return out;
  }

  // where they stand ------------------------------------------------------------------------------------------------------

  /** The lines of a page as they are read: under which each stands, passing over headings, which have what is said under them after them here; and since when. `raw`: the one it is truly under. `head`: whether one is a heading for them. */
  private seats(page: string, head: (id: string) => boolean = () => false): (Seat & { raw: string })[] {
    const { store: s } = this.o, way: (Seat & { raw: string; size: number })[] = [], stamp = (id: string, ...all: string[]): string => last(...all.map((k) => s.stamp('line', id, k)));
    return s.page(page).map(({ line: l, depth }) => {
      way.length = Math.min(way.length, depth);
      const over = way.at(-1);
      let at = stamp(l.id, 'page', 'up', 'pos');
      // Where one above it was taken away, it stands there since then.
      for (let x = s.lines.get(l.up), n = 0; x && x.id !== over?.id && n < 200; x = s.lines.get(x.up), n++) at = last(at, stamp(x.id, 'gone', 'page', 'up', 'pos'));
      if (over?.size) at = last(at, over.at, stamp(over.id, 'look')); else if (over && head(over.id)) at = last(at, stamp(over.id, 'look'));
      const seat = { id: l.id, up: over ? (over.size ? over.up : over.id) : '', at, raw: over?.id ?? '', size: rank(l.look) };
      way.push(seat);
      return seat;
    });
  }

  /** New lines of theirs, and lines that were moved there later, are put where they stand there. Whether any came from another page. `was`: how large headings were before. */
  private lay(p: Piece, page: string, was: Map<string, number>, stood: Stood[]): boolean {
    const { store: s } = this.o, heads = (id: string): boolean => { const b = p.b.get(this.alias.get(id) ?? id); return !!b && kindOf(b) === 'h'; }, here = this.seats(page, heads), own = new Map(here.map((x) => [x.id, x])), sizes = this.sizes(p, stood), rows: Row[] = [], fresh = new Map<string, Block>(), comes = new Set<string>(), blocks = new Map<string, Block>(), ups = new Map<string, string>(), lost = new Map<string, string>(), theirs: Their[] = [];
    // A line there that says nothing, and has nothing under it that does, is somewhere to write: it is here when something is written.
    const says = new Set<string>();
    for (const { b, up } of stood.toReversed()) if (says.has(b.id) || b.text?.[0].trim() || (!isWords(kindOf(b)) && this.can(b))) { says.add(b.id); if (up) says.add(up); }
    const lineFor = (b: Block): string => {
      const id = this.lineOf(p, b.id), l = s.lines.get(id);
      if (own.has(id)) return id;
      if (l && !(l.page !== page && this.claims(b, l))) return '';
      const there = l && !l.gone ? this.all.get(l.page.slice(2))?.b.get(b.id) : undefined;
      if (l && !(there && !there.gone?.[0])) { comes.add(id); return id; }
      if (!says.has(b.id) || !this.can(b)) return '';
      const name = l ? idOf(`${p.id} ${b.id}`) : id;
      if (l) this.alias.set(name, b.id);
      fresh.set(name, b);
      return name;
    };
    // Where each stands there. What is under a heading stands beside it here; and what is not here is passed over.
    const at = new Map<string, { b: Block; line: string; up: string; over: string; open: boolean; at: string; told: string }>();
    for (const { b, up } of stood) {
      const line = lineFor(b), over = at.get(up), mine = [b.parent?.[1], b.pos?.[1]], only = (r?: string): string => (r && this.foreign(r) ? r : '');
      let since0 = last(...mine.map(only)), all = last(...mine);
      if (over?.open) { since0 = last(since0, over.at); all = last(all, over.told, over.b.kind?.[1]); }
      // It became a heading there, or is none any more: what is under it stands elsewhere since then.
      if (over && (kindOf(over.b) === 'h') !== !!was.get(over.line)) { since0 = last(since0, only(over.b.kind?.[1])); all = last(all, over.b.kind?.[1]); }
      // Here it stood truly under one that was a heading until they changed that: beside it, as they read it.
      const raw = line ? own.get(line)?.raw ?? '' : '', no = raw && was.get(raw) && !rank(s.lines.get(raw)!.look) ? p.b.get(this.alias.get(raw) ?? raw)?.kind?.[1] : '';
      if (no) { since0 = last(since0, only(no)); all = last(all, no); }
      const seat = { b, line, up: over ? (over.open ? over.up : over.line) : '', over: over ? over.line || over.over : '', open: kindOf(b) === 'h' || !line, at: since0, told: all };
      at.set(b.id, seat);
      if (line) { theirs.push({ id: line, up: seat.up, at: since0, told: all }); blocks.set(line, b); ups.set(line, seat.over); const t = this.lost(p, page, b); if (t) lost.set(line, t); }
    }
    const met = agreed(here, theirs), ranks = this.heads(blocks, ups, (id) => (fresh.has(id) ? kindOf(fresh.get(id)!) === 'h' ? sizes.get(fresh.get(id)!.id) ?? 1 : 0 : rank(s.lines.get(id)!.look)), lost, this.moved.has(p.id), fresh), holds = new Set(here.map((x) => x.raw)), { rank: turned } = headed(met.filter(({ id }) => blocks.has(id) || holds.has(id) || !this.empty(s.lines.get(id)!)), ranks);
    for (const [id, r] of turned) if (!fresh.has(id)) { const t = blocks.get(id)?.parent?.[1] ?? '', look = s.stamp('line', id, 'look'); rows.push([since(t) > since(look) ? this.as(t) : after(look || this.moment(1), this.who), 'line', id, { look: `h${r}` }]); }

    // Those that are in their place stay. Each of the others comes right after what it follows.
    const nth = new Map(here.map((x, i) => [x.id, i])), seat = new Map(theirs.map((x) => [x.id, x])), want = new Map<string, string[]>(), moves = new Set<string>();
    for (const { id, up } of met) { const all = want.get(up); if (all) all.push(id); else want.set(up, [id]); }
    for (const [up, ids] of want) { const there = ids.filter((id) => own.get(id)?.up === up), stay = new Set(calm(there, nth, (id) => last(own.get(id)!.at, seat.get(id)?.at))); for (const id of ids) if (!stay.has(id)) moves.add(id); }
    for (const x of here) if (x.raw !== x.up && moves.has(x.raw)) moves.add(x.id);
    if (moves.size) {
      const first = new Map<string, string>(), next = new Map<string, string>(), end = new Map<string, string>(), under = new Map<string, string>(), touched = new Set<string>(), before = new Map<string, string>(), by = new Map(met.map((x) => [x.id, x.by]));
      for (const { id, raw } of here) if (!moves.has(id)) { under.set(id, raw); if (end.has(raw)) next.set(end.get(raw)!, id); else first.set(raw, id); end.set(raw, id); }
      for (const { id, up } of met) {
        const prev = before.get(up);
        before.set(up, id);
        if (!moves.has(id)) continue;
        // Before what stands truly under a heading, or beside the one before it.
        const inner = prev !== undefined && first.has(prev) && ranks.rank(prev) > 0, over = prev === undefined ? up : inner ? prev : under.get(prev)!, follows = prev === undefined || inner ? first.get(over) : next.get(prev);
        if (prev === undefined || inner) first.set(over, id); else next.set(prev, id);
        if (follows !== undefined) next.set(id, follows); else next.delete(id);
        under.set(id, over); touched.add(over);
      }
      for (const over of touched) {
        const ids: string[] = [];
        for (let id = first.get(over); id !== undefined; id = next.get(id)) ids.push(id);
        const pos = seated(ids.map((id) => { const l = s.lines.get(id); return { has: moves.has(id) || l?.up !== over ? undefined : l.pos, likes: blocks.get(id)?.pos?.[0] }; }));
        ids.forEach((id, i) => {
          const l = s.lines.get(id), b = blocks.get(id), mine = last(...['page', 'up', 'pos'].map((k) => s.stamp('line', id, k))), t = seat.get(id)?.at ?? '';
          if (l && !moves.has(id) && l.up === over && l.pos === pos[i]) return;
          const stamp = !l ? this.as(this.born(b!)) : by.get(id) === 'theirs' && since(t) > since(mine) ? this.as(t) : after(mine, this.who);
          rows.push([stamp, 'line', id, { ...(!l || comes.has(id) ? { page } : {}), up: over, pos: pos[i], ...(l ? {} : { made: this.first(b!) }) }]);
          if (l?.gone && comes.has(id)) { const away = s.stamp('line', id, 'gone'); rows.push([since(stamp) > since(away) ? stamp : after(away, this.who), 'line', id, { gone: 0 }]); }
          if (!l) rows.push(...this.filled(id, b!, turned.get(id) ?? sizes.get(b!.id) ?? 1));
        });
      }
    }
    if (rows.length) s.settle(rows);
    // What was brought in there just now is something that came. What was typed there is not.
    const news = [...fresh].filter(([, b]) => { const r = b.emb ?? b.pics; return !isWords(kindOf(b)) && !!r && this.foreign(r[1]) && Date.now() - stampTime(r[1]) < LONG; }).map(([id]) => id);
    if (news.length) this.came.set(page, [...this.came.get(page) ?? [], ...news]);
    return comes.size > 0;
  }
  /** Somewhere to write, and nobody else's. */
  private empty(l: Line): boolean { const x = this.o.store.seen(l); return !x.words.trim() && x.look !== 'hr' && !this.things(l).length; }
  /** What is needed to show it is here. */
  private can(b: Block): boolean { const k = kindOf(b), v = k === 'e' ? b.emb?.[0] : k === 'pic' ? b.pics?.[0] : null; return !this.hides(b) && (isWords(k) || (!!v && this.cards.has(JSON.stringify(v)))); }
  /** When it was put there, and when anything was said of it first. */
  private born(b: Block): string { return last(b.parent?.[1], b.pos?.[1]) || last(b.kind?.[1], b.text?.[1], b.emb?.[1], b.pics?.[1]) || this.moment(Date.now()); }
  private first(b: Block): number { let at = Infinity; for (const r of [b.parent, b.pos, b.kind, b.text, b.emb, b.pics]) if (r) at = Math.min(at, stampTime(r[1])); return at === Infinity ? Date.now() : at; }
  /** What a new line of theirs says here. */
  private filled(id: string, b: Block, size: number): Row[] {
    const k = kindOf(b), kind = this.as(b.kind?.[1] ?? this.born(b)), row = (stamp: string, f: Record<string, unknown>): Row => [stamp, 'line', id, f];
    if (!isWords(k)) { const reg = (k === 'e' ? b.emb : b.pics)!, { things, words } = this.cards.get(JSON.stringify(reg[0]))!; return [row(kind, { look: '' }), row(this.as(reg[1]), { words, things })]; }
    const t = b.text?.[0] ?? '', since0 = b.text?.[1] ?? this.born(b), at = this.as(since0), is = this.signed(k, t), table = is.rows && this.newTable(b, is.rows, since0), of = this.knows && b.text ? madeOf(b)?.or ?? [] : [];
    return [
      ...(table ? [table.row] : []),
      row(is.look ? last(kind, at) : b.look?.[0] && k === 'li' ? last(kind, this.as(b.look[1])) : kind, { look: is.look || (k === 'h' ? `h${size}` : k === 'li' ? b.look?.[0] || 'li' : k === 'q' ? 'quote' : '') }),
      row(at, { words: is.look === 'hr' || table ? '' : this.wordsIn(k, t), ...(table ? { things: [table.id] } : {}), ...(is.done ? { done: true } : {}), ...(of.length ? { others: of.map((x): Other => ({ words: this.wordsIn(k, x), ...this.whose(b, x) })) } : {}) }),
    ];
  }
  /**
   * What they say of a line's place among headings. A line may stand beside a heading there, and not under it: that reads the
   * same, and stays as it is until something of it is changed here. `blocks`: what they know, before they are told anything.
   * `lost`: since when what they have it under is not here. `moved`: they have moved something just now.
   */
  private heads(blocks: Map<string, Block>, ups: Map<string, string>, size: (id: string) => number, lost: Map<string, string>, moved: boolean, fresh?: Map<string, Block>): Heads {
    const { store: s } = this.o, sides = (id: string): [theirs: string, ours: string] => {
      const b = blocks.get(id), place = last(...['page', 'up', 'pos'].map((k) => s.stamp('line', id, k))), head = !!size(id) || (!!b && kindOf(b) === 'h');
      let theirs = '', ours = lost.get(id) ?? '';
      for (const r of [b?.parent, b?.pos, b?.kind]) if (r && this.foreign(r[1])) theirs = last(theirs, r[1]);
      // What we made of a line that is no heading and was none says nothing of where it stands. Of theirs it is not known what it was.
      for (const [told, mine] of [[last(b?.parent?.[1], b?.pos?.[1]), place], [b?.kind?.[1], head ? s.stamp('line', id, 'look') : '']] as const) if (mine && since(mine) > since(told ?? '')) ours = last(ours, mine);
      return [theirs, ours];
    };
    return { rank: size, up: (id) => ups.get(id) ?? null, later: (id, among, beside, sized) => { if (fresh?.has(id)) return true; if (sized && !moved) return false; const all = [id, ...among].filter((x) => x && !fresh?.has(x)).map(sides); return since(last(...all.map(([t]) => t), ...beside.map((x) => (x ? sides(x)[0] : '')))) >= since(last(...all.map(([, o]) => o))); } };
  }

  // telling them what is said here ----------------------------------------------------------------------------------------------

  /** Since when what a block stands under there was taken away here, or moved to another page, as long as they do not know. */
  private lost(p: Piece, page: string, b: Block): string {
    const { store: s } = this.o;
    let out = '';
    for (let u = p.b.get(b.parent?.[0] ?? ''), n = 0; u && n < 200; u = p.b.get(u.parent?.[0] ?? ''), n++) {
      const l = s.lines.get(this.lineOf(p, u.id));
      if (!l || (!l.gone && l.page === page)) break;
      const at = s.stamp('line', l.id, l.gone ? 'gone' : 'page');
      if (since(at) > since(u.gone?.[1] ?? '')) out = last(out, at);
    }
    return out;
  }
  /** Whether another computer of ours has said something of it that its own log has not brought here yet. */
  private awaited(stamp: string): boolean { const who = stamp.slice(22), at = stampTime(stamp); return who !== this.who && this.ours.has(who) && at > this.o.store.lastOf((w) => w === who) && Date.now() - at < LOG; }
  /** What a page says is said there: each line that is not as it is there, and where it stands. How long until that has to be done once more; 0 when it is done. */
  private tell(p: Piece, page: string, only: Set<string> | null): number {
    const { store: s } = this.o, seats = only ? [] : this.seats(page), own = new Map(seats.map((x) => [x.id, x])), holds = new Set(seats.map((x) => x.raw)), over = new Map<string, string>(), here: Seat[] = [], name = (id: string): string => (id ? this.alias.get(id) ?? id : ''), names = new Set<string>(), made = new Set<string>(), knew = new Map<string, Block>(), lost = new Map<string, string>();
    let more = 0;
    const put = (b: Block, was?: Block): Block => { if (b !== was) { p.b.set(b.id, b); this.bodies.delete(p.id); } return b; };
    for (const id of only ?? own.keys()) {
      const l = s.lines.get(id);
      if (!l || l.gone || l.page !== page) continue;
      const is = name(id), had = p.b.get(is), x = s.seen(l), v = had && this.hides(had) ? null : this.view(l, had), seat = own.get(id);
      // An empty line is not told of. Of what is locked nothing is said, not even that it is there.
      if (!had && (!v || (this.empty(l) && !holds.has(id)))) { if (seat) over.set(id, over.get(seat.up) ?? seat.up); continue; }
      const born = last(seat?.at, this.at(l, 'words'), s.stamp('line', id, 'look')) || this.moment(l.made);
      let b: Block = had ?? { id: is };
      if (b.gone?.[0]) b = { ...b, gone: this.say(b.gone, false, last(this.at(l, 'words'), this.at(l, 'things'), s.stamp('line', id, 'gone'), s.stamp('line', id, 'page')), undefined, true) };
      for (const k of ['kind', 'look', 'emb', 'pics'] as const) {
        const say = v?.[k], was = b[k] as Reg | undefined, same = !!say && !!was && this.same(k, was[0], say[0]);
        // Another heading, or another point, is the same there; that it was changed is said all the same.
        if (!say || (same && !(k === 'kind' && since(say[1]) > since(was[1])))) continue;
        const now = same ? [was[0], say[1]] as Reg : this.say(was, say[0], say[1] || born, say[2] || born);
        if (now !== was) b = { ...b, [k]: now };
      }
      // What another computer of ours wrote there meanwhile is put together with it first, and what came is in the line first.
      if (v?.text && isWords(kindOf(b))) { if (this.o.both.waits(l.id) || this.old.get(p.id)?.has(is)) more = 250; else b = this.texted(b, l, v, born); }
      put(b, had);
      names.add(is);
      if (had) { knew.set(id, had); const t = only ? '' : this.lost(p, page, had); if (t) lost.set(id, t); } else made.add(is);
      if (seat) here.push({ id, up: over.get(seat.up) ?? seat.up, at: seat.at });
    }
    if (only) return more;

    // What does not stand here any more.
    for (const b of [...p.b.values()]) {
      if (b.gone?.[0] || names.has(b.id)) continue;
      const l = s.lines.get(this.lineOf(p, b.id));
      if (l && (l.gone || l.page !== page)) put({ ...b, gone: this.say(b.gone, true, s.stamp('line', l.id, l.gone ? 'gone' : 'page') || this.moment(l.gone || l.made)) }, b);
    }

    // Where each stands, in the way they have it: under its heading.
    const stands = new Map(tree(p).map(({ b, up }) => [b.id, up])), lines = new Map(here.map((x) => [name(x.id), x.id])), blocks = new Map<string, Block>(), ups = new Map<string, string>();
    for (const { id } of here) { const is = name(id); if (made.has(is) || !stands.has(is)) continue; blocks.set(id, knew.get(id)!); let up = stands.get(is)!; while (up && !lines.has(up)) up = stands.get(up) ?? ''; ups.set(id, up && lines.get(up)!); }
    const { up } = headed(here.map((x) => ({ id: x.id, up: x.up, by: 'ours' })), this.heads(blocks, ups, (id) => rank(s.lines.get(id)!.look), lost, this.moved.has(p.id))), kin = new Map<string, Seat[]>(), todo: [Block, 'parent' | 'pos', string, string][] = [];
    for (const x of here) { const to = name(up.get(x.id)!), all = kin.get(to); if (all) all.push(x); else kin.set(to, [x]); }
    for (const [to, all] of kin) {
      // What stands there under something that is not here stays there, unless it was moved here since.
      const list = all.filter((x) => { const b = blocks.get(x.id), at = b ? stands.get(b.id)! : ''; return !(b && at && !lines.has(at) && since(x.at) <= since(last(b.parent?.[1], b.pos?.[1]))); });
      const pos = seated(list.map((x) => { const b = blocks.get(x.id); return { has: b && stands.get(b.id) === to ? b.pos?.[0] ?? 'i' : undefined, likes: s.lines.get(x.id)!.pos }; }));
      list.forEach((x, i) => {
        const b = p.b.get(name(x.id))!, there = blocks.has(x.id);
        // Each side put one of two under the other: there both stand at the top then, until one of them says so.
        const says = b.parent?.[0] ?? '', round = !stands.get(b.id) && !!says && stands.has(says);
        if (!there || (says !== to && (round || stands.get(b.id) !== to))) todo.push([b, 'parent', to, x.at]);
        const put = last(...['page', 'up', 'pos'].map((k) => s.stamp('line', x.id, k)));
        if (!there || (b.pos?.[0] ?? 'i') !== pos[i]) todo.push([b, 'pos', pos[i], x.at]); else if (since(put) > since(last(b.parent?.[1], b.pos?.[1]))) todo.push([b, 'pos', pos[i], put]);
      });
    }
    if (todo.some(([b, k]) => b[k] && this.awaited(b[k]![1]))) return 3000;
    for (const [{ id }, k, v, at] of todo) { const b = p.b.get(id)!; put({ ...b, [k]: this.say(b[k], v, at || this.moment(s.lines.get(lines.get(id)!)!.made), undefined, true) }, b); }
    return more;
  }
}
