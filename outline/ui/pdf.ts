// A PDF, page after page, each a sheet one can write on. Only the pages near the view are drawn; the others keep their room.
import * as pdf from 'pdfjs-dist';
import { cut, squash } from '../core/bits.ts';
import type { Spot, Thing } from '../core/model.ts';
import { typed } from '../core/words.ts';
import { between, newId } from '../core/bits.ts';
import { elsewhere, h } from './draw.ts';
import { dayOf } from '../core/bits.ts';
import { notesOn } from '../core/life.ts';
import { recall, writeOn } from './marks.ts';
import { mem } from './memory.ts';
import { wordsRange, type Page } from './page.ts';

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

export class PdfView {
  readonly el = h('div.pdfpages');
  private t: Thing; private notes: Page; private line: string;
  private doc: pdf.PDFDocumentProxy | null = null;
  private drawn = new Map<number, pdf.RenderTask | null>();
  private watch: IntersectionObserver;
  private off: () => void;

  constructor(t: Thing, notes: Page, line = '') {
    this.t = t; this.notes = notes; this.line = line;
    this.watch = new IntersectionObserver((all) => { for (const x of all) { const n = Number((x.target as HTMLElement).dataset.n); if (x.isIntersecting) void this.draw(n); else this.empty(n); } }, { rootMargin: '900px 0px' });
    this.off = mem.on((rows) => { if (rows.some(([, k, id, f]) => (k === 'line' && (mem.lines.get(id)?.page === `t:${t.id}` || f.show !== undefined)) || (id === t.id && f.show !== undefined))) for (const n of this.drawn.keys()) this.mark(n); });
    this.el.addEventListener('click', (e) => { const p = elsewhere(e.target, '.pdfpage'); if (elsewhere(e.target, '.knows')) { recall(`t:${t.id}`, line); return; } if (!p || elsewhere(e.target, '.note,a') || String(getSelection()).trim()) return; writeOn(p, t, { line, page: Number(p.dataset.n) })?.at(e.clientX, e.clientY); });
    this.el.addEventListener('write', (e) => this.noteOn((e as CustomEvent<string>).detail));
    void this.start();
  }
  close(): void { this.watch.disconnect(); this.off(); void this.doc?.loadingTask.destroy(); }
  private async start(): Promise<void> {
    this.doc = await open(`/thing/${this.t.id}`);
    const first = (await this.doc.getPage(1)).getViewport({ scale: 1 });
    for (let n = 1; n <= this.doc.numPages; n++) { const p = h('div.pdfpage', { 'data-n': String(n), style: { aspectRatio: String(first.width / first.height) } }); this.el.append(p); this.watch.observe(p); }
  }
  private at(n: number): HTMLElement { return this.el.children[n - 1] as HTMLElement; }

  private async draw(n: number): Promise<void> {
    if (this.drawn.has(n) || !this.doc) return;
    this.drawn.set(n, null);
    const box = this.at(n), page = await this.doc.getPage(n), one = page.getViewport({ scale: 1 });
    box.style.aspectRatio = String(one.width / one.height);
    const scale = box.clientWidth / one.width, view = page.getViewport({ scale }), sharp = Math.min(3, devicePixelRatio || 1), canvas = h('canvas'), layer = h('div.textLayer');
    canvas.width = Math.round(view.width * sharp); canvas.height = Math.round(view.height * sharp);
    layer.style.setProperty('--total-scale-factor', String(scale)); layer.style.setProperty('--scale-factor', String(scale));
    const task = page.render({ canvas, viewport: page.getViewport({ scale: scale * sharp }) });
    this.drawn.set(n, task);
    try { await task.promise; } catch { return; }
    if (!this.drawn.has(n)) return;
    box.prepend(canvas, layer);
    await new pdf.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport: view }).render();
    writeOn(box, this.t, { line: this.line, page: n }, false);
    this.mark(n);
  }
  private empty(n: number): void { if (!this.drawn.has(n)) return; this.drawn.get(n)?.cancel(); this.drawn.delete(n); this.at(n)?.querySelectorAll('canvas,.textLayer').forEach((e) => e.remove()); this.ranges.delete(n); this.paint(); }

  // the words one's notes are on ---------------------------------------------------------------------------------------

  private ranges = new Map<number, Range[]>();
  private mark(n: number): void {
    const layer = this.at(n)?.querySelector<HTMLElement>('.textLayer');
    if (!layer) return;
    // What was written on this page before waits, as on a picture, behind a number at its corner.
    const box = this.at(n), { old, on } = notesOn(mem, this.t.id, this.line, n), today = dayOf(Date.now());
    box.querySelector(':scope > .knows')?.remove();
    if (old) box.append(h('button.knows', { class: `knows${on ? ' on' : ''}`, title: on ? 'Put away what was written before' : 'Show what was written before' }, old));
    this.ranges.set(n, mem.page(`t:${this.t.id}`).flatMap(({ line }) => (line.at?.page === n && line.at.exact && (on || dayOf(line.made) === today || line.in === this.line && !!this.line) ? wordsRange(layer, line.at.exact) ?? [] : [])));
    this.paint();
  }
  private paint(): void { if ('highlights' in CSS) CSS.highlights.set('taken', new Highlight(...[...this.ranges.values()].flat())); }

  /** Words are selected on a page, and one began to write: it is a note on those words, beside them. */
  noteOn(first: string): boolean {
    const s = getSelection(), words = squash(String(s)), box = elsewhere(s?.anchorNode?.parentElement ?? null, '.pdfpage');
    if (!s?.rangeCount || !words || !box || !this.el.contains(box)) return false;
    const n = Number(box.dataset.n), r = s.getRangeAt(0).getBoundingClientRect(), b = box.getBoundingClientRect(), at: Spot = { page: n, exact: cut(words, 2000) }, place = `t:${this.t.id}`;
    const id = newId();
    mem.change([['line', id, { page: place, pos: between(mem.lastPos(place), null), at, words: typed(first), made: Date.now() }]]);
    s.removeAllRanges();
    this.notes.write({ line: id, at: first.length });
    void [r, b];
    return true;
  }
}
