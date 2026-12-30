// The tabs over the page at the edge. They are the tabs of the main window, the same list and not another one (the edge
// asks that window for it each time it is drawn): the one in front here is what this page shows. Another one pressed, the
// page shows that; its × closes the tab, there as well. The Library and the settings stand at the right, small; pressed,
// the page shows the Library (or the settings) instead of what it showed, the page being narrow, and pressed again, or with
// another tab pressed, it shows that again. The viewers have no tab here: each is a window of its own beside the page.
import type { Desk } from './desk.ts';
import { elsewhere } from './draw.ts';
import { edge } from './shell.ts';
import { afterGone, fixedOf, tabKey, type Fixed } from './tabplace.ts';
import { fixedTabs, tabBar, tabRow, tabStop, type Listed } from './tabs.ts';

export class EdgeBar {
  private readonly row = tabRow();
  private readonly fixed = fixedTabs((k) => this.turn(k));
  readonly el = tabBar(this.row, this.fixed.el);
  private readonly desk: Desk;
  /** The page that was shown last, which the Library and the settings give way to again. */
  private last = '';
  private drawn = '';
  /** Whether the page is out. Put away, it adds no tab and gives way to none: it is as it was left until it comes out. */
  out = false;
  /** The place that was seen with a tab of its own: only such a one gives way when its tab is closed (a tab that is being added is not there yet). */
  private had = '';
  constructor(desk: Desk) {
    this.desk = desk; this.el.classList.add('edgebar');
    this.row.addEventListener('pointerdown', (e) => { const t = elsewhere(e.target, '[data-place]'); if (t && e.button === 1) { e.preventDefault(); edge()!.shutTab(t.dataset.place!); } });
    this.row.addEventListener('click', (e) => { const t = elsewhere(e.target, '[data-place]'); if (!t) return; if (elsewhere(e.target, '[aria-label^="Close tab"]')) edge()!.shutTab(t.dataset.place!); else this.go(t.dataset.place!); });
  }
  private get place(): string { return this.desk.main.view.place; }
  private go(to: string): void { this.desk.go(to, 'here', '', this.desk.main); }
  /** The Library or the settings, in the page; with it there already, what was shown before it. */
  turn(k: Fixed): void { if (fixedOf(this.place) === k) this.back(); else this.show(k); }
  show(k: Fixed, q = ''): void {
    const { main } = this.desk, w = main.view.wall;
    if (k === 'wall' && w) { if (q) { w.input.value = q; void w.look(); } w.input.focus(); w.input.select(); return; }
    main.fresh();
    main.show(k === 'wall' && q ? `wall:${q}` : k === 'looks' ? this.desk.looks?.leaf ?? k : k, { from: false });
  }
  /** Back to the page that was shown, while it still has a tab; else to another tab; with none, the page goes back to the side. */
  private back(): void {
    const all = edge()!.tabs(), to = all.find((t) => tabKey(t.place) === tabKey(this.last))?.place ?? afterGone(all.map((t) => t.place), all.find((t) => t.front)?.place ?? '');
    if (to) this.go(to); else { this.desk.main.show('', { from: false }); edge()!.settled(window, true); }
  }
  /** The page shows something else, or has come out: while it is out, what it shows is a tab from now on; and the bar says which one is in front here. */
  shown(): void {
    const p = this.place;
    if (this.out && p && !fixedOf(p)) { edge()!.tab(p, this.last); this.last = p; }
    this.draw();
  }
  /** The list has changed, in the main window or from here: what this page shows that has no tab any more gives way to one that has. */
  listed(): void {
    const all = edge()!.tabs(), p = this.place;
    if (this.out && p && this.had === p && !fixedOf(p) && !all.some((t) => tabKey(t.place) === tabKey(p))) { this.had = ''; this.back(); return; }
    this.draw();
  }
  draw(): void {
    const all: Listed[] = edge()!.tabs(), now = this.place, k = tabKey(now);
    this.fixed.mark(fixedOf(now));
    if (all.some((t) => tabKey(t.place) === k)) this.had = now;
    const told = JSON.stringify([all, k]);
    if (told === this.drawn) return;
    this.drawn = told;
    this.row.replaceChildren(...all.map((t) => tabStop(t, tabKey(t.place) === k)));
    this.row.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
