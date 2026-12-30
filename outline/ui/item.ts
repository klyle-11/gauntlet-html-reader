// The small buttons over an item of a page (a picture, a film, a file, a link): hide it, show its file in its folder, remove
// it. Removing asks first, over the item itself, and can be taken back for a while after.
import { without } from '../core/place.ts';
import { elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { large } from './lightbox.ts';
import { mem } from './memory.ts';
import type { Page } from './page.ts';
import { shell } from './shell.ts';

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
    page.el.addEventListener('pointermove', (e) => { if (!this.asks && !e.buttons && !elsewhere(e.target, '.itemacts')) this.over(elsewhere(e.target, '[data-line] .row figure.thing[data-thing]')); }, { passive: true });
    page.el.addEventListener('pointerleave', () => { if (!this.asks) this.over(null); });
    page.el.addEventListener('scroll', () => { this.asks = false; this.over(null); }, { passive: true });
    page.el.addEventListener('keydown', (e) => { if (this.asks && e.key === 'Escape') { e.stopPropagation(); this.asks = false; this.over(null); } }, true);
  }

  private over(at: HTMLElement | null): void {
    if (at === this.on && (!at || !this.el.hidden)) return;
    this.on = at; this.el.hidden = !at;
    if (at) this.draw();
  }
  private draw(): void {
    const at = this.on!, id = at.dataset.thing!, t = mem.things.get(id), line = elsewhere(at, '[data-line]')!.dataset.line!, hid = mem.own.hid.includes(id);
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button', { 'aria-label': name, title: name, onclick: does }, sign(d));
    this.el.replaceChildren(...(this.asks
      ? [h('span', null, 'Remove this from the page?'), h('button.sure', { onclick: () => this.remove(line, id) }, ink('Remove')), h('button', { onclick: () => { this.asks = false; this.draw(); } }, ink('Cancel'))]
      : [...(this.page.host.light && large(id) ? [act('Open large', SIGNS.large, () => { this.over(null); this.page.flush(); this.page.host.light!(id, this.page.place, line); })] : []), act(hid ? 'Show it again' : 'Hide', hid ? SIGNS.seen : SIGNS.unseen, () => this.hide(id, !hid)), ...(shell && t?.file ? [act('Show in folder', SIGNS.folder, () => shell!.reveal(id))] : []), act('Remove…', SIGNS.trash, () => { this.asks = true; this.draw(); })]));
    const r = at.getBoundingClientRect(), o = this.page.el.getBoundingClientRect();
    this.el.style.left = `${Math.max(6, r.right - o.left - this.el.offsetWidth - 6)}px`;
    this.el.style.top = `${r.top - o.top + this.page.el.scrollTop + Math.min(6, Math.max(0, (r.height - this.el.offsetHeight) / 2))}px`;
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
