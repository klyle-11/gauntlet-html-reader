// The side panel of the main window: the Library or the settings, beside the page in front. One slot: the one takes the
// other's place. It has a head of its own with its name and its ×, and a divider at its left that is pulled; how wide one
// left it is kept. The tabs go on under it: switching them leaves it open. What is pressed in the Library here opens in
// the main area, as a tab or in a viewer.
import { Pane, type Desk } from './desk.ts';
import { h, ink, sign, SIGNS } from './draw.ts';
import { fixedOf, slotWide, type Fixed } from './tabplace.ts';
import { tabName } from './things.ts';

const KEPT = 'slot wide';

export class Slot {
  /** The page in front and the panel, side by side. */
  readonly row: HTMLElement;
  readonly el = h('aside.slot', { hidden: true });
  readonly bar = h('div.slotbar', { hidden: true, role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Width of the panel: pull, or the arrow keys', title: 'Pull to make the panel wider or narrower' });
  /** Which one is open; '' while it is shut. */
  which: Fixed | '' = '';
  /** Opened, shut, or the other one: the tabs say so. */
  onTurn: () => void = () => {};
  private readonly desk: Desk;
  private readonly name = h('h2');
  private readonly body = h('div.slotbody');
  private readonly panes: Partial<Record<Fixed, Pane>> = {};
  /** How wide one pulled it; 0 until one has: a third of the window. */
  private want = Number(localStorage.getItem(KEPT)) || 0;

  constructor(desk: Desk) {
    this.desk = desk;
    this.el.append(h('header.slothead', null, this.name, h('button.act', { 'aria-label': 'Close panel', title: 'Close (Escape)', onclick: () => this.shut() }, sign(SIGNS.close))), this.body);
    this.row = h('div.deskrow', null, desk.el, this.bar, this.el);
    this.bar.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault(); this.bar.setPointerCapture(e.pointerId);
      const right = this.row.getBoundingClientRect().right;
      this.bar.onpointermove = (m) => this.wide(right - m.clientX);
      this.bar.onpointerup = this.bar.onpointercancel = () => { this.bar.onpointermove = this.bar.onpointerup = this.bar.onpointercancel = null; this.keep(); };
    });
    this.bar.addEventListener('keydown', (e) => { const by = e.key === 'ArrowLeft' ? 24 : e.key === 'ArrowRight' ? -24 : 0; if (by) { e.preventDefault(); e.stopPropagation(); this.wide(this.el.offsetWidth + by); this.keep(); } });
    // Pressed twice, it is a third of the window again.
    this.bar.addEventListener('dblclick', () => { this.want = 0; localStorage.removeItem(KEPT); this.fit(); });
    addEventListener('resize', () => this.fit());
  }
  private wide(w: number): void { this.want = slotWide(this.row.clientWidth, Math.max(1, w)); this.fit(); }
  private keep(): void { localStorage.setItem(KEPT, String(this.want)); }
  /** As wide as it was left, as far as the window has room for it. */
  private fit(): void { if (this.which) this.el.style.width = `${slotWide(this.row.clientWidth, this.want)}px`; }

  /** The Library (also with words to look for in it) or a leaf of the settings: the panel is open with it. */
  open(to: string): void {
    const k = fixedOf(to);
    if (!k) return;
    const was = this.which, p = this.panes[k] ??= new Pane(this.desk, false);
    if (was && was !== k) this.rest(was);
    this.which = k;
    this.name.replaceChildren(ink(tabName(k)));
    this.el.setAttribute('aria-label', tabName(k));
    if (p.el.parentElement !== this.body) this.body.replaceChildren(p.el);
    this.el.hidden = this.bar.hidden = false;
    this.fit();
    if (!this.desk.panes.includes(p)) this.desk.panes.splice(1, this.desk.panes.length - 1, p);
    const w = p.view?.wall;
    // The Library that stands there is looked through anew; it is not made a second time.
    if (k === 'wall' && w) { const q = to.slice(5); if (q) { w.input.value = q; void w.look(); } w.input.focus(); w.input.select(); } else p.show(to, { from: false });
    this.onTurn(); this.desk.changed();
  }
  /** Shut, or open with this one. */
  turn(to: string): void { if (this.which === fixedOf(to)) this.shut(); else this.open(to); }
  /** The settings give back what they hold when they are out of sight; the Library waits as it was left. */
  private rest(k: Fixed): void { if (k === 'looks') this.panes[k]!.show('', { from: false }); }
  shut(): void {
    const k = this.which, p = k && this.panes[k];
    if (!k || !p) return;
    const had = this.el.contains(document.activeElement);
    this.rest(k);
    this.which = ''; this.el.hidden = this.bar.hidden = true;
    const i = this.desk.panes.indexOf(p);
    if (i > 0) this.desk.panes.splice(i, 1);
    if (this.desk.now === p) this.desk.now = this.desk.main;
    // The keys go back to the page it stood beside.
    if (had) this.desk.main.view.page?.focus();
    this.onTurn(); this.desk.changed();
  }
  /** Whether a pane is the one in it. */
  holds(p: Pane): boolean { return !!this.which && this.panes[this.which] === p; }
  /** Escape in it: what is looked for in the Library is cleared first; while something is being written it is that thing's key; else the panel shuts. True when the key was the panel's. */
  escape(): boolean {
    const a = document.activeElement as HTMLElement | null, w = this.which === 'wall' ? this.panes.wall?.view.wall : undefined;
    if (!this.which || !a || !this.el.contains(a)) return false;
    if (w && a === w.input && w.input.value) { w.input.value = ''; void w.look(); return true; }
    if (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a instanceof HTMLInputElement && a !== w?.input && /^(text|search|)$/.test(a.type) && !!a.value)) return false;
    this.shut();
    return true;
  }
}
