// The tabs of the main window. Everything that is opened there is a tab across its top: an outline, an item, the Library,
// the settings. Each has a pane of its own (desk.ts), so each keeps its way back and how far down it was read; only the one
// in front is on the desk, and the others wait, hidden, as they were left. A tab is closed by its ×, moved along the bar by
// dragging it, and dragged out of the bar it floats over the other apps as a window of its own (card.ts).
// At the right end of the bar, where they do not scroll away, stand the two that are always there: the Library and the
// settings. Each is small, only its sign, while it is shut; pressed, it is a tab with its name and its panel is open beside
// the page in front (slot.ts); pressed again, it is shut. They have no ×: they are never closed out of the bar.
// After the tabs stands a tab for each viewer that is open (a window of its own, edge.ts): it names the item shown; pressed,
// it puts that viewer away or shows it again, as it was; its × closes it. They are not panes: not moved, not dragged out.
import { LATER } from '../core/bits.ts';
import { carryOf } from './card.ts';
import { pageOf, Pane, type Desk } from './desk.ts';
import { elsewhere, h, ink, MAC, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { player } from './player.ts';
import { edge } from './shell.ts';
import { afterShut, canFloat, fixedOf, SETTINGS, tabKey, type Fixed } from './tabplace.ts';
import { tabName } from './things.ts';

/** A viewer that is open, as the edge tells of it: which one, the item it shows, whether it is in sight and whether it fills the main window. */
export interface Viewed { n: number; name: string; up: boolean; fills: boolean }
interface Tab { pane: Pane; el: HTMLElement; /** How far down it was read when one left it. */ down: number; /** The place it is to show once it is looked at: a page that only the page at the edge shows is not drawn a second time in a window nobody sees. */ wait: string }
const at = (t: Tab): string => t.wait || t.pane.view.place;
/** A tab as the page at the edge shows it: the same list, drawn there too. */
export interface Listed { place: string; name: string; front: boolean }
/** The parts of a bar of tabs, for the main window and for the page at the edge. */
export const tabRow = (): HTMLElement => h('div.tabrow', { role: 'tablist', 'aria-label': 'Tabs' });
export const tabBar = (...parts: (HTMLElement | null)[]): HTMLElement => h('nav.tabbar', null, ...parts);
/** A tab that only says what it is, and closes: by the place it holds. */
export const tabStop = (t: Listed, front: boolean): HTMLElement => h('div.tabstop', { role: 'tab', 'data-place': t.place, title: t.name, 'aria-selected': String(front) }, ink(t.name), h('button.tabshut', { type: 'button', 'aria-label': `Close tab: ${t.name}` }, sign(SIGNS.close)));
const FIXED: [Fixed, string][] = [['wall', SIGNS.wall], ['looks', SIGNS.gear]];
/** The two fixed tabs, for a bar: `press` when one is pressed. Each is a button that says whether what it opens is open. */
export function fixedTabs(press: (which: Fixed) => void): { el: HTMLElement; mark(open: Fixed | ''): void } {
  const all = FIXED.map(([k, d]) => h('button.tabstop.fixedtab', { type: 'button', 'data-panel': k, 'aria-label': tabName(k), title: tabName(k), 'aria-expanded': 'false', onclick: () => press(k) }, sign(d), ink(tabName(k))));
  return { el: h('div.fixedtabs', { role: 'group', 'aria-label': 'Library and Settings' }, all), mark: (open) => { for (const el of all) el.setAttribute('aria-expanded', String(el.dataset.panel === open)); } };
}
/** What scrolls in a pane. */
const rolls = (p: Pane): HTMLElement => p.view.page?.el ?? p.view.el;

export class Tabs {
  private readonly row = tabRow();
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
  private readonly fixed = fixedTabs((k) => this.desk.slot?.turn(k === 'looks' ? this.desk.looks?.leaf ?? k : k));
  /** The list has changed, or what one of them is called: the page at the edge draws it too. */
  onList: () => void = () => {};
  private told = '';
  /** `leave`: the last tab was closed. */
  constructor(desk: Desk, leave: () => void) {
    this.desk = desk; this.leave = leave;
    this.el = tabBar(this.row, this.fixed.el, MAC ? null : h('button.act', { 'aria-label': 'Close window', onclick: leave }, sign(SIGNS.close)));
    mem.on(() => {
      // What was removed, here or on another computer, has no tab any more.
      for (const t of [...this.all]) { const p = at(t), x = p[0] === 'l' ? mem.libraries.get(p.slice(2)) : p[0] === 't' ? mem.things.get(p.slice(2)) : undefined; if (x?.gone) this.shut(t.pane); }
      this.draw();
    });
  }
  /** The viewers that are open have changed: another one, one closed, put away or shown, another item in one. */
  viewers(all: Viewed[]): void { this.views = all; this.draw(); }
  /** The tab that holds a place: a line is in the tab of its page. */
  /** Whether a place has a tab that is not this pane's: Back does not bring it up a second time. */
  other(to: string, p: Pane): boolean { const t = this.all[this.find(to)]; return !!t && t.pane !== p; }
  private find(to: string): number { const k = tabKey(to[0] === 'n' ? pageOf(to) : to); return this.all.findIndex((t) => tabKey(at(t)) === k); }

  /** Asked for from outside a page (the strip, the Library, another window, a sign, the keys): what has a tab already is gone to, anything else gets one, after the one in front. `front`: false for one that is only to wait behind. */
  open(to: string, { line = '', front = true } = {}): void {
    // The Library and the settings are no tab among the others: their panel opens beside the page in front.
    if (fixedOf(to) && this.desk.slot) { this.desk.slot.open(to); return; }
    const had = this.find(to), i = had < 0 ? this.add() : had, { pane } = this.all[i];
    // What has a tab already is gone to, also when it was only to wait behind: otherwise nothing would be seen to happen.
    if (front || had >= 0 || this.at < 0) this.select(i);
    this.draws(this.all[i]);
    const v = pane.view;
    if (had < 0) pane.show(to, { from: false, line });
    // Where one was, one still is: only a line, a day or a leaf of the settings is gone to within it.
    else if (/^[nd]/.test(to) || line) pane.show(to, { from: false, line });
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
  private add(i = this.at + 1): number {
    const pane = this.all.length ? new Pane(this.desk, true) : this.desk.main, el = h('div.tabstop', { role: 'tab' }), tab: Tab = { pane, el, down: 0, wait: '' };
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
    if (this.awake) this.draws(tab);
    for (const t of this.all) t.pane.el.hidden = t !== tab;
    this.desk.panes[0] = tab.pane; this.desk.now = tab.pane;
    // What is not shown forgets how far down it was.
    if (was !== tab && tab.down) requestAnimationFrame(() => { rolls(tab.pane).scrollTop = tab.down; });
    this.draw(); this.desk.changed();
    tab.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Whether the window is looked at. While it is put away, a tab that came from the page at the edge only waits. */
  private awake = false;
  private draws(tab: Tab | undefined): void { if (tab?.wait) { const to = tab.wait; tab.wait = ''; tab.pane.show(to, { from: false }); } }
  /** The window comes up: the tab in front shows its page. And it is put away. */
  wake(): void { this.awake = true; this.draws(this.all[this.at]); }
  rest(): void { this.awake = false; }
  /** The next one, or the one before; around at the ends. */
  step(by: 1 | -1): void { const n = this.all.length; if (n > 1) this.select((this.at + by + n) % n); }
  /** The tab of a pane is closed. */
  shut(p: Pane): void { const i = this.all.findIndex((t) => t.pane === p); if (i >= 0) this.close(i); }
  /** The tabs in their order, each by its name: what the page at the edge shows over itself. */
  list(): Listed[] { return this.all.map((t, i) => ({ place: at(t), name: tabName(at(t)), front: i === this.at })); }
  /** The page at the edge shows a place: it is a tab from now on, after the tab of what was shown there before (`after`). What is in front here stays in front. */
  lead(to: string, after = ''): void {
    if (!to || fixedOf(to) || this.find(to) >= 0) return;
    const by = after ? this.find(after) : -1, i = this.add(by >= 0 ? by + 1 : this.all.length);
    if (this.at >= i) this.at++;
    if (this.awake) this.all[i].pane.show(to, { from: false }); else this.all[i].wait = to;
    if (this.at < 0) this.select(i); else this.draw();
  }
  /** The tab of a place is closed, from the page at the edge: the window stays as it is, also with no tab left. */
  shutAt(place: string): void { const i = this.find(place); if (i >= 0) this.close(i, false); }
  /** Closed: its neighbour is in front. The last one puts the window away (unless a panel is open in it, or `leave` is false), which keeps an empty pane for what is asked for next. */
  close(i = this.at, leave = true): void {
    const tab = this.all[i], next = afterShut(this.at, i, this.all.length), front = i === this.at;
    if (!tab) return;
    this.all.splice(i, 1); tab.el.remove();
    if (next < 0) {
      const blank = new Pane(this.desk, true);
      this.desk.el.append(blank.el); this.desk.panes[0] = blank; this.desk.now = blank; this.at = -1;
      blank.show('', { from: false });
    } else if (i === this.at) { this.at = -1; this.select(next); } else this.at = next;
    tab.pane.close(); tab.pane.el.remove();
    this.draw(); this.desk.changed();
    if (next < 0 && leave && !this.desk.slot?.which) this.leave();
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
    this.fixed.mark(this.desk.slot?.which ?? '');
    const now = JSON.stringify(this.list());
    if (now !== this.told) { this.told = now; this.onList(); }
    this.all.forEach((t, i) => {
      const name = tabName(at(t));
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
