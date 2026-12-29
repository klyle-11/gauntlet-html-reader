// What was collected, on shelves: by when it was kept, where it is from, what it is, or the outlines it stands in. A
// piece is not in any of these the way a file is in a folder. They are ways of looking at the same things.
import { addDays, dayOf, MONTHS } from './bits.ts';
import type { Model, Thing } from './model.ts';

export type By = 'time' | 'source' | 'kind' | 'outline';
/** `keys`: t:<thing>, n:<line>, l:<outline> or h:<a document of the hub>. `place`: the outline this shelf is. */
export interface Shelf { key: string; name: string; keys: string[]; place?: string }

const KINDS: [string, string][] = [['picture', 'Pictures'], ['film', 'Films'], ['sound', 'Sounds'], ['piece', 'Passages'], ['page', 'Pages'], ['doc', 'Documents'], ['file', 'Other files'], ['line', 'Your own words'], ['outline', 'Outlines']];
/** A part of a picture is looked at as a picture, a stretch of a film as a film. */
function kindOf(m: Model, t: Thing): string {
  if (t.kind === 'piece' && !t.words) { const of = m.things.get(t.of); return of && of.id !== t.id && of.kind !== 'piece' ? kindOf(m, of) : 'picture'; }
  return t.kind === 'pdf' ? 'doc' : t.kind;
}
/** Where a thing is from: its site, or that of what it was taken from. */
function sourceOf(m: Model, t: Thing): string {
  for (let x: Thing | undefined = t, n = 0; x && n < 4; x = m.things.get(x.of), n++) if (x.site) return x.site;
  return '';
}

/** When, as near as one remembers it. */
function whenOf(at: number, today: string): [string, string] {
  const day = dayOf(at), [y, mo] = day.split('-').map(Number);
  if (day >= today) return ['today', 'Today'];
  if (day === addDays(today, -1)) return ['yesterday', 'Yesterday'];
  if (day > addDays(today, -7)) return ['week', 'This week'];
  return [`${y}-${mo}`, `${MONTHS[mo - 1]} ${y}`];
}

/** The outlines something stands in, and when it was put there. A link kept with an outline's name is with that outline. */
function standing(m: Model): { in: Map<string, Map<string, number>>; used: Set<string> } {
  const out = new Map<string, Map<string, number>>(), used = new Set<string>();
  const add = (key: string, lib: string, at: number): void => { const had = out.get(key) ?? new Map<string, number>(); had.set(lib, Math.max(had.get(lib) ?? 0, at)); out.set(key, had); };
  for (const lib of m.libraries.values()) if (!lib.gone) for (const page of [`l:${lib.id}`, `o:${lib.id}`]) for (const { line } of m.page(page)) {
    for (const id of line.things) { add(`t:${id}`, lib.id, line.made); for (let t = m.things.get(id), n = 0; t?.of && n < 4; t = m.things.get(t.of), n++) used.add(`t:${t.of}`); }
    for (const id of m.family(line.id)) add(`n:${id.id}`, lib.id, line.made);
  }
  return { in: out, used };
}

/** On shelves, in the order one looks for them. On a shelf they stay in the order they came, but an outline's have what was put there last first. */
export function shelves(m: Model, keys: string[], by: By, { asked = false, now = Date.now() } = {}): Shelf[] {
  const out = new Map<string, Shelf>(), put = (key: string, name: string, what: string, place?: string): void => { const s = out.get(key); if (s) s.keys.push(what); else out.set(key, { key, name, keys: [what], ...(place ? { place } : {}) }); };
  const thing = (key: string): Thing | undefined => (key[0] === 't' ? m.things.get(key.slice(2)) : undefined);
  if (by === 'time') {
    const today = dayOf(now), at = (key: string): number => (thing(key) ?? (key[0] === 'n' ? m.lines.get(key.slice(2)) : key[0] === 'l' ? m.libraries.get(key.slice(2)) : undefined))?.made ?? 0;
    for (const [key, made] of keys.map((k) => [k, at(k)] as const).sort((a, b) => b[1] - a[1])) put(...(made ? whenOf(made, today) : ['', 'In the hub'] as [string, string]), key);
    return [...out.values()];
  }
  if (by === 'kind') {
    const names = new Map(KINDS);
    for (const key of keys) { const t = thing(key), kind = t ? kindOf(m, t) : key[0] === 'n' ? 'line' : key[0] === 'l' ? 'outline' : 'doc'; put(kind, names.get(kind)!, key); }
    return KINDS.flatMap(([k]) => out.get(k) ?? []);
  }
  if (by === 'source') {
    for (const key of keys) {
      const t = thing(key), site = t ? sourceOf(m, t) : '';
      if (key[0] === 'h' || site === 'hub') put('hub', 'The hub', key); else if (key[0] === 'n') put(':own', 'Your own words', key); else if (key[0] === 'l') put(':outlines', 'Outlines', key); else put(site || ':here', site || 'This computer', key);
    }
    // Many places one took a single thing from say little, each with a shelf to itself.
    const all = [...out.values()], once = all.filter((s) => s.keys.length === 1 && s.key[0] !== ':' && s.key !== 'hub');
    if (once.length < 6) return all;
    return [...all.filter((s) => !once.includes(s)), { key: ':else', name: 'One from each', keys: once.flatMap((s) => s.keys) }];
  }
  const on = standing(m), when = new Map<string, number>(), none: string[] = [];
  for (const key of keys) {
    if (key[0] === 'l') { put(key, m.libraries.get(key.slice(2))?.name ?? '', key, key); continue; }
    const libs = on.in.get(key);
    if (!libs) { if (!on.used.has(key)) none.push(key); continue; }
    for (const [id, at] of libs) { put(`l:${id}`, m.libraries.get(id)!.name, key, `l:${id}`); when.set(`l:${id} ${key}`, at); }
  }
  const all = [...out.values()].sort((a, b) => { const x = m.libraries.get(a.key.slice(2))!.pos, y = m.libraries.get(b.key.slice(2))!.pos; return x < y ? -1 : x > y ? 1 : 0; });
  if (!asked) for (const s of all) s.keys.sort((a, b) => (when.get(`${s.key} ${b}`) ?? 0) - (when.get(`${s.key} ${a}`) ?? 0));
  return [...(none.length ? [{ key: ':none', name: 'In no outline yet', keys: none }] : []), ...all];
}
