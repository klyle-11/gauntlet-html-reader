// The year, woven: a thread for every day, of the colours of what was kept and the grey of what was written. Today is at
// the right. Pass along it to see a day; press to go there.
import { addDays, dayName, dayOf } from '../core/bits.ts';
import { h, ink } from './draw.ts';
import { mem } from './memory.ts';
import { smallOf, wordsOf } from './things.ts';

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
    this.canvas.addEventListener('click', (e) => { let i = at(e); const has = (d: number): boolean => this.days[d] !== undefined && (mem.pages.get(`d:${this.days[d]}`)?.size ?? 0) > 0; for (let n = 0; n < 6 && !has(i); n++) if (has(i + n)) i += n; else if (has(i - n)) i -= n; go(this.days[i]); });
    const size = new ResizeObserver(() => this.draw());
    size.observe(this.el);
    const off = mem.on(() => { clearTimeout(this.soon); this.soon = window.setTimeout(() => this.draw(), 400); });
    this.off = () => { size.disconnect(); off(); };
  }
  close(): void { this.off(); }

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
      let y = tall - 1, words = 0;
      const tints: string[] = [];
      for (const id of mem.pages.get(`d:${day}`) ?? []) { const l = mem.lines.get(id)!; words += l.words.length; for (const t of l.things) { const c = mem.things.get(t)?.tint; if (c?.length) tints.push(c.reduce((a, b) => (vivid(b) > vivid(a) ? b : a))); } }
      g.globalAlpha = over < 0 || over === i ? 1 : .45;
      if (!words && !tints.length) { g.fillStyle = line; g.fillRect(x, y - 1, wide, 1); return; }
      const grey = Math.min(tall * .5, words ? 2 + Math.sqrt(words) * .45 : 0), each = tints.length ? Math.min(5, (tall - 2 - grey) / tints.length) : 0;
      g.fillStyle = ink;
      if (grey) g.fillRect(x, y - grey, wide, grey);
      y -= grey;
      for (const c of tints) { g.fillStyle = c; g.fillRect(x, y - each, wide, each + .3); y -= each; }
    });
  }
  private show(i: number): void {
    const day = this.days[i];
    if (!day) return;
    const lines = [...mem.pages.get(`d:${day}`) ?? []].map((id) => mem.lines.get(id)!), pics = lines.flatMap((l) => l.things).map((t) => mem.things.get(t)).filter((t) => t && smallOf(t)).slice(0, 3), words = lines.map(wordsOf).find((x) => x.length > 3) ?? '';
    this.draw(i);
    this.said.hidden = false;
    this.said.replaceChildren(h('b', null, ink(dayName(day))), pics.length ? h('span', null, pics.map((t) => h('img', { src: smallOf(t!), alt: '' }))) : '', words ? h('p', null, ink(words.slice(0, 90))) : '');
    const x = i * this.step, w = this.el.clientWidth;
    this.said.style.left = `${Math.max(0, Math.min(w - 230, x - 110))}px`;
  }
}
const vivid = (hex: string): number => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); };
