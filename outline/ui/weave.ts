// The year, woven: a thread for every day, of the grey of what was written that day, the colour of each outline one wrote
// in, and the colours of what was kept. Today is at the right. Pass along it to see a day; press to go there.
import { addDays, dayAt, dayName, dayOf } from '../core/bits.ts';
import type { Line, Row } from '../core/model.ts';
import { h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { nameFor, smallOf, wordsOf } from './things.ts';

/** What a day weighs: how much was written, in which colours, and the colours of what was kept. */
interface Weight { words: number; parts: [colour: string, words: number][]; tints: string[] }
/** So many outlines are told apart in a thread that is a few pixels wide: those one wrote most in. */
const COLOURS = 5;
function weigh(day: string): Weight {
  const tints: string[] = [], by = new Map<string, number>(), parts: Weight['parts'] = [], kept = (l: Line): void => { for (const id of l.things) { const c = mem.shut.has(id) ? undefined : mem.things.get(id)?.tint; if (c?.length) tints.push(c.reduce((a, b) => (vivid(b) > vivid(a) ? b : a))); } };
  let own = 0;
  for (const id of mem.pages.get(`d:${day}`) ?? []) { const l = mem.lines.get(id)!; own += l.words.length; kept(l); }
  for (const l of mem.begun(day)) if (!l.same) { const on = l.page[0] === 't' ? '' : l.page.slice(2); by.set(on, (by.get(on) ?? 0) + l.words.length); kept(l); }
  for (const [on, n] of [...by].sort((a, b) => b[1] - a[1])) { const lib = parts.length < COLOURS && n ? mem.libraries.get(on) : undefined; if (lib) parts.push([`oklch(.72 .11 ${hueOf(lib)})`, n]); else own += n; }
  if (own) parts.unshift(['', own]);
  return { words: parts.reduce((all, [, n]) => all + n, 0), parts, tints };
}

export class Weave {
  readonly el: HTMLElement;
  private canvas = h('canvas');
  private said = h('div.said', { hidden: true });
  private days: string[] = [];
  private step = 4;
  private soon = 0;
  private off: () => void;
  constructor(go: (day: string) => void) {
    this.el = h('div.weave', { role: 'img', 'aria-label': 'The days before this one' }, this.canvas, this.said);
    const at = (e: MouseEvent): number => Math.max(0, Math.min(this.days.length - 1, Math.floor((e.clientX - this.canvas.getBoundingClientRect().left) / this.step)));
    this.canvas.addEventListener('pointermove', (e) => this.show(at(e)));
    this.canvas.addEventListener('pointerleave', () => { this.said.hidden = true; this.draw(); });
    this.canvas.addEventListener('click', (e) => { let i = at(e); const has = (d: number): boolean => { const w = this.days[d] === undefined ? undefined : this.of(this.days[d]); return !!w && (w.words > 0 || w.tints.length > 0); }; for (let n = 0; n < 6 && !has(i); n++) if (has(i + n)) i += n; else if (has(i - n)) i -= n; go(this.days[i]); });
    // The page is there first, and then the thread over it.
    const size = new ResizeObserver(() => { clearTimeout(this.soon); this.soon = window.setTimeout(() => this.draw(), this.days.length ? 0 : 30); });
    size.observe(this.el);
    const off = mem.on((rows) => { this.heard(rows); clearTimeout(this.soon); this.soon = window.setTimeout(() => this.draw(), 400); });
    this.off = () => { size.disconnect(); off(); };
  }
  close(): void { clearTimeout(this.soon); this.off(); }

  // What each day weighs is known until something of that day is changed.
  private known = new Map<string, Weight>();
  private of(day: string): Weight { let w = this.known.get(day); if (!w) this.known.set(day, w = weigh(day)); return w; }
  private heard(rows: Row[]): void {
    for (const [stamp, kind, id, f] of rows) {
      const l = kind === 'line' ? mem.lines.get(id) : undefined;
      // Where a line was before is not said, nor which days have to do with a colour.
      if (kind === 'place' || (kind === 'thing' && (!stamp || 'tint' in f)) || (l && 'page' in f && !('made' in f))) { this.known.clear(); return; }
      if (l) { this.known.delete(dayAt(l.made)); if (l.page[0] === 'd') this.known.delete(l.page.slice(2)); }
    }
  }

  private draw(over = -1): void {
    const w = this.el.clientWidth, tall = this.el.clientHeight, sharp = devicePixelRatio || 1;
    if (!w || !tall) return;
    const n = Math.min(366, Math.floor(w / this.step)), today = dayOf(Date.now()), g = this.canvas.getContext('2d')!, style = getComputedStyle(this.el), ink = style.getPropertyValue('--muted').trim() || '#888', line = style.getPropertyValue('--line').trim() || '#ccc';
    this.days = Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
    this.canvas.width = n * this.step * sharp; this.canvas.height = tall * sharp;
    this.canvas.style.width = `${n * this.step}px`; this.canvas.style.height = `${tall}px`;
    g.scale(sharp, sharp);
    this.days.forEach((day, i) => {
      const x = i * this.step, wide = this.step - 1.4;
      let y = tall - 1;
      const { words, parts, tints } = this.of(day);
      g.globalAlpha = over < 0 || over === i ? 1 : .45;
      if (!words && !tints.length) { g.fillStyle = line; g.fillRect(x, y - 1, wide, 1); return; }
      const high = Math.min(tall * .5, words ? 2 + Math.sqrt(words) * .45 : 0), each = tints.length ? Math.min(5, (tall - 2 - high) / tints.length) : 0;
      for (const [c, n] of parts) { const part = high * n / words; g.fillStyle = c || ink; g.fillRect(x, y - part, wide, part); y -= part; }
      for (const c of tints) { g.fillStyle = c; g.fillRect(x, y - each, wide, each + .3); y -= each; }
    });
  }
  private show(i: number): void {
    const day = this.days[i];
    if (!day) return;
    const there = mem.elsewhere(day), lines = [...[...mem.pages.get(`d:${day}`) ?? []].map((id) => mem.lines.get(id)!), ...there.flatMap((x) => x.lines)], pics = lines.flatMap((l) => l.things).map((t) => mem.things.get(t)).filter((t) => t && smallOf(t)).slice(0, 3), words = lines.map(wordsOf).find((x) => x.length > 3) ?? '';
    this.draw(i);
    this.said.hidden = false;
    this.said.replaceChildren(h('b', null, ink(dayName(day))), pics.length ? h('span', null, pics.map((t) => h('img', { src: smallOf(t!), alt: '' }))) : '', words ? h('p', null, ink(words.slice(0, 90))) : '', there.length ? h('p.in', null, there.slice(0, 4).flatMap(({ page }) => [nameFor(page), ' '])) : '');
    const x = i * this.step, w = this.el.clientWidth;
    this.said.style.left = `${Math.max(0, Math.min(w - 230, x - 110))}px`;
  }
}
const vivid = (hex: string): number => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); };
