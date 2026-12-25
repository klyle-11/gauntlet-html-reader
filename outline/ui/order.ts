// From lines as they stand on a page (each with how deep it is) to what is kept (the line each is under, and its place
// among its neighbours), changing as few of them as possible.
import { spread } from '../core/bits.ts';

export interface Standing { id: string; depth: number }
export interface Kept { up: string; pos: string }

export function placesFor(lines: Standing[], had: (id: string) => Kept | undefined): Map<string, Kept> {
  const over: string[] = [], groups = new Map<string, string[]>(), out = new Map<string, Kept>();
  for (const { id, depth } of lines) {
    const d = Math.min(depth, over.length), up = d ? over[d - 1] : '';
    over.length = d; over.push(id);
    const kin = groups.get(up);
    if (kin) kin.push(id); else groups.set(up, [id]);
  }
  for (const [up, kin] of groups) {
    // The longest run already in order keeps its places; only what moved gets a new one.
    const pos = kin.map((id) => { const k = had(id); return k && k.up === up ? k.pos : null; }), stay = longest(pos);
    for (let i = 0; i < kin.length;) {
      if (stay.has(i)) { out.set(kin[i], { up, pos: pos[i]! }); i++; continue; }
      let j = i;
      while (j < kin.length && !stay.has(j)) j++;
      const fresh = spread(i ? out.get(kin[i - 1])!.pos : null, j < kin.length ? pos[j]! : null, j - i);
      for (let k = i; k < j; k++) out.set(kin[k], { up, pos: fresh[k - i] });
      i = j;
    }
  }
  return out;
}

function longest(pos: (string | null)[]): Set<number> {
  const ends: number[] = [], before: number[] = [];
  pos.forEach((p, i) => {
    if (p === null) return;
    let low = 0, high = ends.length;
    while (low < high) { const mid = (low + high) >> 1; if (pos[ends[mid]]! < p) low = mid + 1; else high = mid; }
    before[i] = low ? ends[low - 1] : -1;
    ends[low] = i;
  });
  const out = new Set<number>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = before[i]) out.add(i);
  return out;
}
