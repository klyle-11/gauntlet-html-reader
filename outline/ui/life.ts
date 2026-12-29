// What a piece remembers, unrolled where it stands: each thing that was said of it, with when and where. Every one of
// them is the line itself, and can be opened, or dragged into what is being written now.
import { ago, dayName, dayOf } from '../core/bits.ts';
import { sameWords } from '../core/both.ts';
import { life, type Said } from '../core/life.ts';
import type { Line } from '../core/model.ts';
import { changed } from '../core/place.ts';
import { plain } from '../core/words.ts';
import { h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { lead, leads, nameOf, placeName, smallOf, tiny } from './things.ts';

/** When and where, in as few words as say it. */
export const said = (s: { page: string; at?: number; made?: number } | Line): string => {
  const at = ('made' in s ? s.made : (s as { at: number }).at) ?? 0;
  return s.page[0] === 'l' || s.page[0] === 'o' ? placeName(s.page) : s.page[0] === 'd' ? (s.page.slice(2) === dayOf(Date.now()) ? 'today' : dayName(s.page.slice(2))) : ago(at);
};
export const where = (s: { page: string; at: number }): HTMLElement => {
  const lib = /^[lo]/.test(s.page) ? mem.libraries.get(s.page.slice(2)) : undefined;
  return h('span', { class: `ink${lib ? ' lib' : ''}`, style: lib ? { '--h': String(hueOf(lib)) } : undefined }, said(s));
};

/** What was said: the words, what stands under them, where it leads, and the pictures with it. */
function saying(s: Said, first: string[] = [], most = 5): (HTMLElement | null)[] {
  const all = [...first, ...s.beside].flatMap((id) => mem.things.get(id) ?? []).filter((t) => !t.gone), to = all.filter((t) => leads(t) && !first.includes(t.id)), pics = all.filter((t) => !to.includes(t) && smallOf(t)).slice(0, most), say = s.words && plain(s.words, placeName);
  return [say ? h('p', null, ink(say)) : null, ...s.under.map((u) => h('p.under', null, ink(plain(u, placeName)))), ...to.map(lead), pics.length ? h('span.pics', null, pics.map((t) => tiny(t))) : null];
}
/** Said here of what stands in a line, and not on the face of it: under it, a little apart. `which`: the line holds several, and each says which one it is of. */
export const beneath = (all: Said[], which: boolean): HTMLElement | null => (all.length ? h('div.beneath', { contenteditable: 'false' }, all.map((s) => { const t = which && mem.things.get(s.part ?? ''); return h('div.said', { 'data-to': s.page, 'data-said': s.line, draggable: 'true' }, t && smallOf(t) ? tiny(t, { class: 'of' }) : null, ...saying(s)); })) : null);

/** What was written on the pieces of an outline: each piece small, and what was said of it there and since. */
export function onPieces(outline: string): HTMLElement | null {
  const said = life(mem, outline).filter((s) => s.how === 'part'), by = new Map<string, Said[]>(), order = new Map([...new Set(mem.page(outline).flatMap(({ line }) => line.things))].map((id, i) => [id, i]));
  for (const s of said.sort((a, b) => (order.get(a.part!) ?? 0) - (order.get(b.part!) ?? 0))) { const had = by.get(s.part!); if (had) had.push(s); else by.set(s.part!, [s]); }
  return by.size ? h('div.pieces-said', { contenteditable: 'false' }, [...by].map(([id, some]) => { const t = mem.things.get(id)!; return h('div.piece-said', null, h('div.whose', { 'data-to': `t:${id}`, 'data-thing': id, draggable: 'true', title: nameOf(t) }, smallOf(t) ? tiny(t, { alt: nameOf(t) }) : ink(nameOf(t))), h('div.all', null, some.map((s) => h('div.said', { 'data-to': s.page, 'data-said': s.line, draggable: 'true' }, ...saying(s))))); })) : null;
}

/** `long`: with everything, for when it is what one is looking at. */
export function unrolled(all: Said[], { long = false }: { long?: boolean } = {}): HTMLElement | null {
  if (!all.length) return null;
  const told = all.filter((s) => s.words || s.under.length || s.part || (s.how === 'on' && s.beside.length)), only = all.filter((s) => !told.includes(s)).flatMap((s) => [s, ...s.also]);
  return h('div.life', { contenteditable: 'false' }, told.map((s) => {
    return h('div.said', { 'data-to': s.how === 'on' ? s.page : `n:${s.line}`, 'data-said': s.line, draggable: 'true' }, h('small', null, ...[s, ...s.also].flatMap((x, i) => [i ? ' ' : '', where(x)])), ...saying(s, s.part ? [s.part] : [], long ? 12 : 5));
  }),
  // Where it stood and nothing was said: the places alone.
  only.length ? h('div.said.stood', null, h('small', null, ink('It also stood')), h('p', null, only.flatMap((s, i) => [i ? ', ' : '', h('span', { 'data-to': `n:${s.line}`, 'data-said': s.line, draggable: 'true' }, where(s))]))) : null);
}

/** What someone else put for the same words, while neither knew of the other: under the line, what is not in it marked, until one of the two is chosen. */
export function otherwise({ id, words, others }: Line): HTMLElement | null {
  if (!others.length) return null;
  const cut = (s: string): string[] => plain(s, placeName).split(/(\s+)/).filter(Boolean), line = cut(words);
  return h('div.otherwise', { contenteditable: 'false', onmousedown: (e: Event) => { e.preventDefault(); e.stopPropagation(); } }, others.map((o) => {
    const all = cut(o.words), here = new Set(sameWords(line, all).map(([, j]) => j)), odd = (j: number): boolean => j >= 0 && j < all.length && !here.has(j) && !!all[j].trim(), parts: { is: boolean; says: string }[] = [];
    // The space between two words that are not in the line is not in it either.
    all.forEach((w, j) => { const is = odd(j) || (!w.trim() && odd(j - 1) && odd(j + 1)), last = parts.at(-1); if (last?.is === is) last.says += w; else parts.push({ is, says: w }); });
    const choose = (fields: Partial<Line>) => (e: Event): void => { e.stopPropagation(); mem.change(changed(mem, id, { ...fields, others: others.filter((x) => x !== o) })); };
    return h('div', null, h('small', { title: ago(o.at) }, ink(o.by ? `On ${o.by}` : 'Elsewhere')), h('p', null, parts.map((p) => (p.is ? h('mark', null, p.says) : ink(p.says)))),
      h('span', null, h('button', { title: 'The line says this from now on', onclick: choose({ words: o.words }) }, ink('take this')), h('button', { title: 'The line stays as it is', onclick: choose({}) }, ink('leave it'))));
  }));
}
