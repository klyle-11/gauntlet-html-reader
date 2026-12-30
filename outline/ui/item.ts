// The small buttons over an item of a page (a picture, a film, a file, a link): open it in a viewer, write under it,
// open it in the browser and keep a copy (of what is from the web), copy a formatted passage as Markdown, more from the same source, hide it, show
// its file in its folder, remove it. They come as the pointer is on the item; and without a pointer, by a right press on it
// or by Shift+F10 (the menu key) while it is selected, has the pencil's line or the keys, and then Tab or the arrows go
// along them. Removing asks first, over the item itself, and can be taken back for a while after.
// And the return arrow: it stands in the page, under the item at its left edge, while the pointer is on the item and while
// the item is selected. Pressed, a line is made right under the item, the pencil in it (Page.below); Enter on an item that
// is selected does the same.
import { without } from '../core/place.ts';
import { elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { sourceOf } from './flyout.ts';
import { webActs } from './kept.ts';
import { mem } from './memory.ts';
import { copyMarkdown, formatted } from './passage.ts';
import { saidOf } from './things.ts';
import type { Page } from './page.ts';
import { shell } from './shell.ts';

const ITEM = '[data-line] .row figure.thing[data-thing]';
const LONG = 10_000;   // so long "Undo" stands there

/** The pointer is on an item still, or only just off its edge (where it is pulled larger, and on the way to its arrow). */
const nearby = (at: HTMLElement, e: PointerEvent, by = 8): boolean => { const r = at.getBoundingClientRect(); return e.clientX >= r.left - by && e.clientX <= r.right + by && e.clientY >= r.top - by && e.clientY <= r.bottom + by; };

export class Item {
  private readonly page: Page;
  private readonly el = h('div.itemacts', { hidden: true, role: 'toolbar', 'aria-label': 'With this item' });
  private on: HTMLElement | null = null;
  /** The return arrow under an item: one where the pointer is, one at the item that is selected. */
  private readonly arrows = [0, 1].map(() => h('button.underbtn', { hidden: true, 'aria-label': 'Write under this', title: 'Write under this (Enter, when it is selected)' }, sign(SIGNS.enter)));
  private asks = false;

  constructor(page: Page) {
    this.page = page;
    page.el.append(this.el, ...this.arrows);
    for (const b of this.arrows) {
      for (const k of ['pointerdown', 'mousedown', 'dblclick']) b.addEventListener(k, (e) => { e.preventDefault(); e.stopPropagation(); });
      b.addEventListener('click', (e) => { e.stopPropagation(); const line = b.dataset.line!; this.stays = false; this.over(null); page.below(line); });
    }
    // The page is laid out anew (its window, or what stands over the item: a line written, a picture that came): the arrows are at their items' feet still.
    const again = (): void => { this.chosen(); const at = this.arrows[0].hidden ? null : this.still(); if (at) this.stand(this.arrows[0], at); };
    const laid = new ResizeObserver(again); laid.observe(page.view.dom);
    addEventListener('resize', again); page.off.push(() => { removeEventListener('resize', again); laid.disconnect(); });
    for (const k of ['pointerdown', 'mousedown', 'click', 'dblclick']) this.el.addEventListener(k, (e) => { if (k !== 'click') e.preventDefault(); e.stopPropagation(); });
    page.el.addEventListener('pointermove', (e) => { this.last = { x: e.clientX, y: e.clientY }; if (!this.asks && !this.stays && !e.buttons && !elsewhere(e.target, '.itemacts, .underbtn')) { const was = this.still(); this.over(elsewhere(e.target, ITEM) ?? (was && nearby(was, e) ? was : null)); } }, { passive: true });
    // The pointer has left the page: it is over no item of it, however the page moves after that.
    page.el.addEventListener('pointerleave', () => { this.last = { x: -1, y: -1 }; if (!this.asks && !this.stays) this.over(null); });
    // The page moved under the pointer: they are with the item that is under it now.
    page.el.addEventListener('scroll', () => { if (this.stays && performance.now() < this.brought) return; this.asks = false; this.stays = false; const el = document.elementFromPoint(this.last.x, this.last.y); this.over(elsewhere(el, ITEM) ?? (elsewhere(el, '.itemacts, .underbtn') ? this.still() : null)); }, { passive: true });
    page.el.addEventListener('pointerdown', (e) => { if (this.stays && !elsewhere(e.target, '.itemacts')) { this.stays = false; this.over(null); } }, true);
    // Asked for without the pointer resting there: a right press, or the menu key. They stay until one is chosen or Escape.
    page.el.addEventListener('contextmenu', (e) => { const at = elsewhere(e.target, ITEM); if (!at) return; e.preventDefault(); this.menu(at); });
    page.el.addEventListener('keydown', (e) => {
      if ((this.asks || this.stays) && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.asks = false; this.stays = false; this.over(null); page.focus(); return; }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { const at = this.near(); if (at) { e.preventDefault(); e.stopPropagation(); this.menu(at); } return; }
      if (elsewhere(e.target, '.itemacts') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const all = [...this.el.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); e.stopPropagation(); all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]?.focus(); }
    }, true);
  }
  /** The item the pointer was on, where it stands now: its row is drawn anew now and then. */
  private still(): HTMLElement | null {
    const at = this.on;
    if (!at || at.isConnected) return at;
    return [...this.page.el.querySelectorAll<HTMLElement>(`[data-line="${CSS.escape(this.arrows[0].dataset.line ?? '')}"] > .row figure.thing[data-thing]`)].find((x) => x.dataset.thing === at.dataset.thing) ?? null;
  }
  /** Where the pointer was last. */
  private last = { x: -1, y: -1 };
  /** They stay there, whatever the pointer does. */
  private stays = false;
  /** The item that has the keys, or stands in the line the pencil is on. */
  private near(): HTMLElement | null {
    const a = document.activeElement, own = this.page.item() ?? elsewhere(a, ITEM), node = getSelection()?.anchorNode ?? null, line = elsewhere(node instanceof Element ? node : node?.parentElement ?? null, '[data-line]');
    return own ?? line?.querySelector<HTMLElement>(':scope > .row figure.thing[data-thing]') ?? null;
  }
  /** Until when the page moving is our own doing (the item brought into sight), not the reader's. */
  private brought = 0;
  private menu(at: HTMLElement): void { this.asks = false; this.stays = true; this.on = null; this.brought = performance.now() + 300; at.scrollIntoView({ block: 'nearest' }); this.over(at); this.el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); this.el.scrollIntoView({ block: 'nearest' }); }

  private over(at: HTMLElement | null): void {
    if (at === this.on && (!at || !this.el.hidden)) return;
    this.on = at; this.el.hidden = !at;
    // The item that is selected has its arrow already.
    this.stand(this.arrows[0], at && !at.classList.contains('chosen') ? at : null);
    if (at) this.draw();
  }
  /** Another item is selected, or none; or the one that is stands elsewhere now. */
  chosen(): void { const at = this.page.item(); this.stand(this.arrows[1], at); if (at && at === this.on) this.stand(this.arrows[0], null); }
  /** An arrow at the foot of an item, at its left, near enough that the pointer goes from the one to the other. */
  private stand(b: HTMLElement, at: HTMLElement | null): void {
    const line = at && elsewhere(at, '[data-line]')?.dataset.line;
    b.hidden = !line;
    if (!at || !line) return;
    b.dataset.line = line;
    const r = at.getBoundingClientRect(), o = this.page.el.getBoundingClientRect();
    // Beside its foot, in the margin at its left, where nothing is written; with no room there (a narrow page, an item of one line, whose point stands there), under it.
    const beside = r.left - o.left >= 34 && r.height >= 44, top = r.bottom - o.top + this.page.el.scrollTop;
    b.style.left = `${beside ? r.left - o.left - 30 : Math.max(2, r.left - o.left)}px`; b.style.top = `${beside ? top - 21 : top - 3}px`;
  }
  private draw(): void {
    const at = this.on!, id = at.dataset.thing!, t = mem.things.get(id), line = elsewhere(at, '[data-line]')!.dataset.line!, hid = mem.own.hid.includes(id);
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button', { 'aria-label': name, title: name, onclick: does }, sign(d)), { host } = this.page, src = t && sourceOf(t), done = (): void => { this.stays = false; this.over(null); };
    this.el.replaceChildren(...(this.asks
      ? [h('span', null, 'Remove this from the page?'), h('button.sure', { onclick: () => this.remove(line, id) }, ink('Remove')), h('button', { onclick: () => { this.asks = false; this.draw(); } }, ink('Cancel'))]
      : [...(t ? [act('Open', SIGNS.large, () => { done(); this.page.openItem(at, line); })] : []),
        act('Write under this', SIGNS.enter, () => { done(); this.page.below(line); }),
        ...(t ? webActs(t) : []),
        ...(t && t.kind === 'piece' && t.words ? [h('button.word', { 'aria-label': 'Copy', title: 'Copy the words, with where they are from', onclick: () => { this.stays = true; void navigator.clipboard.writeText(saidOf(t)).then(() => this.told('Copied'), () => this.told('Not copied')); } }, ink('Copy'))] : []),
        ...(formatted(t) ? [act('Copy as Markdown', SIGNS.copy, () => { done(); void copyMarkdown(t!); })] : []),
        ...(t && src?.site && host.more ? [act(`More from ${src.by || src.site}`, SIGNS.onward, () => { done(); host.more!(id); })] : []),
        act(hid ? 'Show it again' : 'Hide', hid ? SIGNS.seen : SIGNS.unseen, () => this.hide(id, !hid)), ...(shell && t?.file ? [act('Show in folder', SIGNS.folder, () => shell!.reveal(id))] : []), act('Remove…', SIGNS.trash, () => { this.asks = true; this.draw(); })]));
    const r = at.getBoundingClientRect(), o = this.page.el.getBoundingClientRect();
    this.el.style.left = `${Math.max(6, r.right - o.left - this.el.offsetWidth - 6)}px`;
    // Over a picture or a film they lie on its corner; a card is words, which they would cover: there they stand just over it.
    const seen = at.matches('.picture, .film, .pdf') && r.height > 90, top = r.top - o.top + this.page.el.scrollTop;
    this.el.style.top = `${seen ? top + Math.min(6, Math.max(0, (r.height - this.el.offsetHeight) / 2)) : Math.max(this.page.el.scrollTop + 2, top - this.el.offsetHeight + 3)}px`;
  }
  /** Said where the buttons stand, for a moment: what one of them did. */
  private told(words: string): void { this.el.replaceChildren(h('span.wasdone', { role: 'status' }, words)); setTimeout(() => { this.stays = false; if (this.on?.isConnected && !this.el.hidden) this.draw(); else this.over(null); }, 1400); }
  /** Hidden, it is one line with its name; on this computer only. */
  private hide(id: string, on: boolean): void {
    void mem.setOwn({ hid: [...mem.own.hid.filter((x) => x !== id), ...(on ? [id] : [])] });
    this.over(null); this.page.relay(id);
  }
  private remove(line: string, id: string): void {
    this.asks = false; this.over(null); this.page.flush();
    const l = mem.line(line);
    if (!l) return;
    const was = { things: [...l.things], wide: { ...l.wide } }, at = was.things.indexOf(id), bare = !l.words && was.things.length === 1 && !mem.under(line).length;
    mem.change(bare ? [['line', line, { gone: Date.now() }]] : without(mem, line, [id]));
    this.said('Removed from the page', () => {
      this.page.flush();
      const now = mem.lines.get(line), left = now?.things ?? [];
      mem.change([['line', line, { ...(left.includes(id) ? {} : { things: [...left.slice(0, at), id, ...left.slice(at)], wide: was.wide }), gone: 0 }]]);
    });
  }
  private said(words: string, undo: () => void): void {
    const root = this.page.el.parentElement!;
    root.querySelector(':scope > .undoes')?.remove();
    const el = h('p.undoes', { role: 'status' }, h('span', null, words), h('button', { onclick: () => { el.remove(); undo(); } }, ink('Undo')));
    root.append(el);
    setTimeout(() => el.remove(), LONG);
  }
}
