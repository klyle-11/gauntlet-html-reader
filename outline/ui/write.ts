// Writing anywhere: press on a picture, a page of a PDF or a film and write there. There is no box to put anywhere and
// nothing to open: a caret where the point was, and then words. Nothing is kept until there are some.
//
// It knows nothing of Outline: it is given an element, what is written on it, and whom to tell.
export interface Written { id: string; text: string; /** Parts of the element's width and height. */ x: number; y: number; /** Written before, or elsewhere: when and where. */ old?: string; /** How many times as large as is usual. */ size?: number; /** It leads there: the words are what that is called, and are not written in. */ to?: string }
export interface Asks {
  /** A name for a new one. */
  name(): string;
  /** Something was written, changed, moved, or (with no words left) rubbed out. `first`: there was nothing of it before. */
  keep(w: Written, first: boolean): void;
  /** One step larger or smaller, or back to the usual. */
  size?(id: string, by: 1 | -1 | 0): void;
  /** The pencil was lifted. */
  done?(): void;
  /** One was written, and left. */
  lifted?(id: string, text: string): void;
  /** One that leads somewhere was pressed. */
  go?(to: string): void;
}

export class Writing {
  readonly on: HTMLElement;
  private asks: Asks;
  private layer: HTMLElement;
  private open: HTMLElement | null = null;

  constructor(on: HTMLElement, asks: Asks) {
    this.on = on; this.asks = asks;
    this.layer = document.createElement('div');
    this.layer.className = 'writing';
    on.append(this.layer);
  }

  /** Show what is written. What is being written now is left alone. */
  show(all: Written[]): void {
    const had = new Map([...this.layer.children].map((e) => [(e as HTMLElement).dataset.id ?? '', e as HTMLElement]));
    for (const w of all) {
      let el = had.get(w.id);
      if (el && (el.dataset.to ?? '') !== (w.to ?? '') && el !== this.open) { el.remove(); el = undefined; }
      had.delete(w.id);
      if (!el) this.layer.append(this.note(w));
      else if (el !== this.open) { if (penOf(el).innerText !== w.text) penOf(el).textContent = w.text; this.place(el, w.x, w.y); }
      if (el) this.dated(el, w);
    }
    for (const el of had.values()) if (el !== this.open) el.remove();
  }

  /** Put the pencil at a point, given in the page's pixels. With `first`, that is already written. */
  at(clientX: number, clientY: number, first = ''): void {
    const r = this.on.getBoundingClientRect(), el = this.note({ id: '', text: first, x: part(clientX - r.left, r.width), y: part(clientY - r.top - 11, r.height) });
    this.layer.append(el);
    penOf(el).focus();
    const s = getSelection()!;
    s.selectAllChildren(penOf(el)); s.collapseToEnd();
    if (first) this.keep(el);
  }

  private place(el: HTMLElement, x: number, y: number): void {
    el.dataset.x = String(x); el.dataset.y = String(y);
    // Near the right side it is written leftwards from the point, so that no word leaves the picture.
    const right = x > .62;
    el.style.left = right ? 'auto' : `${x * 100}%`; el.style.right = right ? `${(1 - x) * 100}%` : 'auto'; el.style.top = `${y * 100}%`;
    el.style.maxWidth = `${(right ? x : 1 - x) * 100}%`;
    el.classList.toggle('right', right);
  }

  private dated(el: HTMLElement, w: Written): void { if (w.size && w.size !== 1) el.style.setProperty('--z', String(w.size)); else el.style.removeProperty('--z'); el.classList.toggle('old', !!w.old); if (w.old) el.title = w.old; else el.removeAttribute('title'); }

  /** Where it stands, and in it the words, on a band of colour as wide as they are. */
  private note(w: Written): HTMLElement {
    const el = document.createElement('div'), pen = document.createElement('span');
    el.className = 'note'; el.dataset.id = w.id; pen.className = 'ink'; pen.textContent = w.text;
    if (w.to) { el.dataset.to = w.to; el.classList.add('leads'); } else { pen.setAttribute('contenteditable', 'plaintext-only'); pen.setAttribute('role', 'textbox'); pen.setAttribute('aria-label', 'Written here'); pen.spellcheck = false; }
    // The mark on the very spot: it stays there, and pressed it opens the note to write in.
    const mark = document.createElement('i');
    mark.className = 'spot'; mark.title = w.to ? 'Go to what this leads to' : 'Open this note';
    el.append(pen, mark);
    this.dated(el, w);
    this.place(el, w.x, w.y);
    pen.addEventListener('focus', () => { this.open = el; });
    pen.addEventListener('input', () => this.keep(el));
    pen.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[-=+_0]$/.test(e.key)) { e.preventDefault(); if (el.dataset.id) this.asks.size?.(el.dataset.id, e.key === '0' ? 0 : /[=+]/.test(e.key) ? 1 : -1); return; }
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); pen.blur(); this.asks.done?.(); }
    });
    pen.addEventListener('blur', () => { this.open = null; if (!pen.innerText.trim()) { if (el.dataset.id) this.asks.keep({ id: el.dataset.id, text: '', x: 0, y: 0 }, false); el.remove(); } else if (el.dataset.id) this.asks.lifted?.(el.dataset.id, pen.innerText); });
    // Hold it and move it; a press without moving is for writing in it.
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button || document.activeElement === pen) return;
      const r = this.on.getBoundingClientRect(), x0 = Number(el.dataset.x), y0 = Number(el.dataset.y);
      let moved = false;
      const move = (m: PointerEvent): void => {
        if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 5) return;
        if (!moved) { moved = true; el.setPointerCapture(m.pointerId); el.classList.add('held'); }
        this.place(el, part(x0 * r.width + m.clientX - e.clientX, r.width), part(y0 * r.height + m.clientY - e.clientY, r.height));
      };
      const up = (): void => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        el.classList.remove('held');
        if (moved) this.keep(el); else if (el.dataset.to) this.asks.go?.(el.dataset.to); else pen.focus();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      if (!('ontouchstart' in window)) e.preventDefault();
    });
    for (const kind of ['click', 'dblclick']) el.addEventListener(kind, (e) => e.stopPropagation());
    // Pressed twice, the first press began a note that was not meant: it is what is under it that was pressed.
    el.addEventListener('mousedown', (e) => {
      if (e.detail !== 2 || e.button || pen.innerText.trim() || el.dataset.id) return;
      e.preventDefault();
      pen.blur();
      this.on.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, metaKey: e.metaKey }));
    });
    el.addEventListener('dragstart', (e) => e.preventDefault());
    return el;
  }

  private keep(el: HTMLElement): void {
    const text = penOf(el).innerText.replace(/\n$/, ''), first = !el.dataset.id;
    if (first && !text.trim()) return;
    // It has its name before anyone is told, so that it is known again when they show what they have.
    if (first) el.dataset.id = this.asks.name();
    this.asks.keep({ id: el.dataset.id!, text: text.trim() ? text : '', x: Number(el.dataset.x), y: Number(el.dataset.y) }, first);
  }
}
const penOf = (el: HTMLElement): HTMLElement => el.firstElementChild as HTMLElement;
const part = (n: number, of: number): number => Math.round(Math.max(0, Math.min(.98, n / of)) * 10000) / 10000;
