// A PDF, read as any document is: sheet after sheet, and where something is written on words of it the sheet opens there,
// between two of its lines, and what was written stands in the gap. Nothing is laid over the words. Only the sheets near
// the view are drawn; the others keep their room.
import * as pdf from 'pdfjs-dist';
import { clamp } from '../core/bits.ts';
import { notesOn } from '../core/life.ts';
import type { Spot, Thing } from '../core/model.ts';
import { elsewhere, h } from './draw.ts';
import { recall, writeOn, type At } from './marks.ts';
import { mem } from './memory.ts';
import { wordsRange, type Block } from './read.ts';

pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.js';
const open = (url: string): Promise<pdf.PDFDocumentProxy> => pdf.getDocument({ url, isEvalSupported: false, enableXfa: false, cMapUrl: '/cmaps/', cMapPacked: true, standardFontDataUrl: '/fonts/pdf/' } as Parameters<typeof pdf.getDocument>[0]).promise;

/** What is needed to find it and show it small: a picture of its first page, and its words. */
export async function firstPage(url: string): Promise<{ canvas: HTMLCanvasElement; text: string }> {
  const doc = await open(url), page = await doc.getPage(1), v = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: 640 / v.width }), canvas = document.createElement('canvas');
  canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
  await page.render({ canvas, viewport: view }).promise;
  const text: string[] = [];
  for (let i = 1; i <= Math.min(60, doc.numPages); i++) text.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join(''));
  void doc.loadingTask.destroy();
  return { canvas, text: text.join('\n') };
}

/** A part of a sheet, from one height of it to another: all of it, until something is written between its lines. */
export interface Part extends Block { n: number; from: number; to: number; at: At & { page: number; from: number; to: number } }
interface Sheet { n: number; w: number; h: number; parts: Part[]; /** As it was drawn last, and how large, to be parted again. */ canvas?: HTMLCanvasElement; words?: HTMLElement; scale: number; /** Where nothing is printed on it, from one row of its picture to another. */ bare?: { rows: number; ink: Float32Array; runs: [number, number][] }; wide: number; task?: pdf.RenderTask | null; near: boolean }

/** What stands between two lines of a sheet, and not on it or at the end of it. */
const parts = (s: Spot | null): boolean => !!s?.page && s.x === undefined && s.y !== undefined && s.y > 0 && s.y < 1;

/** The last line of some words, as it stands on the screen: of what is on this part of a sheet. */
function lastLine(words: Range, on: HTMLElement): DOMRect | undefined {
  const all: DOMRect[] = [], walk = document.createTreeWalker(on.querySelector('.textLayer') ?? on, NodeFilter.SHOW_TEXT), r = document.createRange();
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (!n.data.trim() || !words.intersectsNode(n)) continue;
    r.setStart(n, n === words.startContainer ? words.startOffset : 0); r.setEnd(n, n === words.endContainer ? words.endOffset : n.length);
    if (r.toString().trim()) all.push(...[...r.getClientRects()].filter((b) => b.width > 1));
  }
  const last = all.at(-1);
  return last && all.filter((b) => b.bottom > last.top + 2 && b.top < last.bottom - 2).reduce((a, b) => (b.bottom > a.bottom ? b : a));
}

export class Book {
  order: Part[] = [];
  private doc: pdf.PDFDocumentProxy; private t: Thing;
  private sheets: Sheet[]; private all = new Map<string, Part>();
  private watch: IntersectionObserver; private off: () => void; private resized: ResizeObserver; private soon = 0;
  /** A sheet was drawn: its words are there, to be marked. */
  drawn: (n: number) => void = () => {};

  static async open(t: Thing): Promise<Book> {
    const doc = await open(`/thing/${t.id}`), { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 });
    return new Book(t, doc, width, height);
  }
  private constructor(t: Thing, doc: pdf.PDFDocumentProxy, w: number, tall: number) {
    this.t = t; this.doc = doc;
    this.sheets = Array.from({ length: doc.numPages }, (_, i) => ({ n: i + 1, w, h: tall, parts: [], scale: 1, wide: 0, near: false }));
    this.watch = new IntersectionObserver((all) => {
      for (const n of new Set(all.map((x) => Number((x.target as HTMLElement).dataset.n)))) {
        const s = this.sheets[n - 1];
        for (const x of all) if (Number((x.target as HTMLElement).dataset.n) === n) this.seen.set(x.target, x.isIntersecting);
        s.near = s.parts.some((p) => this.seen.get(p.el));
        if (s.near) void this.draw(s); else this.empty(s);
      }
    }, { rootMargin: '900px 0px' });
    // Made larger, or in a window of another width, it is drawn again as sharp as it can be, a moment after.
    this.resized = new ResizeObserver(() => { clearTimeout(this.soon); this.soon = window.setTimeout(() => { for (const s of this.sheets) if (s.near) void this.draw(s); }, 160); });
    this.off = mem.on((rows) => { if (rows.some(([, k, id, f]) => (k === 'line' && mem.lines.get(id)?.page === `t:${t.id}`) || (id === t.id && f.show !== undefined))) for (const s of this.sheets) if (s.canvas) this.before(s); });
  }
  private seen = new WeakMap<Element, boolean>();
  close(): void { this.watch.disconnect(); this.resized.disconnect(); this.off(); clearTimeout(this.soon); void this.doc.loadingTask.destroy(); }

  // parted where something is written -----------------------------------------------------------------------------------

  /** Whether it is parted just so. */
  fits(spots: (Spot | null)[]): boolean { const want = new Set(spots.filter(parts).map((s) => `${s!.page} ${s!.y}`)); return this.order.every((p) => !p.from || want.delete(`${p.n} ${p.from}`)) && !want.size; }
  /** Its parts, each sheet parted at the heights where something stands between its lines. */
  part(spots: (Spot | null)[]): Part[] {
    const at = new Map<number, Set<number>>();
    for (const s of spots.filter(parts)) (at.get(s!.page!) ?? at.set(s!.page!, new Set()).get(s!.page!)!).add(s!.y!);
    this.order = this.sheets.flatMap((s) => {
      const ys = [0, ...[...at.get(s.n) ?? []].sort((a, b) => a - b), 1], had = s.parts;
      if (had.length === ys.length - 1 && had.every((p, i) => p.from === ys[i] && p.to === ys[i + 1])) return had;
      s.parts = ys.slice(1).map((to, i) => this.make(s, ys[i], to));
      for (const p of had) if (!s.parts.includes(p)) this.watch.unobserve(p.el);
      for (const p of s.parts) this.lay(s, p);
      return s.parts;
    });
    return this.order;
  }
  private make(s: Sheet, from: number, to: number): Part {
    const key = from ? `p${s.n}:${from}` : `p${s.n}`, had = this.all.get(key);
    if (had) { had.to = had.at.to = to; if (s.near) this.seen.set(had.el, true); this.watch.observe(had.el); return had; }
    const at = { page: s.n, from, to }, el = h('div.pdfpage', { 'data-n': String(s.n), 'data-part': key }), p: Part = { key, el, n: s.n, from, to, at, text: '', level: 0, slug: '', heading: `page ${s.n}` };
    this.all.set(key, p);
    if (s.near) this.seen.set(el, true);
    this.watch.observe(el); this.resized.observe(el);
    return p;
  }
  /** A part as large as it is, with what of the drawn sheet is in it. */
  private lay(s: Sheet, p: Part): void {
    const { el, from, to } = p, much = to - from;
    el.style.aspectRatio = `${s.w} / ${s.h * much}`;
    el.classList.toggle('first', !from); el.classList.toggle('last', to === 1);
    el.querySelectorAll(':scope > canvas, :scope > .textLayer').forEach((x) => x.remove());
    if (!s.canvas || !s.words) return;
    el.style.setProperty('--total-scale-factor', String(s.scale));
    let { canvas, words } = s;
    if (much < 1) {
      const y = Math.round(from * canvas.height), tall = Math.max(1, Math.round(to * canvas.height) - y), own = h('canvas');
      own.width = canvas.width; own.height = tall;
      own.getContext('2d')!.drawImage(canvas, 0, y, canvas.width, tall, 0, 0, canvas.width, tall);
      canvas = own;
      words = words.cloneNode(true) as HTMLElement;
      for (const x of words.querySelectorAll<HTMLElement>('span')) {
        const top = parseFloat(x.style.top) / 100;
        if (Number.isNaN(top)) continue;
        const mid = top + (parseFloat(x.style.getPropertyValue('--font-height')) || 0) / s.h / 2;
        if (mid < from || mid >= to) { if (x.nextSibling?.nodeName === 'BR') x.nextSibling.remove(); x.remove(); } else x.style.top = `${((top - from) / much) * 100}%`;
      }
    }
    el.prepend(canvas, words);
    writeOn(el, this.t, p.at, false);
  }
  /** The part after which something stands that was written at a place. */
  partFor(at: Spot | null): Part | undefined { const parts = at?.page ? this.sheets[at.page - 1]?.parts : undefined; return at?.y === undefined || at.x !== undefined ? parts?.at(-1) : parts?.find((p) => p.to >= at.y! - 1e-6); }

  // drawing -------------------------------------------------------------------------------------------------------------

  private async draw(s: Sheet): Promise<void> {
    const wide = s.parts[0]?.el.clientWidth ?? 0, sharp = Math.min(3, devicePixelRatio || 1);
    if (!wide || s.wide === wide) return;
    s.wide = wide; s.task?.cancel();
    const page = await this.doc.getPage(s.n), one = page.getViewport({ scale: 1 }), scale = wide / one.width, view = page.getViewport({ scale }), big = page.getViewport({ scale: scale * sharp }), canvas = h('canvas'), words = h('div.textLayer');
    if (one.width !== s.w || one.height !== s.h) { s.w = one.width; s.h = one.height; for (const p of s.parts) p.el.style.aspectRatio = `${s.w} / ${s.h * (p.to - p.from)}`; }
    canvas.width = Math.round(big.width); canvas.height = Math.round(big.height);
    // Its letters alone: what they stand on is the colour of what one reads.
    const task = s.task = page.render({ canvas: null, canvasContext: canvas.getContext('2d')!, viewport: big, background: 'rgba(0,0,0,0)' });
    try { await Promise.all([task.promise, new pdf.TextLayer({ textContentSource: page.streamTextContent(), container: words, viewport: view }).render()]); } catch { if (s.task === task) s.wide = 0; return; }
    if (s.task !== task || !s.near) return;
    s.task = null;
    words.style.width = words.style.height = '';
    words.append(h('div.after'));
    s.canvas = canvas; s.words = words; s.scale = scale; s.bare = undefined;
    for (const p of s.parts) this.lay(s, p);
    this.before(s);
    this.drawn(s.n);
  }
  private empty(s: Sheet): void {
    s.task?.cancel(); s.task = null; s.wide = 0;
    if (!s.canvas) return;
    s.canvas = s.words = s.bare = undefined;
    for (const p of s.parts) this.lay(s, p);
  }
  /** What was written on the face of a sheet before waits, as on a picture, behind a number at its corner. */
  private before(s: Sheet): void {
    const el = s.parts[0].el, { old, on } = notesOn(mem, this.t.id, '', s.n);
    el.querySelector(':scope > .knows')?.remove();
    if (old) el.append(h('button.knows', { class: `knows${on ? ' on' : ''}`, title: on ? 'Put away what was written before' : 'Show what was written before', onclick: (e: MouseEvent) => { e.stopPropagation(); recall(`t:${this.t.id}`, ''); } }, old));
  }

  // where one writes ------------------------------------------------------------------------------------------------------

  /** Where there are no words one writes on it, as on a picture. */
  write(key: string, x: number, y: number, first = ''): void { const p = this.all.get(key); if (p) writeOn(p.el, this.t, p.at)?.at(x, y, first); }
  /** Where nothing is printed across a sheet, whatever it is made of: letters in two columns, a drawing, a scan. */
  private bare(s: Sheet): NonNullable<Sheet['bare']> {
    if (s.bare) return s.bare;
    const wide = 48, rows = s.canvas!.height, c = h('canvas'), ink = new Float32Array(rows), runs: [number, number][] = [];
    c.width = wide; c.height = rows;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, wide, rows); g.imageSmoothingQuality = 'high'; g.drawImage(s.canvas!, 0, 0, wide, rows);
    const d = g.getImageData(0, 0, wide, rows).data;
    for (let y = 0, i = 0; y < rows; y++) { let n = 0; for (let x = 0; x < wide; x++, i += 4) n += 765 - d[i] - d[i + 1] - d[i + 2]; ink[y] = n / wide; }
    // A rule down the page, or the grey of a scan, is in every row; and in a scan some of each letter is smeared over the next.
    const some = [...ink].sort((p, q) => p - q), least = some[Math.floor(rows * .04)], none = s.words!.textContent!.trim() ? 2.5 : Math.max(2.5, (some[Math.floor(rows * .8)] - least) * .1);
    for (let y = 0, from = -1; y <= rows; y++) { const free = y < rows && (ink[y] -= least) < none; if (free && from < 0) from = y; else if (!free && from >= 0) { runs.push([from, y]); from = -1; } }
    return (s.bare = { rows, ink, runs });
  }
  /** Where a sheet opens: under some words of it, or as near a height of the screen as nothing is cut through. `mark`: where on the screen that is. */
  gap(key: string, words: Range | null, y: number): { page: number; y: number; mark: number } {
    const p = this.all.get(key)!, s = this.sheets[p.n - 1], r = p.el.getBoundingClientRect(), tall = r.height / (p.to - p.from), end = { page: p.n, y: p.to, mark: r.bottom };
    if (!s.canvas) return end;
    const { rows, ink, runs } = this.bare(s), px = tall / rows, row = (at: number): number => ((at - r.top) / tall + p.from) * rows, over = words && lastLine(words, p.el), line = clamp(over?.height ?? 15, 8, 40);
    let at = row(y);
    if (over) {
      const from = row(over.bottom - line * .28), to = from + (line * 1.9) / px, run = runs.find(([a, b]) => b > from && a < to && (b - Math.max(a, from)) * px >= 1);
      if (run) at = Math.min((Math.max(run[0], from) + run[1]) / 2, Math.max(run[0], from) + (line * .55) / px);
      else for (let i = Math.max(0, Math.round(from)), best = Infinity; i < Math.min(rows, to); i++) if (ink[i] < best) { best = ink[i]; at = i; }
    } else {
      // In a narrow gap, in the middle of it; in a wide one by what is printed before it or after it.
      const some = runs.filter(([a, b]) => (b - a) * px >= 1.5 && b > p.from * rows && a < p.to * rows).flatMap(([a, b]) => ((b - a) * px < 30 ? [(a + b) / 2] : [...(a > 0 ? [a + 7 / px] : []), ...(b < rows ? [b - 7 / px] : [])]));
      if (some.length) at = some.reduce((a, b) => (Math.abs(b - row(y)) < Math.abs(a - row(y)) ? b : a));
    }
    const part = Math.round(clamp(at / rows, p.from + .001, p.to) * 1e4) / 1e4;
    return p.to - part < .004 ? end : { page: p.n, y: part, mark: r.top + (part - p.from) * tall };
  }
  /** Whether words are printed at a height, where one would write between them, or only something to be written on. In a scan there are no letters: there it is rows with nothing on them, close to each other. */
  worded(key: string, y: number): boolean {
    const p = this.all.get(key)!, s = this.sheets[p.n - 1], all = [...p.el.querySelectorAll<HTMLElement>('.textLayer span')];
    if (s.canvas && !s.words!.textContent!.trim()) {
      const { rows, runs } = this.bare(s), r = p.el.getBoundingClientRect(), px = r.height / (p.to - p.from) / rows, at = ((y - r.top) / r.height * (p.to - p.from) + p.from) * rows, near = runs.filter(([a, b]) => (b - a) * px >= 1 && a - 30 / px < at && b + 30 / px > at);
      return near.length > 1 && near.every(([a, b]) => (b - a) * px < 30);
    }
    return all.some((x) => { if (x.firstElementChild || !x.textContent!.trim()) return false; const b = x.getBoundingClientRect(); return y > b.top - b.height && y < b.bottom + b.height; });
  }
  /** The words of a note, on its part, once that is drawn. A note that says no height, from another app or from before, is given one. */
  place(at: Spot): Spot | null {
    const s = this.sheets[(at.page ?? 0) - 1];
    if (!s?.canvas || at.y !== undefined || !at.exact) return null;
    for (const p of s.parts) { const r = wordsRange([p.el], at)[0]; if (r) { const { page, y } = this.gap(p.key, r, 0); return { ...at, page, y, w: 1 }; } }
    return null;
  }
}

// Drawing a selection over a sheet: past the end of a line there is nothing to take hold of, and the browser would take all
// of the sheet. Something without words is put right where the selection ends, and it ends there.
let before: Range | null = null, down = false;
const rest = (): void => { for (const el of document.querySelectorAll<HTMLElement>('.textLayer.selecting')) { el.classList.remove('selecting'); const end = el.querySelector('.after'); if (end) el.append(end); } };
document.addEventListener('pointerdown', (e) => { down = !!elsewhere(e.target, '.pdfpage'); }, true);
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { if (down) { down = false; rest(); } }, true);
document.addEventListener('selectionchange', () => {
  const s = getSelection();
  if (!down || !s?.rangeCount) return;
  const r = s.getRangeAt(0), start = !!before && (r.compareBoundaryPoints(Range.END_TO_END, before) === 0 || r.compareBoundaryPoints(Range.START_TO_END, before) === 0);
  let at: Node | null = start ? r.startContainer : r.endContainer;
  if (at.nodeType === Node.TEXT_NODE) at = at.parentNode;
  if (!start && !r.endOffset) do { while (at && !at.previousSibling) at = at.parentNode; at = at?.previousSibling ?? null; } while (at && !at.childNodes.length);
  before = r.cloneRange();
  const layer = elsewhere(at instanceof Element ? at.parentElement : null, '.textLayer'), end = layer?.querySelector('.after');
  for (const el of document.querySelectorAll<HTMLElement>('.textLayer')) el.classList.toggle('selecting', r.intersectsNode(el));
  if (end && at !== end) at!.parentElement!.insertBefore(end, start ? at : at!.nextSibling);
});
