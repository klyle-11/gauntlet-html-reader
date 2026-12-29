// Two changed the same line without knowing of each other: on two computers, while a cloud was slow or one of them was
// shut; or here, someone typing while a change came in. Of two changes the later one stands (model.ts). But what the
// other did to another part of the line belongs there too, so both are put together. Where both put something else for
// the very same words, the later ones stand, and what the other said is shown under the line until someone chooses.
//
// That neither knew of the other is not guessed from the time. With each change of a line's words the log says which
// words it was made of (store.ts). So whoever has the logs can tell, today or in a year, and all come to the same.
import { byWhom, newest } from './bits.ts';
import { cameIn, inThere, isIn, type Fields, type Line, type Of, type Op, type Other, type Version } from './model.ts';
import type { Store } from './store.ts';
import { read, write, type Run } from './words.ts';

// what is the same in two lists ---------------------------------------------------------------------------------------

/** Where two lists have the same, in order: as much of it as there is. `worth`: how much each counts, up to 16. */
export function same(a: string[], b: string[], worth: (s: string) => number = () => 1): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, end = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) out.push([i, i++]);
  while (end < a.length - i && end < b.length - i && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(i, a.length - end), y = b.slice(i, b.length - end), n = x.length, w = y.length + 1;
  if (n && w > 1) {
    if (n * w <= 1_000_000) {
      const long = new Uint16Array((n + 1) * w), much = x.map(worth);
      for (let r = n - 1; r >= 0; r--) for (let c = w - 2; c >= 0; c--) long[r * w + c] = x[r] === y[c] ? long[(r + 1) * w + c + 1] + much[r] : Math.max(long[(r + 1) * w + c], long[r * w + c + 1]);
      for (let r = 0, c = 0; r < n && c < w - 1;) if (x[r] === y[c]) out.push([i + r++, i + c++]); else if (long[(r + 1) * w + c] >= long[r * w + c + 1]) r++; else c++;
    } else {
      // Very long and very different: by what is in each of them once, and then what is between those.
      const once = (l: string[]): Map<string, number> => { const at = new Map<string, number>(); l.forEach((s, k) => at.set(s, at.has(s) ? -1 : k)); return at; }, p = once(x), q = once(y);
      const both = [...p].flatMap(([s, r]) => (r >= 0 && (q.get(s) ?? -1) >= 0 ? [[r, q.get(s)!] as [number, number]] : [])).sort((s, t) => s[0] - t[0]), line = rising(both.map((s) => s[1])).map((k) => both[k]);
      let r0 = 0, c0 = 0;
      if (line.length) for (const [r, c] of [...line, [n, w - 1] as [number, number]]) { for (const [s, t] of same(x.slice(r0, r), y.slice(c0, c), worth)) out.push([i + r0 + s, i + c0 + t]); if (r < n) out.push([i + r, i + c]); r0 = r + 1; c0 = c + 1; }
    }
  }
  for (let k = end; k > 0; k--) out.push([a.length - k, b.length - k]);
  return out;
}
/** The same for the words of a text, cut at its spaces: it is the words that have to be found again, not the spaces between them. */
export function sameWords(a: string[], b: string[]): [number, number][] {
  const out = same(a, b, (w) => (/[\p{L}\p{N}]/u.test(w) ? 16 : w.trim() ? 4 : 1));
  // A word that was put in between two others came with a space, before it or after it: always taken as after it, so that two at one place are at one place.
  let i = -1, j = -1;
  for (const at of out) { if (!a[at[0]].trim()) { if (at[0] === i + 1 && b[j + 1] === b[at[1]]) at[1] = j + 1; else if (at[1] === j + 1 && a[i + 1] === a[at[0]]) at[0] = i + 1; } [i, j] = at; }
  return out;
}
/** Which of these go up, as many as there are: the rest was moved. */
export function rising(all: number[]): number[] {
  const tails: number[] = [], before: number[] = [];
  all.forEach((v, i) => { let lo = 0, hi = tails.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (all[tails[mid]] < v) lo = mid + 1; else hi = mid; } before[i] = lo ? tails[lo - 1] : -1; tails[lo] = i; });
  const out: number[] = [];
  for (let k = tails.at(-1) ?? -1; k >= 0; k = before[k]) out.push(k);
  return out.reverse();
}

// what two did to the same words --------------------------------------------------------------------------------------

/** How a text is read as runs, and written from them. */
export interface Signs { read(text: string): Run[]; write(runs: Run[]): string }
const OURS: Signs = { read, write }, LOOKS = ['b', 'i', 's', 'm', 'c', 'z', 'href', 'to'] as const;
/** A text as letters, and how each of them looks: nothing, or what is said of it. */
interface Drawn { text: string; look: string[] }

/**
 * What two did to the same words, each in another part of them; null when it was the same part. What both put in at one place
 * is both there. `wins`: where it was the same part, it is as it is there, and only there: never null then. The words are put
 * together by themselves, without signs, and how each of them looks after that: so there is never half a sign.
 */
export function merged(was: string, here: string, there: string, wins = false, signs = OURS, shared = false): string | null {
  // A place is one letter here that is in none of the texts, the same one wherever it is named.
  const taken = was + here + there, places = new Map<string, string>(), letter = (to: string): string => { let is = places.get(to); for (let n = 0xa000 + places.size; !is; n++) if (!taken.includes(String.fromCharCode(n)) && ![...places.values()].includes(String.fromCharCode(n))) places.set(to, is = String.fromCharCode(n)); return is; };
  const drawn = (s: string): Drawn => { const out: Drawn = { text: '', look: [] }; for (const r of signs.read(s)) { const text = r.to ? letter(r.to) : r.text, look = said(LOOKS.filter((k) => r[k]).map((k) => [k, r[k]])); out.text += text; for (let n = text.length; n; n--) out.look.push(look); } return out; };
  const [a, b, c] = [was, here, there].map(drawn), words = (s: string): string[] => s.split(/(\s+)/);
  // What stands beside a word is not the word: a comma, a bracket.
  for (const cut of [(s: string) => words(s).flatMap((w) => (w.trim() ? unsigned(w).filter(Boolean) : [w])), words]) {
    const text = mergedBy(a.text, b.text, c.text, wins, cut, shared);
    if (text !== null && addsUp(a.text, b.text, c.text, text, wins, shared)) return signs.write(dressed(text, a, b, c, cut));
  }
  return wins ? there : null;
}
/** Each letter looks as the one says who changed that. Where both did, each thing that is said of it by itself, and of two that say the same thing the later one. */
function dressed(text: string, was: Drawn, here: Drawn, there: Drawn, cut: (s: string) => string[]): Run[] {
  const now = cut(text), looks: string[] = [], odd: number[] = [], out: Run[] = [];
  const [a, b, c] = [was, here, there].map(({ text, look }) => { const all = cut(text), from: number[] = []; let n = 0; for (const w of all) { from.push(n); n += w.length; } const at = new Map(sameWords(all, now).map(([i, j]) => [j, from[i]])); return (j: number, k: number): string | undefined => (at.has(j) ? look[at.get(j)! + k] : undefined); });
  now.forEach((w, j) => { for (let k = 0; k < w.length; k++) {
    const x = a(j, k), y = b(j, k), z = c(j, k);
    if (y !== z && !w.trim()) odd.push(looks.length);
    looks.push((y === undefined ? z : z === undefined ? y : y === z || y === x || x === undefined ? z : z === x ? y : mixed(x, y, z)) ?? '');
  } });
  // A space that is not the same in both looks like the words on both sides of it, as far as those look alike.
  for (const n of odd) { let i = n, j = n; while (i >= 0 && !text[i].trim()) i--; while (j < text.length && !text[j].trim()) j++; looks[n] = said([...partsOf(looks[n])].filter(([k, v]) => [i, j].every((at) => partsOf(looks[at] ?? '').get(k) === v))); }
  looks.forEach((look, n) => { if (n && look === looks[n - 1] && !look.includes('"to"')) out.at(-1)!.text += text[n]; else { const is = Object.fromEntries(partsOf(look)) as unknown as Run; out.push({ ...is, text: is.to ? '' : text[n] }); } });
  return out;
}
const partsOf = (look: string): Map<string, unknown> => new Map(look ? JSON.parse(look) as [string, unknown][] : []), said = (parts: [string, unknown][]): string => (parts.length ? JSON.stringify(parts) : '');
function mixed(x: string, y: string, z: string): string { const [u, v, w] = [x, y, z].map(partsOf); return said(LOOKS.map((k): [string, unknown] => [k, w.get(k) !== u.get(k) ? w.get(k) : v.get(k)]).filter(([, is]) => is)); }
/** A word, and the signs before and after it. */
function unsigned(w: string): [string, string, string] { let i = 0, j = w.length; while (i < j && '([{"\'“‘*_~=`'.includes(w[i])) i++; while (j > i && ')]}"\'”’*_~=`.,;:!?…'.includes(w[j - 1])) j--; return [w.slice(0, i), w.slice(i, j), w.slice(j)]; }
function tally(s: string): Map<string, number> { const all = new Map<string, number>(); for (const x of s.split(/\s+/)) { const w = unsigned(x)[1]; if (w) all.set(w, (all.get(w) ?? 0) + 1); } return all; }
/**
 * Whether every word is there as often as what the two did to it makes it: none lost, none twice, none back again. `wins`:
 * the later one's stand where both changed the same, so some of the other's may be missing. `shared`: both have more in them
 * than what they are said to be made of, so a word that both put in is one and the same.
 */
function addsUp(was: string, here: string, there: string, now: string, wins: boolean, shared: boolean): boolean {
  const [a, b, c, d] = [was, here, there, now].map(tally);
  for (const w of new Set([...a.keys(), ...b.keys(), ...c.keys(), ...d.keys()])) {
    const [m, p, q, n] = [a, b, c, d].map((x) => x.get(w) ?? 0), more = p >= m && q >= m, less = p <= m && q <= m, both = shared && more ? Math.max(p, q) : Math.max(0, p + q - m);
    if (n > (wins ? Math.max(p, q, both) : less ? Math.min(p, q) : both) || (!wins && n < (more ? Math.max(p, q) : both))) return false;
  }
  return true;
}
function mergedBy(was: string, here: string, there: string, wins: boolean, words: (s: string) => string[], shared: boolean): string | null {
  const a = words(was), c = words(there), inC = new Map(sameWords(a, c)), once = (l: string[]): Map<string, number> => { const at = new Map<string, number>(); l.forEach((w, n) => at.set(w, at.has(w) ? -1 : n)); return at; };
  let b = words(here), inB = new Map(sameWords(a, b));
  // A word that both moved, each to another place, is where the later one put it, and only there.
  const [inWas, inHere, inThere] = [a, b, c].map(once), moved = new Set([...inWas].flatMap(([w, n]) => (n >= 0 && !inB.has(n) && !inC.has(n) && /[\p{L}\p{N}]/u.test(w) && inHere.get(w)! >= 0 && inThere.get(w)! >= 0 ? [inHere.get(w)!] : [])));
  if (moved.size) { b = b.filter((w, n) => !moved.has(n) && (w.trim() || !(moved.has(n - 1) || (n === b.length - 2 && moved.has(n + 1))))); inB = new Map(sameWords(a, b)); }
  let out = '', i = 0, j = 0, k = 0;
  for (let n = 0; n <= a.length; n++) {
    const q = n < a.length ? inB.get(n) : b.length, r = n < a.length ? inC.get(n) : c.length;
    if (q === undefined || r === undefined) continue;
    const s = a.slice(i, n), t = b.slice(j, q), u = c.slice(k, r), part = bothOf(s, t, u, shared) ?? (wins ? u.join('') : null);
    if (part === null) return null;
    // Nothing is left between two spaces: one of them goes as well.
    out += part + (!part && t.length && u.length && /\s$/.test(out) && !a[n]?.trim() ? '' : a[n] ?? '');
    i = n + 1; j = q + 1; k = r + 1;
  }
  return out;
}

const isWord = (w: string): boolean => /[\p{L}\p{N}]/u.test(w);
/** Without the words that were there before: one of the two took them out. */
const notIn = (was: string[], now: string[]): string[] => { const had = new Set(sameWords(was, now).filter(([i]) => isWord(was[i])).map(([, j]) => j)); return had.size ? now.filter((w, j) => !had.has(j) && (w.trim() || !had.has(j + 1))) : now; };
/** One after the other, never two words as one; what one ends with and the other begins with is there once. */
const seam = (x: string[], y: string[]): number => { for (let n = Math.min(x.length, y.length); n > 0; n--) if (y.slice(0, n).every((w, i) => x[x.length - n + i] === w) && y.slice(0, n).some(isWord)) return n; return 0; };
const oneAfter = (x: string[], y: string[]): string => {
  const a = x.join(''), b = y.slice(seam(x, y)).join(''), p = a.trimEnd(), q = b.trimStart(), gap = a.slice(p.length), next = b.slice(0, b.length - q.length);
  // Of the spaces between them one is enough: a line of its own stays one.
  return p + (gap && next ? (next.includes('\n') ? next : gap) : gap || next || (/[\p{L}\p{N}]\S*$/u.test(a) && /^[^\s.,;:!?…)\]}]*[\p{L}\p{N}]/u.test(b) ? ' ' : '')) + q;
};
/** What both put in at one place. Whoever puts them together, and whichever came first, it is in the same order: or they would come round to each other as another change. */
const bothIn = (x: string[], y: string[]): string => {
  const p = seam(x, y), q = seam(y, x), [a, b] = [x, y].map((l) => l.join('')), [s, t] = [a, b].map((l) => l.trim());
  // Nothing but a space of one of them is no word of its own.
  return !s || !t ? (s || (!t && a > b) ? a : b) : (p === q ? a < b : p > q) ? oneAfter(x, y) : oneAfter(y, x);
};

/** The same for words that nobody left as they were; null when each put others there. */
function bothOf(was: string[], here: string[], there: string[], shared: boolean): string | null {
  const [s, t, u] = [was, here, there].map((x) => x.join(''));
  if (t === s || t === u) return u;
  if (u === s) return t;
  // Both put the same there, and one of them more beside it. Where each put more, it only begins or ends the same, and is
  // there from both, but if it is known that both have it from elsewhere.
  let i = 0, end = 0;
  while (i < here.length && here[i] === there[i]) i++;
  while (end < Math.min(here.length, there.length) - i && here[here.length - 1 - end] === there[there.length - 1 - end]) end++;
  while (i && !here[i - 1].trim()) i--;
  while (end && !here[here.length - end].trim()) end--;
  let [x, y] = [here, there].map((l) => l.slice(i, l.length - end));
  // Where each put more, that both put a comma there says nothing: it goes with what follows it.
  if (x.length && y.length) { while (i && !isWord(here[i - 1])) i--; while (end && !isWord(here[here.length - end])) end--; [x, y] = [here, there].map((l) => l.slice(i, l.length - end)); }
  if (i + end && (![x, y].every((l) => l.some((w) => w.trim())) || (shared && !was.some(isWord)))) return here.slice(0, i).join('') + bothIn(notIn(was, x), notIn(was, y)) + here.slice(here.length - end).join('');
  if (!s.trim()) return bothIn(here, there);
  // One put more before or after them, the other put something else there: both can be.
  for (const [more, other] of [[there, here], [here, there]]) {
    if (was.every((w, i) => more[i] === w)) return oneAfter(other, more.slice(was.length));
    if (was.every((w, i) => more[more.length - was.length + i] === w)) return oneAfter(more.slice(0, -was.length), other);
  }
  // Both only took words out, each of them others: what neither took is left.
  const kept = [here, there].map((x) => { const all = new Map(sameWords(was, x)); return all.size === x.length ? all : null; });
  if (kept[0] && kept[1]) {
    const left = [...was.keys()].filter((i) => was[i].trim() && kept.every((all) => all!.has(i))), [first, last] = [was[0], was.at(-1)!].map((w) => (w.trim() ? '' : w));
    return left.length ? first + left.map((i, n) => (n ? was.slice(left[n - 1] + 1, i).find((w) => !w.trim()) ?? '' : '') + was[i]).join('') + last : first && last && first;
  }
  return null;
}
/** The same, with the one that is later: `clash` where both put something else for the same words, and only the later one's are there now. `shared`: see addsUp. */
export function together(was: string, earlier: string, later: string, shared = false): { words: string; clash: boolean } {
  if (earlier === was || earlier === later) return { words: later, clash: false };
  if (later === was) return { words: earlier, clash: false };
  const all = merged(was, earlier, later, false, OURS, shared);
  return all === null ? { words: merged(was, earlier, later, true, OURS, shared) ?? later, clash: true } : { words: all, clash: false };
}

/** Where a place in a text is once that was changed elsewhere: in the same word, as far along it as before. */
export function along(was: string, now: string, at: number): number {
  const cut = (s: string): { all: string[]; from: number[] } => { const all = s.split(/(\s+)/); let n = 0; return { all, from: all.map((w) => (n += w.length) - w.length) }; }, a = cut(was), b = cut(now);
  let i = a.from.findLastIndex((from) => from < at), j = -1;
  if (i < 0 || was === now) return Math.min(at, now.length);
  const to = new Map(sameWords(a.all, b.all)), into = to.get(i);
  if (into !== undefined) return b.from[into] + at - a.from[i];
  // That word is another now: between what is the same before it, and after it.
  const next = a.all.findIndex((_, k) => k > i && to.has(k)), end = next < 0 ? now.length : b.from[to.get(next)!];
  while (i >= 0 && (j = to.get(i) ?? -1) < 0) i--;
  const start = i < 0 ? 0 : a.from[i] + a.all[i].length, there = j < 0 ? 0 : b.from[j] + b.all[j].length;
  return Math.min(end, there + at - start);
}

/** What a line says when those who changed it apart are put together: `of` are the versions that were not in it yet, `others` those of them that said something else for the same words, `came` what is in it by way of other apps. */
export interface Meeting { top: Version; words: string; of: string[]; others: Version[]; came: string[] }
/** All versions of a line's words, oldest first: is there one that whoever wrote the last did not know of? Null when there is none, or when not enough is here to say. */
export function meeting(all: Version[]): Meeting | null {
  type Put = Omit<Meeting, 'top' | 'came'> & { all: Set<Version> };
  const at = new Map(all.map((v) => [v.stamp, v])), last = new Map<string, Version>(), ups = new Map<Version, Version[]>(), torn = new Set<Version>(), sums = new Map<Version, Version[]>(), done = new Map<string, Put>();
  // What someone else wrote until then: by its own mark, or as one of our computers took it over.
  const names = new Map(all.map((v) => [v, [v.stamp, ...cameIn(v.of).filter((x) => x[0] === '=').map((x) => x.slice(1))]])), until = (mark: string): Version[] => all.filter((v) => isIn(names.get(v)!, mark));
  let before: Version | undefined;
  for (const v of all) {
    // One that does not say it is of an older Outline: it counts as made of what there was.
    const who = v.stamp.slice(22), from = [v.of].flat().filter((x) => x === 0 || (x && !/^[=~]/.test(x))), of = v.of === undefined ? [before] : from.map((x) => (x === 0 ? last.get(who) : at.get(x!) ?? null)), older = (x: Version | null | undefined): x is Version => !!x && x.stamp < v.stamp;
    if (of.includes(null)) torn.add(v);
    if (from.length > 1) sums.set(v, of.filter(older));
    ups.set(v, [...of, ...cameIn(v.of).flatMap((x) => until(x.slice(1)))].filter(older));
    last.set(who, v); before = v;
  }
  const past = (v: Version): Set<Version> => { const out = new Set([v]); for (const x of out) for (const u of ups.get(x)!) out.add(u); return out; };
  /** What another app wrote, of which no log here has the words, is in these versions. */
  const others = (some: Iterable<Version>): string[] => newest([...some].flatMap((v) => cameIn(v.of).map((x) => x.slice(1)))).filter((x) => !last.has(byWhom(x)));
  /** Those that nobody went on from, oldest first. */
  const ends = (some: Iterable<Version>): Version[] => { const list = [...some], under = new Set(list.flatMap((v) => ups.get(v)!)); return list.filter((v) => !under.has(v)).sort((a, b) => (a.stamp < b.stamp ? -1 : 1)); };
  const joined = (heads: Version[]): Put => {
    const key = heads.map((v) => v.stamp).join(), had = done.get(key);
    if (had) return had;
    const top = heads.at(-1)!, hers = past(top), of: string[] = [], beside: Version[] = [];
    let { words } = top;
    for (const x of heads) {
      if (x === top) continue;
      const its = past(x), both = [...its].filter((v) => hers.has(v)), sum = sums.get(x);
      // What one of them was made of has not come yet: it may be that they do know of each other.
      if ([...its, ...hers].some((v) => torn.has(v) && !(its.has(v) && hers.has(v)))) continue;
      // Nothing that is not in there already: the same was said there too, or it only puts together what is all known.
      if ([...hers].some((v) => v.words === x.words && !its.has(v)) || sum?.every((v) => hers.has(v))) continue;
      // What both were made of; where that is several, what those say together.
      const was = both.length ? joined(ends(both)).words : '', known = others(both), theirs = others(hers), shared = others(its).some((a) => theirs.some((b) => byWhom(a) === byWhom(b) && !known.some((c) => byWhom(c) === byWhom(a) && (c >= a || c >= b)))), now = together(was, x.words, words, shared);
      for (const v of its) hers.add(v);
      if (x.words === was) continue;
      words = now.words; of.push(x.stamp);
      if (now.clash) beside.push(x);
    }
    const out = { words, of, others: beside, all: hers };
    done.set(key, out);
    return out;
  };
  const heads = ends(all), put = heads.length > 1 ? joined(heads) : null;
  return put?.of.length ? { top: heads.at(-1)!, words: put.words, of: put.of, others: put.others, came: inThere([...put.all].flatMap((v) => cameIn(v.of))) } : null;
}

/** What there was to choose from already, and these; the latest of what says the same. */
const withThese = ({ others }: Line, these: Other[]): Other[] => [...others.filter((o) => !these.some((t) => t.words === o.words)), ...these].slice(-9);

/** Puts together what came from elsewhere with what stands here, as it comes. */
export class Both {
  private store: Store;
  private timer: NodeJS.Timeout | null = null;
  private now: Promise<void> = Promise.resolve();
  private rest = 0;
  private on = false;
  private busy = new Set<string>();
  /** Lines where someone has to choose. */
  onClash: (lines: string[]) => void = () => {};

  constructor(store: Store) { this.store = store; }
  start(): void { this.on = true; this.store.onApart = () => this.soon(); if (this.store.apart.size) this.soon(); }
  stop(): void { this.on = false; this.store.onApart = () => {}; if (this.timer) clearTimeout(this.timer); this.timer = null; }
  /** Whether what came for this line is still to be put together with what stood here. */
  waits(id: string): boolean { return this.on && (this.store.apart.has(id) || this.busy.has(id)); }
  /** With very long logs, and two who go on writing in the same line, it is not all that is done. */
  private soon(): void { this.timer ??= setTimeout(() => { this.timer = null; void this.look(); }, Math.max(20, this.rest - Date.now())); }

  look(): Promise<void> { return (this.now = this.now.then(() => this.pass()).catch(() => {}).then(() => this.busy.clear())); }
  private async pass(): Promise<void> {
    const { store } = this, began = Date.now(), clash: string[] = [];
    for (let ids: string[]; (ids = [...store.apart].slice(0, 2000)).length;) {
      for (const id of ids) store.apart.delete(id);
      this.busy = new Set(ids);
      const stood = new Map(ids.map((id) => [id, store.stamp('line', id, 'words')])), all = await store.versions(new Set(ids)), ops: Op[] = [], of = new Map<string, Of>();
      for (const [id, said] of all) {
        const l = store.lines.get(id), met = l && !l.gone ? meeting(said) : null;
        if (!met) continue;
        const stands = store.stamp('line', id, 'words');
        // It was changed again meanwhile.
        if (stands !== met.top.stamp) { if (stands !== stood.get(id)) store.apart.add(id); continue; }
        ops.push(['line', id, { words: met.words, ...(met.others.length ? { others: withThese(l!, met.others.map((v) => ({ words: v.words, by: store.nameOf(v.stamp.slice(22)), at: Number(v.stamp.slice(0, 16)) }))) } : {}) }]); of.set(id, [stands, ...met.of, ...met.came]);
        if (met.others.length) clash.push(id);
      }
      if (ops.length) store.change(ops, '', 0, false, of);
    }
    this.rest = Date.now() + 5 * (Date.now() - began);
    if (clash.length) this.onClash(clash);
  }
}

// a window that had not heard of it yet ----------------------------------------------------------------------------------

/** A change as a window tells of it: with what the line said there before. */
export type Told = [...Op, was?: string];
/**
 * What a window changed. When a line does not say any more what it said there before, something came just then that was not
 * in the window yet. So this was made of what the line said before that, which is written down with it, and both are put
 * together as if it came from another computer.
 */
export function told(store: Store, all: Told[], from: string): void {
  let ops: Op[] = [], made = new Map<string, Of>();
  const done = (): void => { if (ops.length) store.change(ops, from, 0, false, made); ops = []; made = new Map(); };
  for (const [kind, id, fields, was] of all) {
    const f = fields as Fields<'line'>;
    if (kind !== 'line' || f.words === undefined || typeof was !== 'string') { ops.push([kind, id, fields] as Op); continue; }
    // What was told before this counts as well.
    if (ops.some((op) => op[0] === 'line' && op[1] === id)) done();
    const here = store.lines.get(id)?.words, by = here === undefined || here === was || here === f.words ? '' : store.saidBy(id, was);
    if (by) { made.set(id, by); store.apart.add(id); }
    // It was too long ago to say when: put together here and now.
    const now = here === undefined || here === was || here === f.words || by ? null : together(was, here, f.words);
    if (now) done();
    if (now) store.change([['line', id, { ...f, words: now.words, ...(now.clash ? { others: withThese(store.lines.get(id)!, [{ words: here!, by: store.nameOf(store.stamp('line', id, 'words').slice(22)), at: Date.now() }]) } : {}) }]]); else ops.push([kind, id, fields] as Op);
  }
  done();
  if (store.apart.size) store.onApart();
}
