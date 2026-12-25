// One thing, large, in a room of its own colours: write on it anywhere, and beside it what one has said about it, where
// it is used, and what is like it.
import type { Thing } from '../core/model.ts';
import { ago } from '../core/bits.ts';
import { pickUp } from './drag.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { room } from './look.ts';
import { writeOn } from './marks.ts';
import { mem } from './memory.ts';
import { Page, type Host } from './page.ts';
import { player, youtubeOf } from './player.ts';
import { draw, fromOf, nameOf, pictureOf, placeName, ratio, smallOf } from './things.ts';

export class Viewer {
  readonly el: HTMLElement;
  readonly place: string;
  readonly page: Page;
  private host: Host;
  private stage = h('div.stage');
  private rest = h('div.rest');
  private zoom = 1;
  private off: (() => void)[] = [];

  constructor(t: Thing, host: Host) {
    this.place = `t:${t.id}`; this.host = host;
    // The words that were taken and a part of a picture are looked at with what they are from.
    this.page = new Page(this.place, host);
    this.el = h(`div.viewer.${t.kind}`, null, this.stage, h('div.about', null, h('h1', null, ink(nameOf(t))), h('p.from', null, this.source(t)), this.page.el, this.rest));
    const colours = ['picture', 'film', 'piece'].includes(t.kind) ? room((t.of ? mem.things.get(t.of)?.tint : t.tint) ?? []) : null;
    if (colours) { this.el.classList.add('room'); for (const [k, v] of Object.entries(colours)) this.el.style.setProperty(k, v); }
    void this.show(t);
    void this.around(t);
    const size = new ResizeObserver(() => { this.el.classList.toggle('tall', this.el.clientWidth < 860); this.fit(); });
    size.observe(this.el);
    this.off.push(() => size.disconnect(), mem.on((rows) => { if (rows.some((r) => r[2] === t.id && (r[3].file !== undefined || r[3].kind !== undefined))) void this.show(mem.things.get(t.id)!); }));
    this.stage.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.larger(Math.exp(-e.deltaY / 200), e.clientX, e.clientY); }, { passive: false });
    this.el.addEventListener('dragstart', (e) => { const x = elsewhere(e.target, '[data-thing]'); if (x && !elsewhere(e.target, '.page')) { pickUp(e, { lines: [], things: [x.dataset.thing!] }); } });
    this.rest.addEventListener('click', (e) => { const x = elsewhere(e.target, '[data-thing],[data-to]'); if (x) host.go(x.dataset.to ?? `t:${x.dataset.thing}`, cmd(e) ? 'beside' : 'here'); });
  }
  close(): void { for (const f of this.off) f(); this.page.close(); this.el.remove(); }

  private source(t: Thing): (HTMLElement | string | null)[] {
    const of = t.of ? mem.things.get(t.of) : undefined;
    return [of ? h('a.ink', { onclick: () => this.host.go(`t:${of.id}`) }, fromOf(t)) : /^https?:/.test(t.url) ? h('a.ink', { href: t.url, title: t.url, onclick: (e: MouseEvent) => { e.preventDefault(); this.host.go(t.url); } }, fromOf(t) || t.site || t.url) : fromOf(t) ? ink(fromOf(t)) : null, ink(ago(t.made))];
  }

  private async show(t: Thing): Promise<void> {
    if (t.kind === 'pdf') { const { PdfView } = await import('./pdf.ts'); const v = new PdfView(t, this.page); this.stage.replaceChildren(v.el); this.off.push(() => v.close()); return; }
    if (t.kind === 'piece' && t.words) { this.stage.replaceChildren(h('figure.thing.piece.large', { 'data-thing': t.id, draggable: 'true' }, h('blockquote', null, ink(t.words)))); return; }
    const pic = pictureOf(t, true), el = h(`figure.thing.large.${t.kind}`, { 'data-thing': t.id, draggable: 'true' }, pic, t.kind === 'film' || t.kind === 'sound' ? h('button.play', { 'aria-label': 'Play' }, sign(SIGNS.play)) : null, !pic ? h('span.name', null, ink(nameOf(t))) : null);
    this.stage.replaceChildren(el);
    this.fit();
    if (t.kind === 'picture' || t.kind === 'piece') { writeOn(el, t, false); el.addEventListener('click', (e) => { if (!elsewhere(e.target, '.note') && String(getSelection()) === '') writeOn(el, t)?.at(e.clientX, e.clientY); }); }
    if (t.kind === 'film' || t.kind === 'sound') el.addEventListener('click', (e) => { if (!e.defaultPrevented) player.play(t.id, { page: this.place, frame: youtubeOf(t) ? null : el }); });
  }
  /** As large as there is room for, and then by hand. */
  private fit(): void {
    const el = this.stage.querySelector<HTMLElement>('figure.picture,figure.film,figure.piece:has(.crop),figure.sound'), t = el && mem.things.get(el.dataset.thing!);
    if (!el || !t) return;
    const r = ratio(t), w = this.stage.clientWidth - 48, tall = Math.max(200, (this.el.classList.contains('tall') ? this.el.clientHeight * .62 : this.stage.clientHeight) - 48);
    el.style.width = `${Math.round(Math.min(w, tall * r) * this.zoom)}px`; el.style.aspectRatio = String(r);
  }
  private larger(by: number, x: number, y: number): void {
    const el = this.stage.querySelector('figure'), r = el?.getBoundingClientRect();
    if (!el || !r) return;
    const px = (x - r.left) / r.width, py = (y - r.top) / r.height;
    this.zoom = Math.max(1, Math.min(12, this.zoom * by));
    this.fit();
    const now = el.getBoundingClientRect();
    this.stage.scrollLeft += now.left + px * now.width - x; this.stage.scrollTop += now.top + py * now.height - y;
  }

  /** Its colours, the lines it is on, what was taken from it, and what is like it. */
  private async around(t: Thing): Promise<void> {
    const lines = [...mem.uses.get(this.place) ?? []].map((id) => mem.lines.get(id)!).filter((l) => !l.gone && l.page !== 'edge' && l.page !== this.place), pages = [...new Set(lines.map((l) => l.page))];
    const pieces = [...mem.pieces.get(t.id) ?? []].map((id) => mem.things.get(id)!).filter((p) => !p.gone);
    const alike = (await (await fetch(`/api/alike?id=${t.id}`)).json() as { key: string }[]).flatMap(({ key }) => (key[0] === 't' ? mem.things.get(key.slice(2)) ?? [] : [])).filter((x) => smallOf(x)).slice(0, 9);
    this.rest.replaceChildren(...[
      t.tint.length ? h('div.tints', null, t.tint.map((c) => h('i', { style: { background: c }, title: c }))) : null,
      pages.length ? h('p.used', null, ink('On ', pages.flatMap((p, i) => [i ? ', ' : '', h('a.place', { 'data-to': lines.find((l) => l.page === p)!.id ? `n:${lines.find((l) => l.page === p)!.id}` : p }, p[0] === 'd' ? ago(new Date(`${p.slice(2)}T12:00`).getTime()) : placeName(p))]))) : null,
      pieces.length ? h('div.pieces', null, pieces.map((p) => draw(p))) : null,
      alike.length ? h('div.alike', null, alike.map((x) => h('img', { src: smallOf(x), alt: nameOf(x), title: nameOf(x), draggable: 'true', 'data-thing': x.id }))) : null,
    ].filter((x): x is HTMLDivElement | HTMLParagraphElement => !!x));
  }
}
