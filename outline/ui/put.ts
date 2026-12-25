// Putting what is carried into a page, whichever page and whatever it is: at its end, under a heading, under a line; as an
// outline of its own; or with a thing or an outline, as something said about it. Lines of one's own stand there as the same
// lines; what comes from elsewhere is made into lines first.
import { dayOf } from '../core/bits.ts';
import { outlineOf, pieces, type Piece } from '../core/in.ts';
import { rank, type Op, type Spot } from '../core/model.ts';
import { by, fitted, laid, outlined, section, sent, under, type Where } from '../core/place.ts';
import { reach, type Row } from '../core/section.ts';
import { alive, came, type Carry, type Way } from './drag.ts';
import { mem } from './memory.ts';

/** What came from another app, as lines of today; their names. */
export async function written(c: Carry): Promise<string[]> { const { ops, made } = laid(mem, await asPieces(c), { page: `d:${dayOf(Date.now())}` }); mem.change(ops); return made; }

/** What was carried, as pieces: lines with what stands under them, a document's text, words from anywhere. `whole`: a document as itself, an outline by its name. */
async function asPieces(c: Carry, whole = false): Promise<Piece[]> {
  if (c.lines.length && !c.alone) {
    const out: Piece[] = [], had = new Set<string>();
    for (const id of c.lines) {
      const on = mem.page(mem.lines.get(id)?.page ?? ''), i = on.findIndex(({ line }) => line.id === id);
      if (i < 0 || had.has(id)) continue;
      for (const { line: l, depth } of on.slice(i, reach(on.map(({ line, depth: d }): Row => ({ id: line.id, depth: d, look: line.look })), i))) if (!had.has(l.id)) { had.add(l.id); out.push({ id: l.id, words: l.words, look: l.look, depth: depth - on[i].depth, done: l.done, things: l.things }); }
    }
    return out;
  }
  if (c.place && !whole && /^[dl]:/.test(c.place)) return mem.page(c.place).map(({ line: l, depth }) => ({ id: l.id, words: l.words, look: l.look, depth, done: l.done, things: l.things }));
  if (c.place) return [{ words: `[[${c.place}]]`, look: '', depth: 0 }];
  if (whole && c.things.length) return c.things.map((t) => ({ words: '', look: '', depth: 0, things: [t] }));
  const t = c.things.length === 1 ? mem.things.get(c.things[0]) : undefined;
  if (t && /^(doc|page)$/.test(t.kind)) {
    const { text, type } = await (await fetch(`/read/${t.id}`)).json() as { text: string; type: string }, all = pieces(type === 'md' ? { md: text } : type === 'html' ? { html: text } : { text });
    if (all.length) return alive(all);
  }
  if (c.things.length) return [{ words: '', look: '', depth: 0, things: c.things }];
  return came(c);
}

/** An outline of its own, of what was carried. Nothing is taken from where it was; made of a document, it has that as its first reference. */
export async function fresh(c?: Carry): Promise<string> {
  const t = c?.things.length === 1 && (c.alone || !c.lines.length) ? mem.things.get(c.things[0]) : undefined, all = c ? await asPieces(c) : [];
  const { name, lines } = outlineOf(all, t && all.length > 1 ? t.title : ''), { id, ops } = outlined(mem, lines, name);
  mem.change(t && all.length > 1 ? [...ops, ...laid(mem, [{ words: '', look: '', depth: 0, things: [t.id] }], { page: `o:${id}` }).ops] : ops);
  return id;
}

/** What stands under a heading already, or on the page before its first: let go there once more, it is still there once. */
function stands(page: string, line: string): Set<string> {
  const all = mem.page(page), rows = all.map(({ line: l, depth }): Row => ({ id: l.id, depth, look: l.look })), i = line ? rows.findIndex((x) => x.id === line) : -1;
  return new Set(all.slice(i + 1, line ? reach(rows, i) : undefined).map(({ line: l }) => mem.root(l.id)));
}
/** Put what was carried into a page: at its end, or under one of its headings. A line stands there as well as where it was; with Shift, only there. */
export function into(c: Carry, page: string, way: Way = 'also', line = '', taken: Op[] = []): void {
  const where = line && mem.lines.has(line) ? under(mem, line) : { page, up: '', size: 0 }, had = way === 'move' ? new Set<string>() : stands(page, line), lines = c.alone ? [] : c.lines.flatMap((id) => section(mem, id)).filter((id) => !had.has(mem.root(id)));
  if (!lines.length && c.lines.length && !c.alone) return;
  if (lines.length) { const own = rank(mem.line(lines[0])?.look ?? ''); mem.change([...taken, ...sent(mem, lines, where, way, own && where.size ? Math.min(6, Math.max(own, where.size + 1)) : 0)]); return; }
  void put(c, where, where.size, taken);
}
/** Lay down what came where it is to be; the last line of it. */
async function put(c: Carry, where: Where, size = 0, taken: Op[] = []): Promise<string> {
  const { ops, made } = laid(mem, fitted(await asPieces(c, !!taken.length), size), where);
  mem.change([...taken, ...ops]);
  return made.at(-1) ?? '';
}
/** What was caught in another app goes after a line, or to the end of a page. The line it is on now, for what comes next. */
export const caught = (c: Carry, page: string, after = ''): Promise<string> => { const l = mem.lines.get(after); return put(c, l && !l.gone && l.page === page ? by(mem, after, true) : { page }); };
/**
 * Something put with a thing or an outline: `page` is what is said about it. A link or a file is a reference there, words a
 * note, in their place by time. `line`: where the thing stood; `spot`: where on it the words were let go; `taken`: how it
 * leaves where it was.
 */
export async function attach(c: Carry, page: string, way: Way = 'also', line = '', spot: Spot | null = null, taken: Op[] = []): Promise<void> {
  const own = c.alone && way === 'also' ? [] : c.lines.filter((id) => mem.lines.get(id)?.page !== page), ops = own.length ? sent(mem, own, { page }, way) : c.lines.length && !c.alone ? [] : laid(mem, await asPieces(c, true), { page }).ops;
  let first = true;
  mem.change([...taken, ...ops.map((o): Op => {
    if (o[0] !== 'line' || o[2].page !== page || o[2].up) return o;
    const l = mem.lines.get(o[1]), words = o[2].words ?? l?.words, things = o[2].things ?? l?.things, at = first && spot && words && !things?.length ? spot : null;
    first = false;
    return ['line', o[1], { ...o[2], in: line, at }];
  })]);
}
