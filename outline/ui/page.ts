// A page to write on. Every line of it is a line of the editor: words, and above them the things that belong to it. It
// can be a run of days, a library, or something one is reading, with one's own lines between its paragraphs.
//
// The page never saves and never loads. What is typed goes into the window's memory a moment later, only the lines that
// changed; what changes in memory, by whatever hand, is on the page at once, and the caret stays where it was.
import { baseKeymap, chainCommands, toggleMark } from 'prosemirror-commands';
import { InputRule, inputRules } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import type { Mark, Node as PMNode } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, type NodeView, type ViewMutationRecord } from 'prosemirror-view';
import { ago, between, clamp, cut, dateOf, dayName, dayOf, newId, squash } from '../core/bits.ts';
import { waiting, type Said } from '../core/life.ts';
import type { Line, Op, Row, Spot } from '../core/model.ts';
import { sourceParts, type Leaf } from '../core/out.ts';
import { also, by, changed, moved, section } from '../core/place.ts';
import { places, typed } from '../core/words.ts';
import { carrying, clearMarks, comes, given, pickUp, received, showMark, takeIn, takeUrl, wayOf, type Carry, type Way } from './drag.ts';
import { clock, cmd, elsewhere, h, ink } from './draw.ts';
import { unrolled } from './life.ts';
import { hueOf } from './look.ts';
import { mem, type Caret } from './memory.ts';
import { player } from './player.ts';
import { placesFor } from './order.ts';
import { blockFor, readable, type Block } from './read.ts';
import { inlineOf, schema, wordsIn } from './schema.ts';
import { shell } from './shell.ts';
import { copyThing, give, leavesOf, ours, read, ready, sources, type Ours } from './leave.ts';
import { codeIn, fromHtml, fromText, type Piece } from './paste.ts';
import { layRow, placeName } from './things.ts';
import { count, recall, writeOn } from './marks.ts';

/** What the page asks of whatever holds it: to open a place, and how. */
export interface Host {
  /** `line`: the line a thing stood in, so that what is written on it large is written there. */
  go(to: string, how?: 'here' | 'beside' | 'card', line?: string): void;
  /** Look a line up on the web, beside. */
  lookUp?(words: string, line: string): void;
  pick?(page: Page, query: string, at: DOMRect, done: (to: string | null) => void): void;
  /** The pencil rested on some words: what was kept before on the same thing can be shown. */
  rested?(page: Page, line: string, words: string, el: HTMLElement): void;
}
const UNIT = 26;     // one step of depth, in pixels

export class Page {
  readonly el: HTMLElement;
  readonly view: EditorView;
  readonly place: string;
  readonly host: Host;
  private days: string[] = [];
  private blocks = new Map<string, Block>();
  private order: Block[] = [];
  private sent = new Map<string, PMNode>();         // each sheet as it was when it last went into memory
  private timer = 0;
  private resting = 0;
  private off: (() => void)[] = [];
  private lines = new Set<LineView>();
  /** Only headings and one's own lines, of something one is reading. */
  folded = false;

  constructor(place: string, host: Host) {
    this.place = place; this.host = host;
    this.el = h('div.page', { 'data-page': place });
    if (place === 'days') { const today = dayOf(Date.now()), had = mem.days().filter((d) => d < today).slice(-6); this.days = [...had, today]; }
    this.view = new EditorView(this.el, {
      state: EditorState.create({ doc: this.whole(), plugins: this.plugins() }),
      nodeViews: { sheet: (n) => new SheetView(n, this), line: (n, v, at) => { const l = new LineView(n, v, at as () => number | undefined, this); this.lines.add(l); return l; }, theirs: (n) => new TheirsView(n, this), place: (n) => new PlaceView(n, this) },
      dispatchTransaction: (tr) => this.did(tr),
      handlePaste: (_, e) => this.paste(e), handleDrop: () => true,
      handleDOMEvents: { dragover: (_, e) => this.over(e), drop: (_, e) => this.drop(e), dragstart: (_, e) => this.lift(e), copy: (_, e) => this.copied(e), cut: (_, e) => this.copied(e, true), blur: () => { this.flush(); return false; } },
      handleClick: (_, at, e) => this.click(at, e),
      attributes: { class: 'paper', spellcheck: 'true', 'aria-label': placeName(place) || 'Page' },
      scrollThreshold: 60, scrollMargin: 90,
    });
    this.remember();
    const first = (): void => this.flush();
    mem.first.add(first);
    this.off.push(() => mem.first.delete(first), mem.on((rows, from) => this.heard(rows, from)));
    const size = new ResizeObserver(() => { this.el.classList.toggle('narrow', this.el.clientWidth < 900); for (const l of this.lines) l.lay(); this.part(); });
    size.observe(this.el);
    const grown = new ResizeObserver(() => { if (this.stay) this.el.scrollTop = this.el.scrollHeight; });
    grown.observe(this.view.dom);
    for (const e of ['wheel', 'touchmove', 'keydown', 'pointerdown']) this.el.addEventListener(e, () => { this.stay = false; }, { passive: true });
    this.off.push(() => { size.disconnect(); grown.disconnect(); });
    this.el.addEventListener('mousedown', (e) => this.press(e));
    this.el.addEventListener('dblclick', (e) => { const t = elsewhere(e.target, '[data-thing]'); if (t && !elsewhere(e.target, '.note')) { e.preventDefault(); host.go(`t:${t.dataset.thing}`, cmd(e) ? 'beside' : 'here', elsewhere(t, '[data-line]')?.dataset.line); } });
    this.el.addEventListener('click', (e) => this.pressed(e));
    if (place === 'days') this.el.addEventListener('scroll', () => { if (this.el.scrollTop < 900) this.earlier(); }, { passive: true });
    if (place.startsWith('t:')) void this.readIn();
  }
  close(): void { this.flush(); for (const f of this.off) f(); this.view.destroy(); this.el.remove(); }

  // from memory to the page -------------------------------------------------------------------------------------------

  private get sheets(): string[] { return this.place === 'days' ? this.days.map((d) => `d:${d}`) : [this.place]; }
  private whole(): PMNode { return schema.nodes.doc.create(null, this.sheets.map((p) => this.sheet(p))); }
  private sheet(page: string): PMNode { return schema.nodes.sheet.create({ page }, this.linesOf(page)); }

  private lineOf(l: Line, depth: number): PMNode { return schema.nodes.line.create({ id: l.id, depth, look: l.look, done: l.done, fold: l.fold, things: l.things, at: l.at, made: l.made }, inlineOf(l.words)); }
  private linesOf(page: string): PMNode[] {
    const own = mem.page(page).filter(({ line }) => !(line.at?.x !== undefined && line.page.startsWith('t:'))), out: PMNode[] = [];
    if (this.order.length) {
      // One's own lines stand after the paragraph they were written at.
      const at = new Map<string, PMNode[]>(), last = this.order.at(-1)!.key;
      let here = last;
      for (const { line, depth } of own) { if (!depth) here = blockFor(this.order, line.at)?.key ?? last; const all = at.get(here); if (all) all.push(this.lineOf(line, depth)); else at.set(here, [this.lineOf(line, depth)]); }
      for (const b of this.order) { out.push(schema.nodes.theirs.create({ key: b.key })); out.push(...at.get(b.key) ?? []); }
    } else for (const { line, depth } of own) out.push(this.lineOf(line, depth));
    // There is always a place to write at the end.
    const end = out.at(-1);
    if (!end || end.type.name === 'theirs' || end.content.size || end.attrs.things.length || end.attrs.look || end.attrs.depth || end.attrs.at) out.push(this.blank());
    return out;
  }
  blank(attrs: Record<string, unknown> = {}): PMNode { return schema.nodes.line.create({ id: newId(), made: Date.now(), ...attrs }); }

  private heard(rows: Row[], from: string): void {
    const own = !!from && from === this.view.dom.id, pages = new Set<string>(), things = new Set<string>(), said = new Set<string>();
    for (const [, kind, id, fields] of rows) {
      if (kind === 'thing') { things.add(id); said.add(`t:${id}`); continue; }
      if (kind !== 'line') continue;
      const l = mem.lines.get(id)!;
      if (!own) { pages.add(l.page); if (fields.page !== undefined || fields.gone !== undefined) for (const p of this.sheets) if (this.sent.get(p) && this.holds(p, id)) pages.add(p); }
      // The same line elsewhere changes with it, and so does what its things, and what it names, remember.
      if (l.same || mem.twins.has(id)) for (const x of mem.family(id)) { said.add(`n:${x.id}`); if (x.id !== id) pages.add(x.page); }
      if (l.page[0] === 't') said.add(l.page);
      for (let at: Line | undefined = l, n = 0; at && n < 20; at = mem.lines.get(at.up), n++) { said.add(`n:${at.id}`); for (const t of at.things) said.add(`t:${t}`); }
      for (const to of places(l.words)) said.add(to);
    }
    for (const p of this.sheets) if (pages.has(p)) this.adopt(p);
    if (things.size) for (const l of this.lines) if (l.node.attrs.things.some((t: string) => things.has(t) || things.has(mem.things.get(t)?.of ?? ''))) l.lay();
    if (said.size) { for (const x of said) this.told.add(x); this.telling ||= window.setTimeout(() => { this.telling = 0; const all = this.told; this.told = new Set(); for (const l of this.lines) if (all.has(`n:${l.node.attrs.id}`) || l.node.attrs.things.some((t: string) => all.has(`t:${t}`))) l.knows(); this.again(); }, 30); }
  }
  private told = new Set<string>();
  private telling = 0;
  private holds(page: string, id: string): boolean { let found = false; this.sent.get(page)!.forEach((n) => { found ||= n.attrs.id === id; }); return found; }

  /** Bring one sheet to what memory says, changing only what differs, and leave the caret in its place. */
  private adopt(page: string): void {
    if (this.view.composing) { setTimeout(() => this.adopt(page), 200); return; }
    let at = -1, sheet: PMNode | null = null;
    this.view.state.doc.forEach((n, pos) => { if (n.attrs.page === page) { at = pos; sheet = n; } });
    if (!sheet) return;
    const have: PMNode[] = [], want = this.linesOf(page), node = sheet as PMNode;
    node.forEach((n) => have.push(n));
    // The empty line at the end has a new name each time it is made; it is the same one.
    const a = have.at(-1), b = want.at(-1);
    if (a && b && !mem.lines.has(b.attrs.id) && a.type === b.type && !a.content.size && !a.attrs.things?.length && !mem.lines.has(a.attrs.id)) want[want.length - 1] = a;
    let from = 0, end = 0;
    while (from < have.length && from < want.length && have[from].eq(want[from])) from++;
    while (end < have.length - from && end < want.length - from && have[have.length - 1 - end].eq(want[want.length - 1 - end])) end++;
    if (from === have.length && from === want.length) return;
    const start = at + 1 + have.slice(0, from).reduce((n, x) => n + x.nodeSize, 0), stop = start + have.slice(from, have.length - end).reduce((n, x) => n + x.nodeSize, 0);
    const caret = this.caret(), tr = this.view.state.tr.replaceWith(start, stop, want.slice(from, want.length - end)).setMeta('memory', true);
    if (caret) { const pos = find(tr.doc, caret); if (pos !== null) tr.setSelection(TextSelection.create(tr.doc, pos)); }
    this.view.dispatch(tr);
    this.remember(page);
  }
  private remember(only?: string): void { this.cite(); this.view.state.doc.forEach((n) => { if (!only || n.attrs.page === only) this.sent.set(n.attrs.page, n); }); }

  // from the page to memory -------------------------------------------------------------------------------------------

  private did(tr: Transaction): void {
    const was = this.view.state.selection.$head.parent;
    this.view.updateState(this.view.state.apply(tr));
    if (tr.docChanged && !tr.getMeta('memory')) { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.flush(), 250); }
    const now = this.view.state.selection.$head.parent;
    if (was.attrs.id !== now.attrs.id && this.timer) this.flush();
    if (tr.docChanged || tr.selectionSet) this.rest();
    if (tr.selectionSet && !this.view.state.selection.empty) { clearTimeout(this.readying); this.readying = window.setTimeout(() => { const own = this.taken(); if (own) void ready(own.lines.slice(0, 40)); }, 300); }
  }

  /** What was typed goes into memory: only the lines that are not as they were. */
  flush(): void {
    clearTimeout(this.timer); this.timer = 0;
    const ops: Op[] = [], here = new Set<string>(), left = new Set<string>();
    let words = '';
    this.view.state.doc.forEach((sheet) => {
      const page = sheet.attrs.page as string, was = this.sent.get(page);
      if (was === sheet) return;
      const lines: PMNode[] = [];
      let block: Block | undefined;
      const at = new Map<string, Block>();
      sheet.forEach((n) => { if (n.type.name === 'theirs') block = this.blocks.get(n.attrs.key); else { lines.push(n); if (block && !n.attrs.depth) at.set(n.attrs.id, block); } });
      // An empty line at the end is only a place to write.
      while (lines.length && !mem.lines.has(lines.at(-1)!.attrs.id) && bare(lines.at(-1)!)) lines.pop();
      const spots = placesFor(lines.filter((n) => !(this.order.length && bare(n) && !mem.lines.has(n.attrs.id))).map((n) => ({ id: n.attrs.id, depth: n.attrs.depth })), (id) => { const l = mem.lines.get(id); return l && l.page === page && !l.gone ? l : undefined; });
      for (const n of lines) {
        const id = n.attrs.id as string, kept = spots.get(id), l = mem.line(id);
        if (!kept) continue;
        here.add(id);
        const now: Record<string, unknown> = { page, ...kept, look: n.attrs.look, words: wordsIn(n), things: n.attrs.things, done: n.attrs.done, fold: n.attrs.fold };
        const b = at.get(id);
        now.at = b && blockFor(this.order, n.attrs.at)?.key !== b.key ? { ...n.attrs.at, block: b.key, slug: b.slug, heading: b.heading, exact: n.attrs.at?.exact ?? cut(b.text, 300) } : n.attrs.at;
        if (!l || l.gone) { ops.push(['line', id, { ...now, made: n.attrs.made || Date.now(), gone: 0 }]); words = 'new'; continue; }
        const other: Record<string, unknown> = {};
        for (const k in now) { const old = (l as unknown as Record<string, unknown>)[k]; if (old !== now[k] && JSON.stringify(old) !== JSON.stringify(now[k])) other[k] = now[k]; }
        const keys = Object.keys(other);
        if (keys.length) { ops.push(...changed(mem, id, other)); words = words || keys.length > 1 || keys[0] !== 'words' ? 'more' : id; }
      }
      was?.forEach((n) => { if (n.type.name === 'line') left.add(n.attrs.id); });
      this.sent.set(page, sheet);
      this.cite();
    });
    for (const id of left) { const l = mem.lines.get(id); if (l && !l.gone && !here.has(id) && !this.stands(id)) ops.push(['line', id, { gone: Date.now() }]); }
    if (ops.length) mem.change(ops, { by: this.by, key: words.length > 5 ? `type ${words}` : '', after: this.caret(), before: this.before });
    this.before = this.caret();
  }
  private before: Caret | null = null;
  private readying = 0;
  private stands(id: string): boolean { let found = false; this.view.state.doc.descendants((n) => { if (n.type.name === 'line') { found ||= n.attrs.id === id; return false; } return !found; }); return found; }
  private get by(): string { return this.view.dom.id ||= `page-${newId()}`; }

  // the caret ---------------------------------------------------------------------------------------------------------

  caret(): Caret | null { const { $head } = this.view.state.selection; return $head.parent.type.name === 'line' ? { line: $head.parent.attrs.id, at: $head.parentOffset } : null; }
  /** Put the pencil on a line, at the end of it if not told where; with none, at the end of the page, ready. */
  write(at?: Caret | null, first = ''): void {
    const { doc } = this.view.state;
    let pos = at ? find(doc, at) : null;
    if (pos === null) pos = doc.content.size - 2;
    let tr = this.view.state.tr.setSelection(TextSelection.near(doc.resolve(pos), -1));
    if (first) tr = tr.insertText(first);
    this.view.dispatch(tr.scrollIntoView());
    this.view.focus();
  }
  show(line: string): void {
    const el = this.view.dom.querySelector<HTMLElement>(`[data-line="${CSS.escape(line)}"]`);
    el?.scrollIntoView({ block: 'center' });
    el?.classList.add('shown');
    setTimeout(() => el?.classList.remove('shown'), 1600);
  }
  /** The end of the page, and there while pictures above it find their size, until one scrolls away. */
  end(): void { this.stay = true; this.el.scrollTop = this.el.scrollHeight; }
  private stay = false;
  private rest(): void {
    clearTimeout(this.resting);
    this.host.rested?.(this, '', '', this.el);
    this.resting = window.setTimeout(() => {
      const { $head } = this.view.state.selection, n = $head.parent, at = $head.depth > 1 ? $head.before(2) : -1;
      if (n.type.name !== 'line' || !this.view.hasFocus()) return;
      const el = this.view.nodeDOM(at), said = n.textContent;
      if (el instanceof HTMLElement && squash(said).length > 8) this.host.rested?.(this, n.attrs.id, said, el);
    }, 650);
  }

  // days --------------------------------------------------------------------------------------------------------------

  private earlier(): void {
    const first = this.days[0], more = mem.days().filter((d) => d < first).slice(-10);
    if (!more.length) return;
    const tall = this.el.scrollHeight, top = this.el.scrollTop;
    this.days = [...more, ...this.days];
    this.view.dispatch(this.view.state.tr.insert(0, more.map((d) => this.sheet(`d:${d}`))).setMeta('memory', true));
    for (const d of more) this.remember(`d:${d}`);
    this.el.scrollTop = top + this.el.scrollHeight - tall;
  }
  /** Midnight passes, or another day is asked for: its sheet is put where it belongs. */
  day(day: string): void {
    if (this.place !== 'days') return;
    if (!this.days.includes(day)) {
      this.flush();
      const all = [...new Set([...mem.days().filter((d) => d >= day || d >= this.days[0]), ...this.days, day])].sort();
      this.days = all;
      this.view.dispatch(this.view.state.tr.replaceWith(0, this.view.state.doc.content.size, this.sheets.map((p) => this.sheet(p))).setMeta('memory', true));
      this.remember();
    }
    this.view.dom.querySelector(`[data-page="d:${day}"]`)?.scrollIntoView({ block: day === dayOf(Date.now()) ? 'end' : 'start' });
  }

  // reading -----------------------------------------------------------------------------------------------------------

  private async readIn(): Promise<void> {
    const t = mem.things.get(this.place.slice(2));
    if (!t || !['doc', 'page'].includes(t.kind)) return;
    this.el.classList.add('reading');
    const blocks = await readable(t).catch(() => []);
    if (!blocks.length) return;
    this.flush();
    this.order = blocks;
    this.blocks = new Map(blocks.map((b) => [b.key, b]));
    this.view.dispatch(this.view.state.tr.replaceWith(0, this.view.state.doc.content.size, [this.sheet(this.place)]).setMeta('memory', true));
    this.remember();
    this.el.scrollTop = 0;
    this.again();
    this.el.dispatchEvent(new CustomEvent('read'));
  }
  // Read again another day, a text is clean: what was written in it before waits behind a number at its paragraph, and all
  // of it behind one at the top. What is written today stands where it is written, among those that were asked for.
  readonly past = h('button.knows', { hidden: true, onclick: () => recall(this.place, '') });
  private opened = new Set<string>();
  private open(block: string): void { if (this.opened.has(block)) this.opened.delete(block); else this.opened.add(block); this.again(); }
  private old(n: PMNode): boolean { return this.order.length > 0 && dayOf(n.attrs.made || Date.now()) !== dayOf(Date.now()); }
  private get entire(): boolean { return !!mem.things.get(this.place.slice(2))?.show; }
  private again(): void {
    if (!this.order.length) return;
    let n = 0;
    this.view.state.doc.descendants((x) => { if (x.type.name === 'line' && !x.attrs.depth && !bare(x) && this.old(x)) n++; return x.type.name !== 'line'; });
    this.past.hidden = !n; this.past.textContent = `${n} from before`; this.past.classList.toggle('on', this.entire);
    this.view.dispatch(this.view.state.tr.setMeta('memory', true));
    this.part();
  }
  get reads(): Block[] { return this.order; }
  block(key: string): Block | undefined { return this.blocks.get(key); }
  fold(on = !this.folded): void { this.folded = on; this.el.classList.toggle('folded', on); }

  /** Begin a line after a paragraph of theirs: on some words of it, if some are selected. */
  noteAt(key: string, first = '', words = ''): void {
    let pos = -1;
    this.view.state.doc.descendants((n, at) => { if (n.type.name === 'theirs' && n.attrs.key === key) pos = at + n.nodeSize; return n.type.name !== 'line' && pos < 0; });
    if (pos < 0) return;
    const b = this.blocks.get(key)!, at: Spot = { block: key, slug: b.slug, heading: b.heading, exact: words || cut(b.text, 300), ...(words ? around(b.text, words) : {}) };
    const line = this.blank({ at: words ? { ...at, w: 1 } : at });
    const tr = this.view.state.tr.insert(pos, line);
    tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    if (first) tr.insertText(first);
    this.view.dispatch(tr);
    this.view.focus();
    if (words) this.part();
  }
  /** The words one's lines are about, marked where they stand, without touching what they stand in. */
  private part(): void {
    if (!this.order.length || !('highlights' in CSS)) return;
    const ranges: Range[] = [];
    let key = '';
    this.view.state.doc.descendants((n) => { if (n.type.name === 'theirs') key = n.attrs.key; if (n.type.name !== 'line') return true; const at = n.attrs.at as Spot | null; if (at?.w === 1 && at.exact && (!this.old(n) || this.entire || this.opened.has(key))) { const b = blockFor(this.order, at), r = b && wordsRange(b.el, at.exact); if (r) ranges.push(r); } return false; });
    CSS.highlights.set('taken', new Highlight(...ranges));
  }

  // pressing ----------------------------------------------------------------------------------------------------------

  private click(_at: number, e: MouseEvent): boolean {
    const link = elsewhere(e.target, 'a[href]'), place = elsewhere(e.target, 'a.place');
    if (place) { this.host.go(place.dataset.to!, cmd(e) ? 'beside' : 'here'); return true; }
    if (link && !link.isContentEditable) return false;
    if (link && (cmd(e) || !this.view.hasFocus())) { this.host.go(link.getAttribute('href')!, 'beside'); return true; }
    return false;
  }

  /** A press on the paper where there is no line: beside one, it is written there; below them all, at the end. */
  private press(e: MouseEvent): void {
    if (e.button || elsewhere(e.target, '.line, .theirs, header, .foot, .note, .sideways, button, a')) return;
    const box = elsewhere(e.target, '.sheet') ?? this.view.dom, r = box.getBoundingClientRect();
    e.preventDefault();
    const col = this.view.dom.querySelector('.lines')?.getBoundingClientRect() ?? r;
    if (!this.el.classList.contains('narrow') && !this.order.length && (e.clientX > col.right + 12 || e.clientX < col.left - 40)) { this.loose(e.clientX, e.clientY); return; }
    const near = this.nearest(e.clientY);
    if (near && e.clientY <= near.dom.getBoundingClientRect().bottom + 4) this.write({ line: near.node.attrs.id, at: e.clientX < col.left ? 0 : near.node.content.size }); else this.write();
  }
  /** The line at a height of the page, or the last one above it. */
  private nearest(y: number, flowing = true): LineView | null {
    let best: LineView | null = null, far = Infinity;
    for (const l of this.lines) { if (flowing && l.isLoose) continue; const r = l.dom.getBoundingClientRect(); if (!r.height) continue; const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (d < far) { far = d; best = l; } }
    return best;
  }
  /** A line put freely beside the others: it belongs to the one it is next to, and goes where that goes. */
  loose(x: number, y: number, more: Record<string, unknown> = {}): void {
    const near = this.nearest(y);
    if (!near) return;
    const at = near.getPos();
    if (at === undefined) return;
    const r = near.dom.getBoundingClientRect(), col = near.dom.parentElement!.getBoundingClientRect(), node = this.view.state.doc.nodeAt(at)!;
    const line = this.blank({ depth: node.attrs.depth + 1, at: { x: Math.round(x - col.left), y: Math.round(y - r.top - 12) }, ...more });
    const tr = this.view.state.tr.insert(at + node.nodeSize, line);
    tr.setSelection(TextSelection.create(tr.doc, at + node.nodeSize + 1));
    this.view.dispatch(tr);
    this.view.focus();
  }

  private pressed(e: MouseEvent): void {
    const chip = elsewhere(e.target, '[data-at]'), t = elsewhere(e.target, '[data-thing]'), line = elsewhere(e.target, '[data-line]')?.dataset.line ?? '', knows = elsewhere(e.target, '.knows'), told = elsewhere(e.target, '.life [data-to]');
    if (knows) { e.preventDefault(); this.flush(); if (knows.dataset.block) this.open(knows.dataset.block); else recall(knows.dataset.knows!, line); return; }
    if (told) { e.preventDefault(); this.host.go(told.dataset.to!, 'beside'); return; }
    if (chip) { e.preventDefault(); player.play(chip.dataset.of!, { at: Number(chip.dataset.at), page: this.place }); return; }
    if (!t || e.defaultPrevented) return;
    const thing = mem.things.get(t.dataset.thing!);
    if (!thing) return;
    if (elsewhere(e.target, '.play') || (thing.kind === 'film' && !cmd(e))) { player.play(thing.id, { page: this.place, frame: t }); return; }
    if (thing.kind === 'picture' && !elsewhere(e.target, '.note')) { this.flush(); writeOn(t, thing, { line })?.at(e.clientX, e.clientY); return; }
    if (['page', 'doc', 'pdf', 'piece'].includes(thing.kind)) this.host.go(`t:${thing.id}`, cmd(e) ? 'beside' : 'here', line);
  }

  // dragging ----------------------------------------------------------------------------------------------------------

  /** What is picked up: a thing, a line by its dot, the lines that are selected. */
  private lift(e: DragEvent): boolean {
    const thing = elsewhere(e.target, '[data-thing]'), grip = elsewhere(e.target, '.grip'), line = elsewhere(e.target, '[data-line]')?.dataset.line, place = elsewhere(e.target, 'a.place');
    const told = elsewhere(e.target, '.life [data-said]');
    this.flush();
    this.from = '';
    if (told) { pickUp(e, { lines: [told.dataset.said!], things: [] }); return true; }
    if (place) { pickUp(e, { lines: [], things: [], place: place.dataset.to }); return true; }
    if (thing && line) {
      const n = this.lineNode(line);
      // The only thing of a line without words is the line: it is moved whole.
      if (n && n.attrs.things.length === 1 && !n.content.size) pickUp(e, { lines: [line], things: [thing.dataset.thing!], alone: true }); else { this.from = line; pickUp(e, { lines: [], things: [thing.dataset.thing!] }); }
      return true;
    }
    if (grip && line) { const all = this.selected(); pickUp(e, { lines: all.length > 1 && all.includes(line) ? all : section(mem, line), things: this.lineNode(line)?.attrs.things ?? [] }); return true; }
    const theirs = elsewhere(e.target, '.theirs'), said = String(getSelection());
    if (theirs && said.trim()) { const t = mem.things.get(this.place.slice(2)); pickUp(e, { lines: [], things: [], words: said, from: { url: t?.url ?? '', title: t?.title ?? '' } }); return true; }
    return false;
  }
  private from = '';
  private lineNode(id: string): PMNode | null { let found: PMNode | null = null; this.view.state.doc.descendants((n) => { if (n.type.name === 'line' && n.attrs.id === id) found = n; return n.type.name !== 'line'; }); return found; }
  /** The lines the selection runs over. */
  selected(): string[] { const { from, to } = this.view.state.selection, out: string[] = []; this.view.state.doc.nodesBetween(from, to, (n) => { if (n.type.name === 'line') out.push(n.attrs.id); return n.type.name !== 'line'; }); return out; }

  /** Where it would land: into a row of pictures, before or after a line, under it when held to the right, or beside the page. */
  private land(e: DragEvent): { how: 'row'; line: LineView; i: number; mark: number[] } | { how: 'line'; line: LineView; after: boolean; depth: number; mark: number[] } | { how: 'loose'; mark: number[] } | null {
    const near = this.nearest(e.clientY);
    if (!near) return null;
    const col = near.dom.parentElement!.getBoundingClientRect(), r = near.dom.getBoundingClientRect();
    if (!this.el.classList.contains('narrow') && !this.order.length && e.clientX > col.right + 30) return { how: 'loose', mark: [e.clientX, e.clientY, 160, 2] };
    // Among the pictures of a line: between two of them, or after the last, where there is still room beside it.
    const shown = [...near.dom.querySelectorAll<HTMLElement>('.seen > [data-thing]')], over = shown.findIndex((x, i) => { const b = x.getBoundingClientRect(), end = shown[i + 1]?.getBoundingClientRect().top !== b.top; return e.clientX >= b.left - 4 && (e.clientX <= b.right + 4 || (end && e.clientX <= col.right)) && e.clientY >= b.top + 14 && e.clientY <= b.bottom - 14; });
    if (over >= 0) { const b = shown[over].getBoundingClientRect(), left = e.clientX < b.left + b.width / 2; return { how: 'row', line: near, i: over + (left ? 0 : 1), mark: [left ? b.left - 5 : b.right + 2, b.top, 3, b.height] }; }
    const after = e.clientY > r.top + r.height / 2, own = near.node.attrs.depth as number, depth = after ? clamp(Math.round((e.clientX - col.left - 30) / UNIT), 0, own + 1) : own;
    return { how: 'line', line: near, after, depth, mark: [col.left + depth * UNIT, after ? r.bottom + 1 : r.top - 2, col.width - depth * UNIT, 3] };
  }
  private over(e: DragEvent): boolean {
    if (!comes(e.dataTransfer)) return false;
    e.preventDefault();
    const at = this.land(e), c = carrying();
    e.dataTransfer!.dropEffect = c && this.way(e, c, at) === 'move' ? 'move' : 'copy';
    if (at) showMark(...at.mark as [number, number, number, number]);
    return true;
  }
  private drop(e: DragEvent): boolean {
    e.preventDefault();
    clearMarks();
    const at = this.land(e), x = e.clientX, y = e.clientY, had = carrying(), way = had ? this.way(e, had, at) : 'also', from = way === 'move' ? this.from : '';
    this.from = '';
    if (!at) return true;
    void received(e.dataTransfer!).then((c) => { this.flush(); if (at.how === 'loose') this.dropLoose(c, x, y, way); else this.put(c, at.line.node.attrs.id, at, from, way); });
    return true;
  }
  /** On its own page a thing is moved; let go on another, it stands there as well. */
  private way(e: DragEvent, c: Carry, at: { how: string; line?: LineView } | null): Way {
    const near = at?.line ?? this.nearest(e.clientY), to = near ? mem.lines.get(near.node.attrs.id)?.page ?? this.pageOf(near.node.attrs.id) : '';
    return wayOf(e, (c.lines[0] ?? this.from) && mem.lines.get(c.lines[0] ?? this.from)?.page, to);
  }
  private dropLoose(c: Carry, x: number, y: number, way: Way): void {
    const near = this.nearest(y);
    if (!near) return;
    const col = near.dom.parentElement!.getBoundingClientRect(), spot = { x: Math.round(x - col.left), y: Math.round(y - near.dom.getBoundingClientRect().top - 12) }, over = near.node.attrs.id as string;
    this.settle(over);
    const page = mem.lines.get(over)?.page ?? this.sheets.at(-1)!, base = { page, up: mem.lines.has(over) ? over : '', at: spot };
    const pos = between(mem.lastPos(page, base.up), null);
    if (c.lines.length && way === 'move') mem.change([['line', c.lines[0], { ...base, pos }]]);
    else if (c.lines.length && !c.alone) { const { ops, made } = also(mem, c.lines.slice(0, 1), { page, up: base.up }); mem.change([...ops, ['line', made[0], { at: spot }]]); }
    else mem.change([['line', newId(), { ...base, pos, things: c.things, words: c.words ? wordsIn(schema.nodes.line.create(null, schema.text(c.words))) : '', made: Date.now() }]]);
  }
  /** An empty line that something is dropped on has to be in memory before anything can stand beside it. */
  private settle(id: string): void { const n = this.lineNode(id); if (n && !mem.lines.has(id)) { const page = this.pageOf(id); mem.change([['line', id, { page, up: '', pos: between(mem.lastPos(page), null), made: Date.now() }]], { keep: false, by: this.by }); } }
  private pageOf(id: string): string { let page = this.sheets.at(-1)!; this.view.state.doc.forEach((s) => s.forEach((n) => { if (n.attrs.id === id) page = s.attrs.page; })); return page; }

  /** Put what was carried by a line: in its row of pictures, or before, after or under it. */
  put(c: Carry, line: string, at: { how: 'row'; i: number } | { how: 'line'; after: boolean; depth: number }, from = '', way: Way = 'move'): void {
    const ops: Op[] = [], target = this.lineNode(line);
    if (!target) return;
    let things = [...c.things];
    if (c.place && !c.lines.length) { this.insertLine(target, at, schema.nodes.line.create({ id: newId(), made: Date.now() }, schema.nodes.place.create({ to: c.place }))); return; }
    if (c.words && !things.length && !c.lines.length) {
      if (c.from?.url) { void fetch('/api/piece', { method: 'POST', body: JSON.stringify({ words: c.words, from: c.from }) }).then((r) => r.json()).then(({ id }) => this.put({ lines: [], things: [id] }, line, at, '', 'also')); return; }
      for (const p of fromText(c.words).reverse()) this.insertLine(target, at, this.nodeOf(p));
      return;
    }
    if (at.how === 'row') {
      const had = target.attrs.things as string[], i = at.i - had.slice(0, at.i).filter((t) => things.includes(t)).length, rest = had.filter((t) => !things.includes(t));
      if (!mem.lines.has(line)) this.settle(line);
      ops.push(...changed(mem, line, { things: [...rest.slice(0, i), ...things, ...rest.slice(i)] }));
      if (way === 'move') for (const id of c.lines) if (id !== line) { const l = mem.line(id); if (l && !l.words) ops.push(['line', id, { gone: Date.now() }]); }
      if (from && from !== line) ops.push(...changed(mem, from, { things: (mem.line(from)?.things ?? []).filter((t) => !things.includes(t)) }));
      mem.change(ops);
      return;
    }
    if (c.lines.length && !(c.alone && way === 'also')) { this.move(c.lines, line, at.after, at.depth, way); return; }
    if (from) { const l = mem.line(from); if (l) { things = things.filter((t) => l.things.includes(t)); mem.change(changed(mem, from, { things: l.things.filter((t) => !things.includes(t)) })); } }
    // A line with nothing on it takes the things itself.
    if (bare(target) && !target.attrs.at) { this.settle(line); mem.change(changed(mem, line, { things })); } else this.insertLine(target, at, schema.nodes.line.create({ id: newId(), things: c.things, made: Date.now() }));
  }
  private insertLine(target: PMNode, at: { how: 'row' } | { how: 'line'; after: boolean; depth: number }, n: PMNode): void {
    let pos = -1;
    this.view.state.doc.descendants((x, p) => { if (x === target || (x.type.name === 'line' && x.attrs.id === target.attrs.id)) pos = p; return x.type.name !== 'line'; });
    if (pos < 0) return;
    const tr = this.view.state.tr, after = at.how === 'row' || at.after, node = schema.nodes.line.create({ ...n.attrs, depth: at.how === 'line' ? at.depth : target.attrs.depth }, n.content);
    if (bare(target) && !mem.lines.has(target.attrs.id)) tr.replaceWith(pos, pos + target.nodeSize, node); else tr.insert(after ? pos + this.view.state.doc.nodeAt(pos)!.nodeSize : pos, node);
    this.view.dispatch(tr);
    this.flush();
  }
  /** Move lines, with what is under them, to stand by another. */
  private move(ids: string[], to: string, after: boolean, depth: number, way: Way = 'move'): void {
    const { doc } = this.view.state, page = mem.lines.get(to)?.page ?? this.pageOf(to), target = this.lineNode(to)!;
    if (way === 'also' || ids.some((id) => mem.lines.get(id)?.page !== page) || !ids.every((id) => this.stands(id))) {
      // The empty line at the end of a page is only a place to write: what is let go there is the last thing on it.
      const where = !mem.lines.has(to) && bare(target) ? { page } : by(mem, mem.lines.has(to) ? to : (this.settle(to), to), after, depth);
      mem.change(way === 'also' ? also(mem, ids, where).ops : moved(mem, ids, where));
      return;
    }
    const found: { node: PMNode; at: number; depth: number }[] = [];
    let take = -1, top = 0;
    doc.descendants((n, at) => {
      if (n.type.name !== 'line') return true;
      if (ids.includes(n.attrs.id) && take < 0) { take = n.attrs.depth; top = n.attrs.depth; } else if (take >= 0 && n.attrs.depth <= take) { take = ids.includes(n.attrs.id) ? n.attrs.depth : -1; if (take >= 0) top = take; }
      if (take >= 0) found.push({ node: n, at, depth: n.attrs.depth - top });
      return false;
    });
    if (found.some((f) => f.node.attrs.id === to)) return;
    const tr = this.view.state.tr;
    for (const f of [...found].reverse()) tr.delete(f.at, f.at + f.node.nodeSize);
    let pos = -1;
    tr.doc.descendants((n, at) => { if (n.type.name === 'line' && n.attrs.id === to) pos = after ? at + n.nodeSize : at; return n.type.name !== 'line'; });
    if (pos < 0) return;
    tr.insert(pos, found.map((f) => schema.nodes.line.create({ ...f.node.attrs, depth: depth + f.depth, at: f.node.attrs.at?.x !== undefined ? null : f.node.attrs.at }, f.node.content)));
    this.view.dispatch(tr);
    this.flush();
  }

  // putting in --------------------------------------------------------------------------------------------------------

  private nodeOf(p: Piece): PMNode { return schema.nodes.line.create({ id: newId(), look: p.look, depth: p.depth, done: p.done ?? false, things: p.things ?? [], made: Date.now() }, inlineOf(p.words)); }

  /** Paste: an address or a picture is the thing itself; words from a page remember the page; the rest is lines. */
  private paste(e: ClipboardEvent): boolean {
    const dt = e.clipboardData!;
    const g = given(dt), { state } = this.view, own = ours(g.html), code = codeIn(dt, g.html, g.text);
    e.preventDefault();
    this.flush();
    if (own) {
      const words = own.quote?.words ?? '';
      if (words.split(/\s+/).length > 3 && state.selection.$head.parent.attrs.look !== 'code' && state.selection.empty) void askPiece({ words, from: { of: own.quote!.of } }).then((id) => this.addThings([id])); else this.putBack(own);
      return true;
    }
    if (state.selection.$head.parent.attrs.look === 'code') { this.view.dispatch(state.tr.insertText(g.text)); return true; }
    if (g.files.length || g.image || g.url) {
      if (g.url && !g.files.length && !state.selection.empty) { this.view.dispatch(state.tr.addMark(state.selection.from, state.selection.to, schema.marks.link.create({ href: g.url }))); return true; }
      void this.shellFrom(g).then((x) => takeIn(x)).then((c) => this.addThings(c.things), (err: Error) => { this.view.dispatch(this.view.state.tr.insertText(g.url || g.text)); console.warn(err.message); });
      return true;
    }
    const pieces: Piece[] = code !== null ? [{ words: typed(g.text.replace(/\n$/, '')), look: 'code', depth: 0 }] : g.html && /<(p|li|h\d|br|div|pre|table)[\s>]/i.test(g.html) ? fromHtml(g.html) : fromText(g.text);
    void (shell?.copiedFrom() ?? Promise.resolve(null)).then(async (from) => {
      if (from?.url && g.html && squash(g.text).length > 12) this.addThings([await askPiece({ words: code === null ? g.text.trim() : g.text.replace(/\s+$/, ''), from, ...(code === null ? {} : { code }) })]);
      else this.addPieces(pieces);
    });
    return true;
  }
  private async shellFrom<T extends { url: string; image: string; files: File[] }>(g: T): Promise<T> { const from = g.image || g.files.length ? await shell?.copiedFrom() : null; return from?.url ? { ...g, url: from.url } : g; }

  addThings(things: string[]): void {
    const { $head } = this.view.state.selection, n = $head.parent, at = $head.before();
    if (n.type.name !== 'line' || !things.length) return;
    const tr = this.view.state.tr;
    if (!n.content.size) {
      tr.setNodeMarkup(at, null, { ...n.attrs, things: [...n.attrs.things, ...things] });
      // The pencil goes on to the next line, ready.
      const end = at + n.nodeSize, next = tr.doc.nodeAt(end);
      if (!next || next.type.name !== 'line' || !bare(next)) tr.insert(end, this.blank({ depth: n.attrs.depth }));
      tr.setSelection(TextSelection.create(tr.doc, end + 1));
    } else {
      const end = at + n.nodeSize;
      tr.insert(end, [schema.nodes.line.create({ id: newId(), things, depth: n.attrs.depth, made: Date.now() }), this.blank({ depth: n.attrs.depth })]);
      tr.setSelection(TextSelection.create(tr.doc, end + 3));
    }
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
  }
  private addPieces(pieces: Piece[]): void {
    if (!pieces.length) return;
    const { state } = this.view, { $from, from, to } = state.selection, n = $from.parent, tr = state.tr;
    const first = inlineOf(pieces[0].words);
    if (pieces.length === 1 && !pieces[0].things?.length && !pieces[0].look) { this.view.dispatch(tr.replaceWith(from, to, first).scrollIntoView()); return; }
    const at = $from.before(), end = at + n.nodeSize, nodes = pieces.map((p) => { const x = this.nodeOf(p); return schema.nodes.line.create({ ...x.attrs, depth: x.attrs.depth + n.attrs.depth }, x.content); });
    if (bare(n)) tr.replaceWith(at, end, nodes); else tr.insert(end, nodes);
    tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(end) - 1), -1));
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
    for (const p of pieces) if (p.pictures?.length) void Promise.all(p.pictures.map((u) => takeUrl(u, { kind: 'picture' }).catch(() => ''))).then((ids) => this.addThings(ids.filter(Boolean)));
  }

  // leaving -----------------------------------------------------------------------------------------------------------

  /** Copy, or cut: lines as what they are. With nothing selected, the thing under the pointer, or the line the pencil is on. */
  copied(e: ClipboardEvent, cut = false): boolean {
    const said = getSelection(), theirs = elsewhere(said?.anchorNode?.parentElement ?? null, '.theirs'), over = this.el.querySelector<HTMLElement>('[data-thing]:hover');
    if (theirs && !said!.isCollapsed) { e.preventDefault(); give(e.clipboardData!, read(said!.getRangeAt(0), this.place.slice(2))); return true; }
    this.flush();
    if (this.view.state.selection.empty && over && !cut) { const t = mem.things.get(over.dataset.thing!); if (t) { e.preventDefault(); void copyThing(t, elsewhere(over, '[data-line]')?.dataset.line); return true; } }
    const own = this.taken();
    if (!own) return false;
    e.preventDefault();
    give(e.clipboardData!, cut ? { ...own, cut } : own);
    if (cut) this.takeOut();
    return true;
  }
  /** What is selected: some words of a line, or lines, each with its name when all of it is. */
  private taken(): Ours | null {
    const { selection: s, doc } = this.view.state, all: { n: PMNode; at: number }[] = [];
    if (s.empty) { const n = s.$head.parent; if (n.type.name !== 'line' || bare(n)) return null; const on = leavesOf(this.pageOf(n.attrs.id)), i = on.findIndex((l) => l.id === n.attrs.id); let j = i + 1; while (i >= 0 && j < on.length && on[j].depth > on[i].depth) j++; return i < 0 ? null : { lines: on.slice(i, j).map((l) => ({ ...l, depth: l.depth - on[i].depth })) }; }
    doc.nodesBetween(s.from, s.to, (n, at) => { if (n.type.name === 'line') all.push({ n, at }); return n.type.name !== 'line'; });
    const lines = all.flatMap(({ n, at }): Leaf[] => {
      const from = Math.max(0, s.from - at - 1), to = Math.min(n.content.size, s.to - at - 1), whole = from === 0 && to === n.content.size, { id, look, depth, done, things, at: spot } = n.attrs;
      if (all.length === 1 && !(whole && (/^h/.test(look) || !n.content.size))) return [{ words: wordsIn(n.cut(from, to)), look: look === 'code' ? 'code' : '', depth: 0, things: [] }];
      return bare(n) ? [] : [{ ...(whole ? { id } : {}), words: wordsIn(n.cut(from, to)), look, depth, done, things: from === 0 ? things : [], at: spot }];
    });
    if (!lines.length) return null;
    const least = Math.min(...lines.map((l) => l.depth));
    return { lines: lines.map((l) => ({ ...l, depth: l.depth - least })), ...(all.length === 1 && !lines[0].id ? { inline: true } : {}) };
  }
  /** What was cut goes from the page: whole lines with their names, so that they are the same ones where they are put. */
  private takeOut(): void {
    const { state } = this.view, { selection: s, doc } = state, tr = state.tr, all: { n: PMNode; at: number; whole: boolean }[] = [];
    if (s.empty) { const id = s.$head.parent.attrs.id as string, ids = new Set([id, ...mem.under(id)]); doc.descendants((n, at) => { if (n.type.name === 'line' && ids.has(n.attrs.id)) all.push({ n, at, whole: true }); return n.type.name !== 'line'; }); }
    else doc.nodesBetween(s.from, s.to, (n, at) => { if (n.type.name === 'line') all.push({ n, at, whole: s.from <= at + 1 && s.to > at + n.content.size }); return n.type.name !== 'line'; });
    if (all.length === 1 && !s.empty && !/^h/.test(all[0].n.attrs.look)) { this.view.dispatch(tr.deleteSelection().scrollIntoView()); return; }
    for (const { n, at, whole } of [...all].reverse()) if (whole) { const $at = tr.doc.resolve(at); if ($at.parent.childCount === 1) tr.replaceWith(at, at + n.nodeSize, this.blank()); else tr.delete(at, at + n.nodeSize); } else tr.delete(Math.max(at + 1, s.from), Math.min(at + 1 + n.content.size, s.to));
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(all[0].at + 1, tr.doc.content.size - 2))));
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
  }
  /** Lines of ours that were copied: what was cut comes back as itself, what was copied stands here as well. */
  private putBack(o: Ours): void {
    const { state } = this.view, { $from, from, to } = state.selection, n = $from.parent, code = n.attrs.look === 'code', first = o.lines[0];
    if (!first) return;
    if (o.inline || code) {
      const text = o.lines.map((l) => inlineOf(l.words)), plain = (): string => text.map((f) => f.textBetween(0, f.size, '', (x) => placeName(x.attrs.to))).join('\n');
      if (code) { this.view.dispatch(state.tr.insertText(plain()).scrollIntoView()); return; }
      if (first.look !== 'code') { this.view.dispatch(state.tr.replaceWith(from, to, text[0]).scrollIntoView()); return; }
      if (!plain().includes('\n')) { this.view.dispatch(state.tr.insertText(plain()).scrollIntoView()); return; }
    }
    const same: Op[] = [], nodes = o.lines.map((l) => {
      const had = l.id ? mem.lines.get(l.id) : undefined, back = !!o.cut && !!had?.gone, id = back ? l.id! : newId();
      if (had && !back && !had.gone) same.push(['line', id, { same: mem.says(had.id) }]);
      return schema.nodes.line.create({ id, look: l.look, depth: l.depth + n.attrs.depth, done: !!l.done, fold: back ? had!.fold : false, things: l.things.filter((t) => mem.things.has(t)), at: l.at?.x !== undefined ? l.at : back || l.at?.t !== undefined ? l.at : null, made: back ? had!.made : Date.now() }, inlineOf(l.words));
    });
    this.putLines(nodes);
    if (same.length) mem.change(same, { keep: false });
  }
  /** Lines put in where the pencil is: in place of an empty one, or after the one it is on. */
  private putLines(nodes: PMNode[]): void {
    const { state } = this.view, { $from } = state.selection, n = $from.parent, at = $from.before(), end = at + n.nodeSize, tr = state.tr;
    if (n.type.name !== 'line' || !nodes.length) return;
    if (bare(n)) tr.replaceWith(at, end, nodes); else tr.insert(end, nodes);
    const last = tr.mapping.map(end), next = tr.doc.nodeAt(last), full = nodes.at(-1)!;
    // After a picture the pencil goes on to an empty line, ready; after words it stands at their end.
    if (!full.content.size) { if (!next || next.type.name !== 'line' || !bare(next)) tr.insert(last, this.blank({ depth: full.attrs.depth })); tr.setSelection(TextSelection.create(tr.doc, last + 1)); } else tr.setSelection(TextSelection.near(tr.doc.resolve(last - 1), -1));
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
  }

  // keys --------------------------------------------------------------------------------------------------------------

  private plugins(): Plugin[] {
    const line = (f: (n: PMNode, at: number, tr: Transaction) => Transaction | null): Command => (state, go) => {
      const { $from, $to } = state.selection, tr = state.tr;
      let any = false;
      state.doc.nodesBetween($from.pos, $to.pos, (n, at) => { if (n.type.name === 'line') { any = f(n, tr.mapping.map(at), tr) !== null || any; return false; } return true; });
      if (any && go) go(tr.scrollIntoView());
      return any;
    };
    const set = (tr: Transaction, n: PMNode, at: number, attrs: Record<string, unknown>): Transaction => tr.setNodeMarkup(at, null, { ...n.attrs, ...attrs });
    const look = (to: string): Command => line((n, at, tr) => set(tr, n, at, { look: n.attrs.look === to ? '' : to }));
    const depth = (by: number): Command => (state, go) => {
      const { $from, $to } = state.selection;
      if ($from.parent.type.name !== 'line') return false;
      const sheet = $from.node(1), a = $from.index(1), b = $to.sharedDepth($from.pos) ? $to.index(1) : a, tr = state.tr, over = a ? sheet.child(a - 1) : null, own = sheet.child(a).attrs.depth as number;
      if (by > 0 && (!over || over.type.name !== 'line' || own > over.attrs.depth)) return true;
      let at = $from.before(2);
      for (let i = a; i < sheet.childCount; i++) {
        const n = sheet.child(i);
        if (n.type.name !== 'line' || (i > b && n.attrs.depth <= own)) break;
        if (n.attrs.depth + by >= 0) set(tr, n, at, { depth: n.attrs.depth + by, at: n.attrs.at?.x !== undefined ? null : n.attrs.at });
        at += n.nodeSize;
      }
      if (go) go(tr);
      return true;
    };
    const enter: Command = (state, go) => {
      const { $from, $to } = state.selection, n = $from.parent;
      if (n.type.name !== 'line') return false;
      const at = $from.before();
      if (n.attrs.look === 'code') { go?.(state.tr.insertText(`\n${/^ */.exec(n.textBetween(0, $from.parentOffset).split('\n').at(-1)!)![0]}`)); return true; }
      // Enter on an empty point of a list ends the list.
      if (!n.content.size && !n.attrs.things.length && (n.attrs.look || n.attrs.depth)) { go?.(set(state.tr, n, at, n.attrs.look ? { look: '' } : { depth: n.attrs.depth - 1 })); return true; }
      const tr = state.tr.delete($from.pos, $to.pos), pos = tr.mapping.map($from.pos), next = { ...n.attrs, id: newId(), things: [], done: false, fold: false, at: n.attrs.at?.x !== undefined ? n.attrs.at : null, made: Date.now(), look: /^h/.test(n.attrs.look) ? '' : n.attrs.look };
      if (n.attrs.at?.x !== undefined) { go?.(tr.insertText('\n')); return true; }
      if ($from.parentOffset === 0 && n.content.size) { tr.insert(at, schema.nodes.line.create({ ...next, look: n.attrs.look })); } else tr.split(pos, 1, [{ type: schema.nodes.line, attrs: next }]);
      go?.(tr.scrollIntoView());
      return true;
    };
    const back: Command = (state, go) => {
      const { $from, empty } = state.selection, n = $from.parent;
      if (!empty || $from.parentOffset || n.type.name !== 'line') return false;
      const at = $from.before();
      if (n.attrs.look) { go?.(set(state.tr, n, at, { look: '' })); return true; }
      if (n.attrs.things.length && !n.content.size) { go?.(set(state.tr, n, at, { things: n.attrs.things.slice(0, -1) })); return true; }
      if (n.attrs.depth && n.attrs.at?.x === undefined) return depth(-1)(state, go);
      const before = state.doc.resolve(at).nodeBefore;
      if (!before || before.type.name !== 'line') return true;
      // Joined to a line that holds a picture, the words become its caption; an empty line just goes.
      if (bare(before) || !n.content.size) { const tr = bare(before) && n.content.size ? state.tr.delete(at - before.nodeSize, at) : state.tr.delete(at, at + n.nodeSize); if (!n.content.size) tr.setSelection(TextSelection.near(tr.doc.resolve(at - 1), -1)); go?.(tr.scrollIntoView()); return true; }
      go?.(state.tr.join(at).scrollIntoView());
      return true;
    };
    const shift = (by: 1 | -1): Command => () => {
      this.flush();
      const ids = this.selected(), all: LineAt[] = [];
      this.view.state.doc.descendants((n) => { if (n.type.name === 'line') all.push({ id: n.attrs.id, depth: n.attrs.depth }); return n.type.name !== 'line'; });
      const i = all.findIndex((l) => l.id === ids[0]), d = all[i]?.depth;
      let j = i + 1;
      while (j < all.length && (ids.includes(all[j].id) || all[j].depth > d)) j++;
      const to = by < 0 ? all.slice(0, i).reverse().find((l) => l.depth <= d) : all[j];
      if (!to) return true;
      const caret = this.caret();
      if (by < 0) this.move([ids[0]], to.id, false, d); else { let k = j; while (k + 1 < all.length && all[k + 1].depth > d) k++; this.move([ids[0]], all[k].id, true, d); }
      if (caret) this.write(caret);
      return true;
    };
    const mark = (k: 'b' | 'i' | 's' | 'm' | 'c'): Command => toggleMark(schema.marks[k]);
    const signs: InputRule[] = [
      ...([[/^# $/, 'h1'], [/^## $/, 'h2'], [/^### $/, 'h3'], [/^[-*•] $/, 'li'], [/^\[ ?\] $/, 'todo'], [/^``` $/, 'code']] as const).map(([re, to]) => new InputRule(re, (state, _m, from, to2) => { const $f = state.doc.resolve(from), n = $f.parent; return n.type.name === 'line' && !n.attrs.look ? state.tr.delete(from, to2).setNodeMarkup($f.before(), null, { ...n.attrs, look: to }) : null; })),
      new InputRule(/^---$/, (state, _m, from, to) => { const $f = state.doc.resolve(from), at = $f.before(), tr = state.tr.delete(from, to).setNodeMarkup(at, null, { ...$f.parent.attrs, look: 'hr' }); return tr.insert(at + 2, this.blank()).setSelection(TextSelection.create(tr.doc, at + 3)); }),
      ...([[/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'b'], [/(?<![\w_])_([^_\s](?:[^_]*[^_\s])?)_$/, 'i'], [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, 's'], [/==([^=\s](?:[^=]*[^=\s])?)==$/, 'm'], [/`([^`]+)`$/, 'c']] as const).map(([re, k]) => new InputRule(re, (state, m, from, to) => state.tr.replaceWith(from, to, schema.text(m[1], [...(state.doc.resolve(from).marks() as Mark[]), schema.marks[k].create()])).removeStoredMark(schema.marks[k]), { inCodeMark: false })),
      // "#" or "[[" names a library, a line, a day: what is kept under that name is offered as it is typed.
      new InputRule(/(?:^|\s)(?:#|\[\[)$/, (state, _m, _f, to) => { setTimeout(() => this.name(to), 0); return state.tr.insertText(state.doc.textBetween(to - 1, to, '', ' ') === '[' ? '[' : '#', to); }),
    ];
    return [
      inputRules({ rules: signs }),
      keymap({
        Enter: enter, 'Shift-Enter': (s, go) => { go?.(s.tr.insertText('\n')); return true; }, Backspace: back,
        Tab: depth(1), 'Shift-Tab': depth(-1), 'Alt-ArrowUp': shift(-1), 'Alt-ArrowDown': shift(1),
        'Mod-b': mark('b'), 'Mod-i': mark('i'), 'Mod-e': mark('c'), 'Mod-Shift-x': mark('s'), 'Mod-Shift-h': mark('m'),
        'Mod-Enter': line((n, at, tr) => (n.attrs.look === 'todo' ? set(tr, n, at, { done: !n.attrs.done }) : null)),
        'Mod-Alt-1': look('h1'), 'Mod-Alt-2': look('h2'), 'Mod-Alt-3': look('h3'), 'Mod-.': line((n, at, tr) => set(tr, n, at, { fold: !n.attrs.fold })),
        'Mod-l': (s) => { const n = s.selection.$head.parent, said = s.selection.empty ? n.textContent : s.doc.textBetween(s.selection.from, s.selection.to, ' '); if (said.trim()) this.host.lookUp?.(squash(said), n.attrs.id); return true; },
        ArrowDown: (s) => this.aside(s, 1), ArrowUp: (s) => this.aside(s, -1),
      }),
      keymap({ ...baseKeymap, Enter: chainCommands(enter, baseKeymap.Enter) }),
      this.names(), this.shown(),
    ];
  }
  /** Up and down go from line to line of the page, not into what stands beside it. */
  private aside(_s: EditorState, _by: number): boolean { return false; }

  /** Every line has a name of its own: one that was split or pasted gets a new one. */
  private names(): Plugin {
    return new Plugin({
      appendTransaction: (trs, _old, state) => {
        if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta('memory'))) return null;
        const seen = new Set<string>();
        let tr: Transaction | null = null;
        state.doc.descendants((n, at) => { if (n.type.name !== 'line') return true; if (!n.attrs.id || seen.has(n.attrs.id)) (tr ??= state.tr).setNodeMarkup(at, null, { ...n.attrs, id: newId(), made: Date.now() }); seen.add(n.attrs.id); return false; });
        return tr;
      },
    });
  }
  /** Which line the pencil is on, and what is folded away under another. */
  private shown(): Plugin {
    return new Plugin({
      props: {
        decorations: (state) => {
          const out: Decoration[] = [], here = state.selection.$head.depth >= 2 ? state.selection.$head.before(2) : -1;
          state.doc.forEach((sheet, off) => {
            let shut = Infinity, block = '', from = 0, waits = 0, old = false;
            const number = (): void => { if (waits) { const n = waits, key = block, on = this.opened.has(key) || this.entire; if (!this.entire) out.push(Decoration.widget(from, () => h('button.knows', { class: `knows${on ? ' on' : ''}`, contenteditable: 'false', 'data-block': key, title: on ? 'Put away what was written here before' : 'Show what was written here before' }, n), { key: `${key} ${n} ${on}`, side: -1, ignoreSelection: true })); } };
            sheet.forEach((n, at) => {
              const pos = off + 1 + at;
              if (n.type.name !== 'line') { number(); block = n.attrs.key; from = pos + n.nodeSize; waits = 0; shut = Infinity; old = false; return; }
              if (!n.attrs.depth) { old = this.old(n) && !bare(n); if (old) waits++; }
              if (n.attrs.depth <= shut) shut = Infinity;
              if (shut < Infinity || (old && !this.entire && !this.opened.has(block))) out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'away' })); else { if (n.attrs.fold) shut = n.attrs.depth; if (old) out.push(Decoration.node(pos, pos + n.nodeSize, n.attrs.depth ? { class: 'old' } : { class: 'old', 'data-when': dayName(dayOf(n.attrs.made)) })); }
              if (pos === here) out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'here' }));
            });
            number();
          });
          return DecorationSet.create(state.doc, out);
        },
      },
    });
  }

  /** "#li…": what goes by that name, offered beside the caret; the one chosen stands in its place. */
  private name(from: number): void {
    if (!this.host.pick) return;
    const start = from - (this.view.state.doc.textBetween(Math.max(0, from - 1), from, '', ' ') === '[' ? 1 : 0), box = this.view.coordsAtPos(Math.min(from + 1, this.view.state.doc.content.size));
    this.host.pick(this, '', new DOMRect(box.left, box.top, 1, box.bottom - box.top), (to) => {
      this.view.focus();
      if (!to) return;
      const head = this.view.state.selection.head;
      this.view.dispatch(this.view.state.tr.replaceWith(start, head, [schema.nodes.place.create({ to }), schema.text(' ')]));
    });
  }
  /** What has been typed since the sign, for the list of names to narrow by. */
  sinceSign(): string | null { const { $head } = this.view.state.selection, m = /(?:#|\[\[)([^#[\]\n]{0,60})$/.exec($head.parent.textBetween(0, $head.parentOffset, '', ' ')); return m ? m[1] : null; }
  forget(l: LineView): void { this.lines.delete(l); }

  // the foot ----------------------------------------------------------------------------------------------------------

  private citing = 0;
  private cited = false;
  /** What an outline rests on, at its foot: how many sources, and asked, which; each then has its number where it is used. */
  cite(): void {
    if (this.place[0] !== 'l') return;
    clearTimeout(this.citing);
    this.citing = window.setTimeout(() => {
      const foot = this.view.dom.querySelector<HTMLElement>('.sheet > .foot'), l = sources(this.place), n = l.sources.length, first = new Map([...l.of].reverse().map(([id, r]) => [r.source.n, id]));
      if (!foot) return;
      this.el.classList.toggle('cited', this.cited && n > 0);
      for (const el of this.view.dom.querySelectorAll<HTMLElement>('.row [data-thing]')) { const r = l.of.get(el.dataset.thing!); if (r) el.dataset.n = String(r.source.n); else delete el.dataset.n; }
      foot.replaceChildren(...(n ? [h('button', { 'aria-expanded': String(this.cited), onclick: () => { this.cited = !this.cited; this.cite(); } }, ink(`${n} source${n > 1 ? 's' : ''}`)), ...(this.cited ? [h('ol', null, l.sources.map((s) => { const p = sourceParts(s), id = first.get(s.n)!, of = mem.things.get(id)?.of || id; return h('li', { 'data-thing': of, draggable: 'true', title: s.url || undefined }, ink([p.by, p.title, p.more].filter(Boolean).join(', '))); }))] : [])] : []));
    }, 200);
  }
}
interface LineAt { id: string; depth: number }

/** Nothing on it: only a place to write. A line that marks words of a document has those. */
const bare = (n: PMNode): boolean => n.type.name === 'line' && !n.content.size && !n.attrs.things.length && n.attrs.look !== 'hr' && n.attrs.at?.w !== 1;
function find(doc: PMNode, at: Caret): number | null {
  let pos: number | null = null;
  doc.descendants((n, p) => { if (n.type.name === 'line' && n.attrs.id === at.line) pos = p + 1 + Math.min(at.at, n.content.size); return n.type.name !== 'line' && pos === null; });
  return pos;
}
const around = (text: string, words: string): Pick<Spot, 'before' | 'after'> => { const i = text.indexOf(squash(words)); return i < 0 ? {} : { before: text.slice(Math.max(0, i - 40), i), after: text.slice(i + words.length, i + words.length + 40) }; };
/** Words in an element, as a range, whatever the spaces and tags between them. */
export function wordsRange(el: HTMLElement, words: string): Range | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), at: [Text, number][] = [];
  let text = '';
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (let i = 0; i < n.length; i++) { const c = n.data[i]; if (/\s/.test(c)) { if (text && !text.endsWith(' ')) { text += ' '; at.push([n, i]); } } else { text += c; at.push([n, i]); } }
  const want = squash(words), i = text.indexOf(want);
  if (i < 0) return null;
  const r = document.createRange(), [a, ao] = at[i], [b, bo] = at[i + want.length - 1];
  r.setStart(a, ao); r.setEnd(b, bo + 1);
  return r;
}

// how each is drawn ---------------------------------------------------------------------------------------------------

class SheetView implements NodeView {
  dom: HTMLElement; contentDOM: HTMLElement;
  constructor(n: PMNode, page: Page) {
    const at = n.attrs.page as string, day = at.startsWith('d:') ? at.slice(2) : '', lib = at.startsWith('l:') ? mem.libraries.get(at.slice(2)) : undefined;
    this.contentDOM = h('div.lines');
    let head: HTMLElement | null = null;
    if (day) head = h('header', { contenteditable: 'false' }, h('button.date', { 'data-day': day, draggable: true, ondragstart: (e: DragEvent) => { e.stopPropagation(); pickUp(e, { lines: [], things: [], place: at }); } }, ink(dayName(day))), day === dayOf(Date.now()) ? null : h('span', null, ink(ago(dateOf(day).getTime()))));
    if (lib) {
      const name = h('h1', { contenteditable: 'plaintext-only', spellcheck: false, onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); page.write(); } }, onblur: () => { const to = squash(name.textContent ?? ''); if (to && to !== lib.name) mem.change([['place', lib.id, { name: to }]]); else name.textContent = lib.name; } }, lib.name);
      head = h('header.library', { contenteditable: 'false', style: { '--h': String(hueOf(lib)) } }, name);
    }
    this.dom = h('section.sheet', { 'data-page': at }, head, this.contentDOM);
    if (lib) { this.foot = h('footer.foot', { contenteditable: 'false' }); this.dom.append(this.foot); page.cite(); }
  }
  foot: HTMLElement | null = null;
  stopEvent(e: Event): boolean { return !this.contentDOM.contains(e.target as Node) && !/^drag|^drop/.test(e.type); }
  ignoreMutation(m: ViewMutationRecord): boolean { return !this.contentDOM.contains(m.target); }
}

export class LineView implements NodeView {
  dom: HTMLElement; contentDOM: HTMLElement; node: PMNode;
  readonly getPos: () => number | undefined;
  private row: HTMLElement; private chip: HTMLElement | null = null;
  private page: Page;
  constructor(node: PMNode, _view: EditorView, getPos: () => number | undefined, page: Page) {
    this.node = node; this.getPos = getPos; this.page = page;
    this.contentDOM = h('div.words');
    this.row = h('div.row', { contenteditable: 'false' });
    this.dom = h('div.line', null, h('span.grip', { contenteditable: 'false', draggable: true, tabindex: '-1', onmousedown: (e: Event) => e.stopPropagation(), onclick: () => this.gripped() }), this.row, this.contentDOM);
    this.look();
  }
  get isLoose(): boolean { return this.node.attrs.at?.x !== undefined; }
  update(node: PMNode): boolean { if (node.type !== this.node.type || node.attrs.id !== this.node.attrs.id) return false; const was = this.node; this.node = node; if (was.attrs !== node.attrs || !was.content.size !== !node.content.size) this.look(); return true; }
  private look(): void {
    const { id, depth, look, done, fold, things, at } = this.node.attrs, el = this.dom, spot = at as Spot | null;
    el.dataset.line = id;
    el.className = ['line', look, done && 'done', fold && 'fold', things.length && 'has', this.isLoose && 'loose', !this.node.content.size && 'empty', spot?.block && 'on', spot?.w === 1 && !this.node.content.size && 'only'].filter(Boolean).join(' ');
    el.style.cssText = `--d:${depth}`;
    // Beside another line: held to it by name, wherever that line goes.
    if (this.isLoose) { const up = mem.lines.get(id)?.up || this.over(); el.style.setProperty('--x', `${spot!.x}px`); el.style.setProperty('--y', `${spot!.y ?? 0}px`); el.style.setProperty('position-anchor', `--n${up}`); if (spot!.w) el.style.setProperty('--w', `${spot!.w}px`); } else el.style.setProperty('anchor-name', `--n${id}`);
    const t = spot?.t, film = t !== undefined ? things.find((x: string) => /film|sound/.test(mem.things.get(x)?.kind ?? '')) ?? spot?.slug : undefined;
    this.chip?.remove(); this.chip = null;
    if (film) { this.chip = h('button.moment', { contenteditable: 'false', 'data-at': t, 'data-of': film, title: `Go to ${clock(t!)}` }, clock(t!)); el.insertBefore(this.chip, this.contentDOM); el.classList.add('timed'); }
    this.lay();
  }
  private over(): string { const at = this.getPos(); if (at === undefined) return ''; const $at = this.page.view.state.doc.resolve(at); for (let i = $at.index() - 1; i >= 0; i--) { const n = $at.parent.child(i); if (n.type.name === 'line' && n.attrs.at?.x === undefined) return n.attrs.id; } return ''; }
  /** The things of the line, for the width there is. */
  lay(): void {
    // A line that only remembers a moment shows the time, not the film again.
    const spot = this.node.attrs.at as Spot | null, things = spot?.t !== undefined && this.node.content.size ? [] : this.node.attrs.things as string[], width = this.row.clientWidth;
    if (!things.length) { if (this.row.firstChild) this.row.replaceChildren(); this.row.dataset.key = ''; this.knows(); return; }
    if (!width) { requestAnimationFrame(() => { if (this.row.clientWidth) this.lay(); }); return; }
    layRow(this.row, things, width, spot?.x === undefined ? spot?.w && spot.w < 1 ? spot.w : undefined : undefined);
    for (const el of this.row.querySelectorAll<HTMLElement>('figure.picture')) { const t = mem.things.get(el.dataset.thing!); if (t && el.clientWidth > 220) writeOn(el, t, { line: this.node.attrs.id }, false); }
    player.dress(this.row);
    this.knows();
  }
  /** The number at each of its things, and at the line itself: what is remembered of it from elsewhere; and that, unrolled, when it is asked for. */
  knows(): void {
    const id = this.node.attrs.id as string, l = mem.lines.get(id), show = l?.show ?? [], told: Said[] = [];
    this.number?.remove(); this.number = null;
    for (const el of this.row.querySelectorAll<HTMLElement>('[data-thing]')) {
      const key = `t:${el.dataset.thing}`, n = l && count(key, id);
      el.querySelector(':scope > .knows')?.remove();
      if (n) el.append(n);
      if (n && show.includes(el.dataset.thing!)) { const drawn = el.matches('.picture') && el.clientWidth > 220; told.push(...waiting(mem, key, id).rest.filter((s) => !(drawn && s.how === 'on' && mem.lines.get(s.line)?.at?.x !== undefined))); }
    }
    if (l && (l.same || mem.twins.has(id) || mem.uses.has(`n:${id}`))) {
      this.number = count(`n:${id}`, id);
      if (this.number) { this.dom.append(this.number); if (show.includes(id)) told.push(...waiting(mem, `n:${id}`, id).rest); }
    }
    const box = unrolled(told);
    this.life?.remove(); this.life = box;
    if (box) this.dom.append(box);
  }
  private number: HTMLElement | null = null;
  private life: HTMLElement | null = null;
  private gripped(): void {
    const at = this.getPos();
    if (at === undefined) return;
    const { look, done, fold } = this.node.attrs, tr = this.page.view.state.tr;
    // The box of something to do is ticked; the dot of a line with others under it folds them.
    this.page.view.dispatch(tr.setNodeMarkup(at, null, { ...this.node.attrs, ...(look === 'todo' ? { done: !done } : { fold: !fold }) }));
  }
  stopEvent(e: Event): boolean { return !this.contentDOM.contains(e.target as Node) && !/^drag|^drop/.test(e.type); }
  ignoreMutation(m: ViewMutationRecord): boolean { return m.type !== 'selection' && !this.contentDOM.contains(m.target); }
  destroy(): void { this.page.forget(this); }
}

class TheirsView implements NodeView {
  dom: HTMLElement;
  constructor(n: PMNode, page: Page) {
    const b = page.block(n.attrs.key);
    this.dom = h('div.theirs', { contenteditable: 'false', 'data-key': n.attrs.key, 'data-level': b?.level || undefined }, b?.el ?? null);
  }
  stopEvent(e: Event): boolean { return !/^drag|^drop/.test(e.type); }
  ignoreMutation(): boolean { return true; }
}

class PlaceView implements NodeView {
  dom: HTMLElement;
  constructor(n: PMNode, _page: Page) {
    const to = n.attrs.to as string, lib = to[0] === 'l' ? mem.libraries.get(to.slice(2)) : undefined;
    this.dom = h(`a.place.${{ l: 'library', n: 'line-place', t: 'thing-place', d: 'day' }[to[0]] ?? 'other'}`, { 'data-to': to, draggable: true, contenteditable: 'false', style: lib ? { '--h': String(hueOf(lib)) } : undefined }, to[0] === 'd' ? dayName(to.slice(2)) : placeName(to) || '…');
  }
}
/** Words taken from somewhere, joined to where they are from; its name, once this window has it. */
async function askPiece(what: { words: string; from: object; code?: string }): Promise<string> {
  const { id } = await (await fetch('/api/piece', { method: 'POST', body: JSON.stringify(what) })).json() as { id: string };
  for (let i = 0; i < 100 && !mem.things.has(id); i++) await new Promise((r) => setTimeout(r, 5));
  return id;
}
