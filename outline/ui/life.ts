// What a piece remembers, unrolled where it stands: each thing that was said of it, with when and where. Every one of
// them is the line itself, and can be opened, or dragged into what is being written now.
import { ago, dayName, dayOf } from '../core/bits.ts';
import type { Said } from '../core/life.ts';
import type { Line } from '../core/model.ts';
import { plain } from '../core/words.ts';
import { h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { placeName, smallOf } from './things.ts';

/** When and where, in as few words as say it. */
export const said = (s: { page: string; at?: number; made?: number } | Line): string => {
  const at = ('made' in s ? s.made : (s as { at: number }).at) ?? 0;
  return s.page[0] === 'l' ? placeName(s.page) : s.page[0] === 'd' ? (s.page.slice(2) === dayOf(Date.now()) ? 'today' : dayName(s.page.slice(2))) : ago(at);
};
const where = (s: { page: string; at: number }): HTMLElement => {
  const lib = s.page[0] === 'l' ? mem.libraries.get(s.page.slice(2)) : undefined;
  return h('span', { class: `ink${lib ? ' lib' : ''}`, style: lib ? { '--h': String(hueOf(lib)) } : undefined }, said(s));
};

/** `long`: with everything, for when it is what one is looking at. */
export function unrolled(all: Said[], { long = false }: { long?: boolean } = {}): HTMLElement | null {
  if (!all.length) return null;
  const told = all.filter((s) => s.words || s.under.length || s.part), only = all.filter((s) => !told.includes(s)).flatMap((s) => [s, ...s.also]);
  return h('div.life', { contenteditable: 'false' }, told.map((s) => {
    const pics = [...(s.part ? [s.part] : []), ...s.beside].map((id) => mem.things.get(id)).filter((t) => t && smallOf(t)).slice(0, long ? 12 : 5), say = s.words && plain(s.words, placeName);
    return h('div.said', { 'data-to': s.how === 'on' ? s.page : `n:${s.line}`, 'data-said': s.line, draggable: 'true' },
      h('small', null, ...[s, ...s.also].flatMap((x, i) => [i ? ' ' : '', where(x)])),
      say ? h('p', null, ink(say)) : null, s.under.map((u) => h('p.under', null, ink(plain(u, placeName)))),
      pics.length ? h('span.pics', null, pics.map((t) => h('img', { src: smallOf(t!), alt: '', draggable: 'false' }))) : null);
  }),
  // Where it stood and nothing was said: the places alone.
  only.length ? h('div.said.stood', null, h('small', null, ink('It also stood')), h('p', null, only.flatMap((s, i) => [i ? ', ' : '', h('span', { 'data-to': `n:${s.line}`, 'data-said': s.line, draggable: 'true' }, where(s))]))) : null);
}
