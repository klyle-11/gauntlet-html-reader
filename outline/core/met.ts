// The words of a block, changed in one app while the other changed them too. A text there says beside it what it was made
// of (`of`, under the text's own stamp): `all`, the latest version of each other writer that is in it, and `was`, the last
// words each of them had written, and the last that were put together. So of two versions anyone can tell, from the two
// alone, whether one has the other in it, and if neither has, what both began with. Then what each of them changed is in
// it; where both put something else for the very same words the later one's stand, and the other version is kept beside
// them (`or`) until someone chooses.
//
// What comes of it, and the stamp it has, is worked out from the two and nothing else. So each app does it by itself, as
// soon as it reads the other's file, and all come to the same without asking one another. A text that does not say what it
// was made of is of an older app: then the later one counts, as before.
import { byWhom as whoOf, isStamp, newest as latest, stampTime } from './bits.ts';
import { merged, type Signs } from './both.ts';
import { asWords, cellsIn, codeIn, fenced, markdownOf, runsOf } from './signs.ts';
import type { Run } from './words.ts';

export type Reg<T = unknown> = [value: T, stamp: string];
/** Words, their stamp, and what those were made of. */
export type Was = [text: string, stamp: string, all: string[]];
export interface MadeOf { all: string[]; was: Was[]; or?: string[] }
/** The words of a block. */
export interface Text { text?: Reg<string>; of?: Reg<MadeOf> }

const MOST = { was: 5, or: 3 };
/** The mark of words that were put together: no app wrote those. */
const isBoth = (st: string): boolean => whoOf(st).startsWith('both-');
export const madeOf = (b: Text): MadeOf | null => (b.of && b.text && b.of[1] === b.text[1] ? b.of[0] : null);
const inIt = (st: string, all: string[]): string[] => (isBoth(st) ? all : [...all, st]);
/** The latest version of each writer that is in a block's words. */
export const knows = (b: Text): string[] => (b.text ? inIt(b.text[1], madeOf(b)?.all ?? []) : []);
const covers = (a: string[], b: string[]): boolean => b.every((y) => a.some((x) => whoOf(x) === whoOf(y) && x >= y));
const lessIn = (a: string[], b: string[]): boolean => (covers(b, a) ? !covers(a, b) : !covers(a, b) && a.join() < b.join());
/**
 * Of versions to remember: the last each writer wrote, and the last that were put together. Not one's own: whoever goes on
 * from them remembers those. Of one that was found to have more in it since, as it was written: that is in more of the others.
 */
function toKeep(list: Was[], me = ''): Was[] {
  const top = new Map<string, Was>();
  for (const v of list) { const who = isBoth(v[1]) ? '' : whoOf(v[1]), had = top.get(who); if ((!me || who !== me) && (!had || had[1] < v[1] || (had[1] === v[1] && lessIn(v[2], had[2])))) top.set(who, v); }
  return [...top.values()].sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, MOST.was);
}
const madeAs = (st: string, all: string[], was: Was[], or: string[] = []): Reg<MadeOf> | undefined => (all.length || was.length || or.length ? [{ all, was, ...(or.length ? { or } : {}) }, st] : undefined);
const hashOf = (s: string): string => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b ^ c, 0x85ebca6b) + a) | 0; } return (a >>> 0).toString(36).padStart(7, '0') + (b >>> 0).toString(36).padStart(7, '0'); };
const nextTo = (st: string, who: string): string => { const n = Number(st.slice(17, 21)); return `${n < 9999 ? st.slice(0, 17) + String(n + 1).padStart(4, '0') : `${String(stampTime(st) + 1).padStart(16, '0')}-0000`}-${who}`; };
/** Signs that two put in must still belong together; code is code as long as it was. */
/** What someone may have written there, as far as it can be so. */
export function madeIn(v: unknown): MadeOf | null {
  if (!v || typeof v !== 'object') return null;
  const { all, was, or } = v as Record<string, unknown>, stamps = (l: unknown): string[] => (Array.isArray(l) ? l.filter(isStamp).slice(0, 200) : []), texts = (l: unknown): string[] => (Array.isArray(l) ? l.filter((t): t is string => typeof t === 'string' && t.length <= 100_000) : []);
  const out: MadeOf = { all: stamps(all), was: (Array.isArray(was) ? was : []).flatMap((x): Was[] => (Array.isArray(x) && texts([x[0]]).length && isStamp(x[1]) ? [[x[0] as string, x[1], stamps(x[2])]] : [])).slice(0, MOST.was) }, beside = texts(or).slice(0, MOST.or);
  return beside.length ? { ...out, or: beside } : out;
}

/** The same block with other words in it. `or`: the other versions kept beside them; left out, they stay. */
export function wrote<T extends Text>(b: T, text: string, st: string, or?: string[]): T {
  const had = b.text, of = madeOf(b), beside = or ?? of?.or ?? [];
  if (had && had[0] === text && (of?.or ?? []).join('\n') === beside.join('\n')) return b;
  const me = whoOf(st), was: Was[] = [...(of?.was ?? []), ...(had && whoOf(had[1]) !== me ? [[had[0], had[1], of?.all ?? []] as Was] : [])];
  const { of: _, ...rest } = b, now = madeAs(st, had ? latest(knows(b)).filter((x) => whoOf(x) !== me) : [], toKeep(was, me), beside);
  return { ...rest, text: [text, st], ...(now ? { of: now } : {}) } as T;
}

/** Whether both have more in them than what they are said to have begun with: a word they both put in is then one and the same. */
const shared = (a: string[], b: string[], all: string[]): boolean => a.some((x) => { const y = b.find((z) => whoOf(z) === whoOf(x)); return !!y && !covers(all, [x < y ? x : y]); });
/**
 * What two versions both began with: of all that is remembered and is in both of them, the one that has most in it. When
 * two apps each put the other's words to their own at the same time, there are several, none of them in another: those are
 * put together first, in the same way, or what is in only some of them would come in twice. Null when nothing is
 * remembered that is in both; `false` when even that has two answers.
 */
function began(a: string[], b: string[], were: Was[]): { text: string; all: string[] } | null | false {
  const all = were.map((v) => ({ v, all: inIt(v[1], v[2]) })).filter((x) => x.all.length && covers(a, x.all) && covers(b, x.all)).sort((x, y) => (x.v[1] === y.v[1] ? (x.v[0] < y.v[0] ? 1 : -1) : x.v[1] < y.v[1] ? 1 : -1));
  const [first, ...more] = all.filter((x, i) => !all.some((y, j) => covers(y.all, x.all) && (!covers(x.all, y.all) || j < i)));
  if (!first) return null;
  let text = first.v[0], has = first.all;
  for (const x of more) {
    if (covers(has, x.all)) continue;
    const from = began(has, x.all, were), [now, clash] = from ? joined(from.text, x.v[0], text, shared(has, x.all, from.all)) : [text, true];
    if (clash) return false;
    text = now; has = latest([...has, ...x.all]);
  }
  return { text, all: has };
}
/** The box of something to do, and what is said beside it. */
const boxed = (s: string): [box: string, rest: string] => { const m = /^\\\[[ x]\\\](?: |$)/.exec(s); return m ? [m[0], s.slice(m[0].length)] : ['', s]; };
/** What was changed in `low` and in `high` since `was`, as one; and whether both put something else for the same words: then those of `high` stand. */
function joined(was: string, low: string, high: string, same: boolean): [words: string, clash: boolean] {
  if (low === was || low === high) return [high, false];
  if (high === was) return [low, false];
  // Done or not is no word: of two the later one counts, whatever else was written.
  const [a, b, c] = [was, low, high].map(boxed);
  if (a[0] || b[0] || c[0]) { const [words, clash] = joined(a[1], b[1], c[1], same), box = c[0] === a[0] ? b[0] : c[0]; return [box && words ? `${box.trimEnd()} ${words}` : box + words, clash]; }
  // Nor is it one that it is code: who changed that has said so, whatever is written in it. Code and tables are read as they stand.
  const code = [was, low, high].map(codeIn), is = code[2]?.lang === code[0]?.lang ? code[1] : code[2], table = [was, low, high].map(cellsIn), asIs = table.some(Boolean), all = (runs: Run[]): string => runs.map((r) => r.text).join('');
  const signs: Signs = { read: (s) => { const x = codeIn(s); return x ? [{ text: x.code }] : asIs ? [{ text: s }] : runsOf(s); }, write: (runs) => (is ? fenced(all(runs), is.lang) : asIs ? all(runs) : asWords(markdownOf(runs))) };
  const fine = (s: string | null): s is string => s !== null && (!(table[1] && table[2]) || !!cellsIn(s)), both = merged(was, low, high, false, signs, same), one = fine(both) ? both : merged(was, low, high, true, signs, same);
  return [fine(one) ? one : high, one !== both];
}

/** The same block, which has all in it that was written until these. */
export function has<T extends Text>(b: T, until: string[]): T {
  const of = madeOf(b), st = b.text![1], all = latest([...(of?.all ?? []), ...until]).filter((x) => whoOf(x) !== whoOf(st) && !isBoth(x)), now = until.length ? madeAs(st, all, of?.was ?? [], of?.or) : undefined;
  return now ? { ...b, of: now } : b;
}
/** Whether all that is in words with these marks is in that block's too. */
export function holds(b: Text, marks: string[]): boolean { const its = marks.filter((x) => !isBoth(x)); return its.length > 0 && covers(knows(b), its); }
/** What a log says of words that were taken from a block: which version they are, and what is in that. */
export const marksOf = (b: Text): string[] => [`=${b.text![1]}`, ...latest([...knows(b), ...(madeOf(b)?.was ?? []).map((v) => v[1])]).filter((st) => st !== b.text![1]).map((st) => `~${st}`)];

/** Two versions of a block's words as one. `later`: which of two values counts that have the very same stamp. */
export function meet(x: Text, y: Text, later: (a: Reg<string>, b: Reg<string>) => Reg<string> = (a, b) => (JSON.stringify(b[0]) > JSON.stringify(a[0]) ? b : a)): Text {
  if (!x.text || !y.text) return x.text ? x : y;
  const [lo, hi] = x.text[1] < y.text[1] ? [x, y] : [y, x], a = knows(lo), b = knows(hi), p = madeOf(lo), q = madeOf(hi), were = [...(p?.was ?? []), ...(q?.was ?? [])], low = lo.text!, high = hi.text!;
  const said = [...(q?.or ?? []), ...(p?.or ?? [])], beside = (list: string[], text?: string): string[] => [...new Set(list)].filter((t) => t !== text).slice(0, MOST.or);
  // The later one as it is, with what is in the other, too.
  const its = (v: Text, of: MadeOf | null): Was => [v.text![0], v.text![1], of?.all ?? []];
  const both = (text: Reg<string>, or: string[]): Text => ({ text, of: madeAs(text[1], latest([...a, ...b]).filter((st) => st !== text[1]), toKeep([...were, its(lo, p), its(hi, q)]), or) });
  if (low[1] === high[1]) return JSON.stringify([low, p]) === JSON.stringify([high, q]) ? hi : both(later(x.text, y.text), beside(said));
  if (covers(b, a)) return hi;
  if (covers(a, b)) return lo;
  if (low[0] === high[0]) return both(high, beside(said, high[0]));
  const from = began(a, b, were);
  if (from === null && !(p && q)) return hi;
  const [words, clash] = from ? joined(from.text, low[0], high[0], shared(a, b, from.all)) : [high[0], true], or = beside([...(clash ? [low[0]] : []), ...said], words);
  if (words === high[0] && !clash) return both(high, or);
  const st = nextTo(high[1], `both-${hashOf(low[1] + high[1] + words)}`);
  return { text: [words, st], of: madeAs(st, latest([...a, ...b]), toKeep([...were, its(lo, p), its(hi, q)]), or) };
}
