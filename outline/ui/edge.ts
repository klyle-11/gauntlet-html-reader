// The edge of the screen. One narrow window stands there with the names. It opens the others and says where each stands:
// what a name shows while the pointer rests on it (the peek), the page that slides out (the sheet), the whole desk, and
// what was pulled off and floats over the other apps (cards). They are one program with one memory: the edge asks a window
// for something by calling it, so nothing is sent between them and nothing is waited for.
import { clamp, cut, dayOf, LATER } from '../core/bits.ts';
import type { Spot } from '../core/model.ts';
import { heeds, inSight, restsAt } from './apps.ts';
import { floats, type Floating } from './card.ts';
import { oldest, placed, type From } from './flyout.ts';
import { carrying, takeCopied, takeUrl, type Carry } from './drag.ts';
import { MAC } from './draw.ts';
import { stillness } from './keys.ts';
import { dress } from './look.ts';
import { mem } from './memory.ts';
import type { Held } from './sheet.ts';
import { shell, type Area, type Box, type Choice, type Edge, type Pencil, type Shell } from './shell.ts';
import type { Snip } from './snip.ts';
import { found, over } from './errand.ts';
import { CLEAR, SHADE } from './panel.ts';
import { caught, written } from './put.ts';
import { keep, Strip, unhand } from './strip.ts';
import { carryOf } from './card.ts';
import { SETTINGS } from './tabplace.ts';
import type { Listed } from './tabs.ts';
import { home } from './desk.ts';

/**
 * On Linux a browser that is dragged from keeps its own list of the windows there are, and does not see a window that the
 * system's window manager brings out while it drags: nothing can be let go on a page that comes out then. So there the
 * headings beside the name stay what one lets go on (they are in a window that is seen), and no page is lent.
 */
const LINUX = /Linux/.test(navigator.platform);
const PEEK = 440;                   // how wide what a name shows can be
const LIES = 30 * 60e3;             // how long the pencil lies where it was put down, before it is on today again
type Ours = Window & typeof globalThis & { shell: Shell };
interface Open<T> { w: Ours; part: T }
export interface Peek { show(what: HTMLElement | null, takes?: boolean): { w: number; h: number }; at(top: number): void }
/** `n`: which one it is, for its tab; `away`: a viewer put away by its tab; `small`: where a viewer that fills the main window stood before. */
interface Card extends Open<Floating> { box: Box; n: number; away?: boolean; small?: Box }

export class Side implements Edge {
  readonly strip: Strip;
  private all: Area[] = [];
  private at: Box = { x: 0, y: 0, w: 30, h: 400 };
  private opening = new Map<Window, (part: unknown) => void>();

  constructor(all: Area[]) {
    this.all = all;
    (window as unknown as { outlineEdge: Edge }).outlineEdge = this;
    stillness();
    this.strip = new Strip({ go: (to, how) => this.go(to, how), ...(LINUX ? {} : { lend: (to: string) => this.lend(to) }) });
    this.strip.tall = () => Math.min((this.horizontal ? this.area.w : this.area.h) * .94 / mem.own.pinScale, 1100);
    this.strip.el.addEventListener('scroll', () => this.shape(), { passive: true });
    this.strip.onPeek = (what, tab, takes) => this.peek(what, tab, takes);
    this.strip.onPull = (c, e, tab) => this.pull(c, e, tab);
    this.strip.onTake = (e) => this.take(e);
    this.strip.onAsk = (tab) => void this.ask(tab);
    document.body.append(this.strip.el);
    this.strip.draw();
    new ResizeObserver(() => this.stand()).observe(this.strip.el);
    for (const k of ['dragenter', 'dragleave', 'dragend', 'drop']) document.addEventListener(k, () => setTimeout(() => this.shape(), 0), true);
    mem.on(() => { requestAnimationFrame(() => this.shape()); this.tell(); });
    mem.onSaid((said) => {
      this.tell(); if (said.own) {
        this.named(); this.faints();
        if (this.dock !== this.position()) this.layout();
      }
      if (said.errand) { this.lies(); requestAnimationFrame(() => this.shape()); }
      // Another app put something where the pencil lies: it is after that now.
      if (said.pencil) { this.pencil = said.pencil as Pencil; this.lies(); }
    });
    heeds(({ at, as, on }) => { if (as === 'card') this.aside(at); else if (as === 'desk' || this.wide) void this.desk(at, undefined, on); else void this.sheet(at, true, on); });
    shell!.on('areas', (now) => { this.all = now as Area[]; this.strip.draw(); this.stand(); });
    shell!.on('key', (what) => void this.key(what as string));
    shell!.on('bar', (is) => void this.chosen(is as string));
    shell!.on('pointer', (p) => this.passes(p as { x: number; y: number } | null));
    this.strip.el.addEventListener('pointermove', () => shell!.heard(), { once: true, passive: true });
    this.stand();
    this.named();
    this.tell();
    // The page first: it is what is wanted soonest. Then the rest, while nothing else is going on.
    this.sheets = this.open<Held>('sheet');
    void this.sheets.then(async (s) => {
      this.paper = s;
      this.glance = await this.open<Peek>('peek');
      this.spare = await this.open<Floating>('card');
      for (const c of mem.own.cards) { const [k, id] = [c.what[0], c.what.slice(2)], x = k === 't' ? mem.things.get(id) : k === 'n' ? mem.lines.get(id) : k === 'l' ? mem.libraries.get(id) : { gone: 0 }; if (x && !x.gone) { const card = await this.card(); card.part.show(c.what, undefined, c.view ? { page: '', line: '', run: [id] } : undefined); this.put(card, this.inside(c)); } }
      this.first = false;
      setTimeout(() => { this.desks ??= this.open<Held>('desk'); void this.desks.then((d) => { this.large = d; this.listed(); }); }, 1500);
    });
  }

  /** The screen the edge is on. */
  private get area(): Area { const [x, y] = mem.own.spot.split(',').map(Number); return this.all.find((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) ?? this.all.find((a) => a.main) ?? this.all[0]; }
  private get left(): boolean { return mem.own.side === 'left'; }
  private get horizontal(): boolean { return mem.own.side === 'top' || mem.own.side === 'bottom'; }
  // Every preference change echoes all settings. Leave drag targets in place
  // when the only change was e.g. a card moving or a colour being saved.
  private dock = '';
  private position(): string {
    const { side, along, spot, pinScale } = mem.own;
    return [side, along, spot, pinScale].join('/');
  }
  private scaleFrame = 0;
  scale(value: number): void {
    mem.own.pinScale = value;
    if (!this.scaleFrame) this.scaleFrame = requestAnimationFrame(() => {
      this.scaleFrame = 0;
      this.layout();
    });
  }
  private layout(): void {
    for (const x of this.ours()) x.document.documentElement.dataset.side = mem.own.side;
    this.strip.draw();
    this.stand();
    if (this.out) this.fit();
  }
  private stand(): void {
    this.dock = this.position();
    const a = this.area, el = this.strip.el;
    document.documentElement.dataset.side = mem.own.side;
    el.style.zoom = String(mem.own.pinScale);
    el.style.setProperty('--limit', Math.floor((this.horizontal ? a.w : a.h) / mem.own.pinScale) + 'px');
    const rect = el.getBoundingClientRect(), w = Math.ceil(rect.width), h = Math.ceil(rect.height);
    this.at = this.horizontal ? {
      x: Math.round(clamp(a.x + mem.own.along * a.w - w / 2, a.x, Math.max(a.x, a.x + a.w - w))),
      y: mem.own.side === 'top' ? a.y : a.y + a.h - h, w, h
    } : { x: this.left ? a.x : a.x + a.w - w, y: Math.round(clamp(a.y + mem.own.along * a.h - h / 2, a.y, Math.max(a.y, a.y + a.h - h))), w, h };
    shell!.place(this.at);
    this.shape();
  }
  /** The names are there for the pointer, and what is between them is not; all of it is while something is carried. */
  private shape(): void {
    const el = this.strip.el, parts = carrying() || el.querySelector('.over') || document.querySelector('.landing') ? [el] : [...el.querySelectorAll<HTMLElement>('.tab, .kept, .libs, .take')];
    shell!.shape(parts.map((x) => { const r = x.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
  }

  // windows -----------------------------------------------------------------------------------------------------------

  private open<T>(as: string): Promise<Open<T>> { const w = window.open(`/?as=${as}`, '_blank', 'popup') as Ours; return new Promise((done) => this.opening.set(w, (part) => done({ w, part: part as T }))); }
  here(w: Window, _as: string, part: unknown): void { this.opening.get(w)?.(part); this.opening.delete(w); }
  private shown = new Map<Window, string[]>();
  shows(w: Window, places: string[]): void { this.shown.set(w, places); this.marks(); }
  /** What is in sight, in any window, has its name marked. */
  private marks(): void {
    const seen = [...(this.out && this.paper ? this.shown.get(this.paper.w) ?? [] : []), ...(this.wide && this.large ? this.shown.get(this.large.w) ?? [] : []), ...(this.hid ? [] : [...this.cards.values()].map((c) => c.part.what))];
    this.strip.mark(seen); inSight(seen);
  }
  private with: Window | null = null;       // the window of ours that has the keyboard
  private leaving = 0;
  /** Every window of ours that has the keys: what floats as well. */
  private keyed = new Set<Window>();
  focused(w: Window, on: boolean): void {
    if (on) this.keyed.add(w); else this.keyed.delete(w);
    // `with` is the page at the edge or the large one, when one writes there.
    if (w === this.paper?.w || w === this.large?.w) { if (on) { this.with = w; if (w === this.paper?.w) this.lent = false; } else if (this.with === w) this.with = null; }
    clearTimeout(this.leaving);
    this.leaving = window.setTimeout(() => this.leaves(), 90);
    if (on) this.faints();
  }
  sight(w: Window): number {
    const on = (w === this.paper?.w && this.out && !this.lent) || (w === this.large?.w && this.wide) || (this.cards.has(w) && !this.hid && w !== this.spare?.w);
    return !on ? 0 : this.keyed.has(w) ? 2 : 1;
  }
  /** Back in another app, the page goes back to the side by itself; or stays, when one wants it to. */
  private leaves(): void {
    if (!this.with && this.out && !this.lent && !carrying() && !mem.own.stay) { this.went = performance.now(); this.tuck(); }
    this.faints();
  }
  /** While one is in another app, what stays at the edge and what floats is faint, when one wants it so: under the pointer, and back in Outline, it is clear. */
  private faints(): void {
    // Only what is in sight counts: a window that was put away is not always told that the keys have gone.
    const mine = [...this.keyed].some((w) => (w === this.paper?.w && this.out) || (w === this.large?.w && this.wide) || this.cards.has(w));
    const away = mem.own.faint && !mine && !carrying();
    if (this.paper) this.paper.w.document.documentElement.toggleAttribute('data-away', away && this.out && !this.lent);
    for (const c of this.cards.values()) c.w.document.documentElement.toggleAttribute('data-away', away);
  }
  private went = -1e9;

  // the pencil ----------------------------------------------------------------------------------------------------------

  /** Where it was put down last. What is caught in another app goes there, one after the other; the name of the page has a caret after it. */
  private pencil: Pencil = { page: '', line: '' };
  private lying = 0;
  rests(at: Pencil): void {
    if (at.page[0] === 'd' && at.page !== `d:${dayOf(Date.now())}`) return;
    // Left where it was when some words were looked up, it lies on those. Put down on another line, that is over.
    const e = mem.errand;
    if (e && (at.line === e.line || at.line === e.at?.line)) { this.lies(); return; }
    if (e) over();
    this.pencil = at;
    this.lies();
  }
  /** For half an hour, and again with everything that is caught. */
  private lies(): void {
    this.strip.lies(mem.errand ? 'sought' : this.pencil.page); restsAt(this.pencil);
    clearTimeout(this.lying);
    this.lying = window.setTimeout(() => { this.pencil = { page: '', line: '' }; over(); this.strip.lies(''); restsAt(this.pencil); }, LIES);
  }
  async caught(c: Carry): Promise<void> {
    if (!c.things.length && !c.words && !c.html) return;
    if (mem.errand && await found(c)) { this.lies(); this.strip.took('sought'); return; }
    const { pencil } = this, to = pencil.page || `d:${dayOf(Date.now())}`, last = await caught(c, { ...pencil, page: to });
    if (last && pencil.page && !pencil.before) this.pencil = { page: to, line: last };
    if (pencil.page) this.lies();
    this.strip.took(to);
  }
  /** Back to what was looked up: the pencil after what was found, or just where it was. */
  private async back(): Promise<void> {
    const e = mem.errand;
    if (!e) return;
    over();
    const card = e.as === 'card' ? [...this.cards.values()].find((c) => c.part.holds(e.page, e.line)) : undefined;
    if (card) { if (this.hid) this.hide(false); card.w.shell.show(true); card.part.resume(e); } else if (e.as === 'desk') { await this.desk(e.page || undefined); this.large!.part.back(e); } else { await this.sheet(); this.paper!.part.back(e); this.one(); }
  }

  // what a name shows -------------------------------------------------------------------------------------------------

  private glance: Open<Peek> | null = null;
  private away = 0;
  private taking = false;
  private peek(what: HTMLElement | null, tab: HTMLElement | null, takes = false): void {
    const g = this.glance;
    if (!g) return;
    clearTimeout(this.away);
    if (!what || !tab) { this.away = window.setTimeout(() => { g.w.shell.hide(); g.part.show(null); if (this.taking) { this.taking = false; g.w.shell.through(true); } }, this.taking ? 0 : 60); return; }
    const a = this.area, r = tab.getBoundingClientRect(), mid = this.at.y + r.top + r.height / 2;
    // How tall it may be goes by the screen: its window is still as large as what was in it before.
    g.w.document.documentElement.style.setProperty('--vh', `${a.h / 100}px`);
    const size = g.part.show(what, takes);
    if (this.horizontal) {
      const w = Math.min(a.w, takes ? size.w : PEEK), h = Math.min(size.h + (takes ? 0 : 16), a.h - this.at.h);
      g.w.shell.place({ x: clamp(this.at.x + r.left + (r.width - w) / 2, a.x, a.x + a.w - w),
        y: mem.own.side === 'top' ? this.at.y + this.at.h : this.at.y - h, w, h });
      if (!takes) g.part.at(0);
      g.w.shell.through(!takes); this.taking = takes;
    } else if (takes) {
      // Its headings take what is carried: the window is there only where they are.
      const w = Math.min(size.w, 520), h = Math.min(size.h, a.h - 20);
      g.w.shell.place({ x: this.left ? this.at.x + this.at.w : this.at.x - w, y: clamp(mid - Math.min(h / 2, 80), a.y + 10, a.y + a.h - h - 10), w, h });
      g.w.shell.through(false); this.taking = true;
    } else {
      g.w.shell.place({ x: this.left ? this.at.x + this.at.w : this.at.x - PEEK, y: a.y, w: PEEK, h: a.h });
      g.part.at(clamp(mid - a.y - Math.min(size.h / 2, 80), 10, Math.max(10, a.h - size.h - 10)));
    }
    g.w.shell.show(false);
  }
  /** Where nothing is heard of a pointer that only passes over, the app says where it is. */
  private passing: Element | null = null;
  private passes(p: { x: number; y: number } | null): void {
    const el = p && document.elementFromPoint(p.x - this.at.x, p.y - this.at.y), on = el && this.strip.el.contains(el) ? el : null;
    if (on === this.passing) return;
    this.passing = on;
    if (on) on.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: p!.x - this.at.x, clientY: p!.y - this.at.y })); else this.strip.el.dispatchEvent(new PointerEvent('pointerleave'));
  }

  // the sheet ---------------------------------------------------------------------------------------------------------

  private sheets: Promise<Open<Held>>;
  private paper: Open<Held> | null = null;
  private out = false;
  /** It came out for something that is being carried, and goes back when that has gone. */
  private lent = false;
  private go(to: string, how = 'here'): void {
    if (to === 'cards') { this.hide(!this.hid); return; }
    if (to === 'sought') { void this.back(); return; }
    // The Library and the settings are tabs of the main window; and so is a name, while that window is the one being worked in.
    if (to === 'wall' || to === 'when' || to === 'later' || SETTINGS.test(to) || how === 'desk' || how === 'beside' || (this.wide && this.with === this.large?.w)) { void this.desk(to); return; }
    // Pressed again, it goes back.
    if (this.out && !this.lent && !carrying() && this.paper!.part.has(to)) { this.tuck(); return; }
    void this.sheet(to, !carrying());
  }
  /** Something from another app rests on a name: its page comes out for that, shown and not in front, and goes back when the pointer has gone (watch). */
  private lend(to: string): void { if (!(this.out && this.paper?.part.has(to))) void this.sheet(to, false); }
  /** `on`: where in it someone wants to write. */
  async sheet(to?: string, keys = true, on?: Spot): Promise<void> {
    const { w, part } = await this.sheets;
    if (!this.out) this.fit();
    if (to) part.go(to, keys, on);
    // Not for a page that is only lent for a moment, as something is carried over its name.
    if (keys) this.one(to);
    w.document.documentElement.removeAttribute('data-away');
    w.shell.show(keys);
    part.slide(true);
    this.out = true;
    this.lent = !keys;
    if (this.lent) void this.watch();
    this.marks();
  }
  /** A page is in one window, at the edge or over the other apps: what floats and is out at the edge now is put away there. */
  private one(to?: string): void {
    const shown = this.paper?.part.loose()?.what;
    for (const c of [...this.cards.values()]) if (c.part.written && (c.part.what === shown || (to && c.part.what === to))) this.settled(c.w, true);
  }
  private fit(): void {
    // It stands clear of the names, a window of its own in front of them: nothing of it lies under or against them.
    const a = this.area, flat = this.horizontal, wide = clamp(mem.own.width, 320, a.w * .92 - (flat ? 0 : this.at.w + CLEAR));
    this.paper?.w.document.body.style.setProperty('--edge', '0px');
    if (flat) {
      this.paper?.w.shell.place({ x: Math.round(clamp(this.at.x + (this.at.w - wide) / 2, a.x, a.x + a.w - wide) - SHADE), y: a.y + (mem.own.side === 'top' ? this.at.h + CLEAR : 0), w: wide + 2 * SHADE, h: a.h - this.at.h - CLEAR });
      this.paper?.part.stand(0); return;
    }
    this.paper?.w.shell.place({ x: this.left ? a.x + this.at.w + CLEAR : a.x + a.w - this.at.w - CLEAR - wide - SHADE, y: a.y, w: wide + SHADE, h: a.h }); this.paper?.part.stand(this.at.y - a.y);
  }
  tuck(): void {
    if (!this.out || !this.paper) return;
    const { w, part } = this.paper;
    this.out = false; this.lent = false;
    part.slide(false);
    setTimeout(() => { if (!this.out) w.shell.hide(); }, 170);
    // A film that plays there is paused with its page put away, and goes on from there when it is pressed next: nothing comes to float by itself.
    if (part.plays()) part.pause();
    this.marks();
  }
  /** Out for what is carried: back once the pointer has been elsewhere for a moment. */
  private async watch(): Promise<void> {
    for (let since = performance.now(); this.lent && this.out;) {
      await new Promise((r) => setTimeout(r, 200));
      const p = await shell!.pointer(), inside = this.paper!.part.covers(p.x, p.y) || [window, ...(this.taking ? [this.glance!.w] : [])].some((w) => p.x >= w.screenX && p.x < w.screenX + w.innerWidth && p.y >= w.screenY && p.y < w.screenY + w.innerHeight);
      if (inside) since = performance.now(); else if (this.lent && performance.now() - since > 800) this.tuck();
    }
  }

  // the desk ----------------------------------------------------------------------------------------------------------

  private desks: Promise<Open<Held>> | null = null;
  private large: Open<Held> | null = null;
  private wide = false;
  async desk(to?: string, beside?: string, on?: Spot): Promise<void> {
    this.desks ??= this.open<Held>('desk');
    this.large = await this.desks;
    const { w, part } = this.large;
    // The tabs that the page at the edge made only waited: the one in front is drawn now.
    part.desk.tabs?.wake();
    if (!this.wide) {
      const a = this.area, [x, y, wide, tall] = mem.own.desk.split(',').map(Number), whole = Number.isFinite(tall) && this.all.some((s) => x + wide > s.x + 80 && x < s.x + s.w - 80 && y >= s.y - 4 && y < s.y + s.h - 60);
      w.shell.place(whole ? { x, y, w: wide, h: tall } : { x: a.x + a.w * .07, y: a.y + a.h * .05, w: a.w * .86, h: a.h * .9 });
    }
    // Never empty: asked for with nothing, and holding nothing, it shows the Library.
    if (to) part.go(to, true, on); else if (!beside && !part.desk.places.length) part.go('wall', true);
    if (beside) part.go(beside, true);
    w.shell.show(true);
    this.wide = true;
    if (this.out) { if (mem.own.stay) this.came = this.paper!.part.desk.places[0]; this.tuck(); }
    this.marks();
  }
  // the tabs ---------------------------------------------------------------------------------------------------------

  /** One list: the main window holds it (also while it is put away), and the page at the edge shows it over itself. */
  tabs(): Listed[] { return this.large?.part.desk.tabs?.list() ?? []; }
  tab(to: string, after = ''): void { this.desks ??= this.open<Held>('desk'); void this.desks.then((d) => { this.large = d; d.part.desk.tabs?.lead(to, after); }); }
  shutTab(place: string): void { this.large?.part.desk.tabs?.shutAt(place); }
  listed(): void { this.paper?.part.listed(); }

  /** What was out before the large window came, for when that is put away. */
  private came = '';
  private returns(): void {
    const { came } = this; this.came = '';
    if (came) void this.sheet(came);
  }

  // cards -------------------------------------------------------------------------------------------------------------

  private cards = new Map<Window, Card>();
  private spare: Open<Floating> | null = null;
  private hid = false;
  private first = true;
  /** One is always ready, so that what is pulled off is there at once. */
  private async card(): Promise<Open<Floating>> {
    const c = this.spare ?? await this.open<Floating>('card');
    this.spare = null;
    setTimeout(() => { if (!this.spare) void this.open<Floating>('card').then((x) => { if (this.spare) x.w.shell.shut(); else this.spare = x; }); }, this.first ? 0 : 300);
    return c;
  }
  private nth = 0;
  /** `keys`: it has the keyboard at once. */
  private put(c: Open<Floating>, box: Box, keys = false): void {
    if (this.hid) this.hide(false);
    c.w.shell.place(box);
    c.w.shell.show(keys);
    this.cards.set(c.w, { ...c, box, n: this.cards.get(c.w)?.n ?? ++this.nth });
    this.changed();
    this.faints();
  }
  /** Never where it could not be reached. */
  private inside(b: Box): Box { const a = this.all.find((s) => b.x + b.w / 2 >= s.x && b.x + b.w / 2 < s.x + s.w && b.y + 10 >= s.y && b.y < s.y + s.h) ?? this.area; return { ...b, x: clamp(b.x, a.x - b.w + 60, a.x + a.w - 60), y: clamp(b.y, a.y, a.y + a.h - 40) }; }
  private changed(): void {
    this.strip.floats = !this.cards.size ? '' : this.hid ? 'hidden' : 'seen';
    this.strip.draw(); this.marks(); this.viewTabs();
    clearTimeout(this.saving);
    this.saving = window.setTimeout(() => { if (!this.first) void mem.setOwn({ cards: [...this.cards.values()].map(({ part, box }) => ({ what: part.what, ...box, ...(part.viewed ? { view: true } : {}) })) }); }, 400);
  }
  private saving = 0;
  private hide(on: boolean): void { this.hid = on; for (const { w, away } of this.cards.values()) if (on) w.shell.hide(); else if (!away) w.shell.show(false); this.changed(); }
  settled(w: Window, away = false): void {
    const c = this.cards.get(w);
    if (away && w === this.paper?.w) { this.tuck(); return; }
    if (away && w === this.large?.w) { for (const k of this.cards.values()) if (k.small) k.part.unfill(); this.wide = false; this.large.part.desk.tabs?.rest(); this.large.w.shell.hide(); this.marks(); this.returns(); return; }
    if (!c) return;
    if (away) { this.cards.delete(w); this.keyed.delete(w); this.tabbed.delete(w); c.w.shell.hide(); c.part.clear(); if (this.spare) c.w.shell.shut(); else this.spare = c; this.changed(); return; }
    // Its window says where it is a moment after it was put there.
    setTimeout(() => { if (this.cards.get(w) !== c || c.small) return; c.box = { x: w.screenX, y: w.screenY, w: w.innerWidth, h: w.innerHeight }; this.changed(); }, 250);
  }

  // viewers -----------------------------------------------------------------------------------------------------------

  /** The viewers that are open, the oldest first: each is a card. */
  private get views(): Card[] { return [...this.cards.values()].filter((c) => c.part.viewer).sort((a, b) => a.n - b.n); }
  /** The main window has a tab for each. */
  private viewTabs(): void { this.large?.part.viewers(this.views.map((c) => ({ n: c.n, name: c.part.viewer!.name, up: !c.away && !this.hid, fills: !!c.small }))); }
  /** One item in a viewer of its own: a window beside what was pressed, on the screen it was pressed on, a little off from the others. One more than there may be: the oldest that was not written in gives way. */
  async view(id: string, from: From): Promise<void> {
    const t = mem.things.get(id);
    if (!t || t.gone) return;
    const old = oldest(this.views.map((c) => ({ c, wrote: c.part.viewer!.wrote })));
    if (old) this.settled(old.c.w, true);
    const card = await this.card(), at = from.at, x = at ? (at.left + at.right) / 2 : -1, y = at ? (at.top + at.bottom) / 2 : -1, a = this.all.find((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) ?? this.area;
    card.part.show(`t:${id}`, undefined, { ...from, at: null });
    // Not under the strip at the edge of the screen.
    const room = { x: a.x + (this.left ? 36 : 0), y: a.y, w: a.w - 36, h: a.h };
    this.put(card, placed(at, room, from.of ?? a, this.views.filter((c) => !c.away).map((c) => c.box)), true);
  }
  /** A viewer's tab was pressed: it is put away, or shown again where and as it was; or closed. */
  viewer(n: number, does: 'turn' | 'shut'): void {
    const c = this.views.find((k) => k.n === n);
    if (!c) return;
    if (does === 'shut') { this.settled(c.w, true); return; }
    if (this.hid) { c.away = false; this.hide(false); c.w.shell.show(true); return; }
    c.away = !c.away;
    if (c.away) c.w.shell.hide(); else c.w.shell.show(true);
    this.changed();
  }
  /** A viewer shows another item, or was written in. */
  viewed(): void { this.viewTabs(); }
  /** A viewer is as large as the main window, over it (with that window away: as the screen); and back where and as it was. */
  fill(w: Window, on: boolean): void {
    const c = this.cards.get(w), l = this.wide ? this.large?.w : undefined, a = this.area;
    if (!c || on === !!c.small) return;
    if (on) { c.small = { x: w.screenX, y: w.screenY, w: w.innerWidth, h: w.innerHeight }; c.w.shell.place(l ? { x: l.screenX, y: l.screenY, w: l.innerWidth, h: l.innerHeight } : { x: a.x, y: a.y, w: a.w, h: a.h }); } else { c.w.shell.place(c.small!); delete c.small; }
    this.changed();
  }
  /** A film or a sound began in a window: one is heard at a time, so what plays in another stands still. */
  playing(w: Window): void {
    for (const c of this.cards.values()) if (c.w !== w) c.part.pause();
    for (const s of [this.paper, this.large]) if (s && s.w !== w && s.part.plays()) s.part.pause();
  }
  keep(w: Window): void { const c = this.cards.get(w); if (!c) return; keep(carryOf(c.part.what)); this.settled(w, true); }
  /** Over the other apps, beside the names. */
  private aside(what: string, line = ''): void { const a = this.area; void this.float(line ? { ...carryOf(what), kept: line } : carryOf(what), this.left ? a.x + 90 : a.x + a.w - 460, this.at.y + 20); }
  /** `from`: it was a tab of the main window, at this moment of its film and this far down. */
  async float(c: Carry, x: number, y: number, from?: { t?: number; down?: number }): Promise<void> {
    const all = !c.lines.length && !c.things.length && !c.place ? (await written(c)).map((id) => `n:${id}`) : floats(c);
    let n = 0;
    for (const what of all.slice(0, 8)) {
      const had = [...this.cards.values()].find((k) => k.part.what === what && !k.part.viewed), card = had ?? await this.card(), size = had?.box ?? card.part.show(what, from?.t !== undefined ? { t: from.t } : undefined);
      if (from) { this.tabbed.add(card.w); if (!had && from.down) card.part.goesOn(from.down, false); }
      this.put(card, this.inside({ w: size.w, h: size.h, x: x - 24 + n * 26, y: y - 12 + n * 26 }));
      n++;
    }
    if (this.out && !this.lent && all.some((what) => this.paper!.part.has(what))) this.tuck();
  }
  /** Those that were tabs of the main window before they floated: Dock makes them tabs again. */
  private tabbed = new Set<Window>();
  /** Back where it came from: a tab of the main window when it was one or while that window is open, else the page at the edge. It is in one place: what floated is put away. */
  redock(w: Window): void {
    const c = this.cards.get(w);
    if (!c) return;
    // A viewer is a window of its own and nothing else: there is nowhere for it to go back to.
    if (!c || c.part.viewed) return;
    const { what } = c.part, tab = this.wide || this.tabbed.has(w);
    this.settled(w, true);
    if (tab) void this.desk(what); else void this.sheet(what);
  }
  async lift(e: PointerEvent, on: Element): Promise<void> {
    const s = this.paper, was = this.out && s ? s.part.loose() : null;
    if (!s || !was) return;
    const keys = this.with === s.w, had = [...this.cards.values()].find((k) => k.part.what === was.what);
    // Let go while a window for it is still being made: it stays where it is.
    let up = false; const gone = (): void => { up = true; };
    s.w.addEventListener('pointerup', gone, { once: true });
    const card = had ?? await this.card();
    s.w.removeEventListener('pointerup', gone);
    if (up || !this.out) { if (!had) { if (this.spare) card.w.shell.shut(); else this.spare = card; } return; }
    // A film that plays goes on where it was.
    const film = s.part.plays();
    if (film) s.part.stop();
    const liked = had ? had.box : card.part.show(was.what, film && was.what === `t:${film.id}` ? { t: film.t } : undefined);
    // A page is as large as it was at the edge; a picture or a film has its own shape. Held where the hand took it.
    const a = this.area, size = card.part.written ? { w: was.box.w, h: clamp(was.box.h, 160, a.h - 60) } : { w: liked.w, h: liked.h }, at = { x: clamp(e.screenX - was.box.x, 12, size.w - 12), y: clamp(e.screenY - was.box.y, 4, 18) };
    card.w.shell.place({ x: e.screenX - at.x, y: e.screenY - at.y, ...size });
    card.part.goesOn(was.down, false);
    // Its window at the edge is still what hears the hand: it is put away when that has let go.
    this.out = false; this.lent = false;
    s.part.slide(false);
    this.marks();
    const stays = await this.carry(card, size, carryOf(was.what), e, on, at);
    if (!this.out) s.w.shell.hide();
    if (stays) { this.put(card, stays.box); card.part.goesOn(was.down, keys); if (keys) card.w.shell.show(true); }
    else if (this.cards.has(card.w)) this.settled(card.w, true);
    else { card.w.shell.hide(); card.part.clear(); if (this.spare) card.w.shell.shut(); else this.spare = card; }
  }

  // in the hand -------------------------------------------------------------------------------------------------------

  /** Pulled off the edge, it is in the hand as it will be: over the other apps it is put down there, over a page it goes in. */
  private async pull(c: Carry, e: PointerEvent, tab: HTMLElement): Promise<void> {
    const what = floats(c)[0], on = this.spare ?? await this.card();
    this.spare = null;
    if (!what) return;
    const size = on.part.show(what), at = { x: this.left ? 24 : size.w - 24, y: 12 };
    on.w.shell.place({ x: e.screenX - at.x, y: e.screenY - at.y, ...size });
    const stays = await this.carry(on, size, c, e, tab, at);
    if (stays) { this.put(on, stays.box); if (c.kept) unhand(c.kept); } else { on.w.shell.hide(); on.part.clear(); if (this.spare) on.w.shell.shut(); else this.spare = on; }
    if (!this.spare) void this.open<Floating>('card').then((x) => { if (this.spare) x.w.shell.shut(); else this.spare = x; });
  }
  async hold(w: Window, c: Carry, e: PointerEvent, at = { x: 24, y: 12 }): Promise<void> {
    const card = this.cards.get(w);
    if (!card) return;
    const stays = await this.carry(card, card.box, c, e, e.target as Element, at);
    if (stays) { card.box = { ...card.box, x: stays.box.x, y: stays.box.y }; this.changed(); } else this.settled(w, true);
  }
  /** Goes with the pointer until it is let go. Where it stays; or nothing, when a page or the edge took it. */
  private carry(card: Open<Floating>, size: { w: number; h: number }, c: Carry, e: PointerEvent, on: Element, at: { x: number; y: number }): Promise<{ box: Box } | null> {
    const from = on.ownerDocument.defaultView as Ours, w = card.w, box = { x: 0, y: 0, w: size.w, h: size.h };
    let over: { w: Ours; el: Element } | null = null, takes = false, last = e;
    mem.carry = c;
    this.faints();
    for (const x of this.ours()) x.document.documentElement.classList.add('carrying');
    try { on.setPointerCapture(e.pointerId); } catch { /* let go already */ }
    this.shape();
    const move = (m: PointerEvent): void => {
      last = m;
      box.x = m.screenX - at.x; box.y = m.screenY - at.y;
      const now = this.under(m.screenX, m.screenY, w);
      if (over && over.el !== now?.el) this.say('dragleave', over, m, c, now?.w === over.w ? now.el : null);
      over = now;
      takes = now ? this.say('dragover', now, m, c) : false;
      card.part.small(takes ? at : null);
      w.shell.place(box);
    };
    move(e);
    w.shell.show(false);
    return new Promise((done) => {
      const end = (m: PointerEvent): void => {
        for (const k of ['pointermove', 'pointerup', 'pointercancel'] as const) from.removeEventListener(k, k === 'pointermove' ? move : end);
        if (m.type === 'pointerup') move(m); else takes = false;
        if (takes && over) this.say('drop', over, last, c); else if (over) this.say('dragleave', over, last, c, null);
        mem.carry = null;
        for (const x of this.ours()) { x.document.documentElement.classList.remove('carrying'); x.dispatchEvent(new x.DragEvent('dragend', { dataTransfer: new x.DataTransfer() })); }
        card.part.small(null);
        this.shape();
        done(takes ? null : { box: this.inside(box) });
      };
      for (const k of ['pointermove', 'pointerup', 'pointercancel'] as const) from.addEventListener(k, k === 'pointermove' ? move : end);
    });
  }
  private ours(): Ours[] { return [...(this.glance ? [this.glance.w] : []), window as unknown as Ours, ...(this.paper ? [this.paper.w] : []), ...[...this.cards.values()].reverse().map((c) => c.w), ...(this.large ? [this.large.w] : [])]; }
  /** What of ours is under the pointer: only what is seen there. */
  private under(x: number, y: number, not: Window): { w: Ours; el: Element } | null {
    for (const w of this.ours()) {
      if (w === not || (w === this.glance?.w && !this.taking) || (w === this.paper?.w && !this.out) || (w === this.large?.w && !(this.wide && this.with === w)) || (this.hid && this.cards.has(w))) continue;
      const own = w === (window as unknown as Ours) ? this.at : { x: w.screenX, y: w.screenY }, el = w.document.elementFromPoint(x - own.x, y - own.y);
      if (el && el !== w.document.documentElement && el !== w.document.body) return { w, el };
    }
    return null;
  }
  /** The pages know only of what is dragged by the system: they are told the same way. True when it would be taken. */
  private say(what: 'dragover' | 'dragleave' | 'drop', { w, el }: { w: Ours; el: Element }, m: PointerEvent, c: Carry, to: Element | null = null): boolean {
    const own = w === (window as unknown as Ours) ? this.at : { x: w.screenX, y: w.screenY }, dataTransfer = new w.DataTransfer();
    dataTransfer.setData('application/x-outline', JSON.stringify(c));
    const e = new w.DragEvent(what, { bubbles: true, cancelable: true, composed: true, clientX: m.screenX - own.x, clientY: m.screenY - own.y, screenX: m.screenX, screenY: m.screenY, shiftKey: m.shiftKey, altKey: m.altKey, ctrlKey: m.ctrlKey, metaKey: m.metaKey, relatedTarget: to, dataTransfer });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  }

  // the strip itself --------------------------------------------------------------------------------------------------

  /** Taken along the side, or to the other side, or to another screen: it stays at the side that is nearest. */
  private take(e: PointerEvent): void {
    const dx = e.screenX - this.at.x, dy = e.screenY - this.at.y, on = e.target as Element, { w, h } = this.at;
    on.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent): void => { this.at.x = m.screenX - dx; this.at.y = m.screenY - dy; shell!.place({ x: this.at.x, y: this.at.y }); }, end = (m: PointerEvent): void => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (m.type === 'pointercancel') { this.stand(); return; }
      const a = this.all.find((s) => m.screenX >= s.x && m.screenX < s.x + s.w && m.screenY >= s.y && m.screenY < s.y + s.h) ?? this.area;
      const x = m.screenX - a.x, y = m.screenY - a.y;
      const horizontal = Math.min(y, a.h - y) < Math.min(x, a.w - x);
      const side = horizontal ? (y < a.h / 2 ? 'top' : 'bottom') : (x < a.w / 2 ? 'left' : 'right');
      const along = horizontal ? (this.horizontal ? this.at.x + w / 2 - a.x : x) / a.w : (this.horizontal ? y : this.at.y + h / 2 - a.y) / a.h;
      void mem.setOwn({ side, along: clamp(along, 0, 1), spot: `${Math.round(a.x + a.w / 2)},${Math.round(a.y + a.h / 2)}` });
      this.layout();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
  private async ask(tab: HTMLElement | null): Promise<void> {
    const line = tab?.dataset.line, to = tab?.dataset.to, own = mem.own, starts = await shell!.starts();
    const does = await shell!.menu([
      ...(to === 'sought' ? [{ name: 'Cancel look-up', is: 'over' }, { name: '-', is: '' }] : []), ...(line ? [{ name: 'Unpin', is: 'off' }] : []), ...(to && !/^(wall|when|looks|where|cards|new|sought)$/.test(to) ? [{ name: 'Open in main window', is: 'large' }, { name: 'Pop out', is: 'float' }, { name: '-', is: '' }] : []),
      { name: 'Strip position', is: '', of: ['left','right','top','bottom'].map(side => ({ name: side[0].toUpperCase() + side.slice(1), one: true, on: own.side === side, is: side })) },
      { name: 'Tab size', is: '', of: [100,125,150,175,200].map(n => ({ name: n + '%', one: true, on: own.pinScale === n / 100, is: 'size' + n })) }, { name: 'Full-height page', on: own.tall === 'whole', is: 'tall' }, { name: 'Keep the page open when I switch apps', on: own.stay, is: own.stay ? 'goes' : 'stays' }, { name: 'Fade when not focused', on: own.faint, is: 'faint' }, { name: '-', is: '' }, ...(own.names ? [] : [{ name: 'Show the strip', on: false, is: 'names' }]), { name: `Outline in the ${MAC ? 'menu bar' : 'tray'}`, on: own.icon, is: 'icon' }, { name: 'Start with the computer', on: starts, is: 'starts' }, { name: 'Settings: Storage & sync', is: 'where' }, { name: '-', is: '' }, { name: `Hide until ${own.keys.open.replace(/Control/, MAC ? '⌃' : 'Ctrl').replace(/Alt/, MAC ? '⌥' : 'Alt').replace(/\+/g, MAC ? '' : '+')}`, is: 'gone' }, { name: 'Quit Outline', is: 'quit' },
    ]);
    if (does === 'off') unhand(line!);
    if (does === 'over') over();
    if (does === 'large') void this.desk(to);
    if (does === 'float') { this.aside(to!, line); if (line) unhand(line); }
    if (does?.startsWith('size')) { this.scale(Number(does.slice(4)) / 100); await mem.setOwn({ pinScale: own.pinScale }); }
    if (does === 'left' || does === 'right' || does === 'top' || does === 'bottom') { await mem.setOwn({ side: does }); this.layout(); }
    if (does === 'tall') { await mem.setOwn({ tall: own.tall === 'whole' ? 'fits' : 'whole' }); this.paper?.part.stand(); }
    if (does === 'goes' || does === 'stays') { void mem.setOwn({ stay: does === 'stays' }); this.leaves(); }
    if (does === 'faint') { void mem.setOwn({ faint: !own.faint }); this.leaves(); }
    if (does === 'icon') { void mem.setOwn({ icon: !own.icon }); this.named(); this.tell(); }
    if (does === 'names') void this.chosen('names');
    if (does === 'starts') void shell!.starts(!starts);
    if (does === 'where') void this.desk('where');
    if (does === 'gone') { this.gone = true; this.tuck(); this.named(); this.hide(true); this.tell(); }
    if (does === 'quit') { await mem.setOwn({}); shell!.quit(); }
  }
  asks(): void { void this.ask(null); }
  /** All of it is out of sight, until it is called. */
  private gone = false;
  /** The names are at the side; unless one has put them away, and comes to all of it by its sign in the bar. */
  private named(): void { const now = (mem.own.names || !mem.own.icon) && !this.gone; if (now === this.there) return; this.there = now; if (now) shell!.show(false); else shell!.hide(); }
  private there: boolean | null = null;
  private telling = 0;
  /** What stands in the menu of that sign: the day, the outlines in the order they have at the side, and what the keys do. It says where something is that nobody has looked at. */
  private tell(): void {
    clearTimeout(this.telling);
    this.telling = window.setTimeout(() => {
      const { icon, names, keys } = mem.own, late = (to: string): number => mem.unseen(to).length, day = mem.unseenLater(), libs = this.strip.used(), fresh = [...(day ? [LATER] : []), ...libs.filter((l) => late(`l:${l.id}`)).map((l) => l.name)];
      const row = (name: string, n: number, is: string, press?: string): Choice => ({ name: n ? `${name}  (${n} new)` : name, is, keys: press });
      shell!.bar(icon ? {
        fresh: fresh.length > 0, says: fresh.length ? `Outline: something new in ${fresh.slice(0, 3).join(', ')}` : 'Outline',
        menu: [
          row('Open Outline', 0, 'open', keys.open), row('Library', 0, 'find'), row('Library by date', 0, 'when'), row('-', 0, ''),
          row(LATER, day, 'later'),
          ...libs.slice(0, 16).sort((a, b) => (a.pos < b.pos ? -1 : 1)).map((l) => row(cut(l.name, 48), late(`l:${l.id}`), `l:${l.id}`)), row('New outline', 0, 'new'), row('-', 0, ''),
          row('Keep what was copied', 0, 'keep', keys.keep), row('Keep a part of the screen', 0, 'snip', keys.snip), row('-', 0, ''),
          { name: 'Show the strip', on: names && !this.gone, is: 'names' }, row('Quit Outline', 0, 'quit'),
        ],
      } : null);
    }, 300);
  }
  /** Something was chosen there, or the sign itself was pressed. */
  private async chosen(is: string): Promise<void> {
    // The press took the keys from the page, and that has just gone back for it: it was to go.
    if (is === 'open') { if (this.out) this.tuck(); else if (performance.now() - this.went > 500) this.come(); }
    if (is === 'when' || is === 'later') void this.desk(is);
    if (is === 'find') void this.desk('wall');
    if (is === 'new' || is.startsWith('l:')) void this.sheet(is);
    if (is === 'keep' || is === 'snip') void this.key(is);
    if (is === 'names') { const on = !(mem.own.names && !this.gone); if (on && this.gone) { this.gone = false; if (this.cards.size) this.hide(false); } void mem.setOwn({ names: on }); this.named(); this.tell(); }
    if (is === 'quit') { await mem.setOwn({}); shell!.quit(); }
  }
  /** The page at the edge, with what it held, or else the outline that was written in last. With no outline at all there is nothing to hold: the Library, in the main window. */
  private come(): void { const held = this.paper ? this.shown.get(this.paper.w)?.[0] : '', to = held || home(); if (to) void this.sheet(held ? undefined : to); else void this.desk(); }
  private async key(what: string): Promise<void> {
    if (this.gone) { this.gone = false; this.named(); this.tell(); if (this.cards.size) this.hide(false); }
    if (what === 'open') { if (this.out && this.with === this.paper?.w) this.tuck(); else if (mem.errand) void this.back(); else this.come(); }
    // What was copied last, wherever that was; and a part of the screen.
    if (what === 'keep') await this.caught(await takeCopied());
    if (what === 'snip') { const got = await this.snip(); if (got) await this.caught({ lines: [], things: [await takeUrl(got.image, { kind: 'picture', title: got.title, via: 'screen' })] }); }
  }
  private snips: Promise<Open<Snip>> | null = null;
  private async snip(): Promise<{ image: string; title: string } | null> {
    if (MAC) return shell!.snip();
    const { w, part } = await (this.snips ??= this.open<Snip>('snip')), p = await shell!.pointer(), { all } = this.all.find(({ all: a }) => p.x >= a.x && p.x < a.x + a.w && p.y >= a.y && p.y < a.y + a.h) ?? this.area;
    w.shell.place(all);
    w.shell.show(true);
    const box = await part.ask();
    w.shell.hide();
    return box && shell!.snip({ x: all.x + box.x, y: all.y + box.y, w: box.w, h: box.h });
  }
}

/** The narrow window at the side. */
export async function begin(): Promise<void> { dress(); new Side(await shell!.areas()); }

/** What the window beside the strip shows, for the edge to fill. */
export function peek(): Peek {
  const box = document.createElement('div');
  box.className = 'peek'; box.hidden = true;
  document.body.append(box);
  return {
    show(what, takes = false) { box.hidden = !what; box.classList.toggle('takes', takes); if (!what) { box.replaceChildren(); return { w: 0, h: 0 }; } box.replaceChildren(what); if (takes) box.style.top = '0'; return { w: box.offsetWidth, h: box.offsetHeight }; },
    at(top) { box.style.top = `${top}px`; },
  };
}
