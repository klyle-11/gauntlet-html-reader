// The small buttons over an item of a page (a picture, a film, a file, a link): open it in the viewer, write a note on it,
// open it in the browser and keep a copy (of what is from the web), more from the same source, pop it out, hide it, show
// its file in its folder, remove it. They come as the pointer is on the item; and without a pointer, by a right press on it
// or by Shift+F10 (the menu key) while it has the pencil's line or the keys, and then Tab or the arrows go along them.
// Removing asks first, over the item itself, and can be taken back for a while after.
import { without } from '../core/place.ts';
import { elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { runOf, sourceOf } from './flyout.ts';
import { webActs } from './kept.ts';
import { mem } from './memory.ts';
import type { Page } from './page.ts';
import { shell } from './shell.ts';

const ITEM = '[data-line] .row figure.thing[data-thing]';
const LONG = 10_000;   // so long "Undo" stands there

export class Item {
  private readonly page: Page;
  private readonly el = h('div.itemacts', { hidden: true, role: 'toolbar', 'aria-label': 'With this item' });
  private on: HTMLElement | null = null;
  private asks = false;

  constructor(page: Page) {
    this.page = page;
    page.el.append(this.el);
    for (const k of ['pointerdown', 'mousedown', 'click', 'dblclick']) this.el.addEventListener(k, (e) => { if (k !== 'click') e.preventDefault(); e.stopPropagation(); });
    page.el.addEventListener('pointermove', (e) => { if (!this.asks && !this.stays && !e.buttons && !elsewhere(e.target, '.itemacts')) this.over(elsewhere(e.target, ITEM)); }, { passive: true });
    page.el.addEventListener('pointerleave', () => { if (!this.asks && !this.stays) this.over(null); });
    page.el.addEventListener('scroll', () => { if (this.stays && performance.now() < this.brought) return; this.asks = false; this.stays = false; this.over(null); }, { passive: true });
    page.el.addEventListener('pointerdown', (e) => { if (this.stays && !elsewhere(e.target, '.itemacts')) { this.stays = false; this.over(null); } }, true);
    // Asked for without the pointer resting there: a right press, or the menu key. They stay until one is chosen or Escape.
    page.el.addEventListener('contextmenu', (e) => { const at = elsewhere(e.target, ITEM); if (!at) return; e.preventDefault(); this.menu(at); });
    page.el.addEventListener('keydown', (e) => {
      if ((this.asks || this.stays) && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.asks = false; this.stays = false; this.over(null); page.focus(); return; }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { const at = this.near(); if (at) { e.preventDefault(); e.stopPropagation(); this.menu(at); } return; }
      if (elsewhere(e.target, '.itemacts') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const all = [...this.el.querySelectorAll<HTMLElement>('button')], i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); e.stopPropagation(); all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]?.focus(); }
    }, true);
  }
  /** They stay there, whatever the pointer does. */
  private stays = false;
  /** The item that has the keys, or stands in the line the pencil is on. */
  private near(): HTMLElement | null {
    const a = document.activeElement, own = elsewhere(a, ITEM), node = getSelection()?.anchorNode ?? null, line = elsewhere(node instanceof Element ? node : node?.parentElement ?? null, '[data-line]');
    return own ?? line?.querySelector<HTMLElement>(':scope > .row figure.thing[data-thing]') ?? null;
  }
  /** Until when the page moving is our own doing (the item brought into sight), not the reader's. */
  private brought = 0;
  private menu(at: HTMLElement): void { this.asks = false; this.stays = true; this.on = null; this.brought = performance.now() + 300; at.scrollIntoView({ block: 'nearest' }); this.over(at); this.el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); this.el.scrollIntoView({ block: 'nearest' }); }

  private over(at: HTMLElement | null): void {
    if (at === this.on && (!at || !this.el.hidden)) return;
    this.on = at; this.el.hidden = !at;
    if (at) this.draw();
  }
  private draw(): void {
    const at = this.on!, id = at.dataset.thing!, t = mem.things.get(id), line = elsewhere(at, '[data-line]')!.dataset.line!, hid = mem.own.hid.includes(id);
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button', { 'aria-label': name, title: name, onclick: does }, sign(d)), { host } = this.page, src = t && sourceOf(t), done = (): void => { this.stays = false; this.over(null); };
    this.el.replaceChildren(...(this.asks
      ? [h('span', null, 'Remove this from the page?'), h('button.sure', { onclick: () => this.remove(line, id) }, ink('Remove')), h('button', { onclick: () => { this.asks = false; this.draw(); } }, ink('Cancel'))]
      : [...(host.view && t ? [act('Open', SIGNS.large, () => { const r = at.getBoundingClientRect(); done(); this.page.flush(); host.view!(id, { page: this.page.place, line, at: r }); })] : []),
        act('Write a note', SIGNS.pencil, () => { const r = at.getBoundingClientRect(); done(); this.page.noteOn(at, line, r.left + r.width * .3, r.top + r.height * .3); }),
        ...(t ? webActs(t) : []),
        ...(t && src?.site && host.more ? [act(`More from ${src.by || src.site}`, SIGNS.onward, () => { done(); host.more!(id); })] : []),
        ...(host.pop && t ? [act('Pop out', SIGNS.float, () => { const r = at.getBoundingClientRect(); done(); this.page.flush(); host.pop!(id, { page: this.page.place, line, run: runOf(this.page.place).map((x) => x.id) }, screenX + r.left, screenY + r.top); })] : []),
        act(hid ? 'Show it again' : 'Hide', hid ? SIGNS.seen : SIGNS.unseen, () => this.hide(id, !hid)), ...(shell && t?.file ? [act('Show in folder', SIGNS.folder, () => shell!.reveal(id))] : []), act('Remove…', SIGNS.trash, () => { this.asks = true; this.draw(); })]));
    const r = at.getBoundingClientRect(), o = this.page.el.getBoundingClientRect();
    this.el.style.left = `${Math.max(6, r.right - o.left - this.el.offsetWidth - 6)}px`;
    // Over a picture or a film they lie on its corner; a card is words, which they would cover: there they stand just over it.
    const seen = at.matches('.picture, .film, .pdf') && r.height > 90, top = r.top - o.top + this.page.el.scrollTop;
    this.el.style.top = `${seen ? top + Math.min(6, Math.max(0, (r.height - this.el.offsetHeight) / 2)) : Math.max(this.page.el.scrollTop + 2, top - this.el.offsetHeight + 3)}px`;
  }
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
