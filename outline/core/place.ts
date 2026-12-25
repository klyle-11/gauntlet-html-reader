// Putting lines somewhere. On its own page a line is moved. Let go on another page it stands there as well, the same line:
// a day keeps what was written on it, whatever is made of that later.
import { between, newId } from './bits.ts';
import type { Fields, Line, Model, Op } from './model.ts';

/** Under which line of a page, and between which places. */
export interface Where { page: string; up?: string; after?: string | null; before?: string | null }

/** Lines, with what is under them, put in another place as the same lines. */
export function also(m: Model, ids: string[], { page, up = '', after = m.lastPos(page, up), before = null }: Where): { ops: Op[]; made: string[] } {
  const ops: Op[] = [], made: string[] = [], now = Date.now();
  const put = (id: string, over: string, pos: string): void => {
    const l = m.line(id), name = newId();
    if (!l) return;
    ops.push(['line', name, { page, up: over, pos, same: m.says(id), look: l.look, words: l.words, things: l.things, fold: l.fold, made: now, ...(l.at && (over !== up || l.at.x === undefined) ? { at: l.at } : {}) }]);
    if (over === up) made.push(name);
    let at: string | null = null;
    for (const k of kids(m, l.page, id)) { at = between(at, null); put(k.id, name, at); }
  };
  let pos = after;
  for (const id of top(m, ids)) { pos = between(pos, before); put(id, up, pos); }
  return { ops, made };
}

/** Lines, with what is under them, taken from where they stand to another place. */
export function moved(m: Model, ids: string[], { page, up = '', after = m.lastPos(page, up), before = null }: Where): Op[] {
  const ops: Op[] = [];
  let pos = after;
  for (const id of top(m, ids)) { pos = between(pos, before); ops.push(['line', id, { page, up, pos, ...(m.lines.get(id)!.at?.x !== undefined ? { at: null } : {}) }]); for (const k of m.under(id)) ops.push(['line', k, { page }]); }
  return ops;
}

/** The place before a line, or after it at a depth: under it, beside it, or beside one of those it is under. */
export function by(m: Model, id: string, after: boolean, depth = Infinity): Where {
  const l = m.lines.get(id)!, page = l.page, chain = [l], next = (x: Line): string | null => { const kin = kids(m, page, x.up); return kin[kin.findIndex((k) => k.id === x.id) + 1]?.pos ?? null; };
  if (!after) { const kin = kids(m, page, l.up); return { page, up: l.up, after: kin[kin.findIndex((k) => k.id === id) - 1]?.pos ?? null, before: l.pos }; }
  for (let up = m.lines.get(l.up); up && chain.length < 100; up = m.lines.get(up.up)) chain.unshift(up);
  if (depth >= chain.length && depth !== Infinity) return { page, up: id, after: null, before: kids(m, page, id)[0]?.pos ?? null };
  const at = chain[Math.min(depth, chain.length - 1)];
  return { page, up: at.up, after: at.pos, before: next(at) };
}

/** A change to a line as it is read: one that is also another gets words of its own with its first change. */
export function changed(m: Model, id: string, fields: Fields<'line'>): Op[] {
  const l = m.lines.get(id), { done, ...rest } = fields, ops: Op[] = [], root = m.root(id);
  if (!l) return [['line', id, fields]];
  if (done !== undefined) ops.push(['line', root, { done }]);
  if (l.same && !l.grown && (rest.words !== undefined || rest.look !== undefined || rest.things !== undefined)) { const { look, words, things } = m.seen(l); ops.push(['line', id, { look, words, things, ...rest, grown: true }]); } else if (Object.keys(rest).length) ops.push(['line', id, rest]);
  return ops;
}

const kids = (m: Model, page: string, up: string): Line[] => [...m.pages.get(page) ?? []].map((n) => m.lines.get(n)!).filter((x) => x.up === up).sort((a, b) => (a.pos < b.pos ? -1 : 1));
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
