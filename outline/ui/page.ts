// A page to write on. Every line of it is a line of the editor: words, and above them the things that belong to it. It
// can be a run of days, a library, or something one is reading, with one's own lines between its paragraphs.
//
// The page never saves and never loads. What is typed goes into the window's memory a moment later, only the lines that
// changed; what changes in memory, by whatever hand, is on the page at once, and the caret stays where it was.
import { baseKeymap, chainCommands, toggleMark } from 'prosemirror-commands';
import { InputRule, inputRules } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import type { Mark, Node as PMNode } from 'prosemirror-model';
import { EditorState, Plugin, Selection, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView, type NodeView, type ViewMutationRecord } from 'prosemirror-view';
import { asks, until } from '../core/again.ts';
import { ago, between, clamp, cut, dateOf, dayName, dayOf, howFar, hubAt, LATER, newId, squash } from '../core/bits.ts';
import { along } from '../core/both.ts';
import { outlineOf, pieces as piecesOf, type Piece } from '../core/in.ts';
import { itemIn, itemOf, opened } from '../core/item.ts';
import { isRef, life, waiting, type Said } from '../core/life.ts';
import { rank, type Line, type Op, type Row, type Spot, type Thing } from '../core/model.ts';
import type { Came } from '../core/outline.ts';
import { toWords, type Leaf } from '../core/out.ts';
import { also, apart, by, changed, fitted, joined, moved, section, sent, under, without, type Where } from '../core/place.ts';
import { deeper, end, higher, numbers, over, reach, seams, sized, sizes, step, type Row as Shape } from '../core/section.ts';
import { part, relaid } from '../core/size.ts';
import { numbersIn, sums, type Num, type Row as SumRow } from '../core/sums.ts';
import { EMPTY_TABLE } from '../core/table.ts';
import { places, typed } from '../core/words.ts';
import { restsAt } from './apps.ts';
import { alive, askPiece, came, carrying, clearMarks, comes, given, known, picked, pickUp, received, showMark, takeIn, takeUrl, wayOf, type Carry, type Given, type Way } from './drag.ts';
import type { Can } from './does.ts';
import { Foot } from './foot.ts';
import { clock, cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { beneath, onPieces, otherwise, unrolled } from './life.ts';
import { hueOf } from './look.ts';
import type { Met } from './errand.ts';
import { attach, into, namedBy } from './put.ts';
import { mem, type Caret } from './memory.ts';
import type { Made } from './made.ts';
import { aloud } from './live.ts';
import { player } from './player.ts';
import { placesFor, placesWithin } from './order.ts';
import type { Book, Part } from './pdf.ts';
import { beside, blockFor, partOf, readable, wholeWords, wordsIn as wordsOf, wordsRange, type Block } from './read.ts';
import { inlineOf, schema, wordsIn } from './schema.ts';
import { below, deep, endOf, inside, itemOn, kin, loose, openOn, past, reached, stood, type Stood } from './stood.ts';
import { edge, outside, shell, type Pencil } from './shell.ts';
import { copyOf, fetchCopy } from './kept.ts';
import { copyThing, give, leavesOf, ours, read, ready, type Ours } from './leave.ts';
import { begin as beginTable, tableIn, writing } from './table.ts';
import { cellsOf, layRow, leads, named, pictured, placeName, QUOTED, ratio, widthOf, wordsOf as wordsOfLine } from './things.ts';
import { count, noteAt, recall, writeOn } from './marks.ts';
import { Hand } from './sizes.ts';
import { Item } from './item.ts';
import type { From } from './flyout.ts';
import { Presses, spotted, unbegun } from './press.ts';

/** What the page asks of whatever holds it: to open a place, and how. */
export interface Host {
  /** `line`: the line a thing stood in, so that what is written on it large is written there. */
  go(to: string, how?: 'here' | 'beside' | 'desk', line?: string): void;
  /** One item in a viewer of its own, beside what was pressed, with the others of its page a step away. Asked again, another viewer. */
  view?(id: string, from: From): void;
  /** Something was written on an item elsewhere in this window (in the viewer): where it stands on a page it is drawn anew. */
  relay?(id: string): void;
  /** The Library by source, at the shelf of where an item is from, and at who it is by. */
  more?(id: string): void;
  /** A viewer that is a window of its own fills the main window, or is small again. */
  fill?(on: boolean): void;
  /** Something from another app rests on the name of a page: it comes out for that, and the keyboard stays with the other app. Not where that cannot be. */
  lend?(to: string): void;
  /** What was taken from somewhere leads back there: to the page, at those words. */
  back?(to: string, on: Spot, how?: 'here' | 'beside'): void;
  /** Look some words up on the web: where they were met is told with them. */
  lookUp?(words: string, met: Met): void;
  /** Some of what one reads, for the page one writes on. */
  take?(c: Carry): void;
  /** Offered beside the caret and narrowed as one types: names after “#” or “[[”; after “/”, what the line can become and what else can be done. */
  pick?(page: Page, sign: '#' | '/', at: DOMRect, done: (to: string | null, go?: () => void) => void): () => void;
  /** The pencil rested on some words: what was kept before on the same thing can be shown. */
  rested?(page: Page, line: string, words: string, el: HTMLElement): void;
  /** What can be done here that goes by some words. */
  can?(q: string): Can[];
  /** A new outline, called so. */
  begin?(name: string): void;
  /** The outline that shows how it works. */
  guide?(): void;
}
const UNIT = 26;     // one step of depth, in pixels
const SIDE = 60;     // so far left of the column a thing is let go beside it, not among its lines
const LOOSE = 200;   // as wide as a thing beside the column is, until it is pulled wider
const MOST = 2000;   // one who types without a pause is written down this often all the same
/** While the same page is shown somewhere else too, what is typed is told sooner: after so short a rest, and this often while one types on. Each telling is a row in the log, so not at every letter. */
const SHARED = { rest: 80, most: 400 };
/** Where in what one reads: a paragraph of it, and some words, or a point of the screen. `line`: one that marks those words already. */
export interface On { key: string; words?: string; /** The same, with the ends of its lines. */ said?: string; range?: Range; x?: number; y?: number; line?: PMNode }
const theirsOf = (n: Node): HTMLElement | null => elsewhere(n instanceof Element ? n : n.parentElement, '.theirs');
/** The words written on, of each page that is open: they are marked together. */
const marked = new Map<object, Range[]>();
/** Words selected across lines of a PDF, as they are said: a word that was parted at the end of a line is one again. */
const whole = (said: string): string => squash(said.replace(/(\p{L})[-\u00ad]\s*\n\s*(\p{Ll})/gu, '$1$2'));
const isCode = (n: PMNode): boolean => /^code/.test(n.attrs.look);
const isList = (look: string): boolean => /^(li|ol|todo)$/.test(look);
/** Lines of one outline one after another, with nothing of theirs between: their shape, where each begins, and which the selection is on. `host`: the item that outline stands open under. */
interface Run { on: string; host: Stood | null; all: Shape[]; nodes: PMNode[]; at: number[]; stop: number; i: number; j: number }
/** The lines of the sheet a line is on, and which of them it is. */
interface Among { page: string; all: Stood[]; k: number }
/** Where something is put: before or after a line, how deep, and in which outline, when one stands open there. */
interface By { id: string; after: boolean; depth: number; on: string }

export class Page {
  readonly el: HTMLElement;
  readonly view: EditorView;
  readonly place: string;
  readonly host: Host;
  private blocks = new Map<string, Block>();
  /** What is read, when that is a PDF: its sheets are what the paragraphs are of any other. */
  private book: Book | null = null;
  private order: Block[] = [];
  private sent = new Map<string, PMNode>();         // each sheet as it was when it last went into memory
  private timer = 0;
  private since = 0;                                // when what was typed and is not in memory yet began
  private resting = 0;
  readonly off: (() => void)[] = [];
  private lines = new Set<LineView>();
  /** Only headings and one's own lines, of something one is reading. */
  folded = false;
  hand?: Hand;
  /** Something one reads is there a moment later; a page of one's own at once. */
  ready: Promise<void> = Promise.resolve();

  constructor(place: string, host: Host) {
    this.place = place; this.host = host;
    this.el = h('div.page', { 'data-page': place });
    this.view = new EditorView(this.el, {
      state: ((doc) => EditorState.create({ doc, plugins: this.plugins(), ...(doc.childCount > 1 && place[0] === 'l' ? { selection: Selection.near(doc.resolve(doc.child(0).nodeSize + 1)) } : {}) }))(this.whole()),
      nodeViews: { sheet: (n) => new SheetView(n, this), line: (n, v, at) => { const l = new LineView(n, v, at as () => number | undefined, this); this.lines.add(l); return l; }, theirs: (n) => new TheirsView(n, this), place: (n) => new PlaceView(n) },
      dispatchTransaction: (tr) => this.did(tr),
      handlePaste: (_, e) => this.paste(e), handleDrop: () => true,
      handleDOMEvents: { dragover: (_, e) => this.over(e), dragleave: (_, e) => this.gone(e), drop: (_, e) => this.drop(e), dragstart: (_, e) => this.lift(e), copy: (_, e) => this.copied(e), cut: (_, e) => this.copied(e, true), keydown: (_, e) => e.key === 'Escape' || this.aim(e) || this.wipe(e), blur: () => { this.flush(); this.hand?.rest(); this.left(true); const at = this.lying(); if (at) { if (edge()) edge()!.rests(at); else restsAt(at); } this.passed(); return false; } },
      handleClick: (_, at, e) => this.click(at, e),
      attributes: { class: 'paper', spellcheck: 'true', 'aria-label': placeName(place) || 'Page' },
      scrollThreshold: 60, scrollMargin: 90,
    });
    this.hand = new Hand(this); this.itemActs = new Item(this);
    for (const p of this.sheets) mem.showing(this.on(p), 1);
    this.off.push(() => { for (const p of this.sheets) mem.showing(this.on(p), -1); });
    this.view.dom.addEventListener('focus', () => { this.down = true; this.view.dispatch(this.view.state.tr); }, { once: true });
    this.remember();
    const first = (): void => this.flush();
    mem.first.add(first);
    this.off.push(() => mem.first.delete(first), mem.on((rows, from) => this.heard(rows, from)),
      // What another app put here is lit: in a window that is put away, all of it when it is out again.
      mem.onSaid((said) => { if (said.came) this.arrived((said.came as Came).lines); }));
    // So is what came here since somebody last looked.
    const late = mem.unseen(place);
    if (late.length) requestAnimationFrame(() => late.forEach((l) => this.lights(l, 2600)));
    const size = new ResizeObserver(() => { this.measure(); for (const l of this.lines) l.lay(); this.part(); this.shy(); });
    this.el.addEventListener('load', (e) => { if (elsewhere(e.target, '.loose')) this.shy(); }, true);
    size.observe(this.el);
    const grown = new ResizeObserver(() => { if (this.stay) this.foot(); });
    grown.observe(this.view.dom);
    for (const e of ['wheel', 'touchmove', 'keydown', 'pointerdown']) this.el.addEventListener(e, () => { this.stay = false; }, { passive: true });
    this.el.addEventListener('scroll', () => this.rolled(), { passive: true });
    this.off.push(() => { size.disconnect(); grown.disconnect(); });
    this.el.addEventListener('pointerdown', (e) => { if (!e.button) this.hold(!!elsewhere(e.target, '.theirs') && !elsewhere(e.target, '.note, button')); }, true);
    // Words were taken elsewhere, and now the pencil is put back at the very place where it was. For the editor that is nothing new, so it does not tell the browser, and what is typed would go nowhere.
    this.el.addEventListener('mousedown', (e) => { if (e.defaultPrevented && this.view.hasFocus() && !this.view.dom.contains(getSelection()?.anchorNode ?? null)) this.view.focus(); });
    this.el.addEventListener('mousedown', (e) => this.press(e));
    // A name is taken hold of: where one can write, the browser would begin to select its letters.
    this.el.addEventListener('pointerdown', (e) => { const name = e.button ? null : elsewhere(e.target, 'a.place'); if (!name) return; const free = (): void => { name.classList.remove('held'); for (const k of ['pointerup', 'pointercancel']) removeEventListener(k, free); }; name.classList.add('held'); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, free); }, { passive: true });
    // Pressed, it leads there, or opens; the pencil is left where it is.
    this.el.addEventListener('mousedown', (e) => { if (!e.button && elsewhere(e.target, '.paper a.place')) e.stopPropagation(); }, true);
    // Pressed twice, rapidly: a viewer for it. One press selects it; a later press on a picture or a film that is selected begins a note there.
    this.el.addEventListener('dblclick', (e) => this.twice(e));
    document.addEventListener('pointerdown', this.unchoose, true);
    this.el.addEventListener('click', (e) => this.pressed(e));
    this.el.addEventListener('pointerover', (e) => { const mark = elsewhere(e.target, '.mark'), line = mark && elsewhere(mark, '[data-line]')?.dataset.line; if (line) mark.title = this.opening(line); }, { passive: true });
    this.el.addEventListener('go', (e) => host.go((e as CustomEvent<string>).detail, 'here'));
    if (place.startsWith('t:')) this.ready = this.readIn();
  }
  /** A moment later, if the page is still there then. */
  private later(does: () => void, ms = 0): void { setTimeout(() => { if (!this.view.isDestroyed) does(); }, ms); }
  close(): void {
    this.flush();
    for (const f of this.off) f();
    document.removeEventListener('pointerdown', this.unchoose, true); this.chose.choose('');
    clearTimeout(this.telling); clearTimeout(this.readying); clearTimeout(this.resting); this.clear();
    this.stopped(); this.book?.close(); marked.delete(this);
    this.view.destroy(); this.el.remove();
    // One that was begun and left with nothing in it was never there.
    const lib = this.place[0] === 'l' ? mem.libraries.get(this.place.slice(2)) : undefined;
    if (lib && !lib.name && !lib.gone && !this.sheets.some((p) => mem.page(p).length) && !mem.uses.get(this.place)?.size) mem.change([['place', lib.id, { gone: Date.now() }]], { keep: false });
    const l = this.root ? mem.line(this.root) : undefined;
    if (l && !l.gone && !l.words && !l.things.length && !mem.under(l.id).length) mem.change([['line', l.id, { gone: Date.now() }]], { keep: false });
  }

  // from memory to the page -------------------------------------------------------------------------------------------

  /** An outline: what is said about it, under its name, and then what is in it. Anything else is one sheet. */
  private get sheets(): string[] { return this.place[0] === 'l' ? [`o:${this.place.slice(2)}`, this.place] : [this.place]; }
  /** The line this is, when it is one line by itself, with what stands under it. */
  private get root(): string { return this.place[0] === 'n' ? this.place.slice(2) : ''; }
  /** The page a sheet's lines are on. */
  private on(sheet: string): string { return sheet[0] === 'n' ? mem.lines.get(sheet.slice(2))?.page ?? '' : sheet; }
  /** That line and what stands under it, as if it were a page: what is right under it is not set in. */
  private within(id: string): { all: { line: Line; depth: number }[]; next: { id: string; pos: string } | null } {
    const all = mem.page(this.on(`n:${id}`)), i = all.findIndex(({ line }) => line.id === id);
    if (i < 0) return { all: [], next: null };
    const d = all[i].depth, step = rank(all[i].line.look) ? 0 : 1, stop = reach(all.map(({ line, depth }): Shape => ({ id: line.id, depth, look: line.look })), i), after = all[stop];
    return { all: all.slice(i, stop).map(({ line, depth }, k) => ({ line, depth: k ? Math.max(0, depth - d - step) : 0 })), next: after?.depth === d ? { id: after.line.id, pos: after.line.pos } : null };
  }
  private whole(): PMNode { return schema.nodes.doc.create(null, this.sheets.map((p) => this.sheet(p))); }
  private sheet(page: string): PMNode { return schema.nodes.sheet.create({ page }, this.linesOf(page)); }

  private lineOf(l: Line, depth: number, on = '', open = false): PMNode { return schema.nodes.line.create({ id: l.id, depth, look: l.look, done: l.done, fold: l.fold, size: l.size, wide: l.wide, things: l.things, at: l.at, made: l.made, on, open }, inlineOf(l.words)); }
  /** Whether outlines stand open on a sheet: not in what is said about something, nor in what one reads. */
  private opens(sheet: string): boolean { return /^[dln]/.test(sheet); }
  /** Lines of one's own, with those of the outlines that stand open among them. Each stands open once: on days one after another, on the first. */
  private stoodOn(sheet: string, own: { line: Line; depth: number }[]): PMNode[] {
    const had = new Set(this.sheets.map((p) => this.on(p))), out: PMNode[] = [];
    for (const p of this.sheets) { if (p === sheet) break; if (this.opens(p) && [...mem.pages.get(this.on(p)) ?? []].some((id) => mem.lines.get(id)!.open)) opened(mem, mem.page(this.on(p)), had); }
    for (const { line, depth, on, open } of opened(mem, own, had)) {
      out.push(this.lineOf(line, depth, on, !!open));
      // One with nothing in it has a line to write on.
      if (open && !mem.page(open).length) out.push(this.firstOf(open));
    }
    return out;
  }
  private firsts = new Map<string, PMNode>();
  private firstOf(on: string): PMNode { const had = this.firsts.get(on), n = had && !mem.lines.has(had.attrs.id) ? had : this.blank({ on }); this.firsts.set(on, n); return n; }
  /** What stands on a sheet. `begun`: a line that has nothing on it yet, and is written at some place of what one reads. */
  private linesOf(page: string, begun: PMNode | null = null): PMNode[] {
    const own = (page[0] === 'n' ? this.within(page.slice(2)).all : mem.page(page)).filter(({ line }) => !(line.at?.x !== undefined && line.page.startsWith('t:')) && line.id !== begun?.attrs.id), out: PMNode[] = [];
    if (this.book) this.sheetsOf([...this.spots(own), begun?.attrs.at ?? null]);
    if (this.order.length) {
      // One's own lines stand after the paragraph they were written at.
      const at = new Map<string, PMNode[]>(), last = this.order.at(-1)!.key;
      let here = last;
      for (const { line, depth } of own) { if (!depth) here = this.blockOf(line.at)?.key ?? last; const all = at.get(here); if (all) all.push(this.lineOf(line, depth)); else at.set(here, [this.lineOf(line, depth)]); }
      if (begun) { const to = this.blockOf(begun.attrs.at)?.key ?? last; at.set(to, [...at.get(to) ?? [], begun]); }
      for (const b of this.order) { out.push(schema.nodes.theirs.create({ key: b.key })); out.push(...at.get(b.key) ?? []); }
    } else if (this.opens(page)) out.push(...this.stoodOn(page, own)); else for (const { line, depth } of own) out.push(this.lineOf(line, depth));
    // There is always a place to write at the end.
    const end = out.at(-1);
    if (!end || end.type.name === 'theirs' || end.content.size || end.attrs.things.length || end.attrs.look || end.attrs.depth || end.attrs.at || end.attrs.on) out.push(this.blank());
    return out;
  }
  blank(attrs: Record<string, unknown> = {}): PMNode { return schema.nodes.line.create({ id: newId(), made: Date.now(), ...attrs }); }

  private heard(rows: Row[], from: string): void {
    const own = !!from && from === this.view.dom.id, pages = new Set<string>(), things = new Set<string>(), said = new Set<string>();
    let every = false, comes = false;
    for (const [, kind, id, fields] of rows) {
      if (kind === 'thing') { things.add(id); said.add(`t:${id}`); continue; }
      if (kind === 'place') { for (const el of this.view.dom.querySelectorAll<HTMLElement>(`a.place[data-to="l:${id}"]`)) named(el); every ||= fields.gone !== undefined; }
      if (kind === 'place' && this.place === `l:${id}`) { const el = this.view.dom.querySelector('header.library h1'), to = mem.libraries.get(id)?.name ?? ''; if (el && el !== document.activeElement && el.textContent !== to) el.textContent = to; if (fields.show) this.turned(); }
      if (kind !== 'line') continue;
      comes ||= fields.back !== undefined;
      const l = mem.lines.get(id)!;
      // An outline is opened or closed: it may stand open elsewhere now.
      every ||= fields.open !== undefined && !own;
      if (!own) { pages.add(l.page); if (fields.page !== undefined || fields.gone !== undefined) for (const p of this.sheets) if (this.sent.get(p) && this.holds(p, id)) pages.add(p); }
      // The same line elsewhere changes with it, and so does what its things, and what it names, remember.
      if (l.same || mem.twins.has(id)) for (const x of mem.family(id)) { said.add(`n:${x.id}`); if (x.id !== id) pages.add(x.page); }
      if (l.page[0] === 't') said.add(l.page);
      for (let at: Line | undefined = l, n = 0; at && n < 20; at = mem.lines.get(at.up), n++) { said.add(`n:${at.id}`); for (const t of at.things) said.add(`t:${t}`); }
      for (const to of places(l.words)) said.add(to);
    }
    for (const p of this.sheets) if (pages.has(this.on(p)) || pages.has(p) || (this.opens(p) && (every || this.shownOn(p).some((x) => pages.has(x))))) this.adopt(p);
    if (comes) this.view.dispatch(this.view.state.tr.setMeta('memory', true));
    if (things.size) for (const l of this.lines) if (l.node.attrs.things.some((t: string) => things.has(t) || things.has(mem.things.get(t)?.of ?? ''))) l.lay();
    if (said.size) { for (const x of said) this.told.add(x); this.telling ||= window.setTimeout(() => { this.telling = 0; const all = this.told; this.told = new Set(); for (const l of this.lines) if (all.has(`n:${l.node.attrs.id}`) || l.node.attrs.things.some((t: string) => all.has(`t:${t}`))) { l.knows(); l.noted(); } this.again(); this.tell(); }, 30); }
  }
  /** The outlines that stand open on a sheet. */
  private shownOn(sheet: string): string[] { const out: string[] = []; this.sent.get(sheet)?.forEach((n) => { if (n.type.name === 'line' && openOn(n)) out.push(openOn(n)); }); return out; }
  private told = new Set<string>();
  private telling = 0;
  private holds(page: string, id: string): boolean { let found = false; this.sent.get(page)!.forEach((n) => { found ||= n.attrs.id === id; }); return found; }

  /** Bring one sheet to what memory says, changing only what differs, and leave the caret in its place. */
  private adopt(page: string): void {
    if (this.view.composing) { this.later(() => this.adopt(page), 200); return; }
    let at = -1, sheet: PMNode | null = null;
    this.view.state.doc.forEach((n, pos) => { if (n.attrs.page === page) { at = pos; sheet = n; } });
    if (!sheet) return;
    const have: PMNode[] = [], reading = this.order.length > 0, begun = this.begun, want = this.linesOf(page, reading && begun && !mem.line(begun.attrs.id)?.words ? begun : null), node = sheet as PMNode, name = (n: PMNode): string => n.attrs.id ?? n.attrs.key;
    node.forEach((n) => have.push(n));
    // A line that was begun and has nothing on it yet stays where it is.
    if (begun && !reading && !want.some((n) => n.attrs.id === begun.attrs.id) && (!begun.attrs.on || want.some((n) => openOn(n) === begun.attrs.on))) { let i = have.findIndex((n) => n.attrs.id === begun.attrs.id), j = -1; if (i >= 0) { while (i-- > 0 && j < 0) j = want.findIndex((n) => name(n) === name(have[i])); want.splice(j + 1, 0, begun); } }
    // The empty line at the end has a new name each time it is made; it is the same one.
    const a = have.at(-1), b = want.at(-1);
    if (a && b && !mem.lines.has(b.attrs.id) && a.type === b.type && a.attrs.on === b.attrs.on && !a.content.size && !a.attrs.things?.length && !mem.lines.has(a.attrs.id)) want[want.length - 1] = a;
    const { $anchor } = this.view.state.selection, caret = this.caret(), other = $anchor.parent.type.name === 'line' ? { line: $anchor.parent.attrs.id as string, at: $anchor.parentOffset } : caret, { tr } = this.view.state;
    if (!this.differ(tr, at + 1, have, want)) return;
    tr.setMeta('memory', true);
    // Where the line itself is another now, the pencil stays at the same word of it.
    const text = (n: PMNode): string => n.textBetween(0, n.content.size, undefined, '\ufffc'), still = (c: Caret): Caret => { const was = have.find((n) => n.attrs.id === c.line), now = was && want.find((n) => n.attrs.id === c.line); return now && was.content !== now.content ? { ...c, at: along(text(was), text(now), c.at) } : c; };
    if (caret) { const pos = find(tr.doc, still(caret)); if (pos !== null) tr.setSelection(TextSelection.create(tr.doc, find(tr.doc, still(other!)) ?? pos, pos)); }
    this.view.dispatch(tr);
    this.remember(page);
  }
  /** Put what a sheet is to hold in the place of what it holds, touching only what is not the same. */
  private differ(tr: Transaction, at: number, have: PMNode[], want: PMNode[]): boolean {
    let from = 0, end = 0;
    while (from < have.length && from < want.length && have[from].eq(want[from])) from++;
    while (end < have.length - from && end < want.length - from && have[have.length - 1 - end].eq(want[want.length - 1 - end])) end++;
    if (from === have.length && from === want.length) return false;
    const start = at + have.slice(0, from).reduce((n, x) => n + x.nodeSize, 0), stop = start + have.slice(from, have.length - end).reduce((n, x) => n + x.nodeSize, 0);
    tr.replaceWith(start, stop, want.slice(from, want.length - end));
    return true;
  }
  private remember(only?: string): void { this.cite(); this.view.state.doc.forEach((n) => { if (!only || n.attrs.page === only) this.sent.set(n.attrs.page, n); }); }

  // from the page to memory -------------------------------------------------------------------------------------------

  private did(tr: Transaction): void {
    const was = this.view.state.selection.$head.parent;
    this.view.updateState(this.view.state.apply(tr));
    // Something pulled larger is one thing done, however long it is held; and taken back, it leaves one where one is.
    if (tr.docChanged && !tr.getMeta('memory')) { this.sized = !!tr.getMeta('size'); clearTimeout(this.timer); if (!this.hand?.busy) { this.since ||= performance.now(); this.timer = window.setTimeout(() => this.flush(), performance.now() - this.since > (this.elsewhere ? SHARED.most : MOST) ? 0 : this.elsewhere ? SHARED.rest : 250); } }
    const now = this.view.state.selection.$head.parent;
    if (was.attrs.id !== now.attrs.id && this.timer) this.flush();
    if (tr.selectionSet) { this.left(); this.passed(); }
    if (tr.docChanged || tr.selectionSet) this.rest();
    if (tr.docChanged) this.shy();
    if (tr.docChanged || tr.selectionSet || tr.storedMarksSet) this.hand?.rest();
    if (tr.selectionSet && !this.view.state.selection.empty) { clearTimeout(this.readying); this.readying = window.setTimeout(() => { const own = this.taken(); if (own) void ready(own.lines.slice(0, 40)); }, 300); }
  }

  /** The same page is shown somewhere else as well (another window, the page at the edge, one that floats): what is typed here is there at once, not a moment later. */
  private get elsewhere(): boolean { return this.sheets.some((p) => (mem.shownBy.get(this.on(p)) ?? 0) > 1); }
  /** What was typed goes into memory: only the lines that are not as they were. */
  flush(): void {
    // What is being pulled is not done yet.
    if (this.hand?.busy) return;
    clearTimeout(this.timer); this.timer = 0; this.since = 0;
    const ops: Op[] = [], here = new Set<string>(), left = new Map<string, string>(), open = new Set(['']);
    let words = '';
    this.view.state.doc.forEach((sheet) => sheet.forEach((n) => { if (n.type.name === 'line') open.add(openOn(n)); }));
    this.view.state.doc.forEach((sheet) => {
      const name = sheet.attrs.page as string, was = this.sent.get(name);
      if (was === sheet) return;
      const before = new Map<string, PMNode>(), at = new Map<string, Block>(), all = new Map<string, PMNode[]>([['', []]]);
      let block: Block | undefined;
      was?.forEach((n) => { if (n.type.name === 'line') before.set(n.attrs.id, n); });
      // Its own lines, and those of each outline that stands open in it: these are on a page of their own.
      sheet.forEach((n) => { if (n.type.name === 'theirs') { block = this.blocks.get(n.attrs.key); return; } const lines = all.get(n.attrs.on); if (lines) lines.push(n); else all.set(n.attrs.on, [n]); if (block && !n.attrs.depth) at.set(n.attrs.id, block); });
      for (const [inner, lines] of all) {
        const page = inner || this.on(name), top = name[0] === 'n' && !inner ? mem.lines.get(name.slice(2)) : undefined;
        // An empty line at the end is only a place to write, and so is the only one of an outline.
        while (lines.length && (!inner || lines.length === 1) && !mem.lines.has(lines.at(-1)!.attrs.id) && bare(lines.at(-1)!)) lines.pop();
        const standing = lines.filter((n) => !(this.order.length && bare(n) && !mem.lines.has(n.attrs.id))).map((n) => ({ id: n.attrs.id, depth: n.attrs.depth })), had = (id: string): Line | undefined => { const l = mem.lines.get(id); return l && l.page === page && !l.gone ? l : undefined; };
        const spots = top ? placesWithin({ id: top.id, up: top.up, heads: !!rank(mem.line(top.id)!.look), next: this.within(top.id).next }, standing, had) : placesFor(standing, had);
        if (top) spots.set(top.id, { up: top.up, pos: top.pos });
        for (const n of lines) {
          const id = n.attrs.id as string, kept = spots.get(id), l = mem.line(id);
          if (!kept) continue;
          here.add(id);
          // One that was not touched here is left as memory has it: it may have been changed elsewhere since.
          const b = at.get(id), still = !!l && !l.gone && !!before.get(id)?.eq(n), now: Record<string, unknown> = { page, ...kept, ...(still ? {} : { look: n.attrs.look, size: n.attrs.size, wide: n.attrs.wide, words: wordsIn(n), things: n.attrs.things, done: n.attrs.done, fold: n.attrs.fold }) };
          if (!still || (b && this.blockOf(l!.at)?.key !== b.key)) now.at = b && this.blockOf(n.attrs.at)?.key !== b.key ? (this.book ? { page: (b as Part).n, y: (b as Part).to } : { ...n.attrs.at, block: b.key, slug: b.slug, heading: b.heading, exact: n.attrs.at?.exact ?? cut(b.text, 300) }) : n.attrs.at;
          if (/^[to]/.test(page)) this.wrote.add(id);
          if (!l || l.gone) { ops.push(['line', id, { ...now, ...(n.attrs.open ? { open: true } : {}), made: n.attrs.made || Date.now(), gone: 0 }]); words = words || !n.content.size ? 'more' : id; continue; }
          // The name it began with is gone: it is not an item any more, and nothing stands open under it.
          if (l.open && !still && !itemOn(n)) now.open = false;
          const other: Record<string, unknown> = {};
          for (const k in now) { const old = (l as unknown as Record<string, unknown>)[k]; if (old !== now[k] && told(old) !== told(now[k])) other[k] = now[k]; }
          const keys = Object.keys(other);
          if (keys.length) { ops.push(...changed(mem, id, other)); words = words || keys.length > 1 || keys[0] !== 'words' ? 'more' : id; }
        }
      }
      for (const [id, n] of before) left.set(id, n.attrs.on);
      this.sent.set(name, sheet);
      this.cite();
    });
    // What stood in an outline that is not open here any more was not taken away: it only is not seen.
    for (const [id, on] of left) { const l = mem.lines.get(id); if (l && !l.gone && open.has(on) && !here.has(id) && !this.stands(id)) ops.push(['line', id, { gone: Date.now() }]); }
    if (ops.length) mem.change(ops, { by: this.by, key: words.length > 5 && !this.sized ? `type ${words}` : '', ...(this.sized ? {} : { after: this.caret(), before: this.before }) });
    // Something was written elsewhere on the sheet, or nothing is any more: it opens there, or closes.
    if (ops.length && this.book && !this.book.fits(this.spots())) this.later(() => this.adopt(this.place));
    this.before = this.caret(); this.sized = false;
  }
  private sized = false;
  private before: Caret | null = null;
  private readying = 0;
  private stands(id: string): boolean { let found = false; this.view.state.doc.descendants((n) => { if (n.type.name === 'line') { found ||= n.attrs.id === id; return false; } return !found; }); return found; }
  private get by(): string { return this.view.dom.id ||= `page-${newId()}`; }

  /** A line of the page, where it is now; and something of it changed, as if by hand. */
  at(id: string): { node: PMNode; pos: number } | null { let found: { node: PMNode; pos: number } | null = null; this.view.state.doc.descendants((node, pos) => { if (node.type.name === 'line' && node.attrs.id === id) found = { node, pos }; return node.type.name !== 'line' && !found; }); return found; }
  set(id: string, attrs: Record<string, unknown>): void { const x = this.at(id); if (x) this.view.dispatch(this.view.state.tr.setNodeMarkup(x.pos, null, { ...x.node.attrs, ...attrs }).setMeta('size', true)); }
  /** How wide something in a line can be, as a part of the column: over the margin too, where there is one. */
  room(box: HTMLElement): number { const r = box.getBoundingClientRect(); return this.el.classList.contains('narrow') || !r.width ? 1 : Math.max(1, part(this.el.getBoundingClientRect().right - 26 - r.left, r.width)); }

  // the caret ---------------------------------------------------------------------------------------------------------

  /** Pressed in what one reads, the page is only to be read, until one writes again: so words can be selected from one paragraph into the next, and the pencil is not somewhere else meanwhile. */
  private hold(still: boolean): void {
    const { dom } = this.view;
    if ((dom.contentEditable === 'false') === still) return;
    if (still) dom.blur();
    dom.contentEditable = still ? 'false' : 'true';
  }
  focus(): void { this.hold(false); this.view.focus(); }
  /** Written on what one reads, and done with that: the pencil is put down, and one reads on. */
  done(): boolean { if (!this.order.length || !this.view.hasFocus()) return false; this.hold(true); return true; }
  caret(): Caret | null { const { $head } = this.view.state.selection; return $head.parent.type.name === 'line' ? { line: $head.parent.attrs.id, at: $head.parentOffset } : null; }
  /** The pencil at the first line of the page. */
  begin(): void { const first = this.view.state.doc.lastChild?.firstChild; if (first) this.write({ line: first.attrs.id, at: 0 }); }
  /** The pencil in its name. */
  title(): void { const el = this.view.dom.querySelector<HTMLElement>('header.library h1'); if (!el) return; el.focus(); const s = getSelection()!; s.selectAllChildren(el); if (el.textContent) s.collapseToEnd(); }
  /** Put the pencil on a line, at the end of it if not told where; with none, at the end of the page, ready. */
  write(at?: Caret | null, first = ''): void {
    if (at) this.reveal(at.line);
    const { doc } = this.view.state, x = this.book && at ? this.at(at.line) : null;
    // Words that are only marked: the sheet opens for them.
    if (x && only(x.node)) { const b = this.blockOf(x.node.attrs.at)!, range = wordsOf(this.order, b, x.node.attrs.at).at(-1); if (range) { this.noteAt(this.onMark({ range }, x.node), first); return; } }
    let pos = at ? find(doc, at) : null;
    if (pos === null) pos = doc.content.size - 2;
    this.view.dispatch(this.view.state.tr.setSelection(TextSelection.near(doc.resolve(pos), -1)).scrollIntoView());
    this.focus();
    if (first) this.typed(first);
  }
  /** A letter that was typed while the pencil was nowhere: here it does what it would have done on the line, a sign among them. */
  private typed(first: string): void {
    const { from, to } = this.view.state.selection, plain = (): Transaction => this.view.state.tr.insertText(first, from, to).scrollIntoView();
    if (!this.view.someProp('handleTextInput', (f) => f(this.view, from, to, first, plain))) this.view.dispatch(plain());
  }
  show(line: string): void {
    void this.ready.then(() => {
      this.reveal(line);
      const el = this.lights(line);
      this.goThere(() => el?.scrollIntoView({ block: 'center' }));
    });
  }
  /** What has come is lit; in a page that is put away at the edge, once that is out again. */
  private arrived(lines: string[]): void {
    const root = document.documentElement, light = (): void => { requestAnimationFrame(() => lines.forEach((l) => this.lights(l))); };
    if (root.dataset.as !== 'sheet' || root.hasAttribute('data-out')) { light(); return; }
    const out = new MutationObserver(() => { out.disconnect(); light(); });
    out.observe(root, { attributeFilter: ['data-out'] }); this.off.push(() => out.disconnect());
  }
  /** For a moment a line is lit: it is the one that was asked for, or it has just come. */
  private lights(line: string, long = 1600): HTMLElement | null {
    const el = this.view.dom.querySelector<HTMLElement>(`[data-line="${CSS.escape(line)}"]`);
    const words = el?.querySelector('.words'), on = document.createRange();
    if (words) on.selectNodeContents(words);
    if (el) this.glow(el, words ? [on] : [], long);
    return el;
  }
  private glow(el: Element, all: Range[], long = 1600): void {
    const lit = 'highlights' in CSS ? CSS.highlights.get('shown') ?? new Highlight() : null;
    el.classList.add('shown');
    for (const r of all) lit?.add(r);
    if (lit) CSS.highlights.set('shown', lit);
    setTimeout(() => { el.classList.remove('shown'); for (const r of all) lit?.delete(r); }, long);
  }
  /** The pencil on a fresh line after one, and after all that stands under it. */
  after(line: string): void {
    void this.ready.then(() => {
      this.reveal(line);
      const x = this.among(line);
      if (!x) { this.write(); return; }
      const { all, k } = x, stop = below(all, k), next = all[stop], end = endOf(all[stop - 1]), { tr } = this.view.state, { on, node: { attrs: { depth } } } = all[k];
      if (!next || next.part !== all[k].part || !bare(next.node) || next.on !== on || next.node.attrs.depth !== depth) { const look = this.pointBy(line), n = this.blank({ depth, on, ...(look ? { look } : {}) }); this.passing = n.attrs.id; tr.insert(end, n).setMeta('memory', true); }
      this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
      this.focus();
    });
  }
  /** A line made to be written on next, and left with nothing on it, was never there. */
  private passing = '';
  private get begun(): PMNode | null { const v = this.view as EditorView | undefined, n = this.passing && v?.hasFocus() ? v.state.selection.$head.parent : null; return n?.attrs.id === this.passing && (bare(n!) || only(n!)) ? n : null; }
  private passed(): void {
    if (!this.passing) return;
    this.later(() => {
      const id = this.passing, x = id ? this.at(id) : null;
      if (x && (bare(x.node) || only(x.node)) && this.view.hasFocus() && this.view.state.selection.$head.parent.attrs.id === id) return;
      this.passing = '';
      if (x && bare(x.node)) this.view.dispatch(this.view.state.tr.delete(x.pos, x.pos + x.node.nodeSize).setMeta('memory', !mem.lines.has(id)));
      if (x && this.book && (bare(x.node) || only(x.node))) this.adopt(this.place);
    });
  }
  /** Where the pencil lies, for what is caught elsewhere: after its line; and where that is still empty, in its place. */
  private lying(): Pencil | null {
    const { $head } = this.view.state.selection, n = $head.parent, id = n.attrs.id as string;
    if (n.type.name !== 'line') return null;
    const page = this.pageOf(id), l = mem.lines.get(id);
    if (!bare(n)) return { page, line: id };
    if (l && !l.gone) return { page, line: id, before: true };
    const { all, k } = this.among(id)!, { own, i } = kin(all, k), over = all[own[i - 1]]?.id ?? '';
    return mem.lines.has(over) ? { page, line: over, depth: n.attrs.depth } : { page, line: '' };
  }
  /** What was opened over this page and belongs to it: how it was before; the names by the caret. */
  private aged: (() => void) | null = null;
  private picks: (() => void) | null = null;
  clear(): void { this.aged?.(); this.picks?.(); }
  /** The page as it was, at any moment it has had. Asked for again, it is put away. */
  versions(): void {
    if (this.aged) { this.aged(); return; }
    this.flush();
    const page = this.root ? this.on(this.place) : this.sheets.at(-1)!;
    // From the press on it counts as open. Asked for once more before it has come, or when one goes on from this page, it does not come at all.
    let shut: (() => void) | null = null;
    const gone = (): void => { if (this.aged === away) this.aged = null; }, away = (): void => { gone(); shut?.(); };
    this.aged = away;
    void import('./then.ts').then(({ past }) => past(page, this.el, () => this.aged === away && !this.view.isDestroyed, gone)).then((x) => { shut = x; if (!x) gone(); }, gone);
  }
  /** Look up what is selected of what one reads, or on the line one writes on; with nothing selected there, all of the line. */
  seek(): boolean {
    const on = this.chosen();
    if (on) { this.host.lookUp?.(on.words!, { page: this.place, line: '', spot: this.spotOn(on), at: this.view.hasFocus() ? this.caret() : null }); return true; }
    if (!this.view.hasFocus()) return false;
    this.flush();
    const { selection: sel, doc, tr } = this.view.state, n = sel.$head.parent, said = squash(sel.empty ? n.textContent : doc.textBetween(sel.from, sel.to, ' '));
    if (n.type.name !== 'line' || !said) return false;
    // What is put down there next does not take the place of the words that were looked up.
    if (!sel.empty) this.view.dispatch(tr.setSelection(TextSelection.create(doc, sel.to)));
    this.host.lookUp?.(said, { page: this.pageOf(n.attrs.id), line: n.attrs.id, at: this.caret() });
    return true;
  }
  // what is said about it ---------------------------------------------------------------------------------------------
  // An outline and a thing take notes and references of their own, in the order they were made. Each kind is a word under
  // the name, with how many there are: pressed, those are shown or put away. Of a thing all are shown at first; of an
  // outline none are, until they are asked for, and then for as long as one likes.
  private away = new Set<string>();
  private wrote = new Set<string>();
  private was: Caret | null = null;
  readonly about = new Set<SheetView>();
  shows(page: string, kind: Kind): boolean { return page[0] === 'o' ? !!mem.libraries.get(page.slice(2))?.show.includes(kind) : !this.away.has(kind); }
  turn(page: string, kind: Kind, on = !this.shows(page, kind)): void {
    this.flush(); this.wrote.clear();
    if (page[0] === 'o') { const show = (mem.libraries.get(page.slice(2))?.show ?? []).filter((k) => k !== kind); mem.change([['place', page.slice(2), { show: on ? [...show, kind] : show }]], { keep: false }); return; }
    if (on) this.away.delete(kind); else this.away.add(kind);
    this.turned();
  }
  /** A thing is drawn otherwise now, wherever it stands on this page. */
  relay(id: string): void { for (const l of this.lines) if (l.node.attrs.things.includes(id)) l.lay(); }
  private turned(): void { for (const s of this.about) s.tell(); this.view.dispatch(this.view.state.tr.setMeta('memory', true)); for (const l of this.lines) l.lay(); }
  private tell(): void { for (const s of this.about) s.tell(); }
  /** The page is told what was said about it when there is somewhere to say it. */
  private get notes(): string { return this.sheets[0][0] === 'o' ? this.sheets[0] : ''; }
  /** The pencil under its name: what is written there is about the outline, not in it. Asked again, back to where it was. */
  note(): boolean {
    const page = this.notes, { $head } = this.view.state.selection;
    if (!page) return false;
    if (this.view.hasFocus() && $head.node(1).attrs.page === page) { this.write(this.was); return true; }
    this.was = this.view.hasFocus() ? this.caret() : null;
    if (!this.shows(page, 'notes')) this.turn(page, 'notes');
    const sheet = this.view.state.doc.firstChild!, last = sheet.lastChild!;
    if (!bare(last)) this.view.dispatch(this.view.state.tr.insert(sheet.nodeSize - 1, this.blank()));
    this.write({ line: this.view.state.doc.firstChild!.lastChild!.attrs.id, at: 0 });
    return true;
  }
  /** Opened to be written in, and left with nothing: it is as it was. */
  private left(gone = false): void {
    const page = this.notes, { $head } = this.view.state.selection;
    if (!page || !this.shows(page, 'notes') || (!gone && $head.node(1).attrs.page === page) || mem.page(page).length || this.view.state.doc.firstChild!.textContent) return;
    this.later(() => { if (this.shows(page, 'notes') && !mem.page(page).length && !(this.view.hasFocus() && this.view.state.selection.$head.node(1).attrs.page === page)) this.turn(page, 'notes', false); });
  }
  /** What is put away is brought out, to be gone to. */
  private reveal(line: string): void { const l = mem.lines.get(line), page = l?.page ?? ''; if (l && /^[to]/.test(page) && this.sheets.includes(page)) for (const kind of ['notes', 'refs'] as const) if ((kind === 'refs') === isRef(l) && !this.shows(page, kind)) this.turn(page, kind); }

  /** The end of the page, and there while pictures above it find their size, until one scrolls away. */
  end(): void { this.stay = true; this.foot(); }
  private stay = false;
  /** The room below the last line is for writing on. */
  private foot(): void { const { el } = this; el.scrollTop = el.scrollHeight - el.clientHeight; }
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

  /** Its bar is in the hand: nothing is moved under it meanwhile. */
  pulled = false;

  // reading -----------------------------------------------------------------------------------------------------------

  /**
   * Beside something that stands at the side and reaches into the column, the lines make room: they end before it, or begin
   * after it, their points with them, so that nothing is written under it. Worked out anew from the lines as they would
   * stand without it, so it comes to the same however it is reached; with nothing reaching in, nothing is measured.
   */
  private shy(): void { if (!this.shying) this.shying = requestAnimationFrame(() => { this.shying = 0; this.aside(); }); }
  private shying = 0;
  private aside(): void {
    if (this.view.isDestroyed) return;
    const dom = this.view.dom, had = [...dom.querySelectorAll<HTMLElement>('.line.shy')], off = (): void => { for (const l of had) { l.classList.remove('shy'); l.style.removeProperty('--shy-l'); l.style.removeProperty('--shy-r'); } };
    const loose = this.el.classList.contains('narrow') ? [] : [...dom.querySelectorAll<HTMLElement>('.line.loose')].filter((l) => l.offsetHeight > 0);
    if (!loose.length) { off(); return; }
    const lines = [...dom.querySelectorAll<HTMLElement>('.line:not(.loose)')];
    off();
    const GAP = 14, LEAST = 150;
    for (const l of lines) {
      const r = l.getBoundingClientRect();
      if (!r.height) continue;
      let left = 0, right = 0;
      for (const x of loose) {
        const b = x.getBoundingClientRect();
        if (b.bottom <= r.top + 2 || b.top >= r.bottom - 2 || b.right <= r.left + 4 || b.left >= r.right - 4) continue;
        if (b.left + b.width / 2 > r.left + r.width / 2) right = Math.max(right, r.right - b.left + GAP); else left = Math.max(left, b.right - r.left + GAP);
      }
      if (!(left || right) || r.width - left - right < LEAST) continue;
      l.classList.add('shy'); l.style.setProperty('--shy-l', `${Math.round(left)}px`); l.style.setProperty('--shy-r', `${Math.round(right)}px`);
    }
  }
  private measure(): void { this.el.classList.toggle('narrow', this.el.clientWidth < 900); }
  private async readIn(again = false): Promise<void> {
    const t = mem.things.get(this.place.slice(2));
    if (!t || !['doc', 'page', 'pdf'].includes(t.kind)) return;
    this.el.classList.add('reading');
    if (t.kind === 'pdf') {
      // One that is only on the web would be passed on from its site to be shown: that waits for "Keep a copy" too.
      if (!t.file && /^https?:/.test(t.url)) { void this.unkept(t); return; }
      this.el.classList.add('book');
      this.wider();
      const { Book: Read } = await import('./pdf.ts'), book = await Read.open(t).catch(() => null);
      if (!book || !this.el.parentElement) { book?.close(); return; }
      this.book = book;
      book.drawn = (n) => this.drawn(n);
      this.sheetsOf(this.spots());
    }
    const blocks = this.book ? this.order : await readable(t, again).catch(() => []);
    if (!blocks.length && !this.book && !this.view.isDestroyed) void this.unkept(t);
    if (!blocks.length || this.view.isDestroyed) return;
    this.el.querySelector(':scope > .unkept')?.remove();
    this.flush();
    // How wide it is says how its lines break: that is known before one goes anywhere in it.
    this.measure();
    this.order = blocks;
    this.blocks = new Map(blocks.map((b) => [b.key, b]));
    this.view.dispatch(this.view.state.tr.replaceWith(0, this.view.state.doc.content.size, [this.sheet(this.place)]).setMeta('memory', true));
    this.remember();
    this.el.scrollTop = 0;
    this.come();
    this.again();
    this.el.dispatchEvent(new CustomEvent('read'));
  }
  /**
   * A page of the web that is not kept here is not fetched for being opened (the source of a quote pressed, a link): it says
   * so where its words would stand, with "Keep a copy" and "Open in browser". Kept, it is read as any other.
   */
  private async unkept(t: Thing): Promise<void> {
    if (!/^https?:/.test(t.url)) return;
    let now = await copyOf(t.id);
    if (!now || this.view.isDestroyed) return;
    // Its copy came a moment ago, and this window has not heard yet.
    if (now.kept) { if (t.kind === 'pdf' && !t.file) setTimeout(() => { if (!this.view.isDestroyed && mem.things.get(t.id)?.file) this.ready = this.readIn(true); }, 400); return; }
    const box = h('aside.unkept', { contenteditable: 'false' }), host = ((): string => { try { return new URL(t.url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const keep = async (): Promise<void> => { now = { ...now!, busy: true, failed: false }; draw(); now = await fetchCopy(t.id) ?? { ...now!, busy: false, failed: true, said: 'Outline did not answer.' }; if (!now.kept || this.view.isDestroyed) { draw(); return; } for (let n = 0; n < 40 && mem.things.get(t.id)?.kind === 'pdf' && !mem.things.get(t.id)?.file; n++) await new Promise((r) => setTimeout(r, 50)); box.remove(); this.ready = this.readIn(true); if (this.cameFor) this.sight(this.cameFor); };
    const draw = (): void => {
      const n = now!, press = (words: string, go: () => void, cls = ''): HTMLElement => h('button', { class: cls || undefined, type: 'button', onclick: go }, ink(words));
      box.dataset.state = n.busy ? 'busy' : n.failed ? 'failed' : n.can ? 'asks' : 'never';
      box.replaceChildren(...([
        h('h3', null, n.busy ? 'Fetching a copy…' : n.failed ? 'It could not be kept' : 'This page is not kept on this computer'),
        h('p.what', null, h('b', null, t.title || host), host && host !== t.title ? h('small', null, host) : null),
        n.busy ? null : h('p.note', null, n.failed ? n.said || 'It could not be fetched.' : n.can ? 'Outline has its address and what you took from it. Nothing is asked of its site until you say so.' : n.why),
        n.busy ? null : h('div.btns', null, n.can ? press(n.failed ? 'Try again' : 'Keep a copy', () => void keep(), 'yes') : null, press('Open in browser', () => outside(this.there(t.url)))),
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
    };
    this.el.querySelector(':scope > .unkept')?.remove();
    this.el.prepend(box);
    draw();
    // It is being fetched already, by the question or by its own button: this follows it.
    if (now.busy) void keep();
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
  /** The page of a PDF that is. */
  private leaf(on: On): { page?: number } { return this.book ? { page: (this.blocks.get(on.key) as Part).n } : {}; }
  private sheetsOf(spots: (Spot | null)[]): void { this.order = this.book!.part(spots); this.blocks = new Map(this.order.map((b) => [b.key, b])); }
  /** What a line of one's own stands after. */
  private blockOf(at: Spot | null): Block | undefined { return this.book ? this.book.partFor(at) : blockFor(this.order, at); }
  /** The words of a sheet are there: those one wrote on are marked, and what says no height, from another app, is given its own. */
  private drawn(n: number): void {
    const ops = mem.page(this.place).flatMap(({ line: l }): Op[] => { const at = l.at?.page === n ? this.book!.place(l.at) : null; return at ? [['line', l.id, { at }]] : []; });
    if (ops.length) mem.change(ops, { keep: false }); else this.part();
    if (this.cameFor?.page === n) this.lighting?.();
  }
  /** A PDF as wide as one likes to read it, all of them. */
  wider(by: 1 | -1 | 0 | null = null, times = 1): void {
    const had = Number(localStorage.getItem('sheet')) || 1, now = by === 0 ? 1 : clamp(by === null ? had * times : had * (by > 0 ? 1.15 : 1 / 1.15), .5, 4);
    // What is in the middle of the view stays there.
    const view = this.el.getBoundingClientRect(), mid = view.top + view.height / 2, on = [...this.view.dom.querySelectorAll<HTMLElement>('.theirs, .line')].find((x) => x.offsetHeight && x.getBoundingClientRect().bottom > mid), was = on?.getBoundingClientRect();
    if (now !== had) localStorage.setItem('sheet', String(Math.round(now * 1000) / 1000));
    this.el.style.setProperty('--sheet-w', String(now));
    if (on && was && now !== had) { const r = on.getBoundingClientRect(); this.el.scrollTop += r.top + r.height * clamp((mid - was.top) / was.height, 0, 1) - mid; }
  }
  // How far one has read is kept on this device: it opens there again.
  private stopping = 0;
  private stopped(): void {
    clearTimeout(this.stopping);
    if (!this.order.length || !this.el.isConnected) return;
    const top = this.el.getBoundingClientRect().top + 60, on = this.el.scrollTop < 30 ? null : [...this.view.dom.querySelectorAll<HTMLElement>('.theirs')].find((x) => x.offsetHeight && x.getBoundingClientRect().bottom > top), b = on && this.blocks.get(on.dataset.key!), r = on?.getBoundingClientRect();
    if (!b || !r) { localStorage.removeItem(`read ${this.place}`); return; }
    const y = clamp((top - r.top) / r.height, 0, 1), p = b as Part;
    localStorage.setItem(`read ${this.place}`, JSON.stringify(this.book ? { page: p.n, y: p.from + y * (p.to - p.from) } : { block: b.key, y }));
  }
  private come(): void {
    const at = ((): Spot | null => { try { return JSON.parse(localStorage.getItem(`read ${this.place}`) ?? 'null'); } catch { return null; } })(), b = at && (this.book ? this.book.partFor(at) : this.blocks.get(at.block ?? '')), el = b && this.view.dom.querySelector(`[data-key="${CSS.escape(b.key)}"]`), p = b as Part;
    if (el) this.goThere(() => { const r = el.getBoundingClientRect(); this.el.scrollTop += r.top + r.height * (this.book ? (at.y! - p.from) / (p.to - p.from) : at.y ?? 0) - this.el.getBoundingClientRect().top - 60; });
  }
  get reads(): Block[] { return this.order; }
  block(key: string): Block | undefined { return this.blocks.get(key); }
  fold(on = !this.folded): void { this.folded = on; this.el.classList.toggle('folded', on); }

  /** The words of theirs that are selected, and the paragraph they end in. */
  chosen(): On | null {
    const s = getSelection(), had = s?.rangeCount && !s.isCollapsed ? wholeWords(s.getRangeAt(0)) : null, r = had?.range, said = had ? had.head + String(s) + had.tail : '', words = this.book ? whole(said) : squash(said), key = (n: Node): number => this.order.findIndex((b) => b.key === theirsOf(n)?.dataset.key);
    if (!r || !words || !this.view.dom.contains(theirsOf(r.startContainer))) return null;
    const first = key(r.startContainer);
    let last = Math.max(first, key(r.endContainer));
    // Three presses select a paragraph up to where the next one begins.
    for (const own = document.createRange(); last > first; last--) { own.selectNodeContents(this.order[last].el); if (own.comparePoint(r.endContainer, r.endOffset) === 0) own.setEnd(r.endContainer, r.endOffset); if (own.toString().trim()) break; }
    return first < 0 ? null : { key: this.order[last].key, words, said, range: r };
  }
  /** What of theirs the keys are about: the words that are selected in it, or the line that was pressed on. */
  aimed(): On | null {
    const s = getSelection(), on = s?.focusNode && theirsOf(s.focusNode);
    if (!on || !this.view.dom.contains(on)) return null;
    const some = this.chosen(), r = s!.getRangeAt(0).getBoundingClientRect(), b = on.getBoundingClientRect();
    // Words that were marked just now: what is typed next is said about them.
    const m = !some && s!.isCollapsed && this.marks.find(({ range }) => range.startContainer.isConnected && range.comparePoint(s!.focusNode!, s!.focusOffset) === 0), x = m && this.at(m.line);
    if (m && x && only(x.node)) return this.onMark(m, x.node);
    return some ?? { key: on.dataset.key!, x: r.left || b.left, y: r.height ? r.bottom - 2 : b.bottom };
  }
  /** The address of what one reads, at the words that are chosen in it, or those one came for, or else where one is in it. */
  there(url: string): string {
    const { top, bottom } = this.el.getBoundingClientRect(), seen = (b?: Block): boolean => { const r = b?.el.getBoundingClientRect(); return !!r && r.bottom > top + 60 && r.top < bottom; }, came = this.cameFor ? this.blockOf(this.cameFor) : undefined;
    const on = this.chosen(), b = on ? this.blocks.get(on.key) : seen(came) ? came : this.el.scrollTop > 200 ? this.order.find(seen) : undefined;
    if (this.book) { const n = (b as Part | undefined)?.n ?? this.cameFor?.page; return n ? `${url.split('#')[0]}#page=${n}` : url; }
    return toWords(url, on?.words || (!this.order.length || (b && b === came) ? this.cameFor?.exact : '') || b?.text || '');
  }
  /** Where some words of it were taken: they are in sight, and lit for a moment. */
  sight(on: Spot): void {
    this.cameFor = on;
    void this.ready.then(() => {
      const b = this.el.isConnected && this.order.length ? this.blockOf(on) : undefined, el = b && this.view.dom.querySelector<HTMLElement>(`[data-key="${CSS.escape(b.key)}"]`);
      if (!b || !el) return;
      const light = (): boolean => { const all = on.exact ? wordsOf(this.order, b, on) : []; if (all[0]) { const r = all[0].getBoundingClientRect(), v = this.el.getBoundingClientRect(); this.el.scrollTop += r.top + r.height / 2 - v.top - v.height / 2; this.glow(el, all); } return !!all[0]; };
      // The words of a PDF's sheet are there a moment after it is in sight.
      this.goThere(() => { if (light()) return; el.scrollIntoView({ block: this.book ? 'start' : 'center' }); if (this.book) this.lighting = () => { if (light()) this.lighting = null; }; });
    });
  }
  private cameFor: Spot | null = null;
  private lighting: (() => void) | null = null;
  private onMark({ range }: { range: Range }, line: PMNode): On { return { key: this.blockOf(line.attrs.at)!.key, words: line.attrs.at.exact, range, line }; }
  /** A key while the selection is in what one reads: it is about that, and not about the line the pencil was on last. */
  aim(e: KeyboardEvent): boolean {
    const on = this.aimed();
    if (!on || e.defaultPrevented) return !!on;
    if (cmd(e) && e.key === 'Enter' && on.words && this.host.take) { e.preventDefault(); this.host.take(this.words(on)); return true; }
    if (e.metaKey || e.ctrlKey || e.altKey) return true;
    // A letter that is put together from several keys is put together there.
    if (e.isComposing || e.key === 'Dead' || e.key === 'Process') this.noteAt(on);
    else if (e.key === 'Enter' && on.words && !on.line) { e.preventDefault(); this.mark(on); }
    else if (/^(Backspace|Delete)$/.test(e.key) && on.line) { e.preventDefault(); mem.change([['line', on.line.attrs.id, { gone: Date.now() }]]); }
    else if (e.key === ' ' && !on.words) { e.preventDefault(); if (player.id) player.toggle(); else this.el.scrollBy({ top: this.el.clientHeight * (e.shiftKey ? -.86 : .86), behavior: 'smooth' }); }
    else if (e.key.length === 1) { e.preventDefault(); this.noteAt(on, e.key); }
    return true;
  }
  /** Begin a line after a paragraph of theirs, or on some words of it. A PDF's sheet opens for it, under those words, or under the line that was pressed on. */
  noteAt(on: On, first = ''): void {
    const { key, words, x = 0, y = 0 } = on;
    if (first && !words && this.book && !this.book.worded(key, y)) { this.book.write(key, x, y, first); return; }
    this.flush();
    const line = on.line ?? this.blank({ at: this.spotOn(on) }), sheet = this.view.state.doc.lastChild!, at = this.view.state.doc.content.size - sheet.nodeSize + 1, have: PMNode[] = [], want = this.linesOf(this.place, line), { tr } = this.view.state;
    sheet.forEach((n) => have.push(n));
    // The empty line at the end is the one that is there.
    const a = have.at(-1)!, b = want.at(-1)!;
    if (b !== line && bare(a) && bare(b) && !mem.lines.has(a.attrs.id) && !mem.lines.has(b.attrs.id)) want[want.length - 1] = a;
    this.differ(tr, at, have, want);
    this.passing = line.attrs.id;
    tr.setSelection(TextSelection.create(tr.doc, find(tr.doc, { line: line.attrs.id, at: 0 })!));
    this.view.dispatch(tr);
    this.focus();
    if (first) this.typed(first);
    if (words) this.part();
  }
  /** Mark some words, with nothing said about them; or take that off again. */
  private mark(on: On): void {
    const at = this.spotOn(on), had = mem.page(this.place).find(({ line: l }) => l.at?.w === 1 && l.at.exact === at.exact && l.at.before === at.before)?.line;
    // The pencil is nowhere now, and one reads on.
    this.hold(true);
    getSelection()!.collapse(on.range!.endContainer, on.range!.endOffset);
    if (!had) mem.change([['line', newId(), { page: this.place, up: '', pos: between(mem.lastPos(this.place), null), words: '', at, made: Date.now() }]]);
    else if (!had.words && !had.things.length) mem.change([['line', had.id, { gone: Date.now() }]]);
  }
  /** Marked words were pressed: the pencil is on the line they belong to. */
  private marks: { line: string; range: Range }[] = [];
  private marked(e: MouseEvent): boolean {
    if (!theirsOf(e.target as Node) || String(getSelection()).trim()) return false;
    const m = this.marks.find(({ range }) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)), x = m && this.at(m.line);
    if (!x) return false;
    if (this.book && only(x.node)) this.noteAt(this.onMark(m, x.node)); else this.write({ line: m.line, at: x.node.content.size });
    return true;
  }
  /** A paragraph of theirs, or some words of it, as a place to write at. */
  private spotOn({ key, words, range, y = 0 }: On): Spot {
    const b = this.blocks.get(key)!, said = words && range ? { exact: words.slice(0, 4000), ...beside(range), w: 1 } : {};
    if (this.book) { const { page, y: at } = this.book.gap(key, range ?? null, y); return { page, y: at, ...said }; }
    return { block: key, slug: b.slug, heading: b.heading, exact: cut(b.text, 300), ...said };
  }
  /** Where one's lines stand among theirs. One that only marks words opens no sheet. */
  private spots(own: { line: Line; depth: number }[] = mem.page(this.place)): (Spot | null)[] {
    const b = this.begun, on = b?.attrs.id as string | undefined;
    return [...own.map(({ line: l, depth }, i) => (l.id !== on && l.at?.w === 1 && !l.words && !l.things.length && !((own[i + 1]?.depth ?? 0) > depth) ? null : l.at)), ...(b && !mem.lines.has(on!) ? [b.attrs.at as Spot | null] : [])];
  }
  /** The words one's lines are about, marked where they stand, without touching what they stand in. */
  private part(): void {
    if (!this.order.length || !('highlights' in CSS)) return;
    let key = '';
    this.marks = [];
    this.view.state.doc.descendants((n) => { if (n.type.name === 'theirs') key = n.attrs.key; if (n.type.name !== 'line') return true; const at = n.attrs.at as Spot | null; if (at?.w === 1 && at.exact && (!this.old(n) || this.entire || this.opened.has(key))) { const b = this.blockOf(at); if (b) for (const range of wordsOf(this.order, b, at)) this.marks.push({ line: n.attrs.id, range }); } return false; });
    marked.set(this, this.marks.map((m) => m.range));
    CSS.highlights.set('taken', new Highlight(...[...marked.values()].flat()));
  }

  // pressing ----------------------------------------------------------------------------------------------------------

  private click(_at: number, e: MouseEvent): boolean {
    const link = elsewhere(e.target, 'a[href]');
    if (link && !link.isContentEditable) return false;
    if (link && (cmd(e) || !this.view.hasFocus())) { this.host.go(link.getAttribute('href')!, 'beside'); return true; }
    return false;
  }

  /** A press on the paper where there is no line: beside one, it is written there; below them all, at the end. */
  private press(e: MouseEvent): void {
    if (e.button || elsewhere(e.target, `.line, .theirs, ${this.notes ? 'h1' : 'header'}, .foot, .note, .sideways, .pieces-said, .echoes, button, a`)) return;
    const box = elsewhere(e.target, '.sheet') ?? this.view.dom, r = box.getBoundingClientRect();
    e.preventDefault();
    const col = this.view.dom.querySelector('.sheet:last-child > .lines')?.getBoundingClientRect() ?? r, name = this.notes && this.view.dom.querySelector('.sheet > header')?.getBoundingClientRect();
    // Beside its name one writes about it.
    if (name && e.clientY < name.bottom && e.clientY > name.top) { this.note(); return; }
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
    const line = this.blank({ depth: node.attrs.depth + 1, on: node.attrs.on, at: { x: Math.round(x - col.left), y: Math.round(y - r.top - 12) }, ...more }), { all, k } = this.among(node.attrs.id)!, to = endOf(all[past(all, k) - 1]);
    const tr = this.view.state.tr.insert(to, line);
    tr.setSelection(TextSelection.create(tr.doc, to + 1));
    this.view.dispatch(tr);
    this.focus();
  }

  private pressed(e: MouseEvent): void {
    const chip = elsewhere(e.target, '[data-at]'), t = elsewhere(e.target, '[data-thing]'), line = elsewhere(e.target, '[data-line]')?.dataset.line ?? '', knows = elsewhere(e.target, '.knows'), told = elsewhere(e.target, '.lead') ? null : elsewhere(e.target, `${TOLD} [data-to]`);
    const place = elsewhere(e.target, '.paper a.place');
    if (elsewhere(e.target, '.table.live :is(table, .grow)')) return;
    if (place) { e.preventDefault(); if (elsewhere(e.target, '.mark')) this.unfold(line); else this.host.go(place.dataset.to!, cmd(e) ? 'beside' : 'here'); return; }
    const sheet = elsewhere(e.target, '.pdfpage');
    if (sheet && this.book && !elsewhere(e.target, '.note, .knows, .textLayer span') && !String(getSelection()).trim()) { this.book.write(sheet.dataset.part!, e.clientX, e.clientY); return; }
    const link = theirsOf(e.target as Node) && elsewhere(e.target, 'a[href]');
    if (link) { e.preventDefault(); this.follow(link.getAttribute('href')!, cmd(e)); return; }
    const film = elsewhere(e.target, '.theirs .clip')?.querySelector('video');
    if (film) { if (player.playing) player.toggle(); aloud(film); return; }
    if (this.marked(e)) return;
    if (knows) { e.preventDefault(); this.flush(); if (knows.dataset.block) this.open(knows.dataset.block); else recall(knows.dataset.knows!, line); return; }
    if (told) { e.preventDefault(); this.host.go(told.dataset.to!, 'beside'); return; }
    if (chip) { e.preventDefault(); player.play(chip.dataset.of!, { at: Number(chip.dataset.at), page: this.on(this.place) }); return; }
    if (!t || e.defaultPrevented) return;
    const thing = mem.things.get(t.dataset.thing!);
    if (!thing) return;
    // The name of where words are from, under them: Outline's own page of it, at those words.
    const back = elsewhere(e.target, 'a.from[data-back]');
    if (back) { e.preventDefault(); const to = `t:${back.dataset.back}`, how = cmd(e) ? 'beside' : 'here'; if (thing.spot && this.host.back) this.host.back(to, thing.spot, how); else this.host.go(to, how); return; }
    // The arrow beside where it is from: more from there, in the Library.
    if (elsewhere(e.target, 'button.more')) { e.preventDefault(); this.host.more?.(thing.id); return; }
    if (elsewhere(e.target, '.note') || (thing.kind === 'piece' && String(getSelection()).trim())) return;
    const key = `${thing.id} ${line}`, play = (): void => player.play(thing.id, { page: this.on(this.place), frame: thing.kind === 'film' ? t : null });
    // Its own button to play is that, whatever is selected; so is the name of a sound.
    if (elsewhere(e.target, '.play') || (thing.kind === 'sound' && elsewhere(e.target, '.lead'))) { this.chose.choose(key); t.classList.add('chosen'); if (e.detail < 2) play(); return; }
    // With ⌘ (Ctrl): its own page, beside.
    if (cmd(e)) { if (thing.kind !== 'picture') this.host.go(`t:${thing.id}`, 'beside', line); return; }
    // One press selects it, and a film plays where it stands. Selected already, a press on a spot of a picture or a film begins a note there; it waits a moment for a second press, which opens a viewer instead (twice).
    const was = this.chose.press(e, key, spotted(thing) ? () => { const now = this.item(); if (now) this.noteOn(now, line, e.clientX, e.clientY); } : undefined);
    if (was !== 'chose') return;
    t.classList.add('chosen');
    if (thing.kind === 'film') play();
  }
  private itemActs: Item | null = null;
  /** Which item is selected: one press on it did that, and a press elsewhere takes it away. */
  private readonly chose = new Presses(() => { this.pointOut(); this.itemActs?.chosen(); });
  private readonly unchoose = (e: Event): void => { if (this.chose.key && !elsewhere(e.target, 'figure.chosen, .itemacts, .underbtn')) this.chose.choose(''); };
  /** The mark on the item that is selected: its row is drawn anew now and then. */
  private pointOut(): void {
    const [id, line] = this.chose.key.split(' ');
    for (const el of this.el.querySelectorAll('figure.chosen')) el.classList.remove('chosen');
    if (id && line) this.rechosen(this.el.querySelector(`[data-line="${CSS.escape(line)}"] > .row`), line);
  }
  /** A row was drawn anew: the item that is selected, when it stands there, is marked again. */
  rechosen(row: Element | null, line: string): void { const [id, at] = this.chose.key.split(' '); if (!id || at !== line) return; row?.querySelector(`figure[data-thing="${CSS.escape(id)}"]`)?.classList.add('chosen'); this.itemActs?.chosen(); }
  /** The item that is selected, where it stands now. */
  item(): HTMLElement | null { return this.chose.key ? this.el.querySelector<HTMLElement>('figure.chosen[data-thing]') : null; }
  /** Two rapid presses on an item: a viewer for it, beside it; and no note. */
  private twice(e: MouseEvent): void {
    const t = elsewhere(e.target, '[data-thing]'), thing = t && mem.things.get(t.dataset.thing!);
    if (!t || !thing || !this.el.contains(t) || elsewhere(e.target, '.note, .itemacts, .table.live, .knows, [data-at], button, a') || elsewhere(e.target, '.lead') && thing.kind === 'sound') return;
    const line = elsewhere(t, '[data-line]')?.dataset.line ?? '';
    e.preventDefault(); getSelection()?.removeAllRanges(); unbegun(t);
    if (this.chose.twice(e)) this.openItem(t, line);
  }
  /** An item in a viewer of its own, beside where it stands; where there is none to be had, its own page. A film that plays goes on there from its moment. */
  openItem(fig: HTMLElement, line: string): void {
    const id = fig.dataset.thing!, film = player.id === id && !player.away;
    this.flush();
    if (this.host.view) this.host.view(id, { page: this.place, line, at: fig.getBoundingClientRect(), ...(film ? { t: player.time, still: !player.playing } : {}) });
    else this.host.go(`t:${id}`, 'here', line);
  }
  /** A key while an item is selected. Space opens a viewer for it (a film or a sound plays, or stands still); Escape takes the selection away; what is typed is for the page. Not Enter, which is not the viewer. */
  keyed(e: KeyboardEvent): boolean {
    const fig = this.item();
    if (!fig || e.metaKey || e.ctrlKey || e.altKey || !this.el.isConnected || this.el.closest('[hidden]') || elsewhere(document.activeElement, '.note, .itemacts, .flyout, .notebox, input, textarea, select')) return false;
    const thing = mem.things.get(fig.dataset.thing!), line = this.chose.key.split(' ')[1] ?? '';
    if (e.key === 'Escape') { this.chose.choose(''); return true; }
    // Enter is the line under it, the pencil in it: never the viewer.
    if (e.key === 'Enter' && !e.shiftKey) { this.chose.choose(''); this.below(line); return true; }
    if (e.key === ' ' && thing) { if (thing.kind === 'film' || thing.kind === 'sound') player.play(thing.id, { page: this.on(this.place), frame: thing.kind === 'film' ? fig : null }); else this.openItem(fig, line); return true; }
    if (e.key.length === 1 || /^(Arrow|Backspace|Delete|Home|End|Page)/.test(e.key)) this.chose.choose('');
    return false;
  }
  /** A note on an item where it stands: on the spot of a picture or a film that was pressed (a film stands still for it, and the note is on that moment); of a card or a small picture, a line set in under it, the pencil in it. */
  noteOn(fig: HTMLElement, line: string, x?: number, y?: number): void {
    const thing = mem.things.get(fig.dataset.thing!);
    if (!thing) return;
    this.flush();
    if (spotted(thing) && fig.clientWidth > 140 && x !== undefined && y !== undefined) { noteAt(fig, thing, { line }, x, y); return; }
    const ours = player.id === thing.id && !player.away;
    if (ours && player.playing) player.still();
    this.under(line, ours && player.time > .5 ? { at: { t: Math.floor(player.time), slug: thing.id } } : {});
  }
  /**
   * What a line written beside or under a line is: a point where that line is one. A line that only holds an item (it was
   * dragged or sent in) is neither a point nor a paragraph itself, so there the lines around it say: a point among points,
   * or under one. `d`: how deep the new line is to stand.
   */
  private pointBy(id: string, deep?: number): string {
    const x = this.among(id);
    if (!x) return '';
    const { all, k } = x, me = all[k], { look, depth, things } = me.node.attrs, point = (l: string): string => (l === 'ol' ? 'ol' : 'li');
    const d: number = deep ?? depth;
    if (isList(look)) return d === depth ? look : point(look);
    // Words of its own without a point: it was meant as a paragraph.
    if (look || me.node.content.size || !things.length) return '';
    const own = all.filter((y) => y.on === me.on && y.part === me.part && !loose(y)), i = own.indexOf(me), by = (deep: number): (Stood | undefined)[] => [own.findLast((y, j) => j < i && y.node.attrs.depth <= deep), own.slice(i + 1).find((y) => y.node.attrs.depth <= deep)].filter((y) => y?.node.attrs.depth === deep);
    // Those that stand where it will, then those beside the item, then the line the item stands under.
    const near = [...by(d), ...(d === depth ? [] : by(depth)), own.findLast((y, j) => j < i && y.node.attrs.depth < depth)].find((y) => !!y && y !== me && isList(y.node.attrs.look));
    return near ? point(near.node.attrs.look) : '';
  }
  /**
   * A line right under an item, the pencil in it: the first of what is set in under it, a point where its neighbours are
   * points. The return arrow at an item does this, and Enter on one that is selected. Left with nothing on it, it was never there.
   */
  below(id: string): void {
    this.flush(); this.reveal(id);
    const x = this.among(id);
    if (!x) return;
    const { all, k } = x, me = all[k], d = me.node.attrs.depth as number, next = all[k + 1], child = next && next.on === me.on && next.part === me.part && next.node.attrs.depth === d + 1 && !loose(next) ? next : null;
    const at = (pos: number, tr = this.view.state.tr): void => { this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView()); this.focus(); };
    // An empty line stands there already: that is the one.
    if (child && bare(child.node)) { at(child.pos); return; }
    const own = all.filter((y) => y.on === me.on && y.part === me.part && y !== me && !loose(y)), i = all.indexOf(me), near = [child, me, own.find((y) => all.indexOf(y) > i && y.node.attrs.depth === d), own.findLast((y) => all.indexOf(y) < i && y.node.attrs.depth === d)];
    const look = near.map((y) => (y ? y.node.attrs.look as string : '')).find(isList) ?? this.pointBy(id, d + 1), n = this.blank({ depth: d + 1, on: me.on, ...(look ? { look: look === 'ol' ? 'ol' : 'li' } : {}) }), to = endOf(me);
    this.passing = n.attrs.id;
    at(to, this.view.state.tr.insert(to, n).setMeta('memory', true));
  }
  /** A fresh line set in under one, after what stands under it already, the pencil in it. Left with nothing on it, it was never there. */
  under(id: string, more: Record<string, unknown> = {}): void {
    this.reveal(id);
    const x = this.among(id);
    if (!x) return;
    const { all, k } = x, look = this.pointBy(id, all[k].node.attrs.depth + 1), n = this.blank({ depth: all[k].node.attrs.depth + 1, on: all[k].on, ...(look ? { look } : {}), ...more }), to = endOf(all[below(all, k) - 1]), tr = this.view.state.tr.insert(to, n).setMeta('memory', true);
    this.passing = n.attrs.id;
    this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, to + 1)).scrollIntoView());
    this.focus();
  }

  /** A link of what one reads: to another part of it, to a document that is kept with it, or away. */
  private follow(href: string, beside = false): void {
    const at = hubAt(href), said = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };
    if (href[0] === '#') this.toPart(said(href.slice(1)), { soft: true });
    else if (at?.slug && at.path === hubAt(mem.things.get(this.place.slice(2))?.url ?? '')?.path) this.toPart(said(at.slug), { soft: true });
    else this.host.go(href, at && !beside ? 'here' : 'beside');
  }
  /** Go to a part of what one reads, by what it is called in an address. `own`: the address is one of ours. */
  toPart(slug: string, { soft = false, own = false } = {}): void {
    void this.ready.then(() => { const b = partOf(this.order, slug, own), go = (): void => { if (b) this.view.dom.querySelector(`[data-key="${CSS.escape(b.key)}"]`)?.scrollIntoView({ block: 'start', behavior: soft ? 'smooth' : 'auto' }); }; if (soft) go(); else this.goThere(go); });
  }
  /** A section of it was sent here to be written about, or some words: they are in sight, and the pencil is under them, after what was said of them before. */
  meet(on: Spot): void {
    void this.ready.then(() => {
      if (!this.el.isConnected || this.book || !this.order.length) return;
      const said = { exact: on.exact ?? '', before: on.before ?? '', after: on.after ?? '' }, found = said.exact ? wordsRange(this.order.map((b) => b.el), said) : [], last = found.at(-1), all = last && document.createRange();
      const b = (last && this.order.find((x) => x.el.contains(last.startContainer))) ?? partOf(this.order, on.slug ?? '', true) ?? (on.heading ? this.order.find((x) => x.level && x.text === on.heading) : undefined) ?? this.order[0], el = (last ? last.startContainer.parentElement : null) ?? b.el;
      if (all) { all.setStart(found[0].startContainer, found[0].startOffset); all.setEnd(last.endContainer, last.endOffset); }
      // Words that are not to be found in it any more are said of the section they were in.
      this.noteAt(all ? { key: b.key, words: said.exact, range: all } : { key: b.key, ...(said.exact ? { line: this.blank({ at: { block: b.key, slug: b.slug, heading: b.heading, ...said, w: 1 } }) } : {}) });
      const line = this.passing;
      this.goThere(() => { el.scrollIntoView({ block: last ? 'center' : 'start' }); this.view.dom.querySelector(`[data-line="${CSS.escape(line)}"]`)?.scrollIntoView({ block: 'nearest' }); });
    });
  }
  /** Go somewhere on the page, and stay there while a typeface that was not there yet makes what is above it longer or shorter; unless one scrolls oneself. */
  private goThere(go: () => void): void {
    go();
    const at = this.el.scrollTop;
    if (document.fonts.status === 'loading') void document.fonts.ready.then(() => { if (this.el.isConnected && Math.abs(this.el.scrollTop - at) < 2) go(); });
  }

  /** The lines the pencil is among, as the shape they have: those of its own outline. What stands open in one of them goes with it. */
  private run(state: EditorState): Run | null {
    const { $from, $to } = state.selection;
    if ($from.depth < 2 || $from.node(2).type.name !== 'line') return null;
    const every = stood($from.node(1), $from.before(1)), k = every.findIndex((x) => x.pos === $from.before(2)), { own, rows, i } = kin(every, k), at = own.map((j) => every[j].pos), last = $to.depth > 1 && $to.before(1) === $from.before(1) ? $to.before(2) : at[i];
    return { on: every[k].on, host: every[k].host, all: rows, nodes: own.map((j) => every[j].node), at, stop: endOf(every[past(every, own.at(-1)!) - 1]), i, j: at.findLastIndex((p) => p <= last) };
  }
  /** The lines of the sheet a line is on, as they stand there. */
  private among(id: string, doc = this.view.state.doc): Among | null {
    let out: Among | null = null;
    doc.forEach((sheet, at) => { if (out) return; const all = stood(sheet, at), k = all.findIndex((x) => x.id === id); if (k >= 0) out = { page: sheet.attrs.page, all, k }; });
    return out;
  }
  /** Where what is written after a line goes: after it, and after the notes beside it; or first of all under it, when what stands there is seen; or into the outline that stands open there. */
  private following(id: string): { pos: number; on: string; depth: number; look: string } {
    const { all, k } = this.among(id)!, x = all[k], { depth, look, fold } = x.node.attrs, open = openOn(x.node), like = (y: Stood): string => (isList(y.node.attrs.look) ? y.node.attrs.look : '');
    if (open) return { pos: endOf(x), on: open, depth: 0, look: like(all[k + 1]) };
    if (fold) return { pos: endOf(all[reached(all, k) - 1]), on: x.on, depth, look };
    let j = k + 1;
    while (j < below(all, k) && loose(all[j])) j++;
    const y = j < below(all, k) && !rank(look) && !loose(x) ? all[j] : null;
    return { pos: endOf(all[j - 1]), on: x.on, depth: y ? y.node.attrs.depth : depth, look: y ? like(y) : look };
  }

  // outlines in outlines ----------------------------------------------------------------------------------------------
  // An outline is an item: one line that begins with its name. What stands under that line is in the outline, on whatever
  // page the line is; so it is opened, written in, moved and closed as any other line with others under it.

  /** Whether an outline can stand open under a line: not in itself, nor in what is only said about something. */
  /** A line is an outline's item where outlines can stand open; in what is said about something it only names one. */
  takes(n: PMNode): boolean { return !!itemOn(n) && this.sheets.some((p) => this.opens(p)); }
  private may({ page, all, k }: Among, to: string): boolean { return !!to && this.opens(page) && this.on(page) !== to && !inside(all[k], to); }
  /** One step in, after an outline's item, is into that outline, at its end; one step out, from its first lines, is after the item and all that is under it. */
  private crosses({ on, host, all, nodes, i, j }: Run, by: 1 | -1, go: boolean): boolean {
    const first = all[i], ids: string[] = [], over = by > 0 ? all.findLastIndex((x, k) => k < i && x.depth <= first.depth) : -1;
    if (rank(first.look) || (by < 0 ? !host || first.depth : over < 0 || all[over].depth < first.depth)) return false;
    const item = by > 0 ? this.among(all[over].id)! : null, to = item ? itemOn(nodes[over]) : on;
    if (item && !this.may(item, to)) return false;
    for (let k = i; k <= j && all[k].depth === first.depth && !rank(all[k].look); k = reach(all, k)) ids.push(all[k].id);
    if (!go) return true;
    const caret = this.caret();
    if (item) {
      this.unfold(all[over].id, true);
      const { all: now, k } = this.among(all[over].id)!, own = now.filter((x) => x.host === now[k] && x.on === to), end = own.at(-1)!, free = bare(end.node) && !end.node.attrs.look && !end.node.attrs.depth;
      this.move(ids, { id: end.id, after: !free, depth: 0, on: to });
    } else { const { all: now } = this.among(host!.id)!, k = now.findIndex((x) => x.id === host!.id), end = now[below(now, k) - 1]; this.move(ids, { id: end.on === host!.on ? end.id : host!.id, after: true, depth: host!.node.attrs.depth, on: host!.on }); }
    this.view.dispatch(this.view.state.tr.setMeta('memory', true).scrollIntoView());
    this.before = caret;
    return true;
  }
  private opening(line: string): string {
    const x = this.among(line), to = x ? itemOn(x.all[x.k].node) : '';
    if (!x || !this.may(x, to)) return 'Go to it';
    const n = mem.page(to).filter(({ line: l }) => l.words || l.things.length).length;
    return openOn(x.all[x.k].node) ? 'Close it' : `Open it here${n ? `, ${n} line${n > 1 ? 's' : ''}` : ''}`;
  }
  /** It opens under its item, here, or is closed again. Where it cannot, one goes to it. */
  unfold(line: string, on?: boolean): void {
    this.flush();
    const x = this.among(line), at = x && x.all[x.k], to = at ? itemOn(at.node) : '';
    if (!at || !to) return;
    if (!this.may(x, to)) { this.host.go(to, 'here'); return; }
    if ((on ??= !at.node.attrs.open) === at.node.attrs.open) return;
    // What else stands under the line is seen, or not, with it.
    const own = below(x.all, x.k) > past(x.all, x.k), now: Op[] = [['line', line, { open: on, ...(own ? { fold: !on } : {}) }]];
    // It stands open once on a page; and the pencil is not left in what is closed.
    if (on) this.view.state.doc.forEach((s) => s.forEach((n) => { if (n.type.name === 'line' && openOn(n) === to) now.unshift(['line', n.attrs.id, { open: false }]); }));
    else { const c = this.caret(), y = c && this.among(c.line); if (y && y.page === x.page && inside(y.all[y.k], to)) this.view.dispatch(this.view.state.tr.setSelection(TextSelection.create(this.view.state.doc, endOf(at) - 1))); }
    mem.change(now, { keep: false });
    // One that was cut while it was open is so in memory already.
    this.adopt(x.page);
  }
  /** A line that is folded away under another, or put away with what is said, is brought into sight: what was found in it is gone to. */
  bring(line: string): void {
    this.reveal(line);
    if (this.bones) this.bare(false);
    const x = this.among(line);
    if (!x) return;
    const { tr } = this.view.state;
    // Every line it stands under that is folded opens.
    for (let i = x.k - 1, d = x.all[x.k].node.attrs.depth as number; i >= 0 && d > 0; i--) { const { node, pos } = x.all[i]; if (node.attrs.depth < d) { d = node.attrs.depth; if (node.attrs.fold) tr.setNodeMarkup(pos, null, { ...node.attrs, fold: false }); } }
    if (tr.docChanged) this.view.dispatch(tr);
  }
  /** Only the headings, to see and to rearrange the whole of it. */
  bones = false;
  bare(on = !this.bones): void { this.bones = on; this.el.classList.toggle('bones', on); this.view.dispatch(this.view.state.tr.setMeta('memory', true)); }

  // dragging ----------------------------------------------------------------------------------------------------------

  /** What is picked up: a thing, a line by its dot, the lines that are selected. */
  private lift(e: DragEvent): boolean {
    const thing = elsewhere(e.target, '[data-thing]'), grip = elsewhere(e.target, '.grip'), line = elsewhere(e.target, '[data-line]')?.dataset.line, place = elsewhere(e.target, 'a.place');
    const told = elsewhere(e.target, `${TOLD} [data-said]`), whose = elsewhere(e.target, '.pieces-said .whose');
    this.flush();
    this.from = '';
    if (told) { pickUp(e, { lines: [told.dataset.said!], things: [] }); return true; }
    if (whose) { pickUp(e, { lines: [], things: [whose.dataset.thing!] }); return true; }
    // An outline's item by its name is that line, and the outline.
    if (place) { const n = line ? this.lineNode(line) : null, first = elsewhere(place, '.words')?.querySelector('.place') === place; pickUp(e, { lines: n && first && itemOn(n) === place.dataset.to ? [line!] : [], things: [], place: place.dataset.to }); return true; }
    if (thing && line) {
      const n = this.lineNode(line);
      // The only thing of a line without words is the line: it is moved whole.
      if (n && n.attrs.things.length === 1 && !n.content.size) pickUp(e, { lines: [line], things: [thing.dataset.thing!], alone: true }); else { this.from = line; pickUp(e, { lines: [], things: [thing.dataset.thing!] }); }
      return true;
    }
    if (grip && line) { const all = this.selected(); pickUp(e, { lines: all.length > 1 && all.includes(line) ? all : section(mem, line), things: this.lineNode(line)?.attrs.things ?? [] }); return true; }
    const on = theirsOf(e.target as Node) && this.chosen();
    if (on) { pickUp(e, this.words(on)); return true; }
    return false;
  }
  /** Words of theirs, with what they are from. */
  private words(on: On): Carry { const t = mem.things.get(this.place.slice(2)); return { lines: [], things: [], words: this.book ? on.words! : on.said ?? on.words!, from: { url: t?.url ?? '', title: t?.title ?? '', of: t?.id, ...this.leaf(on) } }; }
  private from = '';
  private lineNode(id: string): PMNode | null { let found: PMNode | null = null; this.view.state.doc.descendants((n) => { if (n.type.name === 'line' && n.attrs.id === id) found = n; return n.type.name !== 'line'; }); return found; }
  /** The lines the selection runs over. Those of an outline whose item is among them go with that. */
  selected(): string[] { const { from, to } = this.view.state.selection, out: string[] = []; this.view.state.doc.forEach((s, at) => { if (at < to && at + s.nodeSize > from) for (const x of stood(s, at)) if (x.pos < to && endOf(x) > from) out.push(...(hosted(x, out) ? [] : [x.id])); }); return out; }

  /**
   * Let go on something, not by it: on the name of the outline, on a picture or a link, on the middle of a line. A link or a
   * file is then a reference of that, words a note on it. Pictures go beside pictures, and one's own lines between lines.
   */
  private onto(e: DragEvent, c: Carry | null): Landing | null | false {
    const frame = (el: Element, by = 3): [number, number, number, number] => { const r = el.getBoundingClientRect(); return [r.left - by, r.top - by, r.width + 2 * by, r.height + 2 * by]; };
    const name = this.notes ? elsewhere(e.target, 'header.library') : null;
    if (name) return { how: 'about', mark: frame(name.querySelector('h1')!, 4) };
    const things = (c?.things ?? []).flatMap((id) => mem.things.get(id) ?? []), pictures = c ? things.some((t) => !leads(t) && !t.words) : [...e.dataTransfer?.items ?? []].some((x) => /^(image|video)\//.test(x.type));
    const thing = elsewhere(e.target, '.row [data-thing]'), line = elsewhere(e.target, '[data-line]'), id = line?.dataset.line ?? '';
    if (!line || pictures || c?.lines.includes(id)) return null;
    const box = thing ?? elsewhere(e.target, '.words'), r = box?.getBoundingClientRect(), seen = !!thing && !!elsewhere(e.target, '.seen'), rim = r ? (seen ? Math.min(14, r.height * .2) : r.height * .28) : 0;
    if (!box || !r || e.clientY < r.top + rim || e.clientY > r.bottom - rim) return null;
    if (thing) { const x = (e.clientX - r.left) / r.width; return elsewhere(e.target, '.lead') || c?.things.includes(thing.dataset.thing!) || x < (seen ? .2 : .25) || x > (seen ? .8 : .75) ? null : { how: 'on', id, thing: thing.dataset.thing!, mark: frame(thing) }; }
    const n = this.lineNode(id), item = n ? itemOn(n) : '';
    // On an outline's item: into the outline. It is not put into itself, nor by its tab where it stands.
    if (item && this.items(c).includes(item)) return c!.lines.length ? null : false;
    return !n || bare(n) || (c?.lines.length && !c.alone && !item) ? null : { how: 'on', id, mark: frame(box) };
  }
  /** The outlines that are carried: by their tab, or as items. */
  private items(c: Carry | null): string[] { return [...(c?.place ? [c.place] : []), ...(c && !c.alone ? c.lines.flatMap((id) => itemOf(mem, mem.line(id)?.words ?? '') || []) : [])]; }

  /** Where it would land: into a row of pictures, by a paragraph of theirs, between two lines, or beside the page. */
  private land(e: DragEvent): Landing | null {
    const on = this.onto(e, carrying());
    if (on !== null) return on || null;
    const block = this.order.length ? elsewhere(e.target, '.theirs') : null;
    if (block) { const r = block.getBoundingClientRect(); if (this.book) return { how: 'block', key: block.dataset.key!, mark: [r.left, this.book.gap(block.dataset.key!, null, e.clientY).mark - 1, r.width, 3] }; return { how: 'block', key: block.dataset.key!, mark: [r.left, r.bottom + 1, r.width, 3] }; }
    const near = this.nearest(e.clientY), at = near?.getPos();
    if (!near || at === undefined) return null;
    const col = near.dom.parentElement!.getBoundingClientRect(), r = near.dom.getBoundingClientRect();
    const c = carrying(), first = c?.lines[0], size = first && !c.alone ? rank(mem.line(first)?.look ?? '') : 0;
    // In the margin at either side: it stands there, by this line, where it is let go, and the mark is as large as it will be. Never under the names at the edge, nor off the page.
    if (!this.el.classList.contains('narrow') && !this.order.length && (e.clientX > col.right + 30 || e.clientX < col.left - SIDE) && !near.dom.closest('.notes')) {
      const pane = this.el.getBoundingClientRect(), one = c?.things.length === 1 ? mem.things.get(c.things[0]) : undefined, x = Math.round(clamp(e.clientX, pane.left + 30, Math.max(pane.left + 30, pane.left + this.el.clientWidth - LOOSE - 44)));
      return { how: 'loose', x, mark: [x, e.clientY - 12, LOOSE, one && pictured(one) ? Math.round(LOOSE / ratio(one)) : c?.things.length ? 44 : 26] };
    }
    // Among the pictures of a line: between two of them, or after the last, where there is still room beside it.
    // Lines of words do not stand in a row of things: they go between the lines.
    const shown = size || (c && c.lines.length && !c.things.length) ? [] : cellsOf(near.row), over = shown.findIndex((x, i) => { const b = x.getBoundingClientRect(), rim = Math.min(14, b.height * .25), last = shown[i + 1]?.getBoundingClientRect().top !== b.top; return b.height > 0 && e.clientX >= b.left - 4 && (e.clientX <= b.right + 4 || (last && e.clientX <= col.right)) && e.clientY >= b.top + rim && e.clientY <= b.bottom - rim; });
    if (over >= 0) { const b = shown[over].getBoundingClientRect(), left = e.clientX < b.left + b.width / 2; return { how: 'row', id: near.node.attrs.id, by: shown[over].dataset.thing!, after: !left, mark: [left ? b.left - 5 : b.right + 2, b.top, 3, b.height] }; }
    // Between two lines that can be seen, those that are carried left out.
    const there = this.among(near.node.attrs.id)!, here = there.all[there.k], all = there.all.filter((x) => x.part === here.part), gone = new Set<Stood>();
    let own: Stood | null = null;
    for (const id of c ? c.lines : []) { const i = all.findIndex((x) => x.id === id); if (i < 0) continue; if (id === first) own = all[i]; for (let j = i; j < below(all, i); j++) gone.add(all[j]); }
    const view = new Map([...this.lines].map((l) => [l.node.attrs.id as string, l.dom])), box = new Map(all.flatMap((x) => { const b = gone.has(x) || loose(x) ? undefined : view.get(x.id)?.getBoundingClientRect(); return b?.height ? [[x, b] as const] : []; })), seen = [...box.keys()];
    // The empty line at the end is only a place to write.
    if (seen.length > 1 && bare(seen.at(-1)!.node) && !seen.at(-1)!.on && !mem.lines.has(seen.at(-1)!.id)) seen.pop();
    if (!seen.length) return { how: 'line', id: here.id, after: false, depth: 0, on: here.on, mark: [col.left, r.top - 2, col.width, 3] };
    const y = (g: number): number => (g < seen.length ? box.get(seen[g])!.top - 2 : box.get(seen.at(-1)!)!.bottom + 1), dx = own ? Math.round((e.clientX - picked.x) / UNIT) : 0;
    if (size) {
      // A section goes between the sections of the outline it is over, so that none is torn apart.
      const rest = seen.filter((x) => x.on === here.on && x.host === here.host), at = (k: number): number => (k < rest.length ? seen.indexOf(rest[k]) : rest.length ? seen.findLastIndex((x) => x === rest.at(-1) || hostsOf(x).includes(rest.at(-1)!)) + 1 : seen.length), rows = rest.map((x): Shape => ({ id: x.id, depth: x.node.attrs.depth, look: x.node.attrs.look })), places = seams(rows);
      let k = places[0];
      for (const p of places) if (Math.abs(y(at(p)) - e.clientY) < Math.abs(y(at(k)) - e.clientY)) k = p;
      // An outline that stands open begins further in: only what is pulled past that, or against it, makes it another size.
      const by = own ? here.base - own.base : 0, pulled = dx > Math.max(0, by) ? dx - Math.max(0, by) : dx < Math.min(0, by) ? dx - Math.min(0, by) : 0;
      const [least, most] = sizes(rows, k), to = clamp(size + pulled, least, most), left = col.left + (here.base + to - 1) * UNIT;
      return { how: 'line', ...this.gap(all, seen[at(k) - 1], seen[at(k)], true), depth: 0, on: here.on, size: to, mark: [left, y(at(k)), col.right - left, 3] };
    }
    let g = 0;
    while (g < seen.length && e.clientY > box.get(seen[g])!.top + box.get(seen[g])!.height / 2) g++;
    const up = seen[g - 1], open = up ? openOn(up.node) : '', shut = !!up && (up.node.attrs.fold || (!open && this.may({ ...there, all, k: all.indexOf(up) }, itemOn(up.node))));
    const most = up ? deep(up) + (open ? 1 : rank(up.node.attrs.look) || shut ? 0 : 1) : 0, least = Math.min(most, g < seen.length ? deep(seen[g]) : 0), depth = clamp(own ? deep(own) + dx : deep(here), least, most), mark: Landing['mark'] = [col.left + depth * UNIT, y(g), col.width - depth * UNIT, 3];
    // As far in as that is, it is in the outline that stands open there; further out, in the one this stands in.
    if (up && open && depth > deep(up)) return { how: 'line', id: up.id, after: true, depth: 0, on: open, mark };
    let x = up ?? seen[0];
    while (x.host && depth < x.base) x = x.host;
    return { how: 'line', ...this.gap(all, up, seen[g]), depth: depth - x.base, on: x.on, mark };
  }
  /** After which line that is, past what is folded away under the one that is seen. */
  private gap(all: Stood[], up: Stood | undefined, next: Stood | undefined, whole = false): { id: string; after: boolean } {
    if (!up) return { id: next!.id, after: false };
    if (!up.node.attrs.fold) return { id: up.id, after: true };
    const k = all.indexOf(up), { own, rows, i } = kin(all, k);
    return { id: all[whole ? Math.max(k, (next ? all.indexOf(next) : reached(all, k)) - 1) : own[Math.max(i, end(rows, i) - 1)]].id, after: true };
  }
  /** Where what is carried was last held over this page: the mark for it is drawn anew when the page moves under it. */
  private held: { clientX: number; clientY: number } | null = null;
  private over(e: DragEvent): boolean {
    if (!comes(e.dataTransfer)) return false;
    e.preventDefault();
    const at = this.land(e), c = carrying();
    e.dataTransfer!.dropEffect = c && this.way(e, c, at) === 'move' ? 'move' : 'copy';
    this.held = { clientX: e.clientX, clientY: e.clientY };
    this.landing(at);
    return true;
  }
  private landing(at: Landing | null): void { if (at) showMark(...at.mark, at.how === 'on' || at.how === 'about' || at.how === 'loose'); else clearMarks(); }
  /** What is carried has left the page (over the bar of the window, a viewer, the names at the edge): the mark of where it would have landed here goes with it. */
  private gone(e: DragEvent): boolean {
    if (!this.held || this.view.dom.contains(e.relatedTarget as Node | null)) return false;
    this.held = null; clearMarks();
    return false;
  }
  /** The page has moved under what is held over it (it rolls on by itself at its top and foot): the mark says where it would land now. */
  private rolled(): void {
    if (!this.held) return;
    if (!document.querySelector('.landing')) { this.held = null; return; }
    const { clientX, clientY } = this.held, target = document.elementFromPoint(clientX, clientY);
    if (target && this.view.dom.contains(target)) this.landing(this.land({ clientX, clientY, target } as unknown as DragEvent));
  }
  private drop(e: DragEvent): boolean {
    e.preventDefault();
    this.held = null;
    clearMarks();
    const at = this.land(e), x = e.clientX, y = e.clientY, had = carrying(), way = had ? this.way(e, had, at) : 'also', from = way === 'move' ? this.from : '';
    this.from = '';
    if (!at) return true;
    void received(e.dataTransfer!).then((c) => { this.flush(); const taken = from ? without(mem, from, c.things) : []; if (at.how === 'about') void attach(c, this.notes, way, '', null, taken).then(() => { if (!this.shows(this.notes, 'notes') && !this.shows(this.notes, 'refs')) this.lit(); }); else if (at.how === 'on') this.dropOn(c, at.id, at.thing, x, y, way, taken); else if (at.how === 'loose') this.dropLoose(c, at.x, y, way); else if (at.how === 'block') this.dropBy(c, at.key, way, y); else this.put(c, at.id, at, from, way); });
    return true;
  }
  /** Put with a thing of a line, where words are written on the face of it; or under a line. */
  private dropOn(c: Carry, line: string, thing: string | undefined, x: number, y: number, way: Way, taken: Op[]): void {
    if (!thing) { this.settle(line); into(way === 'move' ? { ...c, alone: false } : c, mem.lines.get(line)!.page, way, line, taken); if (itemOf(mem, mem.line(line)?.words ?? '')) this.turns(line); return; }
    const el = this.view.dom.querySelector(`[data-line="${CSS.escape(line)}"] .seen > [data-thing="${CSS.escape(thing)}"]:not(.posted)`), r = el?.getBoundingClientRect(), at = (n: number): number => Math.round(clamp(n, 0, .98) * 10000) / 10000;
    void attach(c, `t:${thing}`, way, line, r ? { x: at((x - r.left) / r.width), y: at((y - r.top - 11) / r.height) } : null, taken);
  }
  /** Something went into it: its words turn for a moment. */
  private turns(line: string): void { const el = this.view.dom.querySelector(`[data-line="${CSS.escape(line)}"] > .words > .place`); el?.classList.add('took'); setTimeout(() => el?.classList.remove('took'), 700); }
  /** What is said about it has changed while none of it is shown: its words turn for a moment. */
  private lit(): void { const el = this.view.dom.querySelector('.sheet > header .asked'); el?.classList.add('new'); setTimeout(() => el?.classList.remove('new'), 1200); }
  /** On its own page a thing is moved; let go on another, it stands there as well. */
  private way(e: DragEvent, c: Carry, at: Landing | null): Way {
    const id = at && 'id' in at ? at.id : this.nearest(e.clientY)?.node.attrs.id as string | undefined, line = c.lines[0] ?? this.from, from = line && mem.lines.get(line)?.page;
    const to = at?.how === 'about' ? this.place : at?.how === 'line' && at.on ? at.on : at?.how === 'on' && !at.thing && id ? itemOf(mem, mem.line(id)?.words ?? '') || this.pageOf(id) : id ? this.pageOf(id) : '';
    // From one outline into another that stands on the same page, it is moved, as along a page.
    return wayOf(e, from, from && from !== to && from[0] === 'l' && to[0] === 'l' && this.stands(line) ? from : to);
  }
  /** Let go on a paragraph of theirs: it stands after it, as a note would. */
  private dropBy(c: Carry, key: string, way: Way, y: number): void {
    this.noteAt({ key, y });
    const { id, at: spot } = this.view.state.selection.$head.parent.attrs as { id: string; at: Spot };
    if (c.lines.length && !c.alone) { this.settle(id); const w = by(mem, id, true); mem.change([...(way === 'move' ? moved(mem, c.lines, w) : also(mem, c.lines, w).ops)].map((o): Op => (o[0] === 'line' && 'up' in o[2] && !o[2].up ? ['line', o[1], { ...o[2], at: spot }] : o))); mem.change([['line', id, { gone: Date.now() }]], { keep: false }); return; }
    if (c.things.length) this.addThings(c.things, namedBy(c)); else void came(c).then((all) => this.addPieces(all, namedBy(c)));
  }
  private dropLoose(c: Carry, x: number, y: number, way: Way): void {
    const near = this.nearest(y);
    if (!near) return;
    const col = near.dom.parentElement!.getBoundingClientRect(), spot = { x: Math.round(x - col.left), y: Math.round(y - near.dom.getBoundingClientRect().top - 12) }, over = near.node.attrs.id as string;
    this.settle(over);
    const page = mem.lines.get(over)?.page ?? this.on(this.sheets.at(-1)!), base = { page, up: mem.lines.has(over) ? over : '', at: spot };
    const pos = between(mem.lastPos(page, base.up), null);
    if (c.lines.length && way === 'move') mem.change([['line', c.lines[0], { ...base, pos }]]);
    else if (c.lines.length && !c.alone) { const { ops, made } = also(mem, c.lines.slice(0, 1), { page, up: base.up }); mem.change([...ops, ['line', made[0], { at: spot }]]); }
    else { const name = namedBy(c); mem.change([['line', name || newId(), { ...base, pos, things: c.things, words: c.words ? wordsIn(schema.nodes.line.create(null, schema.text(c.words))) : '', made: Date.now(), ...(name ? { gone: 0 } : {}) }]]); }
  }
  /** An empty line that something is dropped on has to be in memory before anything can stand beside it. */
  private settle(id: string): void { const n = this.lineNode(id); if (n && !mem.lines.has(id)) { const { page, up = '', after = mem.lastPos(page, up), before = null } = this.last(id); mem.change([['line', id, { page, up, pos: between(after, before), made: Date.now() }]], { keep: false, by: this.by }); } }
  /** The end of the page a line is on; or, of a line by itself, of what stands under it. */
  private last(id: string): Where { const page = this.pageOf(id); return this.root && mem.lines.get(this.root)?.page === page ? under(mem, this.root) : { page }; }
  /** The page a line that is seen here is on: that of the outline it is in, wherever that stands. */
  private pageOf(id: string): string { let page = this.sheets.at(-1)!; this.view.state.doc.forEach((s) => s.forEach((n) => { if (n.attrs.id === id) page = n.attrs.on || s.attrs.page; })); return this.on(page); }
  /** In the text, the place for something put by a line: after it and what stands open in it, or into that. */
  private spot({ all, k }: Among, { after, on }: { after: boolean; on: string }): number {
    if (!after) return all[k].pos;
    if (on !== all[k].on && openOn(all[k].node) === on) return endOf(all[k]);
    let x = all[k];
    while (x.on !== on && x.host) x = x.host;
    return endOf(all[past(all, all.indexOf(x)) - 1]);
  }
  /** The same in memory. */
  private where({ id, after, depth, on }: By): Where {
    const to = this.among(id)!;
    let x = to.all[to.k];
    if (after && on !== x.on && openOn(x.node) === on) return { page: on, up: '', after: null, before: mem.page(on)[0]?.line.pos ?? null };
    while (x.on !== on && x.host) { x = x.host; after = true; }
    // The empty line at the end of a page is only a place to write: what is let go there is the last thing on it.
    if (!mem.lines.has(x.id)) { if (bare(x.node)) return this.last(x.id); this.settle(x.id); }
    // Under a line that is looked at by itself, what is seen as not set in is.
    if (to.page[0] === 'n' && !on) { depth += rank(mem.line(this.root)?.look ?? '') ? 0 : 1; for (let up = mem.lines.get(this.root)?.up, n = 0; up && n < 200; up = mem.lines.get(up)?.up, n++) depth++; }
    return by(mem, x.id, after, depth);
  }

  /** Put what was carried by a line: in its row of pictures, or before, after or under it. */
  put(c: Carry, line: string, at: { how: 'row'; by: string; after: boolean } | { how: 'line'; after: boolean; depth: number; on: string; size?: number }, from = '', way: Way = 'move'): void {
    const ops: Op[] = [], target = this.lineNode(line);
    if (!target) return;
    let things = [...c.things];
    // An outline is not put into itself.
    if (at.how === 'line' && this.items(c).includes(at.on || this.on(this.among(line)!.page))) return;
    if (c.place && !c.lines.length) { this.insertLines(target, at, [schema.nodes.line.create({ id: newId(), made: Date.now() }, schema.nodes.place.create({ to: c.place }))]); return; }
    if (c.words && !things.length && !c.lines.length) {
      void came(c).then((all) => {
        // A passage in a row of pictures, or on an empty line, is one more thing of that line.
        if (all.length === 1 && !all[0].words && all[0].things?.length) { this.put({ lines: [], things: all[0].things, ...(c.as ? { as: c.as } : {}) }, line, at, '', 'also'); return; }
        const t = this.lineNode(line);
        const fit = this.fit(all, line, at.how === 'line' ? at.on : undefined), name = namedBy(c);
        if (t) this.insertLines(t, at, (at.how === 'line' ? joined(mem, fit, this.where({ ...at, id: line }), true) : fit).map((p, i) => this.nodeOf(p, (!i && name) || undefined)));
      });
      return;
    }
    if (at.how === 'row') {
      const had = target.attrs.things as string[], rest = had.filter((t) => !things.includes(t)), i = rest.indexOf(at.by) + (at.after ? 1 : 0), now = rest.toSpliced(i, 0, ...things);
      // Let go where it was, it stays as it was.
      if (things.includes(at.by) || now.join() === had.join()) return;
      if (!mem.lines.has(line)) this.settle(line);
      // Beside a link, a passage, a sound: each has its part of the width, as many as stand there (four in a row at the most), so that they are side by side. Pictures alone lie so by themselves.
      // More than four of them: a quarter each, and the fifth begins a row under the first four.
      let wide = relaid(had, target.attrs.wide, now, things, at.by);
      if ((!Object.keys(wide).length || now.length > 4) && now.some((t) => { const x = mem.things.get(t); return !!x && !pictured(x); })) wide = Object.fromEntries(now.map((t) => [t, Math.round(10000 / Math.min(4, now.length)) / 10000]));
      ops.push(...changed(mem, line, { things: now, wide }));
      if (way === 'move') for (const id of c.lines) if (id !== line) { const l = mem.line(id); if (l && !l.words) ops.push(['line', id, { gone: Date.now() }]); }
      if (from && from !== line) ops.push(...without(mem, from, things));
      mem.change(ops);
      return;
    }
    if (c.lines.length && !(c.alone && way === 'also')) { this.move(c.lines, { ...at, id: line }, way, at.size); return; }
    if (from) { const l = mem.line(from); if (l) { things = things.filter((t) => l.things.includes(t)); mem.change(without(mem, from, things), { goes: true }); } }
    // A line with nothing on it takes the things itself; what an app gave a name of its own is a line of that name.
    const name = namedBy(c);
    if (!name && bare(target) && !target.attrs.at) { this.settle(line); mem.change(changed(mem, line, { things })); } else this.insertLines(target, at, [schema.nodes.line.create({ id: name || newId(), things: c.things, made: Date.now(), ...(c.at ? { at: c.at } : {}) })]);
  }
  private insertLines(target: PMNode, at: { how: 'row' } | { how: 'line'; after: boolean; depth: number; on: string }, nodes: PMNode[]): void {
    const to = this.among(target.attrs.id);
    if (!to) return;
    const tr = this.view.state.tr, x = to.all[to.k], { after, depth, on } = at.how === 'line' ? at : { after: true, depth: target.attrs.depth, on: x.on }, own = nodes.map((n) => schema.nodes.line.create({ ...n.attrs, depth: depth + n.attrs.depth, on }, n.content)), free = this.free(to.all, on) ?? (x.on === on && bare(x.node) && !mem.lines.has(x.id) ? x : null);
    if (free) tr.replaceWith(free.pos, endOf(free), own); else tr.insert(this.spot(to, { after, on }), own);
    this.view.dispatch(tr);
    this.flush();
  }
  /** The line to write on of an outline that has nothing in it: what comes takes its place. */
  private free(all: Stood[], on: string): Stood | null { const own = on ? all.filter((x) => x.on === on) : []; return own.length === 1 && bare(own[0].node) && !own[0].node.attrs.look && !mem.lines.has(own[0].id) ? own[0] : null; }
  /** Move lines, with what is under them, to stand by another. */
  private move(ids: string[], at: By, way: Way = 'move', size = 0): void {
    const to = this.among(at.id), found: { x: Stood; own: boolean; depth: number }[] = [], had = new Set<Stood>();
    if (!to) return;
    const { all, k } = to, here = way === 'move' && ids.every((id) => all.some((x) => x.id === id));
    for (const id of here ? ids : []) {
      const i = all.findIndex((x) => x.id === id), top = all[i];
      if (had.has(top)) continue;
      // What stands open in one of them goes as it is: it is where it was, in its outline.
      for (let j = i; j < below(all, i); j++) { had.add(all[j]); found.push({ x: all[j], own: all[j].on === top.on && all[j].host === top.host, depth: all[j].node.attrs.depth - top.node.attrs.depth }); }
    }
    if (!here) { mem.change(sent(mem, ids, this.where(at), way, size)); return; }
    if (!found.length || found.some((f) => f.x.id === at.id)) return;
    const { tr, selection } = this.view.state, free = this.free(all, at.on), pos = free ? free.pos : this.spot(to, at), { $head, $anchor } = selection, caret = (p: typeof $head): Caret | null => (p.parent.type.name === 'line' ? { line: p.parent.attrs.id, at: p.parentOffset } : null), head = caret($head), anchor = caret($anchor);
    for (const x of [...found.map((f) => f.x), ...(free ? [free] : [])].sort((a, b) => b.pos - a.pos)) tr.delete(x.pos, endOf(x));
    const heads = found.filter((f) => f.own), looks = size && rank(heads[0].x.node.attrs.look) ? new Map(sized(heads.map((f): Shape => ({ id: f.x.id, depth: f.depth, look: f.x.node.attrs.look })), size).map((x) => [x.id, x.look])) : null;
    tr.insert(tr.mapping.map(pos), found.map(({ x: { node: n, id }, own, depth }) => (own ? schema.nodes.line.create({ ...n.attrs, look: looks?.get(id) ?? n.attrs.look, depth: at.depth + depth, on: at.on, at: n.attrs.at?.x !== undefined && !depth ? null : n.attrs.at }, n.content) : n)));
    // The pencil stays on the line it was on.
    const now = head && find(tr.doc, head);
    if (now !== null) tr.setSelection(TextSelection.create(tr.doc, (anchor && find(tr.doc, anchor)) ?? now, now));
    this.view.dispatch(tr);
    this.flush();
  }

  // putting in --------------------------------------------------------------------------------------------------------

  private nodeOf(p: Piece, id = newId()): PMNode { return schema.nodes.line.create({ id, look: p.look, depth: p.depth, size: p.size ?? 1, done: p.done ?? false, things: p.things ?? [], made: Date.now() }, inlineOf(p.words)); }

  /** Paste: an address or a picture is the thing itself; words are what `came` makes of them. */
  paste(e: ClipboardEvent): boolean {
    const dt = e.clipboardData!, on = this.aimed();
    if (on) this.noteAt(on); else this.wipe();
    const g = given(dt), { state } = this.view, own = ours(g.html), editor = dt.getData('vscode-editor-data');
    e.preventDefault();
    this.flush();
    if (own) {
      const words = own.quote?.words ?? '';
      if (words.split(/\s+/).length > 3 && !isCode(state.selection.$head.parent) && state.selection.empty) void askPiece({ words, from: { of: own.quote!.of }, ...(own.quote!.page ? { spot: { page: own.quote!.page } } : {}) }).then((id) => this.addThings([id])); else this.putBack(own);
      return true;
    }
    if (isCode(state.selection.$head.parent)) { this.view.dispatch(state.tr.insertText(g.text)); return true; }
    if (g.files.length || g.image || g.url) {
      if (g.url && !g.files.length && !state.selection.empty) { this.view.dispatch(state.tr.addMark(state.selection.from, state.selection.to, schema.marks.link.create({ href: g.url }))); return true; }
      void this.shellFrom(g).then((x) => takeIn(x)).then((c) => this.addThings(c.things, namedBy(c)), (err: Error) => { this.view.dispatch(this.view.state.tr.insertText(g.url || g.text)); console.warn(err.message); });
      return true;
    }
    void Promise.all([known(g), shell && g.html ? shell.copiedFrom() : null]).then(async ([{ from: said, as }, page]) => { const from = said ?? page; this.addPieces(await came({ words: g.text, html: g.html, rtf: g.rtf, editor, ...(from ? { from } : {}) }), namedBy({ as })); });
    return true;
  }
  /** What was copied, with the page it is from: as the app it was copied in said, or else as the clipboard has it. */
  private async shellFrom(was: Given): Promise<Given> { const g = await known(was), from = !g.from && (g.image || g.files.length) ? await shell?.copiedFrom() : null; return from?.url ? { ...g, url: from.url } : g; }

  /** `name`: what the line they stand in is to be called, when the app they were picked up in gave it one (namedBy). */
  addThings(things: string[], name = ''): void {
    const { $head } = this.view.state.selection, n = $head.parent, at = $head.before();
    if (n.type.name !== 'line' || !things.length) return;
    const tr = this.view.state.tr;
    if (!n.content.size) {
      // A line with nothing at all on it is that line, by its name.
      tr.setNodeMarkup(at, null, { ...n.attrs, ...(name && !n.attrs.things.length ? { id: name } : {}), things: [...n.attrs.things, ...things] });
      // The pencil goes on to the next line, ready.
      const end = at + n.nodeSize, next = tr.doc.nodeAt(end), { depth, on } = n.attrs;
      if (!next || !bare(next) || next.attrs.on !== on) tr.insert(end, this.blank({ depth, on }));
      tr.setSelection(TextSelection.create(tr.doc, end + 1));
    } else {
      // What was found on words that were looked up stands under them, after what was found before.
      const to = this.following(n.attrs.id), { all, k } = this.among(n.attrs.id)!, under = mem.errand?.line === n.attrs.id && !openOn(n), { pos, depth, on } = under ? { pos: endOf(all[below(all, k) - 1]), depth: n.attrs.depth + 1, on: n.attrs.on } : to;
      tr.insert(pos, [schema.nodes.line.create({ id: name || newId(), things, depth, on, made: Date.now() }), this.blank({ depth, on })]);
      tr.setSelection(TextSelection.create(tr.doc, pos + 3));
    }
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
  }
  /** Put in what came, however it was written: where the pencil is, its headings no larger than fits there. */
  addPieces(got: Piece[], name = ''): void {
    if (!got.length) return;
    if (got.some((p) => p.table || p.pictures?.length)) { void alive(got).then((all) => this.addPieces(all, name)); return; }
    const { state } = this.view, { $from, from, to } = state.selection, n = $from.parent, tr = state.tr, lib = this.place[0] === 'l' ? mem.libraries.get(this.place.slice(2)) : undefined;
    if (got.length === 1 && got[0].things?.length && !got[0].words) { this.addThings(got[0].things, name); return; }
    if (got.length === 1 && !got[0].things?.length && !got[0].look) { this.view.dispatch(tr.replaceWith(from, to, inlineOf(got[0].words)).scrollIntoView()); return; }
    let all = this.fit(got, n.attrs.id);
    // Text put into an empty outline is that outline.
    if (lib && got.length > 1 && !mem.page(this.place).length) { const made = outlineOf(got, lib.name); all = made.lines; if (made.name && !lib.name) mem.change([['place', lib.id, { name: made.name }]], { goes: true }); }
    this.putLines(all.map((p, i) => this.nodeOf(p, (!i && name) || undefined)));
  }
  /** Headings as they fit under the heading a line stands in; `on`: when it goes into that outline by the line. */
  private fit(all: Piece[], line: string, on?: string): Piece[] {
    const at = this.among(line);
    if (!at) return all;
    let x = at.all[at.k];
    if (on !== undefined && x.on !== on && openOn(x.node) === on) return all;
    while (on !== undefined && x.on !== on && x.host) x = x.host;
    const { rows, i } = kin(at.all, at.all.indexOf(x)), h = rank(rows[i].look) ? i : over(rows, i);
    return fitted(all, h < 0 ? 0 : rank(rows[h].look));
  }
  // leaving -----------------------------------------------------------------------------------------------------------

  /** Copy, or cut: lines as what they are. With nothing selected, the thing under the pointer, or the line the pencil is on. */
  copied(e: ClipboardEvent, cut = false): boolean {
    // Words selected inside a passage (a quote, code): those words, as they are.
    const picked = getSelection(), inQuote = picked && !picked.isCollapsed && elsewhere(picked.anchorNode instanceof Element ? picked.anchorNode : picked.anchorNode?.parentElement ?? null, QUOTED);
    if (inQuote && !cut) { e.preventDefault(); e.clipboardData!.setData('text/plain', String(picked)); return true; }
    const on = this.chosen(), over = this.el.querySelector<HTMLElement>('[data-thing]:hover');
    if (on) { e.preventDefault(); const of = this.place.slice(2); give(e.clipboardData!, this.book ? { lines: [{ words: typed(on.words!), look: '', depth: 0, things: [] }], inline: true, quote: { words: on.words!, of, ...this.leaf(on) } } : read(on.range!, of)); return true; }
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
    const { selection: s, doc } = this.view.state, all: Stood[] = [];
    if (s.empty) { const n = s.$head.parent; if (n.type.name !== 'line' || bare(n)) return null; const on = leavesOf(this.pageOf(n.attrs.id)), i = on.findIndex((l) => l.id === n.attrs.id); return i < 0 ? null : { lines: on.slice(i, reach(on as Shape[], i)).map((l) => ({ ...l, depth: l.depth - on[i].depth })) }; }
    doc.forEach((sheet, at) => { if (at < s.to && at + sheet.nodeSize > s.from) all.push(...stood(sheet, at).filter((x) => x.pos < s.to && endOf(x) > s.from)); });
    const lines = all.flatMap((x): Leaf[] => {
      const { node: n, pos: at } = x, from = Math.max(0, s.from - at - 1), to = Math.min(n.content.size, s.to - at - 1), whole = from === 0 && to === n.content.size, { id, look, done, things, size, wide, at: spot } = n.attrs, depth = deep(x), stands = { ...(openOn(n) ? { open: true } : {}), ...(x.host ? { in: x.host.id } : {}) };
      if (all.length === 1 && !(whole && (/^h/.test(look) || !n.content.size))) return [{ words: wordsIn(n.cut(from, to)), look: /^code/.test(look) ? look : '', depth: 0, size, things: [] }];
      return bare(n) ? [] : [{ ...(whole ? { id } : {}), words: wordsIn(n.cut(from, to)), look, depth, done, things: from === 0 ? things : [], size, wide, at: spot, ...stands }];
    });
    if (!lines.length) return null;
    const least = Math.min(...lines.map((l) => l.depth));
    return { lines: lines.map((l) => ({ ...l, depth: l.depth - least })), ...(all.length === 1 && !lines[0].id ? { inline: true } : {}) };
  }
  /** What was cut goes from the page: whole lines with their names, so that they are the same ones where they are put. */
  private takeOut(): void {
    const { state } = this.view, { selection: s, doc } = state, tr = state.tr, all: { n: PMNode; at: number; whole: boolean }[] = [];
    if (s.empty) { const run = this.run(state)!, ids = new Set(run.all.slice(run.i, reach(run.all, run.i)).map((x) => x.id)); doc.descendants((n, at) => { if (n.type.name === 'line' && ids.has(n.attrs.id)) all.push({ n, at, whole: true }); return n.type.name !== 'line'; }); }
    else doc.nodesBetween(s.from, s.to, (n, at) => { if (n.type.name === 'line') all.push({ n, at, whole: s.from <= at + 1 && s.to > at + n.content.size }); return n.type.name !== 'line'; });
    if (all.length === 1 && !s.empty && !/^h/.test(all[0].n.attrs.look)) { this.view.dispatch(tr.deleteSelection().scrollIntoView()); return; }
    for (const { n, at, whole } of [...all].reverse()) if (whole) { const $at = tr.doc.resolve(at); if ($at.parent.childCount === 1) tr.replaceWith(at, at + n.nodeSize, this.blank()); else tr.delete(at, at + n.nodeSize); } else tr.delete(Math.max(at + 1, s.from), Math.min(at + 1 + n.content.size, s.to));
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(all[0].at + 1, tr.doc.content.size - 2))));
    this.view.dispatch(tr.scrollIntoView());
    this.flush();
  }
  /** Lines of ours that were copied: what was cut comes back as itself, what was copied stands here as well. */
  private putBack(o: Ours): void {
    const { state } = this.view, { $from, from, to } = state.selection, n = $from.parent, code = isCode(n), first = o.lines[0];
    if (!first) return;
    if (o.inline || code) {
      const text = o.lines.map((l) => inlineOf(l.words)), plain = (): string => text.map((f) => f.textBetween(0, f.size, '', (x) => placeName(x.attrs.to))).join('\n');
      if (code) { this.view.dispatch(state.tr.insertText(plain()).scrollIntoView()); return; }
      if (!/^code/.test(first.look)) { this.view.dispatch(state.tr.replaceWith(from, to, text[0]).scrollIntoView()); return; }
      if (!plain().includes('\n')) { this.view.dispatch(state.tr.insertText(plain()).scrollIntoView()); return; }
    }
    // What stood open under an item comes with that: it is where it was, in its outline.
    const items = new Set<string>(), same: Op[] = [], again: string[] = [], nodes = o.lines.filter((l) => { const goes = !!l.in && items.has(l.in); if (l.id && (l.open || goes)) items.add(l.id); return !goes; }).map((l) => {
      const had = l.id ? mem.lines.get(l.id) : undefined, back = !!o.cut && !!had?.gone, id = back ? l.id! : newId();
      if (had && !back && !had.gone) same.push(['line', id, { same: mem.says(had.id) }]);
      if (back && l.open) again.push(id);
      return schema.nodes.line.create({ id, look: l.look, depth: l.depth, done: !!l.done, fold: back ? had!.fold : false, size: l.size ?? 1, wide: l.wide ?? {}, things: l.things.filter((t) => mem.things.has(t)), at: l.at?.x !== undefined ? l.at : back || l.at?.t !== undefined ? l.at : null, made: back ? had!.made : Date.now() }, inlineOf(l.words));
    });
    this.putLines(nodes);
    if (same.length) mem.change(same, { keep: false });
    for (const id of again) this.unfold(id, true);
  }
  /** Lines put in where the pencil is: in place of an empty one, or after the one it is on. */
  private putLines(all: PMNode[]): void {
    const { state } = this.view, { $from } = state.selection, n = $from.parent, at = $from.before(), tr = state.tr;
    if (n.type.name !== 'line' || !all.length) return;
    let to = bare(n) ? { pos: at, depth: n.attrs.depth as number, on: n.attrs.on as string } : this.following(n.attrs.id);
    // A section is not put under a line, before what stands there, but after all of it.
    if (to.depth > n.attrs.depth && to.on === n.attrs.on && all.some((x) => rank(x.attrs.look))) { const { all: rows, k } = this.among(n.attrs.id)!; to = { pos: endOf(rows[below(rows, k) - 1]), depth: n.attrs.depth, on: n.attrs.on }; }
    const nodes = all.map((x) => schema.nodes.line.create({ ...x.attrs, depth: to.depth + x.attrs.depth, on: to.on }, x.content)), last = to.pos + nodes.reduce((sum, x) => sum + x.nodeSize, 0), full = nodes.at(-1)!;
    if (bare(n)) tr.replaceWith(at, at + n.nodeSize, nodes); else tr.insert(to.pos, nodes);
    const next = tr.doc.nodeAt(last);
    // After a picture the pencil goes on to an empty line, ready; after words it stands at their end.
    if (!full.content.size) { if (!next || !bare(next) || next.attrs.on !== to.on) tr.insert(last, this.blank({ depth: full.attrs.depth, on: to.on })); tr.setSelection(TextSelection.create(tr.doc, last + 1)); } else tr.setSelection(TextSelection.near(tr.doc.resolve(last - 1), -1));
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
    // One step in, one step out: through headings, points, and points under points, with what stands under them.
    const depth = (by: 1 | -1): Command => (state, go) => {
      const run = this.run(state), { $from, $to } = state.selection;
      if (!run) return false;
      if (isCode($from.parent)) {
        const text = $from.parent.textContent, tr = state.tr, from = $from.start(), first = text.lastIndexOf('\n', $from.parentOffset - 1) + 1, last = $to.parent === $from.parent ? $to.parentOffset : $from.parentOffset;
        if (by > 0 && state.selection.empty) { go?.(tr.insertText('  ')); return true; }
        const starts = [first]; for (let k = text.indexOf('\n', first); k >= 0 && k < last; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
        for (const k of starts.reverse()) if (by > 0) tr.insertText('  ', from + k); else { const n = /^(\t| {1,2})/.exec(text.slice(k))?.[0].length ?? 0; if (n) tr.delete(from + k, from + k + n); }
        go?.(tr); return true;
      }
      // Under an outline's item is in that outline; and out from under it is out of it.
      if (this.crosses(run, by, !!go)) return true;
      let all = run.all;
      for (let k = run.i; k <= run.j; k = Math.max(k + 1, reach(all, k))) all = (by > 0 ? deeper : higher)(all, k) ?? all;
      if (all !== run.all && go) { const tr = state.tr, up = all[run.i].depth > run.all[run.i].depth ? all.findLastIndex((x, k) => k < run.i && x.depth < all[run.i].depth) : -1; if (up >= 0 && run.nodes[up].attrs.fold) set(tr, run.nodes[up], run.at[up], { fold: false }); all.forEach((x, k) => { if (x !== run.all[k]) { const n = run.nodes[k]; set(tr, n, run.at[k], { depth: x.depth, look: x.look, ...(k >= run.i && k <= run.j && n.attrs.at?.x !== undefined ? { at: null } : {}) }); } }); go(tr); }
      return true;
    };
    /** The next heading, as large as the one this stands under, after all of that one's section. */
    const next: Command = (state, go) => {
      const run = this.run(state);
      if (!run) return false;
      let i = rank(run.all[run.i].look) && !run.all[run.i].depth ? run.i : over(run.all, run.i);
      while (i >= 0 && run.all[i].depth) i = over(run.all, i);
      const size = i < 0 ? 1 : rank(run.all[i].look), first = run.all.findIndex((x, k) => k > run.i && rank(x.look) > 0 && !x.depth), stop = i < 0 ? (first < 0 ? run.all.length : first) : reach(run.all, i), tr = state.tr, last = run.nodes.at(-1)!;
      // The empty line at the end is only a place to write: it becomes the heading.
      const at = stop < run.all.length ? run.at[stop] : bare(last) && !last.attrs.look ? run.at.at(-1)! : run.stop, on = tr.doc.nodeAt(at);
      if (stop >= run.all.length && on && bare(on)) set(tr, on, at, { look: `h${size}`, depth: 0 }); else tr.insert(at, this.blank({ look: `h${size}`, on: run.on }));
      go?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
      return true;
    };
    const enter: Command = (state, go) => {
      const { $from, $to } = state.selection, n = $from.parent;
      if (n.type.name !== 'line') return false;
      const at = $from.before();
      if (isCode(n)) {
        // On a second empty row at the end, one is out of it.
        if (state.selection.empty && $from.parentOffset === n.content.size && /\n[ \t]*\n[ \t]*$/.test(n.textContent)) { const left = n.textContent.replace(/\s+$/, '').length, tr = state.tr.delete(at + 1 + left, at + 1 + n.content.size), after = at + 2 + left; tr.insert(after, this.blank({ depth: n.attrs.depth, on: n.attrs.on })); go?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()); return true; }
        go?.(state.tr.insertText(`\n${/^\s*/.exec(n.textBetween(0, $from.parentOffset).split('\n').at(-1)!)![0]}`)); return true;
      }
      // Enter on an empty point of a list ends the list.
      if (!n.content.size && !n.attrs.things.length && (n.attrs.look || n.attrs.depth)) { go?.(set(state.tr, n, at, n.attrs.look ? { look: '' } : { depth: n.attrs.depth - 1 })); return true; }
      const run = this.run(state)!, { empty } = state.selection, put = (tr: Transaction, to: number, line: PMNode): boolean => { go?.(tr.insert(to, line).setSelection(TextSelection.create(tr.doc, to + 1)).scrollIntoView()); return true; };
      // On an empty line at the end of an outline that stands open here, one is out of it: after its item, and what is under that.
      if (run.host && empty && bare(n) && run.i === run.all.length - 1) {
        const { all } = this.among(n.attrs.id)!, { on, node: { attrs: { depth, look } }, part: of } = run.host, stop = below(all, all.findIndex((x) => x.id === run.host!.id)), after = all[stop], tr = state.tr, gone = run.all.length > 1;
        if (gone) tr.delete(at, at + n.nodeSize);
        if (after && after.part === of && after.on === on && bare(after.node) && after.node.attrs.depth === depth) { go?.(tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(after.pos) + 1)).scrollIntoView()); return true; }
        return put(tr, tr.mapping.map(endOf(all[stop - 1])), this.blank({ on, depth, look: isList(look) ? look : '' }));
      }
      // At the end of a line that has others under it, one is above them: in the outline that opens there, too. Past what is folded away.
      if (empty && $from.parentOffset === n.content.size && !loose(this.among(n.attrs.id)!.all.find((x) => x.id === n.attrs.id)!)) {
        const { pos, on, depth, look } = this.following(n.attrs.id), first = state.doc.nodeAt(pos), under = on !== n.attrs.on || depth > n.attrs.depth;
        if (under && first && bare(first) && first.attrs.on === on && !first.attrs.look) { go?.(state.tr.setSelection(TextSelection.create(state.doc, pos + 1)).scrollIntoView()); return true; }
        if (under || pos > at + n.nodeSize) return put(state.tr, pos, this.blank({ on, depth, look: rank(look) && !n.attrs.fold ? '' : look || (on === n.attrs.on ? this.pointBy(n.attrs.id, depth) : '') }));
      }
      // Words parted from an outline's name are not in the outline: they stand after it.
      if (openOn(n) && $from.parentOffset && $to.parent === n) {
        const { all, k } = this.among(n.attrs.id)!, rest = n.content.cut($to.parentOffset), tr = state.tr.delete($from.pos, at + 1 + n.content.size);
        return put(tr, tr.mapping.map(endOf(all[past(all, k) - 1])), this.blank({ on: n.attrs.on, depth: n.attrs.depth, look: isList(n.attrs.look) ? n.attrs.look : '' }).copy(rest));
      }
      const tr = state.tr.delete($from.pos, $to.pos), pos = tr.mapping.map($from.pos), next = { ...n.attrs, id: newId(), things: [], wide: {}, ...(rank(n.attrs.look) ? { size: 1 } : {}), done: false, fold: false, open: false, at: n.attrs.at?.x !== undefined ? n.attrs.at : null, made: Date.now(), look: /^h/.test(n.attrs.look) ? '' : n.attrs.look || this.pointBy(n.attrs.id) };
      if (n.attrs.at?.x !== undefined) { go?.(tr.insertText('\n')); return true; }
      if ($from.parentOffset === 0 && n.content.size) { tr.insert(at, schema.nodes.line.create({ ...next, look: rank(n.attrs.look) ? '' : n.attrs.look })); } else tr.split(pos, 1, [{ type: schema.nodes.line, attrs: next }]);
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
      const before = state.doc.resolve(at).nodeBefore, run = this.run(state)!;
      if (!before) return true;
      // Words are not joined to those of another outline. The only line of one that is empty: it is closed again.
      if (before.type.name === 'line' && before.attrs.on !== n.attrs.on) {
        if (n.content.size) return true;
        if (run.host && run.all.length === 1) { if (go) this.unfold(run.host.id, false); return true; }
        const tr = state.tr.delete(at, at + n.nodeSize);
        go?.(tr.setSelection(TextSelection.near(tr.doc.resolve(at - 1), -1)).scrollIntoView());
        return true;
      }
      // The only thing written at a place in what one reads: it goes, and the pencil with it.
      if (before.type.name !== 'line') { if (go && !n.content.size && at + n.nodeSize < $from.end(1)) { go(state.tr.delete(at, at + n.nodeSize)); this.hold(true); } return true; }
      // Joined to a line that holds a picture, the words become its caption; an empty line just goes.
      if (bare(before) || !n.content.size) { const tr = bare(before) && n.content.size ? state.tr.delete(at - before.nodeSize, at) : state.tr.delete(at, at + n.nodeSize); if (!n.content.size) tr.setSelection(TextSelection.near(tr.doc.resolve(at - 1), -1)); go?.(tr.scrollIntoView()); return true; }
      go?.(state.tr.join(at).scrollIntoView());
      return true;
    };
    /** At the end of a line, what follows is joined to it, unless that is of another outline. */
    const ahead: Command = (state) => { const { $from, empty } = state.selection, n = $from.parent; if (!empty || n.type.name !== 'line' || $from.parentOffset < n.content.size) return false; const next = state.doc.nodeAt($from.after()); return next?.type.name === 'line' && next.attrs.on !== n.attrs.on; };
    /** Up or down past what stands beside it, with all that is under it. */
    const shift = (by: 1 | -1): Command => (state, go) => {
      const run = this.run(state);
      if (!run) return false;
      let stop = reach(run.all, run.i);
      for (let k = run.i; k <= run.j; k++) stop = Math.max(stop, reach(run.all, k));
      const rest = [...run.all.slice(0, run.i + 1), ...run.all.slice(stop)], to = step(rest, run.i, by);
      if (to === null) return true;
      const last = run.nodes.at(-1)!, end = bare(last) && !mem.lines.has(last.attrs.id) && stop < run.all.length ? run.at.at(-1)! : run.stop, k = to <= run.i ? to : to + stop - run.i - 1, at = k < run.all.length ? run.at[k] : end;
      const from = run.at[run.i], long = (stop < run.all.length ? run.at[stop] : run.stop) - from, own: PMNode[] = [], tr = state.tr, { anchor, head } = state.selection, put = at > from ? at - long : at;
      if (put === from) return true;
      state.doc.nodesBetween(from, from + long, (n, p) => { if (n.type.name === 'line' && p >= from) own.push(n); return n.type.name !== 'line'; });
      tr.delete(from, from + long).insert(put, own);
      tr.setSelection(TextSelection.create(tr.doc, put + anchor - from, put + head - from));
      go?.(tr.scrollIntoView());
      return true;
    };
    const mark = (k: 'b' | 'i' | 's' | 'm' | 'c'): Command => toggleMark(schema.marks[k]);
    /** All of the day, or of the outline: what is said about one is not a part of it. */
    const whole: Command = (state, go) => {
      const { $from, from, to } = state.selection;
      if (this.order.length || $from.depth < 1) return false;
      // First all of the outline one is in, when that stands open in this one.
      const run = this.run(state);
      if (run?.host && !(from <= run.at[0] + 1 && to >= run.stop - 1)) { go?.(state.tr.setSelection(TextSelection.create(state.doc, run.at[0] + 1, run.stop - 1))); return true; }
      const a = $from.start(1) + 1, b = $from.end(1) - 1;
      go?.(state.tr.setSelection(TextSelection.create(state.doc, a, Math.max(a, b))));
      return true;
    };
    const signs: InputRule[] = [
      ...([[/^(#{1,6}) $/, (m) => `h${m[1].length}`], [/^[-*•] $/, () => 'li'], [/^(\d{1,2})[.)] $/, () => 'ol'], [/^> $/, () => 'quote'], [/^\[( ?|[xX])\] $/, () => 'todo'], [/^```([\w+#-]*) $/, (m) => (m[1] ? `code:${m[1].toLowerCase()}` : 'code')]] as [RegExp, (m: RegExpMatchArray) => string][]).map(([re, name]) => new InputRule(re, (state, m, from, to2) => {
        const $f = state.doc.resolve(from), n = $f.parent, to = name(m), last = state.doc.resolve($f.before()).nodeBefore;
        if (n.type.name !== 'line' || !(!n.attrs.look || (rank(n.attrs.look) && rank(to)) || (n.attrs.look === 'li' && to === 'todo'))) return null;
        // "1984. " begins a sentence; a list begins at one, or goes on.
        if (to === 'ol' && m[1] !== '1' && !(last?.attrs.look === 'ol')) return null;
        return state.tr.delete(from, to2).setNodeMarkup($f.before(), null, { ...n.attrs, look: to, ...(to === 'todo' ? { done: /x/i.test(m[1]) } : {}) });
      })),
      new InputRule(/^---$/, (state, _m, from, to) => { const $f = state.doc.resolve(from), at = $f.before(), tr = state.tr.delete(from, to).setNodeMarkup(at, null, { ...$f.parent.attrs, look: 'hr' }); return tr.insert(at + 2, this.blank({ on: $f.parent.attrs.on })).setSelection(TextSelection.create(tr.doc, at + 3)); }),
      ...([[/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 'b'], [/(?<![\w_])_([^_\s](?:[^_]*[^_\s])?)_$/, 'i'], [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, 's'], [/==([^=\s](?:[^=]*[^=\s])?)==$/, 'm'], [/`([^`]+)`$/, 'c']] as const).map(([re, k]) => new InputRule(re, (state, m, from, to) => state.tr.replaceWith(from, to, schema.text(m[1], [...(state.doc.resolve(from).marks() as Mark[]), schema.marks[k].create()])).removeStoredMark(schema.marks[k]), { inCodeMark: false })),
      // "#" or "[[" names a library, a line, a day: what is kept under that name is offered as it is typed.
      new InputRule(/(?:^|\s)\/$/, (state, _m, _f, to) => { if (this.order.length || isCode(state.doc.resolve(to).parent)) return null; this.later(() => this.offer(to)); return state.tr.insertText('/', to); }),
      new InputRule(/(?:^|\s)(?:#|\[\[)$/, (state, _m, _f, to) => { this.later(() => this.name(to)); return state.tr.insertText(state.doc.textBetween(to - 1, to, '', ' ') === '[' ? '[' : '#', to); }),
    ];
    const put = (what: () => PMNode | string): Command => (state, go) => { const x = what(), n = typeof x === 'string' ? schema.text(x) : x; go?.(state.tr.replaceSelectionWith(n, false).insertText(' ').scrollIntoView()); return true; }, two = (n: number): string => String(n).padStart(2, '0');
    this.acts = {
      ...Object.fromEntries(['h1', 'h2', 'h3', 'li', 'ol', 'todo', 'quote', 'code'].map((k) => [k, look(k)])), maths: look('code:math'), turtle: (state, go) => { const { $from } = state.selection, n = $from.parent, at = $from.before(), tr = set(state.tr, n, at, { look: 'code:turtle' }); if (!n.content.size) tr.insertText('repeat 4 [ forward 100 right 90 ]', at + 1); go?.(tr.scrollIntoView()); return true; }, plain: line((n, at, tr) => set(tr, n, at, { look: '' })),
      hr: (state, go) => { const { $from } = state.selection, n = $from.parent, at = $from.before(), own = bare(n), tr = state.tr, rule = this.blank({ look: 'hr', on: n.attrs.on }), after = own ? at + 2 : at + n.nodeSize + 2; if (own) tr.setNodeMarkup(at, null, { ...n.attrs, look: 'hr' }); else tr.insert(at + n.nodeSize, rule); tr.insert(after, this.blank({ on: n.attrs.on })); go?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()); return true; },
      name: (state, go) => { const at = state.selection.from; go?.(state.tr.insertText('#')); this.later(() => this.name(at)); return true; },
      file: () => { const ask = h('input', { type: 'file', multiple: true, onchange: () => void takeIn({ files: [...ask.files!], url: '', image: '', html: '', text: '', rtf: '' }).then((c) => this.addThings(c.things)) }); ask.click(); return true; },
      today: put(() => schema.nodes.place.create({ to: `d:${dayOf(Date.now())}` })), now: put(() => { const d = new Date(); return `${d.getHours()}:${two(d.getMinutes())}`; }),
      b: mark('b'), i: mark('i'), m: mark('m'), s: mark('s'), c: mark('c'), own: () => this.apart(), seek: () => this.seek(), again: () => this.comes(), table: () => this.table(),
      in: depth(1), out: depth(-1), up: shift(-1), down: shift(1), fold: line((n, at, tr) => set(tr, n, at, { fold: !n.attrs.fold })), heads: () => { this.bare(); return true; }, next: chainCommands(line((n, at, tr) => (n.attrs.look === 'todo' ? set(tr, n, at, { done: !n.attrs.done }) : null)), next), note: () => this.note(),
    };
    return [
      inputRules({ rules: signs }),
      keymap({
        Enter: enter, 'Shift-Enter': (s, go) => { go?.(s.tr.insertText('\n')); return true; },
        ...Object.fromEntries(['Backspace', 'Shift-Backspace', 'Mod-Backspace', 'Alt-Backspace', 'Ctrl-h', 'Ctrl-Alt-Backspace'].map((k) => [k, back])), ...Object.fromEntries(['Delete', 'Mod-Delete', 'Alt-Delete', 'Ctrl-d', 'Alt-d'].map((k) => [k, ahead])),
        Tab: depth(1), 'Shift-Tab': depth(-1), 'Alt-ArrowUp': shift(-1), 'Alt-ArrowDown': shift(1),
        'Mod-b': mark('b'), 'Mod-i': mark('i'), 'Mod-e': mark('c'), 'Mod-Shift-x': mark('s'), 'Mod-Shift-h': mark('m'),
        'Mod-Alt-m': () => this.note(), 'Mod-Alt-r': () => this.comes(), 'Mod-Shift-Enter': () => this.apart(), 'Mod-a': whole,
        'Mod-Enter': chainCommands(line((n, at, tr) => (n.attrs.look === 'todo' ? set(tr, n, at, { done: !n.attrs.done }) : null)), next), 'Mod-Shift-.': () => { this.bare(); return true; },
        'Mod-Alt-1': look('h1'), 'Mod-Alt-2': look('h2'), 'Mod-Alt-3': look('h3'), 'Mod-.': chainCommands((state, go) => { const { $from, empty } = state.selection, n = $from.parent; if (!empty || n.type.name !== 'line' || !this.may(this.among(n.attrs.id)!, itemOn(n))) return false; if (go) this.unfold(n.attrs.id); return true; }, line((n, at, tr) => set(tr, n, at, { fold: !n.attrs.fold }))),
        'Mod-l': () => { this.seek(); return true; },
        'Mod-=': () => this.hand!.step(1), 'Mod-+': () => this.hand!.step(1), 'Mod--': () => this.hand!.step(-1), 'Mod-_': () => this.hand!.step(-1), 'Mod-0': () => this.hand!.step(0),
      }),
      keymap({ ...baseKeymap, Enter: chainCommands(enter, baseKeymap.Enter) }),
      this.names(), this.shown(), this.sums(),
    ];
  }
  /** What can be done where the pencil is, by the names the lists of it know (does.ts). */
  private acts: Record<string, Command> = {};
  act(name: string): boolean {
    if (this.order.length && !this.view.hasFocus()) return false;
    if (!this.view.hasFocus() && this.view.state.selection.$head.parent.type.name !== 'line') this.write();
    this.focus();
    return this.acts[name]?.(this.view.state, (tr) => this.view.dispatch(tr), this.view) ?? false;
  }
  /** Every line has a name of its own: one that was split or pasted gets a new one. */
  private names(): Plugin {
    return new Plugin({
      // What one reads stays whole, whatever is taken out around it.
      filterTransaction: (tr) => { if (!tr.docChanged || tr.getMeta('memory') || !this.order.length) return true; let n = 0; tr.doc.forEach((s) => s.forEach((x) => { if (x.type.name === 'theirs') n++; })); return n === this.order.length; },
      appendTransaction: (trs, old, state) => {
        if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta('memory'))) return null;
        const seen = new Set<string>();
        let tr: Transaction | null = null;
        state.doc.descendants((n, at) => { if (n.type.name !== 'line') return true; if (!n.attrs.id || seen.has(n.attrs.id)) (tr ??= state.tr).setNodeMarkup(at, null, { ...n.attrs, id: newId(), made: Date.now() }); seen.add(n.attrs.id); return false; });
        return this.closed(old, state, tr);
      },
    });
  }
  /** What is selected over the edge of an outline is taken out line by line: words of one are not joined to those of another. */
  private wipe(e?: KeyboardEvent): boolean {
    const { state } = this.view, { from, to, $from, $to, empty } = state.selection, out = !!e && /^(Backspace|Delete)$/.test(e.key), writes = !e || out || e.key === 'Enter' || (e.key.length === 1 && (!(e.ctrlKey || e.metaKey) || e.getModifierState('AltGraph')));
    if (empty || !writes || $from.depth < 2 || $to.depth < 2 || $from.parent.attrs.on === $to.parent.attrs.on) return false;
    const { tr } = state, all: { at: number; end: number }[] = [];
    state.doc.nodesBetween(from, to, (n, at) => { if (n.type.name === 'line') all.push({ at, end: at + 1 + n.content.size }); return n.type.name !== 'line'; });
    for (const { at, end } of all.reverse()) if (at < from || to < end) tr.delete(Math.max(at + 1, from), Math.min(end, to)); else if (tr.doc.resolve(at).parent.childCount === 1) tr.replaceWith(at, end + 1, this.blank()); else tr.delete(at, end + 1);
    this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from)).scrollIntoView());
    if (out) e!.preventDefault();
    return out;
  }
  /** What stands open under an item is there as long as that is: with it gone, it is only not seen here any more. Everything in it taken out, there is a line to write on. */
  private closed(old: EditorState, state: EditorState, tr: Transaction | null): Transaction | null {
    const was = new Set<string>(), open = new Set<string>(), steps: ((t: Transaction) => void)[] = [];
    old.doc.forEach((s) => s.forEach((n) => { if (n.type.name === 'line' && n.attrs.open) was.add(itemOn(n)); }));
    state.doc.forEach((sheet, at) => {
      const all = stood(sheet, at), out = new Set<Stood>(), shut = new Set<Stood>();
      let left = sheet.childCount;
      all.forEach((x, k) => {
        const { node: n, pos } = x, to = itemOn(n);
        if (x.lost || (x.host && (out.has(x.host) || shut.has(x.host)))) { out.add(x); const last = !--left; steps.push((t) => { if (last) t.replaceWith(pos, pos + n.nodeSize, this.blank()); else t.delete(pos, pos + n.nodeSize); }); return; }
        if (!n.attrs.open) return;
        if (to && !open.has(to) && (all[k + 1]?.host === x || was.has(to))) { open.add(to); if (all[k + 1]?.host !== x) steps.push((t) => t.insert(pos + n.nodeSize, this.firstOf(to))); return; }
        shut.add(x);
        steps.push((t) => t.setNodeMarkup(pos, null, { ...t.doc.nodeAt(pos)!.attrs, open: false }));
      });
    });
    for (const f of steps.reverse()) f(tr ??= state.tr);
    return tr;
  }
  /** The pencil has been put down on this page: until then it is on no line of it. */
  private down = false;
  /** Which line the pencil is on, and what is folded away under another. */
  private shown(): Plugin {
    return new Plugin({
      props: {
        decorations: (state) => {
          const out: Decoration[] = [], here = this.down && state.selection.$head.depth >= 2 ? state.selection.$head.before(2) : -1;
          state.doc.forEach((sheet, off) => {
            const page = sheet.attrs.page as string, said = /^[to]:/.test(page) ? { notes: this.shows(page, 'notes'), refs: this.shows(page, 'refs') } : null, every = stood(sheet, off);
            let block = '', from = 0, waits = 0, old = false, off2 = false, day = '', today = dayOf(Date.now()), all: Stood[] = [], next = 0;
            const number = (): void => { if (waits) { const n = waits, key = block, on = this.opened.has(key) || this.entire; if (!this.entire) out.push(Decoration.widget(from, () => h('button.knows', { class: `knows${on ? ' on' : ''}`, contenteditable: 'false', 'data-block': key, title: on ? 'Put away what was written here before' : 'Show what was written here before' }, n), { key: `${key} ${n} ${on}`, side: -1, ignoreSelection: true })); } };
            // The lines between two of their paragraphs, or all of a page.
            const lines = (): void => {
              // Each outline that stands open among them counts for itself.
              const each = new Map<Stood | null, Shape[]>(), gone = new Set<Stood | null>();
              for (const { host, id, node: { attrs: { depth, look } } } of all) { const own = each.get(host); if (own) own.push({ id, depth, look }); else each.set(host, [{ id, depth, look }]); }
              const count = new Map([...each.values()].flatMap((own) => [...numbers(own)]));
              let shut = 0;
              all.forEach((x, i) => {
                const { node: n, pos, host, base } = x, more: Record<string, string> = {}, { look, depth, fold } = n.attrs, first = !depth && !host;
                if (first) {
                  old = this.old(n) && !bare(n); if (old) waits++;
                  off2 = !!said && !bare(n) && !this.wrote.has(n.attrs.id) && !(said.refs && n.attrs.things.length) && !(said.notes && (n.content.size || !n.attrs.things.length));
                  // The day is said where it changes.
                  if (said && !this.order.length && !off2 && !bare(n)) { const d = dayOf(n.attrs.made); if (d !== day && d !== today) more['data-when'] = ago(n.attrs.made); day = d; }
                }
                const away = i < shut || off2 || (old && !this.entire && !this.opened.has(block)) || (this.bones && pos !== here && (gone.has(host) || !!depth || !(rank(look) || (itemOn(n) && this.opens(page)))));
                if (away) gone.add(x);
                if (i >= shut && fold) shut = reached(all, i);
                const as = [away && 'away', !away && old && 'old', pos === here && 'here', rank(look) > 0 && depth > 0 && 'within', shut > i + 1 && fold && 'more', host && 'part', !old && more['data-when'] && 'dated'].filter(Boolean).join(' ');
                if (old && !away && first) more['data-when'] = dayName(dayOf(n.attrs.made));
                const style = [count.has(x.id) && `--n: "${count.get(x.id)}."`, host && `--b: ${base}; --rails: ${rails(x)}`].filter(Boolean).join('; ');
                if (style) more.style = style;
                const back = away ? '' : mem.lines.get(x.id)?.back;
                if (back) out.push(Decoration.widget(endOf(x) - 1, () => h('button.comes', { contenteditable: 'false', tabindex: '-1', title: `Comes back ${until(back)}. Press, and it does not.`, onmousedown: (e: Event) => e.preventDefault(), onclick: () => mem.change([['line', x.id, { back: '', gap: 0 }]]) }, sign(SIGNS.past)), { side: 2, key: `comes ${back}`, ignoreSelection: true }));
                if (as || Object.keys(more).length) out.push(Decoration.node(pos, endOf(x), { ...(as ? { class: as } : {}), ...more }, { base }));
              });
              all = [];
            };
            sheet.forEach((n, o) => {
              if (n.type.name === 'line') { all.push(every[next++]); return; }
              lines(); number(); block = n.attrs.key; from = off + 1 + o + n.nodeSize; waits = 0; old = false;
            });
            lines(); number();
          });
          return DecorationSet.create(state.doc, out);
        },
      },
    });
  }

  /** What is worked out in the lines, shown after them, and the numbers it hangs on, each to be pulled. In what the turtle is told every number is. */
  private sums(): Plugin<DecorationSet> {
    const work = (doc: PMNode): DecorationSet => {
      const out: Decoration[] = [], number = (pos: number, { from, to }: Num): void => { out.push(Decoration.inline(pos + 1 + from, pos + 1 + to, { class: 'num', title: 'Pull to change it' })); };
      doc.forEach((sheet, off) => {
        let any = false;
        sheet.forEach((n, at) => { if (n.type.name !== 'line') return; if (/^code:(turtle|logo)$/.test(n.attrs.look)) for (const x of numbersIn(n.textContent)) number(off + 1 + at, x); else any ||= !isCode(n) && n.textContent.includes('='); });
        if (!any || this.order.length) return;
        const all = stood(sheet, off), found = sums(all.map((x): SumRow => ({ text: isCode(x.node) ? '' : x.node.textBetween(0, x.node.content.size, '', '\uFFFC'), depth: deep(x), ends: bare(x.node) || rank(x.node.attrs.look) > 0 || x.node.attrs.look === 'hr' })));
        found.forEach((s, i) => {
          if (!s) return;
          const { pos, node: n } = all[i];
          for (const x of s.nums) number(pos, x);
          if (s.says) { const own = /=\s*$/.test(n.textContent); out.push(Decoration.widget(pos + 1 + n.content.size, () => h('span.sum', { contenteditable: 'false' }, `${/\s$/.test(n.textContent) ? '' : ' '}${own ? '' : '= '}${s.says}`), { side: 1, key: `sum ${s.says} ${own}`, ignoreSelection: true })); }
        });
      });
      return DecorationSet.create(doc, out);
    }, plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({ state: { init: (_, s) => work(s.doc), apply: (tr, had) => (tr.docChanged ? work(tr.doc) : had) }, props: { decorations: (s) => plugin.getState(s) } });
    return plugin;
  }

  /** "#li…": what goes by that name, offered beside the caret; the one chosen stands in its place. */
  private name(from: number): void {
    const start = from - (this.said(from - 1) === '[' ? 1 : 0);
    this.picked('#', from, (to, head) => this.view.dispatch(this.view.state.tr.replaceWith(start, head, [schema.nodes.place.create({ to }), schema.text(' ')])));
  }
  private said(at: number): string { const { doc } = this.view.state; return at >= 0 && at < doc.content.size ? doc.textBetween(at, at + 1, '', ' ') : ''; }
  /** What goes by the words after a sign, beside it, for as long as the sign stands there; and what becomes of the one that is chosen. */
  private picked(sign: '#' | '/', from: number, chosen: (to: string, head: number, go?: () => void) => void): void {
    if (!this.host.pick || !(sign === '/' ? '/' : '#[').includes(this.said(from) || ' ')) return;
    const box = this.view.coordsAtPos(from + 1);
    this.picks = this.host.pick(this, sign, new DOMRect(box.left, box.top, 1, box.bottom - box.top), (to, go) => {
      if (this.view.isDestroyed) return;
      this.focus();
      const { head } = this.view.state.selection;
      if (to && head > from) chosen(to, head, go);
    });
  }
  /** What is selected becomes an outline of its own and stands here by its name: some words as that name, lines with all that is under them; with nothing selected, the line one is on. */
  apart(): boolean {
    this.flush();
    const { selection: { $from, $to, empty, from, to }, tr } = this.view.state, n = $from.parent, some = !empty && $to.parent === n && !(from === $from.start() && to === $from.end()) ? squash(n.textBetween($from.parentOffset, $to.parentOffset, '', ' ')) : '', run = this.run(this.view.state);
    if (this.order.length || n.type.name !== 'line' || !run) return false;
    if (some) {
      const id = newId(), pos = [...mem.libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null), had = [...mem.libraries.values()].find((l) => !l.gone && l.name.toLowerCase() === some.toLowerCase());
      if (!had) mem.change([['place', id, { name: cut(some, 200), pos: between(pos, null), made: Date.now() }]], { goes: true });
      this.view.dispatch(tr.replaceWith(from, to, schema.nodes.place.create({ to: `l:${had?.id ?? id}` }))); this.flush();
      return true;
    }
    const ids = run.nodes.slice(run.i, run.j + 1).map((x) => x.attrs.id as string).filter((id) => mem.line(id) && !itemOf(mem, mem.line(id)!.words));
    if (!ids.length || !ids.some((id) => mem.line(id)!.words || mem.line(id)!.things.length)) return false;
    mem.change(apart(mem, ids, wordsOfLine).ops);
    return true;
  }
  /** A table with nothing in it yet, on the line one is on, and the pencil in its first cell. */
  private table(): boolean {
    if (this.view.state.selection.$head.parent.type.name !== 'line' || this.order.length) return false;
    const id = newId();
    mem.change([['thing', id, { kind: 'piece', mime: 'table', words: EMPTY_TABLE, made: Date.now() }]], { goes: true });
    this.addThings([id]); this.flush();
    requestAnimationFrame(() => beginTable(this.view.dom.querySelector(`.table[data-thing="${id}"]`)));
    return true;
  }
  /** The line one is on comes back tomorrow, and then ever more rarely; asked again, it does not. */
  comes(): boolean {
    this.flush();
    const { $head } = this.view.state.selection, l = $head.parent.type.name === 'line' ? mem.line($head.parent.attrs.id) : undefined;
    if (this.order.length || !l || !(l.words || l.things.length)) return false;
    mem.change([['line', l.id, l.back ? { back: '', gap: 0 } : asks()]]);
    return true;
  }
  /** “/”: what the line can become, what can be put in it, and anything else by its name. What was typed to find it goes. */
  private offer(from: number): void {
    this.picked('/', from, (to, head, go) => { this.view.dispatch(this.view.state.tr.delete(from, head)); if (go) go(); else this.act(to); });
  }
  /** What has been typed since the sign, for the list to narrow by. After “/” a space ends it, so that one can be typed between two words. */
  sinceSign(sign: '#' | '/' = '#'): string | null { const { $head } = this.view.state.selection, m = (sign === '/' ? /(?:^|\s)\/((?:[^/\s][^/\n]{0,24})?)$/ : /(?:#|\[\[)([^#[\]\n]{0,60})$/).exec($head.parent.textBetween(0, $head.parentOffset, '', ' ')); return m ? m[1] : null; }
  forget(l: LineView): void { this.lines.delete(l); }

  // the foot ----------------------------------------------------------------------------------------------------------

  /** What belongs to the page without being written on it (foot.ts). */
  readonly feet = new Set<Foot>();
  private cite(): void { for (const f of this.feet) f.soon(); }
}
/** What is said about an outline or a thing: in words, by leading elsewhere, or on the pieces of it. */
type Kind = 'notes' | 'refs' | 'pieces';
/** Where what was said before, or elsewhere, is shown. */
const TOLD = ':is(.life, .beneath, .pieces-said)';
type Landing = ({ how: 'on'; id: string; thing?: string } | { how: 'about' } | { how: 'row'; id: string; by: string; after: boolean } | { how: 'line'; id: string; after: boolean; depth: number; on: string; size?: number } | { how: 'block'; key: string } | { how: 'loose'; x: number }) & { mark: [number, number, number, number] };

/** Beside the lines of an outline that stands open in another, from its item down: a thin line in its colour, one for each it is in. */
const rails = (x: Stood): string => [x, ...hostsOf(x)].filter((y) => y.host).map((y) => { const lib = mem.libraries.get(y.on.slice(2)), c = `oklch(from var(--paper) calc(l - .17 * sign(l - .5)) .09 ${lib ? hueOf(lib) : 80})`; return `linear-gradient(${c}, ${c}) calc(${y.base - 1} * var(--step) + 6px) 0 / 2px 100% no-repeat`; }).join(', ');
/** The items a line stands under. */
const hostsOf = (x: Stood): Stood[] => { const out: Stood[] = []; for (let up = x.host; up; up = up.host) out.push(up); return out; };
const hosted = (x: Stood, ids: string[]): boolean => hostsOf(x).some((up) => ids.includes(up.id));

/** What something says, whichever of its parts was put in first. */
const told = (x: unknown): string => JSON.stringify(x && typeof x === 'object' ? Object.entries(x).sort() : x);
/** A line that only marks words of what one reads. */
const only = (n: PMNode): boolean => n.type.name === 'line' && !n.content.size && !n.attrs.things.length && n.attrs.at?.w === 1;
/** Nothing on it: only a place to write. A line that marks words of a document has those. */
const bare = (n: PMNode): boolean => n.type.name === 'line' && !n.content.size && !n.attrs.things.length && n.attrs.look !== 'hr' && n.attrs.at?.w !== 1;
function find(doc: PMNode, at: Caret): number | null {
  let pos: number | null = null;
  doc.descendants((n, p) => { if (n.type.name === 'line' && n.attrs.id === at.line) pos = p + 1 + Math.min(at.at, n.content.size); return n.type.name !== 'line' && pos === null; });
  return pos;
}

// how each is drawn ---------------------------------------------------------------------------------------------------

/**
 * Whether something is done to a part of the page that is not its words: a name, a table, a picture. Of what is copied, cut and
 * put in there only what is chosen within that part: with all of the page chosen, the browser says it of the first line's frame.
 */
function ownWay(e: Event, page: HTMLElement): boolean {
  if (!/^(copy|cut|paste)$/.test(e.type)) return !/^drag|^drop/.test(e.type);
  let part: HTMLElement | null = null;
  for (let n = e.target as HTMLElement | null; n && n !== page; n = n.parentElement) if (n.matches('input, textarea, [contenteditable]')) part = n;
  const s = getSelection();
  return !!part && ((e.target as HTMLElement).matches('input, textarea') || !s || (part.contains(s.anchorNode) && part.contains(s.focusNode)));
}

class SheetView implements NodeView {
  dom: HTMLElement; contentDOM: HTMLElement;
  private page: Page; private at: string; private node: PMNode;
  private asked: HTMLElement | null = null; private pieces: HTMLElement | null = null;
  constructor(n: PMNode, page: Page) {
    const at = n.attrs.page as string, day = at.startsWith('d:') ? at.slice(2) : '', about = at[0] === 'o' ? mem.libraries.get(at.slice(2)) : undefined;
    this.page = page; this.at = at; this.node = n;
    this.contentDOM = h('div.lines');
    let head: HTMLElement | null = null;
    if (day) head = h('header', { contenteditable: 'false' }, h('button.date', { 'data-day': day, draggable: true, ondragstart: (e: DragEvent) => { e.stopPropagation(); pickUp(e, { lines: [], things: [], place: at }); } }, ink(h('b', null, dayName(day).split(' ')[0]), ' ', h('span', null, dayName(day).replace(/^\S+ /, '')))), h('span', null, ink(`${LATER}${day === dayOf(Date.now()) ? '' : ` · ${howFar(day)}`}`)));
    if (/^[to]/.test(at)) { this.asked = h('div.asked'); page.about.add(this); }
    if (about) {
      const own = `l:${about.id}`, now = (): string => mem.libraries.get(about.id)?.name ?? '', save = (): void => { const to = squash(name.textContent ?? ''); if (to !== now() && (to || !mem.page(own).length)) mem.change([['place', about.id, { name: to }]]); else if (!to) name.textContent = now(); };
      const name = h('h1', { contenteditable: 'plaintext-only', spellcheck: false, 'data-name': 'Name it, or paste or drop anything',
        onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (cmd(e) && e.altKey && e.code === 'KeyM') { e.preventDefault(); save(); page.note(); } else if (cmd(e) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); getSelection()!.selectAllChildren(name); /* The name, not the page it stands in. */ } else if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.shiftKey)) { e.preventDefault(); save(); page.begin(); } },
        // Text of several lines is not a name: it is the outline.
        onpaste: (e: ClipboardEvent) => { const g = given(e.clipboardData!), text = g.text.trim(); if (mem.page(own).length || (!/\n/.test(text) && !g.files.length && !g.image)) return; e.preventDefault(); save(); page.begin(); page.paste(e); },
        onblur: save }, about.name);
      head = h('header.library', { contenteditable: 'false', style: { '--h': String(hueOf(about)) } }, name, this.asked);
    }
    this.dom = h('section.sheet', { class: about ? 'sheet notes' : 'sheet', 'data-page': at, style: about ? { '--h': String(hueOf(about)) } : undefined }, head ?? (this.asked && h('header.of', { contenteditable: 'false' }, this.asked)), this.contentDOM);
    if (at[0] === 'l') { this.foot = new Foot(at, page); page.feet.add(this.foot); this.dom.append(this.foot.el); }
    this.tell(); this.blank();
  }
  update(n: PMNode): boolean { if (!n.sameMarkup(this.node)) return false; this.node = n; this.blank(); return true; }
  /** Nothing is on it. Said here and not found by the style sheet, for which the browser would look at every line again whenever one is added. */
  private blank(): void { this.dom.toggleAttribute('data-blank', this.node.childCount === 1 && bare(this.node.child(0))); }
  private foot: Foot | null = null;
  private every = false;
  /** What there is of it, in words to press: each kind is shown, or put away, by its own. */
  tell(): void {
    if (!this.asked) return;
    const { at, page } = this, outline = at[0] === 'o', up = outline ? itemIn(mem, `l:${at.slice(2)}`) : [], all = mem.page(at).filter(({ line: l, depth }) => !depth && (l.words || l.things.length) && l.at?.x === undefined).map(({ line }) => line), refs = all.filter(isRef).length, notes = all.filter((l) => l.words).length, on = outline ? life(mem, `l:${at.slice(2)}`).filter((s) => s.how === 'part').length : 0;
    const word = (kind: Kind, n: number, says: string, tip: string): HTMLElement => h('button', { class: page.shows(at, kind) ? 'on' : undefined, 'aria-pressed': String(page.shows(at, kind)), title: tip, onclick: () => page.turn(at, kind) }, ink(`${n} ${says}`)), many = (n: number, one: string): string => (n === 1 ? one : `${one}s`);
    this.asked.replaceChildren(...(!outline && !(refs && notes) ? [] : [
      notes ? word('notes', notes, many(notes, 'note'), outline ? 'Written about it' : 'Written') : null,
      refs ? word('refs', refs, many(refs, 'reference'), 'Links and files put with it') : null,
      on ? word('pieces', on, 'on its pieces', 'Written on the pictures, films and pages in it') : null,
      // The outlines it is an item of.
      ...up.slice(0, this.every ? up.length : 3).map(({ page: p, line }, i) => h('button.in', { title: 'Go to where it stands', onclick: () => page.host.go(`n:${line}`, 'here') }, ink(`${i ? '' : 'in '}${placeName(p)}`))),
      up.length > 3 && !this.every ? h('button.in', { title: 'All it is in', onclick: () => { this.every = true; this.tell(); } }, ink(`and ${up.length - 3} more`)) : null,
      // Last, since it is seen only under the pointer: nothing stands after its empty place.
      outline && !notes ? h('button.none', { title: 'Write about the outline itself', onclick: () => page.note() }, ink('note')) : null,
    ].filter((x): x is HTMLElement => !!x)));
    this.dom.classList.toggle('open', !outline || page.shows(at, 'notes') || page.shows(at, 'refs'));
    if (!outline) return;
    const list = on && page.shows(at, 'pieces') ? onPieces(`l:${at.slice(2)}`) : null;
    this.pieces?.remove(); this.pieces = list;
    if (list) this.dom.append(list);
  }
  stopEvent(e: Event): boolean { return !this.contentDOM.contains(e.target as Node) && ownWay(e, this.page.view.dom); }
  ignoreMutation(m: ViewMutationRecord): boolean { return !this.contentDOM.contains(m.target); }
  destroy(): void { this.page.about.delete(this); if (this.foot) { this.foot.close(); this.page.feet.delete(this.foot); } }
}

const SAID = ['away', 'old', 'here', 'within', 'more', 'dated', 'part', 'makes'];
export class LineView implements NodeView {
  dom: HTMLElement; contentDOM: HTMLElement; node: PMNode;
  readonly getPos: () => number | undefined;
  readonly row: HTMLElement; private chip: HTMLElement | null = null;
  private page: Page;
  constructor(node: PMNode, _view: EditorView, getPos: () => number | undefined, page: Page) {
    this.node = node; this.getPos = getPos; this.page = page;
    this.contentDOM = h('div.words');
    this.row = h('div.row', { contenteditable: 'false' });
    this.dom = h('div.line', null, h('span.grip', { contenteditable: 'false', draggable: true, tabindex: '-1', onmousedown: (e: Event) => e.stopPropagation(), onclick: () => this.gripped() }), this.row, this.contentDOM);
    this.look(); this.makes();
  }
  get isLoose(): boolean { return this.node.attrs.at?.x !== undefined; }
  /** How far in the outline begins that it is in, where that stands. */
  private base = 0;
  update(node: PMNode, said: readonly Decoration[] = []): boolean {
    if (node.type !== this.node.type || node.attrs.id !== this.node.attrs.id) return false;
    const was = this.node, base = said.reduce((n, d) => d.spec.base ?? n, 0);
    this.node = node;
    // It stands further in, or out: its pictures have another width a moment later.
    if (base !== this.base) { this.base = base; requestAnimationFrame(() => { if (this.dom.isConnected) this.lay(); }); }
    if (was.attrs !== node.attrs || !was.content.size !== !node.content.size || itemOn(was) !== itemOn(node)) this.look();
    if (was.content !== node.content || was.attrs.look !== node.attrs.look) this.makes();
    return true;
  }
  /** What the words of a line are for: a formula, set; or what the turtle draws when it is told them. */
  private made: Made | null = null;
  private makes(): void {
    const kind = /^code:(math|maths|tex|latex)$/.test(this.node.attrs.look) ? 'maths' : /^code:(turtle|logo)$/.test(this.node.attrs.look) ? 'turtle' : '';
    if (this.made && this.made.kind !== kind) { this.made.el.remove(); this.made = null; }
    this.dom.classList.toggle('makes', !!kind);
    if (!kind) return;
    void import('./made.ts').then(({ make }) => { if (!this.page.view || this.page.view.isDestroyed) return; if (!this.made) { this.made = make(kind); this.made.el.addEventListener('mousedown', (e) => { if (kind === 'maths') { e.preventDefault(); this.page.write({ line: this.node.attrs.id, at: this.node.content.size }); } }); this.contentDOM.after(this.made.el); } this.made.say(this.node.textContent); });
  }
  private look(): void {
    const { id, depth, look, done, fold, size, things, at } = this.node.attrs, el = this.dom, spot = at as Spot | null;
    el.dataset.line = id;
    // What the page says of it (folded away, written before, where the pencil is) is not this line's to take off.
    const said = SAID.filter((c) => el.classList.contains(c)), [kind, lang] = (look as string).split(':');
    if (lang) el.dataset.lang = lang; else delete el.dataset.lang;
    el.className = ['line', kind, ...said, done && 'done', fold && 'fold', things.length && 'has', this.isLoose && 'loose', !this.node.content.size && 'empty', spot?.block && 'on', spot?.w === 1 && !this.node.content.size && 'only', this.isLoose && spot?.w && 'sized', this.page.takes(this.node) && 'item', openOn(this.node) && 'open'].filter(Boolean).join(' ');
    el.style.setProperty('--d', String(depth));
    if (size === 1) el.style.removeProperty('--z'); else el.style.setProperty('--z', String(size));
    for (const k of ['--x', '--y', '--w', 'position-anchor', 'anchor-name']) el.style.removeProperty(k);
    // Beside another line: held to it by name, wherever that line goes.
    if (this.isLoose) { const up = mem.lines.get(id)?.up || this.over(); el.style.setProperty('--x', `${spot!.x}px`); el.style.setProperty('--y', `${spot!.y ?? 0}px`); el.style.setProperty('position-anchor', `--n${up}`); if (spot!.w) el.style.setProperty('--w', `${spot!.w}px`); } else el.style.setProperty('anchor-name', `--n${id}`);
    const t = spot?.t, film = t !== undefined ? things.find((x: string) => /film|sound/.test(mem.things.get(x)?.kind ?? '')) ?? spot?.slug : undefined;
    this.chip?.remove(); this.chip = null;
    if (film) { this.chip = h('button.moment', { contenteditable: 'false', 'data-at': t, 'data-of': film, title: `Go to ${clock(t!)}` }, clock(t!)); el.insertBefore(this.chip, this.contentDOM); el.classList.add('timed'); }
    this.lay();
  }
  private over(): string { const at = this.getPos(); if (at === undefined) return ''; const $at = this.page.view.state.doc.resolve(at); for (let i = $at.index() - 1; i >= 0; i--) { const n = $at.parent.child(i); if (n.type.name === 'line' && n.attrs.at?.x === undefined) return n.attrs.id; } return ''; }
  /** What is written on a spot of its pictures and films is seen on them: also the first note, written in another window. */
  noted(): void { for (const el of this.row.querySelectorAll<HTMLElement>('figure.picture, figure.film')) { const t = mem.things.get(el.dataset.thing!); if (t && el.clientWidth > 140) writeOn(el, t, { line: this.node.attrs.id }, false); } }
  /** The things of the line, for the width there is. */
  lay(): void {
    // A line that only remembers a moment shows the time, not the film again.
    const spot = this.node.attrs.at as Spot | null, things = spot?.t !== undefined && this.node.content.size ? [] : this.node.attrs.things as string[], free = this.isLoose && !this.page.el.classList.contains('narrow'), width = free ? spot!.w ?? 200 : widthOf(this.row);
    if (!things.length) { if (this.row.firstChild) this.row.replaceChildren(); this.row.dataset.key = ''; this.knows(); return; }
    if (!width) { requestAnimationFrame(() => { if (this.row.clientWidth) this.lay(); }); return; }
    const said = /^[to]/.test(this.dom.closest<HTMLElement>('.sheet')?.dataset.page ?? ''), grids = things.filter((id) => mem.things.get(id)?.mime === 'table');
    if (grids.length && writing(this.row)) return;
    layRow(this.row, things, width, this.node.attrs.wide, free ? 1 : this.page.room(this.row), said ? 'small' : this.node.attrs.depth || this.base || this.isLoose ? 'under' : 'whole');
    this.noted();
    this.page.rechosen(this.row, this.node.attrs.id);
    for (const id of grids) { const el = this.row.querySelector<HTMLElement>(`.table[data-thing="${id}"]`); if (el) tableIn(el, id, (after) => this.beyond(after)); }
    player.dress(this.row);
    this.knows();
  }
  /** Out of a table with the keys: to the words of its line, or the line after it; upwards, to the one before. */
  private beyond(after: boolean): void {
    const at = this.getPos(), { doc } = this.page.view.state;
    if (at === undefined) return;
    if (!after) { const $at = doc.resolve(at), had = $at.nodeBefore; if (had?.type.name === 'line') this.page.write({ line: had.attrs.id, at: had.content.size }); else this.page.write({ line: this.node.attrs.id, at: 0 }); return; }
    const next = doc.nodeAt(at + this.node.nodeSize);
    if (this.node.content.size || next?.type.name !== 'line') this.page.write({ line: this.node.attrs.id, at: this.node.content.size }); else this.page.write({ line: next.attrs.id, at: 0 });
  }
  /** The number at each of its things, and at the line itself: what is remembered of it from elsewhere; and that, unrolled, when it is asked for. */
  knows(): void {
    const id = this.node.attrs.id as string, l = mem.lines.get(id), show = l?.show ?? [], told: Said[] = [], own: Said[] = [];
    this.number?.remove(); this.number = null;
    for (const el of this.row.querySelectorAll<HTMLElement>('[data-thing]')) {
      const key = `t:${el.dataset.thing}`, n = l && count(key, id);
      el.querySelector(':scope > .knows')?.remove();
      if (n) el.append(n);
      // What was put with it here, and is not on its face, is under it.
      if (l) own.push(...waiting(mem, key, id).own.filter((s) => mem.lines.get(s.line)?.at?.x === undefined).map((s) => ({ ...s, part: el.dataset.thing! })));
      if (n && show.includes(el.dataset.thing!)) { const drawn = el.matches('.picture, .film') && el.clientWidth > 140; told.push(...waiting(mem, key, id).rest.filter((s) => !(drawn && s.how === 'on' && mem.lines.get(s.line)?.at?.x !== undefined))); }
    }
    if (l && (l.same || mem.twins.has(id) || mem.uses.has(`n:${id}`))) {
      this.number = count(`n:${id}`, id);
      if (this.number) { this.dom.append(this.number); if (show.includes(id)) told.push(...waiting(mem, `n:${id}`, id).rest); }
    }
    const box = unrolled(told), below = beneath(own.sort((a, b) => a.at - b.at), (l?.things.length ?? 0) > 1);
    this.life?.remove(); this.life = box;
    if (box) this.dom.append(box);
    this.below?.remove(); this.below = below;
    if (below) this.row.after(below);
    this.apart?.remove(); this.apart = l ? otherwise(l) : null;
    if (this.apart) this.contentDOM.after(this.apart);
  }
  private apart: HTMLElement | null = null;
  private below: HTMLElement | null = null;
  private number: HTMLElement | null = null;
  private life: HTMLElement | null = null;
  private gripped(): void {
    const at = this.getPos();
    if (at === undefined) return;
    const { id, look, done, fold } = this.node.attrs, tr = this.page.view.state.tr;
    // The box of something to do is ticked; the dot of a line with others under it folds them, and that of an outline opens it.
    if (look !== 'todo' && this.page.takes(this.node)) { this.page.unfold(id); return; }
    this.page.view.dispatch(tr.setNodeMarkup(at, null, { ...this.node.attrs, ...(look === 'todo' ? { done: !done } : { fold: !fold }) }));
  }
  stopEvent(e: Event): boolean { return !this.contentDOM.contains(e.target as Node) && ownWay(e, this.page.view.dom); }
  ignoreMutation(m: ViewMutationRecord): boolean { return m.type !== 'selection' && !this.contentDOM.contains(m.target); }
  destroy(): void { this.page.forget(this); }
}

class TheirsView implements NodeView {
  dom: HTMLElement;
  constructor(n: PMNode, page: Page) {
    const b = page.block(n.attrs.key);
    this.dom = h('div.theirs', { contenteditable: 'false', 'data-key': n.attrs.key, 'data-level': b?.level || undefined }, b?.el ?? null);
  }
  stopEvent(e: Event): boolean { return !/^(drag|drop|copy|cut|paste)/.test(e.type); }
  ignoreMutation(): boolean { return true; }
}

/** What a place is called, in its colour. An outline has a mark before its name: where it is an item, it is opened by that. */
class PlaceView implements NodeView {
  dom: HTMLElement;
  constructor(n: PMNode) { const to = n.attrs.to as string; this.dom = named(h(`a.place.${{ l: 'library', n: 'line-place', t: 'thing-place', d: 'day' }[to[0]] ?? 'other'}`, { 'data-to': to, draggable: true, contenteditable: 'false' })); }
}
