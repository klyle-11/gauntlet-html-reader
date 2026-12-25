// Writing anywhere: press on a picture, a page of a PDF or a film and write there. There is no box to put anywhere and
// nothing to open: a caret where the point was, and then words. Nothing is kept until there are some.
//
// It knows nothing of Outline: it is given an element, what is written on it, and whom to tell.
export interface Written { id: string; text: string; /** Parts of the element's width and height. */ x: number; y: number }
export interface Asks {
  /** Something was written, changed, moved, or (with no words left) rubbed out. The first time, `id` is empty and the new one comes back. */
  keep(w: Written): string;
  /** The pencil was lifted. */
  done?(): void;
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
      const el = had.get(w.id);
      had.delete(w.id);
      if (!el) this.layer.append(this.note(w));
      else if (el !== this.open) { if (el.innerText !== w.text) el.textContent = w.text; this.place(el, w.x, w.y); }
    }
    for (const el of had.values()) if (el !== this.open) el.remove();
  }

  /** Put the pencil at a point, given in the page's pixels. With `first`, that is already written. */
  at(clientX: number, clientY: number, first = ''): void {
    const r = this.on.getBoundingClientRect(), el = this.note({ id: '', text: first, x: part(clientX - r.left, r.width), y: part(clientY - r.top - 11, r.height) });
    this.layer.append(el);
    el.focus();
    const s = getSelection()!;
    s.selectAllChildren(el); s.collapseToEnd();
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

  private note(w: Written): HTMLElement {
    const el = document.createElement('div');
    el.className = 'note'; el.dataset.id = w.id; el.textContent = w.text;
    el.setAttribute('contenteditable', 'plaintext-only'); el.setAttribute('role', 'textbox'); el.setAttribute('aria-label', 'Written here'); el.spellcheck = false;
    this.place(el, w.x, w.y);
    el.addEventListener('focus', () => { this.open = el; });
    el.addEventListener('input', () => this.keep(el));
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); el.blur(); this.asks.done?.(); }
    });
    el.addEventListener('blur', () => { this.open = null; if (!el.innerText.trim()) { if (el.dataset.id) this.asks.keep({ id: el.dataset.id, text: '', x: 0, y: 0 }); el.remove(); } });
    // Hold it and move it; a press without moving is for writing in it.
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button || document.activeElement === el) return;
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
        if (moved) this.keep(el); else el.focus();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      if (!('ontouchstart' in window)) e.preventDefault();
    });
    el.addEventListener('dragstart', (e) => e.preventDefault());
    return el;
  }

  private keep(el: HTMLElement): void {
    const text = el.innerText.replace(/\n$/, '');
    if (!text.trim() && !el.dataset.id) return;
    const id = this.asks.keep({ id: el.dataset.id ?? '', text, x: Number(el.dataset.x), y: Number(el.dataset.y) });
    el.dataset.id = id;
  }
}
const part = (n: number, of: number): number => Math.round(Math.max(0, Math.min(.98, n / of)) * 10000) / 10000;
