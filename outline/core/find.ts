// Finding: every line, thing, library and hub document by its words, its colour, its kind, its time and where it is from.
// It also finds what is near a line being written, which is how what was kept before comes back by itself.
// All of it is in memory and on this computer; a change to a line is findable as soon as it is made.
import { dayOf, squash } from './bits.ts';
import { whenIn, type When } from './when.ts';

// words -----------------------------------------------------------------------------------------------------------

const COMMON = new Set('a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its just like me my no not of on or our she so some than that the their them then there these they this those to too us was we were what when where which who will with would you your'.split(' '));
/** And these, which say nothing of what a line is about. */
const PLAIN = new Set('about after again all always any back because before being best better big come day down each else even ever every find first get give going good great here keep kind know last left less let like little long look lot made make many matters maybe mean more most much must need never new next now off old once one only other out over own part people put read really right same say see should show since small something soon still such sure take tell than thing things think time today tomorrow too two under until up use used using very want way week well while why work works write yes yet'.split(' '));
export const flat = (s: string): string => { const low = s.toLowerCase(); return /^[\0-\x7f]*$/.test(low) ? low : low.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu;
export const wordsIn = (s: string): string[] => { const all: string[] = flat(s).match(WORD) ?? []; return /['’]/.test(s) ? all.map((w) => w.replace(/['’](s|t|re|ve|ll|d|m)?$|['’]/, '')) : all; };

/** Words that mean the same thing are counted together: elections, election; running, run. */
export function stem(w: string): string {
  if (w.length < 4 || /\d/.test(w)) return w;
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = `${s.slice(0, -3)}y`;
  else if (/(ss|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !/(ss|us|is)$/.test(s)) s = s.slice(0, -1);
  for (const end of ['ing', 'ed', 'ly']) {
    if (!s.endsWith(end) || s.length - end.length < 3 || !/[aeiouy]/.test(s.slice(0, -end.length))) continue;
    s = s.slice(0, -end.length);
    if (end !== 'ly') { if (/([bdfgmnprt])\1$/.test(s)) s = s.slice(0, -1); else if (/(at|iz|bl|v|c|g|u)$/.test(s) && s.length > 2) s += 'e'; }
    break;
  }
  return s.length > 4 && s.endsWith('e') ? s.slice(0, -1) : s;
}

// colours ---------------------------------------------------------------------------------------------------------

type Lab = [number, number, number];
export function lab(hex: string): Lab {
  const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const l = Math.cbrt(.4122214708 * c[0] + .5363325363 * c[1] + .0514459929 * c[2]), m = Math.cbrt(.2119034982 * c[0] + .6806995451 * c[1] + .1073969566 * c[2]), s = Math.cbrt(.0883024619 * c[0] + .2817188376 * c[1] + .6299787005 * c[2]);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
// Name: hue from, to (degrees), least colourfulness, lightness from, to.
const COLOURS: Record<string, [number, number, number, number, number]> = {
  red: [5, 38, .09, .25, .75], orange: [38, 72, .09, .5, .9], yellow: [75, 112, .07, .65, 1], green: [112, 172, .04, .2, .95], teal: [172, 220, .03, .2, .9], turquoise: [172, 220, .04, .5, .95],
  blue: [215, 285, .04, .15, .95], purple: [285, 335, .04, .15, .9], violet: [280, 325, .04, .15, .9], pink: [335, 365, .05, .55, .98], magenta: [325, 360, .12, .3, .8],
  brown: [30, 90, .03, .2, .55], gold: [70, 100, .07, .55, .9], beige: [55, 110, .012, .78, .97], black: [0, 360, -1, 0, .28], white: [0, 360, -1, .93, 1.1], grey: [0, 360, -1, .3, .92], gray: [0, 360, -1, .3, .92],
};
const GREY = new Set(['black', 'white', 'grey', 'gray']);
const SHARE = [1, .7, .5, .35, .25, .2, .15, .1];
/** How much of a colour is in a thing, 0 to 1. */
export function colourIn(tint: Lab[], name: string): number {
  const target = /^#[0-9a-f]{6}$/.test(name) ? lab(name) : null, rule = COLOURS[name];
  let best = 0;
  tint.forEach(([l, a, b], i) => {
    let hit = 0;
    if (target) hit = Math.max(0, 1 - Math.hypot(l - target[0], a - target[1], b - target[2]) / .14);
    else if (rule) {
      const chroma = Math.hypot(a, b), hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, [from, to, least, low, high] = rule;
      const turned = hue < from && hue + 360 <= to ? hue + 360 : hue;
      hit = l >= low && l <= high && (GREY.has(name) ? chroma < .03 : chroma >= least && turned >= from && turned <= to) ? .6 + Math.min(.4, chroma * 2) : 0;
      // Nearly it: a painter's blue is often a grey, or half green. Worth less than any that is.
      if (!hit && !GREY.has(name) && chroma > .012) { const middle = (from + to) / 2, off = Math.abs(((hue - middle + 540) % 360) - 180) - (to - from) / 2; if (off < 40) hit = .11 * (1 - Math.max(0, off) / 40) * Math.min(1, chroma / .05); }
    }
    best = Math.max(best, hit * SHARE[i]);
  });
  return best;
}

// what is asked ---------------------------------------------------------------------------------------------------

export type Sort = 'line' | 'library' | 'doc' | 'picture' | 'film' | 'sound' | 'pdf' | 'page' | 'piece' | 'file';
const SORTS: Record<string, Sort[]> = {
  picture: ['picture'], image: ['picture'], photo: ['picture'], film: ['film'], video: ['film'], clip: ['film'], sound: ['sound'], music: ['sound'], audio: ['sound'],
  passage: ['piece'], quote: ['piece'], highlight: ['piece'], link: ['page'], page: ['page'], article: ['page'], website: ['page'], pdf: ['pdf'], paper: ['pdf'], note: ['line'], line: ['line'], library: ['library'], document: ['doc', 'pdf'], doc: ['doc', 'pdf'], file: ['file'],
};
const SORT_OF = new Map(Object.entries(SORTS).map(([word, sorts]) => [stem(word), sorts]));
export interface Asked { words: string[]; exact: string[]; sorts: Sort[] | null; when: When | null; colour: string; site: string; library: string; last: string }

/** What a search says, in plain words: "blue films last march", "raft #systems", "“the exact words”", "from nytimes.com". */
export function asked(q: string, libraries: (name: string) => string | null = () => null, today?: string): Asked {
  const out: Asked = { words: [], exact: [], sorts: null, when: null, colour: '', site: '', library: '', last: '' };
  let rest = q.replace(/["“]([^"”]{2,})["”]/g, (_, s: string) => { out.exact.push(squash(flat(s))); return ' '; });
  rest = rest.replace(/#([^\s#][^#]*?)(?=\s{2}|$|\s#)/g, (all, name: string) => {
    for (let words = name.split(' '); words.length; words = words.slice(0, -1)) { const id = libraries(words.join(' ')); if (id) { out.library = id; return name.slice(words.join(' ').length); } }
    return all.slice(1);
  });
  let words = squash(rest).split(' ').filter(Boolean);
  out.when = whenIn(words, today);
  if (out.when) { const i = words.findIndex((_, n) => out.when!.words.every((w, k) => words[n + k] === w)); words.splice(i, out.when.words.length); if (/^(in|from|on|of|since)$/i.test(words[i - 1] ?? '')) words.splice(i - 1, 1); }
  words = words.filter((w, i) => {
    const s = flat(w), sort = SORT_OF.get(stem(s));
    if (sort && (words.length > 1 || /s$/.test(s) || s === 'music')) { out.sorts = [...(out.sorts ?? []), ...sort]; return false; }
    if (!out.colour && (/^#[0-9a-f]{6}$/.test(s) || Object.hasOwn(COLOURS, s))) { out.colour = s; return false; }
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) { out.site = s.replace(/^www\./, ''); return false; }
    return !(/^(from|in|of)$/.test(s) && i === words.length - 1);
  });
  out.words = words.flatMap(wordsIn);
  if (/\S$/.test(q)) out.last = out.words.at(-1) ?? '';
  const meant = out.words.filter((w) => !COMMON.has(w) || w === out.last);
  if (meant.length) out.words = meant;
  return out;
}

// the index -------------------------------------------------------------------------------------------------------

export interface Entry {
  /** n:<line>, t:<thing>, l:<library> or h:<a hub document, with #part>. */
  key: string; sort: Sort; at: number;
  /** Its words, each part with how much it counts. */
  text: [string, number][];
  tint?: string[]; site?: string; by?: string;
}
interface Row { key: string; sort: Sort; at: number; day: string; size: number; tint?: Lab[]; from: string; gone: boolean }
export interface Hit { key: string; sort: Sort; at: number; score: number }

export class Finder {
  private rows: Row[] = [];
  private sizes: number[] = [];                                         // how many words each has; -1 when it is gone
  private byKey = new Map<string, number>();
  private posts = new Map<string, { row: number[]; n: number[] }>();     // stem → where it is
  private raw = new Map<string, string>();                              // word as written → its stem
  private sorted: string[] = [];
  private fresh = false;
  private dead = 0;
  private total = 0;
  private texts = new Map<string, () => string>();                      // for exact words: the text, asked for only then
  // What is worked out at each search, for every row: how well it fits, how many of the words it has, and the best of one word.
  // Kept from one search to the next, as is which of their places were used.
  private sum = new Float64Array(0);
  private hits = new Uint16Array(0);
  private best = new Float64Array(0);
  private seen: number[] = [];

  get size(): number { return this.rows.length - this.dead; }

  put(e: Entry, whole?: () => string): void {
    this.drop(e.key);
    const count = new Map<string, number>();
    let size = 0;
    for (const [text, weight] of e.text) {
      if (!text) continue;
      for (const w of wordsIn(text)) {
        let s = this.raw.get(w);
        if (s === undefined) { s = stem(w); this.raw.set(w, s); this.fresh = true; }
        count.set(s, (count.get(s) ?? 0) + weight);
        size++;
      }
    }
    const row = this.rows.length;
    this.rows.push({ key: e.key, sort: e.sort, at: e.at, day: dayOf(e.at), size, tint: e.tint?.map(lab), from: flat(`${e.site ?? ''} ${e.by ?? ''}`), gone: false });
    this.sizes.push(size);
    this.byKey.set(e.key, row);
    this.total += size;
    for (const [s, n] of count) { const p = this.posts.get(s); if (p) { p.row.push(row); p.n.push(n); } else this.posts.set(s, { row: [row], n: [n] }); }
    this.texts.set(e.key, whole ?? (() => e.text.map(([t]) => t).join('\n')));
    if (this.dead > 2000 && this.dead > this.rows.length / 3) this.tidy();
  }

  drop(key: string): void {
    const row = this.byKey.get(key);
    if (row === undefined) return;
    this.rows[row].gone = true; this.dead++; this.total -= this.rows[row].size; this.sizes[row] = -1;
    this.byKey.delete(key); this.texts.delete(key);
  }
  has(key: string): boolean { return this.byKey.has(key); }

  /** Rows of what is gone are taken out now and then, rather than at each change. */
  private tidy(): void {
    const to = new Int32Array(this.rows.length).fill(-1), rows: Row[] = [];
    this.rows.forEach((r, i) => { if (!r.gone) { to[i] = rows.length; rows.push(r); } });
    for (const [s, p] of this.posts) {
      const row: number[] = [], n: number[] = [];
      p.row.forEach((r, i) => { if (to[r] >= 0) { row.push(to[r]); n.push(p.n[i]); } });
      if (row.length) this.posts.set(s, { row, n }); else this.posts.delete(s);
    }
    this.rows = rows; this.sizes = rows.map((r) => r.size); this.dead = 0; this.sum = new Float64Array(0);
    this.byKey = new Map(rows.map((r, i) => [r.key, i]));
  }

  /** The stems a word stands for: its own, every word it begins (while it is being typed), or, for none, one a letter away. */
  private stems(word: string, typing: boolean): Map<string, number> {
    const out = new Map<string, number>(), own = this.raw.get(word) ?? stem(word);
    if (this.posts.has(own)) out.set(own, 1);
    if (typing && word.length > 1) {
      if (this.fresh) { this.sorted = [...this.raw.keys()].sort(); this.fresh = false; }
      let low = 0, high = this.sorted.length;
      while (low < high) { const mid = (low + high) >> 1; if (this.sorted[mid] < word) low = mid + 1; else high = mid; }
      for (let i = low, n = 0; i < this.sorted.length && this.sorted[i].startsWith(word) && n < 400; i++, n++) {
        const s = this.raw.get(this.sorted[i])!;
        if (this.posts.has(s)) out.set(s, Math.max(out.get(s) ?? 0, .55 + .4 * (word.length / this.sorted[i].length)));
      }
    }
    if (!out.size && word.length > 3) for (const [w, s] of this.raw) if (Math.abs(w.length - word.length) < 2 && w[0] === word[0] && near(w, word) && this.posts.has(s)) out.set(s, .5);
    return out;
  }

  /** The rows that have any of the words. How well each fits is in `sum`, how many of the words it has in `hits`, until the next search. */
  private score(words: string[], last: string): number[] {
    if (this.sum.length < this.rows.length) { const n = this.rows.length + 4096; this.sum = new Float64Array(n); this.hits = new Uint16Array(n); this.best = new Float64Array(n); } else for (const r of this.seen) { this.sum[r] = 0; this.hits[r] = 0; }
    const { sum, hits, best, sizes } = this, live = Math.max(1, this.size), mean = Math.max(1, this.total / live), seen: number[] = [];
    for (const word of new Set(words)) {
      const got: number[] = [];
      for (const [s, worth] of this.stems(word, word === last)) {
        const p = this.posts.get(s)!, rows = p.row, times = p.n, rare = worth * Math.max(.05, Math.log(1 + (live - rows.length + .5) / (rows.length + .5))) * 2.2;
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i], size = sizes[r];
          if (size < 0) continue;
          const n = times[i], v = rare * n / (n + 1.2 * (.4 + .6 * size / mean));
          if (v > best[r]) { if (!best[r]) got.push(r); best[r] = v; }
        }
      }
      for (const r of got) { if (!hits[r]) seen.push(r); sum[r] += best[r]; hits[r]++; best[r] = 0; }
    }
    return (this.seen = seen);
  }

  /** What was asked for, best first; with no words, the latest first. */
  find(ask: Asked, { only, now = Date.now() }: { only?: (key: string) => boolean; now?: number } = {}): Hit[] {
    const exact = [...new Set(ask.exact.flatMap(wordsIn))], words = [...ask.words, ...exact], need = new Set(words).size, scored = need ? this.score(words, ask.last) : null, { sum, hits } = this;
    const fits = (r: Row): boolean => !r.gone && (!ask.sorts || ask.sorts.includes(r.sort)) && (!ask.when || (r.day >= ask.when.from && r.day <= ask.when.to)) && (!ask.site || r.from.includes(ask.site.split('.')[0])) && (!only || only(r.key));
    const fit: number[] = [], tone: number[] = [];
    let most = 0;
    const look = (n: number): void => {
      const r = this.rows[n];
      if ((exact.length && hits[n] < exact.length - 1) || !fits(r)) return;
      const colour = ask.colour && r.tint ? colourIn(r.tint, ask.colour) : 0;
      if (ask.colour && colour < .01) return;
      if (exact.length) { const text = squash(flat(this.texts.get(r.key)?.() ?? '')); if (!ask.exact.every((x) => text.includes(x))) return; }
      fit.push(n); tone.push(colour);
      if (need && hits[n] > most) most = hits[n];
    };
    if (scored) for (const n of scored) look(n); else for (let n = 0; n < this.rows.length; n++) look(n);
    // All the words, or, when nothing has them all, as many as anything has.
    const least = need > 1 ? Math.max(1, Math.min(most, Math.ceil(need * .67))) : 0, out: Hit[] = [], nearly: Hit[] = [];
    for (let i = 0; i < fit.length; i++) {
      const n = fit[i], share = need ? hits[n] / need : 1;
      if (least && hits[n] < least) continue;
      const { key, sort, at } = this.rows[n], days = Math.max(0, (now - at) / 864e5), fresh = 1 + .25 / (1 + days / 30);
      (ask.colour && tone[i] < .12 ? nearly : out).push({ key, sort, at, score: (need ? sum[n] * fresh * share ** 2 : 1) + tone[i] * 6 });
    }
    if (out.length < 6) out.push(...nearly.sort((a, b) => b.score - a.score).slice(0, 24));
    return out.sort((a, b) => (need || ask.colour ? b.score - a.score : 0) || b.at - a.at);
  }

  /** What was kept before on the same thing as these words. Only what shares something particular with them; `share`: at least so much of all that is particular in them, to the letter; a word that is nowhere in here speaks against it. */
  near(text: string, { not = () => false, n = 5, share = 0 }: { not?: (key: string) => boolean; n?: number; share?: number } = {}): Hit[] {
    const words = [...new Set(wordsIn(text))].filter((w) => w.length > 2 && !COMMON.has(w) && !(share && PLAIN.has(w))).slice(0, 40);
    if (words.length < (share ? 3 : 1)) return [];
    const live = Math.max(1, this.size), rare = (w: string): number => { const p = this.posts.get(this.raw.get(w) ?? stem(w)); return p ? Math.log(1 + live / p.row.length) : share ? Math.log(1 + live) : 0; };
    const worth = words.map(rare), best = worth.reduce((a, b) => a + b, 0);
    if (!best) return [];
    const out: Hit[] = [], part = new Map<number, [number, number]>();
    if (share) words.forEach((w, i) => { for (const r of this.posts.get(this.raw.get(w) ?? stem(w))?.row ?? []) { const [much, n] = part.get(r) ?? [0, 0]; part.set(r, [much + worth[i], n + 1]); } });
    for (const row of this.score(words, '')) {
      const r = this.rows[row], sum = this.sum[row], hits = this.hits[row];
      if (r.sort === 'file' || (share && ((part.get(row)?.[0] ?? 0) < best * share || part.get(row)![1] < 2)) || not(r.key)) continue;
      if (hits < 2 && !(words.length <= 2 && r.size < 400)) continue;
      out.push({ key: r.key, sort: r.sort, at: r.at, score: sum * (.5 + .5 * hits / words.length) });
    }
    out.sort((a, b) => b.score - a.score);
    const least = Math.max(1.4, (out[0]?.score ?? 0) * .35);
    return out.filter((h) => h.score >= least).slice(0, n);
  }

  /** Things of nearly the same colours. */
  alike(key: string, n = 24): Hit[] {
    const own = this.rows[this.byKey.get(key) ?? -1];
    if (!own?.tint?.length) return [];
    const out: Hit[] = [];
    for (const r of this.rows) {
      if (r.gone || r === own || !r.tint?.length) continue;
      let far = 0, weigh = 0;
      own.tint.forEach((c, i) => { const w = SHARE[i]; far += w * Math.min(...r.tint!.map((d) => Math.hypot(c[0] - d[0], (c[1] - d[1]) * 1.6, (c[2] - d[2]) * 1.6))); weigh += w; });
      const score = 1 - far / weigh / .25;
      if (score > .3) out.push({ key: r.key, sort: r.sort, at: r.at, score });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, n);
  }
}

/** One letter added, left out, changed, or two swapped. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length > b.length) [a, b] = [b, a];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
