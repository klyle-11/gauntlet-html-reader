// Words as another app keeps them: Markdown, a few lines of it at most. It is read into runs by the rules of CommonMark,
// with ==marked== words and addresses that stand by themselves, and written from runs; and what was written is read again
// before it is given out, in another way where it would say something else. So however often words go from one app to the
// other and back, none is lost, none turns into a sign, and what nobody changed is the same text to the last letter: both
// apps have to come to the same text, or each would take the other's for a change.
import type { Run } from './words.ts';

type Mark = 'b' | 'i' | 's' | 'm';
type Way = Mark | 'href';
const MARKS: Mark[] = ['b', 'i', 's', 'm'], SIGN = /[!-/:-@[-`{-~]/, LETTER = /[\p{L}\p{N}]/u;
const letter = (c?: string): boolean => !!c && LETTER.test(c), gap = (c?: string): boolean => !c || /[\s\u200b]/.test(c);

// addresses -------------------------------------------------------------------------------------------------------------

/** What a link may lead to: the web, a letter, a note, a part or a file of the same workspace; never a program. */
export const isLink = (u: string): boolean => !!u.trim() && /^(?:https?:|mailto:|ann:|#|\.{0,2}\/|[^:]*$)/i.test(u.trim());
const address = (u: string): string => u.trim().replace(/%28/g, '(').replace(/%29/g, ')').replace(/[\s<>"\\]/g, encodeURIComponent);
/** An address at `i` that stands in the words by itself: as far as one goes, without what ends the sentence or closes a bracket that was opened before it. `raw`: no backslash in it takes a sign for a letter. */
function bareAt(s: string, i: number, raw = false): { href: string; end: number } | null {
  if (!/^https?:\/\//i.test(s.slice(i, i + 8))) return null;
  const unit = /\\([!#$%&'()*+,\-./:;=?@_~])|[^\s<>"`\\[\]{}|^\u200b]/uy, got: [c: string, end: number][] = [];
  unit.lastIndex = i;
  for (let m: RegExpExecArray | null; (m = unit.exec(s)) && !(raw && m[1]);) got.push([m[1] || m[0], unit.lastIndex]);
  let n = got.length, up = got.reduce((k, [c]) => k + (c === '(' ? 1 : c === ')' ? -1 : 0), 0);
  for (; n; n--) { const c = got[n - 1][0]; if (/[?!.,:;*_~']/.test(c)) continue; if (c === ')' && up < 0) { up++; continue; } if (c === '(') up--; break; }
  const href = got.slice(0, n).map(([c]) => c).join('');
  return /^https?:\/\/[\p{L}\p{N}[]/iu.test(href) ? { href, end: got[n - 1][1] } : null;
}

// runs, always given in one form ------------------------------------------------------------------------------------------

const like = (a: Run, b: Run): boolean => MARKS.every((k) => !!a[k] === !!b[k]) && !a.c === !b.c && (a.href ?? '') === (b.href ?? '');
function joined(runs: Run[]): Run[] { const out: Run[] = []; for (const r of runs) { const last = out.at(-1); if (!r.text) continue; if (last && like(last, r)) last.text += r.text; else out.push({ ...r }); } return out; }
export const alike = (a: Run[], b: Run[]): boolean => a.length === b.length && a.every((r, i) => r.text === b[i].text && like(r, b[i]));
/**
 * Empty ones out, those that look alike as one, an address by itself a link, code and links ending with their line. A space
 * at the end of what is bold, marked or a link is outside of it: it shows nothing there, and a sign after it would close
 * nothing.
 */
export function plainly(runs: Run[], inLink = false): Run[] {
  const parts: Run[] = [];
  for (const r of joined(runs.map((r) => {
    const x: Run = { text: r.text.replace(/\u00a0/g, ' ').replace(/[\u200b\r]/g, '') };
    for (const k of MARKS) if (r[k]) x[k] = true;
    if (r.c) x.c = true;
    if (r.href && !inLink && isLink(r.href)) x.href = address(r.href);
    return x;
  }))) {
    const whole: Run[] = [], { text } = r;
    if (r.href || r.c || inLink) whole.push(r);
    else for (let i = 0, from = 0; i <= text.length; i++) {
      const at = i < text.length && /h/i.test(text[i]) && !letter(text[i - 1]) ? bareAt(text, i, true) : null;
      if (!at && i < text.length) continue;
      whole.push({ ...r, text: text.slice(from, i) });
      if (at) { whole.push({ ...r, text: at.href, href: address(at.href) }); from = at.end; i = at.end - 1; }
    }
    for (const w of whole) for (const t of w.c ? w.text.split(/(\n+)/) : w.text.split(/(\s*\n\s*|^\s+|\s+$)/)) if (t) parts.push(w.c && t[0] === '\n' ? { ...w, text: t, c: false } : { ...w, text: t });
  }
  const blank = (r: Run): boolean => !r.c && !r.text.trim(), before: (Run | null)[] = [], after: (Run | null)[] = [];
  parts.forEach((_, i) => { before[i] = i ? (blank(parts[i - 1]) ? before[i - 1] : parts[i - 1]) : null; });
  for (let i = parts.length - 1; i >= 0; i--) after[i] = i < parts.length - 1 ? (blank(parts[i + 1]) ? after[i + 1] : parts[i + 1]) : null;
  return joined(parts.map((r, i) => {
    if (!blank(r)) return r;
    const x: Run = { text: r.text }, p = before[i], q = after[i];
    for (const k of MARKS) if (p?.[k] && q?.[k]) x[k] = true;
    if (r.href && p?.href === r.href && q?.href === r.href && !r.text.includes('\n')) x.href = r.href;
    return x;
  }));
}

// read ------------------------------------------------------------------------------------------------------------------

/** Signs of one kind side by side: how many, how many are left over, whether they can open or close, and what they do. */
interface Signs { sign: string; n: number; left: number; open: boolean; close: boolean; on: Mark[]; off: Mark[] }
const isSigns = (x: Run | Signs): x is Signs => 'sign' in x;

export function runsOf(s: string, inLink = false): Run[] {
  const all: (Run | Signs)[] = [], none = new Set<number>(), ticks = (i: number): number => { let n = 1; while (s[i + n] === '`') n++; return n; };
  // Where the backticks that opened close: the next run of as many. None is looked for twice.
  const closes = (from: number, n: number): number => { if (none.has(n)) return -1; for (let j = s.indexOf('`', from); j >= 0; j = s.indexOf('`', j)) { const k = ticks(j); if (k === n) return j; j += k; } none.add(n); return -1; };
  // Which bracket closes which, found once.
  let pairs: Map<number, number> | null = null;
  const closing = (i: number): number => {
    if (!pairs) {
      const open: number[] = [];
      pairs = new Map();
      for (let j = i; j < s.length; j++) {
        if (s[j] === '\\') j++;
        else if (s[j] === '`') { const n = ticks(j), end = closes(j + n, n); j = (end < 0 ? j : end) + n - 1; }
        else if (s[j] === '[') open.push(j);
        else if (s[j] === ']' && open.length) pairs.set(open.pop()!, j);
      }
    }
    return pairs.get(i) ?? -1;
  };
  const linkAt = (i: number): { runs: Run[]; href: string; end: number } | null => {
    const j = closing(i);
    if (j <= i + 1 || s[j + 1] !== '(') return null;
    const ends = (k: number): RegExpExecArray | null => /^(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/.exec(s.slice(k, k + 400));   // a title after the address is not kept
    let k = j + 2, href = '';
    if (s[k] === '<') { const end = s.indexOf('>', k); if (end < 0 || s.slice(k, end).includes('\n')) return null; href = s.slice(k + 1, end); k = end + 1; } else {
      // No address is longer than this: brackets one after another are not each followed to the end of the text.
      for (let up = 0; k < s.length && k < j + 4002 && !/\s/.test(s[k]); k++) { if (s[k] === '\\' && SIGN.test(s[k + 1] ?? '')) { href += s[++k]; continue; } if (s[k] === '(') up++; else if (s[k] === ')' && --up < 0) break; href += s[k]; }
      // Brackets in it that do not close one another: the first one ends it.
      if (!ends(k)) { const m = /^[^)\s]+(?=\))/.exec(s.slice(j + 2, j + 4002)); if (!m) return null; [href] = m; k = j + 2 + href.length; }
    }
    const end = ends(k);
    return end && isLink(href) ? { runs: runsOf(s.slice(i + 1, j), true), href, end: k + end[0].length } : null;
  };
  let text = '', i = 0;
  const flush = (): void => { if (text) all.push({ text }); text = ''; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && SIGN.test(s[i + 1] ?? '')) { text += s[i + 1]; i += 2; continue; }
    if (c === '`') {
      const n = ticks(i), end = closes(i + n, n), code = s.slice(i + n, end);
      if (end < 0) { text += s.slice(i, i + n); i += n; continue; }
      flush(); all.push({ text: n > 1 && /^ [^]* $/.test(code) && code.trim() ? code.slice(1, -1) : code, c: true });
      i = end + n; continue;
    }
    if (c === '[' && !inLink) { const l = linkAt(i); if (l) { flush(); for (const r of l.runs) all.push({ ...r, href: l.href }); i = l.end; continue; } }
    if ((c === 'h' || c === 'H') && !inLink && !letter(s[i - 1])) { const l = bareAt(s, i); if (l) { flush(); all.push({ text: l.href, href: l.href }); i = l.end; continue; } }
    if ('*_~='.includes(c)) {
      let n = 1;
      while (s[i + n] === c) n++;
      const a = s[i - 1], z = s[i + n];
      if ('~='.includes(c) && n !== 2) text += s.slice(i, i + n);
      else { flush(); all.push({ sign: c, n, left: n, open: !gap(z) && !(c === '_' && letter(a)), close: !gap(a) && !(c === '_' && letter(z)), on: [], off: [] }); }
      i += n; continue;
    }
    text += c; i++;
  }
  flush();
  pair(all);
  const out: Run[] = [], n = { b: 0, i: 0, s: 0, m: 0 }, look = (): Partial<Run> => Object.fromEntries(MARKS.filter((k) => n[k] > 0).map((k) => [k, true]));
  for (const x of all) {
    if (!isSigns(x)) { out.push({ ...x, ...look() }); continue; }
    for (const k of x.off) n[k]--;
    if (x.left) out.push({ text: x.sign.repeat(x.left), ...look() });
    for (const k of x.on) n[k]++;
  }
  return plainly(out, inLink);
}
/** Which sign closes which: the nearest that opens the same; one of three that could do either is left alone where it would take a pair apart. */
function pair(all: (Run | Signs)[]): void {
  const at: Signs[] = [], floor: Record<string, number> = {};
  for (const x of all) {
    if (!isSigns(x)) continue;
    while (x.close && x.left) {
      const key = x.sign + (x.open ? 1 : 0) + (x.n % 3), low = floor[key] ?? 0;
      let o = at.length - 1;
      for (; o >= low; o--) { const y = at[o]; if (y.sign === x.sign && y.open && !((y.close || x.open) && !'~='.includes(x.sign) && (x.n + y.n) % 3 === 0 && (x.n % 3 || y.n % 3))) break; }
      if (o < low) { floor[key] = at.length; break; }
      const y = at[o], n = Math.min(x.left, y.left, 2), look: Mark = x.sign === '~' ? 's' : x.sign === '=' ? 'm' : n === 2 ? 'b' : 'i';
      y.on.push(look); x.off.push(look);
      y.left -= n; x.left -= n;
      at.length = y.left ? o + 1 : o;
      for (const f in floor) floor[f] = Math.min(floor[f], at.length);
    }
    if (x.open && x.left) at.push(x);
  }
}

// written ---------------------------------------------------------------------------------------------------------------

interface Span { way: Way; value: string | true; end: number; from: number; to: number; sign: string; bare: boolean }
type Token = { run: Run; opens?: undefined; shut?: undefined } | { opens: Span; run?: undefined; shut?: undefined } | { shut: Span; run?: undefined; opens?: undefined };
const ORDER: Way[] = ['m', 's', 'b', 'i', 'href'];
/** Runs as signs that open and close inside one another: what goes on longest is opened first, and a link is never taken apart by a look that ends inside it. A space where one opens or closes stands outside of it. */
function nested(runs: Run[]): Token[] {
  const all: Token[] = [], open: Span[] = [], far: Record<Way, number[]> = { m: [], s: [], b: [], i: [], href: [] };
  for (let k = runs.length - 1; k >= 0; k--) for (const w of ORDER) far[w][k] = runs[k][w] && runs[k + 1]?.[w] === runs[k][w] ? far[w][k + 1] : k;
  for (let k = 0; k <= runs.length; k++) {
    const r: Partial<Run> = runs[k] ?? {}, from = all.length;
    let cut = open.findIndex((o) => r[o.way] !== o.value || (!!r.href && o.end < far.href[k] && !open.some((x) => x.way === 'href')));
    if (cut < 0) cut = open.length;
    while (open.length > cut) all.push({ shut: open.pop()! });
    const shut = all.length;
    for (const way of ORDER.filter((w) => r[w] && !open.some((o) => o.way === w)).sort((x, y) => far[y][k] - far[x][k])) { const span: Span = { way, value: r[way] as string | true, end: far[way][k], from: 0, to: 0, sign: '', bare: false }; all.push({ opens: span }); open.push(span); }
    if (!runs[k]) break;
    let { text } = runs[k];
    const last = k ? all[from - 1]?.run : undefined, end = last && !last.c ? /\s*$/.exec(last.text)![0] : '', start = k && !r.c ? /^\s*/.exec(text)![0] : '';
    if (end) last!.text = last!.text.slice(0, -end.length);
    if (end || start) all.splice(shut, 0, { run: { text: end + start } });
    text = text.slice(start.length);
    if (text) all.push({ run: { ...runs[k], text } });
  }
  const out = all.filter((x) => !x.run || x.run.text);
  out.forEach((x, i) => { if (x.opens) x.opens.from = i; else if (x.shut) x.shut.to = i; });
  return out;
}
const escaped = (t: string, all = false): string => { const x = t.replace(/[\\*`[\]~_]/g, (c, i: number) => (c === '_' && letter(t[i - 1]) && letter(t[i + 1]) ? c : `\\${c}`)); return all ? x.replace(/=/g, '\\=') : x; };
const longest = (t: string): number => Math.max(0, ...(t.match(/`+/g) ?? []).map((x) => x.length));
const coded = (t: string): string => { const f = '`'.repeat(longest(t) + 1); return f.length === 1 ? f + t + f : `${f} ${t} ${f}`; };

/** `under`: italics beside bold are written with an underline; `apart`: two signs side by side are held apart by a space of no width; `all`: also the signs that may mean something. */
function signed(runs: Run[], { under = false, apart = false, all = false }): string {
  const list = nested(runs), ends = (x?: Token): Span | undefined => x?.opens ?? x?.shut, star = (x?: Token): boolean => ends(x)?.sign[0] === '*';
  const edge = (x: Token | undefined, last: boolean): boolean => !x?.run || !!x.run.c || !letter(last ? x.run.text.at(-1) : x.run.text[0]);
  for (const { opens: o } of list) {
    if (!o) continue;
    const by = [o.from - 1, o.from + 1, o.to - 1, o.to + 1].some((k) => ends(list[k])?.way === 'b'), said = list[o.from + 1]?.run, prev = list[o.from - 1]?.run;
    o.sign = o.way === 'b' ? '**' : o.way === 's' ? '~~' : o.way === 'm' ? '==' : o.way === 'href' ? '' : under && by && edge(list[o.from - 1], true) && edge(list[o.to + 1], false) ? '_' : '*';
    // An address whose words are itself, and nothing else in it, is written as it is where it would be read so.
    o.bare = o.way === 'href' && o.to === o.from + 2 && !!said && said.text === o.value && !said.c && !(prev && letter(prev.text.at(-1)));
  }
  let out = '';
  for (let k = list.length - 1; k >= 0; k--) {
    const x = list[k], o = ends(x);
    if (!o) { out = (x.run!.c ? coded(x.run!.text) : escaped(x.run!.text, all)) + out; continue; }
    if (o.way !== 'href') { out = o.sign + (apart && x.shut && star(x) && list[k + 1]?.opens && star(list[k + 1]) ? '\u200b' : '') + out; continue; }
    if (x.opens) { out = `[${out}`; continue; }
    const to = String(o.value);
    if (o.bare && bareAt(to + out, 0)?.href === to) { out = to + out; k = o.from; continue; }
    out = `](${to.replace(/\(/g, '%28').replace(/\)/g, '%29')})${out}`;
  }
  return out;
}
export function markdownOf(list: Run[]): string {
  const runs = plainly(list), words = runs.map((r) => r.text).join('');
  if (runs.every((r) => !r.b && !r.i && !r.s && !r.m && !r.c && !r.href)) { const out = escaped(words); if (!out.includes('==') || alike(runsOf(out), runs)) return out; }
  for (const all of [false, true]) for (const way of [{ under: true }, { under: true, apart: true }, { apart: true }]) { const out = signed(runs, { ...way, all }); if (alike(runsOf(out), runs)) return out; }
  return escaped(words, true);
}

// what a whole text can be ------------------------------------------------------------------------------------------------

const FENCE = /^(`{3,})[ \t]*([\w+#.-]{0,24})[ \t]*\n([^]*?)\n?\1$/, DASHES = /^\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|$/;
/** Code, and what it is written in: between two lines of backticks, or each line of it between two. */
export function codeIn(text: string): { code: string; lang: string } | null {
  if (text[0] !== '`') return null;
  const m = FENCE.exec(text), lines = text.split('\n');
  if (m) return { code: m[3], lang: m[2] };
  return lines.length > 1 && lines.every((l) => !l || /^`[^`]+`$/.test(l)) && lines.some(Boolean) ? { code: lines.map((l) => l.slice(1, -1)).join('\n'), lang: '' } : null;
}
export const fenced = (code: string, lang = ''): string => { const f = '`'.repeat(Math.max(3, longest(code) + 1)); return `${f}${lang}\n${code}\n${f}`; };
/** The cells of a table, each a text of its own; null for what is none. */
export function cellsIn(text: string): string[][] | null {
  if (text[0] !== '|') return null;
  const lines = text.split('\n');
  if (lines.length < 2 || !DASHES.test(lines[1]) || !lines.every((l) => l.length > 1 && l[0] === '|' && l.endsWith('|'))) return null;
  return lines.filter((_, i) => i !== 1).map((l) => { const out = ['']; for (let i = 1; i < l.length - 1; i++) { if (l[i] === '|') out.push(''); else out[out.length - 1] += l[i] === '\\' && i < l.length - 2 ? l[i] + l[++i] : l[i]; } return out.map((c) => c.trim().replace(/\\\|/g, '|').replace(/<br>/g, '\n')); });
}
export function tabled(rows: string[][]): string {
  const wide = Math.max(1, ...rows.map((r) => r.length)), line = (r: string[]): string => `| ${Array.from({ length: wide }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>')).join(' | ')} |`;
  return [line(rows[0] ?? []), `|${' --- |'.repeat(wide)}`, ...rows.slice(1).map(line)].join('\n');
}
/** Words that would be read as something else, a line across, a table or code, so that they are words. */
export const asWords = (text: string): string => (text.trim() === '---' || cellsIn(text) ? text.replace(/\S/, '\\$&') : codeIn(text) ? text.replace(/^`([^`\n]+)`/, '`` $1 ``') : text);
