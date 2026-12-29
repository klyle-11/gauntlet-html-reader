// Something one went to look up. Where the word was met is remembered: what is found, in whichever app, lands under it, and
// one press comes back to it with the pencil ready. It is the pencil left lying on that word and no more than that: put
// down on another line, it is over.
import { between, cut, dayOf, newId, squash } from '../core/bits.ts';
import type { Op, Spot } from '../core/model.ts';
import { under } from '../core/place.ts';
import { typed } from '../core/words.ts';
import type { Carry } from './drag.ts';
import { elsewhere } from './draw.ts';
import { mem, type Caret } from './memory.ts';
import type { Page } from './page.ts';
import { put } from './put.ts';

/** Where a word was met: a line of a page; or, in something one reads, the words there. Their line is made with the first thing found. */
export interface Met { page: string; line: string; spot?: Spot | null; /** Where the pencil was. */ at?: Caret | null }
export interface Errand extends Met { words: string; /** The window it began in. */ as: string; /** The last of what was found. */ last: string; turn?: Promise<string> }

export function seek(words: string, met: Met): void {
  mem.errand = { ...met, words: cut(squash(words), 200), as: document.documentElement.dataset.as ?? '', last: '' };
  mem.say({ errand: true });
}
export function over(): void { if (!mem.errand) return; mem.errand = null; mem.say({ errand: true }); }
/** Where to ask for some words, on the web. */
export const asking = (words: string): string => `${mem.own.search}${encodeURIComponent(cut(squash(words), 200))}`;

/** What was found is put under the word, after what was found before. The last line of it; none when the word is gone. */
export function found(c: Carry): Promise<string> {
  const e = mem.errand;
  if (!e) return Promise.resolve('');
  return (e.turn = (e.turn ?? Promise.resolve('')).catch(() => '').then(() => lay(e, c)));
}
async function lay(e: Errand, c: Carry): Promise<string> {
  const l = mem.lines.get(e.line), made: Op[] = [];
  if (l?.gone && !e.spot) { if (mem.errand === e) over(); return ''; }
  if (!l || l.gone) {
    e.line = newId();
    made.push(['line', e.line, { page: e.page, up: '', pos: between(mem.lastPos(e.page), null), words: typed(e.words), at: e.spot ?? null, made: Date.now() }]);
  }
  const where = made.length ? { page: e.page, up: e.line, after: null, size: 0 } : under(mem, e.line), last = await put(c, where, false, where.size, made);
  e.last = last || e.last;
  mem.say({ errand: true });
  return e.last;
}
/** What was found so far, under the word. */
export function finds(e: Errand): string[] { const l = mem.lines.get(e.line); return l && !l.gone ? mem.page(l.page).filter(({ line }) => line.up === l.id).map(({ line }) => line.id) : []; }

/**
 * What a window is asked to look up: the words selected in it, wherever they are; with none, what the line says that is
 * being written on, or, in something one reads, the word under the pointer.
 */
export function ask(page: Page | undefined, over: { x: number; y: number }, lookUp: (words: string, met: Met) => void): boolean {
  const s = getSelection()!, r = !squash(String(s)) && !page?.view.hasFocus() ? wordAt(over.x, over.y) : null;
  if (r && elsewhere(r.startContainer.parentElement, '.theirs, .textLayer, blockquote')) { s.removeAllRanges(); s.addRange(r); }
  const words = squash(String(s)), from = words ? s.anchorNode?.parentElement ?? null : null, id = elsewhere(from, '[data-line]')?.dataset.line ?? '', l = mem.lines.get(id);
  if (page?.seek()) return true;
  if (!words) return false;
  lookUp(words, l ? { page: l.page, line: id } : { page: page && /^[lt]:/.test(page.place) ? page.place : `d:${dayOf(Date.now())}`, line: '' });
  return true;
}
/** The word at a point of the page, as one would select it. */
function wordAt(x: number, y: number): Range | null {
  const at = document.caretPositionFromPoint?.(x, y), node = at?.offsetNode, in_ = /[\p{L}\p{N}’'-]/u;
  if (!at || node?.nodeType !== Node.TEXT_NODE) return null;
  const s = node.textContent!, r = document.createRange();
  let a = at.offset, b = at.offset;
  while (a > 0 && in_.test(s[a - 1])) a--;
  while (b < s.length && in_.test(s[b])) b++;
  if (a === b) return null;
  r.setStart(node, a); r.setEnd(node, b);
  const box = r.getBoundingClientRect();
  return x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 4 && y <= box.bottom + 4 ? r : null;
}
