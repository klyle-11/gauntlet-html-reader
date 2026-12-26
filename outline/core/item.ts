// An outline is an item. It stands in another as one line, which begins with its name; what is written after the name is
// said of it there. Opened, its own lines stand under that line as they would under any other: the same lines as on its own
// page, so that there is one of it, wherever it stands. Nothing here changes anything: it only says what is read where.
import type { Line, Model } from './model.ts';
import type { Leaf } from './out.ts';
import { read } from './words.ts';

/** The outline a line is the item of: the one whose name it begins with. */
export function itemOf(m: Model, words: string): string {
  const to = words.includes('[[l:') ? read(words)[0]?.to ?? '' : '', lib = to[0] === 'l' ? m.libraries.get(to.slice(2)) : undefined;
  return lib && !lib.gone ? to : '';
}

/** A line where it is read, and how deep it is on its own page. */
export interface Stood {
  line: Line; depth: number;
  /** The outline it is in, when that stands open here, and the line that is its item; and how far in that begins. */
  on: string; host: string; base: number;
  /** The outline that stands open under this line. */
  open: string;
}

/**
 * Lines of a page, with those of the outlines that stand open among them. `had`: what is here already. An outline is open
 * in one place of a page, the first; and in itself, or in what is in it, it is only its name.
 */
export function opened(m: Model, rows: { line: Line; depth: number }[], had: Set<string>, on = '', base = 0, host = ''): Stood[] {
  return rows.flatMap(({ line, depth }) => {
    const to = line.open ? itemOf(m, line.words) : '', open = had.has(to) ? '' : to, own: Stood = { line, depth, on, host, base, open };
    if (!open) return [own];
    had.add(open);
    return [own, ...opened(m, m.page(open), had, open, base + depth + 1, line.id)];
  });
}

/** The lines of a page as they leave it. An outline that stands open is a part of what it stands in; closed, only its name is. */
export const leaves = (m: Model, page: string): Leaf[] => opened(m, m.page(page), new Set([page])).map(({ line: l, depth, host, base, open }) => ({ id: l.id, words: l.words, look: l.look, depth: base + depth, done: l.done, things: l.things, at: l.at, size: l.size, wide: l.wide, ...(open ? { open: true } : {}), ...(host ? { in: host } : {}) }));

/** The outlines another is an item of, with the line it stands at. */
export function itemIn(m: Model, page: string): { page: string; line: string }[] {
  const out = new Map<string, string>();
  for (const n of m.uses.get(page) ?? []) for (const l of m.family(n)) if (l.page[0] === 'l' && l.page !== page && !out.has(l.page) && !m.libraries.get(l.page.slice(2))?.gone && itemOf(m, m.seen(l).words) === page) out.set(l.page, l.id);
  return [...out].map(([at, line]) => ({ page: at, line }));
}
