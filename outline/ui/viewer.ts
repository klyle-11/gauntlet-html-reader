// One thing, large, in a room of its own colours: write on it anywhere, and beside it what one has said about it, where
// it is used, and what is like it.
import { life, notesOn } from '../core/life.ts';
import type { Thing } from '../core/model.ts';
import { atMoment, toWords } from '../core/out.ts';
import { ago } from '../core/bits.ts';
import { pickUp } from './drag.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS, spread } from './draw.ts';
import { room } from './look.ts';
import { unrolled } from './life.ts';
import { standing } from './live.ts';
import { count, recall, writeOn } from './marks.ts';
import { mem } from './memory.ts';
import { Page, type Host } from './page.ts';
import { passageOf } from './passage.ts';
import { player } from './player.ts';
import { alone, spotted } from './press.ts';
import { draw, filmed, fromOf, nameOf, pictureOf, ratio, smallOf, tiny, veiled } from './things.ts';

export class Viewer {
  readonly el: HTMLElement;
  readonly place: string;
  readonly page: Page;
  /** The colours of its room, from the thing's own. */
  readonly colours: Record<string, string> | null;
  private host: Host;
  private stage = h('div.stage');
  private rest = h('div.rest');
  private zoom = 1;
  private off: (() => void)[] = [];
  /** The line it was opened from: what is written on it here is written there. */
  readonly line: string;

  constructor(t: Thing, host: Host, line = '') {
    this.place = `t:${t.id}`; this.host = host; this.line = line;
    // The words that were taken and a part of a picture are looked at with what they are from.
    this.page = new Page(this.place, host);
    this.el = h(`div.viewer.${t.kind}`, null, this.stage, h('div.about', null, h('h1', null, ink(nameOf(t))), h('p.from', null, this.source(t)), this.page.el, this.rest));
    const colours = ['picture', 'film', 'piece'].includes(t.kind) ? room((t.of ? mem.things.get(t.of)?.tint : t.tint) ?? []) : null;
    this.colours = colours;
    if (colours) { this.el.classList.add('room', 'roomed'); for (const [k, v] of Object.entries(colours)) this.el.style.setProperty(k, v); }
    void this.show(t);
    void this.around(t);
    const size = new ResizeObserver(() => { this.el.classList.toggle('tall', this.el.clientWidth < 860); this.fit(); });
    size.observe(this.el);
    let soon = 0;
    this.off.push(() => { size.disconnect(); clearTimeout(soon); }, mem.on((rows) => {
      if (rows.some((r) => r[2] === t.id && (r[3].file !== undefined || r[3].kind !== undefined))) void this.show(mem.things.get(t.id)!);
      if (rows.some((r) => r[1] === 'line' || r[2] === t.id)) { clearTimeout(soon); soon = window.setTimeout(() => { this.knows(); this.told(mem.things.get(t.id)!); }, 60); }
    }));
    this.stage.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.larger(spread(e), e.clientX, e.clientY); }, { passive: false });
    this.el.addEventListener('dragstart', (e) => { const x = elsewhere(e.target, '[data-thing],[data-said]'); if (x && !elsewhere(e.target, '.page')) pickUp(e, x.dataset.said ? { lines: [x.dataset.said], things: [] } : { lines: [], things: [x.dataset.thing!] }); });
    this.stage.addEventListener('click', (e) => { if (elsewhere(e.target, '.knows')) { e.preventDefault(); e.stopPropagation(); recall(this.place, this.line); } }, true);
    this.stage.addEventListener('go', (e) => host.go((e as CustomEvent<string>).detail, 'beside'));
    this.rest.addEventListener('click', (e) => { const x = elsewhere(e.target, '[data-thing],[data-to]'); if (x) host.go(x.dataset.to ?? `t:${x.dataset.thing}`, cmd(e) ? 'beside' : 'here'); });
  }
  close(): void { this.unpress?.(); for (const f of this.off) f(); this.page.close(); this.el.remove(); }

  private source(t: Thing): (HTMLElement | string | null)[] {
    const of = t.of && !mem.shut.has(t.id) ? mem.things.get(t.of) : undefined, url = t.spot?.t !== undefined ? atMoment(t.url, t.spot.t) : t.kind === 'piece' && t.mime !== 'table' ? toWords(t.url, t.words) : t.url;
    return [of ? h('a.ink', { onclick: () => { if (t.kind === 'piece' && t.spot && this.host.back) this.host.back(`t:${of.id}`, t.spot); else this.host.go(`t:${of.id}`); } }, fromOf(t)) : /^https?:/.test(t.url) ? h('a.ink', { href: url, title: t.url, onclick: (e: MouseEvent) => { e.preventDefault(); this.host.go(url); } }, fromOf(t) || t.site || t.url) : fromOf(t) ? ink(fromOf(t)) : null, ink(ago(t.made))];
  }

  private async show(it: Thing): Promise<void> {
    const t = veiled(it);
    if (t.kind === 'piece' && t.words) { this.stage.replaceChildren(h('figure.thing.piece.large', { 'data-thing': t.id, draggable: 'true' }, h('blockquote', null, passageOf(t) ?? ink(t.words)))); return; }
    const pic = pictureOf(t, true), el = h(`figure.thing.large.${t.kind}`, { 'data-thing': t.id, draggable: 'true' }, pic, t.kind === 'sound' ? h('button.play', { 'aria-label': 'Play' }, sign(SIGNS.play)) : null, !pic ? h('span.name', null, ink(nameOf(t))) : null);
    if (t.kind === 'film') filmed(el, t);
    // Looked at by itself, a picture that can move does, also where the others are to stand still.
    if (pic instanceof HTMLImageElement && mem.own.still) { pic.src = standing(pic.getAttribute('src')!, false); delete pic.dataset.moves; }
    this.stage.replaceChildren(el);
    this.fit();
    // Its copy arrived while it played: the film that is heard goes into the picture drawn anew, and on.
    player.dress(this.stage);
    const at = { line: this.line };
    if (spotted(t)) writeOn(el, t, at, false);
    this.knows();
    // One press selects it (a film or a sound plays), two rapid ones open a viewer for it, a later press on a spot of a picture or a film notes there: as on a page.
    this.unpress?.();
    this.unpress = alone(el, t, { at, page: this.place, ...(this.host.view ? { open: () => this.host.view!(t.id, { page: this.place, line: this.line, run: [t.id], at: el.getBoundingClientRect() }) } : {}) });
  }
  private unpress: (() => void) | null = null;
  /** How much is written on it that is not shown, at its corner. */
  private knows(): void { const el = this.stage.querySelector<HTMLElement>('figure'); el?.querySelector(':scope > .knows')?.remove(); const notes = notesOn(mem, this.place.slice(2), this.line), n = notes.old ? count(this.place, this.line) : null; if (el && n) { n.textContent = String(notes.old); n.classList.remove('bare'); el.append(n); } }
  /** Where it has been, and what was said of it there. */
  private told(t: Thing): void { const all = unrolled(life(mem, this.place).filter((s) => s.how !== 'on'), { long: true }), had = this.rest.querySelector('.life'); void t; if (had && all) had.replaceWith(all); else if (had) had.remove(); else if (all) this.rest.prepend(all); }
  /** As large as there is room for, and then by hand. */
  private fit(): void {
    const el = this.stage.querySelector<HTMLElement>('figure.picture,figure.film,figure.piece:has(.crop),figure.sound'), t = el && mem.things.get(el.dataset.thing!);
    if (!el || !t) return;
    const pad = getComputedStyle(this.stage), wide = parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight), high = parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom);
    const r = ratio(t), w = this.stage.clientWidth - wide, tall = Math.max(200, (!this.el.classList.contains('tall') ? this.stage.clientHeight : (document.documentElement.dataset.tall === 'fits' ? innerHeight : this.el.clientHeight) * .62) - high);
    el.style.width = `${Math.round(Math.min(w, tall * r) * this.zoom)}px`; el.style.aspectRatio = String(r);
  }
  /** With the keys: about the middle of what is seen. */
  size(by: 1 | -1 | 0): void { const r = this.stage.getBoundingClientRect(); if (by) this.larger(by > 0 ? 1.25 : .8, r.left + r.width / 2, r.top + r.height / 2); else { this.zoom = 1; this.fit(); } }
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
    const pieces = [...mem.pieces.get(t.id) ?? []].map((id) => mem.things.get(id)!).filter((p) => !p.gone);
    const alike = (await (await fetch(`/api/alike?id=${t.id}`)).json() as { key: string }[]).flatMap(({ key }) => (key[0] === 't' ? mem.things.get(key.slice(2)) ?? [] : [])).filter((x) => smallOf(x)).slice(0, 9);
    this.rest.replaceChildren(...[
      t.tint.length ? h('div.tints', null, t.tint.map((c) => h('i', { style: { background: c }, title: c }))) : null,
      unrolled(life(mem, this.place).filter((s) => s.how !== 'on'), { long: true }),
      pieces.length ? h('div.pieces', null, pieces.map((p) => draw(p))) : null,
      alike.length ? h('div.alike', null, alike.map((x) => tiny(x, { alt: nameOf(x), title: nameOf(x), draggable: 'true', 'data-thing': x.id }))) : null,
    ].filter((x) => !!x));
  }
}
