// Outlines as several apps share them, each in a file of its own that it writes whole while it only reads the others'. An
// outline there is made of blocks, and every field of a block comes with the time it was given and by whom: so whatever
// order the files are read in, the later change to a field wins, and all come to the same outline. Here is what such a file
// may say, how the words of a block are written, and in which order blocks are read.
//
// A block stands under another by naming it. What a heading is about stands under the heading, unlike here, where it
// follows it: agree.ts and shared.ts see to that.
import { hubAt, hubTo, isDay, isStamp, squash, stampTime } from './bits.ts';
import { madeIn, madeOf, meet, type MadeOf, type Reg } from './met.ts';
import { asWords, cellsIn, codeIn, fenced, markdownOf, runsOf, tabled } from './signs.ts';
import { markdown, plain, read, write, type Run } from './words.ts';

/** What a field says, and since when. */
export type { Reg } from './met.ts';
export interface Pic { path: string; alt?: string; w?: number; h?: number }
/** Something brought in: a note or a clip of the hub's, one of its files, an address, what an application asks. */
export interface Emb { kind: string; [field: string]: unknown }
/** `kind`: h a heading, p words, li a point, q a quotation, e something brought in, pic pictures. `look`: ol a point with a number. `of`: what the words were made of (met.ts). `gone`: taken out. `drop`: not shown for as long as nothing is written there. */
export interface Block { id: string; parent?: Reg<string>; pos?: Reg<string>; kind?: Reg<string>; look?: Reg<string>; text?: Reg<string>; of?: Reg<MadeOf>; emb?: Reg<Emb | null>; pics?: Reg<Pic[]>; gone?: Reg<boolean>; drop?: Reg<boolean | string> }
export interface Piece { id: string; made: number; f: { title?: Reg<string>; state?: Reg<string>; outline?: Reg<boolean> }; b: Map<string, Block> }
export type Field = Exclude<keyof Block, 'id'>;

export const FORMAT = 'outlines/1';
/** What the hub takes: so many outlines, so many blocks in each, so long a text, so many pictures in one; and so large a file. */
export const MOST = { pieces: 2000, blocks: 20_000, text: 100_000, title: 300, emb: 4000, pics: 24, alt: 300, bytes: 20 << 20 };
/** A change from so far ahead waits until its time has come: it would win over every other until then. */
const AHEAD = 5 * 60_000;

// what a file says ------------------------------------------------------------------------------------------------------

const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v), bag = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
// Any program on the computer could have written there. What a field says is kept as it was said, or not at all.
const FIELDS: Record<Exclude<Field, 'of'>, (v: unknown) => boolean> = {
  parent: (v) => v === '' || isId(v), pos: (v) => typeof v === 'string' && /^[0-9a-z]{1,400}$/.test(v), kind: (v) => typeof v === 'string' && /^(h|p|li|q|e|pic)$/.test(v), look: (v) => v === '' || v === 'ol',
  text: (v) => typeof v === 'string' && v.length <= MOST.text, emb: (v) => v === null || (bag(v) && typeof v.kind === 'string' && JSON.stringify(v).length < 1 << 19),
  pics: (v) => Array.isArray(v) && v.length <= MOST.pics && v.every((x) => bag(x) && typeof x.path === 'string' && x.path.length <= 1000 && (x.alt === undefined || typeof x.alt === 'string')), gone: (v) => typeof v === 'boolean', drop: (v) => typeof v === 'boolean' || isId(v),
};
export const NAMES = Object.keys(FIELDS) as Exclude<Field, 'of'>[];
/** What another app says of itself that it can read, beside what all can: numbers (`look`), what words were made of (`of`), and all signs among words and for whole lines (`signs`). */
export const KNOWS = ['look', 'of', 'signs'];
const PLACE: Record<string, (v: unknown) => boolean> = { title: (v) => typeof v === 'string' && v.length <= MOST.title, state: (v) => /^(draft|published|gone)$/.test(String(v)), outline: (v) => typeof v === 'boolean' };

/** A file of outlines. `held`: blocks of which it is only said where they stand, because they name something that is locked. `wait`: how long until a change in it that is dated later than now. `knows`: whoever writes it can read all that ours says. */
export interface Pieces { name: string; at: number; all: Map<string, Piece>; held: Set<string>; wait: number; knows: boolean }
/** Null for what is no such file, or only a part of one. */
export function piecesIn(text: string, now = Date.now()): Pieces | null {
  let all: unknown;
  try { all = JSON.parse(text); } catch { return null; }
  if (!bag(all) || all.format !== FORMAT) return null;
  const out: Pieces = { name: String(all.name ?? all.app ?? '').replace(/[\0-\x1f\x7f]+/g, ' ').trim().slice(0, 80) || 'Another app', at: Date.parse(String(all.at)) || 0, all: new Map(), held: new Set(Array.isArray(all.withheld) ? all.withheld.filter(isId) : []), wait: Infinity, knows: Array.isArray(all.knows) && KNOWS.every((k) => (all as { knows: unknown[] }).knows.includes(k)) };
  const reg = (v: unknown, fits: (v: unknown) => boolean): Reg | undefined => {
    if (!Array.isArray(v) || v.length !== 2 || !isStamp(v[1]) || !fits(v[0])) return undefined;
    const early = stampTime(v[1]) - now - AHEAD;
    if (early > 0) { out.wait = Math.min(out.wait, early); return undefined; }
    return [v[0], v[1]];
  };
  for (const [id, p] of Object.entries(bag(all.pieces) ? all.pieces : {}).slice(0, MOST.pieces)) {
    // One that has no such name here (ours have 8 to 36 letters) could not be a page.
    if (!bag(p) || p.id !== id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) continue;
    const piece: Piece = { id, made: typeof p.made === 'number' && p.made > 0 ? p.made : 0, f: {}, b: new Map() }, f = bag(p.f) ? p.f : {};
    for (const k in PLACE) { const r = reg(f[k], PLACE[k]); if (r) (piece.f as Record<string, Reg>)[k] = r; }
    for (const [name, b] of Object.entries(bag(p.b) ? p.b : {}).slice(0, MOST.blocks)) {
      if (!isId(name) || !bag(b)) continue;
      const block: Block = { id: name };
      for (const k of NAMES) { const r = reg(b[k], FIELDS[k]); if (r) (block as unknown as Record<string, Reg>)[k] = r; }
      const of = block.text && Array.isArray(b.of) && b.of[1] === block.text[1] ? madeIn(b.of[0]) : null;
      if (of) block.of = [of, block.text![1]];
      piece.b.set(name, block);
    }
    out.all.set(id, piece);
  }
  return out;
}
/** Whether it is an outline that is there: one that was taken away, or made something else, is only said to be so. */
export const isOn = (p: Piece): boolean => p.f.state?.[0] !== 'gone' && p.f.outline?.[0] !== false;
/** A block as it is written, always in the same order: two programs that know the same write the same. `held`: only where it stands is said. `knows`: also what an older app has no word for. */
export function blockText(b: Block, held = false, knows = false): string { const { id, parent, pos, kind, look, text, of, emb, pics, gone } = b; return JSON.stringify(gone?.[0] || held ? { id, parent, pos, kind, gone } : { id, parent, pos, kind, ...(knows ? { look, text, of } : { text }), emb, pics, gone }); }

/** Of two that were said at the very same time, the one that says more, then the one that sorts later: whoever compares them comes to the same. */
const weight = (v: unknown): number => (!bag(v) ? 0 : v.kind === 'application' ? (v.stale ? 2 : 1) : v.kind === 'file' || v.kind === 'link' ? 1 : 0);
const wins = (a: Reg, b: Reg | undefined): boolean => !b || a[1] > b[1] || (a[1] === b[1] && (weight(a[0]) - weight(b[0]) || (JSON.stringify(a[0]) > JSON.stringify(b[0]) ? 1 : -1)) > 0);
/** Two changes to a block's words as one, and what those were made of. Null when that is what is known already. */
function said(had: Block, b: Block): Pick<Block, 'text' | 'of'> | null {
  if (!b.text || (had.text?.[1] === b.text[1] && had.text[0] === b.text[0] && !b.of)) return null;
  const now = meet(had, b, (x, y) => (wins(y, x) ? y : x)), as = (x: Pick<Block, 'text' | 'of'>): string => JSON.stringify([x.text, madeOf(x)]);
  return now.text && as(now) !== as(had) ? { text: now.text, of: now.of } : null;
}
/** What another file says of an outline, brought into what is known of it. Whether anything of it was new: 1 for what is said, 2 for where something stands, or as what. With `both`, words that were changed apart are put together, and the blocks as they were until then are kept there; without it the later ones count. */
export function into(p: Piece, from: Piece, both?: Map<string, Block>): 0 | 1 | 2 {
  let any: 0 | 1 | 2 = 0;
  const f = p.f as Record<string, Reg>, g = from.f as Record<string, Reg>;
  for (const k in g) if (wins(g[k], f[k])) { f[k] = g[k]; any ||= 1; }
  if (from.made && (!p.made || from.made < p.made)) p.made = from.made;
  for (const [id, b] of from.b) {
    const had = p.b.get(id) as unknown as Record<string, Reg> | undefined, y = b as unknown as Record<string, Reg>, won = had ? NAMES.filter((k) => y[k] && !(both && k === 'text') && wins(y[k], had[k])) : [], words = had && both ? said(p.b.get(id)!, b) : null;
    // One that says something else is another block: whoever kept what it was knows by that.
    if (both && (!had || words) && !both.has(id)) both.set(id, p.b.get(id) ?? { id });
    if (!had) p.b.set(id, b); else if (won.length || words) p.b.set(id, { ...had, ...Object.fromEntries(won.map((k) => [k, y[k]])), ...(won.includes('text') ? { of: y.of } : {}), ...words } as unknown as Block); else continue;
    any = !had || won.some((k) => k === 'parent' || k === 'pos' || k === 'kind' || k === 'gone') ? 2 : any || 1;
  }
  return any;
}

// how it is read --------------------------------------------------------------------------------------------------------

export const kindOf = (b: Block): string => b.kind?.[0] ?? 'p';
/** A block where it is read: under which, and how deep. */
export interface Stood { b: Block; up: string; depth: number }

/** The blocks that are shown, in the order they are read. One whose own is taken out stands at the top, and so does one that would be under itself. */
export function tree(p: Piece): Stood[] {
  const all = laidOut([...p.b.values()].filter((b) => !b.gone?.[0]));
  if (!all.some(({ b }) => b.drop?.[0])) return all;
  // Not shown for as long as nothing is written there: a question, for as long as nothing is written under it.
  const asks = ({ b }: Stood): boolean => kindOf(b) === 'e' && b.emb?.[0]?.kind === 'application', says = ({ b }: Stood): boolean => kindOf(b) === 'e' || !!b.pics?.[0].length || !!b.text?.[0].trim(), out = new Set<Block>();
  all.forEach((x, i) => {
    if (!x.b.drop?.[0]) return;
    let shown = !asks(x) && says(x);
    if (asks(x)) for (let j = i + 1; j < all.length && !shown && (all[j].depth > x.depth || (all[j].depth === x.depth && !asks(all[j]) && kindOf(all[j].b) !== 'h')); j++) shown = says(all[j]);
    if (!shown) out.add(x.b);
  });
  return laidOut(all.flatMap(({ b }) => (out.has(b) ? [] : [b])));
}
function laidOut(blocks: Block[]): Stood[] {
  const by = new Map(blocks.map((b) => [b.id, b])), under = new Map<string, Block[]>(), out: Stood[] = [], up = (b: Block): string => (by.has(b.parent?.[0] ?? '') ? b.parent![0] : '');
  // Whether one comes to the top from there: each is asked once.
  const ends = new Map([['', true]]);
  for (const b of blocks) {
    const way = new Set<string>();
    let at = b.id;
    while (!ends.has(at) && !way.has(at)) { way.add(at); at = up(by.get(at)!); }
    const well = ends.get(at) ?? false;
    for (const id of way) ends.set(id, well);
  }
  for (const b of blocks) { const to = ends.get(b.id) ? up(b) : '', kin = under.get(to); if (kin) kin.push(b); else under.set(to, [b]); }
  for (const kin of under.values()) kin.sort((a, b) => { const x = a.pos?.[0] ?? 'i', y = b.pos?.[0] ?? 'i'; return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1; });
  const go = (id: string, depth: number): void => { for (const b of under.get(id) ?? []) { out.push({ b, up: id, depth }); if (depth < 200) go(b.id, depth + 1); } };
  go('', 0);
  return out;
}

// the words of a block --------------------------------------------------------------------------------------------------

/** A word's sign is told from a sign by a backslash; an underline only where one could begin or end something. */
const escaped = (s: string): string => s.replace(/[\\*`[\]~]/g, '\\$&').replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_');
const LINK = /^(?:https?:|mailto:|ann:|[^:]*$)/i;
/** An address as it can stand in a text: no space in it, and nothing that would end it. */
export const safely = (u: string): string => u.replace(/[\s()<>\\"]/g, (c) => (c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c)));
/** A file of the workspace, by where it is in it: there it is an address without anything before it, and it opens as a whole. */
export const pathTo = (path: string): string => path.split('/').map((x) => encodeURIComponent(x).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))).join('/');
/** And back: '' for what is no such address. */
export const pathOf = (href: string): string => { if (/^(?:#|[^#/]*:)/.test(href)) return ''; try { return href.replace(/[#?].*$/s, '').replace(/^(?:\.{1,2}\/)+/, '').split('/').map(decodeURIComponent).join('/'); } catch { return ''; } };
/** Which files a text leads to, in whatever way that is written. */
export const pathsIn = (text: string): string[] => (text.includes('](') ? [...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]), ...(/\]\(\s*</.test(text) ? runsOf(text).flatMap((r) => r.href ?? []) : [])].map(pathOf).filter(Boolean) : []);
/** An outline, or a line in one, as an address among words; and which one such an address is of. */
export const pieceTo = (id: string, line = ''): string => `#writing=${id}${line && `&line=${line}`}`;
export function pieceAt(href: string): { id: string; line: string } | null { const m = /^#writing=([A-Za-z0-9_-]{1,40})(?:&line=([A-Za-z0-9_-]{1,40}))?$/.exec(href); return m && { id: m[1], line: m[2] ?? '' }; }

/** What a place is called that words name, and where that leads there. */
export type Named = (to: string) => { name: string; href?: string };

/**
 * Our words as a block has them: bold, italic, struck, code and links. What there is no sign for there (how large, marked)
 * is left out, and places are called by their names. `of`: what a place is called, and where that leads.
 */
export function told(words: string, of: Named = () => ({ name: '' })): string {
  const runs = read(words.replace(/\u00a0/g, ' ').replace(/\u200b/g, '')).flatMap((r): (Omit<Run, 'to'>)[] => {
    const to = r.to ? of(r.to) : null, own = r.href ? hubAt(r.href) : null, href = to ? to.href && safely(to.href) : own ? pathTo(own.path) : r.href && LINK.test(r.href) ? safely(r.href) : undefined, look = { ...(r.b ? { b: true } : r.i ? { i: true } : {}), ...(r.s ? { s: true } : {}) };
    const text = to ? to.name : r.text;
    if (!text) return [];
    // An address of a link's words ends with the first bracket.
    if (href) return [{ ...look, text: text.replace(/[[\]]/g, (c) => (c === '[' ? '(' : ')')).replace(/\n+/g, ' '), href }];
    return r.c && !to ? text.split(/(\n+|`+)/).filter(Boolean).map((t) => (/^[\n`]/.test(t) ? { ...look, text: t } : { ...look, text: t, c: true })) : [{ ...look, text }];
  });
  // Two lines that lead to the same address are two links: the words of one cannot go on in another line.
  // Code is what stands between its two signs there, spaces and all.
  const put = (l: Run[]): string => markdown(joined(l).map((r, i, all): Run & { raw?: string; after?: string } => (r.c ? { ...r, raw: `\`${r.text}\`` } : r.text.includes('\n') && !r.text.trim() && all[i - 1]?.href && all[i - 1].href === all[i + 1]?.href ? { text: '', after: r.text } : r)), escaped);
  const all = runs.map((r) => r.text).join(''), says = squash(all), bare = (is: (r: Run) => boolean): Run[] => runs.map((r) => (is(r) ? { text: r.text, ...(r.href ? { href: r.href } : {}) } : r));
  // A sign that would be read as another one there is worth less than the words: a star in italics ends them. First those go, then all.
  for (const way of [() => runs, () => bare((r) => !!r.i && /[*_]/.test(r.text)), () => bare((r) => /[*_~`]/.test(r.text)), () => bare(() => true)]) { const out = put(way()); if (squash(plain(heard(out))) === says) return out; }
  return escaped(all);
}

const MARKS: [sign: string, key: 'b' | 'i' | 's', opens: RegExp, ends: RegExp][] = [
  ['**', 'b', /\*\*(?=\S)/y, /\S\*\*/g], ['__', 'b', /__(?=\S)/y, /\S__/g], ['*', 'i', /\*(?=[^\s*])/y, /[^\s*]\*/g], ['_', 'i', /(?<![\p{L}\p{N}])_(?=\S)/uy, /\S_(?![\p{L}\p{N}])/gu], ['~~', 's', /~~(?=\S)/y, /\S~~/g],
];
const CODE = /`([^`\n]+)`/y, LINKED = /\[([^\]\n]+)\]\(([^)\s]+)\)/y;
/** The words of a block as ours. */
export function heard(text: string): string {
  const out: Run[] = [];
  hear(text.replace(/\u00a0/g, ' ').replace(/\u200b/g, ''), {}, out);
  return write(joined(out));
}
/** The same words with each sign once: two bold words are bold from the first to the second, as they are told. */
export const whole = (words: string): string => write(joined(read(words)));
function joined(runs: Run[]): Run[] {
  const like = (a: Run, b: Run): boolean => !a.to && !b.to && !a.c && !b.c && (['b', 'i', 's', 'm', 'z', 'href'] as const).every((k) => (a[k] || undefined) === (b[k] || undefined)), out: Run[] = [];
  runs.forEach((r, i) => {
    const before = out.at(-1), next = runs[i + 1], x = before && next && !r.text.trim() && !r.to && like(before, next) && !(before.href && r.text.includes('\n')) ? { ...before, text: r.text } : r;
    if (before && like(before, x)) out[out.length - 1] = { ...before, text: before.text + x.text }; else out.push(x);
  });
  return out;
}
function hear(s: string, look: Omit<Run, 'text' | 'to'>, out: Run[]): void {
  // A sign that nothing closes from here on is one no more.
  const open = new Set<string>();
  let text = '', i = 0;
  const flush = (): void => { if (text) out.push({ text, ...look }); text = ''; }, at = (r: RegExp): RegExpExecArray | null => { r.lastIndex = i; return r.exec(s); };
  next: while (i < s.length) {
    const c = s[i];
    if (c === '\\' && /[\\*_`[\]~]/.test(s[i + 1] ?? '')) { text += s[i + 1]; i += 2; continue; }
    if (!/[*_~`[]/.test(c)) { text += c; i++; continue; }
    for (const [sign, key, opens, ends] of MARKS) {
      if (c !== sign[0] || open.has(sign) || !at(opens)) continue;
      ends.lastIndex = i + sign.length;
      const end = ends.exec(s);
      if (!end) { open.add(sign); continue; }
      const last = end.index + end[0].length - sign.length;
      flush(); hear(s.slice(i + sign.length, last), { ...look, [key]: true }, out);
      i = last + sign.length;
      continue next;
    }
    const code = c === '`' ? at(CODE) : null, link = c === '[' && !look.href ? at(LINKED) : null;
    if (code) { flush(); out.push({ text: code[1], ...look, c: true }); i += code[0].length; continue; }
    if (link && LINK.test(link[2])) { const path = pathOf(link[2]), href = path ? hubTo(path) : link[2][0] === '#' ? '' : link[2]; flush(); hear(link[1], href ? { ...look, href } : look, out); i += link[0].length; continue; }
    text += c; i++;
  }
  flush();
}

// the same for an app that reads all signs ------------------------------------------------------------------------------

/** One of our places as an address of a link, where the words are others than its name. */
const PLACED = /^[lnd]:[A-Za-z0-9_-]+$/;
/** Our words with all their signs. Only how large some of them are has none: that stays here. */
export function toldAll(words: string, of: Named = () => ({ name: '' })): string {
  return markdownOf(read(words).flatMap((r): Run[] => {
    const to = r.to ? of(r.to) : null, own = r.href ? hubAt(r.href) : null, href = to ? to.href : own ? pathTo(own.path) : r.href && PLACED.test(r.href) ? of(r.href).href : r.href, text = to ? to.name : r.text;
    return text ? [{ text, ...(r.b ? { b: true } : {}), ...(r.i ? { i: true } : {}), ...(r.s ? { s: true } : {}), ...(r.m ? { m: true } : {}), ...(r.c && !to ? { c: true } : {}), ...(href ? { href } : {}) }] : [];
  }));
}
/** And back. `place`: which place of ours an address of an outline there is, '' for none; `name`: what that is called there, so that words which say just this are its name. */
export function heardAll(text: string, place: (id: string, line: string) => string = (id) => `${isDay(id) ? 'd' : 'l'}:${id}`, name: (to: string) => string = () => ''): string {
  const runs = runsOf(text);
  return write(runs.map((r, i): Run => {
    if (!r.href) return r;
    const { href, ...as } = r, at = pieceAt(href), to = at ? place(at.id, at.line) : '';
    if (to && !r.c && runs[i - 1]?.href !== href && runs[i + 1]?.href !== href && squash(r.text) === squash(name(to))) return { ...as, text: '', to };
    const path = at ? '' : pathOf(href), leads = at ? to : path ? hubTo(path) : href[0] === '#' ? '' : href;
    return leads ? { ...as, href: leads } : as;
  }));
}

/** What a paragraph is by its words: a line across, code and what it is written in, a table. Null when it is words. */
export type Whole = { is: 'rule' } | { is: 'code'; code: string; lang: string } | { is: 'table'; rows: string[][] };
export function wholly(text: string): Whole | null {
  if (text.trim() === '---') return { is: 'rule' };
  const code = codeIn(text), rows = code ? null : cellsIn(text);
  return code ? { is: 'code', ...code } : rows && { is: 'table', rows };
}
/** The other way round: `words` are such that they are words there, whatever they look like. */
export { asWords, fenced, tabled };
