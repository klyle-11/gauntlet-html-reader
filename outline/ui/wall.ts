// The Library: everything that was kept, as it looks, in rows that fill the width. Over it, its name and how much there
// is, a field to search all of it, and the ways to group it, each by its word. Then the outlines, each a row; “Saved for
// later”, which is what was kept with no outline chosen (sent, dropped, added: it stands on the day it came, or nowhere),
// grouped the same way; and the items that are in outlines, on shelves by the day they were kept, or by where they are
// from, what they are, or the outlines they stand in. A thing is in one of the two, never in both. By date, each day also says which outlines were made and which were changed on it
// (core/active.ts). Typing narrows it, in the words one would say: "blue films last march". A piece let go on an outline's
// shelf is in that outline. Only what is in view is drawn, so ten thousand things are as quick as ten.
import { byDay } from '../core/active.ts';
import { cut, dayAt, dayOf, hubAt, hubTo, idOf, LATER, MONTHS, squash } from '../core/bits.ts';
import { itemOf } from '../core/item.ts';
import { canonical, type Thing } from '../core/model.ts';
import type { Found } from '../core/outline.ts';
import { atEnd, moved, without } from '../core/place.ts';
import { dayTitle, shelves, type By, type Shelf } from '../core/shelves.ts';
import { clearMarks, pickUp, showMark, takeIn, takes, takeUrl, toLibrary, type Carry } from './drag.ts';
import { clock, cmd, elsewhere, h, ink, spread } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { fresh, into } from './put.ts';
import { justify } from '../core/size.ts';
import { ask } from './whither.ts';
import { copier, draw, nameOf, placeName, ratio, smallOf, tiny, wordsOf } from './things.ts';

interface Tile { key: string; shape: number; at: number; make: () => HTMLElement }
/** A row of words in a group: an outline, or what was done to one on a day. Pressed, it opens `to`. */
interface Row { to: string; verb: string; name: string; says: string; hue?: number }
/**
 * A shelf as it is laid out: where it begins and ends, and what is on it. Over its tiles it may have a heading (`label`,
 * with how many, and a button), rows of words, and a sentence that says what to do (`hint`). `top`: where its tiles' own
 * name begins.
 */
interface Group extends Shelf { tiles: Tile[]; y: number; top: number; end: number; more: number; label?: string; n?: string; act?: [string, () => void]; moves?: boolean; rows: Row[]; some?: number; hint?: string }
interface Laid { x: number; y: number; w: number; h: number; t: Tile; g: Group }
const GAP = 8, HEAD = 34, LABEL = 46, ROW = 34, CELL = 250, FEW = 3;
const WAYS: [By, string, string][] = [['time', 'Date', 'By the day it was added, with what was done to each outline that day'], ['source', 'Source', 'By where it is from'], ['kind', 'Kind', 'By what it is'], ['outline', 'Outline', 'By the outline it is in']];
/** Every Library there is in this window: all of them are grouped by date when the date at the edge is pressed. */
const walls = new Set<Wall>();
/** Group them all this way, from now on. */
export function groupWalls(by: By): void { localStorage.setItem('wall by', by); for (const w of walls) w.groupBy(by); }
/** An item asked for more from its source ('wall to', kept where every window reads it): each Library that is in sight goes to that shelf. */
export function seekWalls(): void { for (const w of walls) w.seek(); }
/** Each Library that is in sight goes to “Saved for later”. */
let toLater = 0;
export function laterWalls(): void { toLater = Date.now(); for (const w of walls) w.later(); }
const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export class Wall {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private host: Host;
  private room = h('div.room');
  private tiles: Tile[] = [];
  private groups: Group[] = [];
  private laid: Laid[] = [];
  /** How everything is looked at, kept from one time to the next; and how what was asked for is: best first, until one says. */
  private usual = (localStorage.getItem('wall by') ?? 'time') as By;
  private asked: By | '' = '';
  /** Shelves opened, or, where all are open, put away. */
  private turned = new Set<string>();
  private count = ink();
  /** How much there is, beside the name. */
  private total = h('span.libtotal', null, ink());
  private kept = h('p.libsaved');
  private stale = false;
  /** What can be done that goes by the words asked for, and an outline that would be called so. */
  private does = h('div.does', { hidden: true });
  private first: (() => void) | null = null;
  private ways = h('div.sorts', { role: 'group', 'aria-label': 'Group by' }, h('span.groupby', null, ink('Group by')), WAYS.map(([by, name, tip]) => h('button', { 'data-by': by, title: tip, onclick: () => this.turnTo(by) }, ink(name))), this.count);
  private shown = new Map<number, HTMLElement>();
  private tall = Number(localStorage.getItem('wall') ?? 190);
  private picked = new Set<string>();
  private turn = 0;
  private wait = 0;
  private off: (() => void)[] = [];
  /** Put what is chosen on the page that was being written, instead of opening it. */
  onPut: ((keys: string[]) => void) | null = null;

  constructor(host: Host, q = '') {
    this.host = host;
    this.input = h('input.ask', { type: 'text', value: q, spellcheck: false, autocomplete: 'off', 'aria-label': 'Search everything', placeholder: 'Search everything', title: 'A word, a colour, “last march”, #an outline' });
    this.head = h('div.asking', null, h('div.libhead', null, h('h1.libname', null, ink('Library')), this.total, this.kept), this.input, this.ways, this.does);
    this.el = h('div.wall', { tabindex: '-1' }, this.head, this.room);
    walls.add(this);
    this.input.addEventListener('input', () => { clearTimeout(this.wait); this.wait = window.setTimeout(() => void this.look(), 25); });
    this.el.addEventListener('scroll', () => this.paint(), { passive: true });
    this.el.addEventListener('keydown', (e) => this.key(e));
    // Pinched, or scrolled with the key held: one large or a thousand small.
    this.el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(spread(e), e.clientY); }, { passive: false });
    this.room.addEventListener('click', (e) => this.click(e));
    // Two rapid presses on an item: a viewer for it, beside it, with the others as they are shown here a step away.
    this.room.addEventListener('dblclick', (e) => { const t = elsewhere(e.target, '[data-key]'); if (!t || e.shiftKey || cmd(e)) return; e.preventDefault(); if (t.dataset.key![0] === 't' && host.view) this.view(t.dataset.key!.slice(2), t); else host.go(t.dataset.key!); });
    this.room.addEventListener('dragstart', (e) => { const g = this.groups[Number(elsewhere(e.target, '[data-shelf]')?.dataset.shelf ?? -1)]; if (g) { e.stopPropagation(); pickUp(e, g.place ? { lines: [], things: [], place: g.place } : this.carried(g.keys)); return; } const key = elsewhere(e.target, '[data-key]')?.dataset.key; if (!key) return; this.from = this.shelfAt(e.clientY); const all = this.picked.has(key) ? [...this.picked] : [key]; e.stopPropagation(); pickUp(e, { ...this.carried(all), ...(key[0] === 'l' ? { place: key } : {}) }); });
    // One of the hub's is a thing here from when it is pressed on: it can be carried off at once.
    this.room.addEventListener('pointerdown', (e) => { const key = elsewhere(e.target, '[data-key]')?.dataset.key; if (key?.[0] === 'h' && !e.button) asThing(key); });
    this.el.addEventListener('pointerdown', (e) => this.lasso(e));
    takes(this.el, (c, e) => this.dropped(c, e), (e) => this.over(e));
    // Shown again after it was behind another tab: what changed meanwhile is looked at now.
    const size = new ResizeObserver(() => { if (this.stale && this.el.offsetParent) { this.stale = false; void this.look(true); } else this.lay(); });
    size.observe(this.el); size.observe(this.head);
    this.off.push(() => size.disconnect(), mem.on((rows) => {
      let any = false;
      // An outline's row says its name, how many lines it has and when it was changed last; a day, which outlines were.
      for (const [, kind, id, f] of rows) if (kind === 'thing') { this.changed.add(`t:${id}`); any = true; } else if (kind === 'place' || f.things !== undefined || f.page !== undefined || f.gone !== undefined || f.words !== undefined) any = true;
      if (any) this.soon();
    }), mem.onSaid((said) => { if (said.found && this.input.value.trim()) this.soon(); }));
    const asked = (e: StorageEvent): void => { if (e.key === 'wall to' && e.newValue) this.seek(); };
    addEventListener('storage', asked); this.off.push(() => removeEventListener('storage', asked));
    void this.look();
  }
  /** By source, at the shelf of one source, which is opened: asked for from an item ("More from …"). What is searched for stays, grouped the same way. */
  seek(): void {
    const to = localStorage.getItem('wall to');
    if (!to || !this.el.isConnected) return;
    this.usual = 'source'; if (this.input.value.trim()) this.asked = 'source';
    this.shelve();
    const at = (): Group | undefined => this.groups.find((x) => x.key === to) ?? this.groups.find((x) => x.key === `later:${to}`) ?? this.groups.find((x) => x.key === ':else' && x.tiles.some((t) => mem.things.get(t.key.slice(2))?.site === to)), g = at();
    // Not there yet: what was asked for is still being looked for, and comes here again.
    if (!g) { this.lay(); return; }
    localStorage.removeItem('wall to');
    this.turned.clear(); if (!this.open(g)) this.turned.add(g.key);
    this.lay();
    this.el.scrollTop = Math.max(0, at()!.top - 6); this.paint();
    this.el.dataset.sought = g.key; setTimeout(() => { if (this.el.dataset.sought === g.key) delete this.el.dataset.sought; }, 1600);
  }
  private head: HTMLElement;
  close(): void { clearTimeout(this.again); walls.delete(this); for (const f of this.off) f(); this.el.remove(); }

  /** Things that changed since they were drawn. Nothing is moved from under what is being carried: it waits until that is let go. */
  private changed = new Set<string>();
  private again = 0;
  private soon(): void { this.again ||= window.setTimeout(() => { this.again = 0; if (mem.carry) this.soon(); else if (!this.el.offsetParent) this.stale = true; else void this.look(true); }, 120); }
  async look(quiet = false): Promise<void> {
    const q = this.input.value, turn = ++this.turn;
    let tiles: Tile[];
    if (!q.trim()) this.asked = '';
    this.offer(q);
    if (/^\s*[>?/]/.test(q)) tiles = []; else if (!q.trim()) tiles = [...mem.things.values()].filter((t) => !t.gone && this.worth(t)).sort((a, b) => b.made - a.made).map((t) => this.thing(t));
    else {
      const { hits, when } = await (await fetch(`/api/find?n=600&q=${encodeURIComponent(q)}`)).json() as { hits: Found[]; when: string };
      if (turn !== this.turn) return;
      this.el.dataset.when = when;
      tiles = hits.flatMap((x) => { const id = x.key.slice(2), t = x.key[0] === 't' ? mem.things.get(id) : undefined; return t ? (t.gone ? [] : [this.thing(t)]) : x.key[0] === 'n' ? this.line(id, q) : x.key[0] === 'l' ? this.library(id) : [this.other(x, q)]; });
    }
    const print = (): string => this.groups.map((g) => `${g.key}:${g.name}:${g.label ?? ''}${g.n ?? ''}${g.hint ?? ''}:${g.rows.map((r) => r.to + r.verb + r.name + r.says).join()}:${g.tiles.map((t) => t.key + t.shape.toFixed(2)).join()}`).join('|'), had = this.groups, was = quiet ? print() : '', { changed } = this;
    this.changed = new Set();
    this.tiles = [...new Map(tiles.map((t) => [t.key, t])).values()];
    this.shelve();
    // All of it is where it was: only what looks different now is drawn again.
    if (quiet && print() === was) { this.groups = had; for (const [i, el] of this.shown) if (changed.has(this.laid[i].t.key)) { const now = this.tile(i); el.replaceWith(now); this.shown.set(i, now); } return; }
    this.count.textContent = q.trim() && !/^\s*[>?/]/.test(q) ? (tiles.length ? `${tiles.length} found` : 'Nothing found') : '';
    this.said();
    if (!quiet) { this.el.scrollTop = 0; this.turned.clear(); }
    this.lay();
    this.seek();
    if (Date.now() - toLater < 2500) this.later();
  }
  /** Asked with “>” first, it is only what can be done: all of it, until some words say which. */
  private offer(q: string): void {
    const only = /^\s*[>?/]/.test(q), words = squash(q.replace(/^\s*[>?/]/, '')), all = this.host.can?.(only && !words ? '>' : words) ?? [], some = q.trim() ? all.slice(0, only ? 40 : 5) : [], name = words.replace(/^#/, ''), own = !only && name.length > 1 && !/^[#"“]|\s(in|by|from|last)\s/.test(q) && ![...mem.libraries.values()].some((l) => !l.gone && l.name.toLowerCase() === name.toLowerCase());
    this.first = some.length ? some[0].go : own ? () => this.host.begin?.(name) : null;
    this.does.hidden = !some.length && !own;
    this.does.classList.toggle('only', only);
    this.does.replaceChildren(...some.map((c) => h('button', { onclick: () => c.go() }, ink(c.name), c.keys || (only && c.sign) ? h('kbd', null, ink(c.keys ?? c.sign!)) : null)), ...(own && this.host.begin ? [h('button.new', { onclick: () => this.host.begin!(name) }, ink('+ an outline called ', h('b', null, name)))] : []));
  }
  private get by(): By | '' { return this.input.value.trim() ? this.asked : this.usual; }
  /** Looked at another way. What was asked for goes back to the best first when its way is pressed again. */
  private turnTo(by: By): void {
    if (this.input.value.trim()) this.asked = this.asked === by ? '' : by; else { this.usual = by; localStorage.setItem('wall by', by); }
    this.turned.clear(); this.el.scrollTop = 0;
    this.shelve(); this.lay();
  }
  /** All of it, grouped that way: what was searched for is put away. */
  groupBy(by: By): void {
    this.usual = by;
    if (this.input.value) { this.input.value = ''; void this.look(); return; }
    this.turned.clear(); this.el.scrollTop = 0;
    this.shelve(); this.lay();
  }
  /** Beside its name: how much there is, and where it is saved. */
  private said(): void {
    const things = this.counted, libs = [...mem.libraries.values()].filter((l) => !l.gone).length;
    this.total.firstElementChild!.textContent = `${many(things, 'item')} · ${many(libs, 'outline')}`;
    const home = mem.home.replace(/^(\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/, '~');
    if (this.kept.dataset.home !== home) { this.kept.dataset.home = home; this.kept.replaceChildren(...(home ? [h('span', { title: mem.home }, ink(`Saved in ${home.length > 44 ? `…${home.slice(-42)}` : home}`))] : []), h('button.liblink', { title: 'Settings: Storage & sync', onclick: () => this.host.go('where', 'here') }, ink('Storage & sync'))); }
  }
  private shelve(): void {
    const { by } = this, asked = !!this.input.value.trim(), tiles = new Map(this.tiles.map((t) => [t.key, t])), group = (s: Shelf, of = tiles): Group => ({ ...s, tiles: s.keys.flatMap((k) => of.get(k) ?? []), rows: [], y: 0, top: 0, end: 0, more: 0 });
    // Saved for later: what was kept with no outline chosen. It is there, and not among the items as well.
    const late = new Map((asked ? [] : this.saved()).map((t) => [t.key, t])), rest = [...tiles.keys()].filter((k) => !late.has(k) && (asked || k[0] !== 't' || !this.sourceOnly(k.slice(2)) || this.filed(k.slice(2))));
    if (asked) this.held = new Map();
    let own = (by ? shelves(mem, rest, by, { asked }) : [{ key: '', name: '', keys: rest }]).map((x) => group(x));
    for (const b of this.ways.querySelectorAll('button')) { const on = b.dataset.by === by; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.shelved = own.filter((g) => g.name).length;
    if (asked) { this.groups = this.tiles.length || /^\s*[>?/]/.test(this.input.value) ? own : [{ ...group({ key: ':nothing', name: '', keys: [] }), hint: `Nothing matches “${cut(this.input.value.trim(), 60)}”. Try fewer words, or press Escape to see everything.` }]; return; }
    // The outlines: every one, the one changed last first.
    const today = dayOf(Date.now()), last = (id: string, made: number): string => { const day = mem.active.of(id).at(-1) ?? '', first = made ? dayAt(made) : ''; return day > first ? day : first; };
    const libs = [...mem.libraries.values()].filter((l) => !l.gone).map((l) => ({ l, at: last(l.id, l.made) })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.l.made - a.l.made));
    const row = (id: string, verb: string, says: string): Row => { const l = mem.libraries.get(id)!; return { to: `l:${id}`, verb, name: placeName(`l:${id}`), says, hue: hueOf(l) }; };
    const outlines: Group = { ...group({ key: ':outlines', name: '', keys: [] }), label: 'Outlines', n: String(libs.length), act: ['New outline', () => this.host.begin?.('')],
      rows: libs.map(({ l, at }) => { const n = mem.pages.get(`l:${l.id}`)?.size ?? 0; return row(l.id, '', `${n ? many(n, 'line') : 'empty'}${at ? ` · edited ${at === today || at === dayOf(Date.now() - 864e5) ? dayTitle(at, today).toLowerCase() : dayTitle(at, today)}` : ''}`); }),
      ...(libs.length ? {} : { hint: 'No outlines yet. Press New outline to start one: a page to write on and to put items in.' }) };
    // By outline, what the shelves call in none is saved for later too.
    const none = by === 'outline' ? own.find((g) => g.key === ':none') : undefined;
    if (none) { own = own.filter((g) => g !== none); for (const t of none.tiles) late.set(t.key, t); }
    // Over all of it, as many as the two parts under it hold together.
    this.counted = new Set([...late.keys(), ...rest]).size;
    const keys = [...late.keys()], parts = by === 'outline' || !by || !keys.length ? [] : shelves(mem, keys, by).map((x) => group({ ...x, key: `later:${x.key}` }, late));
    const saved: Group[] = parts.length ? parts : [group({ key: 'later:', name: '', keys }, late)];
    this.lateShelved = parts.length;
    Object.assign(saved[0], { label: LATER, n: String(keys.length), moves: true, act: ['Add files…', () => this.add()], hint: keys.length ? 'Kept with no outline chosen. Press one to select it, twice to open it. To put it in an outline, select it (Shift and a press for several) and press Move to…, or drag it onto an outline’s name.' : 'Nothing is saved for later. What you send, drop or add with no outline chosen waits here, with where it is from and when it came.' });
    // By date, a day says what was done on it: an outline made, an outline changed. Then what was added that day.
    if (by === 'time') {
      for (const d of byDay(mem, mem.active)) {
        let g = own.find((x) => x.key === d.day);
        if (!g) own.push(g = group({ key: d.day, name: dayTitle(d.day, today), keys: [] }));
        g.rows = [...d.created.map((id) => row(id, 'Created', '')), ...d.edited.map((id) => row(id, 'Edited', ''))];
      }
      own.sort((a, b) => (!a.key ? 1 : !b.key ? -1 : a.key < b.key ? 1 : -1));
      this.shelved = own.length;
    }
    const empty = 'Nothing is in an outline yet. Drag an item onto an outline’s name, or select it and press Move to…', items = { label: by === 'time' ? 'In outlines, and activity by date' : 'In outlines', n: String(rest.length), moves: true };
    if (own.length) Object.assign(own[0], items, own.some((g) => g.tiles.length) || by !== 'time' ? {} : { hint: empty });
    else own = [{ ...group({ key: ':items', name: '', keys: [] }), ...items, hint: empty }];
    this.groups = [outlines, ...saved, ...own];
  }
  /** How many shelves have a name of their own. */
  private shelved = 0;
  /** How many items there are: what is saved for later and what is in outlines. */
  private counted = 0;
  /** How many shelves “Saved for later” has. */
  private lateShelved = 0;
  /** Of what is saved for later, the line of a day that holds it: moved, it goes with what is under it. */
  private held = new Map<string, string>();
  /**
   * What is saved for later, the latest first: what stands on a day's page (caught in another app, or sent, with no outline
   * chosen: words as a line, a thing as itself), and every thing that stands in no outline.
   */
  private saved(): Tile[] {
    const out = new Map<string, Tile>();
    this.held = new Map();
    for (const page of mem.pages.keys()) if (page[0] === 'd') for (const { line: l, depth } of mem.page(page)) {
      if (depth) continue;
      if (l.words) { for (const t of this.line(l.id, '')) out.set(t.key, t); continue; }
      for (const id of l.things) { const t = mem.things.get(id), key = `t:${id}`; if (!t || t.gone || out.has(key) || this.filed(id)) continue; this.held.set(key, l.id); out.set(key, { ...this.thing(t), at: l.made }); }
    }
    for (const t of this.tiles) if (t.key[0] === 't' && !out.has(t.key) && !this.filed(t.key.slice(2)) && !this.sourceOnly(t.key.slice(2))) out.set(t.key, t);
    return [...out.values()].sort((a, b) => b.at - a.at);
  }
  /**
   * A page that is only where a passage is from: nobody put it anywhere, no copy of it was kept, and its passages are
   * there to be seen. Saved for later it is not an item beside them: the passage names it.
   */
  private sourceOnly(id: string): boolean {
    const t = mem.things.get(id);
    return !!t && t.kind === 'page' && !t.file && !(mem.uses.get(`t:${id}`)?.size) && [...mem.pieces.get(id) ?? []].some((p) => !mem.things.get(p)?.gone);
  }
  /** It stands in an outline, or something that was taken from it does. */
  private filed(id: string, n = 0): boolean {
    for (const k of mem.uses.get(`t:${id}`) ?? []) { const l = mem.lines.get(k), lib = l && !l.gone && /^[lo]:/.test(l.page) ? mem.libraries.get(l.page.slice(2)) : undefined; if (lib && !lib.gone) return true; }
    if (n < 4) for (const p of mem.pieces.get(id) ?? []) if (!mem.things.get(p)?.gone && this.filed(p, n + 1)) return true;
    return false;
  }
  /** To “Saved for later”, at its head: asked for at the edge. */
  later(): void {
    if (!this.el.isConnected) return;
    if (this.input.value) { this.input.value = ''; void this.look().then(() => this.later()); return; }
    const g = this.groups.find((x) => x.label === LATER);
    if (g) { toLater = 0; this.el.scrollTop = Math.max(0, g.y - 6); this.paint(); }
  }
  /** Files from this computer, kept as items. */
  private add(): void { const ask = h('input', { type: 'file', multiple: true, onchange: () => void takeIn({ files: [...ask.files!], url: '', image: '', html: '', text: '', rtf: '' }).then((c) => toLibrary(c)) }); ask.click(); }
  /**
   * What is chosen goes where it is sent. Into an outline: what is saved for later moves there, a line with all that is
   * under it; a thing that is in outlines already is put there too. To “Saved for later”: it is taken out of the outlines
   * it stands in (a line that holds only it goes to today with what is under it), and waits there.
   */
  private async moveTo(to: string): Promise<void> {
    const keys = [...this.picked].filter((k) => /^[nt]:/.test(k));
    if (!keys.length) return;
    const page = to === 'new' ? `l:${await fresh()}` : to === 'later' ? `d:${dayOf(Date.now())}` : to;
    for (const k of keys) {
      const id = k.slice(2), l = mem.lines.get(k[0] === 'n' ? id : this.held.get(k) ?? '');
      if (to !== 'later') { if (l) await into({ lines: [l.id], things: [] }, page, l.page[0] === 'd' ? 'move' : 'also'); else await into({ lines: [], things: [id] }, page, 'also'); continue; }
      if (k[0] === 'n') { if (l && l.page[0] !== 'd') mem.change(moved(mem, [id], atEnd(mem, page))); continue; }
      for (const n of [...mem.uses.get(k) ?? []]) { const x = mem.lines.get(n); if (x && !x.gone && /^[lo]:/.test(x.page)) mem.change(!x.words && x.things.length === 1 ? moved(mem, [n], atEnd(mem, page)) : without(mem, n, [id])); }
    }
    this.pick([]);
    void this.look(true);
    // The list gave the keys back to its button, which is drawn anew: they stay in the Library.
    if (to === 'new') this.host.go(page, 'here'); else this.el.focus({ preventScroll: true });
  }
  /** By date all of it is there to look through; of the others there is a row of each, to see which there are. */
  private open(g: Group): boolean { return (!g.name || this.by === 'time' || (g.key.startsWith('later:') ? this.lateShelved : this.shelved) === 1) !== this.turned.has(g.key); }
  private toggle(g: Group): void {
    const top = this.el.scrollTop, y = g.y, stuck = top > y;
    if (!this.turned.delete(g.key)) this.turned.add(g.key);
    this.lay();
    if (stuck) this.el.scrollTop = g.y;
  }
  /** A document of the hub's that was only looked at is not on the wall: it is there when something is written on it, or it stands on a page. */
  private worth(t: Thing): boolean { return !mem.shut.has(t.id) && (t.kind === 'piece' ? !!t.words || !!t.spot?.w : t.site !== 'hub' || !!t.file || mem.page(`t:${t.id}`).length > 0 || [...mem.uses.get(`t:${t.id}`) ?? []].some((n) => !mem.lines.get(n)?.gone) || !!mem.pieces.get(t.id)?.size); }
  private thing(t: Thing): Tile { const words = t.kind === 'piece' && t.words ? t.words.length : 0; return { key: `t:${t.id}`, shape: words ? Math.max(.85, Math.min(2.1, .7 + words / 220)) : t.kind === 'page' || t.kind === 'doc' || t.kind === 'file' ? (smallOf(t) ? 1.25 : 1.05) : ratio(t), at: t.made, make: () => draw(t, { tile: true, large: this.tall > 480 }) }; }
  private line(id: string, q: string): Tile[] {
    const l = mem.lines.get(id);
    if (!l || l.gone || l.page === 'edge') return [];
    // A line that only names an outline is that outline.
    const item = itemOf(mem, l.words);
    if (item && l.words === `[[${item}]]`) return this.library(item.slice(2));
    const words = wordsOf(l), first = l.things.map((x) => mem.things.get(x)).find((x) => x && smallOf(x));
    return [{ key: `n:${id}`, shape: Math.max(1, Math.min(2.4, .8 + words.length / 160)), at: l.made, make: () => h('article.tile.mine', { draggable: 'true' }, first ? tiny(first) : null, h('p', null, ink(lit(cut(words, 420), q))), h('div.tilefoot', null, h('small', null, ink(l.page[0] === 'd' ? said(l.made) : placeName(l.page))), words ? copier(() => words) : null)) }];
  }
  private library(id: string): Tile[] { const l = mem.libraries.get(id); return !l || l.gone ? [] : [{ key: `l:${id}`, shape: 1.1, at: l.made, make: () => h('article.tile.lib', { draggable: 'true', style: { '--h': String(hueOf(l)) } }, h('strong', null, ink(l.name)), h('small', null, ink(`${mem.pages.get(`l:${id}`)?.size ?? 0} lines`))) }]; }
  /** A document of the hub's, at the part of it where that was found. */
  private other(x: Found, q: string): Tile {
    const { path } = hubAt(`hub:${x.key.slice(2)}`)!, words = x.text ?? '', title = x.title ?? path, from = path.split('/').slice(0, -1).at(-1);
    if (x.sort === 'picture') return { key: x.key, shape: 1.3, at: x.at, make: () => h('article.tile.doc.seen', { draggable: 'true', title }, h('img', { src: `/hub/${path.split('/').map(encodeURIComponent).join('/')}`, alt: title, draggable: 'false', loading: 'lazy' })) };
    return { key: x.key, shape: Math.max(1.1, Math.min(2.2, .85 + words.length / 180)), at: x.at, make: () => h('article.tile.doc.theirs-too', { draggable: 'true' }, h('strong', null, ink(lit(cut(x.part || title, 140), q))), x.part ? h('small', null, ink(title)) : null, h('p', null, ink(lit(words, q))), h('small.last', null, ink(['hub', from].filter(Boolean).join(' · ')))) };
  }

  private lay(): void {
    const width = this.el.clientWidth - 2 * 20;
    if (width < 60) return;
    const most = Math.min(this.tall, Math.max(120, width * .8)), cols = Math.max(1, Math.floor((width + GAP) / (CELL + GAP)));
    this.laid = [];
    let y = 0;
    for (const g of this.groups) {
      const all = this.open(g), some = all ? g.tiles : g.tiles.slice(0, 80), sizes = justify(some.map((t) => t.shape), width, most, GAP);
      let x = 0, i = 0;
      g.y = y;
      if (g.label) y += LABEL;
      // The outlines are a few rows of names; all of them when that is asked for.
      g.some = g.key === ':outlines' && !this.turned.has(g.key) && g.rows.length > cols * FEW ? cols * FEW - 1 : g.rows.length;
      const cells = g.some + (g.some < g.rows.length || (g.key === ':outlines' && g.rows.length > cols * FEW) ? 1 : 0);
      if (g.label && g.hint) y += Math.ceil(g.hint.length * 7.2 / width) * 21 + 12;
      if (g.name) y += g.label ? 6 : 0;
      g.top = y;
      if (g.name) y += HEAD;
      if (cells) y += Math.ceil(cells / cols) * ROW + 10;
      if (!g.label && g.hint) y += Math.ceil(g.hint.length * 7.2 / width) * 21 + 12;
      for (; i < sizes.length; i++) {
        const s = sizes[i];
        if (x && x + s.w > width + 1) { if (!all) break; x = 0; y += sizes[i - 1].h + GAP; }
        this.laid.push({ x, y, w: s.w, h: s.h, t: some[i], g });
        x += s.w + GAP;
      }
      g.more = g.tiles.length - i;
      y += (sizes[i - 1]?.h ?? 0) + GAP;
      if (g.label || g.rows.length) y += 10;
      g.end = y;
    }
    this.room.style.height = `${y + 60}px`;
    // The name of a shelf stays in sight for as long as any of it is: under what stands over all of it.
    this.el.style.setProperty('--libhead', `${this.head.offsetHeight}px`);
    const row = (r: Row): HTMLElement => h('button.librow', { 'data-to': r.to, style: r.hue === undefined ? undefined : { '--h': String(r.hue) }, onclick: () => this.host.go(r.to, 'here') }, r.verb ? h('small', null, ink(r.verb)) : null, h('strong', null, ink(r.name)), r.says ? h('span', null, ink(r.says)) : null);
    this.room.replaceChildren(...this.groups.flatMap((g, i) => {
      const lib = g.place ? mem.libraries.get(g.place.slice(2)) : undefined, hint = g.hint ? h('p.libhint', null, ink(g.hint)) : null;
      const rows = g.rows.length ? h('div.librows', { style: { '--cols': String(cols) } }, g.rows.slice(0, g.some).map(row), g.key === ':outlines' && g.rows.length > cols * FEW ? h('button.librow.libmore', { 'aria-expanded': String(g.some === g.rows.length), onclick: () => this.toggle(g) }, ink(g.some === g.rows.length ? 'Show fewer' : `Show all ${g.rows.length} outlines`)) : null) : null;
      return [
        g.label ? h('div.liblabel', { style: { top: `${g.y}px` } }, h('h2', null, ink(g.label)), h('span', null, ink(g.n ?? '')), g.act ? h('button.libact', { onclick: g.act[1] }, ink(g.act[0])) : null, g.moves ? this.mover() : null, g.label ? hint : null) : null,
        g.name || lib ? h('section.shelf', { style: { top: `${g.top}px`, height: `${g.end - g.top}px`, ...(lib ? { '--h': String(hueOf(lib)) } : {}) } }, h('button', { 'data-shelf': String(i), class: lib ? 'outlines' : undefined, draggable: 'true', 'aria-expanded': String(this.open(g)), style: lib ? { '--h': String(hueOf(lib)) } : undefined, onclick: () => this.toggle(g) }, ink(lib ? placeName(g.place!) : g.name), g.tiles.length ? h('small', null, ink(g.more ? `+${g.more}` : String(g.tiles.length))) : null)) : null,
        rows || (!g.label && hint) ? h('div.libpart', { style: { top: `${g.top + (g.name ? HEAD : 0)}px` } }, rows, g.label ? null : hint) : null,
      ].filter((x): x is HTMLElement => !!x);
    }));
    this.shown.clear();
    this.paint();
  }
  /** “Move to…”: Outline's own list of where what is chosen can go, “Saved for later” first. */
  private mover(): HTMLElement {
    const b = h('button.libact.libmove', { 'aria-haspopup': 'dialog', title: 'Where the selected items go', onclick: () => {
      const keys = [...this.picked].filter((k) => /^[nt]:/.test(k)), there = keys.every((k) => this.isLate(k));
      ask(b, { says: keys.length ? `${many(keys.length, 'item')} selected` : 'Nothing is selected. Press an item to select it (Shift and a press for several), then press Move to… again.', none: !keys.length, within: this.el, off: (to) => (to === 'later' && there ? 'they are here' : '') }, (to) => void this.moveTo(to));
    } }, ink('Move to…'));
    return b;
  }
  private isLate(key: string): boolean { return this.groups.some((g) => g.key.startsWith('later:') && g.tiles.some((t) => t.key === key)); }
  private tile(i: number): HTMLElement {
    const l = this.laid[i], { t } = l, el = t.make();
    el.dataset.key = t.key;
    el.classList.add('tile');
    el.classList.toggle('picked', this.picked.has(t.key));
    el.style.transform = `translate(${l.x}px,${l.y}px)`; el.style.width = `${l.w}px`; el.style.height = `${l.h}px`;
    return el;
  }
  private paint(): void {
    const top = this.el.scrollTop - 500, bottom = top + this.el.clientHeight + 1000, want = new Set<number>();
    // Rows are in order, so the first in view is found by halving.
    let low = 0, high = this.laid.length;
    while (low < high) { const mid = (low + high) >> 1; if (this.laid[mid].y + this.laid[mid].h < top) low = mid + 1; else high = mid; }
    for (let i = low; i < this.laid.length && this.laid[i].y < bottom; i++) want.add(i);
    for (const [i, el] of this.shown) if (!want.has(i)) { el.remove(); this.shown.delete(i); }
    const fresh: HTMLElement[] = [];
    for (const i of want) if (!this.shown.has(i)) { const el = this.tile(i); this.shown.set(i, el); fresh.push(el); }
    if (fresh.length) this.room.append(...fresh);
  }
  size(by: 1 | -1 | 0): void { this.zoom(by ? (by > 0 ? 1.2 : 1 / 1.2) : 190 / this.tall, this.el.getBoundingClientRect().top + this.el.clientHeight / 2); }
  private zoom(by: number, y: number): void {
    const was = this.tall, at = this.laid.find((l) => l.y + l.h > this.el.scrollTop + y - this.el.getBoundingClientRect().top);
    this.tall = Math.max(64, Math.min(900, this.tall * by));
    localStorage.setItem('wall', String(Math.round(this.tall)));
    this.lay();
    if (at && was !== this.tall) this.el.scrollTop += (this.laid.find((l) => l.g === at.g && l.t === at.t)?.y ?? at.g.y) - at.y;
  }

  // an outline's shelf takes what is let go on it ---------------------------------------------------------------------

  /**
   * What is carried off: things as themselves, lines as lines. What is saved for later on a line of a day is carried as
   * that line, so that it moves with what is under it; among things that have no such line it goes as a thing like them.
   */
  private carried(keys: string[]): { things: string[]; lines: string[] } {
    const plain = keys.some((k) => /^[th]/.test(k) && !this.held.has(k)), things = keys.flatMap((k) => (k[0] === 't' ? (plain || !this.held.has(k) ? [k.slice(2)] : []) : k[0] === 'h' ? [asThing(k)] : []));
    return { things, lines: keys.flatMap((k) => (k[0] === 'n' ? [k.slice(2)] : !plain && this.held.has(k) ? [this.held.get(k)!] : [])) };
  }
  private from: Group | undefined;
  private shelfAt(y: number): Group | undefined { const at = y - this.room.getBoundingClientRect().top; return this.groups.find((g) => at >= g.y && at < g.end); }
  private over(e: DragEvent): boolean {
    const g = this.shelfAt(e.clientY), r = this.room.getBoundingClientRect(), own = !!mem.carry;
    clearMarks();
    if (g?.place && !(own && g === this.from)) { showMark(r.left - 8, r.top + g.y - 2, r.width + 16, g.end - g.y + 1, true); return true; }
    // What comes from another app is kept by being taken in; one's own is on the wall already.
    return !own;
  }
  private async dropped(pending: Promise<Carry>, e: DragEvent): Promise<void> {
    // An import may have rearranged the shelves by the time its things arrive.
    const g = this.shelfAt(e.clientY), { from } = this;
    this.from = undefined;
    const c = await pending;
    if (!g?.place) return toLibrary(c);
    // With Shift it leaves the shelf it was on.
    const lines = e.shiftKey && from?.place && from !== g ? mem.page(from.place).filter(({ line }) => line.things.some((t) => c.things.includes(t))) : [];
    // What was saved for later is in this outline now, and not on the day it was caught as well.
    await into(c, g.place, c.lines.length && c.lines.every((id) => mem.lines.get(id)?.page[0] === 'd') ? 'move' : 'also', '', lines.flatMap(({ line }) => without(mem, line.id, c.things)));
  }

  // choosing ----------------------------------------------------------------------------------------------------------

  private click(e: MouseEvent): void {
    if (elsewhere(e.target, '[data-shelf]')) return;
    // The name of where words are from: Outline's own page of it, at those words.
    const back = elsewhere(e.target, 'a.from[data-back]'), piece = back && mem.things.get(elsewhere(back, '[data-thing]')?.dataset.thing ?? '');
    if (back) { e.preventDefault(); const to = `t:${back.dataset.back}`; if (piece?.spot && this.host.back) this.host.back(to, piece.spot, cmd(e) ? 'beside' : 'here'); else this.host.go(to, 'here'); return; }
    if (String(getSelection()).trim() && elsewhere(e.target, 'blockquote, pre')) return;
    const key = elsewhere(e.target, '[data-key]')?.dataset.key;
    if (!key) return;
    if (e.shiftKey || cmd(e)) { if (this.picked.has(key)) this.picked.delete(key); else this.picked.add(key); this.pick([...this.picked]); return; }
    if (e.detail !== 1) return;
    // One press on an item selects it, and nothing opens (two rapid ones, Space or Enter do that). So with words that are saved for later: two presses or Enter go to them. A line that was searched for is gone to.
    if ((key[0] === 't' && this.host.view) || (key[0] === 'n' && this.isLate(key))) { this.pick([key]); this.at = Math.max(0, this.laid.findIndex((l) => l.t.key === key)); this.el.focus({ preventScroll: true }); } else this.host.go(key, 'here');
  }
  private view(id: string, at: HTMLElement | null): void { this.host.view!(id, { page: 'wall', run: this.laid.flatMap((l) => (l.t.key[0] === 't' ? [l.t.key.slice(2)] : [])), at: at?.getBoundingClientRect() ?? null }); }
  private pick(keys: string[]): void { this.picked = new Set(keys); for (const el of this.shown.values()) el.classList.toggle('picked', this.picked.has(el.dataset.key!)); }
  /** Draw round several of them. */
  private lasso(e: PointerEvent): void {
    if (e.button || elsewhere(e.target, '[data-key], [data-shelf], .asking, .liblabel, .libpart') || e.clientX - this.el.getBoundingClientRect().left > this.el.clientWidth) return;
    const r = this.room.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top, box = h('div.lasso'), had = e.shiftKey || cmd(e) ? [...this.picked] : [];
    let any = false;
    this.room.append(box);
    const move = (m: PointerEvent): void => {
      const x = m.clientX - r.left, y = m.clientY - this.room.getBoundingClientRect().top, [l, t, w, tall] = [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)];
      box.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${tall}px`;
      any ||= w + tall > 4;
      if (any) this.pick([...had, ...this.laid.filter((a) => a.x < l + w && a.x + a.w > l && a.y < t + tall && a.y + a.h > t).map((a) => a.t.key)]);
    };
    // What was drawn round stays chosen: the press that ends it is not a press on the ground.
    const still = (c: Event): void => c.stopPropagation(), up = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); box.remove(); if (any) { addEventListener('click', still, true); setTimeout(() => removeEventListener('click', still, true)); } else if (!had.length) this.pick([]); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  private key(e: KeyboardEvent): void {
    if (e.key === 'Enter') { const first = this.picked.size ? [...this.picked] : this.laid.length ? [this.laid[0].t.key] : []; if (elsewhere(e.target, 'button')) return; if (!first.length) { if (this.first && this.input.value.trim()) { e.preventDefault(); this.first(); } return; } e.preventDefault(); if (cmd(e) && this.onPut) this.onPut(first); else this.host.go(first[0], e.shiftKey ? 'beside' : 'here'); return; }
    // Space on what is selected: a viewer for it. Not while words are sought, where it is a space.
    if (e.key === ' ' && this.picked.size && this.host.view && !cmd(e) && !e.altKey && !(document.activeElement === this.input && this.input.value) && !elsewhere(e.target, 'button')) { const key = [...this.picked].find((k) => k[0] === 't'); if (key) { e.preventDefault(); this.view(key.slice(2), [...this.shown.values()].find((el) => el.dataset.key === key) ?? null); return; } }
    if ((e.key === 'Backspace' || e.key === 'Delete') && this.picked.size && (document.activeElement !== this.input || !this.input.value)) { e.preventDefault(); const gone = Date.now(); mem.change([...this.picked].filter((k) => /^[tn]:/.test(k)).map((k) => [k[0] === 't' ? 'thing' : 'line', k.slice(2), { gone }] as const)); this.pick([]); void this.look(true); return; }
    if (e.key === 'ArrowDown' && document.activeElement === this.input && this.tiles.length) { e.preventDefault(); this.move(0); return; }
    const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (way && document.activeElement !== this.input) { e.preventDefault(); this.move(way); return; }
    if (e.key.length === 1 && !cmd(e) && !e.altKey && document.activeElement !== this.input) this.input.focus();
  }
  private at = 0;
  private move(way: number): void {
    const now = this.laid[this.at];
    if (!now) this.at = 0;
    else if (Math.abs(way) === 1) this.at = Math.max(0, Math.min(this.laid.length - 1, this.at + way));
    else if (way) { const rows = this.laid.filter((l) => (way > 0 ? l.y > now.y : l.y < now.y)), y = way > 0 ? Math.min(...rows.map((l) => l.y)) : Math.max(...rows.map((l) => l.y)), row = rows.filter((l) => l.y === y); if (!row.length) { if (way < 0) this.input.focus(); return; } this.at = this.laid.indexOf(row.reduce((a, b) => (Math.abs(b.x + b.w / 2 - now.x - now.w / 2) < Math.abs(a.x + a.w / 2 - now.x - now.w / 2) ? b : a))); } else this.at = 0;
    if (!this.laid[this.at]) return;
    this.pick([this.laid[this.at].t.key]);
    const l = this.laid[this.at], top = l.y + 60;
    if (top < this.el.scrollTop + 60) this.el.scrollTop = top - 80; else if (top + l.h > this.el.scrollTop + this.el.clientHeight) this.el.scrollTop = top + l.h - this.el.clientHeight + 20;
    this.el.focus({ preventScroll: true });
  }
}

/** A document of the hub's as a thing here. What it goes by is known at once; it is made meanwhile. */
function asThing(key: string): string {
  const url = hubTo(hubAt(`hub:${key.slice(2)}`)!.path), id = mem.byUrl.get(canonical(url)) ?? idOf(`hub ${hubAt(url)!.path.normalize('NFC')}`), t = mem.things.get(id);
  if (!t || t.gone) void takeUrl(url).catch(() => '');
  return id;
}

const said = (at: number): string => { const d = new Date(at); return dayOf(at) === dayOf(Date.now()) ? `today, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`}`; };
/** The words that were asked for, marked. */
export function lit(text: string, q: string): (Node | string)[] {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  if (!words.length) return [text];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map((w) => w.replace(/(?<=..[\p{L}\p{N}])(ing|ed|s)$/u, '')).filter((w) => w.length > 1).join('|')})`, 'giu'), out: (Node | string)[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) { out.push(text.slice(last, m.index), h('b', null, m[0])); last = m.index + m[0].length; }
  return [...out, text.slice(last)];
}
export { clock, nameOf };
