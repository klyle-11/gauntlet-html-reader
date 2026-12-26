// A page as it was. Nothing in the logs is ever written over, so every line can be read back at any moment it has had:
// the moments of a page, the page at one of them, and what it takes to have that again.
import { newId, stampTime } from './bits.ts';
import { Model, type Line, type Op, type Row } from './model.ts';

/** Where one stopped for a while: what was written on the page until then is `upto` rows of it, `n` of them since the stop before. */
export interface Stop { at: number; upto: number; n: number }
/** The stops of a page, from all its rows in order: where nothing was written for two seconds, or for longer when there would be too many to tell apart. */
export function stops(rows: Row[], most = 240): Stop[] {
  for (let gap = 2000; ; gap *= 2.5) {
    const out: Stop[] = [];
    let from = 0;
    for (let i = 1; i <= rows.length; i++) if (i === rows.length || stampTime(rows[i][0]) - stampTime(rows[i - 1][0]) > gap) { out.push({ at: stampTime(rows[i - 1][0]), upto: i, n: i - from }); from = i; }
    if (out.length <= most) return out;
  }
}

/** The page at any of its moments. Going on from one to a later one is only what came between. */
export class Then {
  readonly rows: Row[];
  private now = new Model();
  private n = 0;
  constructor(rows: Row[]) { this.rows = rows; }
  at(upto: number): Model {
    if (upto < this.n) { this.now = new Model(); this.n = 0; }
    for (; this.n < upto; this.n++) { const [stamp, kind, id, fields] = this.rows[this.n]; this.now.take(stamp, kind, id, fields); }
    return this.now;
  }
}

const OF_IT = ['page', 'up', 'pos', 'look', 'size', 'wide', 'words', 'things', 'at', 'done', 'fold', 'gone'] as const;
const told = (v: unknown): string => JSON.stringify(v);
/** What of a line is not as it was then; none when all of it is. */
function since(now: Line, then: Line): Record<string, unknown> | null { const out: Record<string, unknown> = {}; for (const k of OF_IT) if (told(now[k]) !== told(then[k])) out[k] = then[k]; return Object.keys(out).length ? out : null; }
/** How a line of then stands now: as it was, with other words, or not here any more. */
export function changed(mem: Model, page: string, l: Line): '' | 'other' | 'gone' {
  const now = mem.line(l.id);
  return !now || now.gone || now.page !== page ? 'gone' : now.words !== l.words || now.look !== l.look || now.done !== l.done || told(now.things) !== told(l.things) ? 'other' : '';
}

/**
 * What it takes for a page to be as it was: each line in its words and its place, those that came since put away. One that
 * was taken to another page since stays there, and stands here again as well. `only`: of that line alone, with what stood
 * under it, and nothing is put away.
 */
export function restored(mem: Model, then: Model, page: string, only = ''): Op[] {
  const was = then.page(page), take = only ? new Set([only, ...then.under(only)]) : new Set(was.map(({ line }) => line.id)), ops: Op[] = [], also = new Map<string, string>();
  for (const id of take) { const now = mem.lines.get(id); if (now && !now.gone && now.page !== page) also.set(id, newId()); }
  for (const id of take) {
    const l = then.lines.get(id), now = mem.lines.get(id);
    if (!l) continue;
    // Under what it stood under, when that is here again or still is.
    const over = take.has(l.up) || (mem.lines.get(l.up)?.gone === 0 && mem.lines.get(l.up)?.page === page) ? also.get(l.up) ?? l.up : '', want = { ...l, page, up: over, gone: 0 };
    if (also.has(id)) { const { id: _, gone: _g, same: _s, grown: _w, ...f } = want; ops.push(['line', also.get(id)!, { ...f, same: id }]); continue; }
    const f = now ? since(now, want) : null;
    if (f) ops.push(['line', id, { ...f, ...(now!.same && f.words !== undefined ? { grown: true } : {}) }]);
  }
  if (!only) for (const id of mem.pages.get(page) ?? []) if (!take.has(id)) ops.push(['line', id, { gone: Date.now() }]);
  return ops;
}
