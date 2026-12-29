// Choosing how it looks. There is nothing to imagine: pass over a choice and the page itself is that, press and it stays.
// What one likes is kept beside the themes, drawn as itself, and put on again with one press. The same panel says where it
// is all kept, and what can be done here, each with its keys.
import type { Look, Own } from '../core/home.ts';
import { received, comes } from './drag.ts';
import type { Can } from './does.ts';
import { h, ink, sign, SIGNS } from './draw.ts';
import { FACES, family, type Face } from './faces.ts';
import { colourName, dress, THEMES, wordsOn } from './look.ts';
import { complete, fromOklab, inMode, levels as made } from './levels.mjs';
import { mem } from './memory.ts';
import { edge } from './shell.ts';
import { tiny } from './things.ts';
import { Where } from './where.ts';

type Which = 'mine' | 'theirs';
export type Leaf = 'looks' | 'where' | 'can';
const LEAVES: [Leaf, string][] = [['looks', 'How it looks (Appearance)'], ['where', 'Where it is kept (Storage)'], ['can', 'What it can do (Commands)']];
const levels = made as unknown as (theme: object, dark: boolean) => Record<string, string>;
const KEYS = ['theme', 'mine', 'theirs', 'mineOn', 'theirsOn', 'paperOn', 'solid', 'behind'] as const;

/** A chart of colours to stand words on: twelve hues, from pale to deep, and the greys between white and black, none of them pure. */
const at = (l: number, c: number, hue: number): string => fromOklab(l, c * Math.cos(hue * Math.PI / 180), c * Math.sin(hue * Math.PI / 180));
const HUES = [20, 42, 62, 86, 104, 128, 152, 184, 222, 254, 286, 330];
const CHART = [...([[.945, .035], [.88, .085], [.78, .15], [.58, .17], [.36, .1]] as const).map(([l, c]) => HUES.map((hue) => at(l, c, hue)))].map((row, i) => [...row, at([.975, .85, .66, .4, .21][i], .006, 80)]);

export class Looks {
  readonly el = h('aside.looks', { hidden: true, 'aria-label': 'How it looks' });
  leaf: Leaf = 'looks';
  /** Everything one can do, for the list of it. */
  cans: () => Record<string, Can[]> = () => ({});
  private where = new Where();
  private which: Which = 'mine';
  private here: string[] | null = null;      // the faces that are on this computer
  private from = '';                         // a picture whose colours are offered
  private away = new Set<Look>();            // taken away, until the panel is closed

  constructor() {
    const over = (e: Event): void => { const c = (e.target as Element).closest<HTMLElement>('[data-try]'); dress(c ? { ...mem.own, ...JSON.parse(c.dataset.try!) as Partial<Own> } : mem.own); };
    this.el.addEventListener('pointerover', over);
    this.el.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) over(e); });
    this.el.addEventListener('pointerleave', () => dress());
    this.el.addEventListener('click', (e) => { const c = (e.target as Element).closest<HTMLElement>('[data-try]'); if (c && !(e.target as Element).closest('[contenteditable]')) this.keep(JSON.parse(c.dataset.try!) as Partial<Own>); });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.show(false); } });
    document.addEventListener('pointerdown', (e) => { if (!this.el.hidden && !this.el.contains(e.target as Node) && !(e.target as Element).closest('[data-to="looks"], [data-to="where"]')) this.show(false); }, true);
    this.el.addEventListener('dragover', (e) => { if (comes(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); } });
    // A picture let go on the colours gives its own; anywhere else on the panel it goes behind the words.
    this.el.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      const colours = !!(e.target as Element).closest('.chart');
      void received(e.dataTransfer!).then((c) => { const t = c.things.find((x) => mem.things.get(x)?.tint.length); if (!t) return; if (colours) { this.from = t; this.draw(); } else this.keep({ behind: t, ...(mem.own.solid === 1 ? { solid: 0 } : {}) }); });
    });
  }
  /** Whether it is open by this name at the edge. “Aa” is all of it, whichever leaf one has turned to. */
  open(to: 'looks' | 'where'): boolean { return !this.el.hidden && (to === 'looks' || this.leaf === to); }
  show(on = this.el.hidden, leaf: Leaf = 'looks'): void {
    if (on) this.leaf = leaf;
    if (!on && this.away.size) { void mem.setOwn({ looks: mem.own.looks.filter((l) => !this.away.has(l)) }); this.away.clear(); }
    this.el.hidden = !on;
    if (on) this.draw(); else dress();
    this.where.show(on && this.leaf === 'where');
  }
  /** Everything a step larger or smaller, or as it was at first. */
  size(by: 1 | -1 | 0): void { this.keep({ size: by ? Math.max(12, Math.min(28, Math.round(mem.own.size) + by)) : 16 }); }
  /** With paper or without: the way one last had it. */
  paper(): void { if (mem.own.solid > 0) mem.lastSolid = mem.own.solid; this.keep({ solid: mem.own.solid ? 0 : mem.lastSolid }); }
  /** The next of the looks one kept. */
  next(): void { const all = this.all(); if (all.length) this.keep(all[(all.findIndex((l) => same(l, mem.own)) + 1) % all.length]); }
  private all(): Partial<Own>[] { const kept = mem.own.looks.map(worn); return kept.length ? [{ ...worn(mem.own), ...PLAIN }, ...kept] : Object.keys(THEMES).map((theme) => ({ ...worn(mem.own), theme, ...PRESET })); }
  keep(own: Partial<Own>): void { void mem.setOwn(own); dress(); if (!this.el.hidden) this.draw(); }

  private leaves(): HTMLElement { return h('nav.leaves', null, LEAVES.map(([leaf, name]) => h('button', { class: leaf === this.leaf ? 'on' : undefined, onclick: () => { dress(); this.show(true, leaf); this.el.scrollTop = 0; } }, ink(name)))); }
  /** All of it, each pressed to do it. Those with keys say them, those with a sign that is typed, that. */
  private list(): HTMLElement[] {
    return Object.entries(this.cans()).map(([name, all]) => h('section.can', null, h('h3', null, ink(name)), all.map((c) => h('button', { onpointerdown: (e: Event) => e.preventDefault(), onclick: () => { this.show(false); c.go(); } }, ink(c.name), c.sign ? h('code', null, ink(c.sign)) : null, c.keys ? h('kbd', null, ink(c.keys)) : null))));
  }
  private draw(): void {
    this.el.setAttribute('aria-label', LEAVES.find(([l]) => l === this.leaf)![1]);
    this.el.dataset.leaf = this.leaf;
    if (this.leaf === 'where') { this.el.replaceChildren(this.leaves(), this.where.el); return; }
    if (this.leaf === 'can') { this.el.replaceChildren(this.leaves(), ...this.list()); return; }
    const own = mem.own, one = (f: Face): HTMLElement => this.face(f.id, f.name), other = [own.mine, own.theirs].filter((x) => !FACES.some((f) => f.id === x));
    const tab = (w: Which, name: string): HTMLElement => { const c = own[`${w}On`]; const on = c ? wordsOn(c) : null; return h('button', { class: this.which === w ? 'on' : undefined, style: { fontFamily: `var(--${w === 'mine' ? 'own' : 'theirs'})` }, onclick: () => { this.which = w; this.draw(); } }, h('span.ink', { style: on ? { background: on.on, color: on.ink } : undefined }, name)); };
    const slide = (name: string, key: 'size' | 'solid', from: number, to: number, step: number): HTMLElement => h('label', null, ink(name), h('input', { type: 'range', min: String(from), max: String(to), step: String(step), value: String(own[key]), 'aria-label': name, oninput: (e: Event) => dress({ ...mem.own, [key]: Number((e.target as HTMLInputElement).value) }), onchange: (e: Event) => this.keep({ [key]: Number((e.target as HTMLInputElement).value) }) }));
    const find = h('input', { type: 'text', placeholder: 'any other on this computer', spellcheck: false, 'aria-label': 'Any other typeface on this computer', onfocus: () => void this.look(), oninput: () => this.offer(find.value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && find.value.trim()) this.keep({ [this.which]: find.value.trim() }); } });
    const behind = mem.things.get(own.behind), scroll = this.el.scrollTop;
    this.el.replaceChildren(
      this.leaves(),
      this.themes(),
      h('details.background', { ...(this.el.querySelector('details.background[open]') ? { open: '' } : {}) },
        h('summary', null, 'Background · ' + (own.paperOn || 'Theme')), this.chart('paperOn')),
      edge() ? h('label.pinsize', null, ink('Pins'), h('input', { type: 'range', min: '100', max: '200', step: '1', value: String(Math.round(own.pinScale * 100)), 'aria-label': 'Pin size',
        oninput: (e: Event) => { const input = e.target as HTMLInputElement; input.nextElementSibling!.textContent = input.value + '%'; edge()!.scale(input.valueAsNumber / 100); },
        onchange: (e: Event) => this.keep({ pinScale: (e.target as HTMLInputElement).valueAsNumber / 100 }) }), h('output', null, Math.round(own.pinScale * 100) + '%')) : document.createDocumentFragment(),
      h('div.colours', null, ([['light', 'Day'], ['dark', 'Night'], ['auto', 'As the computer']] as const).map(([id, name]) => { const l = levels(inMode(complete(id === 'dark' ? { dark: true, background: '#15181c', ink: '#ece8df', accent: '#ff9566' } : { background: '#f7f4ee', ink: '#211e18', accent: '#c4481c' }), id === 'dark'), id === 'dark'); return h('button', { 'data-try': JSON.stringify({ dark: id, paperOn: '' }), class: own.dark === id ? 'on' : undefined, style: id === 'auto' ? undefined : { background: l.paper, color: l.ink } }, name); })),
      h('div.whose', null, tab('mine', 'What I write'), tab('theirs', 'What I read')),
      this.chart(),
      h('div.faces', null, h('div', null, FACES.filter((f) => f.sort === 'sans').map(one)), h('div', null, FACES.filter((f) => f.sort !== 'sans').map(one))),
      ...other.length ? [h('div.others', null, other.map((x) => this.face(x, x)))] : [],
      find, h('div.offered'),
      slide('Size', 'size', 13, 24, .5), slide('Paper', 'solid', 0, 1, .05),
      h('div.behind', null, behind && !behind.gone ? h('button', { 'data-try': '{"behind":""}', title: 'Take it away' }, tiny(behind), ink('behind the words')) : own.solid < 1 ? ink('drop a picture here to have it behind') : null),
      h('button.turns', { 'aria-pressed': String(own.turns), 'data-try': JSON.stringify({ turns: !own.turns }) }, ink(own.turns ? 'Words turn under the pointer' : 'Words stay as they are under the pointer')),
      h('button.turns', { 'aria-pressed': String(!own.still), 'data-try': JSON.stringify({ still: !own.still }) }, ink(own.still ? 'Films and moving pictures stand still until one opens them' : 'Films and moving pictures play by themselves')),
      ...edge() ? [
        h('button.turns', { 'aria-pressed': String(own.stay), 'data-try': JSON.stringify({ stay: !own.stay }) }, ink(own.stay ? 'The page stays when I turn to another app' : 'The page goes when I turn to another app')),
        h('button.turns', { 'aria-pressed': String(own.faint), 'data-try': JSON.stringify({ faint: !own.faint }) }, ink(own.faint ? 'In another app, what stays or floats grows faint; under the pointer it is clear again' : 'In another app, what stays or floats is as clear as ever')),
      ] : [],
    );
    this.el.scrollTop = scroll;
  }

  /** The themes, and beside them the looks one kept, each as it is. */
  private themes(): HTMLElement {
    const own = mem.own, dark = document.documentElement.dataset.night === 'true', plain = !own.paperOn && own.mineOn === '' && own.theirsOn === '';
    const chip = (l: Look): HTMLElement => {
      const paper = levels(inMode(dark ? (THEMES[l.theme] ?? THEMES.paper).night : (THEMES[l.theme] ?? THEMES.paper).day, dark), dark), one = l.mineOn ? wordsOn(l.mineOn) : l.paperOn ? wordsOn(l.paperOn) : { on: paper.paper, ink: paper.ink }, two = l.theirsOn ? wordsOn(l.theirsOn) : null, gone = this.away.has(l);
      const name = h('span', { style: { background: one.on, color: one.ink, fontFamily: family(l.mine, 'space-grotesk') }, spellcheck: false, title: 'Press twice to call it something else', ondblclick: () => { name.contentEditable = 'plaintext-only'; name.focus(); getSelection()!.selectAllChildren(name); }, onblur: () => { if (name.isContentEditable) { l.name = name.innerText.trim() || l.name; name.contentEditable = 'false'; this.keep({ looks: own.looks }); } }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); name.blur(); } } }, l.name);
      return h('div', { class: `kept-look${same(worn(l), own) ? ' on' : ''}${gone ? ' gone' : ''}` }, h('button', { 'data-try': JSON.stringify(worn(l)) }, name, two || l.theirs !== l.mine ? h('span', { style: { background: two?.on ?? paper.paper, color: two?.ink ?? paper.ink, fontFamily: family(l.theirs, 'newsreader') } }, 'Aa') : null),
        h('button.x', { title: gone ? 'Keep it after all' : 'Take this look away', onclick: () => { if (gone) this.away.delete(l); else this.away.add(l); this.draw(); } }, ink(gone ? 'put back' : '×')));
    };
    const kept = own.looks.some((l) => same(worn(l), own)), bare = plain && own.solid === 1 && !own.looks.length && own.mine === 'space-grotesk' && own.theirs === 'newsreader';
    return h('div.themes', null,
      h('div.colours', null, Object.entries(THEMES).map(([id, t]) => { const l = levels(inMode(dark ? t.night : t.day, dark), dark); return h('button', { 'data-try': JSON.stringify({ theme: id, ...PRESET }), class: plain && own.theme === id ? 'on' : undefined, style: { background: l.rail, color: l.ink } }, t.name); })),
      own.looks.length ? h('div.mylooks', null, own.looks.map(chip)) : null,
      kept || bare ? null : h('button.keep', { onclick: () => this.keep({ looks: [...own.looks, { name: this.called(), ...worn(own) } as Look] }) }, ink('Keep this look')));
  }
  private called(): string {
    const own = mem.own, two = [own.mineOn, own.theirsOn].filter(Boolean).map(colourName), first = own.paperOn || (two.length ? [two[0], ...two.slice(1).map((c) => c.toLowerCase())].join(', ') : THEMES[own.theme]?.name ?? 'Look'), taken = new Set(own.looks.map((l) => l.name)), face = FACES.find((f) => f.id === own.mine)?.name ?? own.mine;
    for (const name of [first, `${first}, ${face}`]) if (!taken.has(name)) return name;
    let n = 2;
    while (taken.has(`${first} ${n}`)) n++;
    return `${first} ${n}`;
  }

  /** The colours to stand words on. */
  private chart(key: 'paperOn' | 'mineOn' | 'theirsOn' = `${this.which}On`): HTMLElement {
    const now = mem.own[key], swatch = (c: string): HTMLElement => h('button', { 'data-try': JSON.stringify({ [key]: c }), class: now === c ? 'on' : undefined, title: colourName(c), 'aria-label': colourName(c), style: { background: c, color: wordsOn(c).ink } });
    const pic = mem.things.get(this.from || mem.own.behind), own = pic && !pic.gone ? pic.tint : [];
    const any = h('input', { type: 'color', value: now || '#f2d472', 'aria-label': 'Any colour', oninput: () => dress({ ...mem.own, [key]: any.value }), onchange: () => this.keep({ [key]: any.value }) });
    const Dropper = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
    const hex = h('input', { type: 'text', placeholder: '#rrggbb', value: now, spellcheck: false, 'aria-label': ({ paperOn: 'Background', mineOn: 'Writing', theirsOn: 'Reading' })[key] + ' hex colour',
      oninput: () => hex.setCustomValidity(''),
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } } });
    const apply = (): void => {
      const value = hex.value.trim().replace(/^#/, '').toLowerCase();
      if (/^[a-f0-9]{6}$/.test(value)) this.keep({ [key]: '#' + value });
      else { hex.setCustomValidity('Enter six hex digits, for example #faecd5'); hex.reportValidity(); }
    };
    return h('div.chart', null, h('div.any', null, hex, h('button', { onclick: apply }, ink('Apply hex'))), h('div.swatches', null, CHART.flat().map(swatch)), own.length ? h('div.tinted', null, tiny(pic!), own.map(swatch)) : null,
      h('div.any', null, h('button', { 'data-try': JSON.stringify({ [key]: '' }), class: now ? undefined : 'on' }, ink('None')), h('label', null, any, ink('Any')), Dropper ? h('button', { onclick: () => void new Dropper().open().then((c) => this.keep({ [key]: c.sRGBHex }), () => {}) }, sign(SIGNS.dropper), ink('From the screen')) : null));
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
const PRESET = { paperOn: '', mineOn: '', theirsOn: '' };
const PLAIN = { ...PRESET, solid: 1, behind: '' };
const worn = (l: Look | Own): Partial<Own> => Object.fromEntries(KEYS.map((k) => [k, l[k]])) as Partial<Own>;
const same = (a: Partial<Own>, b: Partial<Own>): boolean => KEYS.every((k) => a[k] === b[k]);
