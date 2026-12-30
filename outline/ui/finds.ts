// Find in the page in front (Ctrl F, ⌘F): a small bar at its top right. Every place the words stand is marked, the one
// one is at more strongly; "3 of 12"; Enter and the arrow down go to the next, Shift+Enter and the arrow up to the one
// before; Escape closes it and gives the caret back where it was. It looks through what the page says: its lines, what is
// written on its items, quotes, and the names of items, also in parts that are folded, which open when one comes to them.
// Everything there is, is searched with Ctrl K (the Library); this is only the page.
import { flat } from '../core/find.ts';
import { h, ink, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { nameOf } from './things.ts';
import type { Page } from './page.ts';

/** What is not the page's words: buttons, what a page says about itself in small signs, the bar itself. */
const NOT = 'button, .findbar, .knows, .acts, .itembar, .underbtn, script, style, [hidden], select, input, textarea, .tip';
/** Where one run of words ends and another begins. */
const BLOCK = '.words, p, li, td, th, pre, figcaption, h1, h2, h3, .ph, .who, .ink, blockquote, a.place, div, section';
const MOST = 2000;
const lit = (name: string, all: Range[]): void => { if (!('highlights' in CSS)) return; if (all.length) CSS.highlights.set(name, new Highlight(...all)); else CSS.highlights.delete(name); };

/** Every place some words stand in what an element says, in the order they are read. Letters are met whatever their case and accents. */
export function placesOf(root: HTMLElement, words: string): Range[] {
  const q = flat(words), out: Range[] = [];
  if (!q.trim()) return out;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest(NOT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let run: Text[] = [], block: Element | null = null;
  const done = (): void => {
    // The letters of a run, each with the node it is in: so words set in bold half-way are found.
    let said = ''; const at: [Text, number][] = [];
    for (const n of run) { const s = flat(n.data); if (s.length !== n.data.length) { for (let i = 0; i < n.data.length; i++) { const c = flat(n.data[i]) || ' '; said += c[0]; at.push([n, i]); } } else { said += s; for (let i = 0; i < s.length; i++) at.push([n, i]); } }
    for (let i = said.indexOf(q); i >= 0 && out.length < MOST; i = said.indexOf(q, i + q.length)) { const r = document.createRange(), [a, x] = at[i], [b, y] = at[i + q.length - 1]; r.setStart(a, x); r.setEnd(b, y + 1); out.push(r); }
    run = [];
  };
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) { const b = n.parentElement!.closest(BLOCK); if (b !== block) { done(); block = b; } run.push(n); }
  done();
  return out;
}
/** Items that are called by the words and say them nowhere in sight (a picture, a film): each is a place too, the item itself. */
export function namedBy(root: HTMLElement, words: string, had: Range[], name: (id: string) => string): Range[] {
  const q = flat(words).trim(), out: Range[] = [];
  if (!q) return out;
  for (const fig of root.querySelectorAll<HTMLElement>('[data-thing]')) {
    if (fig.closest(NOT) || fig.parentElement?.closest('[data-thing]') || !flat(name(fig.dataset.thing!)).includes(q) || had.some((r) => fig.contains(r.startContainer))) continue;
    const r = document.createRange(); r.selectNode(fig); out.push(r);
  }
  return out;
}
/** The item a place is, when it is one that was found by its name. */
const itemAt = (r: Range): HTMLElement | null => { const n = r.startContainer.childNodes[r.startOffset]; return r.startContainer === r.endContainer && r.endOffset === r.startOffset + 1 && n instanceof HTMLElement && n.matches('[data-thing]') ? n : null; };

export class Finds {
  readonly el: HTMLElement;
  private readonly input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': 'Find in this page', placeholder: 'Find in this page' });
  private readonly said = h('span.findn', { role: 'status' });
  private all: Range[] = [];
  private at = -1;
  private ringed: HTMLElement[] = [];
  private root: HTMLElement | null = null;
  private page: Page | null = null;
  /** Where the keys were, and what was selected, when it was opened. */
  private was: { el: HTMLElement | null; range: Range | null } = { el: null, range: null };
  private readonly seen = new MutationObserver(() => { clearTimeout(this.soon); this.soon = window.setTimeout(() => this.look(false), 120); });
  private soon = 0;
  constructor() {
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button.act', { 'aria-label': name, title: name, onmousedown: (e: Event) => e.preventDefault(), onclick: does }, sign(d));
    this.el = h('div.findbar', { role: 'search', hidden: true }, sign(SIGNS.find), this.input, this.said, act('Previous match', 'M4 10l4-4l4 4', () => this.step(-1)), act('Next match', 'M4 6l4 4l4-4', () => this.step(1)), h('button.findx', { onclick: () => this.close() }, ink('Close')));
    this.input.addEventListener('input', () => this.look(true));
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return; }
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); this.step(e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1); return; }
      // What is typed here is typed here: no other key of the window is meant, but those with ⌘ (Ctrl).
      if (!(e.metaKey || e.ctrlKey)) e.stopPropagation();
    });
  }
  get open(): boolean { return !this.el.hidden; }
  /** Opened over what `root` says, standing in `host`; asked again, the words in it are selected. `page`: the page it is, which opens what is folded; `top`: how far under the top of `host` it stands. */
  show(host: HTMLElement, root: HTMLElement, page: Page | null = null, top = 8): void {
    this.el.style.top = `${top}px`;
    const sel = getSelection(), picked = sel && !sel.isCollapsed && !this.el.contains(sel.anchorNode) ? String(sel).trim() : '';
    if (!this.open || this.root !== root) { const a = document.activeElement as HTMLElement | null; this.was = { el: a && a !== document.body && !this.el.contains(a) ? a : null, range: sel?.rangeCount && !this.el.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null }; }
    this.root = root; this.page = page;
    if (this.el.parentElement !== host) host.append(this.el);
    this.el.hidden = false;
    if (picked && picked.length < 80 && !picked.includes('\n')) this.input.value = picked;
    this.seen.disconnect(); this.seen.observe(root, { childList: true, subtree: true, characterData: true });
    this.input.focus(); this.input.select();
    this.look(true);
  }
  /** Put away: nothing is marked, and the caret is where it was. */
  close(): void {
    if (!this.open) return;
    this.el.hidden = true; this.seen.disconnect(); clearTimeout(this.soon);
    lit('found', []); lit('foundat', []);
    for (const el of this.ringed) el.classList.remove('found', 'foundat');
    this.ringed = []; this.all = []; this.at = -1;
    const { el, range } = this.was; this.was = { el: null, range: null };
    if (this.page && !this.page.view.isDestroyed && el && this.page.view.dom.contains(el)) { this.page.focus(); return; }
    if (el?.isConnected) el.focus({ preventScroll: true });
    if (range && range.startContainer.isConnected) { const s = getSelection()!; s.removeAllRanges(); s.addRange(range); }
  }
  /** The places anew; `first`: the one nearest below where one is, in sight, is the one one is at. */
  private look(first: boolean): void {
    if (!this.root?.isConnected) { this.close(); return; }
    const was = this.all[this.at];
    this.seen.disconnect();
    const said = placesOf(this.root, this.input.value), named = namedBy(this.root, this.input.value, said, (id) => { const t = mem.things.get(id); return t ? nameOf(t) : ''; });
    this.all = named.length ? [...said, ...named].sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b)) : said;
    if (first || !was) { const top = this.root.getBoundingClientRect().top; this.at = this.all.findIndex((r) => { const b = r.getBoundingClientRect(); return (b.width || b.height) && b.bottom >= top; }); if (this.at < 0 && this.all.length) this.at = 0; }
    else { const i = this.all.findIndex((r) => r.compareBoundaryPoints(Range.START_TO_START, was) >= 0); this.at = i < 0 ? this.all.length - 1 : i; }
    this.draw(first);
    this.seen.observe(this.root, { childList: true, subtree: true, characterData: true });
  }
  step(by: 1 | -1): void { const n = this.all.length; if (!n) return; this.at = (this.at + by + n) % n; this.draw(true); }
  private draw(go: boolean): void {
    const n = this.all.length, r = this.all[this.at];
    this.said.textContent = !this.input.value.trim() ? '' : n ? `${this.at + 1} of ${n}${n >= MOST ? '+' : ''}` : 'Not found';
    this.el.classList.toggle('none', !!this.input.value.trim() && !n);
    lit('found', this.all.filter((x) => x !== r && !itemAt(x))); lit('foundat', r && !itemAt(r) ? [r] : []);
    // An item found by its name has a ring: it has no words to mark.
    for (const el of this.ringed) el.classList.remove('found', 'foundat');
    this.ringed = this.all.flatMap((x) => { const el = itemAt(x); if (el) el.classList.add(x === r ? 'foundat' : 'found'); return el ? [el] : []; });
    if (!r || !go) return;
    // What is folded over it, or put away, opens for it.
    const on = itemAt(r) ?? r.startContainer.parentElement, line = on?.closest<HTMLElement>('[data-line]');
    if (line && this.page && (line.classList.contains('away') || !line.getClientRects().length)) this.page.bring(line.dataset.line!);
    for (let d = r.startContainer.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) (d as HTMLDetailsElement).open = true;
    requestAnimationFrame(() => { const el = itemAt(r) ?? r.startContainer.parentElement; if (!el?.isConnected) return; const b = r.getBoundingClientRect(), box = this.root!.getBoundingClientRect(); if (b.top < box.top + 70 || b.bottom > Math.min(box.bottom, innerHeight) - 40) el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }); });
  }
}
/** One for a window. */
export const finds = new Finds();
