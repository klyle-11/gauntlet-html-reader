// Each outline and each day as a text of its own, in Pages: for any editor on this computer, and for a phone that has the
// same folder. What is written on a page is in its file a moment later, and what is written in the file is on the page.
//
// The logs are still what counts. A file that was changed is held against what it was when it was last written, and only
// the difference is taken: so one can write here and another there, on the same page, and neither is written over. Who
// changed a page writes its file, so that two computers do not write one at the same time.
//
// Each file ends with a line of nothing but spaces and tabs, which says what the text was when Outline wrote it (text.ts). As
// long as that is so, nobody wrote in it, and what it says is in a log, here or on its way. When it is not, that is the text
// someone began with, and what they did to it is known on every computer alike: whoever wrote that text takes it in at once,
// and the others hear of it from there, or do it themselves after a while.
//
// An editor may have taken that line away, or nobody here knows that text. Then what was meant is worked out from the words,
// and while another computer is at work only words that nobody had written before are taken for new.
//
// A file that is empty, or is not there, never takes anything away: it is written again.
import { closeSync, existsSync, fstatSync, ftruncateSync, mkdirSync, openSync, renameSync, statSync, watch, writeFileSync, writeSync, type FSWatcher } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { between, idOf, isDay, stampTime } from './bits.ts';
import { fileName } from './files.ts';
import type { Line, Op, Row } from './model.ts';
import type { Outline } from './outline.ts';
import { Then } from './past.ts';
import { addressed, addresses, agree, apart, bornAs, decoded, EMPTY_PAGE, isBorn, markOf, missing, moment, owned, parts, plainly, sealed, taken, unsealed, written, type How, type Names, type Of, type Part, type Written } from './text.ts';
import { fromMarkdown, plain, typed } from './words.ts';

/** How long things take; a test is in more of a hurry. */
export interface Pace {
  /** From opening to the first file. From a change to its file, and at most while one goes on writing. */
  open: number; soon: number; often: number;
  /** A file is read when nothing was written in it for so long; one that is new, or gone, is believed after a while; one that someone wrote in is not written at once. */
  quiet: number; named: number; still: number;
  /** All the files are looked at this often, whatever is said about them. */
  every: number;
  /** Another computer is at work when it wrote something so long ago; its log may come so much later than a file; and after opening, or waking up, a while is left for all of it to come. */
  others: number; log: number; first: number;
  /** An editor may have had an older text open when it was written in. */
  back: number;
  /** A file that is seen so soon after it was written was written on this computer. */
  here: number;
}
const PACE: Pace = { open: 1500, soon: 1200, often: 5000, quiet: 120, named: 1500, still: 2500, every: 30_000, others: 600_000, log: 15_000, first: 45_000, back: 180_000, here: 1000 };
const DAY = 86_400_000;
/** Longer than anyone writes, and too long to be held against another. */
const MOST = 2 << 20;
/** The shared record of whether the files are kept: no outline, so it is not here for anyone who lists them. */
const SWITCH = 'pages';

/** A page's file as it was last seen here. */
interface Kept {
  page: string; file: string; size: number; mtime: number;
  /** Of all that is in it; '' when that is not to be believed: the write was cut off, or it was empty. */
  sum: string;
  /** What stands before the words of the page and is not of it: the properties some editors write there, or its name. */
  head: string;
  /** The mark in it, '' when there is none; whether the text of that mark was written by this program; and who wrote what is in it now. */
  mark: string; own: boolean; by: Hand;
}
interface There { file: string; size: number; mtime: number }
/** `told`: the page was changed; `own`: here. */
interface Due { at: number; first: number; told: boolean; own: boolean }
/** Who wrote a text: an Outline, someone at this computer, or someone elsewhere. */
type Hand = '' | 'here' | 'away';
/** What a file said at some time: each piece of it with its line, the mark that was in it, and whether the text it was made of was written by this program. */
interface Text { at: number; w: Written; mark: string; own: boolean; by: Hand }

const key = (s: string): string => s.normalize('NFC').toLowerCase();
const stemOf = (file: string): string => basename(file).slice(0, -3).normalize('NFC');
const sumOf = (s: string): string => `${idOf(s)}-${s.length}`;
/** At least half of the shorter of the two is in both. */
const near = (was: Written, now: Part[]): boolean => { const a = was.parts.length, b = now.length; return !!a && !!b && Math.max(a, b) - apart(was, now) >= Math.min(a, b) / 2; };
const said = (title: string): string => plain(fromMarkdown(title));
/** The properties some editors write before a text. */
const headOf = (text: string): string => /^\ufeff?---[ \t]*\r?\n(?=[\w-]+:)(?:(?:[\w-]+:|[ \t]+|- ).*\r?\n|[ \t]*\r?\n)*?---[ \t]*(?:\r?\n)+/.exec(text)?.[0] ?? '';
/** A heading at the very top. When it is only the name of the file it is not one of the page's lines. */
const titleOf = (text: string): RegExpExecArray | null => /^[ \t]*#[ \t]+(.+?)[ \t]*(?:\r?\n[ \t]*)*(?:\r?\n|$)/.exec(text);
/** A name a cloud gives to one of two texts that were written at the same time. */
const COPY = /^(.+?)(?: \d{1,2}| \(.{1,80}\)|\.sync-conflict-.*|-[\w-]{2,40})$/;

export class Pages {
  private o: Outline;
  private pace: Pace;
  private kept = new Map<string, Kept>();
  /** The page a file is of. */
  private owner = new Map<string, string>();
  /** What the files said lately, the last one first. */
  private texts = new Map<string, Text[]>();
  /** The folder a page's file was put in; the name of its file; the page by that name. */
  private dirs = new Map<string, string>();
  private stems = new Map<string, string>();
  private by = new Map<string, string>();
  private due = new Map<string, Due>();
  /** What is in a file and not understood yet; files that are not there; files that are for others to write: since when. */
  private news = new Map<string, { sum: string; at: number }>();
  private missing = new Map<string, number>();
  private behind = new Map<string, number>();
  private beside = new Set<string>();
  /** What stood in a page's file and was put aside by a cloud, for what another wrote at the same time. */
  private aside = new Map<string, string>();
  private wrong = new Map<string, string>();
  private timer: NodeJS.Timeout | null = null;
  private looks: { t: NodeJS.Timeout; at: number } | null = null;
  private beat: NodeJS.Timeout | null = null;
  private opens: NodeJS.Timeout | null = null;
  private watcher: FSWatcher | null = null;
  private off: (() => void) | null = null;
  private last: Promise<void> = Promise.resolve();
  private working = false;
  private closed = false;
  private since = 0;
  private woke = 0;

  constructor(o: Outline, pace: Partial<Pace> = {}) { this.o = o; this.pace = { ...PACE, ...pace }; }
  get dir(): string { return join(this.o.home, 'Pages'); }
  /** The files are kept unless someone said not to, on any of the computers. */
  get on(): boolean { return this.o.store.libraries.get(SWITCH)?.name !== 'off'; }
  /** Why a file could not be read or written, '' when all could. */
  get failed(): string { return [...this.wrong.values()][0] ?? ''; }
  /** What is remembered of the files, on this computer, by this program. */
  private get memo(): string { return join(this.o.settings.dir, 'pages', `${this.o.store.clock.who}-${idOf(this.o.home)}`); }
  private get idle(): boolean { return this.closed || !this.beat || !this.on || this.o.settings.now.paused || !existsSync(this.o.home); }

  // from opening to closing --------------------------------------------------------------------------------------------

  start(): void {
    this.off ??= this.o.store.on(({ rows }) => this.heard(rows));
    if (this.on) this.opens = setTimeout(() => this.begin(), this.pace.open).unref();
  }
  private begin(): void {
    if (this.beat || this.closed) return;
    this.since = this.woke = Date.now();
    this.beat = setInterval(() => {
      // A computer that slept hears first of what happened meanwhile.
      const now = Date.now();
      if (now - this.woke > 3 * this.pace.every) this.since = now;
      this.woke = now;
      this.glance(0);
    }, this.pace.every).unref();
    this.name();
    void this.alone('', async () => { await this.recall(); await this.look(); for (const page of this.all()) this.again(page, 0, true); });
  }
  private end(): void {
    if (this.beat) clearInterval(this.beat);
    for (const t of [this.timer, this.looks?.t, this.opens]) if (t) clearTimeout(t);
    this.watcher?.close();
    this.beat = this.timer = this.looks = this.opens = this.watcher = null;
  }
  /** What was written here since the last file is in the files too when the app is closed. */
  stop(): void {
    this.off?.(); this.off = null;
    if (!this.idle) for (const [page, { own }] of this.due) if (own) try { this.leave(page); } catch { /* at the next opening */ }
    this.closed = true;
    this.end(); this.due.clear();
  }
  /** Kept, or not any more: then the files are taken away, but for those someone wrote in since. */
  async turn(on: boolean): Promise<void> {
    if (on !== this.on) this.o.store.change([['place', SWITCH, { name: on ? 'on' : 'off', gone: 1 }]]);
    await this.last;
  }
  private async clear(): Promise<void> {
    if (this.on) return;
    await this.recall();
    const dirs = new Set(['Days', '.', ...[...this.kept.values()].map((k) => dirname(k.file))]);
    for (const k of this.kept.values()) await this.away(k);
    for (const d of [...dirs].sort((a, b) => b.length - a.length)) await rmdir(join(this.dir, d)).catch(() => {});
    await rm(this.memo, { recursive: true, force: true });
    for (const m of [this.kept, this.owner, this.texts, this.dirs, this.news, this.missing, this.behind, this.aside, this.due]) m.clear();
  }
  /** One thing after another: nothing here is done twice at once. What goes wrong is said of what it was. */
  private alone(what: string, f: () => Promise<void>): Promise<void> {
    return (this.last = this.last.then(() => (this.closed ? undefined : f())).then(() => { this.wrong.delete(what); }, (e) => { this.wrong.set(what, `${what && `${this.fileOf(what)}: `}${e instanceof Error ? e.message : String(e)}`); if (what) this.again(what, this.pace.every, true, true); }));
  }

  // what changed here --------------------------------------------------------------------------------------------------

  /** Every page that has a file: the outlines, and the days with anything on them. */
  private *all(): Generator<string> { yield* [...this.stems.keys()]; for (const page of [...this.o.store.pages.keys()]) if (page[0] === 'd') yield page; }
  private stands(page: string): boolean { return page[0] === 'l' ? this.stems.has(page) : page[0] === 'd' && !!this.o.store.pages.get(page)?.size; }

  private heard(rows: Row[]): void {
    const s = this.o.store;
    if (rows.some(([, kind, id]) => kind === 'place' && id === SWITCH)) { if (this.on) this.begin(); else if (this.beat) { this.end(); void this.alone('', () => this.clear()); } }
    if (!this.beat) { s.left.clear(); return; }
    const own = rows.some(([stamp]) => stamp.slice(22) === s.clock.who), pages = new Set(s.left), lines = (ids: Iterable<string> = []): void => { for (const id of ids) for (const l of s.family(id)) pages.add(l.page); };
    s.left.clear();
    let names = false;
    for (const [, kind, id, f] of rows) {
      if (kind === 'line') { const l = s.lines.get(id)!; pages.add(l.page); lines([id]); if (f.words !== undefined) lines(s.uses.get(`n:${id}`)); }
      else if (kind === 'thing') { if (['title', 'file', 'words', 'gone', 'url', 'src', 'site', 'kind', 'mime'].some((k) => k in f)) lines(s.uses.get(`t:${id}`)); }
      else if (id !== SWITCH && (f.name !== undefined || f.gone !== undefined || f.made !== undefined)) names = true;
    }
    this.twins(rows.flatMap(([, kind, id, f]) => (kind === 'line' && isBorn(id) && (f.page !== undefined || f.words !== undefined) ? [id] : [])));
    if (names) for (const page of this.name()) { pages.add(page); lines(s.uses.get(page)); }
    const now = Date.now();
    for (const page of pages) if (/^[ld]:/.test(page)) { const had = this.due.get(page), first = own && had?.own ? had.first : now; this.due.set(page, { told: true, own: own || !!had?.own, first, at: Math.min(first + this.pace.often, now + this.pace.soon) }); }
    this.wake();
  }
  /**
   * What a person wrote in a file two computers may have taken in before they heard of each other, each as a line of its own.
   * Of two that say the same the one with the lower name stays, and whoever made the other takes that away.
   */
  private twins(ids: string[]): void {
    const s = this.o.store, had = new Set<string>(), ops: Op[] = [], ours = (l: Line): boolean => s.by('line', l.id) === s.clock.who;
    for (const id of ids) {
      const l = s.lines.get(id)!, on = l.gone ? undefined : s.pages.get(l.page), x = on && [...on].map((n) => s.lines.get(n)!).find((x) => x.id !== id && !had.has(x.id) && isBorn(x.id) && x.words === l.words && `${x.things}` === `${l.things}` && Math.abs(x.made - l.made) < this.pace.back && ours(x) !== ours(l));
      if (!x) continue;
      const [own, other] = ours(l) ? [l, x] : [x, l];
      had.add(own.id);
      if (other.id < own.id) ops.push(...[...on!].filter((n) => s.lines.get(n)!.up === own.id).map((n): Op => ['line', n, { up: other.id }]), ['line', own.id, { gone: Date.now() }]);
    }
    if (ops.length) s.change(ops);
  }
  private again(page: string, after: number, told = false, own = false): void {
    const had = this.due.get(page), now = Date.now();
    this.due.set(page, { told: told || !!had?.told, own: own || !!had?.own, first: had?.first ?? now, at: Math.min(had?.at ?? Infinity, now + after) });
    this.wake();
  }
  private wake(): void {
    if (this.working || !this.beat) return;
    if (this.timer) clearTimeout(this.timer);
    let next = Infinity;
    for (const { at } of this.due.values()) next = Math.min(next, at);
    this.timer = next === Infinity ? null : setTimeout(() => { this.timer = null; void this.work(); }, Math.max(0, next - Date.now())).unref();
  }
  /** Everything whose time has come, one page after another, first what was written here. */
  private async work(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      for (;;) {
        if (this.idle) { for (const d of this.due.values()) d.at = Math.max(d.at, Date.now() + this.pace.every); return; }
        let page = '', d: Due | undefined;
        for (const [p, x] of this.due) if (x.at <= Date.now() && (!d || (x.own && !d.own))) { page = p; d = x; }
        if (!d) return;
        const now = d;
        this.due.delete(page);
        await this.alone(page, () => this.settle(page, now));
      }
    } finally { this.working = false; this.wake(); }
  }
  private glance(after: number): void {
    const at = Date.now() + after;
    if (!this.beat || (this.looks && this.looks.at <= at)) return;
    if (this.looks) clearTimeout(this.looks.t);
    this.looks = { at, t: setTimeout(() => { this.looks = null; void this.alone('', () => this.look()); }, after).unref() };
  }
  private watched(): void {
    if (this.watcher || !this.beat || !existsSync(this.dir)) return;
    const stop = (): void => { this.watcher?.close(); this.watcher = null; };
    try {
      this.watcher = watch(this.dir, { recursive: true, persistent: false }, (_, name) => {
        const page = name && this.owner.get(key(name.split(sep).join('/')));
        if (page) this.again(page, this.pace.quiet); else if (!name || !basename(name).startsWith('.')) this.glance(this.pace.quiet);
      });
      this.watcher.on('error', stop);
    } catch { stop(); /* looked at now and then all the same */ }
  }
  /**
   * Who else is at work here: `any` at all, in the last weeks; `beside`, in another program of this computer just now; `far`, on
   * another one lately, or nobody can say yet; `lately`, either. `until`: when what they wrote ought to have come, of a file
   * that was first seen at `at`.
   */
  private others(at = 0): { any: boolean; beside: boolean; far: boolean; lately: boolean; until: number } {
    const { store, settings: { now: { who } } } = this.o, now = Date.now(), here = (w: string): boolean => w === who || w.startsWith(`${who}-`), beside = store.lastOf((w) => w !== store.clock.who && here(w)) > now - this.pace.others, last = store.lastOf((w) => !here(w)), any = last > now - 30 * DAY, just = now - this.since < this.pace.first && (any || !store.lines.size), far = just || !!store.awaited.logs || last > now - this.pace.others;
    return { any, beside, far, lately: beside || far, until: Math.max(far ? at + this.pace.log : beside ? at + this.pace.soon : 0, just ? this.since + this.pace.first : 0, store.awaited.logs ? now + this.pace.still : 0) };
  }

  // names ---------------------------------------------------------------------------------------------------------------

  /**
   * What each outline's file is called, the same on every computer: as the outline. Of two that are called the same, the
   * one that was made first has the name, and the next a number. Those that are called something else than before come back.
   */
  private name(): string[] {
    const was = new Map(this.stems);
    this.stems.clear(); this.by.clear();
    for (const l of [...this.o.store.libraries.values()].filter((x) => !x.gone).sort((a, b) => a.made - b.made || (a.id < b.id ? -1 : 1))) {
      const title = fileName(l.name || 'Untitled'), name = isDay(title) ? `${title}_` : title;
      let stem = name;
      for (let n = 2; this.by.has(key(stem)); n++) stem = `${name} ${n}`;
      this.stems.set(`l:${l.id}`, stem); this.by.set(key(stem), `l:${l.id}`);
    }
    return [...new Set([...was.keys(), ...this.stems.keys()])].filter((page) => was.get(page) !== this.stems.get(page));
  }
  /** A page's file, where the person put it, or among the others. */
  private fileOf(page: string): string { const stem = page[0] === 'd' ? page.slice(2) : this.stems.get(page) ?? 'Untitled', dir = this.dirs.get(page) ?? (page[0] === 'd' ? 'Days' : '.'); return dir === '.' ? `${stem}.md` : `${dir}/${stem}.md`; }

  private names(file: string): Names {
    const o = this.o, up = '../'.repeat(file.split('/').length);
    return {
      page: (to) => { if (to[0] === 'd') return to.slice(2); const stem = to[0] === 'l' && this.stems.get(to); if (!stem) return ''; const name = o.name(to).replace(/[|[\]\s]+/g, ' ').trim(); return stem === name || !name ? stem : `${stem}|${name}`; },
      name: (to) => o.name(to),
      file: (t) => (t.file ? up + addressed(t.file) : ''),
    };
  }
  /** The page someone means by a name in [[…]]. */
  private place(name: string): string | null {
    const s = name.replace(/[|#].*$/, '').replace(/^.*\//, '').replace(/\.md$/i, '').trim();
    if (isDay(s)) return `d:${s}`;
    const page = this.by.get(key(s)), lib = page ? null : this.o.library(s);
    return page ?? (lib && `l:${lib.id}`);
  }
  private text(page: string, file = this.fileOf(page)): Written { return written(this.o.store, page, this.names(file)); }

  // a page and its file -------------------------------------------------------------------------------------------------

  /** What was written in the file is taken in first; then the file says what the page says. */
  private async settle(page: string, d: Due): Promise<void> {
    if (this.idle) return this.again(page, this.pace.every, d.told, d.own);
    if (page[0] === 'l' && !this.stands(page)) { const k = this.kept.get(page); if (k) { await this.away(k); this.forget(page); } return; }
    const file = await this.check(page, d), other = this.others();
    if (file === 'wait' || (file === 'same' && !d.told)) return;
    let k = this.kept.get(page), own = d.own || file === 'taken';
    if (!this.stands(page)) { if (k) { await this.away(k); this.forget(page); } return; }
    if (k && k.file === this.fileOf(page) && await this.says(k, this.text(page))) { this.behind.delete(page); return this.mark(k, d); }
    // One that has to make room for another of its name does so by itself.
    if (k && k.file !== this.fileOf(page) && this.o.store.by('place', page.slice(2)) === this.o.store.clock.who) own = true;
    // Who changed it writes it. When nobody does, someone else has to: but a text that another wrote says more than is known here.
    if (!own && (other.lately || (k && !k.own && other.any))) {
      const since = this.behind.get(page) ?? Date.now(), left = since + (!k ? this.pace.first : other.far || !other.beside ? this.pace.others : 3 * this.pace.often) - Date.now();
      this.behind.set(page, since);
      if (left > 0) return this.again(page, left, true);
    }
    // Someone is still at it.
    const left = k && file !== 'same' ? k.mtime + this.pace.still - Date.now() : 0;
    if (left > 0) return this.again(page, left, true, own);
    if (k && k.file !== this.fileOf(page)) {
      if (!await this.rename(k)) return this.again(page, this.pace.soon, true, own);
      k = this.kept.get(page);
      if (k && await this.says(k, this.text(page))) return;
    }
    await this.write(page, this.text(page));
  }
  /** One that someone made gets its mark when nobody has written in it for a while: not a letter of it is another. An editor that takes the mark away is let be. */
  private async mark(k: Kept, d: Due): Promise<void> {
    if (k.mark || !k.sum || this.texts.get(k.page)?.some((t) => t.mark)) return;
    const left = k.mtime + 10 * this.pace.still - Date.now();
    if (left > 0) this.again(k.page, left, true, d.own); else await this.write(k.page, await this.was(k));
  }
  /** The file says what the page says, in the words or signs of whoever wrote it. */
  private async says(k: Kept, w: Written): Promise<boolean> { return !!k.sum && k.head === this.headed(k) && (k.sum === sumOf(k.head + sealed(k.page, w.text)) || agree((await this.was(k)).parts, w.parts)); }
  /** What stands before the words of a page now: its name there is the one it has. */
  private headed({ page, head }: Kept): string { const own = headOf(head), title = titleOf(head.slice(own.length)), name = this.o.name(page); return title && name && said(title[1]) !== name ? `${own}# ${typed(name)}\n\n` : head; }

  /**
   * The file as it is now: 'same' as it was left, 'known' when all that is in it is known, or 'taken' in from it. 'wait'
   * when someone is still writing, or it is not known yet whose words those are.
   */
  private async check(page: string, d: Due): Promise<'same' | 'known' | 'taken' | 'wait'> {
    const { store: s } = this.o, k = this.kept.get(page), file = k?.file ?? this.fileOf(page), path = join(this.dir, file), owner = this.owner.get(key(file)), later = (after: number): 'wait' => { this.again(page, after, d.told, d.own); return 'wait'; };
    // Another's, which is about to be called something else.
    if (owner && owner !== page) return later(this.pace.often);
    const is = await seen(path);
    // Not there: whether it has another name now is seen by looking at all of them.
    if (!is) { if (!k) return 'known'; this.glance(0); return later(this.pace.still); }
    if (k && is.size === k.size && is.mtimeMs === k.mtime) return k.sum ? 'same' : 'known';
    if (is.size > MOST) throw new Error('This is too long to be a page');
    const raw = await readFile(path, 'utf8'), then = await seen(path);
    if (!then || then.size !== is.size || then.mtimeMs !== is.mtimeMs) return later(this.pace.quiet);
    const { text, mark } = unsealed(raw), sum = sumOf(raw), own = headOf(text), title = titleOf(text.slice(own.length)), had = k ? titleOf(k.head.slice(headOf(k.head).length)) : null, whole = !s.pages.get(page)?.size;
    // The page of that name is another one now, and this is that one's.
    if (k && k.sum !== sum && page[0] === 'l' && (this.by.get(key(stemOf(file))) ?? page) !== page) { this.forget(page); this.glance(0); return later(0); }
    // What explains it may be in a log that is there already.
    await s.look();
    // Its name at the top was changed, where it stood before: so was the outline's.
    if (had && title && page[0] === 'l' && title[1] !== had[1] && said(title[1])) s.change([['place', page.slice(2), { name: said(title[1]) }]], '', Math.floor(is.mtimeMs));
    const head = title && (had || (!k && whole && key(fileName(said(title[1]))) === key(stemOf(file)))) ? own + title[0] : own, body = text.slice(head.length), now = parts(body), last = k?.sum ? await this.was(k) : null;
    const heard = this.news.get(page), first = heard?.sum === sum ? heard.at : Date.now(), here = first - is.mtimeMs < this.pace.here;
    // As an Outline wrote it: or whoever had written in it since took that back, when no other Outline was at work that could have.
    const ours = !!mark && mark === markOf(page, body), undone = ours && !!k?.by && !!last && k.mark === mark && is.mtimeMs > k.mtime && !this.others().lately, by: Hand = ours && !undone ? '' : here ? 'here' : 'away';
    const seenAs: Kept = { page, file, size: is.size, mtime: is.mtimeMs, sum, head, mark, own: !!this.texts.get(page)?.some((t) => t.own && mark && t.mark === mark), by };
    if (k?.sum === sum) { await this.save({ ...seenAs, by: k.by }); return 'same'; }
    // An empty one, or half of one that a disk left, says nothing.
    if ((!now.length && !whole) || raw.includes('\0')) { this.keep({ ...seenAs, sum: '', head: k?.head ?? '' }); return 'known'; }
    const w = this.text(page, file), at = Math.floor(Math.min(Date.now(), is.mtimeMs)), known = async (as: Written): Promise<'known'> => { this.news.delete(page); await this.save(seenAs, as); return 'known'; };
    if (agree(now, w.parts)) return known({ ...w, text: body, parts: now.map((p, i): Of => ({ ...w.parts[i], ...p })) });
    // As another Outline wrote it. What was written here lately and is not in it, that one did not know of.
    if (!by) { const as = this.placed(page, { ...EMPTY_PAGE, text: body }, file); if (this.lacks(page, w, as, at)) d.own = true; return known(as); }

    const others = this.others(first), { was, sure, mine } = undone ? { was: last, sure: true, mine: undefined } : await this.began({ page, file, now, at, mark, last, by, late: first - is.mtimeMs > this.pace.back, apart: !!k?.by && await this.parted(k) });
    this.news.set(page, { sum, at: first });
    // What came from elsewhere and has little of what is known here is not to say what is missing in it.
    const lost = !sure && (!last || (!here && !near(was, now))), span = here ? 6 * this.pace.still : this.pace.others + this.pace.back, rows = !sure && (lost || mark || others.lately) ? await s.past(page, lost ? 0 : at - span) : null;
    const both: Op[] = [], how: How = { names: this.names(file), place: (n) => this.place(n), thing: (a) => this.known(a, file), now: at, both, mark, since: at - this.pace.back }, sift = async (ops: Op[], now: Written): Promise<Op[]> => (rows ? this.sifted(ops, rows, at - span, lost) : mine ? owned(ops, now, mine) : ops);
    let got = taken(s, page, was, body, how), ops = await sift(got.ops, got.now), also = await sift(both, got.now);
    if (!ops.length && !also.length) { if (this.lacks(page, w, got.now, at)) d.own = true; return known(got.now); }
    // Whoever wrote the text it was made of takes it in at once, and so does who has it written in right here. For the others what explains it may be on its way; and what nobody here has heard of is explained somewhere.
    const wait = sure ? (seenAs.own ? 0 : here ? (others.beside ? first + this.pace.soon : 0) : others.any ? first + this.pace.log : 0) : Math.max(here ? 0 : others.until, mark && !this.pageOf(mark) ? first + this.pace.others : 0);
    if (wait > Date.now()) return later(wait - Date.now());
    const found = await this.things(now, file, was);
    if (found.size) { both.length = 0; got = taken(s, page, was, body, { ...how, thing: (a) => found.get(a) ?? this.known(a, file) }); ops = await sift(got.ops, got.now); also = await sift(both, got.now); }
    if (this.closed) return 'wait';
    this.news.delete(page);
    this.take(page, ops, also, at);
    await this.save(seenAs, got.now);
    return 'taken';
  }
  /** What a person wrote in a file, on the page: from when it was written. */
  private take(_page: string, ops: Op[], both: Op[], at: number): void { this.o.store.change(ops, '', at); if (both.length) this.o.store.change(both, '', at, true); }

  /**
   * What the page was when whoever wrote in its file had begun, and whether that is certain. The mark says which text it was:
   * that one, or what came of it since; or it is found in the page's past. Without a mark it is one of those of a little
   * before. `late`: it was written long before it came here. `apart`: at the same time as what others made of that text.
   * `mine`: what that hand itself had before, where others wrote too.
   */
  private async began({ page, file, now, at, mark, last, by, late, apart: split }: { page: string; file: string; now: Part[]; at: number; mark: string; last: Written | null; by: Hand; late: boolean; apart: boolean }): Promise<{ was: Written; sure: boolean; mine?: Written }> {
    const all = this.texts.get(page) ?? [], made = all.filter((t) => mark && t.mark === mark), { store: s } = this.o;
    // The nearest of them. Of two as near it is what the same hand wrote last, else the one of which less is gone: two may have written at the same time.
    const nearest = (l: Text[]): Written => {
      const own = l.find((t) => t.by && t.by === by);
      let best = own ?? l[0], least = apart(best.w, now), less = -1;
      for (const t of l) {
        const n = apart(t.w, now);
        // Exactly as that hand had it before: that is what it wants to have again.
        if (t === best || n > least || (own && !n && t.by === by)) continue;
        if (n === least) { if (best === own) continue; if (less < 0) less = missing(best.w, now); const x = missing(t.w, now); if (x >= less) continue; less = x; } else less = -1;
        best = t; least = n;
      }
      return best.w;
    };
    for (const t of made) if (!t.own) t.w = this.placed(page, t.w, file);
    const own = made.find((t) => t.by && t.by === by), first = made.find((t) => !t.by), lately = all.filter((t, i) => !i || t.at > Date.now() - this.pace.back), said = (w: Written): Text => ({ at: 0, w, mark, own: false, by: '' });
    let best: Written | null = null, found = first;
    if (mark ? !first && (split || !own) : !last || late) {
      const names = this.names(file), rows = (await s.past(page)).filter(([stamp]) => stampTime(stamp) <= at + 2000), then = new Then(rows), n = moment(rows, page, now, (x) => this.place(x)), of = (upto: number): Written => { const m = then.at(upto); return written({ page: (p) => m.page(p), things: s.things }, page, names); };
      best = of(n);
      if (mark) for (let i = 0; i < 40 && !found; i++) { const k = n + (i % 2 ? -(i + 1) / 2 : i / 2); if (k < 0 || k > rows.length) continue; const w = i ? of(k) : best; if (markOf(page, w.text) === mark) found = said(w); }
    }
    if (split && found) return { was: found.w, sure: true };
    if (made.length || found) { const was = nearest(first || !found ? made : [...made, found]), mine = (own ?? found)?.w ?? EMPTY_PAGE; return { was, sure: true, ...(was === mine ? {} : { mine }) }; }
    return { was: nearest([...(last ? lately : []), ...(best ? [said(best)] : [])]), sure: false };
  }
  /** What was in a page's file stands beside it now: a cloud kept both of two that were written at the same time. */
  private async parted(k: Kept): Promise<boolean> {
    if (k.sum && this.aside.get(k.page) === k.sum) return true;
    const path = join(this.dir, k.file), stem = key(stemOf(k.file));
    for (const name of await readdir(dirname(path)).catch(() => [])) {
      if (!/\.md$/i.test(name) || !key(name).startsWith(stem) || key(stemOf(name)) === stem) continue;
      const at = join(dirname(path), name);
      if ((await seen(at))?.size === k.size && sumOf(await readFile(at, 'utf8')) === k.sum) return true;
    }
    return false;
  }
  /** A text that another computer wrote, with the lines it is of: as many of them as are known by now. */
  private placed(page: string, w: Written, file: string): Written { const s = this.o.store; return w.rows.length && w.rows.every(([id]) => s.lines.has(id)) ? w : taken(s, page, this.text(page, file), w.text, { names: this.names(file), place: (n) => this.place(n), thing: (a) => this.known(a, file) }).now; }
  /**
   * Of what a file says otherwise, only what is new there: not what a line said a while ago, as another computer may have
   * had it, nor that one is missing which came or was changed meanwhile (`rows`: what was, `recent`: since when). `lost`:
   * nothing is known of what the file was, so nothing is missing in it.
   */
  private async sifted(ops: Op[], rows: Row[], recent: number, lost: boolean): Promise<Op[]> {
    const s = this.o.store, late = new Map<string, Set<string>>(), all = new Set<string>(), out: Op[] = [];
    for (const [, , id, f] of rows) { let had = late.get(id); if (!had) late.set(id, had = new Set([plainly(s.lines.get(id)?.words ?? '')])); if (f.words !== undefined) had.add(plainly(f.words as string)); }
    for (const had of late.values()) for (const w of had) if (w) all.add(w);
    for (const o of ops) {
      if (o[0] !== 'line') { if (!s.things.has(o[1]) || s.when('thing', o[1]) < recent) out.push(o); continue; }
      const [, id, f] = o, words = f.words === undefined ? undefined : plainly(f.words);
      if (!s.lines.has(id)) { if (words ? !all.has(words) : f.things?.length) out.push(o); } else if (lost && f.gone) continue; else if (!late.has(id)) out.push(o);
      else if (words && !late.get(id)!.has(words) && !(await s.history('line', id)).some((v) => v.fields.words !== undefined && plainly(v.fields.words as string) === words)) out.push(['line', id, { words: f.words, ...(f.grown ? { grown: true } : {}) }]);
    }
    // A table of a line that is not taken is not, either.
    const used = new Set(out.flatMap((o) => (o[0] === 'line' ? o[2].things ?? [] : [])));
    return out.filter((o) => o[0] !== 'thing' || s.things.has(o[1]) || used.has(o[1]));
  }
  /** Something that was written on the page here lately is not in the file: another wrote it who did not know of that. */
  private lacks(page: string, w: Written, now: Written, at: number): boolean {
    const s = this.o.store, there = new Set(now.parts.map((p) => p.text)), own = (id: string): boolean => s.by('line', id) === s.clock.who && s.when('line', id) > at - this.pace.others;
    return w.parts.some((p) => !there.has(p.text) && own(w.rows[p.row][0])) || now.rows.some(([id]) => !!s.lines.get(id)?.gone && own(id)) || (w.rows.length === now.rows.length && w.rows.some(([id], i) => id !== now.rows[i][0] && own(id)));
  }

  // writing -------------------------------------------------------------------------------------------------------------

  private async write(page: string, w: Written): Promise<void> {
    const { store } = this.o, k = this.kept.get(page), file = this.fileOf(page), path = join(this.dir, file), head = k ? this.headed(k) : '', all = head + sealed(page, w.text), bytes = Buffer.from(all);
    // The log first: whoever has the file has, or will have, what is in it.
    await store.flush();
    if (store.failed) throw new Error(store.failed);
    await mkdir(dirname(path), { recursive: true });
    const is = await seen(path);
    if (is ? !k || is.size !== k.size || is.mtimeMs !== k.mtime : k) return this.again(page, this.pace.quiet, true, true);
    // Should this be cut off in the middle, what is in the file then is nobody's words.
    if (k) await this.save({ ...k, sum: '' });
    if (this.closed) return;
    const mtime = put(path, bytes, is);
    // Someone wrote in it at this very moment.
    if (!mtime) { if (k) await this.save(k); return this.again(page, this.pace.quiet, true, true); }
    await this.save({ page, file, size: bytes.length, mtime, sum: sumOf(all), head, mark: markOf(page, w.text), own: true, by: '' }, w);
    this.behind.delete(page);
    this.watched();
  }
  /** The outline is called something else now, and so is its file. */
  private async rename(k: Kept): Promise<boolean> {
    const file = this.fileOf(k.page), to = join(this.dir, file), of = this.owner.get(key(file));
    // Another's still, or done already, by another computer or a person.
    if ((of && of !== k.page) || (key(file) !== key(k.file) && existsSync(to))) { await this.away(k); this.forget(k.page); return false; }
    await mkdir(dirname(to), { recursive: true });
    await rename(join(this.dir, k.file), to);
    await this.save({ ...k, file });
    return true;
  }
  /** Taken away, if it is as it was left here: what someone wrote in it since stays. */
  private async away(k: Kept): Promise<void> {
    const path = join(this.dir, k.file), text = await readFile(path, 'utf8').catch(() => null);
    if (text !== null && sumOf(text) === k.sum) await rm(path, { force: true });
  }
  private forget(page: string): void {
    const k = this.kept.get(page);
    if (k && this.owner.get(key(k.file)) === page) this.owner.delete(key(k.file));
    for (const m of [this.kept, this.texts, this.dirs, this.news, this.missing, this.behind, this.aside]) m.delete(page);
    void rm(this.at(page), { force: true }).catch(() => {});
  }

  // the folder ----------------------------------------------------------------------------------------------------------

  private async list(dir = '.', out = new Map<string, There>(), beside = new Set<string>()): Promise<{ texts: Map<string, There>; beside: Set<string> }> {
    await Promise.all((await readdir(join(this.dir, dir), { withFileTypes: true }).catch(() => [])).map(async (f) => {
      // One that a cloud has taken from this disk is only a name, but it is there.
      const cold = /^\.(.+)\.icloud$/.exec(f.name)?.[1], name = cold ?? f.name, file = dir === '.' ? name : `${dir}/${name}`;
      if (name.startsWith('.')) return;
      if (f.isDirectory()) { if (file.split('/').length < 6) await this.list(file, out, beside); return; }
      if (!f.isFile()) return;
      if (!/\.md$/i.test(name)) { if (!cold) beside.add(file); return; }
      const s = cold ? null : await seen(join(this.dir, file)).catch(() => null);
      if (s || cold) out.set(key(file), { file, size: s?.size ?? -1, mtime: s?.mtimeMs ?? -1 });
    }));
    return { texts: out, beside };
  }
  /** Look at every file: which were written in, which are new, which have another name. */
  private async look(): Promise<void> {
    if (this.idle) return;
    this.watched();
    const { texts, beside } = await this.list(), lost: Kept[] = [], now = Date.now();
    // The folder went away meanwhile: that says nothing of what is in it.
    if (this.idle) return;
    for (const k of this.kept.values()) {
      const f = texts.get(key(k.file));
      if (!f) { lost.push(k); continue; }
      texts.delete(key(k.file)); this.missing.delete(k.page);
      if (f.mtime >= 0 && (f.size !== k.size || f.mtime !== k.mtime)) this.again(k.page, 0);
    }
    for (const f of [...texts.values()].filter((x) => x.mtime >= 0 && x.size <= MOST).sort((a, b) => a.mtime - b.mtime || (a.file < b.file ? -1 : 1))) await this.strange(f, lost);
    // Someone may be in the middle of giving it another name. After that it is written again.
    for (const k of lost) {
      if (this.kept.get(k.page) !== k) continue;
      const since = this.missing.get(k.page) ?? now, left = since + (this.others().far ? this.pace.log : 2 * this.pace.still) - now;
      if (left > 0 && this.stands(k.page)) { this.missing.set(k.page, since); this.glance(left); continue; }
      this.forget(k.page); this.again(k.page, 0, true, true);
    }
    for (const file of beside) if (!this.beside.has(file)) await this.came(file);
    this.beside = beside;
  }

  /** A file that is not known: of a page by its name, one that got another name, two that a cloud made of one, or a new outline. */
  private async strange(f: There, lost: Kept[]): Promise<void> {
    const stem = stemOf(f.file), page = isDay(stem) ? `d:${stem}` : this.by.get(key(stem)), k = page ? this.kept.get(page) : undefined, dir = dirname(f.file), path = join(this.dir, f.file), found = (k: Kept): void => { lost.splice(lost.indexOf(k), 1); this.missing.delete(k.page); this.news.delete(f.file); this.dirs.set(k.page, dir); };
    // It stands in another folder now.
    if (page && k && lost.includes(k)) { found(k); await this.save({ ...k, file: f.file }); return this.again(page, 0, true); }
    // Or this is the first that is seen of it, under this name.
    if (page && (!k || key(stemOf(k.file)) !== key(stem))) {
      if (k) { await this.away(k); this.forget(page); }
      this.dirs.set(page, dir);
      const own = this.fileOf(page);
      if (own !== f.file && !existsSync(join(this.dir, own))) await rename(path, join(this.dir, own));
      return this.again(page, 0, true);
    }
    const raw = await readFile(path, 'utf8'), { text, mark } = unsealed(raw), sum = sumOf(raw), had = this.news.get(f.file), first = had?.sum === sum ? had.at : Date.now(), of = mark && this.pageOf(mark);
    // Written in two places at once, the cloud kept both; or a day was begun a second time, in another folder.
    let whose = page;
    for (let n = COPY.exec(stem)?.[1]; n && !whose; n = COPY.exec(n)?.[1]) whose = isDay(n) ? `d:${n}` : this.by.get(key(n));
    // Someone may still be giving it its name, or a log be on its way that says what it is: as there is of one that Outline wrote, and nobody here knows.
    const left = Math.max(f.mtime + this.pace.named, of ? 0 : this.others(first).until, mark && !of ? first + (whose ? 2 * this.pace.log : this.pace.others) : 0) - Date.now();
    this.news.set(f.file, { sum, at: first });
    if (left > 0) return this.glance(left);
    if (raw.includes('\0')) return;
    const own = headOf(text), top = titleOf(text.slice(own.length)), titled = top && key(fileName(said(top[1]))) === key(stem) ? top : null, body = text.slice(own.length + (titled?.[0].length ?? 0)), now = parts(body), at = Math.floor(Math.min(f.mtime, Date.now()));
    // It has another name: so has the outline.
    for (const k of [...lost]) {
      if (k.page[0] !== 'l' || !(of ? of === k.page : k.sum === sum || near(await this.was(k), now))) continue;
      found(k);
      await this.save({ ...k, file: f.file });
      this.o.store.change([['place', k.page.slice(2), { name: stem }]], '', at);
      return this.again(k.page, 0, true, true);
    }
    if (!now.length) return;
    if (whose) {
      // What is in this one goes where it belongs. The page's own file comes first.
      if (this.stands(whose) && !this.kept.get(whose)?.sum) { this.again(whose, 0, true); return this.glance(this.pace.still); }
      if (await this.copy(whose, f, now, page ? body : text.slice(own.length), mark, sum)) { this.news.delete(f.file); return; }
    }
    // The text of one that has a file already: that may be about to go, or to be written anew, and this be its new name, or a cloud's copy.
    if (mark && first + this.pace.log > Date.now()) return this.glance(first + this.pace.log - Date.now());
    // A new one. Where it was named before there was any, it is meant now.
    let id = bornAs(`outline ${key(stem)}`);
    while (this.o.store.libraries.has(id)) id = bornAs(id);
    const { libraries, lines } = this.o.store, last = [...libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null), name = `\\[\\[${typed(stem)}\\]\\]`;
    this.news.delete(f.file); this.dirs.set(`l:${id}`, dir);
    this.o.store.change([['place', id, { name: titled ? said(titled[1]) : stem, pos: between(last, null), made: at }], ...[...lines.values()].filter((l) => !l.gone && l.words.includes(name)).map((l): Op => ['line', l.id, { words: l.words.replaceAll(name, `[[l:${id}]]`) }])]);
    this.again(`l:${id}`, 0, true);
  }
  /** The page that a text of this mark was of. */
  private pageOf(mark: string): string { for (const [page, k] of this.kept) if (k.mark === mark || this.texts.get(page)?.some((t) => t.mark === mark)) return page; return ''; }
  /** A second file of a page: what is new in it is taken in, and then it has said all it had to say. False when it is a text of its own. */
  private async copy(page: string, f: There, now: Part[], body: string, mark: string, sum: string): Promise<boolean> {
    const s = this.o.store, k = this.kept.get(page), at = Math.floor(Math.min(Date.now(), f.mtime)), path = join(this.dir, f.file), main = k && await seen(join(this.dir, k.file)), sure = page[0] === 'd' || /conflict/i.test(f.file);
    // Someone may want two of the same: this one is, or was made of, what the first still says, and had said by then. Without a mark: the first is as it was left, and this one is of the same moment, or from long after.
    if (!sure && k && main?.size === k.size && main.mtimeMs === k.mtime && (mark ? k.mtime <= f.mtime && (sum === k.sum || (mark === k.mark && !k.by)) : (agree(now, this.text(page).parts) || agree(now, (await this.was(k)).parts)) && (f.mtime === k.mtime || Math.abs(f.mtime - k.mtime) > this.pace.others || !this.others().any))) return false;
    // As another Outline wrote it: all of it is in that one's log.
    if (!(mark && mark === markOf(page, body)) && !await this.mix(page, now, body, mark, f.file, at, sure)) return false;
    if (k?.sum === sum) this.aside.set(page, sum);
    // Only when all of it is written down here.
    await s.flush();
    const is = await seen(path);
    if (!s.failed && is?.mtimeMs === f.mtime && is.size === f.size) await rm(path, { force: true });
    this.again(page, 0, true, true);
    return true;
  }
  /** What is new in another text of a page is taken in. False when it is no text of that page; `sure`: it is. */
  private async mix(page: string, now: Part[], body: string, mark: string, file: string, at: number, sure: boolean): Promise<boolean> {
    const s = this.o.store, k = this.kept.get(page), last = k?.sum ? await this.was(k) : null, made = await this.began({ page, file, now, at, mark, last, by: '', late: true, apart: true }), was = made.sure || near(made.was, now) ? made.was : last && near(last, now) ? last : sure ? EMPTY_PAGE : null;
    if (!was) return false;
    const lost = was === EMPTY_PAGE, from = at - this.pace.others - this.pace.back, rows = made.sure ? null : await s.past(page, lost ? 0 : from), both: Op[] = [], found = await this.things(now, file, was), { ops, now: as } = taken(s, page, was, body, { names: this.names(file), place: (n) => this.place(n), thing: (a) => found.get(a) ?? this.known(a, file), now: at, both, mark, since: at - this.pace.back }), sift = async (l: Op[]): Promise<Op[]> => (rows ? this.sifted(l, rows, from, lost) : made.mine ? owned(l, as, made.mine) : l), own = await sift(ops), also = await sift(both);
    // Of two that were written at the same time neither is what they were before. One that was made of the page as it is now is someone's own.
    if (!sure && !mark && own.length + also.length && !apart(was, this.text(page).parts)) return false;
    this.take(page, own, also, at);
    return true;
  }

  // pictures and addresses in a text ---------------------------------------------------------------------------------------

  /** What an address in a text is here already: by the thing's own name, or its file. */
  private known(address: string, file: string): string {
    const { store, home } = this.o, at = decoded(address);
    if (/^t:/.test(address)) return store.things.has(address.slice(2)) ? address.slice(2) : '';
    if (/^[a-z][\w+.-]*:/i.test(address) || /\.md$/i.test(address)) return '';
    const paths = [resolve(this.dir, dirname(file), at), resolve(this.dir, at), resolve(home, at)].filter((p) => p.startsWith(home + sep)).map((p) => relative(home, p).split(sep).join('/'));
    let named = '';
    for (const t of store.things.values()) if (t.file && !t.gone) { if (paths.includes(t.file)) return t.id; if (!at.includes('/') && basename(t.file) === at) named ||= t.id; }
    return named;
  }
  /** The pictures and addresses that are new in a text, taken in: what each is here. */
  private async things(now: Part[], file: string, was: Written): Promise<Map<string, string>> {
    const had = new Set(was.parts.flatMap((p) => p.to.map(([a]) => a))), out = new Map<string, string>();
    for (const p of now) if (!/^(code|table|quote|hr)/.test(p.look)) for (const a of addresses(p.text)) if (!had.has(a) && !out.has(a)) { const id = this.known(a, file) || await this.fetch(a, file).catch(() => ''); if (id) out.set(a, id); }
    return out;
  }
  private async fetch(address: string, file: string): Promise<string> {
    const { taker, home } = this.o;
    if (/^https?:/i.test(address)) return taker.url(address);
    if (/^[a-z][\w+.-]*:/i.test(address) || /\.md$/i.test(address)) return '';
    const at = decoded(address), named = at.includes('/') ? undefined : [...(await this.list()).beside].find((b) => basename(b) === at);
    // Only what is in Outline's own folder: a text says nothing of the rest of this computer.
    for (const path of [resolve(this.dir, dirname(file), at), resolve(this.dir, at), ...(named ? [join(this.dir, named)] : [])]) {
      if (!path.startsWith(home + sep) || !(await seen(path)) || !(await realpath(path)).startsWith(await realpath(home) + sep)) continue;
      return taker.file(path, {}, path.startsWith(this.dir + sep));
    }
    return '';
  }
  /** A picture came after the text that shows it. */
  private async came(file: string): Promise<void> {
    const s = this.o.store;
    for (const l of [...s.lines.values()]) {
      if (l.gone || !l.words.includes('!\\[') || !/^[ld]:/.test(l.page)) continue;
      const all = addresses(plain(l.words)), at = this.kept.get(l.page)?.file ?? this.fileOf(l.page), ids: string[] = [];
      if (!all.some((a) => basename(decoded(a)) === basename(file))) continue;
      for (const a of all) { const id = this.known(a, at) || await this.fetch(a, at).catch(() => ''); if (id) ids.push(id); }
      if (ids.length === all.length) s.change([['line', l.id, { words: '', things: [...l.things, ...ids] }]]);
    }
  }

  // what is remembered --------------------------------------------------------------------------------------------------

  private at(page: string): string { return join(this.memo, `${page.replace(':', '-')}.json`); }
  private keep(k: Kept): void {
    const had = this.kept.get(k.page);
    if (had && key(had.file) !== key(k.file) && this.owner.get(key(had.file)) === k.page) this.owner.delete(key(had.file));
    this.kept.set(k.page, k); this.owner.set(key(k.file), k.page); this.dirs.set(k.page, dirname(k.file));
  }
  private async save(k: Kept, was?: Written): Promise<void> {
    const w = was ?? await this.was(this.kept.get(k.page) ?? k), at = this.at(k.page);
    this.keep(k);
    if (was) this.wrote(k, was);
    await mkdir(this.memo, { recursive: true, mode: 0o700 });
    await writeFile(`${at}.part`, memoOf(k, w), { mode: 0o600 });
    await rename(`${at}.part`, at);
  }
  /** One after another: someone may still have an older one open. */
  private wrote({ page, mark, own, by }: Kept, w: Written): void { this.texts.set(page, [{ at: Date.now(), w, mark, own, by }, ...this.texts.get(page) ?? []].slice(0, 12)); }
  private async was(k: Kept): Promise<Written> {
    const had = this.texts.get(k.page)?.[0]?.w;
    if (had) return had;
    const w = memoIn(await readFile(this.at(k.page), 'utf8').catch(() => ''))?.was ?? EMPTY_PAGE;
    this.wrote(k, w);
    return w;
  }
  private async recall(): Promise<void> {
    for (const name of await readdir(this.memo).catch(() => [])) {
      if (!name.endsWith('.json')) continue;
      const k = memoIn(await readFile(join(this.memo, name), 'utf8').catch(() => ''))?.kept;
      if (k && !this.kept.has(k.page)) this.keep(k);
    }
  }
  /** As `write`, at once, for an app that is closing: only where the file is as it was left. */
  private leave(page: string): void {
    const k = this.kept.get(page), file = this.fileOf(page), path = join(this.dir, file), s = statSync(path, { throwIfNoEntry: false }), w = this.text(page, file);
    if (!this.stands(page) || (k ? k.file !== file || !k.sum || !s || s.size !== k.size || s.mtimeMs !== k.mtime || k.sum === sumOf(k.head + sealed(page, w.text)) : !!s)) return;
    const head = k ? this.headed(k) : '', all = head + sealed(page, w.text), bytes = Buffer.from(all), at = this.at(page);
    mkdirSync(dirname(path), { recursive: true });
    const mtime = put(path, bytes, s ?? null);
    if (!mtime) return;
    mkdirSync(this.memo, { recursive: true, mode: 0o700 });
    writeFileSync(`${at}.part`, memoOf({ page, file, size: bytes.length, mtime, sum: sumOf(all), head, mark: markOf(page, w.text), own: true, by: '' }, w), { mode: 0o600 }); renameSync(`${at}.part`, at);
  }
}

/**
 * A text in its file, in one go: in place, so that it stays the same file for whoever has it open, and for a cloud. When it
 * was written, as the file says; 0 when it is not as it `was` any more.
 */
function put(path: string, bytes: Buffer, was: { size: number; mtimeMs: number } | null): number {
  let f: number;
  try { f = openSync(path, was ? 'r+' : 'wx'); } catch (e) { if (/^(ENOENT|EEXIST)$/.test((e as NodeJS.ErrnoException).code ?? '')) return 0; throw e; }
  try {
    const is = fstatSync(f);
    if (was && (is.size !== was.size || is.mtimeMs !== was.mtimeMs)) return 0;
    if (writeSync(f, bytes, 0, bytes.length, 0) < bytes.length) throw new Error('There is no room left on the disk');
    ftruncateSync(f, bytes.length);
    return fstatSync(f).mtimeMs;
  } finally { closeSync(f); }
}
/** A file, and no way to another one. */
const seen = (path: string): Promise<{ size: number; mtimeMs: number } | null> => lstat(path).then((s) => { if (!s.isFile()) throw new Error(`${basename(path)} is not a file`); return s; }, () => null);
const memoOf = (k: Kept, w: Written): string => `${JSON.stringify(k)}\n${JSON.stringify({ rows: w.rows, parts: w.parts.map((p) => [p.row, p.thing, p.to, p.pre ?? '']) })}\n${w.text}`;
function memoIn(text: string): { kept: Kept; was: Written } | null {
  try {
    const a = text.indexOf('\n'), b = text.indexOf('\n', a + 1), kept = JSON.parse(text.slice(0, a)) as Kept, { rows, parts: own } = JSON.parse(text.slice(a + 1, b)) as { rows: Written['rows']; parts: [number, string, [string, string][], string][] }, body = text.slice(b + 1), all = parts(body);
    return all.length !== own.length ? null : { kept, was: { text: body, rows, parts: all.map((p, i): Of => { const [row, thing, to, pre] = own[i]; return { ...p, row, thing, to, ...(pre ? { pre } : {}) }; }) } };
  } catch { return null; }
}
