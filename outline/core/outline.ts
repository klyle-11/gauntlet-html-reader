// Outline without its window: what it remembers, what it can find, and what it can be asked, by its window, by another
// app over the wire, or by a file someone left.
import { between, clamp, cut, dayAt, dayOf, hubAt, hubTo, hueOf, idOf, isDay, isLater, isPage, LATER, newId, squash, stampTime } from './bits.ts';
import { Both } from './both.ts';
import { asked, Finder, flat, type Entry, type Hit } from './find.ts';
import { First } from './first.ts';
import type { Settings } from './home.ts';
import { beside, Hub, whereIs } from './hub.ts';
import { itemOf } from './item.ts';
import { Left } from './left.ts';
import { Pages } from './pages.ts';
import { Sent } from './sent.ts';
import { rank, Store, type Change, type Fields, type Place, type Row, type Spot, type ThingKind, type Turn } from './store.ts';
import { ofHub, siteOf, Taker, theirs, type Hint } from './take.ts';
import { outlineOf, pieces, type Piece } from './in.ts';
import { sayable, says } from './named.ts';
import { atEnd, by, fitted, joined, laid, moved, outlined, under, type Pencil, type Where } from './place.ts';
import { bornAs } from './text.ts';
import { fromMarkdown, plain, read as runsOf, toMarkdown, typed, write } from './words.ts';
import { Unseen } from './unseen.ts';

export interface Put {
  /** Where: a day, a library, a thing or a line, by its place (d:2026-12-25, l:…, t:…, n:…), a library's name, or nothing for today. */
  to?: string;
  /** Under which line there: by its name here, or a heading by its words. */
  under?: string;
  /** Words as they were typed, or as another app wrote them: Markdown, a web page, rich text. Several lines become several. */
  text?: string; md?: string; html?: string; rtf?: string;
  /** All of it becomes an outline of its own, called `to` or by its own title. */
  as?: 'outline'; url?: string; file?: string; data?: string; name?: string;
  /** Words taken from somewhere, and where. */
  quote?: string; from?: { url?: string; title?: string; by?: string };
  /** How those words were formatted there, as Markdown, and of a chat who said what (passage.ts). */
  quoteMd?: string; turns?: Turn[];
  /** The colour they were marked in there. */
  tint?: string;
  title?: string; by?: string; src?: string;
  /** What its address leads to, when that is known; what it says of itself; and a file that shows what it looks like. */
  what?: ThingKind; about?: string; picture?: string;
  /** A moment of a film, and what is said there. */
  t?: number; end?: number;
  /** The app that sends it, for the thing to say where it came from. */
  via?: string; at?: number; kind?: string;
  /** What its first line is to be called; the names of the rest follow from that. Sent again, it is not put twice. */
  id?: string;
  /** Someone asks for it once more: taken away here since, it comes back, to where it goes now. */
  again?: boolean;
  /** The file was made for this and may be taken rather than cloned. */
  move?: boolean;
  /** It was made at `at`: what someone did with it after that, here or on another computer, stands. */
  then?: boolean;
  /** It came long ago: what its address leads to is asked for when someone opens it, not now. */
  quiet?: boolean;
  /** However long the words are, they are one line. */
  one?: boolean;
  /** What is said of a thing is read for its lines and their signs, as text by itself is. */
  lines?: boolean;
  /** Where on what it is written on: at these words of a page, there on a picture. Of words taken from a page, where they are on that. */
  spot?: Spot;
  /** Not at the end of the page but where the pencil lies on it, if that line is still there. */
  pencil?: Pencil;
}

/** A line of text that begins with the sign of a point, a number, a box, a heading or a quotation. */
const SIGNED = /^(?:[-*•>]|\d{1,2}[.)]|#{1,6}|\[[ xX]?\])\s+\S/;

export class Outline {
  readonly home: string;
  readonly settings: Settings;
  readonly store: Store;
  readonly taker: Taker;
  /** Every outline and day as a text, for other apps and a phone. */
  readonly pages: Pages;
  /** What someone put into the folder In. */
  readonly in: Left;
  /** What an extension of a browser sent, by a list in the folder; and the menu it chooses from. */
  readonly sent: Sent;
  /** What other apps put somewhere and nobody has looked at yet. */
  readonly unseen: Unseen;
  /** What the first Outline has in its own file only. */
  readonly first: First;
  /** What two changed in the same line without knowing of each other. */
  readonly both: Both;
  /** The hub's documents, when its folder is on this computer. */
  hub!: Hub;
  /** Those of them that are things here, written on or put on a page, and what was taken out of them. */
  private docs = new Set<string>();
  private known = new Set<string>();
  /** The hub was looked through: what was asked for may be found now. */
  onFound: () => void = () => {};
  /** Another app put something on a page: all the lines of it. */
  onCame: (c: Came) => void = () => {};
  came(c: Came): void { this.unseen.came(c); this.onCame(c); }
  /** Where one writes just now, where there are windows to say so; and that something was put there: what comes next comes after it. */
  pencil: { here(): Pencil; went(page: string, line: string): void } | null = null;
  /** Which of those are locked has changed. */
  onShut: (shut: string[]) => void = () => {};
  /** What else ends when it is closed. */
  readonly closing: (() => void)[] = [];
  private finds = new Finder();
  private left: Iterator<void> | null = null;    // what is not in it yet
  private when: (() => void)[] = [];
  private soon: NodeJS.Timeout | null = null;
  private texts = new Map<string, string>();     // what pages and documents say, for finding

  /** `as`: which of the programs on this computer it is, when more than one can run at a time: each has a log of its own. `reads`: it is only read, and nothing is written or made. `hub`: the hub's folder. */
  constructor(home: string, settings: Settings, as = '', reads = false, hub = '') {
    this.home = home; this.settings = settings;
    this.store = new Store(home, `${settings.now.who}${as && `-${as}`}`, reads ? { chosen: true } : { own: settings.dir, chosen: !!settings.now.home && settings.now.home === home });
    this.taker = new Taker(this.store);
    this.taker.web = () => settings.now.web;
    for (const t of this.store.things.values()) if (ofHub(t)) this.docs.add(t.id);
    this.with(hub);
    this.pages = new Pages(this); this.in = new Left(this); this.sent = new Sent(this); this.unseen = new Unseen(this); this.first = new First(this);
    this.both = new Both(this.store);
    // Where someone has to choose, the page is marked until it was looked at.
    this.both.onClash = (lines) => { for (const id of lines) this.unseen.came({ page: this.store.lines.get(id)!.page, lines: [id], via: '' }); this.unseen.onChange(); };
    this.left = this.indexing();
    this.soon = setTimeout(() => this.goOn(), 400).unref();
    this.store.on((c) => { const { rows } = c; this.turned(c); for (const [, kind, id, f] of rows) { this.index(kind, id); if (kind === 'place' && f.name !== undefined) for (const n of this.store.uses.get(`l:${id}`) ?? []) this.index('line', n); } });
  }

  /** The hub's folder, from now on; '' for none. */
  with(dir: string): Hub {
    this.hub?.stop();
    this.hub = new Hub(dir, this.home); this.hub.onLocks = () => this.locked(); this.hub.onFound = () => this.onFound();
    this.taker.hub = beside(this.hub, this.store, () => this.taker.small);
    return this.hub;
  }
  /** Documents of the hub's that are locked there now, and what was taken out of them. Nothing is said of them, not even what they are called; what one wrote on them stays one's own. */
  get shut(): Set<string> {
    const at = new Map([...this.docs].map((id) => [id, hubAt(this.store.things.get(id)!.url)!.path])), shut = this.hub.shut([...at.values()]);
    return new Set([...at].flatMap(([id, path]) => (shut.has(path) ? [id] : [])));
  }
  /** Which they are has changed: a line that names one is not found by that name any more, or is again. */
  private locked(): void {
    const { shut } = this, had = this.known;
    this.known = shut;
    for (const id of new Set([...shut, ...had])) if (shut.has(id) !== had.has(id)) for (const n of this.store.uses.get(`t:${id}`) ?? []) this.index('line', n);
    this.onShut([...shut]);
    this.sent.again();
  }
  isShut(id: string): boolean { return this.docs.has(id) && this.hub.locked(hubAt(this.store.things.get(id)!.url)!.path); }

  // names ------------------------------------------------------------------------------------------------------------

  /** What a place is called. */
  name(to: string): string {
    const id = to.slice(2), s = this.store;
    if (to[0] === 'd') return id;
    if (to[0] === 'l' || to[0] === 'o') return s.libraries.get(id)?.name ?? '';
    if (to[0] === 't') return this.isShut(id) ? LOCKED : s.things.get(id)?.title ?? '';
    return to[0] === 'n' ? cut(this.plain(s.lines.get(id)?.words ?? ''), 80) : '';
  }
  /** The same as one would say it, to choose from: a day is “Saved for later” (what is kept with no outline chosen stands there), and an outline without a name goes by its first words, as its tab does. */
  called(to: string): string { const day = to[0] === 'd' ? to.slice(2) : ''; return isDay(day) ? LATER : this.name(to) || (to[0] === 'l' ? cut(this.store.page(to).map(({ line }) => squash(this.plain(line.words))).find(Boolean) ?? '', 40) || 'New outline' : ''); }
  plain(words: string): string { return plain(words, (to) => (to[0] === 'n' ? '' : this.name(to))); }

  library(name: string): Place | null {
    const want = squash(name).replace(/^#/, '').toLowerCase();
    for (const l of this.store.libraries.values()) if (!l.gone && l.name.toLowerCase() === want) return l;
    return null;
  }
  /** `found`: it is called after a folder, which another computer may find as well; since then. `id`: what it is to be called by, said by another app, which has it already; what is known of it elsewhere is the later. */
  newLibrary(name: string, found = 0, id = ''): Place {
    const had = this.library(name);
    if (had) return had;
    const theirs = id ? 1 : found;
    id ||= found ? this.idFor(name) : newId();
    const last = [...this.store.libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null);
    this.store.change([['place', id, { name: squash(name).replace(/^#/, ''), pos: between(last, null), made: found || Date.now() }]], '', theirs);
    return this.store.libraries.get(id)!;
  }

  /** What an outline that is made of a file or a folder is called by: the same on every computer. */
  idFor(name: string): string { let id = bornAs(`outline ${name.normalize('NFC').toLowerCase()}`); while (this.store.libraries.has(id)) id = bornAs(id); return id; }

  /** A page by any of its names: d:…, l:…, t:…, "today" or "Saved for later" (the same: the day's page), a date, or a library's name, which is made if it is new. */
  where(to: string | undefined, make = true): string | null {
    const s = squash(to ?? '');
    if (!s || /^today$/i.test(s) || isLater(s)) return `d:${dayOf(Date.now())}`;
    if (isPage(s)) return s[0] === 'd' || s === 'edge' || (/^[lo]/.test(s) ? this.store.libraries.has(s.slice(2)) : this.store.things.has(s.slice(2))) ? s : null;
    if (isDay(s)) return `d:${s}`;
    if (/^n:/.test(s)) return this.store.lines.get(s.slice(2))?.page ?? null;
    if (this.store.libraries.has(s)) return `l:${s}`;
    const lib = this.library(s) ?? (make ? this.newLibrary(s) : null);
    return lib && `l:${lib.id}`;
  }

  // putting something in ----------------------------------------------------------------------------------------------

  /** Put something where it was sent, at the end of its page or under a line of it. */
  async put(p: Put): Promise<{ line: string; thing: string; page: string; undo: string[]; /** The last line that is not under another of them. */ last: string }> {
    const s = this.store, line0 = p.to?.startsWith('n:') ? p.to.slice(2) : '', named = p.to && !line0 ? this.where(p.to) : null, parent = s.lines.get(line0 || this.over(named ?? '', p.under ?? ''));
    const page = parent && !parent.gone ? parent.page : named ?? this.where(p.to) ?? `d:${dayOf(Date.now())}`, up = parent && !parent.gone ? parent.id : '';
    const line = p.id ?? newId();
    const had = s.lines.get(line), back = !!p.again && !!had?.gone;
    if (had && !back) return { line, thing: had.things[0] ?? '', page, undo: [], last: line };
    // Text by itself is read for its lines and for the signs before them. Said of a thing, or sent as one line, it is only words.
    const text = p.text?.trim() ?? '', alone = !p.one && !p.file && !p.data && !p.quote && !p.url, reads = !!(p.md || p.html || p.rtf) || ((alone || p.lines) && (text.includes('\n') || SIGNED.test(text)));
    let all: Piece[] = reads ? await this.alive(pieces({ md: p.md, html: p.html, rtf: p.rtf, text }), p) : text ? [{ words: this.words(text), look: '', depth: 0 }] : [];
    const thing = await this.takeIn(p);
    if (!thing && !all.some((x) => x.words || x.things?.length || x.look)) throw new Error('nothing to put');
    // What is said about a thing stands with it: the first words on its line, and what goes on after them under it.
    if (thing) { const first = all[0] && !all[0].look && !all[0].things?.length ? all[0] : undefined; all = [{ words: first?.words ?? '', look: '', depth: 0, things: [thing] }, ...all.slice(first ? 1 : 0).map((x) => ({ ...x, depth: x.depth + 1 }))]; }
    const lies = p.pencil && s.lines.get(p.pencil.line), on = !up && !!lies && !lies.gone && lies.page === page, where: Where & { size?: number } = up ? under(s, up) : on ? by(s, lies!.id, !p.pencil!.before, p.pencil!.depth) : { page };
    const made = clamp(p.at ?? Date.now(), 0, Date.now()), spot: Spot | null = p.quote ? null : p.spot ?? (p.t !== undefined && thing ? { t: p.t, ...(p.end !== undefined ? { end: p.end } : {}) } : null);
    const { ops, made: tops } = laid(s, spot ? all : joined(s, fitted(all, where.size ?? 0), where, !!up || on), where, made, (n) => (!n ? line : p.id ? idOf(`${p.id} ${n}`) : newId()));
    if (spot) ops[0] = ['line', line, { ...ops[0][2] as Fields<'line'>, at: spot }];
    if (back) { for (const [, , f] of ops) f.gone = 0; if (s.things.get(thing)?.gone) ops.unshift(['thing', thing, { gone: 0 }]); }
    s.change(ops, '', p.then && !back ? made : 0);
    return { line, thing, page, undo: ops.flatMap(([kind, id]) => (kind === 'line' ? [id] : [])), last: tops.at(-1)! };
  }

  /** The line someone means: by its name here, or a heading of that page by its words. Without a page, by its name alone. */
  private over(page: string, said: string): string {
    const l = this.store.lines.get(said.replace(/^n:/, '')), want = squash(said).toLowerCase();
    return l && (!page || l.page === page) ? l.id : page && want ? this.heads(page).find((h) => h.text.toLowerCase() === want)?.id ?? '' : '';
  }

  /** An outline of its own, from words however they came. */
  async outline(p: Put): Promise<{ page: string; name: string }> {
    const { name, lines } = outlineOf(pieces({ md: p.md, html: p.html, rtf: p.rtf, text: p.text }), squash(p.to ?? p.title ?? '')), { id, ops } = outlined(this.store, await this.alive(lines, p), name);
    this.store.change(ops);
    return { page: `l:${id}`, name };
  }
  /** Pieces with their pictures and tables made into things, and the names of libraries in them (#so, [[so]]) into places. */
  private async alive(all: Piece[], from: Put): Promise<Piece[]> {
    return Promise.all(all.map(async ({ pictures, table, title: _, ...p }) => {
      const things = [...p.things ?? [], ...(table ? [this.piece(table.map((r) => r.join('\t').replace(/\n/g, ' ')).join('\n'), from.from ?? {}, from.via, {}, undefined, 'table')] : [])];
      for (const src of pictures ?? []) { const id = await this.picture(src, from).catch(() => ''); if (id) things.push(id); }
      return { ...p, words: this.named(p.words), ...(things.length ? { things } : {}) };
    }));
  }
  private async picture(src: string, from: Put): Promise<string> {
    const data = /^data:(image\/[\w+.-]+);base64,/i.exec(src);
    return data ? this.taker.bytes(Buffer.from(src.slice(data[0].length), 'base64'), '', data[1], { ...(from.via ? { via: from.via } : {}), ...(from.from?.url ? { url: from.from.url } : {}) }) : this.taker.url(from.from?.url ?? src, { src, kind: 'picture' });
  }
  private named(words: string): string {
    if (!words.includes('\\[\\[')) return words;
    return write(runsOf(words).flatMap((r) => { if (r.to || r.c || r.href) return [r]; return r.text.split(/(\[\[[^\]\n]{1,200}\]\])/).map((t) => { const l = /^\[\[(.+)\]\]$/.exec(t), lib = l && this.library(l[1]); return lib ? { ...r, text: '', to: `l:${lib.id}` } : { ...r, text: t }; }); }));
  }

  /** The thing that was sent, if it is one: a file, an address, words taken from somewhere. */
  private async takeIn(p: Put): Promise<string> {
    const hint: Hint = { ...(p.title || (p.file && p.title !== undefined) ? { title: p.title } : {}), ...(p.what ? { kind: p.what } : {}), ...(p.by ? { by: p.by } : {}), ...(p.via ? { via: p.via } : {}), ...(p.src ? { src: p.src } : {}), ...(p.about ? { about: p.about } : {}), ...(p.at ? { made: p.at } : {}) };
    const id = p.id && idOf(`${p.id} thing`);
    if (p.file) return this.taker.file(p.file, { ...hint, ...(p.from?.url || p.url ? { url: p.from?.url ?? p.url, site: siteOf(p.from?.url ?? p.url!) } : {}) }, p.move, id);
    const data = p.data ? Buffer.from(p.data, 'base64') : null, on = p.from?.url ?? p.url;
    if (data && (!p.url || p.what === 'picture')) return this.taker.bytes(data, p.name ?? '', p.kind ?? '', { ...hint, ...(on ? { url: on, site: siteOf(on) } : {}) });
    if (p.quote) {
      const made = this.piece(p.quote, p.from ?? (p.url ? { url: p.url, title: p.title } : {}), p.via, p.spot, undefined, undefined, id || newId(), p.quiet, { md: p.quoteMd, turns: p.turns });
      this.marks(made, p);
      return made;
    }
    const made = p.url ? this.taker.url(p.url, p.src && p.src !== p.url ? { ...hint, src: p.src } : hint, undefined, id, p.quiet) : '';
    if (made && (p.picture || data)) await this.taker.wear(made, data ?? p.picture!).catch(() => {});
    return made;
  }

  /** How words were marked where they were taken from: in which colour, and what that says there. */
  marks(id: string, { tint, about }: { tint?: string; about?: string }): void { if (tint || about) this.store.change([['thing', id, { ...(tint ? { tint: [tint] } : {}), ...(about ? { about } : {}) }]]); }
  /** Words taken from a page, or part of a picture or a film, joined to what they were taken from. `code`: they are code, in that language. */
  piece(words: string, from: { url?: string; title?: string; by?: string; of?: string }, via = '', spot: Spot = {}, code?: string, mime = code === undefined ? '' : `code/${code.replace(/[^\w+#-]/g, '').slice(0, 30)}`, id = newId(), quiet = false, as: { md?: string; turns?: Turn[] } = {}): string {
    const how = { ...(as.md?.trim() ? { md: as.md } : {}), ...(as.turns?.length ? { turns: as.turns } : {}) };
    const of = from.of ?? (from.url ? this.taker.url(from.url, { ...(from.title ? { title: from.title } : {}), ...(from.by ? { by: from.by } : {}) }, undefined, idOf(`${id} page`), quiet) : ''), src = this.store.things.get(of);
    // From the hub's own page: it is of the document that is shown there, under the heading its address names.
    const at = this.taker.at(from.url ?? ''), beside = at !== (from.url ?? '') ? hubAt(at) : null;
    if (beside) { from = { ...from, url: hubTo(beside.path), title: src?.title }; if (beside.slug) spot = { slug: beside.slug, ...spot }; }
    for (const p of of ? this.store.pieces.get(of) ?? [] : []) { const t = this.store.things.get(p)!; if (!t.gone && t.words === words && JSON.stringify(t.spot?.t) === JSON.stringify(spot.t)) { if (!t.md && !t.turns.length && Object.keys(how).length) this.store.change([['thing', t.id, how]]); return t.id; } }
    this.store.change([['thing', id, { kind: 'piece', of, words, spot: { exact: cut(words, 4000), ...spot }, title: from.title ?? src?.title ?? '', url: from.url ?? src?.url ?? '', site: src?.site || siteOf(from.url ?? ''), by: from.by ?? src?.by ?? '', via, ...(mime ? { mime } : {}), ...how, made: Date.now() }]]);
    return id;
  }

  /** Words another app sent, with the signs people type: **bold**, [a link](…), #an outline, [[an outline]], [[a day]], [[an address of ours]]. */
  words(text: string): string {
    return fromMarkdown(text.trim(), (name) => { const l = this.library(name), of = { l: this.store.libraries, t: this.store.things, n: this.store.lines }[name[1] === ':' ? name[0] : '']; return l ? `l:${l.id}` : isDay(name) ? `d:${name}` : of?.get(name.slice(2))?.gone === 0 || /^d:/.test(name) && isPage(name) ? name : null; }, true) || typed(text.trim());
  }
  /** What a line says, for another app: as Markdown, that `words` makes the same of again. */
  marked(words: string): string { return toMarkdown(words, (to) => ({ name: `[[${/^[dl]/.test(to) && this.name(to) ? this.name(to) : to}]]` })); }

  /** Where something can be sent: “Saved for later” first, always (the day's page, for what has no outline chosen), then every outline, the one worked on last first; each with its headings. */
  menu(): Offer[] {
    const day = `d:${dayOf(Date.now())}`, out = [...this.store.libraries.values()].filter((l) => !l.gone).map((l): Offer => ({ id: `l:${l.id}`, title: this.called(`l:${l.id}`), hue: hueOf(l), at: Math.max(l.made, this.worked(`l:${l.id}`)), heads: this.heads(`l:${l.id}`) })).sort((a, b) => b.at - a.at);
    return [{ id: day, title: LATER, later: true, at: Math.max(this.worked(day), out[0]?.at ?? 0) || Date.now(), heads: this.heads(day) }, ...out];
  }
  /** The same, with the headings of very many outlines read a few at a time, so that nothing waits for them. */
  async offers(on = (): boolean => true): Promise<Offer[]> {
    for (let t = performance.now(), all = [...this.store.libraries.values()], i = 0; i < all.length; i++) { if (!all[i].gone) this.heads(`l:${all[i].id}`); if (performance.now() - t > 6) { await new Promise((r) => setImmediate(r)); if (!on()) return []; t = performance.now(); } }
    return this.menu();
  }
  // When each page was worked on last, and its headings: found out once, and again where something changes.
  private times = new Map<string, number>();
  private heading = new Map<string, Offer['heads']>();
  private worked(page: string): number {
    let at = this.times.get(page);
    if (at === undefined) { at = 0; for (const n of this.store.pages.get(page) ?? []) at = Math.max(at, this.store.when('line', n)); this.times.set(page, at); }
    return at;
  }
  heads(page: string): Offer['heads'] {
    let all = this.heading.get(page);
    if (!all) {
      const s = this.store, any = [...s.pages.get(page) ?? []].some((n) => rank(s.lines.get(n)!.look));
      this.heading.set(page, all = !any ? [] : s.page(page).filter(({ line }) => rank(line.look) && line.words).slice(0, 200).map(({ line }) => ({ id: line.id, text: cut(this.plain(line.words), 120), depth: rank(line.look) - 1 })));
    }
    return all;
  }
  private turned({ rows, left }: Change): void {
    if (!this.heading.size && !this.times.size) return;
    const s = this.store, again = (page: string): void => { this.heading.delete(page); };
    left.forEach(again);
    for (const [stamp, kind, id, f] of rows) {
      if (kind === 'line') { const { page } = s.lines.get(id)!, at = this.times.get(page); if (at !== undefined) this.times.set(page, Math.max(at, stampTime(stamp))); again(page); for (const l of s.twins.has(id) ? s.family(id) : []) again(l.page); }
      // A heading that names an outline or a thing says what that is called.
      else if (f.name !== undefined || f.title !== undefined) for (const n of s.uses.get(`${kind === 'thing' ? 't' : 'l'}:${id}`) ?? []) again(s.lines.get(n)!.page);
    }
  }

  // finding -----------------------------------------------------------------------------------------------------------

  /**
   * The words of everything are put in order after the page is there, a few thousandths of a second at a time; the rest of
   * it at once when something is looked for before that is done.
   */
  get finder(): Finder { if (this.left) { while (!this.left.next().done); this.readied(); } return this.finds; }
  /** When all of it can be found: what nobody is waiting for is asked then, and holds nothing up. */
  ready(): Promise<void> { return this.left ? new Promise((done) => { this.when.push(done); this.soon?.ref(); }) : Promise.resolve(); }
  private readied(): void { this.left = null; for (const f of this.when.splice(0)) f(); }
  private *indexing(): Generator<void, void> {
    for (const [kind, map] of [['place', this.store.libraries], ['thing', this.store.things], ['line', this.store.lines]] as const) for (const id of [...map.keys()]) { this.index(kind, id, true); yield; }
  }
  private goOn(): void {
    for (const t = performance.now(); this.left && performance.now() - t < 5;) for (let n = 0; n < 32; n++) if (this.left.next().done) { this.readied(); break; }
    this.soon = this.left && setTimeout(() => this.goOn(), 2);
    if (!this.when.length) this.soon?.unref();
  }
  private index(kind: Row[1], id: string, first = false): void {
    const key = `${kind === 'line' ? 'n' : kind === 'thing' ? 't' : 'l'}:${id}`;
    // What was changed before its turn came is there already.
    if (first && this.finds.has(key)) return;
    let e: Entry | null = null;
    if (kind === 'line') { const l = this.store.lines.get(id)!; if (!l.gone && l.page && l.words) e = { key, sort: 'line', at: l.made, text: [[this.plain(l.words), /^h/.test(l.look) ? 2 : 1]] }; }
    else if (kind === 'thing') { const t = this.store.things.get(id)!; if (ofHub(t)) this.docs.add(id); else this.docs.delete(id); if (!t.gone) e = { key, sort: t.kind, at: t.made, text: [[t.title, 3], [t.by, 2], [t.site, 1], [t.about, 1], [t.words, 1], [this.texts.get(id) ?? '', .5]], tint: t.tint, site: `${t.site} ${siteOf(t.url)}`, by: t.by }; }
    else { const l = this.store.libraries.get(id)!; if (!l.gone) e = { key, sort: 'library', at: l.made, text: [[l.name, 4]] }; }
    if (e) this.finds.put(e); else this.finds.drop(key);
  }
  /** What a page or document says, read by the window, so that it is found by any of its words. */
  says(id: string, text: string): void { if (this.store.things.has(id)) { this.texts.set(id, cut(text, 120_000)); this.index('thing', id); } }

  /** `all`: the hub's documents as well. */
  async find(q: string, n = 60, all = true): Promise<{ hits: Found[]; when: string }> {
    const a = asked(q, (name) => (this.library(name) ?? this.store.libraries.get(name))?.id ?? null), within = a.library ? this.inLibrary(a.library) : undefined, { shut } = this, only = shut.size ? (key: string): boolean => !shut.has(key.slice(2)) && (within?.(key) ?? true) : within, had = new Set<string>();
    // A line that stands in several places is found once. An outline asked for by its name alone is the pieces in it.
    const once = (x: Hit): boolean => { if (x.key[0] !== 'n') return true; const l = this.store.says(x.key.slice(2)); if (had.has(l)) return false; had.add(l); return !!(a.words.length || a.exact.length || a.sorts || !a.library); };
    const own: Found[] = this.finder.find(a, { only }).filter((x) => once(x) && (x.key !== `l:${a.library}` || !!a.words.length)).slice(0, n), more: Found[] = all && !a.library ? await this.hub.find(q).catch(() => []) : [];
    // A document of the hub's that is a thing here as well is found once, at what was asked for in it.
    const at = new Set(more.map((x) => whereIs(x.key).path)), twice = (key: string): boolean => { const t = key[0] === 't' && this.store.things.get(key.slice(2)); return !!t && theirs(t) && at.has(hubAt(t.url)!.path); };
    return { hits: [...(at.size ? own.filter((x) => !twice(x.key)) : own), ...more].sort((x, y) => (a.words.length || a.exact.length || a.colour ? y.score - x.score : y.at - x.at)).slice(0, n), when: a.when?.said ?? '' };
  }
  private inLibrary(id: string): (key: string) => boolean {
    const keys = new Set([`l:${id}`]);
    for (const n of [...this.store.pages.get(`l:${id}`) ?? [], ...this.store.pages.get(`o:${id}`) ?? [], ...this.store.uses.get(`l:${id}`) ?? []]) { const l = this.store.line(n)!; if (l.gone) continue; keys.add(`n:${n}`); if (/^[lo]:/.test(l.page) && l.page.slice(2) === id) { for (const t of l.things) keys.add(`t:${t}`); keys.add(itemOf(this.store, l.words)); } }
    return (key) => keys.has(key);
  }
  /** What was kept before on the same thing as these words. */
  near(text: string, not: string[]): Hit[] {
    const out = new Set([...not, ...[...this.shut].map((id) => `t:${id}`)]);
    return this.finder.near(text, { not: (key) => out.has(key), n: 6 });
  }

  /** The lines that say the name of an outline without meaning it yet, the latest first. */
  unsaid(page: string, most = 200): string[] {
    const name = page[0] === 'l' ? this.store.libraries.get(page.slice(2))?.name ?? '' : '', out = new Set<string>();
    if (!sayable(name)) return [];
    for (const { key } of this.finder.find({ words: [], exact: [squash(flat(name))], sorts: ['line'], when: null, colour: '', site: '', library: '', last: '' })) {
      const id = this.store.says(key.slice(2)), l = this.store.line(id);
      if (l && !l.gone && l.page && !['edge', page, `o:${page.slice(2)}`].includes(l.page) && !/^code|^hr/.test(l.look) && !l.words.includes(`[[${page}]]`) && says(l.words, name)) out.add(id);
    }
    return [...out].map((id) => this.store.lines.get(id)!).sort((a, b) => b.made - a.made).slice(0, most).map((l) => l.id);
  }

  /** From now on, what other apps and other computers write is here a moment later. */
  /**
   * An outline that is called “Saved for later” was made by an extension that sent there by that name before Outline knew
   * the name: its lines go to the days they were made on, where what has no outline stands, and the outline is put away.
   */
  settle(): void {
    const s = this.store;
    for (const l of [...s.libraries.values()]) {
      if (l.gone || !isLater(l.name)) continue;
      for (const { line, depth } of s.page(`l:${l.id}`)) if (!depth) s.change(moved(s, [line.id], atEnd(s, `d:${dayAt(line.made || l.made)}`)));
      s.change([['place', l.id, { gone: Date.now() }]]);
    }
  }
  follow(): this { this.store.follow(); this.settle(); this.both.start(); this.pages.start(); this.in.start(); this.hub.start(); this.sent.start(); this.swept = setTimeout(() => void this.taker.sweep().catch(() => {}), 4000); this.swept.unref?.(); return this; }
  private swept: ReturnType<typeof setTimeout> | null = null;
  close(): void { for (const f of this.closing.splice(0)) f(); if (this.soon) clearTimeout(this.soon); if (this.swept) clearTimeout(this.swept); this.readied(); this.both.stop(); this.hub.stop(); this.in.stop(); this.sent.stop(); this.pages.stop(); this.store.close(); }
}
/** Where something can be sent: a page, what it is called, when it was worked on last, and its headings. */
export interface Offer { /** Its colour, as an angle; none for a day. */ hue?: number; /** It is “Saved for later”: the place for what has no outline chosen. */ later?: true; id: string; title: string; at: number; heads: { id: string; text: string; depth: number }[] }
/** What another app put on a page, and who. */
export interface Came { page: string; lines: string[]; via: string }
/** What a document that is locked in the hub is called here. */
export const LOCKED = 'Locked in the hub';
/** Something found. What is not ours to look up (a document of the hub's) comes with its title, the part of it, and the words around. */
export interface Found extends Hit { title?: string; part?: string; text?: string }

