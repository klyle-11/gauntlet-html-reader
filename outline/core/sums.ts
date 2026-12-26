// Numbers in what one writes. "Flour: 500 g" is a number with a name; "water = 70% of flour" is worked out, and so is
// "total =" of what stands above it, or "materials =" of what stands under it. What is worked out is only shown: the line
// says what was typed. Nothing has to be set up, and a line that is only words is left alone.

export interface Value { n: number; unit: string }
/** A line as it is worked with: how deep it is, what it says, and whether what stands above it ends there. */
export interface Row { text: string; depth: number; ends?: boolean }
/** A number in a line, where it stands in it. */
export interface Num { from: number; to: number; n: number; unit: string }
export interface Sum {
  /** What it comes to, to be shown after it; none when the line says it itself. */
  says: string;
  /** The numbers of it that something hangs on, to be pulled. */
  nums: Num[];
}

// how much of what, so that 1 kg and 200 g can be added
const UNITS: Record<string, [kind: string, by: number]> = {};
for (const [kind, all] of Object.entries({ mass: { mg: .001, g: 1, kg: 1000, t: 1e6, oz: 28.349523125, lb: 453.59237 }, length: { mm: .001, cm: .01, m: 1, km: 1000, in: .0254, inch: .0254, inches: .0254, ft: .3048, feet: .3048, yd: .9144, mi: 1609.344, miles: 1609.344 }, volume: { ml: .001, cl: .01, dl: .1, l: 1, litre: 1, litres: 1, cup: .24, cups: .24 }, time: { ms: .001, s: 1, sec: 1, seconds: 1, min: 60, mins: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, day: 86400, days: 86400, week: 604800, weeks: 604800 } })) for (const [u, by] of Object.entries(all)) UNITS[u] = [kind, by];
const MONEY = '£$€¥₹', NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+`;
const money = (u: string): boolean => u.length === 1 && MONEY.includes(u);

/** Every number in some words, with what it is of when that is said. Dates, times, and parts of words are not numbers here. */
export function numbersIn(text: string): Num[] {
  const out: Num[] = [];
  for (const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}_.,:/#-]|\d[ ]?[-–])([${MONEY}]?)\s?(-?)(${NUMBER})(?![\d:/]|[.,]\d|-\d|\p{L}{0,2}\d)(\s?%|\s?[${MONEY}]|\s?\p{L}+)?`, 'gu'))) {
    const [all, before, minus, digits, after = ''] = m, from = m.index + all.indexOf(digits, before.length) - minus.length, word = after.trim(), unit = before || (money(word) || word === '%' || (Object.hasOwn(UNITS, word)) ? word : '');
    if (/^(st|nd|rd|th)$/.test(after)) continue;
    out.push({ from, to: from + minus.length + digits.length, n: Number(minus + digits.replace(/,/g, '')), unit });
  }
  return out;
}

export function shown({ n, unit }: Value): string {
  if (!Number.isFinite(n)) return '';
  const size = Math.abs(n), digits = money(unit) ? (Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2) : size >= 1000 ? 0 : size >= 100 ? 1 : size >= 1 ? 2 : 4, s = new Intl.NumberFormat('en', { maximumFractionDigits: digits, minimumFractionDigits: money(unit) ? digits : 0 }).format(Math.abs(n)), minus = n < 0 && Number(s.replace(/,/g, '')) ? '−' : '';
  return money(unit) ? `${minus}${unit}${s}` : unit === '%' ? `${minus}${s}%` : `${minus}${s}${unit && ` ${unit}`}`;
}

// working out ---------------------------------------------------------------------------------------------------------

class Odd extends Error {}
const plain = (v: Value): number => (v.unit === '%' ? v.n / 100 : v.n);
/** The second as much of what the first is of. */
function as(v: Value, unit: string): number { const a = UNITS[v.unit], b = UNITS[unit]; if (!v.unit || !unit || v.unit === unit) return v.n; if (a && b && a[0] === b[0]) return v.n * a[1] / b[1]; throw new Odd(); }
function add(a: Value, b: Value, sign: 1 | -1): Value {
  if (b.unit === '%' && a.unit !== '%') return { n: a.n * (1 + sign * b.n / 100), unit: a.unit };
  return { n: a.unit ? a.n + sign * as(b, a.unit) : a.n + sign * b.n, unit: a.unit || b.unit };
}
function times(a: Value, b: Value): Value { const one = a.unit === '%' ? b : b.unit === '%' ? a : money(b.unit) ? b : a.unit ? a : b; return { n: plain(a) * plain(b), unit: one.unit === '%' ? '' : one.unit }; }
function over(a: Value, b: Value): Value { if (!plain(b)) throw new Odd(); const both = a.unit && b.unit && b.unit !== '%' && !(money(a.unit) && !money(b.unit)); return both ? { n: a.n / as(b, a.unit), unit: '' } : { n: plain(a) / plain(b), unit: a.unit === '%' ? '' : a.unit }; }

type Token = { is: 'n'; v: Value } | { is: 'w'; w: string } | { is: string };
function tokens(text: string): Token[] {
  const out: Token[] = [], re = new RegExp(String.raw`\s*(?:([${MONEY}])?\s?(${NUMBER})\s*(%|[${MONEY}])?|([\p{L}_][\p{L}\p{N}_'’]*)|([-+*/^()×·÷−–]))`, 'uy');
  for (let at = 0; at < text.trimEnd().length; at = re.lastIndex) {
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m) throw new Odd();
    if (m[2]) out.push({ is: 'n', v: { n: Number(m[2].replace(/,/g, '')), unit: m[1] ?? m[3] ?? '' } }); else if (m[4]) out.push({ is: 'w', w: m[4].toLowerCase().replace('’', "'") }); else out.push({ is: ({ '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-' } as Record<string, string>)[m[5]] ?? m[5] });
  }
  return out;
}
/** What some words come to. `named`: what a name stands for, asked with ever fewer words until one is known. */
function work(text: string, named: (words: string) => Value | null): Value {
  const t = tokens(text);
  let i = 0;
  const word = (w: string): boolean => { const x = t[i]; if (x?.is === 'w' && (x as { w: string }).w === w) { i++; return true; } return false; }, sign = (s: string): boolean => (t[i]?.is === s ? (i++, true) : false);
  const one = (): Value => {
    if (sign('-')) { const v = one(); return { n: -v.n, unit: v.unit }; }
    if (sign('(')) { const v = sum(); if (!sign(')')) throw new Odd(); return v; }
    const x = t[i];
    if (x?.is === 'n') {
      i++;
      const { v } = x as { v: Value }, next = t[i];
      // What it is a number of: a measure, or a word that is no name of anything.
      if (!v.unit && next?.is === 'w') { const { w } = next as { w: string }; if (Object.hasOwn(UNITS, w) || (!/^(x|of|in|to|and|plus|minus|times|by)$/.test(w) && !reads(i))) { i++; return { n: v.n, unit: w }; } }
      return v;
    }
    if (x?.is === 'w') { const at = reads(i); if (at) { i = at.to; return at.v; } }
    throw new Odd();
  };
  /** The longest run of words from here that is a name. */
  const reads = (from: number): { to: number; v: Value } | null => {
    let to = from;
    while (to < t.length && t[to].is === 'w' && to - from < 8) to++;
    for (; to > from; to--) { const v = named(t.slice(from, to).map((x) => (x as { w: string }).w).join(' ')); if (v) return { to, v }; }
    return null;
  };
  const high = (): Value => { const a = one(); if (!sign('^')) return a; const b = high(); return { n: plain(a) ** plain(b), unit: a.unit }; };
  const product = (): Value => { let a = high(); for (;;) { if (sign('*') || word('x') || word('times') || word('of')) a = times(a, high()); else if (sign('/') || word('per')) a = over(a, high()); else return a; } };
  const sum = (): Value => { let a = product(); for (;;) { if (sign('+') || word('plus') || word('and')) a = add(a, product(), 1); else if (sign('-') || word('minus')) a = add(a, product(), -1); else return a; } };
  let v = sum();
  if ((word('in') || word('to') || word('as')) && t[i]?.is === 'w') { const { w } = t[i++] as { w: string }; if (!UNITS[w] || !UNITS[v.unit] || UNITS[w][0] !== UNITS[v.unit][0]) throw new Odd(); v = { n: as(v, w), unit: w }; }
  if (i < t.length) throw new Odd();
  return v;
}

const NAME = /^[\s\p{Pd}•*]*(\p{L}[\p{L}\p{N} _'’()]{0,60}?)\s*([=:])\s*(.*)$/u, ALL = /^(?:(?:sum|total|sub ?total|altogether|in all)(?: so far)?|average|mean|count|how many|most|least)$/i;
const key = (name: string): string => name.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[’]/g, "'").replace(/[^\p{L}\p{N}_' ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** All the lines of a page worked out together: a name stands for the nearest line above that gives it, or else the first below. */
export function sums(rows: Row[]): (Sum | null)[] {
  interface Said { name: string; expr: string; alone: boolean; colon: boolean }
  const said = rows.map(({ text }): Said | null => {
    if (!/[=:]/.test(text) || text.length > 400) return null;
    const m = NAME.exec(text);
    if (m) { const name = key(m[1]), expr = m[3].trim(); if (name && m[2] === '=' && !/[=<>]/.test(expr)) return { name, expr, alone: !expr, colon: false }; if (name && m[2] === ':' && expr) return { name, expr, alone: false, colon: true }; }
    const end = /^(.*\d.*)=\s*$/.exec(text);
    return end && !/[=:]/.test(end[1]) ? { name: '', expr: end[1].trim(), alone: false, colon: false } : null;
  });
  if (!said.some(Boolean)) return rows.map(() => null);
  const by = new Map<string, number[]>(), values = new Map<number, Value | null>(), busy = new Set<number>(), used = new Set<number>();
  said.forEach((s, i) => { if (s?.name) { const had = by.get(s.name); if (had) had.push(i); else by.set(s.name, [i]); } });
  const last = (i: number): Value | null => { const all = numbersIn(rows[i].text), n = all.findLast((x) => money(x.unit)) ?? all.at(-1); return n ? { n: n.n, unit: n.unit } : null; };
  /** What a line comes to when it is one of many: worked out, or the last number in it. */
  const counts = (i: number): Value | null => { const v = said[i] ? value(i) : null; if (v) return v; const n = last(i); if (n) used.add(i); return n; };
  const under = (i: number): number[] => { const out: number[] = []; for (let k = i + 1; k < rows.length && rows[k].depth > rows[i].depth; k++) if (rows[k].depth === rows[i].depth + 1) out.push(k); return out; };
  const above = (i: number): number[] => { const out: number[] = []; for (let k = i - 1; k >= 0 && rows[k].depth >= rows[i].depth && !rows[k].ends; k--) { if (rows[k].depth > rows[i].depth) continue; if (said[k]?.alone && ALL.test(said[k]!.name)) break; out.unshift(k); } return out; };
  const gather = (of: number[], how: string): Value | null => {
    const all = of.map(counts).filter((v) => v !== null);
    if (/^(count|how many)$/.test(how)) return { n: of.filter((k) => rows[k].text.trim()).length, unit: '' };
    if (!all.length) return null;
    const unit = all.find((v) => v.unit)?.unit ?? '', ns = all.map((v) => as(v, unit)), total = ns.reduce((a, n) => a + n, 0);
    return { unit, n: /^(average|mean)$/.test(how) ? total / ns.length : how === 'most' ? Math.max(...ns) : how === 'least' ? Math.min(...ns) : total };
  };
  const value = (i: number): Value | null => {
    if (values.has(i)) return values.get(i)!;
    const s = said[i];
    if (!s || busy.has(i)) return null;
    busy.add(i);
    let v: Value | null = null;
    try {
      const below = under(i);
      if (s.alone) v = ALL.test(s.name) ? gather(below.length ? below : above(i), s.name) : below.length ? gather(below, 'sum') : named(s.name, i);
      else if (s.colon) { const n = numbersIn(s.expr); v = n.length === 1 && new RegExp(String.raw`^(?:about |some |~ ?)?[${MONEY}]?\s?-?[\d.,]+\s?(?:%|[${MONEY}]|\p{L}+)?(?:\s(?:per|a|each)\b.{0,20})?$`, 'iu').test(s.expr) ? work(s.expr.replace(/^(about |some |~ ?)/i, '').replace(/\s(per|a|each)\b.*$/i, ''), () => null) : null; } else v = work(s.expr, (w) => named(w, i));
    } catch (e) { if (!(e instanceof Odd)) throw e; }
    busy.delete(i); values.set(i, v);
    if (v) used.add(i);
    return v;
  };
  const named = (words: string, from: number): Value | null => { const all = by.get(words); if (!all) return null; const at = all.findLast((k) => k < from) ?? all.find((k) => k > from); if (at === undefined) return null; const v = value(at); if (v) used.add(at); return v; };
  const out = rows.map((_, i): string => { const s = said[i], v = s ? value(i) : null; return !s || !v || s.colon || (!s.alone && s.name && /^-?[^\p{L}+*/^()×·÷−–-]*(?:\s?\p{L}+)?$/u.test(s.expr) && !by.has(key(s.expr))) ? '' : shown(v); });
  // Only where something is worked out is any of it a sum: "Room: 12" by itself is words.
  const any = out.some(Boolean);
  return rows.map((r, i) => (any && (out[i] || used.has(i)) ? { says: out[i], nums: numbersIn(r.text) } : null));
}

/** A table worked out. "=" is the total of what stands over it, "= price * count" comes from its own row, by the names its columns have, and "= average" or "= most" from its column. What each comes to, where there is something to work out; nothing anywhere else. */
export function worked(rows: string[][]): string[][] {
  const heads = (rows[0] ?? []).map(key), values = new Map<string, Value | null>(), busy = new Set<string>();
  const formula = (r: number, c: number): string | null => /^\s*=\s*(.*?)\s*$/s.exec(rows[r]?.[c] ?? '')?.[1] ?? null;
  const value = (r: number, c: number): Value | null => {
    const at = `${r} ${c}`, had = values.get(at), expr = formula(r, c);
    if (had !== undefined) return had;
    if (busy.has(at)) return null;
    let v: Value | null = null;
    if (expr === null) { const all = numbersIn(rows[r]?.[c] ?? ''), n = all.findLast((x) => money(x.unit)) ?? all.at(-1); v = n ? { n: n.n, unit: n.unit } : null; } else {
      busy.add(at);
      try { v = !expr || ALL.test(expr) ? column(r, c, expr.toLowerCase()) : work(expr, (w) => { const k = heads.findIndex((h, i) => h === w && i !== c); return k < 0 ? null : value(r, k); }); } catch (e) { if (!(e instanceof Odd)) throw e; }
      busy.delete(at);
    }
    values.set(at, v);
    return v;
  };
  // Up to the names, or to the total before; what was worked out from its own row counts, a total does not.
  const total = (r: number, c: number): boolean => { const f = formula(r, c); return f !== null && (!f || ALL.test(f)); };
  const column = (r: number, c: number, how: string): Value | null => {
    const all: Value[] = [];
    for (let k = r - 1; k > 0; k--) { if (total(k, c)) { if (!how || /^(sum|total)/.test(how)) break; continue; } const v = value(k, c); if (v) all.unshift(v); }
    if (/^(count|how many)$/.test(how)) return { n: all.length, unit: '' };
    if (!all.length) return null;
    const unit = all.find((v) => v.unit)?.unit ?? '', ns = all.map((v) => as(v, unit)), sum = ns.reduce((a, n) => a + n, 0);
    return { unit, n: /^(average|mean)$/.test(how) ? sum / ns.length : how === 'most' ? Math.max(...ns) : how === 'least' ? Math.min(...ns) : sum };
  };
  return rows.map((row, r) => row.map((_, c) => { if (formula(r, c) === null) return ''; const v = value(r, c); return v ? shown(v) : ''; }));
}

/** A number pulled: by how much one step is, for how large it is and how finely it was written. */
export function pulled(text: string, steps: number, fine = false): string {
  const minus = text.startsWith('-'), n = Number(text.replace(/,/g, '')), decimals = /\.(\d+)$/.exec(text)?.[1].length ?? 0, least = 10 ** -decimals, size = Math.abs(n) / 100, nice = size ? 10 ** Math.floor(Math.log10(size)) : 0, step = fine ? least : Math.max(least, nice * (size / nice >= 5 ? 5 : size / nice >= 2 ? 2 : 1) || 0);
  let to = Math.round((Math.round(n / step) + steps) * step / least) * least;
  if (!minus && n >= 0 && to < 0) to = 0;
  const s = Math.abs(to).toFixed(decimals), [whole, rest] = s.split('.');
  return `${to < 0 ? '-' : ''}${/,/.test(text) || (Math.abs(to) >= 1000 && /,/.test(text)) ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole}${rest ? `.${rest}` : ''}`;
}
