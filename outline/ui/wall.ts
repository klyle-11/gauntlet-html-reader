// The wall: everything that was kept, as it looks, in rows that fill the width. Typing narrows it, in the words one would
// say: "blue films last march". Only what is in view is drawn, so ten thousand things are as quick as ten.
import { cut, dayOf, MONTHS, squash } from '../core/bits.ts';
import type { Thing } from '../core/model.ts';
import type { Found } from '../core/outline.ts';
import { pickUp, takes } from './drag.ts';
import { clock, cmd, elsewhere, h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { justify } from '../core/size.ts';
import { draw, nameOf, placeName, ratio, smallOf, wordsOf } from './things.ts';

interface Tile { key: string; shape: number; at: number; make: () => HTMLElement }
interface Laid { x: number; y: number; w: number; h: number; i: number }
const GAP = 8;

export class Wall {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private host: Host;
  private room = h('div.room');
  private tiles: Tile[] = [];
  private laid: Laid[] = [];
  private months: { y: number; name: string }[] = [];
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
    this.input = h('input.ask', { type: 'text', value: q, spellcheck: false, autocomplete: 'off', 'aria-label': 'Find', placeholder: 'a word, a colour, “last march”, #a library' });
    this.el = h('div.wall', { tabindex: '-1' }, h('div.asking', null, this.input, ink()), this.room);
    this.input.addEventListener('input', () => { clearTimeout(this.wait); this.wait = window.setTimeout(() => void this.look(), 25); });
    this.el.addEventListener('scroll', () => this.paint(), { passive: true });
    this.el.addEventListener('keydown', (e) => this.key(e));
    // Pinched, or scrolled with the key held: one large or a thousand small.
    this.el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(Math.exp(-e.deltaY / 180), e.clientY); }, { passive: false });
    this.room.addEventListener('click', (e) => this.click(e));
    this.room.addEventListener('dblclick', (e) => { const t = elsewhere(e.target, '[data-key]'); if (t) host.go(t.dataset.key!); });
    this.room.addEventListener('dragstart', (e) => { const key = elsewhere(e.target, '[data-key]')?.dataset.key; if (!key) return; const all = this.picked.has(key) ? [...this.picked] : [key]; e.stopPropagation(); pickUp(e, { things: all.filter((k) => k[0] === 't').map((k) => k.slice(2)), lines: all.filter((k) => k[0] === 'n').map((k) => k.slice(2)), ...(key[0] === 'l' ? { place: key } : {}) }); });
    this.room.addEventListener('pointerdown', (e) => this.lasso(e));
    takes(this.el, () => { /* it is kept by being taken in */ }, (e) => { e.preventDefault(); });
    const size = new ResizeObserver(() => this.lay());
    size.observe(this.el);
    let soon = 0;
    this.off.push(() => size.disconnect(), mem.on((rows) => { if (rows.some((r) => r[1] === 'thing')) { clearTimeout(soon); soon = window.setTimeout(() => void this.look(true), 120); } }));
    void this.look();
  }
  close(): void { for (const f of this.off) f(); this.el.remove(); }

  async look(quiet = false): Promise<void> {
    const q = this.input.value, turn = ++this.turn;
    let tiles: Tile[];
    if (!q.trim()) tiles = [...mem.things.values()].filter((t) => !t.gone && this.worth(t)).sort((a, b) => b.made - a.made).map((t) => this.thing(t));
    else {
      const { hits, when } = await (await fetch(`/api/find?n=600&q=${encodeURIComponent(q)}`)).json() as { hits: Found[]; when: string };
      if (turn !== this.turn) return;
      this.el.dataset.when = when;
      tiles = hits.flatMap((x) => { const id = x.key.slice(2), t = x.key[0] === 't' ? mem.things.get(id) : undefined; return t ? (t.gone ? [] : [this.thing(t)]) : x.key[0] === 'n' ? this.line(id, q) : x.key[0] === 'l' ? this.library(id) : [this.other(x)]; });
    }
    const same = quiet && tiles.length === this.tiles.length && tiles.every((t, i) => t.key === this.tiles[i].key && t.shape === this.tiles[i].shape);
    this.tiles = tiles;
    if (same) { for (const [i, el] of this.shown) { const now = this.tile(i); el.replaceWith(now); this.shown.set(i, now); } return; }
    this.el.querySelector('.asking .ink')!.textContent = q.trim() ? (tiles.length ? String(tiles.length) : 'nothing yet') : '';
    if (!quiet) this.el.scrollTop = 0;
    this.lay();
  }
  /** A page that was only looked up is not on the wall until something of it is; a picture always is. */
  private worth(t: Thing): boolean { return t.kind !== 'piece' || !!t.words || !!t.spot?.w; }
  private thing(t: Thing): Tile { const words = t.kind === 'piece' && t.words ? t.words.length : 0; return { key: `t:${t.id}`, shape: words ? Math.max(.85, Math.min(2.1, .7 + words / 220)) : t.kind === 'page' || t.kind === 'doc' || t.kind === 'file' ? (smallOf(t) ? 1.25 : 1.05) : ratio(t), at: t.made, make: () => draw(t, { tile: true, large: this.tall > 480 }) }; }
  private line(id: string, q: string): Tile[] {
    const l = mem.lines.get(id);
    if (!l || l.gone || l.page === 'edge') return [];
    const words = wordsOf(l), first = l.things.map((x) => mem.things.get(x)).find((x) => x && smallOf(x));
    return [{ key: `n:${id}`, shape: Math.max(1, Math.min(2.4, .8 + words.length / 160)), at: l.made, make: () => h('article.tile.mine', { draggable: 'true' }, first ? h('img', { src: smallOf(first), alt: '' }) : null, h('p', null, ink(lit(cut(words, 420), q))), h('small', null, ink(l.page[0] === 'd' ? said(l.made) : placeName(l.page)))) }];
  }
  private library(id: string): Tile[] { const l = mem.libraries.get(id); return !l || l.gone ? [] : [{ key: `l:${id}`, shape: 1.1, at: l.made, make: () => h('article.tile.lib', { draggable: 'true', style: { '--h': String(hueOf(l)) } }, h('strong', null, ink(l.name)), h('small', null, ink(`${mem.pages.get(`l:${id}`)?.size ?? 0} lines`))) }]; }
  private other(x: Found): Tile { return { key: x.key, shape: 1.2, at: x.at, make: () => h('article.tile.doc', { draggable: 'true' }, h('strong', null, ink(x.title ?? x.key.slice(2))), h('p', null, ink(cut(squash(x.text ?? ''), 160))), h('small', null, ink('hub'))) }; }

  private lay(): void {
    const width = this.el.clientWidth - 2 * 20;
    if (width < 60) return;
    const most = Math.min(this.tall, Math.max(120, width * .8)), sizes = justify(this.tiles.map((t) => t.shape), width, most, GAP);
    this.laid = []; this.months = [];
    let x = 0, y = 0, last = '';
    const dated = !this.input.value.trim();
    for (let i = 0; i < sizes.length; i++) {
      const s = sizes[i];
      if (x && x + s.w > width + 1) { x = 0; y += sizes[i - 1].h + GAP; }
      const d = new Date(this.tiles[i].at), month = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      if (dated && month !== last) { last = month; if (!x) { this.months.push({ y, name: month }); y += 34; } else this.months.push({ y: -1, name: month }); }
      this.laid.push({ x, y, w: s.w, h: s.h, i });
      x += s.w + GAP;
    }
    this.room.style.height = `${y + (sizes.at(-1)?.h ?? 0) + 60}px`;
    this.room.replaceChildren(...this.months.filter((m) => m.y >= 0).map((m) => h('h2', { style: { top: `${m.y}px` } }, ink(m.name))));
    this.shown.clear();
    this.paint();
  }
  private tile(i: number): HTMLElement {
    const l = this.laid[i], t = this.tiles[i], el = t.make();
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
    if (at && was !== this.tall) { const now = this.laid[at.i]; this.el.scrollTop += now.y - at.y; }
  }

  // choosing ----------------------------------------------------------------------------------------------------------

  private click(e: MouseEvent): void {
    const key = elsewhere(e.target, '[data-key]')?.dataset.key;
    if (!key) { this.pick([]); return; }
    if (e.shiftKey || cmd(e)) { if (this.picked.has(key)) this.picked.delete(key); else this.picked.add(key); this.pick([...this.picked]); return; }
    if (e.detail === 1) this.host.go(key, 'here');
  }
  private pick(keys: string[]): void { this.picked = new Set(keys); for (const el of this.shown.values()) el.classList.toggle('picked', this.picked.has(el.dataset.key!)); }
  /** Draw round several of them. */
  private lasso(e: PointerEvent): void {
    if (e.button || elsewhere(e.target, '[data-key]')) return;
    const r = this.room.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top, box = h('div.lasso');
    this.room.append(box);
    const move = (m: PointerEvent): void => {
      const x = m.clientX - r.left, y = m.clientY - this.room.getBoundingClientRect().top, [l, t, w, tall] = [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)];
      box.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${tall}px`;
      this.pick(this.laid.filter((a) => a.x < l + w && a.x + a.w > l && a.y < t + tall && a.y + a.h > t).map((a) => this.tiles[a.i].key));
    };
    const up = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); box.remove(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  private key(e: KeyboardEvent): void {
    if (e.key === 'Enter') { const first = this.picked.size ? [...this.picked] : this.tiles.length ? [this.tiles[0].key] : []; if (!first.length) return; e.preventDefault(); if (cmd(e) && this.onPut) this.onPut(first); else this.host.go(first[0], e.shiftKey ? 'beside' : 'here'); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && this.picked.size && (document.activeElement !== this.input || !this.input.value)) { e.preventDefault(); const gone = Date.now(); mem.change([...this.picked].filter((k) => /^[tn]:/.test(k)).map((k) => [k[0] === 't' ? 'thing' : 'line', k.slice(2), { gone }] as const)); this.pick([]); void this.look(true); return; }
    if (e.key === 'ArrowDown' && document.activeElement === this.input && this.tiles.length) { e.preventDefault(); this.move(0); return; }
    const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (way && document.activeElement !== this.input) { e.preventDefault(); this.move(way); return; }
    if (e.key.length === 1 && !cmd(e) && !e.altKey && document.activeElement !== this.input) this.input.focus();
  }
  private at = 0;
  private move(way: number): void {
    const now = this.laid[this.at];
    if (Math.abs(way) === 1) this.at = Math.max(0, Math.min(this.tiles.length - 1, this.at + way));
    else if (way) { const rows = this.laid.filter((l) => (way > 0 ? l.y > now.y : l.y < now.y)), y = way > 0 ? Math.min(...rows.map((l) => l.y)) : Math.max(...rows.map((l) => l.y)), row = rows.filter((l) => l.y === y); if (!row.length) { if (way < 0) this.input.focus(); return; } this.at = row.reduce((a, b) => (Math.abs(b.x + b.w / 2 - now.x - now.w / 2) < Math.abs(a.x + a.w / 2 - now.x - now.w / 2) ? b : a)).i; } else this.at = 0;
    this.pick([this.tiles[this.at].key]);
    const l = this.laid[this.at], top = l.y + 60;
    if (top < this.el.scrollTop + 60) this.el.scrollTop = top - 80; else if (top + l.h > this.el.scrollTop + this.el.clientHeight) this.el.scrollTop = top + l.h - this.el.clientHeight + 20;
    this.el.focus({ preventScroll: true });
  }
}

const said = (at: number): string => { const d = new Date(at); return dayOf(at) === dayOf(Date.now()) ? `today, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`}`; };
/** The words that were asked for, marked. */
export function lit(text: string, q: string): (Node | string)[] {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  if (!words.length) return [text];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map((w) => w.replace(/(ing|ed|s)$/, '')).filter((w) => w.length > 1).join('|')})`, 'giu'), out: (Node | string)[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) { out.push(text.slice(last, m.index), h('b', null, m[0])); last = m.index + m[0].length; }
  return [...out, text.slice(last)];
}
export { clock, nameOf };
