// Choosing how it looks. There is nothing to imagine: pass over a choice and the page itself is that, press and it stays.
import type { Own } from '../core/home.ts';
import { received, comes } from './drag.ts';
import { h, ink } from './draw.ts';
import { FACES, family, type Face } from './faces.ts';
import { dress, THEMES } from './look.ts';
import { complete, inMode, levels as made } from './levels.mjs';
import { mem } from './memory.ts';
import { smallOf } from './things.ts';

type Which = 'mine' | 'theirs';
const levels = made as unknown as (theme: object, dark: boolean) => Record<string, string>;
export class Looks {
  readonly el = h('aside.looks', { hidden: true, 'aria-label': 'How it looks' });
  private which: Which = 'mine';
  private here: string[] | null = null;      // the faces that are on this computer
  private last = 0;                          // how little paper there was, the last time there was less

  constructor() {
    this.el.addEventListener('pointerover', (e) => { const c = (e.target as Element).closest<HTMLElement>('[data-try]'); dress(c ? { ...mem.own, ...JSON.parse(c.dataset.try!) as Partial<Own> } : mem.own); });
    this.el.addEventListener('pointerleave', () => dress());
    this.el.addEventListener('click', (e) => { const c = (e.target as Element).closest<HTMLElement>('[data-try]'); if (c) this.keep(JSON.parse(c.dataset.try!) as Partial<Own>); });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.show(false); } });
    document.addEventListener('pointerdown', (e) => { if (!this.el.hidden && !this.el.contains(e.target as Node) && !(e.target as Element).closest('[data-to="looks"]')) this.show(false); }, true);
    this.el.addEventListener('dragover', (e) => { if (comes(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); } });
    this.el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); void received(e.dataTransfer!).then((c) => { const t = c.things.find((x) => mem.things.get(x)?.kind === 'picture'); if (t) this.keep({ behind: t, ...(mem.own.solid === 1 ? { solid: 0 } : {}) }); }); });
  }
  show(on = this.el.hidden): void { this.el.hidden = !on; if (on) this.draw(); else dress(); }
  /** With paper or without: the way one last had it. */
  paper(): void { this.keep({ solid: mem.own.solid < 1 ? 1 : this.last }); }
  private keep(own: Partial<Own>): void { if (own.solid !== undefined && own.solid < 1) this.last = own.solid; void mem.setOwn(own); dress(); if (!this.el.hidden) this.draw(); }

  private draw(): void {
    const own = mem.own, one = (f: Face): HTMLElement => this.face(f.id, f.name), other = [own.mine, own.theirs].filter((x) => !FACES.some((f) => f.id === x));
    const tab = (w: Which, name: string): HTMLElement => h('button', { class: this.which === w ? 'on' : undefined, style: { fontFamily: `var(--${w === 'mine' ? 'own' : 'theirs'})` }, onclick: () => { this.which = w; this.draw(); } }, ink(name));
    const slide = (name: string, key: 'size' | 'solid', from: number, to: number, step: number): HTMLElement => h('label', null, ink(name), h('input', { type: 'range', min: String(from), max: String(to), step: String(step), value: String(own[key]), 'aria-label': name, oninput: (e: Event) => dress({ ...mem.own, [key]: Number((e.target as HTMLInputElement).value) }), onchange: (e: Event) => this.keep({ [key]: Number((e.target as HTMLInputElement).value) }) }));
    const find = h('input', { type: 'text', placeholder: 'any other on this computer', spellcheck: false, 'aria-label': 'Any other typeface on this computer', onfocus: () => void this.look(), oninput: () => this.offer(find.value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && find.value.trim()) this.keep({ [this.which]: find.value.trim() }); } });
    const behind = mem.things.get(own.behind);
    this.el.replaceChildren(
      h('div.whose', null, tab('mine', 'What I write'), tab('theirs', 'What I read')),
      h('div.faces', null, h('div', null, FACES.filter((f) => f.sort === 'sans').map(one)), h('div', null, FACES.filter((f) => f.sort !== 'sans').map(one))),
      ...other.length ? [h('div.others', null, other.map((x) => this.face(x, x)))] : [],
      find, h('div.offered'),
      slide('Size', 'size', 13, 24, .5), slide('Paper', 'solid', 0, 1, .05),
      h('div.behind', null, behind && !behind.gone ? h('button', { 'data-try': '{"behind":""}', title: 'Take it away' }, h('img', { src: smallOf(behind), alt: '' }), ink('behind the words')) : own.solid < 1 ? ink('drop a picture here to have it behind') : null),
      h('div.colours', null, Object.entries(THEMES).map(([id, t]) => { const night = document.documentElement.dataset.night === 'true', l = levels(inMode(night ? t.night : t.day, night), night); return h('button', { 'data-try': JSON.stringify({ theme: id }), class: own.theme === id ? 'on' : undefined, style: { background: l.paper, color: l.ink, textDecorationColor: l.accent } }, t.name); })),
      h('div.colours', null, ([['light', 'Day'], ['dark', 'Night'], ['auto', 'As the computer']] as const).map(([id, name]) => { const l = levels(inMode(complete(id === 'dark' ? { dark: true, background: '#15181c', ink: '#ece8df', accent: '#ff9566' } : { background: '#f7f4ee', ink: '#211e18', accent: '#c4481c' }), id === 'dark'), id === 'dark'); return h('button', { 'data-try': JSON.stringify({ dark: id }), class: own.dark === id ? 'on' : undefined, style: id === 'auto' ? undefined : { background: l.paper, color: l.ink } }, name); })),
    );
  }
  private face(id: string, name: string): HTMLElement { return h('button', { 'data-try': JSON.stringify({ [this.which]: id }), class: mem.own[this.which] === id ? 'on' : undefined, style: { fontFamily: family(id, 'space-grotesk') } }, ink(name)); }

  private async look(): Promise<void> {
    if (this.here) return;
    const ask = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
    this.here = ask ? await ask().then((all) => [...new Set(all.map((f) => f.family))].sort(), () => []) : [];
  }
  private offer(q: string): void {
    const want = q.trim().toLowerCase();
    this.el.querySelector('.offered')!.replaceChildren(...(want ? [...(this.here ?? []).filter((f) => f.toLowerCase().includes(want)).slice(0, 7), ...(this.here?.length ? [] : [q.trim()])].map((f) => this.face(f, f)) : []));
  }
}
