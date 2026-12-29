// The shape of an outline. A page is lines one after another, some of them headings; what stands under a heading is what
// follows it. One pair of keys moves a line through every step there is, and what stands under it goes along:
//   a heading, a heading within the one above, a point, a point under another, …
// Nothing here knows of a page or an editor: rows in, rows out.
import { rank } from './model.ts';

export interface Row { id: string; depth: number; look: string }
const item = (look: string): boolean => /^(li|ol|todo)$/.test(look);

/** Where what stands under a line ends: a heading's section goes to the next heading as large, a point's to the next as deep. */
export function reach(all: Row[], i: number): number {
  const { depth, look } = all[i], own = rank(look);
  let j = i + 1;
  for (; j < all.length; j++) { const r = rank(all[j].look); if (all[j].depth < depth || (all[j].depth === depth && (!own || (r && r <= own)))) break; }
  return j;
}
/** The heading a line stands under, or that a heading comes after: the nearest one above. */
export function over(all: Row[], i: number): number { for (let j = i - 1; j >= 0; j--) if (rank(all[j].look) && all[j].depth <= all[i].depth) return j; return -1; }

/** One step in: a heading goes under the one above it, then becomes a point there; a point goes under the one before it. */
export function deeper(all: Row[], i: number): Row[] | null {
  const own = all[i], r = rank(own.look), end = reach(all, i), up = over(all, i);
  if (/^(hr|code)/.test(own.look)) return null;
  if (r) {
    if (up >= 0 && all[up].depth === own.depth && rank(all[up].look) >= r && r < 6) return turn(all, i, end, 1);
    if (!i) return null;
    // As deep a heading as it can be: now it is a point, and its section stands under it.
    const near = [all[i - 1], all[i + 1]].find((x) => x && x.depth === own.depth && item(x.look));
    return all.map((x, k) => (k === i ? { ...x, look: near && near.look !== 'todo' ? near.look : '' } : k > i && k < end ? { ...x, depth: x.depth + 1 } : x));
  }
  const last = all[i - 1];
  if (last && !(rank(last.look) && last.depth === own.depth) && last.look !== 'hr' && last.depth >= own.depth) return all.map((x, k) => (k >= i && k < end ? { ...x, depth: x.depth + 1 } : x));
  // Nothing above to stand under: words become a point.
  return own.look === '' && !own.depth ? all.map((x, k) => (k === i ? { ...x, look: 'li' } : x)) : null;
}

/** One step out: a point comes out from under another, then is a heading, then a larger one. */
export function higher(all: Row[], i: number): Row[] | null {
  const own = all[i], r = rank(own.look), end = reach(all, i);
  if (/^(hr|code)/.test(own.look)) return null;
  if (own.depth) return all.map((x, k) => (k >= i && k < end ? { ...x, depth: x.depth - 1 } : x));
  if (r) return r > 1 ? turn(all, i, end, -1) : null;
  const up = over(all, i), size = up < 0 ? 1 : Math.min(6, rank(all[up].look) + 1);
  // What stood under it comes out as its section, any headings there smaller than it is.
  const inner = all.slice(i + 1, end).filter((x) => x.depth === 1 && rank(x.look)).map((x) => rank(x.look)), by = inner.length ? Math.max(0, size + 1 - Math.min(...inner)) : 0;
  return all.map((x, k) => (k === i ? { ...x, look: `h${size}` } : k > i && k < end ? { ...x, depth: x.depth - 1, look: rank(x.look) && x.depth === 1 ? `h${Math.min(6, rank(x.look) + by)}` : x.look } : x));
}
/** A heading and those within it, larger or smaller together. */
function turn(all: Row[], i: number, end: number, by: number): Row[] {
  return all.map((x, k) => (k >= i && k < end && rank(x.look) && x.depth === all[i].depth ? { ...x, look: `h${Math.max(1, Math.min(6, rank(x.look) + by))}` } : x));
}

/** Which line it would stand before, moved one step up or down with what is under it. Null: there is nowhere to go. */
export function step(all: Row[], i: number, by: 1 | -1): number | null {
  const own = all[i], r = rank(own.look), end = reach(all, i);
  if (by < 0) {
    if (!r) { for (let j = i - 1; j >= 0; j--) if (all[j].depth <= own.depth) return all[j].depth < own.depth ? null : j; return null; }
    // Before the section before it; out of a larger one, to the end of the one before that.
    const up = heads(all, own.depth).filter((j) => j < i && rank(all[j].look) <= r).at(-1);
    return up === undefined || (rank(all[up].look) < r && over(all, up) < 0) ? null : up;
  }
  if (end >= all.length || all[end].depth < own.depth) return null;
  if (!r) return rank(all[end].look) ? end + 1 : reach(all, end);
  if (rank(all[end].look) === r) return reach(all, end);
  // Into the next larger section, after what it says before its own first heading.
  const next = heads(all, own.depth).find((j) => j > end);
  return next ?? all.length;
}
const heads = (all: Row[], depth: number): number[] => all.flatMap((x, j) => (rank(x.look) && x.depth === depth ? [j] : []));

/** Where a section can be let go: before a heading, or at the end, so that none is torn apart. */
export const seams = (all: Row[]): number[] => [...heads(all, 0), all.length];
/** How large a heading can be there: not so large that it takes the headings after it, nor more than one step within the one before. */
export function sizes(all: Row[], at: number): [number, number] {
  const before = heads(all, 0).filter((j) => j < at).at(-1), after = heads(all, 0).find((j) => j >= at);
  const most = before === undefined ? 1 : Math.min(6, rank(all[before].look) + 1);
  return [Math.min(most, after === undefined ? 1 : rank(all[after].look)), most];
}
/** A section with its heading made another size, and those within it with it. */
export function sized(rows: Row[], size: number): Row[] { const by = size - rank(rows[0].look); return by ? turn(rows, 0, rows.length, by) : rows; }

/** The end of what a heading itself says, before the first heading within it: where something added under it goes. */
export function end(all: Row[], i: number): number {
  const stop = reach(all, i);
  if (!rank(all[i].look)) return stop;
  const inner = all.findIndex((x, j) => j > i && j < stop && rank(x.look) > 0 && x.depth === all[i].depth);
  return inner < 0 ? stop : inner;
}
/** The number of each numbered line: on through a list, from one again under each point and in each new list. */
export function numbers(all: Row[]): Map<string, number> {
  const out = new Map<string, number>(), at: number[] = [];
  for (const x of all) { at.length = Math.min(at.length, x.depth + (x.look === 'ol' ? 1 : 0)); if (x.look === 'ol') out.set(x.id, at[x.depth] = (at[x.depth] ?? 0) + 1); }
  return out;
}
