// What was written and kept on a day elsewhere than on a day's page: in outlines, about them, on what one reads. So a day
// that was spent in one's outlines is not an empty one in the journal.
import type { Line, Model } from './model.ts';

/** A page, and what was put on it that day, in the order it was. */
export interface There { page: string; lines: Line[] }
/** Pages nothing is said of: those of locked documents. */
type Shut = (page: string) => boolean;

/** The lines begun that day that stand elsewhere now, as they come. */
export function* begun(m: Model, day: string, shut: Shut): Generator<Line> { for (const id of m.made.get(day) ?? []) { const l = m.lines.get(id)!; if (!l.gone && /^[lot]:/.test(l.page) && !shut(l.page)) yield l; } }
const speaks = (m: Model, l: Line): boolean => { const seen = m.seen(l); return seen.words !== '' || seen.things.length > 0; };

/** The days of the journal: those with something on their page, and those on which something was written or kept anywhere. */
export function journal(m: Model, shut: Shut): string[] {
  const own = m.days(), had = new Set(own);
  for (const day of m.made.keys()) if (!had.has(day)) for (const l of begun(m, day, shut)) if (speaks(m, l)) { own.push(day); break; }
  return own.sort();
}

/** What was put elsewhere that day, page by page, first where most was put. What is about an outline is with it. A line in two places is there once, and not at all when it is on the day's own page as well. */
export function elsewhere(m: Model, day: string, shut: Shut): There[] {
  const had = new Set([...m.pages.get(`d:${day}`) ?? []].map((id) => m.root(id))), by = new Map<string, Line[]>();
  for (const l of [...begun(m, day, shut)].sort((a, b) => a.made - b.made || (a.pos < b.pos ? -1 : 1))) {
    const root = m.root(l.id), page = l.page[0] === 'o' ? `l:${l.page.slice(2)}` : l.page;
    if (had.has(root) || !speaks(m, l)) continue;
    had.add(root);
    const all = by.get(page); if (all) all.push(l); else by.set(page, [l]);
  }
  return [...by].map(([page, lines]) => ({ page, lines })).sort((a, b) => b.lines.length - a.lines.length || a.lines[0].made - b.lines[0].made);
}
