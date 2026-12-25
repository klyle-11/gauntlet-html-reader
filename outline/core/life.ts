// What a piece remembers. A picture, a passage, a line of one's own is one piece wherever it stands; what was written on
// it, and every place it has been with what was said there, belongs to it and can be shown in any other place.
import type { Line, Model } from './model.ts';

export interface Said {
  /** The line that says it, and the page it is on. */
  line: string; page: string; at: number;
  words: string;
  /** Written on it; beside it, where it stands; in a line that names it; said of a part of it; or how it was put there. */
  how: 'on' | 'with' | 'names' | 'part' | 'as';
  /** What stands under it there. */
  under: string[];
  /** The part of it that was meant. */
  part?: string;
}

/** Everything a piece remembers, in the order it happened. `here`: the line it is being looked at in, which is left out. */
export function life(m: Model, key: string, here = ''): Said[] {
  const out: Said[] = [], had = new Set<string>(here ? [here] : []), id = key.slice(2);
  const under = (l: Line): string[] => m.under(l.id).map((n) => m.line(n)!).filter((x) => x.words).slice(0, 8).map((x) => x.words);
  const say = (l: Line, how: Said['how'], part?: string): void => {
    if (had.has(l.id) || l.page === 'edge') return;
    had.add(l.id);
    out.push({ line: l.id, page: l.page, at: l.made, words: m.seen(l).words, how, under: how === 'with' || how === 'as' ? under(l) : [], ...(part ? { part } : {}) });
  };
  if (key[0] === 't') {
    for (const { line } of m.page(key)) if (line.words) say(line, 'on');
    for (const n of m.uses.get(key) ?? []) { const l = m.lines.get(n)!; for (const at of l.things.includes(id) ? m.family(n).filter((x) => m.seen(x).things.includes(id)) : [l]) say(at, l.things.includes(id) ? 'with' : 'names'); }
    for (const p of m.pieces.get(id) ?? []) if (!m.things.get(p)!.gone) {
      for (const { line } of m.page(`t:${p}`)) if (line.words) say(line, 'part', p);
      for (const n of m.uses.get(`t:${p}`) ?? []) for (const at of m.family(n)) say(at, 'part', p);
    }
  } else if (key[0] === 'n') {
    for (const l of m.family(id)) { say(l, 'as'); for (const n of m.uses.get(`n:${l.id}`) ?? []) say(m.lines.get(n)!, 'names'); }
  }
  return out.sort((a, b) => a.at - b.at || (a.line < b.line ? -1 : 1));
}

/** The outlines a thing stands in. */
export function outlinesOf(m: Model, thing: string): string[] {
  const out = new Set<string>();
  for (const n of m.uses.get(`t:${thing}`) ?? []) for (const l of m.family(n)) if (l.page[0] === 'l' && !m.libraries.get(l.page.slice(2))?.gone) out.add(l.page.slice(2));
  return [...out];
}
