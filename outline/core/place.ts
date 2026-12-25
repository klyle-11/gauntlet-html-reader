// Putting lines somewhere. On its own page a line is moved. Let go on another page it stands there as well, the same line:
// a day keeps what was written on it, whatever is made of that later.
import { between, newId } from './bits.ts';
import type { Line, Model, Op } from './model.ts';

export interface Where { page: string; up?: string; /** Between which places. */ after?: string | null; before?: string | null }

/** Lines, with what is under them, put in another place as the same lines. */
export function also(m: Model, ids: string[], { page, up = '', after = m.lastPos(page, up), before = null }: Where): { ops: Op[]; made: string[] } {
  const ops: Op[] = [], made: string[] = [], now = Date.now();
  const put = (id: string, over: string, pos: string): void => {
    const l = m.lines.get(id), name = newId();
    if (!l) return;
    ops.push(['line', name, { page, up: over, pos, same: m.says(id), show: l.show, fold: l.fold, made: now, ...(over !== up && l.at ? { at: l.at } : {}) }]);
    if (over === up) made.push(name);
    let at: string | null = null;
    for (const k of kids(m, l)) { at = between(at, null); put(k.id, name, at); }
  };
  let pos = after;
  for (const id of top(m, ids)) { pos = between(pos, before); put(id, up, pos); }
  return { ops, made };
}

/** Lines, with what is under them, taken from where they stand to another place. */
export function moved(m: Model, ids: string[], { page, up = '', after = m.lastPos(page, up), before = null }: Where): Op[] {
  const ops: Op[] = [];
  let pos = after;
  for (const id of top(m, ids)) { pos = between(pos, before); ops.push(['line', id, { page, up, pos, at: null }]); for (const k of m.under(id)) ops.push(['line', k, { page }]); }
  return ops;
}

const kids = (m: Model, l: Line): Line[] => [...m.pages.get(l.page) ?? []].map((n) => m.lines.get(n)!).filter((x) => x.up === l.id).sort((a, b) => (a.pos < b.pos ? -1 : 1));
/** Only those that are not under another of them. */
function top(m: Model, ids: string[]): string[] {
  const all = new Set(ids);
  return ids.filter((id) => { for (let up = m.lines.get(id)?.up, n = 0; up && n < 100; up = m.lines.get(up)?.up, n++) if (all.has(up)) return false; return m.lines.has(id); });
}

/** A heading is carried with everything that stands under it, to the next heading as large. */
export function section(m: Model, id: string): string[] {
  const l = m.line(id), size = /^h(\d)$/.exec(l?.look ?? '')?.[1];
  if (!l || !size) return [id];
  const kin = m.page(l.page).filter(({ line }) => line.up === l.up).map(({ line }) => line), i = kin.findIndex((x) => x.id === id), out = [id];
  for (const x of kin.slice(i + 1)) { const s = /^h(\d)$/.exec(x.look)?.[1]; if (s && s <= size) break; out.push(x.id); }
  return out;
}
