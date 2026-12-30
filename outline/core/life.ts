// What a piece remembers. A picture, a passage, a line of one's own is one piece wherever it stands; what was written on
// it, and every place it has been with what was said there, belongs to it. In a new place it is clean, and says how much
// it remembers; asked, it shows it there, among what is new.
import { dayOf } from './bits.ts';
import type { Line, Model } from './model.ts';
import { typed } from './words.ts';

export interface Said {
  /** The line that says it, the page it is on, and when. */
  line: string; page: string; at: number;
  words: string;
  /** Written on it; beside it, where it stands; in a line that names it; said of a part of it; or how it was put there. */
  how: 'on' | 'with' | 'names' | 'part' | 'as';
  /** What stands under it there, and what stands beside it in the same line; of a reference, what it leads to. */
  under: string[]; beside: string[];
  /** The part of it that was meant. */
  part?: string;
  /** The other places where exactly this is said. */
  also: { line: string; page: string; at: number }[];
}

/** Said of something by pointing elsewhere: a link, a file, a picture, on the page of what it is about. */
export const isRef = (l: { page: string; things: string[] }): boolean => /^[to]:/.test(l.page) && l.things.length > 0;

/** Everything a piece remembers, in the order it happened. `here`: the line it is being looked at in. Of an outline: what is said about it, and on the pieces in it. */
export function life(m: Model, key: string, here = ''): Said[] {
  const out: Said[] = [], had = new Set<string>(here ? [here] : []), id = key.slice(2);
  const under = (l: Line, most = 8): string[] => {
    const out: string[] = [], kin = [...m.pages.get(l.page) ?? []].map((n) => m.lines.get(n)!).filter((x) => x.up === l.id).sort((a, b) => (a.pos < b.pos ? -1 : 1));
    for (const k of kin) { if (out.length >= most) break; const w = m.seen(k).words; if (w) out.push(w); out.push(...under(k, most - out.length)); }
    return out;
  };
  const say = (l: Line, how: Said['how'], part?: string): void => {
    if (had.has(l.id) || l.page === 'edge') return;
    had.add(l.id);
    const below = how === 'with' || how === 'as' ? under(l) : [], words = m.seen(l).words, same = isRef(l) ? undefined : out.find((s) => s.how === how && s.words === words && s.part === part && s.under.join('\n') === below.join('\n'));
    if (same) { same.also.push({ line: l.id, page: l.page, at: l.made }); return; }
    out.push({ line: l.id, page: l.page, at: l.made, words, how, under: below, beside: how === 'with' || isRef(l) ? m.seen(l).things.filter((t) => t !== id) : [], also: [], ...(part ? { part } : {}) });
  };
  if (key[0] === 't') {
    for (const { line } of m.page(key)) if (line.words || isRef(line)) say(line, 'on');
    for (const n of m.uses.get(key) ?? []) { const l = m.lines.get(n)!; for (const at of l.things.includes(id) ? m.family(n).filter((x) => m.seen(x).things.includes(id)) : [l]) say(at, l.things.includes(id) ? 'with' : 'names'); }
    for (const p of m.pieces.get(id) ?? []) if (!m.things.get(p)!.gone) {
      for (const { line } of m.page(`t:${p}`)) if (line.words || isRef(line)) say(line, 'part', p);
      for (const n of m.uses.get(`t:${p}`) ?? []) for (const at of m.family(n)) say(at, 'part', p);
    }
  } else if (key[0] === 'l') {
    for (const { line } of m.page(`o:${id}`)) if (line.words || isRef(line)) say(line, 'on');
    for (const n of m.uses.get(key) ?? []) say(m.lines.get(n)!, 'names');
    for (const { line: at } of m.page(key)) for (const t of at.things) for (const { line } of m.page(`t:${t}`)) if (line.words || isRef(line)) say(line, 'part', t);
  } else if (key[0] === 'n') {
    for (const l of m.family(id)) { say(l, 'as'); for (const n of m.uses.get(`n:${l.id}`) ?? []) say(m.lines.get(n)!, 'names'); }
  }
  return out.sort((a, b) => a.at - b.at || (a.line < b.line ? -1 : 1));
}

/**
 * The same, sorted for a place: what was written there and shows by itself, and the rest, which waits. `said` is how much
 * of the rest says something that is not already said here.
 */
export function waiting(m: Model, key: string, here: string): { own: Said[]; rest: Said[]; said: number } {
  const all = life(m, key, here), l = here ? m.line(here) : undefined, own = all.filter((s) => s.how === 'on' && isNew(m.lines.get(s.line)!, here)), rest = all.filter((s) => !own.includes(s));
  const said = rest.filter((s) => (s.words || s.under.length || (s.how === 'on' && s.beside.length)) && !(l && s.words && s.words === l.words && !s.under.length)).length;
  return { own, rest, said };
}

/** A note on a thing shows without being asked for in the place it was written in; on the thing by itself, that day. */
export const isNew = (note: Line, here: string, today = dayOf(Date.now())): boolean => (here ? note.in === here : dayOf(note.made) === today);

/** What is written on the face of a thing: at a spot of a picture, of a page of a PDF. `on`: also what was written before, elsewhere. */
export function notesOn(m: Model, thing: string, here: string, page?: number): { shown: { line: Line; old: boolean }[]; old: number; on: boolean } {
  const all = m.page(`t:${thing}`).map(({ line }) => line).filter((l) => l.at?.x !== undefined && (l.words || l.things.length) && (page === undefined || l.at.page === page)), on = here ? !!m.lines.get(here)?.show.includes(thing) : !!m.things.get(thing)?.show;
  const some = all.map((line) => ({ line, old: !isNew(line, here) }));
  return { shown: some.filter((n) => on || !n.old), old: some.filter((n) => n.old).length, on };
}

/** The words of a note on the face of a thing: a link that was written there says what it leads to. */
export const noteWords = (m: Model, l: Line): string => l.words || typed(l.things.map((t) => m.things.get(t)).map((t) => t?.title || t?.site || '').filter(Boolean).join(', '));

/** The outlines a thing stands in. */
export function outlinesOf(m: Model, thing: string): string[] {
  const out = new Set<string>();
  for (const n of m.uses.get(`t:${thing}`) ?? []) for (const l of m.family(n)) if (l.page[0] === 'l' && !m.libraries.get(l.page.slice(2))?.gone) out.add(l.page.slice(2));
  return [...out];
}

/** One thing said of an item: the line that says it, its words, when, and how it is about the item. */
export interface Note { line: string; words: string; at: number; how: 'on' | 'spot' | 'with' | 'under' | 'names' | 'part'; /** How far in it stands under the item's line. */ depth: number }
/** What was said of an item in one place: `place` is the outline (l:<id>), a day (d:<day>) for what stands in no outline, another item (t:<id>), or '' for the item by itself. `at`: the line it stands in there, to go to. */
export interface Told { place: string; at: string; notes: Note[] }

/**
 * All that was said of an item, everywhere: one part for each outline it stands in, in each every note with its time, the
 * latest first. A note is a line written on the item (in the box, or at a spot of its face), the words of the line it
 * stands in, every line set in under that line however many there are, and a line elsewhere that names it. Nothing is cut:
 * how much of a long one is shown is the window's business. The parts are in the order of their latest note; an outline
 * it stands in with nothing said has a part too.
 */
export function everything(m: Model, thing: string): Told[] {
  const out = new Map<string, Told>(), had = new Set<string>(), key = `t:${thing}`;
  const placeOf = (page: string): string => (page[0] === 'o' ? `l:${page.slice(2)}` : page === 'edge' ? '' : page);
  const part = (place: string, at = ''): Told => { let p = out.get(place); if (!p) out.set(place, p = { place, at, notes: [] }); if (at && !p.at) p.at = at; return p; };
  const say = (place: string, l: Line, how: Note['how'], depth = 0, at = ''): void => {
    if (had.has(l.id)) return;
    had.add(l.id);
    const words = how === 'on' || how === 'spot' ? noteWords(m, l) : m.seen(l).words;
    if (words) part(place, at).notes.push({ line: l.id, words, at: l.made, how, depth });
  };
  const below = (place: string, l: Line, depth: number, at: string): void => {
    const kin = [...m.pages.get(l.page) ?? []].map((n) => m.lines.get(n)!).filter((x) => x.up === l.id && !x.gone).sort((a, b) => (a.pos < b.pos ? -1 : 1));
    for (const k of kin) { say(place, k, 'under', depth, at); below(place, k, depth + 1, at); }
  };
  // Where it stands: the words of its line, and all that is set in under it.
  for (const n of m.uses.get(key) ?? []) {
    const l = m.lines.get(n);
    if (!l || l.gone || l.page === 'edge') continue;
    if (!l.things.includes(thing)) { say(placeOf(l.page), l, 'names', 0, l.id); continue; }
    for (const at of m.family(n).filter((x) => !x.gone && x.page !== 'edge' && m.seen(x).things.includes(thing))) {
      const place = placeOf(at.page);
      if (/^[tn]:/.test(place) && place !== key) { say(place, at, 'with', 0, at.id); continue; }
      if (place === key) continue;
      part(place, at.id);
      say(place, at, 'with', 0, at.id); below(place, at, 1, at.id);
    }
  }
  // Written on it: with the outline it was written in, or with the item by itself.
  for (const { line } of m.page(key)) {
    if (line.gone || (!line.words && !line.things.length)) continue;
    const from = line.in ? m.lines.get(line.in) : undefined, place = from && !from.gone ? placeOf(from.page) : '';
    say(/^[ld]:/.test(place) ? place : '', line, line.at?.x !== undefined ? 'spot' : 'on', 0, /^[ld]:/.test(place) ? from!.id : '');
  }
  // On a part that was taken from it.
  for (const p of m.pieces.get(thing) ?? []) if (!m.things.get(p)?.gone) for (const { line } of m.page(`t:${p}`)) if (line.words) { const from = line.in ? m.lines.get(line.in) : undefined, place = from && !from.gone ? placeOf(from.page) : ''; say(/^[ld]:/.test(place) ? place : '', line, 'part'); }
  const latest = (t: Told): number => Math.max(0, ...t.notes.map((n) => n.at));
  for (const t of out.values()) t.notes.sort((a, b) => b.at - a.at || (a.line < b.line ? 1 : -1));
  return [...out.values()].filter((t) => t.notes.length || t.place[0] === 'l').filter((t) => t.place[0] !== 'l' || !m.libraries.get(t.place.slice(2))?.gone).sort((a, b) => latest(b) - latest(a) || (a.place < b.place ? -1 : 1));
}
