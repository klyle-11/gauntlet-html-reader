// The sheet as it stands at the side of the screen: as tall as what is on it, or as the screen, or as one pulled it. Its
// scroll bar floats outside it, on the side away from the names, over whatever is there. The window is as tall as the
// screen all the while, and only what is in it grows; where the sheet is not, what is beneath is seen and gets the press.
import { clamp, dayOf } from '../core/bits.ts';
import type { Desk } from './desk.ts';
import { h, MAC } from './draw.ts';
import type { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { shell, type Box } from './shell.ts';
import { here, sides } from './window.ts';

/** Room beside the sheet, in its window: for its shadow and its scroll bar. */
export const SHADE = 28;
const LEAST = { w: 320, h: 110 };

export class Panel {
  private readonly desk: Desk; private readonly looks: Looks;
  private readonly bar = h('div.bar', { hidden: true }, h('i'));
  private readonly root = document.documentElement;
  /** Where the names begin at the side: the sheet begins beside them, for as long as there is room under that. */
  private from = 0;

  constructor(desk: Desk, looks: Looks) {
    this.desk = desk; this.looks = looks;
    // Before the page: what stands last on the desk keeps clear of the names.
    desk.el.prepend(this.bar, ...([-1, 1] as const).flatMap((x) => sides([[x, 0], [x, -1], [x, 1]], this.pulling())), ...sides([[0, -1], [0, 1]], this.pulling()));
    for (const el of desk.el.querySelectorAll<HTMLElement>(':scope > .side:not([data-y="0"])')) el.addEventListener('dblclick', () => this.turn());
    this.bar.addEventListener('pointerdown', (e) => this.hold(e));
    addEventListener('scroll', () => this.moved(), { capture: true, passive: true });
    this.sized.observe(desk.el);
    // What comes up over the sheet, or hangs out of it, is there for the pointer as well: names, the ways out, a day.
    for (const el of [document.body, looks.el]) this.seen.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden', 'style'] });
    if (MAC) {
      // While something is held in it the pointer may leave the sheet, and is still the sheet's.
      addEventListener('pointerdown', () => { shell!.shape([{ x: 0, y: 0, w: innerWidth, h: innerHeight }]); }, true);
      for (const k of ['pointerup', 'pointercancel', 'dragstart']) addEventListener(k, () => this.shape(true), true);
    }
    addEventListener('resize', () => this.fit());
    this.stand();
  }

  // how tall ------------------------------------------------------------------------------------------------------------

  /** Whole: as tall as the screen. Fits: as tall as what is on it, until that is taller than the screen, and scrolls. By hand: as one pulled it. */
  private get way(): 'whole' | 'fits' | 'hand' { const t = mem.own.tall; return t === 'whole' ? 'whole' : /^\d+,\d+$/.test(t) ? 'hand' : 'fits'; }
  stand(from = this.from): void {
    this.from = from;
    const { way } = this, [top, tall] = way === 'hand' ? mem.own.tall.split(',').map(Number) : [way === 'fits' ? from : 0, 0];
    this.root.dataset.tall = way;
    // On the body: how it looks is written on the root, all at once.
    document.body.style.setProperty('--top', `${top}px`); document.body.style.setProperty('--tall', `${tall}px`);
    if (way !== 'fits') this.page?.unroll();
    this.fit();
    this.onTurn();
  }
  /** One or the other; from a height of one's own, back to as tall as what is on it. */
  turn(): void { const tall = this.way === 'fits' ? 'whole' : 'fits'; void mem.setOwn({ tall }); this.stand(); if (tall === 'fits') this.roll(); }
  get whole(): boolean { return this.way === 'whole'; }
  onTurn: () => void = () => {};

  private get page() { const v = this.desk.main.view; return v.page && v.el === v.page.el ? v.page : undefined; }
  /** Today by itself, while it is short: the days before it are there as soon as one goes up to them. */
  roll(): void { if (this.way === 'fits' && this.page?.place === 'days') { this.page.roll(); this.fit(); } }

  private last: Element[] = [];
  /** Another place is on it: that is what it is as tall as from now on. */
  turned(): void {
    const { page } = this, { view } = this.desk.main, now = [this.desk.el, page?.view.dom ?? view.el].filter((x): x is HTMLElement => !!x);
    // Everything there is, looked through: that would be another height at every letter.
    this.root.toggleAttribute('data-fills', !!(view.wall || view.site));
    for (const el of this.last) if (!now.includes(el as HTMLElement)) this.sized.unobserve(el);
    for (const el of now) if (!this.last.includes(el)) this.sized.observe(el);
    this.last = now;
    this.seen.disconnect();
    for (const el of [document.body, this.looks.el]) this.seen.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden', 'style'] });
    this.seen.observe(this.desk.main.el, { childList: true, subtree: false });
    this.seen.observe(this.desk.main.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
    this.fit();
  }
  private readonly sized = new ResizeObserver(() => this.fit());
  private readonly seen: MutationObserver = new MutationObserver((all) => {
    // The list of names comes and goes by itself once it is there.
    for (const m of all) if (m.target === document.body) for (const el of m.addedNodes) if (el instanceof HTMLElement && el.matches('.names, .dock')) this.seen.observe(el, { attributes: true, attributeFilter: ['hidden', 'style'] });
    this.shape();
  });
  /** What is on it is taller than the screen: there is room at its end again, for the pencil not to be at the very bottom. */
  private fit(): void {
    const paper = this.page?.view.dom;
    if (paper && this.way === 'fits') { const own = paper.offsetHeight - parseFloat(getComputedStyle(paper).paddingBottom); this.root.toggleAttribute('data-long', this.desk.main.head.offsetHeight + own + 26 > innerHeight); } else this.root.removeAttribute('data-long');
    this.draw(); this.shape();
  }

  /** Taken hold of at any side or corner, it is as wide and as tall as one wants it from then on. */
  private pulling(): Parameters<typeof sides>[1] {
    let was = '';
    return {
      least: LEAST, from: () => { was = `${mem.own.width} ${mem.own.tall}`; const { x, y, w, h: tall } = this.box; return { x: screenX + x, y: screenY + y, w, h: tall }; },
      pulled: (to, x, y) => {
        if (x) { mem.own.width = Math.round(Math.min(to.w, screen.availWidth * .92)); const { side } = mem.own, flat = side === 'top' || side === 'bottom'; shell!.place({ ...(side === 'left' ? {} : { x: Math.round(to.x) - SHADE }), w: mem.own.width + (flat ? 2 : 1) * SHADE }); }
        if (y) { const top = clamp(Math.round(to.y - screenY), 0, innerHeight - LEAST.h), stop = Math.min(innerHeight, Math.round(to.y + to.h - screenY)); mem.own.tall = `${top},${stop - top}`; this.stand(); }
      },
      done: () => { if (was !== `${mem.own.width} ${mem.own.tall}`) void mem.setOwn({ width: mem.own.width, tall: mem.own.tall }); },
    };
  }

  // where it is there -------------------------------------------------------------------------------------------------

  /** Where it stands in its window, also while it slides in. */
  get box(): Box { const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: tall } = this.desk.el; return { x, y, w, h: tall }; }
  private get parts(): Box[] {
    const { x, y, w, h: tall } = this.box, over = [...document.querySelectorAll<HTMLElement>('.looks, .names, .dock, .ways, .weave .said')].filter((el) => el.offsetWidth && !el.hidden).map((el) => { const r = el.getBoundingClientRect(); return { x: r.x - 14, y: r.y - 10, w: r.width + 28, h: r.height + 34 }; });
    // Its shadow falls to the side and below; without paper it has none, and only the bar is beside it.
    const rim = mem.own.solid < 1 ? 2 : 30;
    // Where it is kept, by itself: the page is not there, for the eye or for the pointer.
    if (document.documentElement.hasAttribute('data-alone')) return over;
    return [{ x: x - SHADE, y: y - Math.min(rim, 10), w: w + 2 * SHADE, h: tall + Math.min(rim, 10) + rim }, ...over];
  }
  private told = '';
  private asked = 0;
  private shape(again = false): void {
    if (again) this.told = '';
    this.asked ||= requestAnimationFrame(() => { this.asked = 0; const { parts } = this, now = JSON.stringify(parts); if (now !== this.told) { this.told = now; shell!.shape(parts); } });
  }
  shown(): void { this.shape(true); }
  /** Whether something of it is at a place of the screen. */
  covers(x: number, y: number): boolean { const b = here(); return this.parts.some((p) => x >= b.x + p.x && x < b.x + p.x + p.w && y >= b.y + p.y && y < b.y + p.y + p.h); }

  // the bar -------------------------------------------------------------------------------------------------------------

  /** What scrolls on it now. */
  private get rolls(): HTMLElement | null { const v = this.desk.main.view, el = [v.el, v.page?.el].find((x) => x && x.scrollHeight - x.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)); return el ?? null; }
  private live = 0;
  private moved(): void {
    this.draw();
    if (this.bar.hidden) return;
    this.bar.classList.add('live');
    clearTimeout(this.live);
    this.live = window.setTimeout(() => this.bar.classList.remove('live'), 900);
  }
  private draw(): void {
    const el = this.rolls;
    this.bar.hidden = !el;
    if (!el) return;
    const top = el.getBoundingClientRect().top - this.desk.el.getBoundingClientRect().top, long = el.clientHeight - 12, thumb = Math.max(36, long * el.clientHeight / el.scrollHeight), at = (long - thumb) * el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
    this.bar.style.top = `${top + 6}px`; this.bar.style.height = `${long}px`;
    const i = this.bar.firstElementChild as HTMLElement;
    i.style.height = `${thumb}px`; i.style.translate = `0 ${at}px`;
  }
  /** Taken hold of, it goes with the hand; pressed elsewhere along it, it is there at once. */
  private hold(e: PointerEvent): void {
    const el = this.rolls, i = this.bar.firstElementChild as HTMLElement;
    if (e.button || !el) return;
    e.preventDefault(); e.stopPropagation();
    this.bar.setPointerCapture(e.pointerId);
    this.bar.classList.add('held');
    const page = this.page, let_go = (): void => { this.bar.onpointermove = this.bar.onpointerup = this.bar.onpointercancel = null; this.bar.classList.remove('held'); if (page) { page.pulled = false; el.dispatchEvent(new Event('scroll')); } };
    if (page) page.pulled = true;
    const r = i.getBoundingClientRect(), by = e.clientY >= r.top && e.clientY <= r.bottom ? e.clientY - r.top : r.height / 2;
    const to = (m: PointerEvent): void => { const b = this.bar.getBoundingClientRect(); el.scrollTop = (m.clientY - by - b.top) / Math.max(1, b.height - i.offsetHeight) * (el.scrollHeight - el.clientHeight); };
    to(e);
    this.bar.onpointermove = to;
    this.bar.onpointerup = this.bar.onpointercancel = let_go;
  }
}
/** Today, by its name as a place. */
export const today = (): string => `d:${dayOf(Date.now())}`;
