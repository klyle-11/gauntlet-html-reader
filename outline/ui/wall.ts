// The wall: everything that was kept, as it looks, in rows that fill the width. Typing narrows it, in the words one would
// say: "blue films last march". It is on shelves by when it was kept, or by where it is from, what it is, or the outlines
// it stands in: a row of each, and all of it when its name is pressed. A piece let go on an outline's shelf is in that
// outline. Only what is in view is drawn, so ten thousand things are as quick as ten.
import { cut, dayOf, hubAt, hubTo, idOf, MONTHS, squash } from '../core/bits.ts';
import { itemOf } from '../core/item.ts';
import { canonical, type Thing } from '../core/model.ts';
import type { Found } from '../core/outline.ts';
import { without } from '../core/place.ts';
import { shelves, type By, type Shelf } from '../core/shelves.ts';
import { clearMarks, pickUp, showMark, takes, takeUrl, toLibrary, type Carry } from './drag.ts';
import { clock, cmd, elsewhere, h, ink, spread } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { into } from './put.ts';
import { justify } from '../core/size.ts';
import { draw, nameOf, placeName, ratio, smallOf, tiny, wordsOf } from './things.ts';

interface Tile { key: string; shape: number; at: number; make: () => HTMLElement }
/** A shelf as it is laid out: where it begins and ends, and what is on it. */
interface Group extends Shelf { tiles: Tile[]; y: number; end: number; more: number }
interface Laid { x: number; y: number; w: number; h: number; t: Tile; g: Group }
const GAP = 8, HEAD = 34;
const WAYS: [By, string][] = [['time', 'By when it was kept'], ['source', 'By where it is from'], ['kind', 'By what it is'], ['outline', 'By the outlines it stands in, what is in none of them first']];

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
  /** What can be done that goes by the words asked for, and an outline that would be called so. */
  private does = h('div.does', { hidden: true });
  private first: (() => void) | null = null;
  private ways = h('div.sorts', null, WAYS.map(([by, tip]) => h('button', { 'data-by': by, title: tip, onclick: () => this.turnTo(by) }, ink(by))), this.count);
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
    this.input = h('input.ask', { type: 'text', value: q, spellcheck: false, autocomplete: 'off', 'aria-label': 'Find', placeholder: 'a word, a colour, “last march”, #an outline' });
    this.el = h('div.wall', { tabindex: '-1' }, h('div.asking', null, this.input, this.ways, this.does), this.room);
    this.input.addEventListener('input', () => { clearTimeout(this.wait); this.wait = window.setTimeout(() => void this.look(), 25); });
    this.el.addEventListener('scroll', () => this.paint(), { passive: true });
    this.el.addEventListener('keydown', (e) => this.key(e));
    // Pinched, or scrolled with the key held: one large or a thousand small.
    this.el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(spread(e), e.clientY); }, { passive: false });
    this.room.addEventListener('click', (e) => this.click(e));
    this.room.addEventListener('dblclick', (e) => { const t = elsewhere(e.target, '[data-key]'); if (t) host.go(t.dataset.key!); });
    this.room.addEventListener('dragstart', (e) => { const g = this.groups[Number(elsewhere(e.target, '[data-shelf]')?.dataset.shelf ?? -1)]; if (g) { e.stopPropagation(); const of = (k: string): string[] => g.keys.filter((x) => x[0] === k).map((x) => x.slice(2)); pickUp(e, g.place ? { lines: [], things: [], place: g.place } : { lines: of('n'), things: of('t') }); return; } const key = elsewhere(e.target, '[data-key]')?.dataset.key; if (!key) return; this.from = this.shelfAt(e.clientY); const all = this.picked.has(key) ? [...this.picked] : [key]; e.stopPropagation(); pickUp(e, { things: all.flatMap((k) => (k[0] === 't' ? [k.slice(2)] : k[0] === 'h' ? [asThing(k)] : [])), lines: all.filter((k) => k[0] === 'n').map((k) => k.slice(2)), ...(key[0] === 'l' ? { place: key } : {}) }); });
    // One of the hub's is a thing here from when it is pressed on: it can be carried off at once.
    this.room.addEventListener('pointerdown', (e) => { const key = elsewhere(e.target, '[data-key]')?.dataset.key; if (key?.[0] === 'h' && !e.button) asThing(key); });
    this.el.addEventListener('pointerdown', (e) => this.lasso(e));
    takes(this.el, (c, e) => this.dropped(c, e), (e) => this.over(e));
    const size = new ResizeObserver(() => this.lay());
    size.observe(this.el);
    this.off.push(() => size.disconnect(), mem.on((rows) => {
      let any = false;
      for (const [, kind, id, f] of rows) if (kind === 'thing') { this.changed.add(`t:${id}`); any = true; } else if (this.by === 'outline' && (kind === 'place' || f.things !== undefined || f.page !== undefined || f.gone !== undefined)) any = true;
      if (any) this.soon();
    }), mem.onSaid((said) => { if (said.found && this.input.value.trim()) this.soon(); }));
    void this.look();
  }
  close(): void { clearTimeout(this.again); for (const f of this.off) f(); this.el.remove(); }

  /** Things that changed since they were drawn. Nothing is moved from under what is being carried: it waits until that is let go. */
  private changed = new Set<string>();
  private again = 0;
  private soon(): void { this.again ||= window.setTimeout(() => { this.again = 0; if (mem.carry) this.soon(); else void this.look(true); }, 120); }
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
    const print = (): string => this.groups.map((g) => `${g.key}:${g.name}:${g.tiles.map((t) => t.key + t.shape.toFixed(2)).join()}`).join('|'), had = this.groups, was = quiet ? print() : '', { changed } = this;
    this.changed = new Set();
    this.tiles = [...new Map(tiles.map((t) => [t.key, t])).values()];
    this.shelve();
    // All of it is where it was: only what looks different now is drawn again.
    if (quiet && print() === was) { this.groups = had; for (const [i, el] of this.shown) if (changed.has(this.laid[i].t.key)) { const now = this.tile(i); el.replaceWith(now); this.shown.set(i, now); } return; }
    this.count.textContent = q.trim() && !/^\s*[>?/]/.test(q) ? (tiles.length ? String(tiles.length) : 'nothing yet') : '';
    if (!quiet) { this.el.scrollTop = 0; this.turned.clear(); }
    this.lay();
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
  private shelve(): void {
    const { by } = this, tiles = new Map(this.tiles.map((t) => [t.key, t]));
    this.groups = (by ? shelves(mem, [...tiles.keys()], by, { asked: !!this.input.value.trim() }) : [{ key: '', name: '', keys: [...tiles.keys()] }]).map((s) => ({ ...s, tiles: s.keys.map((k) => tiles.get(k)!), y: 0, end: 0, more: 0 }));
    for (const b of this.ways.querySelectorAll('button')) { const on = b.dataset.by === by; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  /** By time all of it is there to look through; of the others there is a row of each, to see which there are. */
  private open(g: Group): boolean { return (!g.name || this.by === 'time' || this.groups.length === 1) !== this.turned.has(g.key); }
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
    return [{ key: `n:${id}`, shape: Math.max(1, Math.min(2.4, .8 + words.length / 160)), at: l.made, make: () => h('article.tile.mine', { draggable: 'true' }, first ? tiny(first) : null, h('p', null, ink(lit(cut(words, 420), q))), h('small', null, ink(l.page[0] === 'd' ? said(l.made) : placeName(l.page)))) }];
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
    const most = Math.min(this.tall, Math.max(120, width * .8));
    this.laid = [];
    let y = 0;
    for (const g of this.groups) {
      const all = this.open(g), some = all ? g.tiles : g.tiles.slice(0, 80), sizes = justify(some.map((t) => t.shape), width, most, GAP);
      let x = 0, i = 0;
      g.y = y;
      if (g.name) y += HEAD;
      for (; i < sizes.length; i++) {
        const s = sizes[i];
        if (x && x + s.w > width + 1) { if (!all) break; x = 0; y += sizes[i - 1].h + GAP; }
        this.laid.push({ x, y, w: s.w, h: s.h, t: some[i], g });
        x += s.w + GAP;
      }
      g.more = g.tiles.length - i;
      y += (sizes[i - 1]?.h ?? 0) + GAP;
      g.end = y;
    }
    this.room.style.height = `${y + 60}px`;
    // The name of a shelf stays in sight for as long as any of it is.
    this.room.replaceChildren(...this.groups.flatMap((g, i) => { const lib = g.place ? mem.libraries.get(g.place.slice(2)) : undefined; return g.name || lib ? [h('section.shelf', { style: { top: `${g.y}px`, height: `${g.end - g.y}px` } }, h('button', { 'data-shelf': String(i), class: lib ? 'outlines' : undefined, draggable: 'true', 'aria-expanded': String(this.open(g)), style: lib ? { '--h': String(hueOf(lib)) } : undefined, onclick: () => this.toggle(g) }, ink(lib ? placeName(g.place!) : g.name), h('small', null, ink(g.more ? `+${g.more}` : String(g.tiles.length)))))] : []; }));
    this.shown.clear();
    this.paint();
  }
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
    await into(c, g.place, 'also', '', lines.flatMap(({ line }) => without(mem, line.id, c.things)));
  }

  // choosing ----------------------------------------------------------------------------------------------------------

  private click(e: MouseEvent): void {
    if (elsewhere(e.target, '[data-shelf]')) return;
    const key = elsewhere(e.target, '[data-key]')?.dataset.key;
    if (!key) return;
    if (e.shiftKey || cmd(e)) { if (this.picked.has(key)) this.picked.delete(key); else this.picked.add(key); this.pick([...this.picked]); return; }
    if (e.detail === 1) this.host.go(key, 'here');
  }
  private pick(keys: string[]): void { this.picked = new Set(keys); for (const el of this.shown.values()) el.classList.toggle('picked', this.picked.has(el.dataset.key!)); }
  /** Draw round several of them. */
  private lasso(e: PointerEvent): void {
    if (e.button || elsewhere(e.target, '[data-key], [data-shelf], .asking') || e.clientX - this.el.getBoundingClientRect().left > this.el.clientWidth) return;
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
