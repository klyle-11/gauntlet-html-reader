// The tabs of the main window. Everything that is opened there is a tab across its top: an outline, an item, the Library,
// the settings. Each has a pane of its own (desk.ts), so each keeps its way back and how far down it was read; only the one
// in front is on the desk, and the others wait, hidden, as they were left. A tab is closed by its ×, moved along the bar by
// dragging it, and dragged out of the bar it floats over the other apps as a window of its own (card.ts).
// After them stands a tab for each viewer that is open (a window of its own, edge.ts): it names the item shown; pressed,
// it puts that viewer away or shows it again, as it was; its × closes it. They are not panes: not moved, not dragged out.
import { LATER } from '../core/bits.ts';
import { carryOf } from './card.ts';
import { pageOf, Pane, type Desk } from './desk.ts';
import { elsewhere, h, ink, MAC, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { player } from './player.ts';
import { edge } from './shell.ts';
import { afterShut, canFloat, SETTINGS, tabKey } from './tabplace.ts';
import { nameOf, placeName } from './things.ts';

/** A viewer that is open, as the edge tells of it: which one, the item it shows, whether it is in sight and whether it fills the main window. */
export interface Viewed { n: number; name: string; up: boolean; fills: boolean }
interface Tab { pane: Pane; el: HTMLElement; /** How far down it was read when one left it. */ down: number }
/** What scrolls in a pane. */
const rolls = (p: Pane): HTMLElement => p.view.page?.el ?? p.view.el;

export class Tabs {
  private readonly row = h('div.tabrow', { role: 'tablist', 'aria-label': 'Tabs' });
  /** The bar: the tabs, and room beside them to move the window by. A Mac has its own lights to close the window; elsewhere its × stands at the end. */
  readonly el: HTMLElement;
  readonly all: Tab[] = [];
  /** The viewers' tabs, by which viewer each is of. */
  private readonly seen = new Map<number, HTMLElement>();
  private views: Viewed[] = [];
  /** The one in front; -1 while there is none, and the window is put away. */
  at = -1;
  private readonly desk: Desk;
  private readonly leave: () => void;
  /** `leave`: the last tab was closed. */
  constructor(desk: Desk, leave: () => void) {
    this.desk = desk; this.leave = leave;
    this.el = h('nav.tabbar', null, this.row, MAC ? null : h('button.act', { 'aria-label': 'Close window', onclick: leave }, sign(SIGNS.close)));
    mem.on(() => {
      // What was removed, here or on another computer, has no tab any more.
      for (const t of [...this.all]) { const p = t.pane.view.place, x = p[0] === 'l' ? mem.libraries.get(p.slice(2)) : p[0] === 't' ? mem.things.get(p.slice(2)) : undefined; if (x?.gone) this.shut(t.pane); }
      this.draw();
    });
  }
  /** The viewers that are open have changed: another one, one closed, put away or shown, another item in one. */
  viewers(all: Viewed[]): void { this.views = all; this.draw(); }
  /** The tab that holds a place: a line is in the tab of its page. */
  /** Whether a place has a tab that is not this pane's: Back does not bring it up a second time. */
  other(to: string, p: Pane): boolean { const t = this.all[this.find(to)]; return !!t && t.pane !== p; }
  private find(to: string): number { const k = tabKey(to[0] === 'n' ? pageOf(to) : to); return this.all.findIndex((t) => tabKey(t.pane.view.place) === k); }

  /** Asked for from outside a page (the strip, the Library, another window, a sign, the keys): what has a tab already is gone to, anything else gets one, after the one in front. `front`: false for one that is only to wait behind. */
  open(to: string, { line = '', front = true } = {}): void {
    const had = this.find(to), i = had < 0 ? this.add() : had, { pane } = this.all[i];
    // What has a tab already is gone to, also when it was only to wait behind: otherwise nothing would be seen to happen.
    if (front || had >= 0 || this.at < 0) this.select(i);
    const v = pane.view;
    if (had < 0) pane.show(to, { from: false, line });
    else if (v.wall) { const q = to.slice(5); if (q) { v.wall.input.value = q; void v.wall.look(); } v.wall.input.focus(); }
    // Where one was, one still is: only a line, a day or a leaf of the settings is gone to within it.
    else if (/^[nd]/.test(to) || line || SETTINGS.test(to)) pane.show(to, { from: false, line });
    else v.page?.focus();
  }
  /** A press inside a page leads on in its own tab, so that Back there leads back; from the Library and the settings, and with ⌘ (Ctrl), it is a tab of its own. */
  go(to: string, how: string, line: string, from: Pane, inside: boolean): void {
    const { view } = from, there = this.all.some((t) => t.pane === from), had = this.all[this.find(to)];
    // What has a tab of its own already is gone to there: nothing is open in two tabs.
    if (had && had.pane !== from) { this.open(to, { line }); return; }
    if (there && inside && how === 'here' && view.place && !view.wall && tabKey(view.place) !== 'looks' && !SETTINGS.test(to) && tabKey(to) !== 'wall') from.show(to, { line });
    else this.open(to, { line, front: how !== 'beside' });
  }
  /** A new one, empty, after the one in front. While the window has no tab it holds one empty pane: the first tab is that. */
  private add(): number {
    const pane = this.all.length ? new Pane(this.desk, true) : this.desk.main, el = h('div.tabstop', { role: 'tab' }), tab: Tab = { pane, el, down: 0 }, i = this.at + 1;
    if (this.all.length) { pane.el.hidden = true; this.desk.el.append(pane.el); pane.show('', { from: false }); }
    el.addEventListener('pointerdown', (e) => this.press(e, tab));
    this.all.splice(i, 0, tab);
    this.row.insertBefore(el, this.all[i + 1]?.el ?? this.row.querySelector('.viewtab'));
    return i;
  }
  select(i: number): void {
    const was = this.all[this.at], tab = this.all[i];
    if (!tab) return;
    if (was && was !== tab) {
      was.down = rolls(was.pane).scrollTop;
      // A film that is not seen does not go on.
      if (player.thing?.kind === 'film' && was.pane.el.contains(player.video)) player.stop();
    }
    this.at = i;
    for (const t of this.all) t.pane.el.hidden = t !== tab;
    this.desk.panes.splice(0, this.desk.panes.length, tab.pane); this.desk.now = tab.pane;
    // What is not shown forgets how far down it was.
    if (was !== tab && tab.down) requestAnimationFrame(() => { rolls(tab.pane).scrollTop = tab.down; });
    this.draw(); this.desk.changed();
    tab.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** The next one, or the one before; around at the ends. */
  step(by: 1 | -1): void { const n = this.all.length; if (n > 1) this.select((this.at + by + n) % n); }
  /** The tab of a pane is closed. */
  shut(p: Pane): void { const i = this.all.findIndex((t) => t.pane === p); if (i >= 0) this.close(i); }
  /** Closed: its neighbour is in front. The last one puts the window away, which keeps an empty pane for what is asked for next. */
  close(i = this.at): void {
    const tab = this.all[i], next = afterShut(this.at, i, this.all.length), front = i === this.at;
    if (!tab) return;
    this.all.splice(i, 1); tab.el.remove();
    if (next < 0) {
      const blank = new Pane(this.desk, true);
      this.desk.el.append(blank.el); this.desk.panes.splice(0, this.desk.panes.length, blank); this.desk.now = blank; this.at = -1;
      blank.show('', { from: false });
    } else if (i === this.at) { this.at = -1; this.select(next); } else this.at = next;
    tab.pane.close(); tab.pane.el.remove();
    this.draw(); this.desk.changed();
    if (next < 0) this.leave();
  }
  /** Each by the name of what it holds now. */
  draw(): void {
    const whole = this.views.some((v) => v.up && v.fills), many = this.views.length > 1;
    for (const [n, el] of this.seen) if (!this.views.some((v) => v.n === n)) { el.remove(); this.seen.delete(n); }
    for (const v of this.views) {
      let el = this.seen.get(v.n);
      if (!el) {
        el = h('div.tabstop.viewtab', { role: 'tab' }); this.seen.set(v.n, el);
        el.addEventListener('pointerdown', (e) => { if (e.button === 1) { e.preventDefault(); edge()?.viewer(v.n, 'shut'); } });
        el.addEventListener('click', (e) => edge()?.viewer(v.n, elsewhere(e.target, '.tabshut') ? 'shut' : 'turn'));
      }
      // After the tabs, in the order they were opened.
      if (el.parentElement !== this.row) this.row.append(el);
      const name = v.name || 'Untitled';
      el.setAttribute('aria-selected', String(v.up));
      el.classList.toggle('small', v.up && !v.fills); el.classList.toggle('many', many);
      if (el.title !== `Viewer: ${name}`) { el.title = `Viewer: ${name}`; el.replaceChildren(sign(SIGNS.seen), ink(name), h('button.tabshut', { 'aria-label': 'Close viewer' }, sign(SIGNS.close))); }
    }
    this.all.forEach((t, i) => {
      const { place } = t.pane.view, k = tabKey(place), thing = place[0] === 't' ? mem.things.get(place.slice(2)) : undefined, name = k === 'wall' ? 'Library' : k === 'looks' ? 'Settings' : k === 'days' ? LATER : (thing ? nameOf(thing) : placeName(place)) || 'Untitled';
      // While a viewer is all of the window, its tab is the one in front.
      t.el.setAttribute('aria-selected', String(i === this.at && !whole));
      if (t.el.title === name) return;
      t.el.title = name;
      t.el.replaceChildren(ink(name), h('button.tabshut', { 'aria-label': 'Close tab', onclick: () => this.shut(t.pane) }, sign(SIGNS.close)));
    });
  }

  /** Taken hold of, a tab is in front; pulled along the bar it changes places with those it passes, and let go away from the bar it floats there. */
  private press(e: PointerEvent, tab: Tab): void {
    if (e.button === 1) { e.preventDefault(); this.shut(tab.pane); return; }
    if (e.button || elsewhere(e.target, '.tabshut')) return;
    this.select(this.all.indexOf(tab));
    const { el } = tab, x0 = e.clientX, y0 = e.clientY, mid = (t: Tab): number => { const r = t.el.getBoundingClientRect(); return r.left + r.width / 2; };
    let moved = false, out = false;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      moved = true;
      const bar = this.el.getBoundingClientRect();
      out = !!edge() && canFloat(tab.pane.view.place) && (m.clientY > bar.bottom + 28 || m.clientY < bar.top - 28 || m.clientX < -28 || m.clientX > innerWidth + 28);
      el.classList.toggle('out', out);
      if (out) return;
      // The one in the hand stays where it is in the page, and the one it passes goes to its other side: it is still held.
      for (let i = this.all.indexOf(tab); this.all[i + 1] && m.clientX > mid(this.all[i + 1]); i++) { const b = this.all[i + 1]; this.all[i] = b; this.all[i + 1] = tab; this.row.insertBefore(b.el, el); }
      for (let i = this.all.indexOf(tab); i > 0 && m.clientX < mid(this.all[i - 1]); i--) { const a = this.all[i - 1]; this.all[i] = a; this.all[i - 1] = tab; this.row.insertBefore(a.el, el.nextSibling); }
      this.at = this.all.indexOf(tab);
    };
    el.onpointerup = el.onpointercancel = (m) => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null; el.classList.remove('out');
      if (out && m.type === 'pointerup') this.float(tab.pane, m.screenX, m.screenY);
    };
  }
  /** Out of the main window, over the other apps: where the pointer is. Its tab is closed, so that it is in one place. */
  float(p: Pane, x: number, y: number): void {
    const { place } = p.view;
    if (!edge() || !canFloat(place)) return;
    p.view.page?.flush();
    // It goes on where it was: the film at its moment, the page as far down as it was read.
    const film = player.thing?.kind === 'film' && place === `t:${player.id}` && p.el.contains(player.video) && player.playing ? player.time : undefined;
    void edge()!.float(carryOf(place), x, y, { t: film, down: rolls(p).scrollTop });
    this.shut(p);
  }
}
