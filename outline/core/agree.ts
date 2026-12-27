// Two orders of the same lines made one. Someone moved a line here while someone else moved another there: both stand
// where they were put. Which of the two sides is right about a line is known by when it was last put somewhere: the later
// one. All the others stay where they are, and what was put after a line goes along with it.
//
// Nothing here knows of files, or of who wrote what: lines in, lines out. A time is any text that sorts so, '' for never.
import { spread } from './bits.ts';
import { rising } from './text.ts';

/** A line of ours where it is read: under which, and when it was last put there, or the line it is under was. */
export interface Seat { id: string; up: string; at: string }
/** The same on the other side. `at`: when it was put there by someone else; `told`: by anyone, us as well. */
export interface Their extends Seat { told: string }
export interface Met { id: string; up: string; by: 'ours' | 'theirs' }

const under = (all: Seat[]): Map<string, string[]> => { const out = new Map<string, string[]>(); for (const { id, up } of all) { const kin = out.get(up); if (kin) kin.push(id); else out.set(up, [id]); } return out; };

/**
 * Of lines in one order, those that stay where they are to have them in another, `nth`: whoever was put there first before
 * the others. What was moved last is what was moved. `firm`: some that stay anyway, and stand the same way in both.
 */
export function calm(ids: string[], nth: Map<string, number>, when: (id: string) => string, firm = new Set<string>()): string[] {
  const out = ids.filter((id) => firm.has(id)), place = new Map(ids.map((id, i) => [id, i])), at = (id: string): number => nth.get(id)!;
  for (const [id] of ids.filter((id) => !firm.has(id)).map((id) => [id, when(id)]).sort(([, x], [, y]) => (x < y ? -1 : x > y ? 1 : 0))) {
    let lo = 0, hi = out.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (place.get(out[m])! < place.get(id)!) lo = m + 1; else hi = m; }
    if ((!lo || at(out[lo - 1]) < at(id)) && (lo === out.length || at(id) < at(out[lo]))) out.splice(lo, 0, id);
  }
  return out;
}

/** Both sides in the order they are read, to one. */
export function agreed(ours: Seat[], theirs: Their[]): Met[] {
  const a = new Map(ours.map((x) => [x.id, x])), b = new Map(theirs.map((x) => [x.id, x])), nth = new Map(theirs.map((x, i) => [x.id, i])), kinA = under(ours), kinB = under(theirs), by = new Map<string, Met['by']>();
  for (const { id, at } of theirs) { const own = a.get(id); by.set(id, !own || at > own.at ? 'theirs' : 'ours'); }
  for (const { id } of ours) if (!by.has(id)) by.set(id, 'ours');
  const up = (id: string): string => { const to = (by.get(id) === 'theirs' ? b : a).get(id)!.up; return by.has(to) ? to : ''; };
  // Each side put one of two under the other. Ours stays as it is then.
  const ends = new Map([['', true]]);
  for (const first of by.keys()) for (;;) {
    const way: string[] = [];
    let at = first;
    while (!ends.has(at) && !way.includes(at)) { way.push(at); at = up(at); }
    const round = ends.has(at) ? [] : way.slice(way.indexOf(at)).filter((id) => by.get(id) === 'theirs' && a.has(id));
    if (!round.length) { for (const id of way) ends.set(id, true); break; }
    for (const id of round) by.set(id, 'ours');
  }
  const here = new Map<string, Set<string>>(), out: Met[] = [];
  for (const id of by.keys()) { const to = up(id), all = here.get(to); if (all) all.add(id); else here.set(to, new Set([id])); }
  const go = (to: string): void => {
    const all = here.get(to);
    if (all) for (const id of row(all, to)) { out.push({ id, up: to, by: by.get(id)! }); go(id); }
  };
  /** Those under one line, in order. */
  const row = (all: Set<string>, to: string): string[] => {
    const own = (kinA.get(to) ?? []).filter((id) => all.has(id)), their = (kinB.get(to) ?? []).filter((id) => all.has(id)), both = own.filter((id) => b.get(id)?.up === to);
    // First those that nobody has moved since both sides had them, in the order they have. Then every other that stands the same way between them on both sides.
    const settled = both.filter((id) => { const x = a.get(id)!, y = b.get(id)!; return y.at <= x.at && x.at <= y.told; }), firm = new Set(rising(settled.map((id) => nth.get(id)!)).map((i) => settled[i])), steady = calm(both, nth, (id) => { const x = a.get(id)!.at, y = b.get(id)!.at; return x > y ? x : y; }, firm);
    if (steady.length === all.size) return steady;
    const next = new Map<string, string>(), put = new Set(steady);
    let last = '';
    for (const id of steady) { next.set(last, id); last = id; }
    const at = [their, own].map((l) => new Map(l.map((id, i) => [id, i])));
    /** After what it comes after on its side, which may have to be put somewhere first. */
    const seat = (id: string, busy: Set<string>): void => {
      if (put.has(id)) return;
      busy.add(id);
      const side = by.get(id) === 'theirs' ? 0 : 1, kin = side ? own : their;
      let before = '';
      for (let i = at[side].get(id)! - 1; i >= 0 && busy.size < 400; i--) { if (busy.has(kin[i])) continue; seat(kin[i], busy); before = kin[i]; break; }
      const after = next.get(before);
      next.set(before, id); if (after !== undefined) next.set(id, after); else next.delete(id);
      put.add(id);
    };
    // Ours first: what is new there comes right after what it was put after, before an empty line someone writes on here.
    for (const id of own) if (by.get(id) === 'ours') seat(id, new Set());
    for (const id of their) if (by.get(id) === 'theirs') seat(id, new Set());
    const list: string[] = [];
    for (let id = next.get(''); id !== undefined; id = next.get(id)) list.push(id);
    return list;
  };
  go('');
  return out;
}

/** What the other side says of a line's place among headings. */
export interface Heads {
  /** How large a heading it is; 0 for any other line. */
  rank(id: string): number;
  /** Under which it stands on the other side; null for one that is not there yet. */
  up(id: string): string | null;
  /**
   * Whether it was the other side that said the last of all that: where it stands, and of these headings where they stand and
   * that they are some. Or it has changed one of `beside` since: the line before it, and the one all of these are under.
   * `sized`: a heading here would be larger or smaller then, which is only so for something that was moved there just now.
   */
  later(id: string, among: string[], beside: string[], sized: boolean): boolean;
}
/**
 * On the other side, what follows a heading stands under it, and so does a smaller heading. Under which line each is to
 * stand there; and how large headings have to be here for that, where it was someone there who moved one in or out.
 */
export function headed(all: Met[], h: Heads): { up: Map<string, string>; rank: Map<string, number> } {
  const up = new Map<string, string>(), rank = new Map<string, number>(), rows = under(all.map((x) => ({ ...x, at: '' })));
  for (const [to, kin] of rows) {
    // The headings that are open, each with how large it is and the least of those that came under it.
    const open: { id: string; rank: number; inner: number }[] = [{ id: to, rank: 0, inner: 0 }];
    let before = '';
    for (const id of kin) {
      const own = h.rank(id), at = own ? open.findLastIndex((x) => x.rank < own) : open.length - 1, says = h.up(id), other = says === null ? -1 : open.findIndex((x) => x.id === says);
      // As large as the one before it there, or one step smaller than the one it is under. There are only six sizes: under the last it is as large as that one.
      const size = own && other >= 0 ? Math.min(6, open[other].inner || open[other].rank + 1) : own;
      let i = at, r = own;
      // What stands under a heading that was moved there goes with it.
      if (other >= 0 && other !== at && (rank.has(open[at].id) || rank.has(open[other].id) || h.later(id, open.slice(Math.min(at, other) || 1, Math.max(at, other) + 1).map((x) => x.id), [before, to], size !== own))) {
        i = other;
        if (size !== own) rank.set(id, r = size);
      }
      up.set(id, open[i].id);
      open.length = i + 1;
      if (r) { open[i].inner = r; open.push({ id, rank: r, inner: 0 }); }
      before = id;
    }
  }
  return { up, rank };
}

/**
 * Places for lines that stand in this order: whoever has one that fits keeps it. `likes`: the one it would have if it may
 * choose. Two that were put at the same place at the same time may have the same one: nothing would fit between them.
 */
export function seated(all: { has?: string; likes?: string }[]): string[] {
  const has = all.map((x) => x.has);
  if (all.every((x, i) => x.has !== undefined && (!i || has[i - 1]! < x.has))) return has as string[];
  const some = all.flatMap((x, i) => (x.has === undefined ? [] : [i])), order = new Map([...new Set(some.map((i) => has[i]!))].sort().map((p, i) => [p, i])), keeps = rising(some.map((i) => order.get(has[i]!)!)).map((k) => some[k]);
  const out: string[] = [];
  for (const end of [...keeps, all.length]) {
    const lo = out.at(-1) ?? null, hi = has[end] ?? null, free = all.slice(out.length, end), would = free.map((x) => x.likes ?? '');
    const fits = (l: string[]): boolean => l.every((p, i) => p && (i ? l[i - 1] < p : lo === null || lo < p)) && (hi === null || !l.length || l.at(-1)! < hi);
    if (free.length) { const made = fits(would) ? would : spread(lo, hi, free.length); if (!fits(made) || made.some((p) => p.length > 200)) return spread(null, null, all.length); out.push(...made); }
    if (end < all.length) out.push(hi!);
  }
  return out;
}
