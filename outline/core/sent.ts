// What is sent here by an app that can only write files, as an extension of a browser can once it was given a folder. It
// keeps a list there of what was sent from it, sent-<which>.json. Each thing in it is put where it was sent to, once: taken
// off the page, it does not come again. For the app to choose from there is a menu beside it, outlines-2-<who>.json: today
// and every outline, the one worked on last first, each with its headings. WIRE.md says what is in both. Where the hub is,
// that file has all outlines in it as well, and what the hub and others have written there is taken in (shared.ts).
//
// The hub and the first Outline read the same lists, and make of them the same lines under the same names. So does another
// computer that has the folder: whoever comes first does it, and the others find it done, or do the very same.
//
// The folder is Shared/Outline: the one Outline is kept in, or one beside it, or the hub's. An app that was given our own
// folder, and not the one it is in, makes another Shared/Outline in there. That is looked at too: it is an easy mistake.
import { existsSync, watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { cut, dayOf, isDay, isLater, LATER, squash } from './bits.ts';
import { extensionIn } from './extension.ts';
import { headOf, sniff } from './files.ts';
import { mdOf, spotOf, turnsOf, type ThingKind } from './model.ts';
import { Notes, NOTES, type Note } from './notes.ts';
import type { Came, Offer, Outline, Put } from './outline.ts';
import { OUTLINES, Shared } from './shared.ts';

/** How long things take; a test is in more of a hurry. */
export interface Pace {
  /** It is looked there this often, whatever is said about it; the menu is written so long after a change; and a picture that is not there yet is waited for so long. */
  every: number; menu: number; picture: number;
  /** What is written in an outline is in the file so long after the last letter, and never later than four times that. */
  pause: number;
}
const PACE: Pace = { every: 4000, menu: 1200, picture: 20_000, pause: 300 };
/**
 * Whether a change in a watched folder, by the name it is told with, is looked at now. A browser writes a file under a name of
 * its own first (`sent-x.json.crswap`) and then gives it its name; of that some computers tell only the first name, and what
 * was sent would wait for the next look by the clock. So such a name counts as the name it will have.
 */
export function heeded(name: string | null | undefined): boolean {
  if (!name) return true;
  const n = name.replace(/\.(crswap|tmp|temp|part|download)$/i, '').replace(/^\./, '');
  return LIST.test(n) || OUTLINES.test(n) || NOTES.test(n) || /^(shared|outline|hub\.json)$/i.test(n);
}
const LIST = /^sent-[^/\\]+\.json$/i, SHARED = /[\\/]shared[\\/]outline$/i, MB = 1 << 20;
const MOST = { bytes: 20 * MB, lists: 50, items: 5000, picture: 25 * MB, outlines: 2000 };
/** So far ahead of now a thing waits until its time has come: the clock it was sent by is wrong. */
const AHEAD = 5 * 60_000;
/** Sent longer ago than this, nobody is waiting for it: what its address leads to is not looked up at once. */
const LONG = 86_400_000;
/** Times in the menu may be so far behind: it is for the order, and is not written anew with every letter. */
const BEHIND = 600_000;

/** One thing of a list. */
interface Item { id: string; at: number; outline: string; name: string; under: string; picture: string; put: Put }
/** A list as it was read last: how the file looked then, who writes it, when it last sent something, which of its things wait, and why it could not be read. */
interface List { mark: string; name: string; extension: string; at: number; waits: Item[]; tries: number; wrong: string }
/** A menu nobody wrote anew for so long is of a computer that is not used any more. */
const OLD = 40 * 86_400_000;
/** Who sends, for the settings. `extension`: the one that writes the list, as its browser calls it. */
export interface Sender { name: string; at: number; waits: number; wrong: string; extension: string }

export class Sent {
  private o: Outline;
  private pace: Pace;
  private lists = new Map<string, List>();
  /** Since when the picture of a thing is waited for. */
  private since = new Map<string, number>();
  private told = new Map<string, { said: string; at: number[] }>();
  private offered = '';
  private day = '';
  private timer: { t: NodeJS.Timeout; at: number } | null = null;
  private writes: { t: NodeJS.Timeout; at: number } | null = null;
  /** Since when something is to be told that is not in the file yet; and how long it took to write it last, and when that was. */
  private typed = 0;
  private took = 0;
  private wrote = 0;
  /** The outlines themselves, both ways; and the notes on the hub's documents. */
  readonly shared: Shared;
  readonly notes: Notes;
  private beat: NodeJS.Timeout | null = null;
  private watchers = new Map<string, FSWatcher>();
  private last: Promise<void> = Promise.resolve();
  private off: () => void = () => {};
  private closed = false;
  /** Why the menu could not be written. */
  failed = '';

  constructor(o: Outline, pace: Partial<Pace> = {}) { this.o = o; this.pace = { ...PACE, ...pace }; this.shared = new Shared(o); this.notes = new Notes(o); }

  start(): void {
    if (this.beat) return;
    this.beat = setInterval(() => this.glance(0), this.pace.every).unref();
    this.off = this.o.store.on((c) => { if ([this.shared.heard(c), this.notes.heard(c)].includes(true)) this.tells(); if (c.rows.some(([, kind, , f]) => kind === 'line' || (kind === 'place' && (f.name !== undefined || f.gone !== undefined)))) this.soon(); });
    this.glance(0);
    void this.o.ready().then(() => this.soon());
  }
  stop(): void {
    this.closed = true; this.off();
    if (this.beat) clearInterval(this.beat);
    if (this.timer) clearTimeout(this.timer.t);
    if (this.writes) clearTimeout(this.writes.t);
    for (const w of this.watchers.values()) w.close();
    this.watchers.clear();
    this.beat = this.timer = this.writes = null;
  }
  private glance(after: number): void {
    const at = Date.now() + after;
    if (this.closed || (this.timer && this.timer.at <= at)) return;
    if (this.timer) clearTimeout(this.timer.t);
    this.timer = { at, t: setTimeout(() => { this.timer = null; this.last = this.last.then(() => this.look()).catch(() => {}); }, after).unref() };
  }
  /** The file is written so long from now, unless that is to be sooner. */
  private soon(after = this.pace.menu): void {
    const at = Date.now() + after;
    if (this.closed || (this.writes && this.writes.at <= at)) return;
    if (this.writes) clearTimeout(this.writes.t);
    this.writes = { at, t: setTimeout(() => { this.writes = null; this.typed = 0; this.last = this.last.then(() => this.offer()).catch(() => {}); }, after).unref() };
  }
  /** Something was written in an outline. While someone types on it waits, but not for long; and a file that takes long to write is written less often. */
  private tells(): void {
    const now = Date.now(), pause = Math.max(this.pace.pause, this.took, this.wrote + 20 * this.took - now);
    if (this.writes && this.typed && now - this.typed < 3 * pause) { clearTimeout(this.writes.t); this.writes = null; }
    this.typed ||= now;
    this.soon(pause);
  }
  /** What is locked in the hub, or whether outlines are shared, is not what it was. */
  again(): void { this.shared.again(); this.notes.again(); this.glance(0); this.soon(0); }

  /** Where lists may lie, and up to which folder above one is waited for that is not there yet. */
  private get dirs(): { at: string; top: string }[] {
    const { home, hub } = this.o, of = (dir: string): string => join(dir, 'Shared', 'Outline'), all = [{ at: home, top: home }, { at: of(home), top: home }, { at: of(dirname(home)), top: '' }, ...(hub.on ? [{ at: of(hub.dir), top: hub.dir }] : [])];
    return all.filter((d, i) => all.findIndex((x) => x.at === d.at) === i);
  }
  /** Those of them where apps meet. */
  private get shares(): string[] { return this.dirs.flatMap(({ at }) => (SHARED.test(at) ? [at] : [])); }
  /** Each folder says when something was put there; one that is not there yet, the one it will be in. Where one has come since, it is told what there is to choose from. */
  private watched(): void {
    const want = new Set<string>(), there = this.dirs.filter(({ at, top }) => SHARED.test(at) && existsSync(top ? dirname(at) : at)).map(({ at }) => at).join('\n');
    if (there !== this.offered) { this.offered = there; this.last = this.last.then(() => this.offer()).catch(() => {}); }
    for (const { at, top } of this.dirs) for (let dir = at; ; dir = dirname(dir)) { if (existsSync(dir)) { want.add(dir); break; } if (!top || dir === top || dir === dirname(dir)) break; }
    for (const [dir, w] of this.watchers) if (!want.has(dir)) { w.close(); this.watchers.delete(dir); }
    for (const dir of want) if (!this.watchers.has(dir)) try {
      const w = watch(dir, { persistent: false }, (_, name) => { if (heeded(name)) this.glance(12); });
      w.on('error', () => { w.close(); this.watchers.delete(dir); });
      this.watchers.set(dir, w);
    } catch { /* looked at now and then all the same */ }
  }

  /** What someone says of the many notes that were taken away in the hub: they are taken away here too, or put there once more. */
  settle(away: boolean): Promise<void> { return this.last = this.last.then(() => this.notes.settle(away)).catch(() => {}); }
  /** Notes of the first Outline's that are in none of these files, and are wanted here. */
  brings(all: Note[]): Promise<void> { const done = this.last.then(() => this.notes.bring(all)); this.last = done.catch(() => {}); this.soon(0); return done; }

  // taking in --------------------------------------------------------------------------------------------------------

  /** Give extensions the Shared directory itself, even for a standalone home.
   * The latter keeps the browser grant away from the private logs beside it. */
  get gives(): string { const { home, hub } = this.o; return SHARED.test(home) ? dirname(home) : join(hub.on ? hub.dir : home, 'Shared'); }
  /** Who sends here, the last one first. */
  get senders(): Sender[] {
    const out = new Map<string, Sender>();
    for (const [file, l] of this.lists) { const name = l.name || basename(file), had = out.get(name); if (!had || had.at < l.at) out.set(name, { name, at: l.at, waits: l.waits.length, wrong: l.wrong, extension: l.extension }); }
    return [...out.values()].sort((a, b) => b.at - a.at);
  }

  private async look(): Promise<void> {
    if (this.closed || this.o.settings.now.paused || !existsSync(this.o.home)) return;
    this.watched();
    if (this.day !== dayOf(Date.now())) this.soon();
    const came = new Map<string, Came>(), there = new Set<string>();
    let next = Infinity;
    for (const { at: dir } of this.dirs) for (const name of (await readdir(dir).catch((): string[] => [])).filter((n) => LIST.test(n)).slice(0, MOST.lists)) {
      const file = join(dir, name), s = await lstat(file).catch(() => null), had = this.lists.get(file) ?? { mark: '', name: '', extension: '', at: 0, waits: [], tries: 0, wrong: '' }, mark = s ? `${s.size} ${s.mtimeMs} ${s.ino}` : '';
      if (!s?.isFile()) continue;
      there.add(file); this.lists.set(file, had);
      let items = had.waits;
      if (had.mark !== mark || had.tries) {
        if (had.mark !== mark) had.tries = 0;
        had.mark = mark;
        if (s.size > MOST.bytes) { had.wrong = 'It is over 20 MB, more than is read here.'; continue; }
        const read = listIn(await readFile(file, 'utf8').catch(() => ''));
        // One that is being written is whole a moment later. One that never is has something wrong with it.
        if (!read) { if (++had.tries < 6) next = Math.min(next, 60 * 2 ** had.tries); else { had.tries = 0; had.wrong = 'It is not a list of things that were sent.'; } continue; }
        items = read.items;
        Object.assign(had, { name: read.name, extension: read.extension, at: items.at(-1)?.at ?? read.at, tries: 0, wrong: '' });
      }
      had.waits = [];
      for (const x of items) {
        if (this.closed) return;
        try { const wait = await this.take(x, dir, had.name, came); if (wait !== null) { had.waits.push(x); next = Math.min(next, wait); } } catch (e) { had.waits.push(x); had.wrong = e instanceof Error ? e.message : String(e); }
      }
    }
    for (const file of this.lists.keys()) if (!there.has(file)) this.lists.delete(file);
    for (const c of came.values()) this.o.came(c);
    // What was sent is there under its own name before the hub's file says the same of it.
    const { shares } = this, { due, next: more } = await this.shared.read(shares), notes = await this.notes.read(shares);
    if (due) await this.offer(); else if (notes.due) await this.notes.tell(() => !this.closed);
    next = Math.min(next, more, notes.next);
    if (next < Infinity) this.glance(next);
  }

  /** Put where it belongs, when it is not there yet. Null when that is done; else how long to wait before it is tried again. */
  private async take(x: Item, dir: string, via: string, came: Map<string, Came>): Promise<number | null> {
    const { store } = this.o, line = `s${x.id}`, now = Date.now();
    if (store.lines.has(line)) return null;
    if (x.at > now + AHEAD) return Math.min(x.at - now, 3_600_000);
    const file = x.picture && join(dir, 'pictures', x.picture), pic = file && await pictured(file);
    if (file && !pic) {
      // The list was here before the picture was.
      const since = this.since.get(line) ?? now;
      this.since.set(line, since);
      if (now - since < this.pace.picture) return 300;
      if (!x.put.url && !x.put.quote) return this.pace.every;
    }
    const to = this.where(x);
    if (!to) return this.pace.every;
    // Of a page it is what that looks like; else it is the picture itself.
    const under = store.lines.get(x.under);
    const { undo } = await this.o.put({ ...x.put, ...(!pic ? {} : x.put.url && x.put.what !== 'picture' ? { picture: pic } : { file: pic }), id: line, to, ...(under && !under.gone && under.page === to ? { under: under.id } : {}), via, at: x.at, then: true, ...(now - x.at > LONG ? { quiet: true } : {}) });
    this.since.delete(line);
    const c = came.get(to) ?? { page: to, lines: [], via };
    c.lines.push(...undo); came.set(to, c);
    return null;
  }
  /** The page it was sent to: a day by its date, an outline by its name of ours, else by what people call it. One that is not here is made; one that was taken away before this was sent is wanted again. */
  private where({ outline, name, at }: Item): string | null {
    const { store } = this.o, is = store.libraries.get(outline) ?? (name ? this.o.library(name) : null);
    if (isDay(outline)) return `d:${outline}`;
    // “Saved for later”, by the id or the name an app made for it: the day it was sent on, and never an outline called so.
    if (isLater(outline) || isLater(name)) return `d:${dayOf(at)}`;
    if (!is && !name) return null;
    const { id } = is ?? this.o.newLibrary(name, at, outline);
    if (!is || is.gone) store.change([['place', id, { gone: 0 }]], '', at, true);
    return `l:${id}`;
  }

  // the menu ----------------------------------------------------------------------------------------------------------

  /** Written where such an app would look for it, when it says something else than it did. */
  private async offer(): Promise<void> {
    const { o, shared } = this, on = (): boolean => !this.closed;
    if (this.closed || o.settings.now.paused || !existsSync(o.home)) return;
    // What our file said last is what a change of a line is held against: it is never written over before it was read.
    if (!shared.looked) await shared.read(this.shares);
    // What cannot be told or taken in yet is tried once more.
    const t = performance.now(), wait = await shared.meet(on);
    if (wait < Infinity) this.soon(wait);
    // What was changed in the hub a moment ago is taken in first: ours would be later, and be put in its place.
    await this.notes.read(this.shares);
    await this.notes.tell(on);
    const all = await o.offers(on);
    if (this.closed) return;
    this.day = dayOf(Date.now());
    const menu = all.filter(({ id }) => /^[A-Za-z0-9_-]{8,36}$/.test(id.slice(2))).slice(0, MOST.outlines).map(({ id, title, at, heads, later }): Offer => ({ id: id.slice(2), title: later ? LATER : title || 'Untitled', ...(later ? { later } : {}), at, heads })), said = JSON.stringify(menu.map(({ at: _, ...x }) => x));
    this.failed = '';
    for (const { at: dir, top } of this.dirs) {
      if (!SHARED.test(dir)) continue;
      // In the hub's Shared folder one is made for it, and in one that an app has made in ours; nowhere else.
      if (!existsSync(dir)) { if (!top || !existsSync(dirname(dir))) continue; await mkdir(dir).catch(() => {}); }
      const file = join(dir, `outlines-2-${o.settings.now.who}.json`);
      let was = this.told.get(file);
      if (!was) { const old = await readFile(file, 'utf8').then((t) => JSON.parse(t) as { menu: Offer[] }).catch(() => null); if (Array.isArray(old?.menu)) was = { said: JSON.stringify(old.menu.map(({ at: _, ...x }) => x)), at: old.menu.map(({ at }) => Number(at) || 0) }; }
      const all = shared.keeps(dir) ? shared.file(dir) : undefined;
      // What was in it is not known yet: it is not written without that.
      if (all === null) continue;
      if (was?.said === said && existsSync(file) && (!all || all.same) && menu.every(({ at }, i) => Math.abs(at - was.at[i]) < BEHIND)) { this.told.set(file, was); continue; }
      const part = join(dir, `.${basename(file)}.${o.store.clock.who}.part`), head = JSON.stringify({ format: 'outlines/1', app: 'Outline', name: `Outline on ${o.store.writers().find((w) => w.own)?.name ?? 'this computer'}`.slice(0, 80), at: new Date().toISOString(), menu });
      try {
        await writeFile(part, all ? `${head.slice(0, -1)},${all.text()}}` : head);
        await rename(part, file);
        this.told.set(file, { said, at: menu.map(({ at }) => at) });
        await all?.wrote();
        this.took = performance.now() - t; this.wrote = Date.now();
        for (const name of await readdir(dir)) if (name !== basename(file) && /^outlines-2-[^/\\]+\.json$/.test(name) && Date.now() - ((await lstat(join(dir, name)).catch(() => null))?.mtimeMs ?? Infinity) > OLD) await rm(join(dir, name), { force: true });
      } catch (e) { this.failed = e instanceof Error ? e.message : String(e); await rm(part, { force: true }).catch(() => {}); }
    }
  }
}

/** The file itself, if it is a picture that may be taken. */
async function pictured(file: string): Promise<string> {
  const s = await lstat(file).catch(() => null);
  return s?.isFile() && s.size && s.size <= MOST.picture && sniff(await headOf(file, 4096)).kind === 'picture' ? file : '';
}

// Any program on the computer could have written there: what is in a list is only what it may be.
const line = (v: unknown, most = 300): string => (typeof v === 'string' ? squash(v.replace(/[\0-\x1f\x7f]+/g, ' ')).slice(0, most) : '');
const words = (v: unknown): string => (typeof v === 'string' ? v.replace(/\0/g, '').slice(0, 20_000).trim() : '');
const web = (v: unknown): string => (typeof v === 'string' && v.length < 8000 && /^https?:\/\/[^\s/]/i.test(v) && URL.canParse(v) ? v : '');
const secs = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const KINDS: Record<string, ThingKind | undefined> = Object.assign(Object.create(null), { picture: 'picture', film: 'film', sound: 'sound', page: 'page' });

/** What a list says, the oldest first; null when it is none, or only a part of one. */
export function listIn(text: string): { name: string; extension: string; at: number; items: Item[] } | null {
  let all: Record<string, unknown>;
  try { all = JSON.parse(text); } catch { return null; }
  if (!all || typeof all !== 'object' || all.format !== 'outline-sent/1') return null;
  const items = new Map<string, Item>();
  for (const x of Array.isArray(all.items) ? all.items.slice(-MOST.items) : []) { const item = itemIn(x); if (item) items.set(item.id, item); }
  return { name: line(all.name, 60) || line(all.app, 60) || 'Another app', extension: extensionIn(all.extension), at: Date.parse(String(all.at)) || 0, items: [...items.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)) };
}
function itemIn(v: unknown): Item | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const x = v as Record<string, unknown>, at = Date.parse(String(x.at)), good = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{8,36}$/.test(id);
  if (!(at > 0) || !good(x.id) || !good(x.outline)) return null;
  const from = (x.from && typeof x.from === 'object' ? x.from : {}) as Record<string, unknown>, href = web(x.href), src = web(x.src), title = line(x.title), by = line(x.by), text = words(x.text), note = words(x.note), page = web(from.url) || href, spot = spotOf(x.spot) ?? undefined, t = secs(x.t), end = secs(x.end), what = KINDS[String(x.what)], md = mdOf(x.quoteMd)?.trim() ? mdOf(x.quoteMd) : '', turns = turnsOf(x.turns) ?? [];
  // Only a file that lies where such pictures do, by its name there.
  const picture = typeof x.picture === 'string' ? /^Shared\/Outline\/pictures\/([^/\\]{1,200})$/i.exec(x.picture)?.[1] ?? '' : '';
  const own = { ...(title ? { title } : {}), ...(by ? { by } : {}), ...(note ? { text: note, lines: true } : {}) }, times = { ...(t === undefined ? {} : { t }), ...(t === undefined || end === undefined ? {} : { end }) };
  const put: Put | null = x.kind === 'link' && href ? { ...own, ...times, url: href, ...(src ? { src } : {}), ...(text ? { about: text } : {}), ...(what ? { what } : {}) }
    : x.kind === 'picture' && picture ? { ...own, title: title || cut(line(text), 80) || line(from.title), ...(page ? { url: page } : {}), ...(src ? { src } : {}), ...(text ? { about: text } : {}), what: 'picture' }
      : x.kind === 'text' && text ? (page ? { quote: text, ...(md ? { quoteMd: md } : {}), ...(turns.length ? { turns } : {}), from: { url: page, title: line(from.title) || title, ...(by ? { by } : {}) }, ...(spot ? { spot } : {}), ...(note ? { text: note, lines: true } : {}) } : { text: note ? `${text}\n\n${note}` : text }) : null;
  return put && { id: x.id, at, outline: x.outline, name: line(x.name, 200), under: typeof x.under === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.under) ? x.under : '', picture: /^\./.test(picture) ? '' : picture, put };
}
