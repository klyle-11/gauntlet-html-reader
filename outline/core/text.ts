// A page as a text that any other app can open and write in, and what was written there taken back.
//
// Each line of a page is a piece of the text: a paragraph, a heading, a point, a quotation, code, a table, a picture by its
// address. What a text has no signs for (how large a line is, that it stands elsewhere too, what was written on a picture)
// is not in it, and nothing of that is lost by it: a text that comes back is held against the text as it was written, piece
// by piece, and only what differs there is changed on the page. A line that was moved, or mended, is still that line.
import { between, idOf, likeness } from './bits.ts';
import type { Fields, Line, Model, Op, Row, Thing } from './model.ts';
import { clock } from './out.ts';
import { changed, without } from './place.ts';
import { numbers } from './section.ts';
import { cells, told, worded } from './table.ts';
import { fromMarkdown, markdown, plain, read, signed, typed, write, type Run } from './words.ts';

/** A piece of a text, by its signs. */
export interface Part {
  /** How far in it stands; whether it has the sign of a list before it; whether it is right under the one before, with no empty line between. */
  in: number; mark: boolean; near: boolean;
  /** '' words, h1 to h6, li, ol, todo, quote, code or code:ts, table, hr. */
  look: string; done: boolean;
  /** What it says. Of a table: its cells, a tab between two of them and a line for each row. */
  text: string;
}
/** A piece as it was written: of which line, and which of the line's things it is, or '' when it is what the line says. */
export interface Of extends Part { row: number; thing: string; /** What stands in it for each place it names, and the address of a thing. */ to: [string, string][]; /** The moment of a film that stands before the words. */ pre?: string }
/** A page as it was written: the text, the lines there were and how deep, and the pieces they are in it. */
export interface Written { text: string; rows: [id: string, depth: number][]; parts: Of[] }
export const EMPTY_PAGE: Written = { text: '', rows: [], parts: [] };

/** What a text is written from: the page as it is, or as it was. */
export type From = Pick<Model, 'page' | 'things'>;

/** How things are called in a text. */
export interface Names {
  /** What stands in [[…]] for an outline or a day that has a text of its own; '' for one that has none. */
  page(to: string): string;
  /** What any place is called. */
  name(to: string): string;
  /** The address of a thing's own file, from where the text is; '' when it has none. */
  file(t: Thing): string;
}

// reading a text ------------------------------------------------------------------------------------------------------

const MARK = /^([-*+]|\d{1,9}[.)])(?=[ \t]|$)[ \t]*/, BOX = /^\[([ xX]?)\](?=[ \t]|$)[ \t]*/, HEAD = /^(#{1,6})[ \t]+(?=\S)/, RULE = /^([-*_])(?:[ \t]*\1){2,}$/, FENCE = /^(`{3,}|~{3,})[ \t]*([\w+#.-]{0,24})$/, DASHES = /^\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?$/;
/** What begins with one of these is a piece of its own, whatever was before it. */
const SIGN = /^(?:[-*+](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$)|\[[ xX]?\](?=[ \t]|$)|#{1,6}[ \t]+\S|>|`{3}|~{3}|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;
const columns = (space: string): number => { let n = 0; for (const c of space) n = c === '\t' ? n + 4 - n % 4 : n + 1; return n; };
/** A line of code without the room before all of it. */
function outdented(line: string, by: number): string { let n = 0, i = 0; for (; n < by && (line[i] === ' ' || line[i] === '\t'); i++) n = line[i] === '\t' ? n + 4 - n % 4 : n + 1; return ' '.repeat(Math.max(0, n - by)) + line.slice(i); }
const cellsIn = (row: string): string[] => row.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|').replace(/\t/g, ' '));

/** The pieces of a text. Each line of it is one, but for those that say they go on: with a \ or two spaces at their end, in code, a table, a quotation. */
export function parts(text: string): Part[] {
  const out: Part[] = [], lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
  let near = false, goes: '' | '\\' | ' ' = '';
  const say = (s: string): string => { const t = s.trimEnd(); goes = /\\*$/.exec(t)![0].length % 2 ? '\\' : /\S {2,}$/.test(s) ? ' ' : ''; return goes === '\\' ? t.slice(0, -1) : t; };
  /** Nothing goes on there: that \ was one of the letters. */
  const ends = (): void => { if (goes === '\\' && out.length) out.at(-1)!.text += '\\\\'; goes = ''; };
  for (let i = 0; i < lines.length; i++) {
    const space = /^[ \t]*/.exec(lines[i])![0], col = columns(space), last = out.at(-1);
    let rest = lines[i].slice(space.length), look = '', done = false, body = col;
    if (!rest.trim()) { ends(); near = false; continue; }
    if (goes && last && !SIGN.test(rest)) { last.text += `\n${say(rest)}`; continue; }
    ends();
    const bare = RULE.test(rest.trimEnd()), m = bare ? null : MARK.exec(rest);
    if (m) { const gap = m[0].length - m[1].length; look = /\d/.test(m[1]) ? 'ol' : 'li'; body += m[1].length + (gap && gap < 5 ? gap : 1); rest = rest.slice(m[0].length); }
    const box = bare ? null : BOX.exec(rest), put = (p: Partial<Part>): void => { out.push({ in: col, mark: !!m || !!box, near, look, done, text: '', ...p }); near = true; };
    if (box) { look = 'todo'; done = /x/i.test(box[1]); rest = rest.slice(box[0].length); put({ text: say(rest) }); continue; }
    const whole = rest.trimEnd(), fence = FENCE.exec(whole), next = lines[i + 1]?.trim() ?? '';
    if (RULE.test(whole)) { put({ look: 'hr' }); continue; }
    if (fence) {
      const code: string[] = [], end = new RegExp(`^[ \\t]*${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
      for (i++; i < lines.length && !end.test(lines[i]); i++) code.push(outdented(lines[i], body));
      put({ look: fence[2] ? `code:${fence[2].toLowerCase()}` : 'code', text: code.join('\n') });
      continue;
    }
    if (whole[0] === '>') {
      const t = whole.replace(/^>[ \t]?/, '');
      if (near && !m && last?.look === 'quote') last.text += `\n${t}`; else put({ look: 'quote', text: t });
      continue;
    }
    if (whole.includes('|') && next.includes('|') && DASHES.test(next)) {
      const rows = [whole];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(lines[i]);
      i--;
      put({ look: 'table', text: worded(square(rows.map(cellsIn))) });
      continue;
    }
    const head = HEAD.exec(rest);
    put({ ...(head ? { look: `h${head[1].length}` } : {}), text: say(head ? rest.slice(head[0].length) : rest) });
  }
  ends();
  return out;
}
const square = (rows: string[][]): string[][] => { const wide = Math.max(...rows.map((r) => r.length)); return rows.map((r) => Array.from({ length: wide }, (_, i) => r[i] ?? '')); };

// writing one ---------------------------------------------------------------------------------------------------------

const item = (look: string): boolean => /^(li|ol|todo)$/.test(look);
const one = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** An address as it stands in ( ): every app finds its end. */
export const addressed = (path: string): string => path.replace(/[\s()<>%#?\\"]/g, encodeURIComponent).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));

/** A piece with its signs, so far in. */
function block(at: number, mark: string, box: string, look: string, text: string): string {
  const all = /^code/.test(look) ? fenced(look, text) : look === 'table' ? cells(text).map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`).toSpliced(1, 0, `|${' --- |'.repeat(cells(text)[0].length)}`)
    : look === 'quote' ? text.split('\n').map((x) => (x ? `> ${x}` : '>')) : look === 'hr' ? [mark ? '***' : '---'] : `${/^h\d/.test(look) ? `${'#'.repeat(Number(look[1]))} ` : ''}${text}`.split('\n').map((x, i, l) => (i < l.length - 1 ? `${x}\\` : x));
  return all.map((x, i) => (i ? x && ' '.repeat(at + mark.length) + x : `${' '.repeat(at)}${mark}${box}${x}`.trimEnd())).join('\n');
}
function fenced(look: string, text: string): string[] { const f = '`'.repeat(Math.max(3, ...(text.match(/`{3,}/g) ?? []).map((t) => t.length + 1))); return [f + look.slice(5), ...text.split('\n'), f]; }

const careful = (s: string): string => signed(s).replace(/\\\$/g, '$');
/** The first letter of a line would be a sign there: it is only a letter. */
const guarded = (s: string): string => s.replace(/^([-+*>|#~[_]|\d{1,9}(?=[.)]))/gm, (c) => (/\d/.test(c) ? `${c}\\` : `\\${c}`));
export const sizeless = (words: string): string => (words.includes('{') ? write(read(words).map(({ z: _, ...r }) => r)) : words);

/** What a line says, with as few signs in it as say the same when it is read again; and what stands in it for the places it names. */
function said(m: From, words: string, k: Names, fits: (text: string) => boolean = () => true): { text: string; to: [string, string][] } {
  const to: [string, string][] = [], runs = read(words.replace(/\r\n?/g, '\n')).map(({ z: _, to: at, ...r }): Omit<Run, 'to'> & { raw?: string } => {
    if (!at) return r;
    const page = k.page(at), name = one(k.name(at)) || '…', t = at[0] === 't' ? m.things.get(at.slice(2)) : undefined, href = t ? addressOf(t, k) : at[0] === 'n' ? at : undefined;
    if (page) { to.push([`[[${page}]]`, at]); return { ...r, text: '', raw: `[[${page}]]` }; }
    if (href) to.push([`[${name}](${href})`, at]);
    return { ...r, text: name, ...(href ? { href } : {}) };
  }), want = write(read(sizeless(words))), known = new Map(to), tries = [(s: string) => s, careful].flatMap((esc) => { const t = markdown(runs, esc).trim(); return [t, guarded(t)]; });
  return { text: tries.find((t) => fits(t) && back(t, known) === want) ?? tries.find((t, i) => i > 1 && fits(t)) ?? tries[3].replace(/\s*\n\s*/g, ' '), to };
}
/** The same the other way: what a piece of a text says, as a line says it. */
function back(text: string, to: Map<string, string>, find: (name: string) => string | null = () => null): string {
  const words = fromMarkdown(text, (name) => to.get(`[[${name}]]`) ?? find(name)), file = (r: Run): string | null => { const name = /^(?![a-z][\w+.-]*:)(?:[^?#]*\/)?([^/?#]+)\.md$/i.exec(r.href!)?.[1]; return name && decoded(name) === r.text ? find(r.text) : null; };
  // A link to another page's file, by its name, is that page.
  return words.includes('](') ? write(read(words).flatMap((r, i, all) => { const at = r.href && (to.get(`[${r.text}](${r.href})`) ?? file(r)); return !at ? [r] : all[i - 1]?.href === r.href ? [] : [{ ...r, text: '', href: undefined, to: at }]; })) : words;
}
export const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** Words with nothing in them, or before them, that could be a sign in a text. */
const PLAIN = /^(?=\S)(?!\d{1,9}[.)](?:\s|$)|[-+•◦▪])[^\\*_~=`[\]{}<>|$#!&\t\r\n]*(?<=\S)$/;
/** Words the way a text brings them back, for holding them against others. */
export const plainly = (words: string): string => (PLAIN.test(words) ? words : write(read(sizeless(words))).trim());

export const webOf = (t: Thing): string => [t.url, t.src].find((u) => /^https?:/i.test(u))?.replace(/[\s()<>\\"]/g, (c) => (c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c))) ?? '';
/** Its own file; without one, where it is on the web; else its name here, which leads nowhere outside. */
const addressOf = (t: Thing, k: Names): string => k.file(t) || webOf(t) || `t:${t.id}`;
/** A thing, as a text has it. */
function shown(m: From, t: Thing, k: Names): { look: string; text: string; to: [string, string][] } {
  const name = one(t.title || t.site || (t.kind === 'piece' ? 'part of a picture' : t.kind)).replace(/[\\[\]]/g, '\\$&'), web = webOf(t), at = t.kind === 'piece' && t.words && web ? web : addressOf(t, k), to: [string, string][] = [[at, `t:${t.id}`]];
  if (t.kind === 'piece' && /^code/.test(t.mime)) return { look: t.mime.length > 5 ? `code:${t.mime.slice(5)}` : 'code', text: t.words, to: [] };
  if (t.kind === 'piece' && t.mime === 'table') { const named: [string, string][] = []; return { look: 'table', text: told(t.words).map((r) => r.map((c) => { const s = said(m, c, k); named.push(...s.to); return one(s.text); }).join('\t')).join('\n'), to: named }; }
  if (t.kind === 'piece' && t.words) return { look: 'quote', text: `${t.words.trim()}${web ? `\n— [${name}](${at})` : ''}`, to };
  return { look: '', text: `${t.kind === 'picture' || t.kind === 'piece' ? '!' : ''}[${name}](${at})`, to };
}

/** A page as a text. */
export function written(m: From, page: string, k: Names): Written {
  const all = m.page(page), n = numbers(all.map(({ line, depth }) => ({ id: line.id, depth, look: line.look }))), rows: Written['rows'] = all.map(({ line, depth }) => [line.id, depth]), out: Of[] = [];
  const bare = (l: Line): boolean => !l.words && l.look !== 'hr' && !l.things.some((id) => m.things.get(id)?.gone === 0), after = (row: number): number => { let i = row + 1; while (i < all.length && all[i].depth > all[row].depth) i++; return i; };
  let text = '', top = false, before: { mark: boolean; look: string } | null = null;
  all.forEach(({ line: l, depth }, row) => {
    // Lines under a point are set in from it. Those under a paragraph are points right under it.
    const pre = l.at?.t !== undefined && l.words ? `${clock(l.at.t)} ` : '', what: { thing: string; look: string; text: string; to: [string, string][]; words?: true }[] = (pre ? [] : l.things).flatMap((id) => { const t = m.things.get(id); return t && !t.gone ? [{ thing: id, ...shown(m, t, k) }] : []; });
    if (l.look === 'hr') what.push({ thing: '', look: 'hr', text: '', to: [] });
    else if (/^code/.test(l.look) && l.words) what.push({ thing: '', look: l.look, text: plain(l.words, (to) => k.name(to)), to: [] });
    else if (l.words) what.push({ thing: '', look: /^(h|quote)/.test(l.look) ? l.look : '', text: '', to: [], words: true });
    // An empty line is not in the text, unless something stands under it.
    if (!what.length) { if (all.slice(row + 1, after(row)).every((r) => bare(r.line))) return; what.push({ thing: '', look: '', text: '', to: [] }); }
    const marked = depth > 0 || item(l.look) || !what[0].look && !what[0].text && !what[0].words, sign = !marked ? '' : l.look === 'ol' ? `${n.get(l.id)}. ` : '- ', box = l.look === 'todo' && !what[0].look ? `[${l.done ? 'x' : ' '}] ` : '';
    if (!depth) top = marked;
    const at = depth ? 4 * (top ? depth : depth - 1) : 0;
    what.forEach((w, i) => {
      const own = i ? '' : sign, col = i ? at + sign.length : at, sized = box && !i, make = (t: string): string => block(col, own, sized ? box : '', w.look, t), reads = w.look || (sized ? 'todo' : own ? (l.look === 'ol' ? 'ol' : 'li') : ''), fits = (t: string): boolean => { const p = parts(make(t)); return p.length === 1 && p[0].look === reads && p[0].text === t; };
      // Most lines are nothing but words.
      const bare = w.words && !pre && PLAIN.test(l.words);
      if (bare) w.text = l.words; else if (w.words) { const s = said(m, /^h/.test(l.look) ? l.words.replace(/\s*\n\s*/g, ' ') : l.words, k, (t) => fits(pre + t)); w.text = pre + s.text; w.to = s.to; }
      const made = make(w.text), got = bare ? [{ in: i ? col : at, mark: !!own || !!sized, near: false, look: reads, done: !!sized && l.done, text: w.text }] : parts(made);
      if (!got.length) return;
      const close = got[0].mark && !!before && (before.mark || before.look === '') && !/^(code|table|quote)/.test(before.look) && !/^(code|table)/.test(got[0].look);
      text += `${text && (close ? '\n' : '\n\n')}${made}`;
      for (const p of got) out.push({ ...p, near: close, row, thing: w.thing, to: w.to, ...(pre && !w.thing ? { pre } : {}) });
      before = { mark: got[0].mark, look: got.at(-1)!.look };
    });
  });
  return { text: text && `${text}\n`, rows, parts: out };
}

// whose text it is ----------------------------------------------------------------------------------------------------

// The last line of a text that Outline writes is nothing but spaces and tabs, and says which text it was. Nobody sees it, and
// what is written in the text leaves it there. So every computer knows of a file at once whether anyone wrote in it, and
// what it was when they began. An editor may take the line away: then that is worked out from the words.

/** The mark of a text: 28 letters, 0 and 1. */
export const markOf = (page: string, text: string): string => (parseInt(idOf(`${page}\n${text}`), 36) % 2 ** 28).toString(2).padStart(28, '0');
/** With four more that follow from them: room before code is no mark. */
const lineOf = (mark: string): string => (mark + (mark.replace(/0/g, '').length % 16 ^ 5).toString(2).padStart(4, '0')).replace(/0/g, ' ').replace(/1/g, '\t');
/** A text with its mark. */
export const sealed = (page: string, text: string): string => `${text}${lineOf(markOf(page, text))}\n`;
/** A text without it, and what it was: '' when there is none. Someone may have gone on writing on that line, or an editor have begun the next one the same way. */
export function unsealed(text: string): { text: string; mark: string } {
  let mark = '';
  const bare = text.replace(/^([ \t]{32})(?:\r?\n)?/gm, (all: string, line: string) => { const is = line.slice(0, 28).replace(/ /g, '0').replace(/\t/g, '1'); if (lineOf(is) !== line) return all; mark = is; return ''; });
  return { text: bare, mark };
}

// what is the same in two of them -------------------------------------------------------------------------------------

/** Where two lists have the same, in order: as much of it as there is. */
export function same(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, end = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) out.push([i, i++]);
  while (end < a.length - i && end < b.length - i && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(i, a.length - end), y = b.slice(i, b.length - end), n = x.length, w = y.length + 1;
  if (n && w > 1) {
    if (n * w <= 1_000_000) {
      const long = new Uint16Array((n + 1) * w);
      for (let r = n - 1; r >= 0; r--) for (let c = w - 2; c >= 0; c--) long[r * w + c] = x[r] === y[c] ? long[(r + 1) * w + c + 1] + 1 : Math.max(long[(r + 1) * w + c], long[r * w + c + 1]);
      for (let r = 0, c = 0; r < n && c < w - 1;) if (x[r] === y[c]) out.push([i + r++, i + c++]); else if (long[(r + 1) * w + c] >= long[r * w + c + 1]) r++; else c++;
    } else {
      // Very long and very different: by what is in each of them once, and then what is between those.
      const once = (l: string[]): Map<string, number> => { const at = new Map<string, number>(); l.forEach((s, k) => at.set(s, at.has(s) ? -1 : k)); return at; }, p = once(x), q = once(y);
      const both = [...p].flatMap(([s, r]) => (r >= 0 && (q.get(s) ?? -1) >= 0 ? [[r, q.get(s)!] as [number, number]] : [])).sort((s, t) => s[0] - t[0]), line = rising(both.map((s) => s[1])).map((k) => both[k]);
      let r0 = 0, c0 = 0;
      if (line.length) for (const [r, c] of [...line, [n, w - 1] as [number, number]]) { for (const [s, t] of same(x.slice(r0, r), y.slice(c0, c))) out.push([i + r0 + s, i + c0 + t]); if (r < n) out.push([i + r, i + c]); r0 = r + 1; c0 = c + 1; }
    }
  }
  for (let k = end; k > 0; k--) out.push([a.length - k, b.length - k]);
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
/** Of what is left between two places: which was mended into which, in order. */
function mended(a: number[], b: number[], like: (i: number, j: number) => number): [number, number][] {
  const n = a.length, w = b.length + 1, out: [number, number][] = [];
  if (n * w > 10_000) { let c = 0; for (const i of a) for (let k = c; k < Math.min(b.length, c + 40); k++) if (like(i, b[k]) >= .55) { out.push([i, b[k]]); c = k + 1; break; } return out; }
  const of = a.map((i) => b.map((j) => { const l = like(i, j); return l >= .55 ? l : 0; })), sum = new Float64Array((n + 1) * w);
  for (let r = n - 1; r >= 0; r--) for (let c = w - 2; c >= 0; c--) sum[r * w + c] = Math.max(sum[(r + 1) * w + c], sum[r * w + c + 1], of[r][c] ? of[r][c] + sum[(r + 1) * w + c + 1] : 0);
  for (let r = 0, c = 0; r < n && c < w - 1;) { const here = sum[r * w + c]; if (of[r][c] && here === of[r][c] + sum[(r + 1) * w + c + 1]) out.push([a[r++], b[c++]]); else if (here === sum[(r + 1) * w + c]) r++; else c++; }
  return out;
}
const kind = (p: Part): string => /^(code|table|hr)/.exec(p.look)?.[0] ?? '';
const key = (p: Part): string => `${kind(p)}\n${p.text}`;

/** How many pieces were mended, put in or taken out between the two: of several versions, the one a text was made from has the least. */
export function apart(was: Written, now: Part[]): number {
  const left = new Map<string, number>();
  let n = 0;
  for (const p of was.parts) left.set(key(p), (left.get(key(p)) ?? 0) + 1);
  for (const p of now) { const had = left.get(key(p)) ?? 0; if (had) { left.set(key(p), had - 1); n++; } }
  return Math.max(was.parts.length, now.length) - n;
}
/** How many of its words are not in a text any more. One that someone went on writing is. */
export function missing(was: Written, now: Part[]): number {
  const left = new Map<string, number>(), words = (p: Part): string[] => p.text.split(/\s+/).filter(Boolean), out: string[] = [];
  for (const p of now) for (const w of words(p)) left.set(w, (left.get(w) ?? 0) + 1);
  for (const p of was.parts) for (const w of words(p)) { const n = left.get(w) ?? 0; if (n) left.set(w, n - 1); else out.push(w); }
  const over = [...left].flatMap(([w, n]) => (n ? [w] : []));
  return out.filter((w) => !over.some((x) => x.startsWith(w))).length;
}
/**
 * Of what a text says otherwise than the one it was held against, only what whoever wrote it did: a line that is as they had
 * it before (`mine`) they left alone, whatever others made of it meanwhile, and what they never had they cannot have taken out.
 */
export function owned(ops: Op[], now: Written, mine: Written): Op[] {
  const say = (w: Written): Map<string, string> => { const out = new Map<string, string>(); for (const p of w.parts) { const id = w.rows[p.row][0]; out.set(id, `${out.get(id) ?? ''}\n${p.look} ${p.done} ${p.text}`); } return out; }, had = say(mine), has = say(now);
  return ops.flatMap((o): Op[] => {
    if (o[0] !== 'line') return [o];
    const [kind, id, f] = o;
    if (f.gone) return had.has(id) ? [o] : [];
    if (!had.has(id) || had.get(id) !== has.get(id)) return [o];
    const { words: _w, look: _l, done: _d, things: _t, ...rest } = f;
    return Object.keys(rest).length ? [[kind, id, rest]] : [];
  });
}
/**
 * Of all the moments a page has had (`rows`: everything that was written on it, in order), the one a text is nearest to: how
 * many of the rows had been written then. The latest, when there are several.
 */
export function moment(rows: Row[], page: string, now: Part[], place: How['place']): number {
  const left = new Map<string, number>(), have = new Map<string, number>(), lines = new Map<string, { page: string; gone: number; words: string; same: string; shown: string }>(), also = new Map<string, Set<string>>();
  for (const p of now) if (p.look !== 'table' && p.look !== 'hr') { const w = /^code/.test(p.look) ? typed(p.text) : back(p.text, new Map(), place); left.set(w, (left.get(w) ?? 0) + 1); }
  let met = 0, all = 0, best = 0, least = Infinity, size = 0;
  for (const n of left.values()) size += n;
  const show = (id: string): void => {
    const l = lines.get(id)!, w = l.page === page && !l.gone ? (l.same ? lines.get(l.same)?.words ?? '' : l.words) : '';
    if (w === l.shown) return;
    if (l.shown) { const n = have.get(l.shown)! - 1; have.set(l.shown, n); all--; if (n < (left.get(l.shown) ?? 0)) met--; }
    if (w) { const n = have.get(w) ?? 0; have.set(w, n + 1); all++; if (n < (left.get(w) ?? 0)) met++; }
    l.shown = w;
  };
  rows.forEach(([, kind, id, f], i) => {
    if (kind !== 'line') return;
    let l = lines.get(id);
    if (!l) lines.set(id, l = { page: '', gone: 0, words: '', same: '', shown: '' });
    if (f.page !== undefined) l.page = f.page as string;
    if (f.gone !== undefined) l.gone = f.gone as number; else if (f.words !== undefined) l.gone = 0;
    if (f.words !== undefined) l.words = plainly(f.words as string);
    if (f.same !== undefined) { l.same = f.same as string; also.set(l.same, (also.get(l.same) ?? new Set()).add(id)); }
    show(id);
    if (f.words !== undefined) for (const n of also.get(id) ?? []) show(n);
    // What was written in one go was never seen in parts.
    if (rows[i + 1]?.[0].slice(0, 16) !== rows[i][0].slice(0, 16) && Math.max(all, size) - met <= least) { least = Math.max(all, size) - met; best = i + 1; }
  });
  return best;
}
/** Two texts say the same, whatever their empty lines, whichever signs they say it with, and however far in they set it. */
export function agree(a: Part[], b: Part[]): boolean {
  if (a.length !== b.length || !a.every((p, i) => p.look === b[i].look && p.done === b[i].done && p.mark === b[i].mark && (p.text === b[i].text || (!/^code/.test(p.look) && spelled(p.text) === spelled(b[i].text))))) return false;
  const deep = depths(b);
  return depths(a).every((d, i) => d === deep[i]);
}
/** *This* and _this_ are the same words. */
const spelled = (text: string): string => text.split(/[\t\n]/).map((t) => fromMarkdown(t)).join('\n');
/** How deep each piece stands, by nothing but the text itself. */
function depths(all: Part[]): number[] {
  const out: number[] = [], open: number[] = [];
  for (const p of all) { while (open.length && open.at(-1)! >= p.in + (p.mark ? 0 : 1)) open.pop(); if (!p.mark && !p.in) open.length = 0; out.push(open.length); if (p.mark) open.push(p.in); }
  return out;
}

// taking one back -----------------------------------------------------------------------------------------------------

export interface How {
  names: Names;
  /** The place someone may mean who writes [[this]]. */
  place(name: string): string | null;
  /** The thing that is at an address: taken in before, when it was put into the text; '' when it is only an address. */
  thing(address: string): string;
  /** When it was written. */
  now?: number;
  /** Words that were changed on the page as well, in the same part of the line, are put here: which are the later ones is for others to say. */
  both?: Op[];
  /** The mark of the text it was made of. What is new in it has the same name then wherever it is read, however often it was written in since. */
  mark?: string;
  /** Lines that came of a text since then may be ones that this text goes on with. */
  since?: number;
}
/** What was changed, and the text as it is now: which line each of its pieces is. */
export interface Taken { ops: Op[]; now: Written }
/**
 * The addresses of the things in a piece that is nothing but things: pictures, files that are kept here, or an address by
 * itself. A link with words of one's own is only words.
 */
export function addresses(text: string): string[] {
  const t = text.trim(), out: string[] = [];
  if (/^<?https?:\/\/[^\s<>]+>?$/i.test(t)) return [t.replace(/^<|>$/g, '')];
  const each = /\s*(?:!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]|!\[(?:[^[\]\\]|\\.)*\]\(<?([^()<>\n]+?)>?(?:\s+"[^"]*")?\)|\[(?:[^[\]\\]|\\.)*\]\(<?(?![a-z][\w+.-]*:)([^()<>\n]+?)>?\))\s*/iy;
  for (let m = each.exec(t); m; m = each.exec(t)) { out.push(m[1] ?? m[2] ?? m[3]); if (each.lastIndex === t.length) return out; }
  return [];
}

/** Which piece of what was written each piece of a text is (`from`, -1 for one that is new): the same, the same at another place, or nearly the same between the same neighbours. `steady`: it stands where it stood. */
function matched(was: Written, now: Part[]): { from: number[]; steady: boolean[] } {
  const from = now.map(() => -1), had = new Set<number>(), fixed = now.map(() => false), steady = now.map(() => false), meet = (i: number, j: number): void => { from[j] = i; had.add(i); };
  for (const [i, j] of same(was.parts.map(key), now.map(key))) { meet(i, j); fixed[j] = steady[j] = true; }
  // The same words at another place: it was moved there.
  const free = new Map<string, number[]>();
  was.parts.forEach((p, i) => { if (!had.has(i) && p.text) free.set(key(p), [...free.get(key(p)) ?? [], i]); });
  now.forEach((p, j) => { const i = from[j] < 0 ? free.get(key(p))?.shift() : undefined; if (i !== undefined) meet(i, j); });
  // Nearly the same words between the same neighbours: it was mended.
  const like = (i: number, j: number): number => { const p = was.parts[i], q = now[j]; return kind(p) !== kind(q) ? 0 : p.thing && !kind(p) ? Number((p.look === 'quote') === (q.look === 'quote') && q.text.includes(`](${p.to[0][0]})`)) : p.text && q.text && (q.text.startsWith(p.text) || p.text.startsWith(q.text)) ? .9 : likeness(p.text, q.text); };
  for (let j = 0; j < now.length;) {
    if (fixed[j]) { j++; continue; }
    let end = j;
    while (end < now.length && !fixed[end]) end++;
    const low = j ? from[j - 1] : -1, high = end < now.length ? from[end] : was.parts.length, a: number[] = [], b: number[] = [];
    for (let i = low + 1; i < high; i++) if (!had.has(i)) a.push(i);
    for (let k = j; k < end; k++) if (from[k] < 0) b.push(k);
    if (a.length && b.length) for (const [i, k] of mended(a, b, like)) { meet(i, k); steady[k] = true; }
    j = end;
  }
  return { from, steady };
}
/**
 * What was changed in a text since it was written, as changes to the page. What was done to the page meanwhile stays; of a
 * line that both changed, what each did to another part of it. A line that was taken out of the text is taken off the page
 * only if nobody has changed it there since.
 */
export function taken(m: Model, page: string, was: Written, text: string, how: How): Taken {
  const now = parts(text), at = how.now ?? Date.now(), { from, steady } = matched(was, now), known = new Map(was.parts.flatMap((p) => p.to));
  // One that is not known here yet and says something else now: what it says now is new, and the line comes by itself.
  now.forEach((p, j) => { if (from[j] >= 0 && p.text !== was.parts[from[j]].text && !m.lines.has(was.rows[was.parts[from[j]].row][0])) from[j] = -1; });

  // The pieces as lines again. One piece of a line that now stands by itself elsewhere is a line of its own there.
  interface Now { id: string; row: number; all: number[]; depth: number; up: string; fields: Fields<'line'>; /** It is on the page already; and what it says, when this goes on with it. */ there?: string; more?: string }
  const rows: Now[] = [], by = new Map<number, Now>();
  now.forEach((p, j) => {
    const row = from[j] < 0 ? -1 : was.parts[from[j]].row, last = rows.at(-1), own = row < 0 ? undefined : by.get(row), said = !last || last.all.some((k) => !thingOf(k)) || last.row >= 0 && from.some((i, k) => k > j && i >= 0 && was.parts[i].row === last.row);
    // Words right under a picture, or in the same point as it, are what is said of it.
    if (row < 0 && last && !p.mark && !p.look && (now[last.all[0]].mark || p.in ? under(now[last.all[0]], p) : p.near) && thingOf(last.all.at(-1)!) && !said && !thingOf(j)) { last.all.push(j); return; }
    if (own && own === last && from[j] > from[own.all.at(-1)!] && p.mark === was.parts[from[j]].mark && p.in - now[own.all[0]].in === was.parts[from[j]].in - was.parts[from[own.all[0]]].in) { own.all.push(j); return; }
    const r: Now = { id: '', row: own ? -1 : row, all: [j], depth: 0, up: '', fields: {} };
    rows.push(r);
    if (r.row >= 0) by.set(row, r);
  });
  /** It stands in this point, as far in as what the point says. */
  function under(point: Part, p: Part): boolean { return point.mark && p.in > point.in && p.in < point.in + 4; }
  /** The thing a piece is, if it is one. */
  function thingOf(j: number): string {
    if (from[j] >= 0) return was.parts[from[j]].thing;
    return things(j)[0] ?? '';
  }
  /** The things of a piece that is new: those of the same piece elsewhere in the text, or those at its addresses. */
  function things(j: number): string[] {
    const q = now[j], twin = q.text ? was.parts.find((p) => p.thing && key(p) === key(q) && (p.look === 'quote') === (q.look === 'quote'))?.thing : undefined;
    return twin ? [twin] : kind(q) || q.look === 'quote' ? [] : addresses(q.text).flatMap((x) => { const t = known.get(x)?.slice(2) ?? how.thing(x); return t ? [t] : []; });
  }

  // How deep each stands: by how far in it is set, beside those before it.
  const first = (n: number): Part => now[rows[n].all[0]], old = (n: number): Of | undefined => (rows[n].row < 0 ? undefined : was.parts[from[rows[n].all[0]]]), still = (n: number): boolean => { const o = old(n), p = first(n); return !!o && o.in === p.in && o.mark === p.mark; };
  /** A point that is not set in can be one of the page, or stand under the words before it: what it was, 0 or 1; -1 when that is not known, or it was elsewhere. */
  const top = (n: number, moved = false): number => (first(n).in < 2 && first(n).mark && still(n) && (moved || steady[rows[n].all[0]]) ? was.rows[rows[n].row][1] : -1);
  const deep = (n: number): number => {
    const p = first(n);
    if (!p.mark && !p.in || !top(n)) return 0;
    for (let k = n - 1; k >= 0; k--) {
      const o = first(k), d = p.in - o.in;
      if (d < -1) continue;
      if (d > 1) return rows[k].depth + Number(o.mark || p.mark || d > 3);
      if (o.mark || !p.mark || rows[k].depth) return rows[k].depth;
      // The first point after words is theirs, if those that come after it were.
      for (let i = n; i < rows.length && first(i).mark; i++) if (first(i).in < 2 && top(i) >= 0) return Math.min(1, top(i));
      return Math.min(1, Math.max(0, top(n, true)));
    }
    return 0;
  };
  /** What a piece says, as a line says it. */
  const says = (p: Part, pre = ''): string => (/^code/.test(p.look) ? typed(p.text) : back(pre && p.text.startsWith(pre.trim()) ? p.text.slice(pre.trim().length).trimStart() : p.text, known, how.place));
  // What was written on the page as well, since the text was: the same words are the same line.
  const met = new Set(was.rows.map(([id]) => id)), came = new Map<string, string[]>();
  for (const id of m.pages.get(page) ?? []) if (!met.has(id)) { const l = m.line(id)!, w = l.words ? plainly(l.words) : `${l.things}`; if (w) came.set(w, [...came.get(w) ?? [], id]); }
  const there = (r: Now): string | undefined => (r.row >= 0 || !came.size || r.all.length > 1 || kind(now[r.all[0]]) === 'table' ? undefined : came.get(`${things(r.all[0])}` || says(now[r.all[0]]))?.shift());
  for (const r of rows) r.there = there(r);
  const late = how.since === undefined ? [] : [...came.values()].flat().filter((id) => isBorn(id) && m.lines.get(id)!.made >= how.since!);
  if (late.length) for (const r of rows) {
    const p = now[r.all[0]];
    if (r.row >= 0 || r.there || r.all.length > 1 || kind(p) || things(r.all[0]).length) continue;
    const words = says(p), i = late.findIndex((id) => { const x = m.line(id)!.words; return !!x && (words.startsWith(x) || x.startsWith(words)); });
    if (i < 0) continue;
    if (m.line(r.there = late.splice(i, 1)[0])!.words.length < words.length) r.more = words;
  }
  const open: string[] = [], seed = `${page}\n${how.mark || idOf(was.text)}`, times = new Map<string, number>(), used = new Set(was.rows.map(([id]) => id));
  rows.forEach((r, n) => {
    r.depth = Math.max(0, Math.min(deep(n), (rows[n - 1]?.depth ?? -1) + 1));
    if (r.row >= 0) r.id = was.rows[r.row][0]; else if (r.there) r.id = r.there; else {
      // The same name for it wherever this text is read against that one.
      const k = key(first(n));
      let again = times.get(k) ?? 0, is: Line | undefined;
      do { r.id = bornAs(`${seed}\n${k}\n${again++}`); is = m.lines.get(r.id); } while (used.has(r.id) || (is && (is.page !== page || (is.gone && is.gone < at))));
      times.set(k, again);
      // It was made of this text before: whatever has become of it since.
      if (is) r.there = r.id;
    }
    open.length = r.depth; r.up = open.at(-1) ?? ''; open.push(r.id);
  });

  // What each says now.
  const ops: Op[] = [], wasUp: string[] = [], over: string[] = [];
  for (const [id, depth] of was.rows) { over.length = Math.min(over.length, depth); wasUp.push(over.at(-1) ?? ''); over.push(id); }
  /** What a line said, as it is now. `both`: it was changed on the page too, in the same part of it. */
  const wordsOf = (j: number, words: string): { words: string; both?: boolean } => {
    const o = was.parts[from[j]];
    if (now[j].text === o.text) return { words };
    const there = says(now[j], o.pre), then = /^code/.test(o.look) ? there : says(o, o.pre), here = write(read(sizeless(words)));
    if (/^code/.test(o.look) || here === then || here === there) return { words: resized(words, there) };
    const all = merged(then, here, there);
    return all === null ? { words: resized(words, there), both: true } : { words: resized(words, all) };
  };
  const lookOf = (n: number): string => {
    const p = first(n);
    if (p.look !== 'li' || !rows[n].depth) return p.look === 'table' ? '' : p.look;
    // Lines under others have a sign in the text that they do not have on the page.
    const kin = rows.find((r, k) => k !== n && r.row >= 0 && r.up === rows[n].up && first(k).look === 'li' && still(k)), of = kin ?? rows.find((r) => r.id === rows[n].up)!;
    return (kin || of.depth) && (of.row < 0 ? of.fields.look : m.lines.get(of.id)?.look) === '' ? '' : 'li';
  };
  rows.forEach((r, n) => {
    const p = first(n);
    if (r.there) { if (r.more !== undefined) ops.push(...changed(m, r.id, { words: r.more })); return; }
    if (r.row < 0) {
      const own: string[] = [], words: string[] = [];
      let look = lookOf(n);
      for (const j of r.all) {
        const q = now[j], o = was.parts[from[j]], all = o ? [] : things(j);
        if (o?.thing) own.push(o.thing);
        else if (all.length) own.push(...all);
        else if (o) words.push(wordsOf(j, m.line(was.rows[o.row][0])?.words ?? '').words);
        else if (q.look === 'table') { const id = idOf(`${r.id} table`); ops.push(['thing', id, { kind: 'piece', mime: 'table', words: worded(cells(q.text).map((c) => c.map((x) => back(x, known, how.place)))), made: at }]); own.push(id); }
        else { const dot = !q.look && /^[•◦▪]\s+(?=\S)/.exec(q.text); if (dot) look = 'li'; words.push(says(dot ? { ...q, text: q.text.slice(dot[0].length) } : q)); }
      }
      // A quotation or code that is a thing is that by itself.
      if (own.length && /^(quote|code|table)/.test(look)) look = '';
      r.fields = { page, look, words: words.join('\n'), things: own, ...(p.done ? { done: true } : {}), made: at };
      return;
    }
    const l = m.line(r.id), o = old(n)!, fields: Fields<'line'> = {}, said: string[] = [], out: string[] = [];
    let both = false;
    if (!l) return;
    if ((o.look !== p.look || o.mark !== p.mark || (p.look === 'li' && !l.look && !r.depth && was.rows[r.row][1])) && !(o.thing && kind(o))) { const look = lookOf(n); if (look !== l.look && !(o.thing && look === 'quote')) fields.look = look; }
    if (o.done !== p.done) fields.done = p.done;
    for (const i of was.parts.keys()) {
      const q = was.parts[i];
      if (q.row !== r.row) continue;
      const j = r.all.find((k) => from[k] === i);
      if (q.thing) {
        if (j === undefined) out.push(q.thing);
        else if (now[j].text !== q.text && !kind(q) && q.look !== 'quote') { const more = beyond(now[j].text, q.to[0][0]); if (more) said.push(says({ ...now[j], text: more })); }
        else if (now[j].text !== q.text) { const t = m.things.get(q.thing); if (t) ops.push(['thing', t.id, { words: q.look === 'table' ? cellsBack(t.words, q.text, now[j].text, (x) => back(x, known, how.place)) : q.look === 'quote' ? now[j].text.split('\n').filter((x) => x !== q.text.split('\n').at(-1) || !q.text.endsWith(`](${q.to[0][0]})`)).join('\n') : now[j].text }]); }
      } else if (j === undefined) { if (q.look === 'hr') fields.look = ''; if (l.words) fields.words = ''; } else { const w = wordsOf(j, l.words); if (w.words !== l.words) { fields.words = w.words; both = !!w.both; } }
      if (!q.thing && j !== undefined) said.push(fields.words ?? l.words);
    }
    if (out.length) ops.push(...without(m, r.id, out));
    // Words that were put beside a picture, or right under it.
    const more = r.all.filter((j) => from[j] < 0).map((j) => says(now[j]));
    if (more.length && !l.words && !item(l.look)) fields.look = '';
    if (more.length || said.length > 1) fields.words = [...said, ...more].filter(Boolean).join('\n');
    if (both && how.both && !l.gone) { how.both.push(...changed(m, r.id, { words: fields.words })); delete fields.words; }
    if (Object.keys(fields).length) { ops.push(...changed(m, r.id, fields)); if (l.gone && (fields.words || fields.look !== undefined)) ops.push(['line', r.id, { gone: 0 }]); }
  });

  // Taken out.
  const left = was.rows.map(([id], i) => ({ id, i })).filter(({ i }) => !by.has(i) && was.parts.some((p) => p.row === i));
  if (left.length) {
    const say = (w: Written): Map<string, string> => { const out = new Map<string, string>(); for (const p of w.parts) { const id = w.rows[p.row][0]; out.set(id, `${out.get(id) ?? ''}\n${key(p)}`); } return out; }, then = say(was), here = say(written(m, page, how.names));
    for (const { id } of left) if (here.has(id) && here.get(id) === then.get(id)) ops.push(['line', id, { gone: at }]);
  }

  // Where each stands: only what is new or was moved gets another place.
  const stays = new Set<number>(), kin = new Map<string, number[]>(), alive = (id: string): boolean => { const l = m.lines.get(id); return !!l && !l.gone && l.page === page; };
  rows.forEach((r, n) => { if (r.row >= 0 && wasUp[r.row] === r.up) kin.set(r.up, [...kin.get(r.up) ?? [], n]); });
  for (const all of kin.values()) for (const k of rising(all.map((n) => rows[n].row))) stays.add(all[k]);
  const lists = new Map<string, { id: string; pos: string }[]>(), last = new Map<string, string>(), stir = new Set(rows.flatMap((r, n) => (stays.has(n) ? [] : [r.up])));
  for (const id of m.pages.get(page) ?? []) { const l = m.lines.get(id)!; lists.set(l.up, [...lists.get(l.up) ?? [], { id, pos: l.pos }]); }
  for (const all of lists.values()) all.sort((x, y) => (x.pos < y.pos ? -1 : x.pos > y.pos ? 1 : x.id < y.id ? -1 : 1));
  rows.forEach((r, n) => {
    const own = m.lines.get(r.id);
    if (r.there) { if (alive(r.id)) last.set(own!.up, r.id); return; }
    if (r.row >= 0 && !alive(r.id) && !ops.some((o) => o[1] === r.id && (o[2] as Fields<'line'>).gone === 0)) return;
    if (stays.has(n) && (own!.up === r.up || !stir.has(r.up))) { last.set(r.up, r.id); return; }
    if (own) { const l = lists.get(own.up), k = l?.findIndex((x) => x.id === r.id) ?? -1; if (k >= 0) l!.splice(k, 1); }
    const all = lists.get(r.up) ?? [], k = last.has(r.up) ? all.findIndex((x) => x.id === last.get(r.up)) + 1 : 0, low = all[k - 1]?.pos ?? null, pos = between(low, all.slice(k).find((x) => low === null || x.pos > low)?.pos ?? null);
    all.splice(k, 0, { id: r.id, pos });
    lists.set(r.up, all); last.set(r.up, r.id);
    ops.push(['line', r.id, { ...(r.row < 0 ? r.fields : {}), up: r.up, pos }]);
  });
  const row = now.map(() => 0);
  rows.forEach((r, n) => { for (const j of r.all) row[j] = n; });
  return { ops, now: { text, rows: rows.map((r) => [r.id, r.depth]), parts: now.map((p, j) => { const o = was.parts[from[j]], thing = o ? o.thing : things(j)[0] ?? ''; return { ...p, row: row[j], thing, to: o?.to ?? (thing ? addresses(p.text).slice(0, 1).map((a) => [a, `t:${thing}`] as [string, string]) : []), ...(o?.pre ? { pre: o.pre } : {}) }; }) } };
}
/** A line that was made of a text has a letter more in its name than one that was typed: so that it is known for one everywhere. */
export const bornAs = (seed: string): string => `${idOf(seed)}t`;
export const isBorn = (id: string): boolean => id.length === 11 && id.endsWith('t');

/**
 * What two did to the same words, each in another part of them; null when it was the same part. What both put in at one place
 * is both there. `wins`: where it was the same part, it is as it is there, and only there: never null then.
 */
export function merged(was: string, here: string, there: string, wins = false): string | null {
  const words = (s: string): string[] => s.split(/(\s+)/), fits = (s: string | null): boolean => s !== null && write(read(s)) === s, all = mergedBy(was, here, there, wins, (s) => words(s).flatMap((w) => (w.trim() ? /^([([{"'“‘*_~=`]*)(.*?)([)\]}"'”’*_~=`.,;:!?…]*)$/s.exec(w)!.slice(1).filter(Boolean) : [w])));
  // A sign beside a word is not the word: but signs that two put in must still belong together.
  if (fits(all)) return all;
  const plainly = mergedBy(was, here, there, wins, words);
  return wins && !fits(plainly) ? there : plainly;
}
function mergedBy(was: string, here: string, there: string, wins: boolean, words: (s: string) => string[]): string | null {
  const a = words(was), b = words(here), c = words(there), inB = new Map(same(a, b)), inC = new Map(same(a, c));
  let out = '', i = 0, j = 0, k = 0;
  for (let n = 0; n <= a.length; n++) {
    const q = n < a.length ? inB.get(n) : b.length, r = n < a.length ? inC.get(n) : c.length;
    if (q === undefined || r === undefined) continue;
    const s = a.slice(i, n), t = b.slice(j, q), u = c.slice(k, r), part = bothOf(s, t, u) ?? (wins ? u.join('') : null);
    if (part === null) return null;
    out += part + (a[n] ?? '');
    i = n + 1; j = q + 1; k = r + 1;
  }
  return out;
}

/** The same for words that nobody left as they were; null when each put others there. */
function bothOf(was: string[], here: string[], there: string[]): string | null {
  const [s, t, u] = [was, here, there].map((x) => x.join(''));
  if (t === s || t === u) return u;
  if (u === s) return t;
  if (!s.trim()) return t.startsWith(u) ? t : u.startsWith(t) ? u : t + u;
  // One put more before or after them, the other put something else there: both can be.
  for (const [more, other] of [[there, t], [here, u]] as const) {
    if (was.every((w, i) => more[i] === w)) return other + more.slice(was.length).join('');
    if (was.every((w, i) => more[more.length - was.length + i] === w)) return more.slice(0, -was.length).join('') + other;
  }
  return null;
}

/** What else a piece says than the thing at this address. */
const beyond = (text: string, address: string): string => { const end = text.indexOf(`](${address})`), start = end < 0 ? -1 : /!?\[(?:[^[\]\\]|\\.)*$/.exec(text.slice(0, end))?.index ?? -1; return start < 0 ? '' : `${text.slice(0, start)} ${text.slice(end + address.length + 3)}`.replace(/^[\s:–—-]+/, '').trim(); };
/** What is larger or smaller stays so, for as long as it is still said. */
function resized(was: string, now: string): string {
  if (!was.includes('{')) return now;
  let runs = read(now);
  for (const r of read(was)) {
    if (!r.z || r.to || !r.text.trim()) continue;
    const at = runs.findIndex((x) => !x.to && !x.z && x.text.includes(r.text));
    if (at < 0) continue;
    const x = runs[at], i = x.text.indexOf(r.text);
    runs = runs.toSpliced(at, 1, { ...x, text: x.text.slice(0, i) }, { ...x, text: r.text, z: r.z }, { ...x, text: x.text.slice(i + r.text.length) });
  }
  return write(runs);
}
/** A table as it is now: what is worked out stays worked out, in every cell that was left as it was. */
export function cellsBack(words: string, was: string, now: string, say: (text: string) => string): string {
  const own = cells(words), a = cells(was), b = cells(now), row = (r: string[]): string => r.join('\t'), wide = a[0].length === b[0].length, met = new Map(same(a.map(row), b.map(row)).map(([i, j]) => [j, i]));
  // A row between the same two is the same row, with other cells in it.
  for (let j = 0; j < b.length; j++) if (!met.has(j)) { const i = j ? (met.get(j - 1) ?? -2) + 1 : 0; if (i >= 0 && i < a.length && ![...met.values()].includes(i) && a[i].some((c, k) => c && c === b[j][k])) met.set(j, i); }
  return worded(b.map((r, j) => r.map((c, k) => { const i = met.get(j) ?? -1; return i >= 0 && wide && a[i][k] === c ? own[i]?.[k] ?? c : say(c); })));
}
