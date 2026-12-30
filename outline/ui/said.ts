// All that was said of one item, everywhere, beside it in the viewer: a part for each outline it stands in, in each every
// note with its time, the latest first; a long one is cut, and opens where it stands. Under them the box one writes a new
// note in. The list scrolls by itself; nothing of it is left out (core/life.ts, `everything`).
import { between, newId } from '../core/bits.ts';
import { everything, type Note, type Told } from '../core/life.ts';
import { plain, typed } from '../core/words.ts';
import { elsewhere, h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { placeName } from './things.ts';

/** Past this many letters, or lines, a note is cut until it is asked for. */
const LONG = 220, LINES = 5;
const HOW: Record<Note['how'], string> = { on: '', spot: 'on a spot of it', with: 'beside it', under: 'under it', names: 'names it', part: 'on a part of it' };
const two = (n: number): string => String(n).padStart(2, '0'), MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "30 Dec 2026, 14:05". */
export const stamp = (at: number): string => { const d = new Date(at); return at ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}` : ''; };

export class Said {
  readonly list = h('div.saidlist', { tabindex: '-1', role: 'list', 'aria-label': 'Notes on this item' });
  /** Where a new note is written. */
  readonly pen = h('span.ink', { contenteditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Write a note', 'data-empty': 'Write a note…', spellcheck: false });
  readonly el = h('div.flynotes', null, this.list, h('div.notebox', null, this.pen));
  private readonly thing: string;
  private readonly line: string;
  /** Long ones that were opened. */
  private open = new Set<string>();
  private off: () => void;
  private soon = 0;

  /** `line`: the line it is looked at in; what is written here is written there. `go`: to a place. */
  constructor(thing: string, line: string, go: (to: string) => void) {
    this.thing = thing; this.line = line;
    this.pen.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.pen.blur(); } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.keep(); }
    });
    this.pen.parentElement!.addEventListener('click', (e) => { if (e.target === this.pen.parentElement) this.focus(); });
    this.list.addEventListener('click', (e) => {
      const more = elsewhere(e.target, 'button.showmore'), to = elsewhere(e.target, '[data-to]');
      if (more) { const id = elsewhere(more, '[data-note]')!.dataset.note!; if (this.open.has(id)) this.open.delete(id); else this.open.add(id); this.draw(); } else if (to) go(to.dataset.to!);
    });
    // One's own note on the item is changed where it stands; with nothing left in it, it is gone.
    this.list.addEventListener('keydown', (e) => { const own = elsewhere(e.target, '.saidnote.own p'); if (!own) return; e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); own.blur(); } });
    this.list.addEventListener('focusout', (e) => {
      const own = elsewhere(e.target, '.saidnote.own p'), id = own && elsewhere(own, '[data-note]')!.dataset.note!, l = id ? mem.lines.get(id) : undefined, now = own?.innerText.replace(/\n$/, '') ?? '';
      if (!own || !l || now === plain(l.words, placeName)) return;
      mem.change([['line', l.id, now.trim() ? { words: typed(now) } : { gone: Date.now() }]]);
    });
    this.off = mem.on((rows) => { if (rows.some((r) => r[1] === 'line' || r[1] === 'place' || r[2] === thing)) { clearTimeout(this.soon); this.soon = window.setTimeout(() => this.draw(), 50); } });
    this.draw();
  }
  close(): void { clearTimeout(this.soon); this.off(); }
  /** The pencil in the box. */
  focus(): void { this.pen.focus(); const s = getSelection()!; s.selectAllChildren(this.pen); s.collapseToEnd(); }
  /** Whether something is being written in it. */
  get writing(): boolean { return this.el.contains(document.activeElement) && !!(document.activeElement as HTMLElement).isContentEditable; }

  private keep(): void {
    const text = this.pen.innerText.replace(/\n$/, ''), place = `t:${this.thing}`;
    if (!text.trim()) return;
    this.pen.textContent = '';
    mem.change([['line', newId(), { page: place, pos: between(mem.lastPos(place), null), words: typed(text), in: this.line, made: Date.now() }]]);
    this.draw(); this.list.scrollTop = 0;
  }

  draw(): void {
    // What is being changed is left alone.
    if (elsewhere(document.activeElement, '.saidnote.own p') && this.list.contains(document.activeElement)) return;
    const all = everything(mem, this.thing), top = this.list.scrollTop;
    this.list.replaceChildren(...(all.length ? all.map((t) => this.part(t)) : [h('p.saidnone', null, ink('Nothing has been written about this yet.'))]));
    this.list.scrollTop = top;
  }
  private part(t: Told): HTMLElement {
    const lib = t.place[0] === 'l' ? mem.libraries.get(t.place.slice(2)) : undefined, name = lib ? placeName(t.place) : t.place[0] === 'd' ? 'Not in any outline' : t.place[0] === 't' ? `With ${placeName(t.place)}` : t.place[0] === 'n' ? placeName(t.place) : 'On the item itself', to = t.at ? `n:${t.at}` : t.place;
    return h('section.saidin', { role: 'listitem', 'data-place': t.place || 'own' },
      h('h3', null, to ? h('button.saidwhere', { 'data-to': to, title: `Go to where it stands in ${name}`, class: `saidwhere${lib ? ' lib' : ''}`, style: lib ? { '--h': String(hueOf(lib)) } : undefined }, ink(name)) : h('span.saidwhere', null, ink(name)), h('small', null, t.notes.length ? `${t.notes.length} note${t.notes.length === 1 ? '' : 's'}` : '')),
      ...(t.notes.length ? t.notes.map((n) => this.note(n)) : [h('p.saidnone', null, ink('It stands here with nothing written about it.'))]));
  }
  private note(n: Note): HTMLElement {
    const words = plain(n.words, placeName), long = words.length > LONG || words.split('\n').length > LINES, open = this.open.has(n.line), own = n.how === 'on';
    return h('div.saidnote', { class: `saidnote${own ? ' own' : ''}${long && !open ? ' cut' : ''}`, 'data-note': n.line },
      h('small', null, h('time', { datetime: new Date(n.at).toISOString() }, stamp(n.at)), HOW[n.how] ? ` · ${HOW[n.how]}` : ''),
      h('p', own ? { contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': 'Your note; press to change it', spellcheck: false } : { 'data-to': `n:${n.line}`, title: 'Go to this line' }, words),
      long ? h('button.showmore', { 'aria-expanded': String(open) }, open ? 'Show less' : 'Show more') : null);
  }
}
