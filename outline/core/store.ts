// The files Outline is kept in. Every change to a line, a thing or a library is a line of text added at the end of a log:
// when, what, and the fields' new values. Nothing is ever written over, so nothing is lost, and every version of every
// line can be read back.
// Of the words of a line it says one thing more: which words they were made of. Two who write in the same line without
// knowing of each other are told by that from two who write one after the other (both.ts).
//
// Each app on each computer adds to a log of its own (log/<who>.jsonl, then log/<who>.2.jsonl when that is long enough)
// and reads the others'. No two ever write to the same file, so the folder can stand in a cloud drive as it is: there is
// nothing in it for two computers to disagree about. What such a drive does do is allowed for here. A log may be only a
// name until it has come down; it may be put back as an older copy; it may come from a computer whose clock is wrong; and
// the whole folder may not be there for a while.
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, watch, writeFileSync, type FSWatcher, type Stats } from 'node:fs';
import { appendFile, mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import { basename, join } from 'node:path';
import { Active, counts } from './active.ts';
import { AHEAD, byWhom, clamp, Clock, isEarly, isStamp, stampTime } from './bits.ts';
import { cameIn, clean, inThere, isIn, isNamed, Model, said, SHAPE, type Kind, type Of, type Op, type Row, type Version } from './model.ts';
export * from './model.ts';

/** What changed, for whoever is showing it. `from` is the window that did it, or '' for a file or the app itself; `left`: the pages lines were taken from. */
export interface Change { from: string; rows: Row[]; left: string[] }
/** One who writes here, an app on a computer: when it last did, and how far its clock was ahead of this one's then. */
export interface Writer { who: string; name: string; at: number; ahead: number; own: boolean }
export interface Options {
  /** This computer's own folder: what cannot be written where it belongs is kept there until it can. */
  own?: string;
  /** The folder was chosen: when it is not there, it is waited for, not made anew. */
  chosen?: boolean;
  /** Whether a log is only a name here, and has to come from a cloud first. */
  away?: (s: Stats) => boolean;
  patience?: number;
  /** After so many changes read from the logs, what stands of them is kept on this computer, to be read from there next time. */
  many?: number;
}

/** A log goes on in another file when it is this long: a change is then little to send, however many years are behind it. */
const PART = 256 * 1024;
/** The first change after a while is written at once; while they keep coming, this often. */
const EVERY = 250;
/** Where nothing tells of a change (some network drives), the logs are looked at this often. */
const LOOK = 5000;
/** So long our own log has to be shorter than we wrote it before that is believed. */
const PATIENCE = 15_000;
/** What was said a moment ago is remembered of so many lines, so many times each, and not when it is longer than this. */
const JUST = { lines: 200, times: 8, long: 50_000 };
/** So many changes are read again at each opening before it is worth keeping what stands of them. */
const MANY = 8000;
const LOG = /^(.{1,80}?)(?:\.(\d{1,6}))?\.jsonl$/;
/** A drive that keeps files in a cloud shows them with their size and no room taken up. Reading one waits until it is here. */
const elsewhere = (s: Stats): boolean => process.platform !== 'linux' && s.size > 0 && s.blocks === 0;

/** Who writes a log, by what it is called: it may go on in another file, and a cloud may have made a copy of it. */
const whose = (log: string): string => log.replace(/ (\d+|\(.*\))$/, '').replace(/\.\d+$/, '');

/** How far a log was read, and the last of what was read there: when that is there no more, it is another file. */
interface Seen { to: number; end: Buffer; mtime: number }
/** Whether words were made of those that stood, or of some that knew them. Nobody can say of those of an older Outline. `came`: which version of another app those were. */
const knew = (of: unknown, stamp: string, stood: string, came: string[] = []): boolean => of === undefined || [of].flat().some((x) => x === stood || (x === 0 && byWhom(stood) === byWhom(stamp))) || cameIn(of).some((x) => isIn([stood, ...came.filter((y) => y[0] === '=').map((y) => y.slice(1))], x.slice(1)));

export class Store extends Model {
  readonly dir: string;
  readonly clock: Clock;
  /** Why the last write failed, for the page to say; '' when all is written. */
  failed = '';
  onTrouble: (why: string) => void = () => {};
  /** Lines whose words came from elsewhere and may have been written without knowing of those here, or these without those. */
  readonly apart = new Set<string>();
  onApart: () => void = () => {};
  /** When this computer last changed anything. */
  private mine = 0;
  /** Computers that have written a line here, or at least what they are called: those that may write one any moment. */
  private near = new Set<string>();
  /** By line, the marks of what came by way of other apps and is in its words as they stand (model.ts, Of): what this computer or another of ours took from them. */
  readonly came = new Map<string, string[]>();
  private just = new Map<string, Version[]>();         // what lines said a moment ago
  private listeners = new Set<(c: Change) => void>();
  private read = new Map<string, Seen>();
  private reading = new Set<string>();
  private coming = new Set<string>();
  private down: Promise<unknown> = Promise.resolve();
  private others = new Map<string, { at: number; ahead: number }>();
  private early: unknown[][] = [];
  private waiting = new Map<string, { stamp: string; kind: Kind; id: string; fields: Record<string, unknown>; of?: Of; came?: string[] }>();
  private unwritten = '';
  private timer: NodeJS.Timeout | null = null;
  private wrote = 0;
  private writing: Promise<unknown> = Promise.resolve();
  private busy = false;
  private torn = false;                               // the last line of our log may be half a line
  private part = 1;
  private size = 0;
  private short = 0;                                  // since when our log has been shorter than we wrote it
  private absent = false;
  private behind = 0;                                 // how many changes were read from the logs since what stands of them was kept
  private keeping: NodeJS.Timeout | null = null;
  private closed = false;
  private had: Record<string, number> | null = null;   // while it opens: how far the logs were read when it was closed
  private open = false;
  private watcher: FSWatcher | null = null;
  private beat: NodeJS.Timeout | null = null;
  private looking: Promise<void> | null = null;
  private again = false;
  private options: Options;
  /** On which days each outline was worked on (active.ts): made of every change that is taken in, from here or from another computer's log. */
  readonly active = new Active();
  private noting: NodeJS.Timeout | null = null;

  constructor(dir: string, who: string, options: Options = {}) {
    super();
    this.dir = dir;
    this.options = options;
    this.clock = new Clock(who);
    // Without the days that were kept, all the logs are read once more from their beginnings: every change in them says its day.
    if (this.stands()) { if (this.noted()) this.recall(); this.had = this.places(); this.catchUp(); } else { this.absent = true; this.trouble(this.gone); }
    this.open = true;
    this.goOn();
    this.kept();
    this.active.fresh ||= !!this.notes && !existsSync(this.notes);
    this.note();
  }
  get logs(): string { return join(this.dir, 'log'); }
  /** The file that is written to now. */
  get own(): string { return join(this.logs, this.named(this.part)); }
  private named(part: number): string { return `${this.clock.who}${part > 1 ? `.${part}` : ''}.jsonl`; }
  private away(s: Stats): boolean { return (this.options.away ?? elsewhere)(s); }
  private get patience(): number { return this.options.patience ?? PATIENCE; }

  // the days it was worked on ----------------------------------------------------------------------------------------

  /** Every change that is taken in says a day for its outline: also one that an older log tells of after a later one is known. One that only says again what stands does not. */
  override take(stamp: string, kind: unknown, name: unknown, fields: unknown, settled = false): Row | null {
    if (!isNamed(kind, name)) return null;
    const k = kind as Kind, id = name as string, was = k === 'line' ? this.lines.get(id)?.page ?? '' : '', given = clean(k, fields) as Record<string, unknown>, had = this.stamps[k].get(id);
    // Told late: a field that was changed again since. It was a change on its day all the same.
    let late = false;
    if (had && k !== 'thing') for (const f in given) if (had[f] > stamp && counts(k, { [f]: 0 })) { late = true; break; }
    const won = super.take(stamp, kind, name, fields, settled);
    if (won || late) { this.active.saw(this, stamp, k, id, won ? won[3] : given, was); if (this.active.fresh) this.noteSoon(); }
    return won;
  }
  private get notes(): string { return this.options.own ? join(this.options.own, `active-${this.clock.who}.json`) : ''; }
  /** The days as they were kept on this computer. False when they were not, for this folder: they are then read from the logs. */
  private noted(): boolean {
    if (!this.notes) return true;
    try { const { dir, days } = JSON.parse(readFileSync(this.notes, 'utf8')); if (dir !== this.dir) return false; this.active.join(days); this.active.fresh = false; return true; } catch { return false; }
  }
  private noteSoon(): void { if (this.notes && this.open) this.noting ??= setTimeout(() => this.note(), 2000).unref(); }
  /** Kept, beside what the logs came to, and never after it: what is in that is in this. */
  private note(): void {
    if (this.noting) clearTimeout(this.noting);
    this.noting = null;
    if (!this.notes || !this.active.fresh) return;
    try { writeFileSync(this.notes, JSON.stringify({ dir: this.dir, days: this.active.all }), { mode: 0o600 }); this.active.fresh = false; } catch { /* read from the logs the next time */ }
  }

  // the folder -------------------------------------------------------------------------------------------------------

  private get gone(): string { return `The folder Outline is kept in is not there: ${this.dir}. What you write is kept on this computer until it is.`; }
  /** The folder is there, or is made when it never was. */
  private stands(): boolean { try { if (!this.options.chosen || existsSync(this.dir)) mkdirSync(this.logs, { recursive: true }); return existsSync(this.logs); } catch { return false; } }
  private trouble(why: string): void { if (why === this.failed) return; this.failed = why; this.onTrouble(why); }

  /** Follow the other apps' logs: what they add is on the page a moment later, whether they are on this computer or another. */
  follow(): void {
    this.sign();
    let soon: NodeJS.Timeout | null = null;
    const look = (): void => { soon ??= setTimeout(() => { soon = null; void this.look(); }, 4); };
    const watched = (): void => {
      if (this.watcher || !existsSync(this.logs)) return;
      try { this.watcher = watch(this.logs, { persistent: false }, (_, name) => { if (name !== this.named(this.part)) look(); }); this.watcher.on('error', () => { this.watcher?.close(); this.watcher = null; }); } catch { /* looked at every few seconds all the same */ }
    };
    watched();
    this.beat = setInterval(() => { watched(); look(); }, LOOK);
    this.beat.unref();
    look();
    // A while after opening, when the page has long been there.
    if (this.behind > (this.options.many ?? MANY)) this.keeping = setTimeout(() => void this.remember(), 3000).unref();
  }

  on(hear: (c: Change) => void): () => void { this.listeners.add(hear); return () => this.listeners.delete(hear); }
  private tell(c: Omit<Change, 'left'>): void { const left = [...this.left]; this.left.clear(); for (const hear of this.listeners) hear({ ...c, left }); }

  // reading ----------------------------------------------------------------------------------------------------------

  /**
   * What was added to a log since it was last read: first what had been read when this was closed the last time, then what is
   * new here. It asks for the parts of the file it needs, so that whoever runs it can stand still for them or go on with
   * something else.
   */
  private *added(name: string, { size, mtimeMs }: Stats): Generator<[from: number, length: number], [known: string, fresh: string], Buffer> {
    let had = this.read.get(name);
    if (had && size === had.to && mtimeMs === had.mtime) return ['', ''];
    if (had && size < had.to) had = undefined;                                     // shorter than it was: read from the top
    let from = had ? had.to - had.end.length : 0, bytes = yield [from, size - from];
    if (had && !had.end.equals(bytes.subarray(0, had.end.length))) { had = undefined; from = 0; bytes = yield [0, size]; }   // another in its place
    const skip = had?.end.length ?? 0, stop = Math.max(skip, bytes.lastIndexOf(10) + 1);   // a line still being written is left for the next look
    this.read.set(name, { to: from + stop, end: Buffer.from(bytes.subarray(Math.max(0, stop - 64), stop)), mtime: mtimeMs });
    // What was written here itself is known, and so is all of it when nobody can say how far it was read.
    const known = this.open ? skip : !this.had || whose(name.slice(0, -6)) === this.clock.who ? stop : Math.max(skip, bytes.subarray(0, clamp((this.had[name] ?? 0) - from, 0, stop)).lastIndexOf(10) + 1);
    return [bytes.toString('utf8', skip, known), bytes.toString('utf8', known, stop)];
  }

  /** The rows of a text that say something new, one after another; null now and then, for whoever wants to do something else between. */
  private *rowsIn([known, fresh]: [known: string, fresh: string], name: string): Generator<Row | null> {
    const now = Date.now(), who = LOG.exec(name)?.[1] ?? name, early = `${String(now + AHEAD).padStart(16, '0')}.`;   // "." comes after "-"
    let last = '', n = 0;
    for (const text of [known, fresh]) for (let from = 0, end: number; (end = text.indexOf('\n', from)) >= 0; from = end + 1) {
      this.behind++;
      if (++n % 1500 === 0) { if (last) this.clock.saw(last); yield null; }
      if (end === from) continue;
      let given: unknown;
      try { given = JSON.parse(text.slice(from, end)); } catch { continue; }
      if (!Array.isArray(given) || !isStamp(given[0])) continue;
      if (given[0] > early) { if (this.early.length < 20_000) this.early.push(given); continue; }
      if (given[0] > last) last = given[0];
      const [stamp, kind, id, fields, of] = given, stood = text === fresh && kind === 'line' && fields?.words !== undefined && stamp.slice(22) !== this.clock.who ? this.stamp(kind, id, 'words') : '', words = stood ? this.lines.get(id)!.words : '', won = this.take(stamp, kind, id, fields);
      if (stood && stood !== stamp && fields.words !== words && (stood > stamp ? of !== undefined : !knew(of, stamp, stood, this.came.get(id)))) this.apart.add(id);
      if (kind === 'line' && fields?.words !== undefined) this.hold(id, stamp, cameIn(of));
      if (stood && won?.[3].words !== undefined) this.over(id, stood, words);
      if (won) yield won;
    }
    if (last) { this.clock.saw(last); this.heardOf(who, last, now); }
    if (this.apart.size) this.onApart();
  }
  private heardOf(who: string, last: string, now: number): void { const had = this.others.get(who), at = stampTime(last); if (!had || at >= had.at) this.others.set(who, { at, ahead: Math.max(0, at - now) }); }
  private see([stamp, kind, name, fields, of]: unknown[]): Row | null { this.clock.saw(stamp as string); const won = this.take(stamp as string, kind, name, fields); if (won?.[3].words !== undefined && kind === 'line') this.hold(name as string, stamp as string, cameIn(of)); return won; }
  /** What came by way of other apps and is in the words of that mark, if those are what the line says now. */
  private hold(id: string, stamp: string, came: string[]): void { if ((!came.length && !this.came.has(id)) || this.stamp('line', id, 'words') !== stamp) return; if (came.length) this.came.set(id, came); else this.came.delete(id); }

  /** Read what has been added to every log, now. One that has to come from a cloud first is left for `look`. What is new comes after all that was known. */
  catchUp(): Row[] {
    const rows: Row[] = [], news: [text: string, name: string][] = [];
    let names: string[];
    try { names = readdirSync(this.logs); } catch { return rows; }
    this.met(names);
    for (const name of names) {
      if (!LOG.test(name)) continue;
      let text: [string, string];
      try {
        const fd = openSync(join(this.logs, name), 'r');
        try {
          const s = fstatSync(fd);
          if (this.away(s)) continue;
          const asks = this.added(name, s);
          let r = asks.next();
          while (!r.done) { const [from, length] = r.value, b = Buffer.allocUnsafe(length); let got = 0; while (got < length) { const n = readSync(fd, b, got, length - got, from + got); if (!n) break; got += n; } r = asks.next(b.subarray(0, got)); }
          text = r.value;
        } finally { closeSync(fd); }
      } catch { continue; }
      for (const row of this.rowsIn([text[0], ''], name)) if (row) rows.push(row);
      if (text[1]) news.push([text[1], name]);
    }
    for (const [text, name] of news) for (const row of this.rowsIn(['', text], name)) if (row) rows.push(row);
    return rows;
  }

  /** Look at every log and read what is new, without anything else having to wait for it. */
  look(): Promise<void> {
    if (this.looking) { this.again = true; return this.looking; }
    return (this.looking = (async () => { do { this.again = false; await this.pass(); } while (this.again); })().finally(() => { this.looking = null; }));
  }
  private async pass(): Promise<void> {
    let names: string[];
    try { names = await readdir(this.logs); } catch {
      if (existsSync(this.dir)) await mkdir(this.logs, { recursive: true }).catch(() => {}); else { this.absent = true; this.trouble(this.gone); return; }
      names = [];
    }
    this.met(names);
    const cold: [string, number][] = [];
    await Promise.all(names.map(async (name) => {
      if (!LOG.test(name) || this.reading.has(name)) return;
      const s = await stat(join(this.logs, name)).catch(() => null), had = this.read.get(name);
      if (!s || (had && had.to === s.size && had.mtime === s.mtimeMs)) return;
      if (this.away(s)) cold.push([name, s.mtimeMs]); else await this.readOn(name);
    }));
    // These come down one after another, the latest first, and nothing waits for them.
    for (const [name] of cold.sort((a, b) => b[1] - a[1])) if (!this.coming.has(name)) { this.coming.add(name); this.down = this.down.then(() => this.readOn(name)).finally(() => this.coming.delete(name)); }
    if (this.early.length) { const now = Date.now(), due = this.early.filter((r) => !isEarly(r[0] as string, now)), rows = due.map((r) => this.see(r)).filter((r) => r !== null); if (due.length) this.early = this.early.filter((r) => isEarly(r[0] as string, now)); if (rows.length) this.tell({ from: '', rows }); }
    // The folder was away and is there again.
    if (this.absent) { this.absent = false; if (!this.size) this.goOn(); if (!this.unwritten) this.trouble(''); }
    if (this.unwritten && !this.busy) await this.flush(); else await this.mend();
  }
  private met(names: string[]): void { for (const name of names) if (/\.jsonl?$/.test(name)) { const who = whose(name.replace(/\.jsonl?$/, '')); if (who !== this.clock.who) this.near.add(who); } }
  private async readOn(name: string): Promise<void> {
    if (this.reading.has(name)) return;
    this.reading.add(name);
    try {
      let text: [string, string];
      const file = await open(join(this.logs, name), 'r');
      try {
        const asks = this.added(name, await file.stat());
        let r = asks.next();
        while (!r.done) { const [from, length] = r.value, b = Buffer.allocUnsafe(length); let got = 0; while (got < length) { const { bytesRead } = await file.read(b, got, length - got, from + got); if (!bytesRead) break; got += bytesRead; } r = asks.next(b.subarray(0, got)); }
        text = r.value;
      } finally { await file.close(); }
      let rows: Row[] = [];
      const say = (): void => { if (rows.length) this.tell({ from: '', rows }); rows = []; };
      for (const row of this.rowsIn(text, name)) if (row) rows.push(row); else { say(); await new Promise((r) => setImmediate(r)); }
      say();
    } catch { /* it is not here, or not to be read now: at the next look */ } finally { this.reading.delete(name); }
  }

  // what was read ----------------------------------------------------------------------------------------------------

  /** How far each log was read when this was closed: what is after that at the next opening nobody here has seen, and it did not know of what was written here last. */
  private get placed(): string { return this.options.own ? join(this.options.own, `read-${this.clock.who}.json`) : ''; }
  private places(): Record<string, number> | null { try { const { dir, read } = JSON.parse(readFileSync(this.placed, 'utf8')); return dir === this.dir && read && typeof read === 'object' ? { ...read } : null; } catch { return null; } }

  /**
   * Years of changes take time to read, and few of them still stand. What did stand when the logs were last read, and how
   * far that was, is kept in this computer's own folder; at the next opening only what was added since is read. It is no
   * more than a help: when it is not whole, or not of these logs, all of it comes from the logs.
   */
  private get memo(): string { return this.options.own ? join(this.options.own, `known-${this.clock.who}.jsonl`) : ''; }
  private recall(): void {
    if (!this.memo) return;
    try {
      const text = readFileSync(this.memo, 'utf8'), first = text.indexOf('\n'), head = JSON.parse(text.slice(0, first)) as { shape: string; dir: string; read: [string, number, string, number][]; others: [string, number, number][]; early: unknown[][] };
      if (!text.endsWith('\n"whole"\n')) throw new Error('half of it');
      const read = head.read.map(([name, to, end, mtime]) => [name, { to, end: Buffer.from(end, 'base64'), mtime }] as const);
      if (head.shape !== SHAPE || head.dir !== this.dir || !read.every(([name, seen]) => this.still(name, seen))) throw new Error('of other logs');
      let last = '';
      for (let from = first + 1, end: number, most = text.length - 9; from < most && (end = text.indexOf('\n', from)) >= 0; from = end + 1) {
        const [kind, id, fields, stamp, other, came] = JSON.parse(text.slice(from, end));
        this.known(kind, id, fields, stamp, other);
        if (came) this.came.set(id, cameIn(came));
        if (stamp > last) last = stamp;
        for (const k in other) if (other[k] > last) last = other[k];
      }
      if (last) this.clock.saw(last);
      for (const [name, seen] of read) this.read.set(name, seen);
      for (const [who, at, ahead] of head.others) this.others.set(who, { at, ahead });
      this.early.push(...head.early);
    } catch { this.clear(); this.came.clear(); this.read.clear(); this.others.clear(); this.early = []; rmSync(this.memo, { force: true }); }
  }
  /** A log still begins with what was read of it. */
  private still(name: string, { to, end, mtime }: Seen): boolean {
    const s = statSync(join(this.logs, name), { throwIfNoEntry: false });
    if (!s || s.size < to) return false;
    if ((s.size === to && s.mtimeMs === mtime) || this.away(s)) return true;
    const fd = openSync(join(this.logs, name), 'r'), b = Buffer.alloc(end.length);
    try { readSync(fd, b, 0, b.length, to - b.length); } finally { closeSync(fd); }
    return b.equals(end);
  }
  /** Keep what stands now, a little at a time. What is changed meanwhile is after the places the logs were read to, and is read again. */
  async remember(): Promise<void> {
    const at = this.memo, part = `${at}.${process.pid}`;
    if (!at || this.reading.size || this.absent) return;
    // One that was cut off long ago is of no use to anyone.
    for (const name of await readdir(this.options.own!).catch(() => [])) if (name.startsWith(`${basename(at)}.`)) { const old = join(this.options.own!, name), s = await stat(old).catch(() => null); if (s && Date.now() - s.mtimeMs > 3_600_000) await rm(old, { force: true }); }
    await this.flush();
    if (this.unwritten || this.reading.size) return;
    this.behind = 0;
    try {
      const file = await open(part, 'w', 0o600);
      try {
        let text = `${JSON.stringify({ shape: SHAPE, dir: this.dir, read: [...this.read].map(([name, { to, end, mtime }]) => [name, to, end.toString('base64'), mtime]), others: [...this.others].map(([who, { at: when, ahead }]) => [who, when, ahead]), early: this.early })}\n`, n = 0;
        for (const r of this.standing()) { text += `${JSON.stringify(r)}\n`; if (++n % 500 === 0) { await file.write(text); text = ''; if (this.closed) return; } }
        await file.write(`${text}"whole"\n`);
      } finally { await file.close(); }
      // It is put in its place only when all that is in it is in the logs as well: what the others cannot know, we do not either.
      await this.flush();
      this.note();
      if (!this.unwritten && !this.closed) await rename(part, at);
    } catch { /* it is only a help */ } finally { await rm(part, { force: true }).catch(() => {}); }
  }

  // writing ----------------------------------------------------------------------------------------------------------

  /**
   * Changes made here: kept, written down at once, and told to every window. `at`: they were made then, in a file, and are
   * only seen now. What another computer changed after that, and is not here yet, is then the later change, as it was. What
   * is known here they come after, unless that is to be settled by when it was (`settled`): the earlier is written down too.
   * What says the same once more is written down as well: another computer may have said something else of it meanwhile.
   * `made`: by line, what its words were made of, when that is not what stands (both.ts).
   */
  change(ops: Op[], from = '', at = 0, settled = false, made?: Map<string, Of>): Row[] {
    const rows: Row[] = [];
    for (const [kind, name, fields] of ops) {
      let stamp = at ? this.then(at, kind, name, fields) : '', key = `${kind}/${name}`;
      const had = stamp && !settled ? this.stamps[kind].get(name) : undefined;
      if (!stamp || (had && Object.keys(fields).some((k) => had[k] >= stamp))) stamp = this.clock.stamp(); else key += `/${stamp}`;
      if (!isNamed(kind, name)) continue;
      this.mine = Math.max(this.mine, stampTime(stamp));
      const stood = this.stamp(kind, name, 'words'), words = stood && kind === 'line' ? this.lines.get(name)!.words : '', carried = this.came.get(name) ?? [], row = this.take(stamp, kind, name, fields), all = Object.entries(clean(kind, fields)).filter(([k]) => (at && settled) || this.stamp(kind, name, k) === stamp), said = { ...Object.fromEntries(all), ...row?.[3] };
      if (row) rows.push(row);
      if (!Object.keys(said).length) continue;
      let before = this.waiting.get(key), of: Of | undefined, came: string[] = [];
      if (kind === 'line' && 'words' in said && !settled) {
        of = made?.get(name) ?? (!stood || stood.slice(22) === this.clock.who ? 0 : stood);
        // What is in the words of another app is in these too, unless they were made of others.
        came = made?.has(name) ? cameIn(of) : inThere(carried);
        this.hold(name, stamp, came);
        // What was written here before that came is a change of its own: the others have to know it was. And what only puts
        // others together stays apart from what is then written by hand.
        if (before?.of !== undefined && (of !== 0 || Array.isArray(before.of))) { this.waiting.delete(key); this.waiting.set(`${key}/${before.stamp}`, before); before = undefined; }
        // One that is written down together with this one is not found in the logs.
        if (stood && before?.stamp !== stood) this.over(name, stood, words);
      }
      // Whatever was said of it a moment ago and is not said anew keeps the time it was said at: what comes from elsewhere is
      // held against that, now and whenever this is read again.
      const left = Object.entries(before?.fields ?? {}).filter(([k]) => !(k in said));
      if (before && left.length) { this.waiting.delete(key); this.waiting.set(`${key}/${before.stamp}`, { ...before, fields: Object.fromEntries(left), ...('words' in said ? { of: undefined, came: [] } : {}) }); }
      this.waiting.set(key, { stamp, kind, id: name, fields: { ...said }, of: 'words' in said ? before?.of ?? of : undefined, came: came.length ? came : 'words' in said ? before?.came ?? [] : [] });
    }
    this.later();
    if (rows.length) this.tell({ from, rows });
    return rows;
  }
  private over(id: string, stamp: string, words: string): void {
    const had = this.just.get(id) ?? [];
    this.just.delete(id);
    if (words.length > JUST.long) return;
    this.just.set(id, [...had, { stamp, words }].slice(-JUST.times));
    if (this.just.size > JUST.lines) this.just.delete(this.just.keys().next().value!);
  }
  /** The mark of the change by which a line said this, when that was a moment ago. */
  saidBy(id: string, words: string): string { return this.just.get(id)?.findLast((v) => v.words === words)?.stamp ?? ''; }

  /**
   * Changes that were made in another app, each with its own time, taken in here. All of them are told to the windows at
   * once, and all are written down, also those that say what is known: since when it is so counts as well. The words of a
   * line are made of what it said here until then: what was written on another computer meanwhile is not in them, but for
   * what is known to have come to that app from there. `from`: by line, the marks of all that is in them.
   */
  settle(all: Row[], from = new Map<string, string[]>()): Row[] {
    const rows: Row[] = [];
    for (const [stamp, kind, name, fields] of all) {
      // Whatever is changed here from now on comes after it.
      this.clock.saw(stamp);
      if (byWhom(stamp) === this.clock.who) this.mine = Math.max(this.mine, stampTime(stamp));
      const stood = kind === 'line' && 'words' in fields ? this.stamp(kind, name, 'words') : null, row = this.take(stamp, kind, name, fields), key = `${kind}/${name}/${stamp}`, before = this.waiting.get(key), said = { ...clean(kind, fields), ...row?.[3] };
      if (row) rows.push(row);
      const of: Of | undefined = stood === null || stood >= stamp ? undefined : !stood || byWhom(stood) === this.clock.who ? 0 : stood, came = of === undefined || this.alone ? [] : from.get(name) ?? [];
      if (stood !== null) this.hold(name, stamp, came);
      if (before) { Object.assign(before.fields, said); before.of ??= of; if (came.length) before.came = came; } else this.waiting.set(key, { stamp, kind, id: name, fields: said, came, ...(of === undefined ? {} : { of }) });
    }
    this.later();
    if (rows.length) this.tell({ from: '', rows });
    return rows;
  }
  private later(): void { if (this.waiting.size) this.timer ??= setTimeout(() => void this.flush(), clamp(this.wrote + EVERY - Date.now(), 0, EVERY)); }

  /** The mark of a change that was made at that moment: after what was written here at the same one. */
  private then(at: number, kind: Kind, name: string, fields: object): string {
    const ms = String(Math.floor(at)).padStart(16, '0'), had = this.stamps[kind].get(name) ?? {};
    let n = 0;
    for (const k in fields) if (had[k]?.slice(22) === this.clock.who && had[k].startsWith(ms)) n = Math.max(n, Number(had[k].slice(17, 21)) + 1);
    return n > 9999 ? '' : `${ms}-${String(n).padStart(4, '0')}-${this.clock.who}`;
  }

  private rows(): string {
    const text = [...this.waiting.values()].map((w) => `${JSON.stringify([w.stamp, w.kind, w.id, w.fields, ...(w.of === undefined ? [] : [w.came?.length ? [...new Set([w.of, w.came].flat())] : w.of])])}\n`).join('');
    this.waiting.clear();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    return text;
  }
  flush(): Promise<unknown> {
    this.unwritten += this.rows();
    this.wrote = Date.now();
    return (this.writing = this.writing.then(() => this.write()));
  }
  private async write(): Promise<void> {
    const text = this.unwritten;
    if (!text) return;
    this.busy = true;
    try {
      if (this.options.chosen && !existsSync(this.dir)) throw Object.assign(new Error(), { code: 'ENOENT' });
      // After half a line, whole ones begin on a line of their own.
      const bytes = Buffer.from(this.torn ? `\n${text}` : text);
      await appendFile(this.own, bytes).catch(async (e) => { if (e.code !== 'ENOENT') throw e; await mkdir(this.logs, { recursive: true }); await appendFile(this.own, bytes); });
      this.unwritten = this.unwritten.slice(text.length); this.torn = false; this.size += bytes.length;
      if (this.size > PART) { this.part++; this.size = 0; }
      if (this.failed) { this.trouble(''); this.unkeep(); }
    } catch (e) {
      this.torn = true;
      this.keep();
      const { code, message } = e as NodeJS.ErrnoException;
      this.trouble(code === 'ENOENT' ? this.gone : `${{ ENOSPC: 'There is no room left on the disk', EDQUOT: 'There is no room left on the disk', EACCES: `Outline may not write in ${this.dir}`, EPERM: `Outline may not write in ${this.dir}`, EROFS: `Nothing can be written in ${this.dir}` }[code ?? ''] ?? message}. What you write is kept until it can be.`);
      setTimeout(() => { if (this.unwritten && !this.busy) void this.flush(); }, 2000).unref();
    } finally { this.busy = false; }
  }

  /** Go on in our own log where it ended: in the last file of it, or in a new one when that is long enough, or is not here. */
  private goOn(): void {
    let names: string[] = [];
    try { names = readdirSync(this.logs); } catch { return; }
    for (const name of names) { const m = LOG.exec(name); if (m?.[1] === this.clock.who) this.part = Math.max(this.part, Number(m[2] ?? 1)); }
    const seen = this.read.get(this.named(this.part));
    try {
      const fd = openSync(this.own, 'r');
      try { const s = fstatSync(fd); this.size = s.size; this.torn = !!seen && s.size > seen.to; if (this.away(s) || s.size > PART) { this.part++; this.size = 0; this.torn = false; } } finally { closeSync(fd); }
    } catch { this.size = 0; }
  }
  /**
   * Our own log was put back as an older copy, or taken away: what we wrote and still stands is written once more. Some
   * drives say for a moment what a file was before, so it has to stay so for a while to be believed.
   */
  private async mend(): Promise<void> {
    const { size, own } = this;
    if (this.busy || !size) return;
    const s = await stat(own).catch(() => null);
    if (this.busy || this.size !== size || this.own !== own || !existsSync(this.dir)) return;
    if (s && s.size >= size) { this.size = s.size; this.short = 0; return; }
    if (!this.short) this.short = Date.now();
    if (Date.now() - this.short < this.patience) return;
    let text = '';
    for (const [kind, id, fields, stamp, other] of this.standing()) {
      const by = new Map<string, Record<string, unknown>>();
      for (const k in fields) { const at = other[k] ?? stamp; if (at.slice(22) !== this.clock.who) continue; const f = by.get(at); if (f) f[k] = fields[k]; else by.set(at, { [k]: fields[k] }); }
      for (const [at, f] of by) text += `${JSON.stringify([at, kind, id, f])}\n`;
    }
    this.size = 0; this.short = 0; this.torn = true;
    this.unwritten = text + this.unwritten;
    await this.flush();
  }

  // What could not be written where it belongs waits in this computer's own folder, also while the app is closed.
  private get aside(): string { return this.options.own ? join(this.options.own, 'unwritten.jsonl') : ''; }
  private keep(): void { if (this.aside) try { writeFileSync(this.aside, this.unwritten, { mode: 0o600 }); } catch { /* nowhere at all */ } }
  private unkeep(): void { if (this.aside) rmSync(this.aside, { force: true }); }
  private kept(): void {
    if (!this.aside || !existsSync(this.aside)) return;
    try { this.unwritten = readFileSync(this.aside, 'utf8'); } catch { return; }
    for (const _ of this.rowsIn([this.unwritten, ''], `${this.clock.who}.jsonl`)) { /* known again */ }
    this.failed ||= 'Not all is written yet.';
    void this.flush();
  }

  close(): void {
    this.closed = true;
    this.note();
    if (this.keeping) clearTimeout(this.keeping);
    this.watcher?.close(); this.watcher = null;
    if (this.beat) clearInterval(this.beat);
    if (this.placed && this.read.size) try { writeFileSync(this.placed, JSON.stringify({ dir: this.dir, read: Object.fromEntries([...this.read].map(([name, { to }]) => [name, to])) }), { mode: 0o600 }); } catch { /* then all of it is known the next time */ }
    this.unwritten += this.rows();
    if (!this.unwritten) return;
    try {
      if (this.options.chosen && !existsSync(this.dir)) throw new Error('gone');
      appendFileSync(this.own, this.torn || this.busy ? `\n${this.unwritten}` : this.unwritten);
      this.size += Buffer.byteLength(this.unwritten); this.unwritten = ''; this.torn = false; this.unkeep();
    } catch { this.keep(); }
  }

  // what is known ----------------------------------------------------------------------------------------------------

  /** Everything as it is now, for a window that is opening (Model.whole). */
  *all(): Generator<[kind: Kind, id: string, fields: Record<string, unknown>]> {
    for (const kind of ['place', 'thing', 'line'] as const) for (const [id, r] of this.of(kind)) yield [kind, id, said(kind, r)];
  }
  /** What still stands: each record's fields, and when they were changed; those that were not at `stamp`, in `other`. And what of other apps is in a line's words. */
  private *standing(): Generator<[kind: Kind, id: string, fields: Record<string, unknown>, stamp: string, other: Record<string, string>, came?: string[]]> {
    for (const kind of ['place', 'thing', 'line'] as const) for (const [id, stamps] of this.stamps[kind]) {
      const now = this.of(kind).get(id) as unknown as Record<string, unknown>, fields: Record<string, unknown> = {}, other: Record<string, string> = {};
      let stamp = '';
      for (const k in stamps) { fields[k] = now[k]; stamp ||= stamps[k]; if (stamps[k] !== stamp) other[k] = stamps[k]; }
      const came = kind === 'line' ? this.came.get(id) : undefined;
      yield came ? [kind, id, fields, stamp, other, came] : [kind, id, fields, stamp, other];
    }
  }

  /** Every version of a record, oldest first, from the logs. */
  async history(kind: Kind, name: string): Promise<{ at: number; who: string; fields: Record<string, unknown> }[]> {
    const out: { stamp: string; fields: Record<string, unknown> }[] = [], mark = `"${kind}","${name}"`;
    await this.flush();
    for (const file of await readdir(this.logs).catch(() => [])) {
      if (!LOG.test(file)) continue;
      for (const row of (await readFile(join(this.logs, file), 'utf8').catch(() => '')).split('\n')) {
        if (!row.includes(mark)) continue;
        try { const [stamp, k, n, fields] = JSON.parse(row); if (k === kind && n === name && isStamp(stamp) && !isEarly(stamp)) out.push({ stamp, fields: clean(kind, fields) }); } catch { /* half a line */ }
      }
    }
    return out.sort((a, b) => (a.stamp < b.stamp ? -1 : 1)).map(({ stamp, fields }) => ({ at: stampTime(stamp), who: stamp.slice(22), fields }));
  }

  /** What these lines said, each version of their words, oldest first, and what it was made of. A log that is not here yet is not waited for. */
  async versions(ids: Set<string>): Promise<Map<string, Version[]>> {
    const all = new Map<string, Map<string, Version>>(), now = Date.now();
    await this.flush();
    for (const file of await readdir(this.logs).catch(() => [])) {
      const at = join(this.logs, file), s = LOG.test(file) ? await stat(at).catch(() => null) : null;
      if (!s || this.away(s)) continue;
      const text = await readFile(at, 'utf8').catch(() => ''), begins = /\["[^"]+","line","([^"]+)",/y;
      for (let from = 0, end: number; (end = text.indexOf('\n', from)) >= 0; from = end + 1) {
        begins.lastIndex = from;
        const id = begins.exec(text)?.[1];
        if (!id || !ids.has(id)) continue;
        try { const [stamp, , , fields, of] = JSON.parse(text.slice(from, end)), { words } = clean('line', fields); if (words === undefined || !isStamp(stamp) || isEarly(stamp, now)) continue; const had = all.get(id); if (had) had.set(stamp, { stamp, words, of }); else all.set(id, new Map([[stamp, { stamp, words, of }]])); } catch { /* half a line */ }
      }
    }
    return new Map([...all].map(([id, said]) => [id, [...said.values()].sort((a, b) => (a.stamp < b.stamp ? -1 : 1))]));
  }

  /**
   * Everything that was ever written on a page, in order: each version of each line that has stood there, and of the lines
   * those also are. `from`: only what was written since then, of the lines that are there now or were when they were taken away.
   */
  async past(page: string, from = 0): Promise<Row[]> {
    const mark = `"page":${JSON.stringify(page)}`, on = new Set<string>(), all = new Map<string, string[]>(), out: Row[] = [], now = Date.now();
    await this.flush();
    for (const file of await readdir(this.logs).catch(() => [])) {
      if (!LOG.test(file) || (from && ((await stat(join(this.logs, file)).catch(() => null))?.mtimeMs ?? 0) < from)) continue;
      for (const row of (await readFile(join(this.logs, file), 'utf8').catch(() => '')).split('\n')) {
        const id = /^\["[^"]+","line","([^"]+)",/.exec(row)?.[1];
        if (!id || (from && Number(row.slice(2, 18)) < from)) continue;
        const had = all.get(id);
        if (had) had.push(row); else all.set(id, [row]);
        if (row.includes(mark) || (from && this.lines.get(id)?.page === page)) on.add(id);
      }
    }
    for (const id of on) for (const row of all.get(id) ?? []) try { const [stamp, kind, , fields] = JSON.parse(row), f = clean('line', fields); if (isStamp(stamp) && !isEarly(stamp, now)) { out.push([stamp, kind, id, f]); if (f.same) on.add(f.same); } } catch { /* half a line */ }
    return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }

  /** What this computer is called, beside its log, for the others to say who wrote. */
  private sign(): void {
    const at = join(this.logs, `${this.clock.who}.json`), said = JSON.stringify({ name: hostname().replace(/\.(local|lan|home|localdomain)$/i, '').replace(/[-_]+/g, ' ').trim() || this.clock.who });
    try { if (!existsSync(at) || readFileSync(at, 'utf8') !== said) writeFileSync(at, said); } catch { /* it is known by the name of its log */ }
  }
  /** What a computer is called that writes here. */
  nameOf(who: string): string { try { return String(JSON.parse(readFileSync(join(this.logs, `${whose(who)}.json`), 'utf8')).name || who).slice(0, 80); } catch { return who; } }
  /** Who writes here, the last one first. A copy the cloud made of a log because two wrote to it counts with the log it is of. */
  writers(): Writer[] {
    const out = new Map<string, Writer>();
    if (!this.others.has(this.clock.who)) this.others.set(this.clock.who, { at: 0, ahead: 0 });
    for (const [log, { at, ahead }] of this.others) {
      const who = whose(log), had = out.get(who), own = who === this.clock.who;
      if (!had || at > had.at) out.set(who, { who, name: this.nameOf(who), at: own ? Math.max(at, this.wrote) : at, ahead: own ? 0 : ahead, own });
    }
    return [...out.values()].sort((a, b) => b.at - a.at);
  }
  /** The mark of a change by each computer of ours, as late as the last that is known here, this one's own as well: all it wrote until then is in what stands here. */
  get heard(): string[] {
    const at = new Map([[this.clock.who, this.mine]]);
    for (const [log, x] of this.others) { const who = whose(log); at.set(who, Math.max(at.get(who) ?? 0, x.at)); }
    return [...at].filter(([, ms]) => ms > 0).map(([who, ms]) => `${String(ms).padStart(16, '0')}-9999-${who}`).filter(isStamp);
  }
  /** When one of these last wrote here, as far as is known: 0 when none did. */
  lastOf(is: (who: string) => boolean): number { let last = 0; for (const [log, { at }] of this.others) if (at > last && is(whose(log))) last = at; return last; }
  /** No other computer of ours has ever opened this. */
  get alone(): boolean { return !this.near.size; }
  /** All who write here, by the names their changes have. */
  get whos(): Set<string> { return new Set([this.clock.who, ...[...this.others.keys()].map(whose)]); }
  /** Logs that are on their way here, and changes that wait for their time to come. */
  get awaited(): { logs: number; early: number } { return { logs: this.coming.size, early: this.early.length }; }
}
