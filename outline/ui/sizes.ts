// Larger and smaller, by hand, where it stands. A picture is taken by its edge or its corner and pulled; words by the
// corner of what is selected; whatever is under two fingers grows as they spread, or with ⌘ and the wheel; ⌘+ and ⌘− do it
// for what one is on, and ⌘0 puts it back. It belongs to the place: elsewhere the same thing is as large as it was made there.
import type { Node as PMNode } from 'prosemirror-model';
import { Selection } from 'prosemirror-state';
import { clamp } from '../core/bits.ts';
import { near, part, settled, stepped, widened } from '../core/size.ts';
import { pulled } from '../core/sums.ts';
import { keyed, ON_WORDS } from './does.ts';
import { elsewhere, h, ink, sign, SIGNS, spread } from './draw.ts';
import { mem } from './memory.ts';
import { widthOf } from './things.ts';
import type { Page } from './page.ts';
import { schema } from './schema.ts';

/** All of a line, or some words of it, with the sizes they have. */
interface Part { at: number; node: PMNode; whole: boolean; runs: { from: number; to: number; by: number }[] }
/** The side of a picture, its corner, or the side of a note in the margin. */
interface Edge { how: 'side' | 'corner' | 'note'; el: HTMLElement; line: string; i: number; next?: HTMLElement }
/** Pictures of a line as they are laid out now. */
interface Row { line: string; ids: string[]; parts: number[]; shapes: number[]; width: number; most: number; had: Record<string, number> }

export class Hand {
  private readonly page: Page;
  private readonly bar = h('div.pull', { hidden: true });
  private readonly corner = h('div.corner', { hidden: true, title: 'Pull to make larger or smaller' });
  /** What can be done with the words that are selected, over them. */
  private readonly tools = h('div.tools', { hidden: true, role: 'toolbar', 'aria-label': 'With these words' });
  private at: Edge | null = null;
  /** Something is being pulled. */
  busy = false;
  private quiet = 0;
  private timer = 0;
  private going: { last: number; by: number; to: ((by: number) => void) | null } | null = null;

  constructor(page: Page) {
    this.page = page;
    const { el } = page, catches = (e: Event): void => { if (performance.now() < this.quiet || this.busy) { e.preventDefault(); e.stopPropagation(); } };
    el.append(this.bar, this.corner, this.tools);
    // The words stay selected while something is done with them.
    this.tools.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.tools.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.tools.append(...ON_WORDS.map(({ act, name, keys }) => h('button', { 'data-act': act, title: keys ? `${name}  ${keyed(keys)}` : name, 'aria-label': name, onclick: () => { page.act(act); this.rest(0); } }, act === 'own' ? sign(SIGNS.own) : act === 'seek' ? sign(SIGNS.find) : ink({ b: 'B', i: 'I', m: 'M', s: 'S', c: '<>' }[act] ?? name))));
    el.addEventListener('pointermove', (e) => { if (!this.busy && !e.buttons) this.show(this.edge(e)); }, { passive: true });
    el.addEventListener('pointerleave', () => { if (!this.busy) this.show(null); });
    el.addEventListener('pointerdown', (e) => this.take(e), true);
    // A press that pulls is not a press on what is under it, nor does it pick it up.
    for (const k of ['mousedown', 'click', 'dragstart']) el.addEventListener(k, catches, true);
    el.addEventListener('dblclick', (e) => { const at = this.edge(e, document.elementFromPoint(e.clientX, e.clientY)); if (!at) return; e.preventDefault(); e.stopPropagation(); if (at.how === 'note') this.page.set(at.line, { at: { ...this.page.at(at.line)!.node.attrs.at, w: undefined } }); else this.page.set(at.line, { wide: {} }); page.flush(); }, true);
    el.addEventListener('wheel', (e) => this.pinch(e), { passive: false });
    el.addEventListener('pointerup', () => this.rest());
    el.addEventListener('focusin', () => this.rest());
    el.addEventListener('focusout', () => setTimeout(() => { if (!page.view.hasFocus() && page.view.state.selection.empty) this.tools.hidden = true; }, 0));
    // At the foot of what is in sight it has to be put there again.
    el.addEventListener('scroll', () => { if (!this.tools.hidden && page.view.state.selection.empty) this.rest(); }, { passive: true });
  }

  // pictures ----------------------------------------------------------------------------------------------------------

  /** The edge that is at a point: the right side of a picture, which is the seam to the next, or its corner. */
  private edge(e: MouseEvent, target: EventTarget | null = e.target): Edge | null {
    if (elsewhere(target, '.note, .knows, .life')) return null;
    const seen = elsewhere(target, '.seen'), line = elsewhere(target, '[data-line]')?.dataset.line ?? '', { clientX: x, clientY: y } = e;
    if (!seen) {
      const note = elsewhere(target, '.loose'), r = note?.getBoundingClientRect();
      return note && r && !this.page.el.classList.contains('narrow') && x >= r.right - 7 && note.querySelector('.words')!.textContent ? { how: 'note', el: note, line, i: 0 } : null;
    }
    // Of a page shown by its picture, the picture is what is pulled: its name stands under it.
    const all = [...seen.children] as HTMLElement[], boxes = all.map((k) => (k.querySelector(':scope > .face') ?? k).getBoundingClientRect());
    for (let i = 0; i < all.length; i++) {
      const r = boxes[i], n = boxes[i + 1], beside = n && Math.abs(n.top - r.top) < 2 && n.left > r.left;
      if (x < r.right - 9 || x > (beside ? n.left + 9 : r.right + 7) || y < r.top || y > Math.max(r.bottom, beside && x >= n.left ? n.bottom : 0)) continue;
      return { how: y > r.bottom - 18 && x <= r.right + 3 ? 'corner' : 'side', el: all[i], line, i, ...(beside ? { next: all[i + 1] } : {}) };
    }
    return null;
  }
  private show(at: Edge | null): void {
    this.at = at;
    const { el } = this.page;
    if (!at) { if (!this.bar.hidden) this.bar.hidden = true; if (el.dataset.pull) delete el.dataset.pull; return; }
    el.dataset.pull = at.how === 'corner' ? 'corner' : 'side';
    const r = at.el.getBoundingClientRect(), n = at.next?.getBoundingClientRect(), o = el.getBoundingClientRect();
    this.bar.hidden = at.how === 'corner';
    this.bar.style.left = `${(n ? (r.right + n.left) / 2 : r.right) - o.left}px`;
    this.bar.style.top = `${r.top - o.top + el.scrollTop}px`;
    this.bar.style.height = `${Math.max(r.height, n?.height ?? 0)}px`;
  }
  private row(line: string, seen: HTMLElement): Row | null {
    const found = this.page.at(line);
    if (!found) return null;
    const all = [...seen.children] as HTMLElement[], ids = all.map((k) => k.dataset.thing!), had = found.node.attrs.wide as Record<string, number>, width = widthOf(seen), boxes = all.map((k) => k.getBoundingClientRect());
    return { line, ids, width, had, parts: all.map((_, i) => part(boxes[i].width, width)), shapes: boxes.map((b) => b.width / b.height), most: this.page.room(seen) };
  }
  private put(row: Row, parts: number[]): void { this.page.set(row.line, { wide: Object.fromEntries(row.ids.map((id, i) => [id, Math.round(parts[i] * 10000) / 10000])) }); }

  // pulling -----------------------------------------------------------------------------------------------------------

  private take(e: PointerEvent): void {
    if (e.button) return;
    if (e.target === this.corner) { this.pullWords(e); return; }
    const num = elsewhere(e.target, '.num');
    if (num && this.pullNumber(e, num)) return;
    const at = this.edge(e);
    if (!at) return;
    if (at.how === 'note') {
      const found = this.page.at(at.line), w = at.el.getBoundingClientRect().width;
      if (found) this.hold(e, (m) => { this.page.set(at.line, { at: { ...found.node.attrs.at, w: Math.round(clamp(w + m.clientX - e.clientX, 40, 900)) } }); this.show(at); }, () => this.page.set(at.line, { at: found.node.attrs.at }));
      return;
    }
    const seen = at.el.parentElement!, row = this.row(at.line, seen);
    if (!row) return;
    const { parts, width, shapes } = row, r = at.el.getBoundingClientRect(), j = at.next ? at.i + 1 : -1, all = at.how === 'corner';
    // Where the two are as tall as each other is a place to stop at, too.
    const even = j < 0 || all ? [] : [part((r.width + at.next!.getBoundingClientRect().width) * shapes[at.i] / (shapes[at.i] + shapes[j]), width)];
    this.hold(e, (m) => {
      const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY, w = all ? r.width * (1 + (dx * r.width + dy * r.height) / (r.width ** 2 + r.height ** 2)) : r.width + dx;
      this.put(row, widened(parts, at.i, m.altKey ? part(w, width) : near(part(w, width), width, even), { least: Math.min(.1, part(48, width)), most: row.most, all }));
      this.show(at);
    }, () => this.page.set(at.line, { wide: row.had }));
  }
  /** A number that something hangs on, pulled to the side: more to the right, less to the left, and all that hangs on it goes along. Only pressed, the pencil is put there; pressed twice, it is selected, as any word. */
  private pullNumber(e: PointerEvent, num: HTMLElement): boolean {
    const { view, el } = this.page, text = num.textContent ?? '', from = view.posAtDOM(num, 0), again = performance.now() - this.pressed < 420;
    this.pressed = performance.now();
    if (again || this.page.reads.length || !/^-?[\d,.]+$/.test(text)) return false;
    let was = text, moved = false;
    const put = (to: string): void => { if (to === was) return; view.dispatch(view.state.tr.insertText(to, from, from + was.length).setMeta('size', true)); was = to; };
    this.hold(e, (m) => { const d = m.clientX - e.clientX; moved ||= Math.abs(d) > 3; if (moved) { el.dataset.pull = 'side'; put(pulled(text, Math.trunc(d / 5), m.altKey)); } }, () => put(text), () => { if (moved) return; const at = view.posAtCoords({ left: e.clientX, top: e.clientY }); view.focus(); if (at) view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at.pos)))); });
    return true;
  }
  private pressed = -1000;
  /** Held from here until it is let go. Escape puts it back as it was. */
  private hold(e: PointerEvent, move: (m: PointerEvent) => void, undo: () => void, ended?: () => void): void {
    let last = e;
    const { el } = this.page, end = (): void => {
      removeEventListener('pointermove', on); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('keydown', key, true);
      // Something may have come from elsewhere meanwhile: it is as it was pulled last.
      if (last !== e) move(last);
      this.busy = false; this.quiet = performance.now() + 60;
      el.classList.remove('pulling');
      this.page.flush();
      this.show(null); this.rest(0);
      ended?.();
    }, on = (m: PointerEvent): void => { if (m.pointerId === e.pointerId) { last = m; move(m); } }, key = (k: KeyboardEvent): void => { if (k.key !== 'Escape') return; k.preventDefault(); k.stopPropagation(); last = e; undo(); end(); };
    this.page.flush();
    this.busy = true;
    el.classList.add('pulling');
    el.setPointerCapture(e.pointerId);
    addEventListener('pointermove', on); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('keydown', key, true);
    e.stopPropagation();
  }

  // words -------------------------------------------------------------------------------------------------------------

  /** What is selected, line by line: all of one is the line, some of it is those words. With nothing selected, the line one is on. */
  private chosen(): Part[] {
    const { selection: s, doc } = this.page.view.state, out: Part[] = [];
    if (s.empty) { if (s.$head.parent.type.name === 'line') out.push({ at: s.$head.before(), node: s.$head.parent, whole: true, runs: [] }); return out; }
    doc.nodesBetween(s.from, s.to, (node, at) => {
      if (node.type.name !== 'line') return true;
      const from = Math.max(s.from, at + 1), to = Math.min(s.to, at + 1 + node.content.size), whole = from === at + 1 && to === at + 1 + node.content.size, runs: Part['runs'] = [];
      if (from >= to) return false;
      node.forEach((n, o) => { const a = Math.max(from, at + 1 + o), b = Math.min(to, at + 1 + o + n.nodeSize); if (a < b) runs.push({ from: a, to: b, by: n.marks.find((m) => m.type === schema.marks.z)?.attrs.by ?? 1 }); });
      out.push({ at, node, whole, runs });
      return false;
    });
    return out;
  }
  private grow(parts: Part[], to: (size: number) => number): void {
    const { view } = this.page, tr = view.state.tr;
    for (const p of parts) {
      if (p.whole) { tr.setNodeMarkup(p.at, null, { ...p.node.attrs, size: to(p.node.attrs.size) }); continue; }
      for (const r of p.runs) { const by = to(r.by); tr.removeMark(r.from, r.to, schema.marks.z); if (by !== 1) tr.addMark(r.from, r.to, schema.marks.z.create({ by })); }
    }
    view.dispatch(tr.setMeta('size', true));
  }
  /** What is selected has a corner, as a picture has, once one has stopped selecting. */
  rest(after = 280): void {
    if (this.busy) return;
    clearTimeout(this.timer);
    this.corner.hidden = true;
    if (after && !this.tools.classList.contains('waits')) this.tools.hidden = true;
    const { view } = this.page;
    if (view.state.selection.empty) {
      if (!mem.own.bar || this.page.reads.length) { this.tools.hidden = true; return; }
      this.timer = window.setTimeout(() => { if (!this.busy && view.state.selection.empty) this.wait(); }, Math.min(after, 140));
      return;
    }
    this.tools.classList.remove('waits');
    this.timer = window.setTimeout(() => { if (!this.busy && view.hasFocus() && !view.state.selection.empty) this.place(); }, after);
  }
  /** Nothing is selected: the bar is there all the same, for what is written next, where no words are under it. */
  private wait(): void {
    const { view, el } = this.page, { state } = view, { $from } = state.selection;
    if (!view.hasFocus() || !mem.own.bar || $from.parent.type.name !== 'line') { this.tools.hidden = true; return; }
    this.tools.classList.add('waits'); this.tools.hidden = false;
    const now = state.storedMarks ?? $from.marks(), o = el.getBoundingClientRect(), c = view.coordsAtPos($from.pos), w = this.tools.offsetWidth, tall = this.tools.offsetHeight;
    for (const b of this.tools.children as HTMLCollectionOf<HTMLElement>) { const m = schema.marks[b.dataset.act!]; b.classList.toggle('on', !!m && now.some((x) => x.type === m)); }
    const x = Math.max(6, el.clientWidth - w - 10), foot = Math.min(o.bottom, innerHeight) - o.top - tall - 10;
    // At the right: over the line, else at the foot of what is in sight, else at its top, wherever nothing is written.
    const spots = [c.top - o.top - tall - 4, foot, 6].filter((y) => y >= 0 && y <= foot), y = spots.find((at) => this.free(x + o.left, at + o.top, w, tall)) ?? foot;
    this.tools.style.left = `${x}px`; this.tools.style.top = `${y + el.scrollTop}px`;
  }
  /** Whether nothing stands in a part of the window: no words, no picture, and not the line one writes in. */
  private free(x: number, y: number, w: number, tall: number): boolean {
    const over = (r: DOMRect): boolean => r.width > 0 && r.right > x - 6 && r.left < x + w && r.bottom > y && r.top < y + tall;
    for (const line of this.page.el.querySelectorAll<HTMLElement>('[data-line]')) {
      if (!over(line.getBoundingClientRect())) continue;
      const all = document.createRange(); all.selectNodeContents(line);
      if ([...all.getClientRects(), ...[...line.querySelectorAll('.thing')].map((t) => t.getBoundingClientRect())].some((r) => r.height < 400 && r.width < line.clientWidth - 1 && over(r))) return false;
      if (line.contains(getSelection()?.anchorNode ?? null) && !(y + tall <= line.getBoundingClientRect().top + 4)) return false;
    }
    return true;
  }
  private place(): void {
    const { view, el } = this.page, { from, to } = view.state.selection, o = el.getBoundingClientRect(), c = view.coordsAtPos(to, to > from ? -1 : 1);
    this.corner.style.left = `${c.right - o.left}px`; this.corner.style.top = `${c.bottom - o.top + el.scrollTop}px`;
    this.corner.hidden = false;
    // Over the first of them, where it is in sight; what they are already is marked.
    const a = view.coordsAtPos(from), { marks } = schema, { doc } = view.state;
    for (const b of this.tools.children as HTMLCollectionOf<HTMLElement>) { const m = marks[b.dataset.act!]; b.classList.toggle('on', !!m && doc.rangeHasMark(from, to, m)); }
    this.tools.hidden = this.page.reads.length > 0;
    const w = this.tools.offsetWidth, over = a.top - o.top > 44, y = over ? a.top - o.top - 34 : c.bottom - o.top + 10;
    this.tools.style.left = `${clamp(a.left - o.left - 4, 6, Math.max(6, el.clientWidth - w - 6))}px`; this.tools.style.top = `${y + el.scrollTop}px`;
  }
  private pullWords(e: PointerEvent): void {
    const parts = this.chosen(), { view } = this.page, a = view.coordsAtPos(view.state.selection.from), b = view.coordsAtPos(view.state.selection.to, -1), one = b.bottom - a.top < (a.bottom - a.top) * 1.8;
    // The corner stays under the pointer: words on one line have a width and a height, as a picture has.
    const w = one ? Math.max(50, b.right - a.left) : 260, tall = one ? b.bottom - a.top : 130;
    this.hold(e, (m) => { const by = Math.max(.2, 1 + ((m.clientX - e.clientX) * w + (m.clientY - e.clientY) * tall) / (w * w + tall * tall)); this.grow(parts, (size) => settled(size * by)); this.place(); }, () => this.grow(parts, (size) => size));
  }

  // with two fingers, and with the keys ----------------------------------------------------------------------------------

  private pinch(e: WheelEvent): void {
    if (!e.ctrlKey && !e.metaKey) return;
    const now = performance.now();
    // What it began on is what grows, whatever comes under the pointer meanwhile.
    if (!this.going || now - this.going.last > 350) { this.page.flush(); this.going = { last: now, by: 1, to: this.under(e.target, e.clientX, e.clientY) }; }
    this.going.last = now;
    if (!this.going.to) return;
    e.preventDefault();
    this.going.by *= spread(e);
    this.going.to(this.going.by);
  }
  /** What is at a point, and how it is made larger. */
  private under(target: EventTarget | null, x: number, y: number): ((by: number) => void) | null {
    const note = elsewhere(target, '.note'), pic = elsewhere(target, '.seen > .thing'), line = elsewhere(target, '[data-line]')?.dataset.line, { page } = this;
    if (note?.dataset.id) { const id = note.dataset.id, size = mem.lines.get(id)?.size ?? 1; return (by) => mem.change([['line', id, { size: settled(size * by) }]], { key: `size ${id}` }); }
    if (pic && line) {
      const seen = pic.parentElement!, row = this.row(line, seen), i = [...seen.children].indexOf(pic);
      return row && ((by) => { this.put(row, widened(row.parts, i, near(row.parts[i] * by, row.width, [], 4), { least: Math.min(.1, part(48, row.width)), most: row.most, all: true })); });
    }
    const { view } = page, s = view.state.selection, had = s.empty ? null : getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
    if (had && [...had.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) { const parts = this.chosen(); return (by) => { this.grow(parts, (size) => settled(size * by)); this.rest(); }; }
    const found = line ? page.at(line) : null;
    return found && (found.node.content.size || found.node.attrs.things.length) ? (by) => page.set(line!, { size: settled(found.node.attrs.size * by) }) : null;
  }
  /** ⌘+, ⌘− and ⌘0: for what is being written, or else for the picture under the pointer. False when there is neither. */
  step(by: 1 | -1 | 0, over: Element | null = null): boolean {
    const { page } = this, { view } = page;
    page.flush();
    if (view.hasFocus()) {
      const parts = this.chosen(), one = parts[0], alone = parts.length === 1 && !one.node.content.size && one.node.attrs.things.length ? page.el.querySelector<HTMLElement>(`[data-line="${CSS.escape(one.node.attrs.id)}"] .seen > .thing`) : null;
      if (alone) return this.stepPicture(by, alone);
      if (by) this.grow(parts, (size) => stepped(size, by));
      // Back to the usual: first the lines, and once they are, the words in them.
      else if (parts.some((p) => p.whole && p.node.attrs.size !== 1) || parts.some((p) => !p.whole)) this.grow(parts, () => 1); else for (const p of parts) view.dispatch(view.state.tr.removeMark(p.at + 1, p.at + 1 + p.node.content.size, schema.marks.z).setMeta('size', true));
      return true;
    }
    const pic = elsewhere(over, '.seen > .thing');
    return pic ? this.stepPicture(by, pic) : false;
  }
  private stepPicture(by: 1 | -1 | 0, pic: HTMLElement): boolean {
    const seen = pic.parentElement!, line = elsewhere(pic, '[data-line]')!.dataset.line!, row = this.row(line, seen), i = [...seen.children].indexOf(pic);
    if (!row) return false;
    if (!by) this.page.set(line, { wide: {} }); else this.put(row, widened(row.parts, i, near(row.parts[i] * (by > 0 ? 1.15 : 1 / 1.15), row.width), { least: .1, most: row.most, all: true }));
    this.page.flush();
    return true;
  }
}
