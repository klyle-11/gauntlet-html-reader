// Putting lines somewhere. On its own page a line is moved. Let go on another page it stands there as well, the same line:
// a day keeps what was written on it, whatever is made of that later.
import { between, newId } from './bits.ts';
import type { Piece } from './in.ts';
import { itemOf } from './item.ts';
import { rank, type Fields, type Line, type Model, type Op } from './model.ts';
import { end, reach, sized, type Row } from './section.ts';
import { relaid } from './size.ts';

/** Under which line of a page, and between which places. */
export interface Where { page: string; up?: string; after?: string | null; before?: string | null }
/** Where the pencil was put down: after a line, or before it, or after it at another depth; with no line, at the end of the page. */
export interface Pencil { page: string; line: string; before?: boolean; depth?: number }

/** It comes as large as it was, and from then on each place has its own. */
const sizes = (l: Line): Fields<'line'> => ({ ...(l.size === 1 ? {} : { size: l.size }), ...(Object.keys(l.wide).length ? { wide: l.wide } : {}) });

/** Lines, with what is under them, put in another place as the same lines. */
export function also(m: Model, ids: string[], { page, up = '', after = m.lastPos(page, up), before = null }: Where): { ops: Op[]; made: string[] } {
  const ops: Op[] = [], made: string[] = [], now = Date.now();
  const put = (id: string, over: string, pos: string): void => {
    const l = m.line(id), name = newId();
    if (!l) return;
    ops.push(['line', name, { page, up: over, pos, same: m.says(id), look: l.look, ...sizes(l), words: l.words, things: l.things, fold: l.fold, ...(l.open ? { open: true } : {}), made: now, ...(l.at && (over !== up || l.at.x === undefined) ? { at: l.at } : {}) }]);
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

/** The end of a page: before a line there that has nothing on it yet. */
export function atEnd(m: Model, page: string): Where {
  const all = kids(m, page, ''), end = all.at(-1), free = !!end && !end.words && !end.things.length && !end.look && !end.at && !kids(m, page, end.id).length;
  return free ? { page, up: '', after: all.at(-2)?.pos ?? null, before: end.pos } : { page, up: '' };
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

/** Things taken out of a line. */
export function without(m: Model, id: string, things: string[]): Op[] {
  const l = m.line(id), left = l?.things.filter((t) => !things.includes(t));
  return l && left!.length < l.things.length ? changed(m, id, { things: left!, wide: relaid(l.things, l.wide, left!, things) }) : [];
}

const kids = (m: Model, page: string, up: string): Line[] => [...m.pages.get(page) ?? []].map((n) => m.lines.get(n)!).filter((x) => x.up === up).sort((a, b) => (a.pos < b.pos ? -1 : 1));
/** Only those that are not under another of them. */
function top(m: Model, ids: string[]): string[] {
  const all = new Set(ids);
  return ids.filter((id) => { for (let up = m.lines.get(id)?.up, n = 0; up && n < 100; up = m.lines.get(up)?.up, n++) if (all.has(up)) return false; return m.lines.has(id); });
}

const rows = (m: Model, page: string): Row[] => m.page(page).map(({ line, depth }) => ({ id: line.id, depth, look: line.look }));

/** A heading is carried with everything that stands under it, to the next heading as large. */
export function section(m: Model, id: string): string[] {
  const l = m.line(id);
  if (!l || !rank(l.look)) return [id];
  const all = rows(m, l.page), i = all.findIndex((r) => r.id === id);
  return i < 0 ? [id] : all.slice(i, reach(all, i)).filter((r) => r.depth === all[i].depth).map((r) => r.id);
}

/** Where something added under a line goes: under an outline's item, into that outline; under a heading, to the end of what it says itself; under any other line, after those there. */
export function under(m: Model, id: string): Where & { size: number } {
  const l = m.line(id)!, size = rank(l.look), to = /^[dl]/.test(l.page) ? itemOf(m, l.words) : '';
  if (to && to !== l.page) return { ...atEnd(m, to), size: 0 };
  if (!size) return { page: l.page, up: id, size: 0 };
  const all = rows(m, l.page), i = all.findIndex((r) => r.id === id), last = all.slice(i, end(all, i)).filter((r) => r.depth === all[i].depth).at(-1)!;
  return { ...by(m, last.id, true), size };
}

/** What came in, laid down as lines, each under the one it stood under. A piece that is a line of ours already stands here as well. `name`: what each is to be called, by its number. */
export function laid(m: Model, all: Piece[], { page, up = '', after = m.lastPos(page, up), before = null }: Where, made = Date.now(), name: (n: number) => string = () => newId()): { ops: Op[]; made: string[] } {
  const ops: Op[] = [], out: string[] = [], over: { id: string; last: string | null }[] = [{ id: up, last: after }];
  for (const [n, p] of all.entries()) {
    over.length = Math.min(over.length, p.depth + 1);
    const at = over.at(-1)!, id = name(n), was = p.id ? m.line(p.id) : undefined;
    at.last = between(at.last, over.length === 1 ? before : null);
    ops.push(['line', id, { page, up: at.id, pos: at.last, words: p.words, look: p.look, things: p.things ?? [], ...(p.size && p.size !== 1 ? { size: p.size } : {}), ...(p.done ? { done: true } : {}), ...(was ? { same: m.says(p.id!), ...sizes(was), ...(was.at && (was.at.t !== undefined || (was.at.x !== undefined && over.length > 1)) ? { at: was.at } : {}) } : {}), made }]);
    if (over.length === 1) out.push(id);
    over.push({ id, last: null });
  }
  return { ops, made: out };
}
/**
 * Words put into a list are one more point of it: what they are put after decides, or what they are put before where the
 * list begins. Between a point and a paragraph they stay words. `chosen`: that place on the page was meant. Sent only to an
 * outline, they join when all of it is one list; what is thrown at a day has nothing to do with what is last on it.
 */
export function joined(m: Model, all: Piece[], { page, up = '', after, before = null }: Where, chosen = false): Piece[] {
  if (!(chosen || page[0] === 'l') || !all.length || all.some((p) => p.look || !p.words || p.things?.length || p.id || itemOf(m, p.words))) return all;
  const kin = kids(m, page, up).map((l) => m.seen(l)).filter((l) => l.words || l.things.length || l.look), k = after === undefined ? kin.length : after === null ? 0 : kin.findLastIndex((l) => l.pos <= after) + 1;
  const is = (l: Line | undefined): string => (!l || rank(l.look) || l.look === 'hr' ? 'end' : /^(li|ol|todo)$/.test(l.look) ? l.look : ''), over = is(kin[k - 1]), next = is(before === null ? undefined : kin[k]), look = over === 'end' ? next : next ? over : '';
  return look && look !== 'end' && (chosen || kin.every((l) => l.look === look)) ? all.map((p) => ({ ...p, look })) : all;
}
/** Headings of what came in, no larger than fits under one of this size. */
export function fitted(all: Piece[], size: number): Piece[] {
  const least = Math.min(...all.map((p) => rank(p.look)).filter(Boolean));
  if (!size || least > size || least === Infinity) return all;
  return all.map((p) => (rank(p.look) ? { ...p, look: `h${Math.min(6, rank(p.look) + size + 1 - least)}` } : p));
}
/** Lines put somewhere else, as the same ones or taken there. `size`: how large the first is to be there, if it is a heading; those within it go with it. */
export function sent(m: Model, ids: string[], where: Where, way: 'move' | 'also', size = 0): Op[] {
  const { ops, made } = way === 'also' ? also(m, ids, where) : { ops: moved(m, ids, where), made: top(m, ids) }, first = top(m, ids);
  if (!size || !rank(m.line(first[0])?.look ?? '')) return ops;
  const looks = new Map(sized(first.map((id, i): Row => ({ id: made[i], depth: 0, look: m.line(id)?.look ?? '' })), size).map((x) => [x.id, x.look]));
  return ops.map((o): Op => (o[0] === 'line' && looks.has(o[1]) ? ['line', o[1], { ...o[2], look: looks.get(o[1])! }] : o));
}

/** A new outline, of what came or of lines there already. Nothing is taken from where it was. */
export function outlined(m: Model, lines: Piece[], name: string): { id: string; ops: Op[] } {
  const id = newId(), last = [...m.libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null);
  return { id, ops: [['place', id, { name, pos: between(last, null), made: Date.now() }], ...laid(m, lines, { page: `l:${id}`, after: null }).ops] };
}

/**
 * Lines, with all that is under them, become an outline of their own, and where they stood it stands by its name. The first
 * is that name, unless it says too much for one, or holds a picture: then it goes in with the others.
 */
export function apart(m: Model, ids: string[], named: (l: Line) => string): { id: string; ops: Op[] } {
  const all = top(m, [...new Set(ids.flatMap((id) => section(m, id)))]), l = m.line(all[0])!, says = named(l), is = !!says && says.length <= 90 && !l.things.length, id = newId(), item = `[[l:${id}]]`, look = rank(l.look) ? '' : l.look;
  const last = [...m.libraries.values()].reduce<string | null>((a, x) => (a === null || x.pos > a ? x.pos : a), null), take = is ? [...kids(m, l.page, l.id).map((k) => k.id), ...all.slice(1)] : all, over = kids(m, l.page, l.up);
  return { id, ops: [
    ['place', id, { name: is ? says : '', pos: between(last, null), made: Date.now() }], ...moved(m, take, { page: `l:${id}`, up: '', after: null }),
    ...(is ? changed(m, l.id, { words: item, look, fold: false, size: 1 }) : [['line', newId(), { page: l.page, up: l.up, pos: between(over[over.findIndex((k) => k.id === l.id) - 1]?.pos ?? null, l.pos), words: item, look, made: Date.now() }] as Op]),
  ] };
}
