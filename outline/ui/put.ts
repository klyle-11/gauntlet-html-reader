// Putting what is carried into a page, whichever page and whatever it is: at its end, under a heading, under a line; as an
// outline of its own; or with a thing or an outline, as something said about it. Lines of one's own stand there as the same
// lines; what comes from elsewhere is made into lines first.
import { dayOf, newId } from '../core/bits.ts';
import { outlineOf, pieces, type Piece } from '../core/in.ts';
import { itemOf } from '../core/item.ts';
import { rank, type Fields, type Op, type Spot, type Thing } from '../core/model.ts';
import { atEnd, by, fitted, joined, laid, outlined, section, sent, under, type Where } from '../core/place.ts';
import { reach, type Row } from '../core/section.ts';
import { alive, came, type Carry, type Way } from './drag.ts';
import { mem } from './memory.ts';
import type { Pencil } from './shell.ts';

/** What came from another app, as lines of today; their names. */
export async function written(c: Carry): Promise<string[]> { const { ops, made } = lay(c, await asPieces(c), { page: `d:${dayOf(Date.now())}` }); mem.change(ops); return made; }

/**
 * What the first line of what was carried is called: as the app it was picked up in calls it (`as`), so that the app finds
 * it here as what it put. A line of that name that stands already is left alone, and this one is a line like any other.
 */
export const namedBy = (c: Pick<Carry, 'as'>): string => { const had = c.as ? mem.lines.get(c.as) : undefined; return c.as && !(had && !had.gone) ? c.as : ''; };
/** Lines for what was carried, the first by its name. One of that name that was taken away comes back, as what is put “again” on the wire does. */
function lay(c: Carry, all: Piece[], where: Where): { ops: Op[]; made: string[] } {
  const name = namedBy(c), back = !!name && mem.lines.has(name), { ops, made } = laid(mem, all, where, Date.now(), name ? (n) => (n ? newId() : name) : undefined), first = ops[0];
  if (!first || !(back || c.at)) return { ops, made };
  const gone = back ? (first[2] as Fields<'line'>).things?.filter((t) => mem.things.get(t)?.gone).map((t): Op => ['thing', t, { gone: 0 }]) ?? [] : [];
  return { ops: [...gone, ['line', first[1], { ...first[2] as Fields<'line'>, ...(back ? { gone: 0 } : {}), ...(c.at ? { at: c.at } : {}) }], ...ops.slice(1)], made };
}

/** What was carried, as pieces: lines with what stands under them, a day by its lines, an outline as itself, things as themselves, words from anywhere. `whole`: each thing on a line. */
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
  if (c.place && !whole && c.place[0] === 'd') return mem.page(c.place).map(({ line: l, depth }) => ({ id: l.id, words: l.words, look: l.look, depth, done: l.done, things: l.things }));
  if (c.place) return [{ words: `[[${c.place}]]`, look: '', depth: 0 }];
  if (whole && c.things.length) return c.things.map((t) => ({ words: '', look: '', depth: 0, things: [t] }));
  if (c.things.length) return [{ words: '', look: '', depth: 0, things: c.things }];
  return came(c);
}

/** The text of a document or a page, as lines. None when it cannot be read now. */
async function textOf(t: Thing): Promise<Piece[]> {
  const r = await fetch(`/read/${t.id}`).catch(() => null);
  if (!r?.ok) return [];
  const { text, type } = await r.json() as { text: string; type: string };
  return alive(pieces(type === 'md' ? { md: text } : type === 'html' ? { html: text } : { text }));
}

/** An outline of its own, of what was carried. Nothing is taken from where it was; made of a document, it has that as its first reference. */
export async function fresh(c?: Carry): Promise<string> {
  const t = c?.things.length === 1 && (c.alone || !c.lines.length) ? mem.things.get(c.things[0]) : undefined, text = t && /^(doc|page)$/.test(t.kind) ? await textOf(t) : [], all = text.length ? text : c ? await asPieces(c) : [];
  const { name, lines } = outlineOf(all, t && (all.length > 1 || !text.length) ? t.title : ''), { id, ops } = outlined(mem, lines, name);
  mem.change(t && text.length ? [...ops, ...laid(mem, [{ words: '', look: '', depth: 0, things: [t.id] }], { page: `o:${id}` }).ops] : ops);
  return id;
}

/** What stands under a heading already, or on the page: let go there once more, it is still there once. */
function stands(page: string, line: string): Set<string> {
  const all = mem.page(page), rows = all.map(({ line: l, depth }): Row => ({ id: l.id, depth, look: l.look })), i = line ? rows.findIndex((x) => x.id === line) : -1;
  return new Set(all.slice(i + 1, line ? reach(rows, i) : undefined).flatMap(({ line: l }) => [mem.root(l.id), ...l.things, itemOf(mem, l.words)]));
}
/** Put what was carried into a page: at its end, or under one of its headings, or into the outline that a line of it is the item of. A line stands there as well as where it was; with Shift, only there. */
export async function into(c: Carry, page: string, way: Way = 'also', line = '', taken: Op[] = []): Promise<void> {
  const inner = line && /^[dl]/.test(page) ? itemOf(mem, mem.line(line)?.words ?? '') : '';
  if (inner) return into(c, inner, way, '', taken);
  const where = line && mem.lines.has(line) ? under(mem, line) : { ...atEnd(mem, page), size: 0 }, had = way === 'move' ? new Set<string>() : stands(page, line);
  // An outline is not put into itself, nor by its name alone where it stands already.
  const own = (id: string): boolean => { const { words } = mem.line(id)!, to = itemOf(mem, words); return to === page || (!!to && words === `[[${to}]]` && had.has(to)); }, lines = c.alone ? [] : c.lines.flatMap((id) => section(mem, id)).filter((id) => !had.has(mem.root(id)) && !own(id));
  if ((!lines.length && c.lines.length && !c.alone) || (c.place && !c.lines.length && (c.place === page || had.has(c.place)))) return;
  if (lines.length) { const size = rank(mem.line(lines[0])?.look ?? ''); mem.change([...taken, ...sent(mem, lines, where, way, size && where.size ? Math.min(6, Math.max(size, where.size + 1)) : 0)]); return; }
  const things = c.things.filter((id) => !had.has(id));
  if (c.things.length && !things.length) { if (taken.length) mem.change(taken); return; }
  await put({ ...c, things }, where, !!line, where.size, taken);
}
/** Lay down what came where it is to be; the last line of it. `chosen`: at that line, and not only on that page. */
export async function put(c: Carry, where: Where, chosen = false, size = 0, taken: Op[] = []): Promise<string> {
  const { ops, made } = lay(c, joined(mem, fitted(await asPieces(c, !!taken.length), size), where, chosen), where);
  mem.change([...taken, ...ops]);
  return made.at(-1) ?? '';
}
/** What was caught in another app goes where the pencil lies, or to the end of the page. The line it is on now, for what comes next. */
export const caught = (c: Carry, { page, line, before, depth }: Pencil): Promise<string> => { const l = mem.lines.get(line), on = !!l && !l.gone && l.page === page; return put(c, on ? by(mem, line, !before, depth) : { page }, on); };
/**
 * Something put with a thing or an outline: `page` is what is said about it. A link or a file is a reference there, words a
 * note, in their place by time. `line`: where the thing stood; `spot`: where on it the words were let go; `taken`: how it
 * leaves where it was.
 */
export async function attach(c: Carry, page: string, way: Way = 'also', line = '', spot: Spot | null = null, taken: Op[] = []): Promise<void> {
  const own = c.alone && way === 'also' ? [] : c.lines.filter((id) => mem.lines.get(id)?.page !== page), ops = own.length ? sent(mem, own, { page }, way) : c.lines.length && !c.alone ? [] : lay(c, await asPieces(c, true), { page }).ops;
  let first = true;
  mem.change([...taken, ...ops.map((o): Op => {
    if (o[0] !== 'line' || o[2].page !== page || o[2].up) return o;
    const l = mem.lines.get(o[1]), words = o[2].words ?? l?.words, things = o[2].things ?? l?.things, at = first && spot && words && !things?.length ? spot : null;
    first = false;
    return ['line', o[1], { ...o[2], in: line, at }];
  })]);
}
