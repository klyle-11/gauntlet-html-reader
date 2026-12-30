// What comes in. Text as it was typed, Markdown, a web page, rich text from Word, Pages, TextEdit or Mail: whatever it was
// written in, it becomes the same few kinds of line, with its headings, lists, quotations, code, tables, pictures, links
// and marks. The window and the app read it with this same code, so what is pasted, dropped or sent comes out the same.
import { mdToHtml } from './md.ts';
import { EMPTY, rank, type Thing } from './model.ts';
import { leaving, toHtml } from './out.ts';
import { fromMarkdown, plain, read, typed, write, type Run } from './words.ts';

/** A line that came in, before it has a place. */
export interface Piece {
  /** The line it was, when it is one of ours already. */
  id?: string;
  words: string; look: string; depth: number; done?: boolean; things?: string[];
  /** The number of a counted point that does not go on from 1: said only of a passage (passage.ts), whose points keep the numbers they had. */
  n?: number;
  /** How many times as large as the rest, all of it. */
  size?: number;
  /** Addresses of its pictures, or the pictures themselves (data:). */
  pictures?: string[];
  /** Rows of cells. */
  table?: string[][];
  /** The name of the whole, where it says so. */
  title?: boolean;
}

/** Whatever came, by the best of what it came as. */
export function pieces({ html = '', rtf = '', text = '', md = '' }: { html?: string; rtf?: string; text?: string; md?: string }): Piece[] {
  if (md) return fromMd(md);
  // Word gives both; only its rich text has the pictures in it.
  if (/^\s*\{\\rtf/.test(rtf) && (!html || /\\pict\b/.test(rtf))) return fromRtf(rtf);
  if (/<(p|li|h[1-6]|br|div|pre|table|blockquote|tr)[\s>/]/i.test(html)) { const got = fromHtml(html); if (got.length) return got; }
  if (/^\s*\{\\rtf1/.test(text)) return fromRtf(text);
  return fromText(text);
}

// HTML ----------------------------------------------------------------------------------------------------------------

export interface El { tag: string; at: Record<string, string>; kids: (El | string)[] }
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/, RAW = /^(script|style|title|textarea|noscript|iframe|svg|math|template|head|object|select)$/;
const BLOCK = /^(address|article|aside|blockquote|body|center|dd|details|dialog|div|dl|dt|fieldset|figure|footer|form|h[1-6]|header|hr|html|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)$/;
const ENDS: Record<string, [string, string]> = { li: ['li', 'ul ol'], dt: ['dt dd', 'dl'], dd: ['dt dd', 'dl'], tr: ['tr', 'table'], td: ['td th', 'tr table'], th: ['td th', 'tr table'] };

/** The tree of a page, however badly it was written. Never looks at the same letter twice, so nothing odd can hang it. */
export function tree(html: string, xml = false): El {
  const root: El = { tag: '', at: {}, kids: [] }, open = [root];
  let i = 0;
  const say = (s: string): void => { if (s) open.at(-1)!.kids.push(entities(s)); };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { say(html.slice(i)); break; }
    if (lt > i) say(html.slice(i, lt));
    i = lt;
    if (html.startsWith('<!--', i)) { const end = html.indexOf('-->', i + 4); i = end < 0 ? html.length : end + 3; continue; }
    if (html[i + 1] === '!' || html[i + 1] === '?') { const end = html.indexOf('>', i); i = end < 0 ? html.length : end + 1; continue; }
    const name = /^<(\/?)([A-Za-z][\w:.-]*)/.exec(html.slice(i, i + 80));
    if (!name) { say('<'); i++; continue; }
    // The end of the tag, past the values in quotes.
    let at = i + name[0].length, quote = '';
    for (; at < html.length; at++) { const c = html[at]; if (quote) { if (c === quote) quote = ''; } else if ((c === '"' || c === "'") && html[at - 1] === '=') quote = c; else if (c === '>') break; }
    if (at >= html.length) { say(html.slice(i)); break; }
    const inner = html.slice(i + name[0].length, at), tag = xml ? name[2] : name[2].toLowerCase();
    i = at + 1;
    if (name[1]) {
      let k = open.length - 1;
      while (k > 0 && open[k].tag !== tag) k--;
      if (k > 0) open.length = k;
      continue;
    }
    const e: El = { tag, at: attributes(inner, xml), kids: [] };
    if (!xml) {
      if (RAW.test(tag) && !inner.endsWith('/')) { const end = html.toLowerCase().indexOf(`</${tag}`, i); if (tag !== 'head') { i = end < 0 ? html.length : end; continue; } }
      const [closes, within] = ENDS[tag] ?? ['', ''];
      if (closes) { let k = open.length - 1; while (k > 0 && !within.split(' ').includes(open[k].tag) && !closes.split(' ').includes(open[k].tag)) k--; if (k > 0 && closes.split(' ').includes(open[k].tag)) open.length = k; }
      if (BLOCK.test(tag)) { let k = open.length - 1; while (k > 0 && open[k].tag !== 'p' && !BLOCK.test(open[k].tag)) k--; if (k > 0 && open[k].tag === 'p') open.length = k; }
    }
    open.at(-1)!.kids.push(e);
    if (!(xml ? inner.endsWith('/') : VOID.test(tag)) && open.length < 300) open.push(e);
  }
  return root;
}
function attributes(s: string, xml: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) out[xml ? m[1] : m[1].toLowerCase()] ??= entities(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', bull: '•', middot: '·', sect: '§', para: '¶', dagger: '†', Dagger: '‡', deg: '°', plusmn: '±', times: '×', divide: '÷', minus: '−', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', euro: '€', pound: '£', yen: '¥', cent: '¢', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', hArr: '⇔', infin: '∞', ne: '≠', le: '≤', ge: '≥', asymp: '≈', equiv: '≡', sum: '∑', prod: '∏', radic: '√', part: '∂', int: '∫', isin: '∈', notin: '∉', sub: '⊂', sube: '⊆', cap: '∩', cup: '∪', empty: '∅', forall: '∀', exist: '∃', and: '∧', or: '∨', not: '¬', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '', zwj: '\u200d', agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç', egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø', ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', szlig: 'ß', Eacute: 'É', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü' };
const entities = (s: string): string => (s.includes('&') ? s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,8}));?/gi, (all, dec, hex, name) => { if (name) return NAMED[name] ?? all; const n = dec ? Number(dec) : parseInt(hex, 16); return n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : ''; }) : s);

const BREAK = '\u000b';        // a line broken within a paragraph
/** Runs with their spaces as they are read, not as they were typed in the file. */
function neat(runs: Run[], keep = false): Run[] {
  const all = runs.map((r) => ({ ...r, text: keep ? r.text : r.text.replace(/[^\S\u000b]+/g, ' ') }));
  for (let i = 1; i < all.length; i++) if (!keep && / $|\u000b$/.test(all[i - 1].text) && !all[i - 1].to) all[i].text = all[i].text.replace(/^ /, '');
  while (all.length && !all[0].to && !(all[0].text = all[0].text.replace(/^[ \u000b\t\n]+/, ''))) all.shift();
  while (all.length && !all.at(-1)!.to && !(all.at(-1)!.text = all.at(-1)!.text.replace(/[ \u000b\t\n]+$/, ''))) all.pop();
  return all.map((r) => ({ ...r, text: r.text.replace(/ ?\u000b ?/g, '\n') }));
}
const RAISED: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' }, LOWERED: Record<string, string> = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', x: 'ₓ' };
const shifted = (s: string, map: Record<string, string>): string => { const t = s.trim(); return t && t.length < 9 && [...t].every((c) => c in map) ? [...t].map((c) => map[c]).join('') : s; };

const textIn = (e: El | string): string => (typeof e === 'string' ? e : e.tag === 'br' ? '\n' : e.kids.map(textIn).join(''));
const all = (e: El, tag: RegExp, out: El[] = []): El[] => { for (const k of e.kids) if (typeof k !== 'string') { if (tag.test(k.tag)) out.push(k); all(k, tag, out); } return out; };
const styleOf = (e: El): Record<string, string> => Object.fromEntries((e.at.style ?? '').split(';').map((s) => { const i = s.indexOf(':'); return [s.slice(0, i).trim().toLowerCase(), s.slice(i + 1).trim().toLowerCase()]; }));
/** A colour put behind words to mark them, not the ground they stand on. */
function marker(c = ''): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(c) ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c)?.map((x, i) => (i ? x + x : x)), f = /^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?/.exec(c);
  if (/^(yellow|lime|aqua|cyan|gold|orange|pink|lightgreen|lightblue)$/.test(c)) return true;
  const [r, g, b] = m ? m.slice(1, 4).map((x) => parseInt(x, 16) / 255) : f && (f[4] === undefined || Number(f[4]) > .2) ? f.slice(1, 4).map((x) => Number(x) / 255) : [0, 0, 0], hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2;
  return hi > lo && l > .45 && l < .94 && (hi - lo) / (1 - Math.abs(2 * l - 1)) > .55;
}

/** How large words are, by what is said of them: in pixels, or as many times as large as those round them. */
function sizeOf(w: string | undefined, over: { px?: number; by: number }): { px?: number; by: number } {
  const m = /^([\d.]+)(px|pt|em|rem|%)$/.exec(w ?? ''), n = m ? Number(m[1]) * { px: 1, pt: 4 / 3, em: 1, rem: 16, '%': .01 }[m[2]]! : { small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 }[w ?? ''] ?? 0;
  if (!(n > 0)) return over;
  return m && /em|%/.test(m[2]) && m[2] !== 'rem' ? { ...over, by: over.by * n } : { px: n, by: 1 };
}
/** Words as large as the most of them are only words; the others are that much larger or smaller. What a whole line is, the line is. */
function measured(runs: (Run & { px?: number })[], usual: number, head: boolean): { runs: Run[]; size?: number } {
  const by = (r: Run & { px?: number }): number => { const z = (r.z ?? 1) * (r.px && usual ? r.px / usual : 1), to = Math.round(z * 100) / 100; return head || Math.abs(to - 1) < (r.c ? .24 : .12) ? 1 : Math.max(.5, Math.min(8, to)); }, said = runs.filter((r) => r.to || r.text.trim()), all = new Set(said.map(by)), one = all.size === 1 ? [...all][0] : 0;
  return { runs: runs.map((r) => { const { px: _, z: _z, ...rest } = r, z = by(r); return one || z === 1 ? rest : { ...rest, z }; }), ...(one && one !== 1 ? { size: one } : {}) };
}
/** The size of the most of the words. */
function most(runs: Iterable<{ text: string; px?: number }>): number { const n = new Map<number, number>(); for (const r of runs) if (r.px) n.set(r.px, (n.get(r.px) ?? 0) + r.text.trim().length); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; }

export function fromHtml(html: string): Piece[] {
  const out: Piece[] = [], sized = new Map<Piece, (Run & { px?: number })[]>();
  let runs: (Run & { px?: number })[] = [], pictures: string[] = [], at: Pick<Piece, 'look' | 'depth' | 'done' | 'n'> = { look: '', depth: 0 };
  const end = (): void => {
    const r = neat(runs);
    const own = /^h/.test(at.look) && r.every((x) => x.b || x.to) ? r.map((x) => ({ ...x, b: undefined, text: x.text.replace(/\n/g, ' ') })) : r;
    if (r.length || pictures.length) out.push({ words: write(own), look: at.look, depth: at.depth, ...(at.done !== undefined && at.look === 'todo' ? { done: at.done } : {}), ...(at.n !== undefined && at.look === 'ol' ? { n: at.n } : {}), ...(pictures.length ? { pictures } : {}) });
    if (own.some((x) => (x as { px?: number }).px || x.z)) sized.set(out.at(-1)!, own);
    runs = []; pictures = [];
  };
  interface In { size: { px?: number; by: number }; lists: number; ordered: boolean; quote: boolean; pre: boolean; para: boolean }
  const walk = (n: El | string, s: Partial<Run>, c: In): void => {
    if (typeof n === 'string') { if (n) runs.push({ ...s, ...(c.size.px ? { px: c.size.px } : {}), ...(Math.abs(c.size.by - 1) > .02 ? { z: c.size.by } : {}), text: c.pre ? n.replace(/\n/g, BREAK) : n.replace(/\u000b/g, ' ') }); return; }
    const { tag } = n, w = styleOf(n);
    if (tag === 'meta' || tag === 'link' || w.display === 'none' || /ignore/.test(w['mso-list'] ?? '') || 'hidden' in n.at) return;
    if (tag === 'br') { if (!c.para || /\u000b\s*$/.test(runs.at(-1)?.text ?? '')) end(); else runs.push({ ...s, text: BREAK }); return; }
    if (tag === 'hr') { end(); out.push({ words: '', look: 'hr', depth: 0 }); return; }
    if (tag === 'img') { const src = n.at.src ?? ''; if (/^(https?:|data:image\/)/i.test(src) && !(Number(n.at.width) < 4 || Number(n.at.height) < 4)) pictures.push(src); return; }
    if (tag === 'input') { if (/checkbox/i.test(n.at.type ?? '') && /^(li|todo|)$/.test(at.look)) at = { ...at, look: 'todo', done: 'checked' in n.at }; return; }
    if (tag === 'pre') {
      end();
      const text = textIn(n).replace(/^\n|\s+$/g, ''), inner = all(n, /^code$/)[0], lang = n.at['data-lang'] || /(?:language|lang|source|brush:?)[- ]([\w+#.]+)/.exec(`${n.at.class ?? ''} ${inner?.at.class ?? ''}`)?.[1] || '';
      if (text) out.push({ words: typed(text), look: lang ? `code:${lang.toLowerCase().slice(0, 24)}` : 'code', depth: 0 });
      return;
    }
    if (tag === 'table') {
      const rows = all(n, /^tr$/).map((r) => r.kids.filter((k): k is El => typeof k !== 'string' && /^t[dh]$/.test(k.tag))).filter((r) => r.length), wide = Math.max(0, ...rows.map((r) => r.length));
      if (wide > 1 && rows.length > 1 && !all(n, /^(table|ul|ol|h[1-6]|img|pre)$/).length) {
        end();
        out.push({ words: '', look: '', depth: 0, table: rows.map((r) => Array.from({ length: wide }, (_, i) => { const was = runs; runs = []; for (const k of r[i]?.kids ?? []) walk(k, r[i].tag === 'th' ? {} : {}, { ...c, para: true }); const cell = write(neat(runs)); runs = was; pictures = []; return cell; })) });
        return;
      }
    }
    const t = { ...s }, weight = w['font-weight'];
    if (/^(b|strong)$/.test(tag) && !/^(normal|[1-5]00)$/.test(weight ?? '') || /^(bold|[6-9]00)$/.test(weight ?? '') && !/^h/.test(at.look)) t.b = true; else if (/^(normal|400)$/.test(weight ?? '')) delete t.b;
    if (/^(i|em|cite|dfn|var)$/.test(tag) && w['font-style'] !== 'normal' || /^(italic|oblique)/.test(w['font-style'] ?? '')) t.i = true;
    if (/^(s|del|strike)$/.test(tag) || /line-through/.test(w['text-decoration'] ?? w['text-decoration-line'] ?? '')) t.s = true;
    if (tag === 'mark' || (tag === 'span' || tag === 'font') && marker(w['background-color'] ?? w.background)) t.m = true;
    if (/^(code|kbd|samp|tt)$/.test(tag)) t.c = true;
    if (tag === 'a') { const href = n.at.href ?? ''; if (/^(https?|mailto):/i.test(href)) t.href = href; }
    const inline = { ...c, pre: c.pre || /^pre/.test(w['white-space'] ?? ''), size: /^(code|kbd|samp|tt|sup|sub|small|h[1-6])$/.test(tag) && !/^[\d.]+p[xt]$/.test(w['font-size'] ?? '') ? c.size : sizeOf(w['font-size'], c.size) };
    if (tag === 'sup' || tag === 'sub') { const text = textIn(n), up = shifted(text, tag === 'sup' ? RAISED : LOWERED); if (up !== text) { runs.push({ ...t, text: up }); return; } }
    if (/(^| )tex( |$)/.test(n.at.class ?? '')) { const sign = /block/.test(n.at.class) ? '$$' : '$'; runs.push({ text: sign + textIn(n).replace(/\s+/g, ' ') + sign }); return; }
    if (!BLOCK.test(tag) && tag !== 'figcaption' || tag === 'figcaption' && pictures.length) { for (const k of n.kids) walk(k, t, inline); return; }
    // A block: what was being read ends here, and this has a look of its own.
    end();
    const was = at, list = tag === 'ul' || tag === 'ol' || tag === 'menu', word = /level(\d)/.exec(w['mso-list'] ?? ''), kind = n.at.class ?? '';
    const inside = { ...inline, para: /^(p|li|h[1-6]|dt|dd|td|th|figcaption|summary|blockquote)$/.test(tag) || c.para && !list, quote: c.quote || tag === 'blockquote' || /Quote/.test(kind), ordered: list ? tag === 'ol' : c.ordered, lists: c.lists + (list ? 1 : 0) };
    if (/^h[1-6]$/.test(tag)) at = { look: tag, depth: 0 };
    else if (tag === 'li') { const box = n.at['data-box'] ?? (n.at['aria-checked'] === undefined ? undefined : n.at['aria-checked'] === 'true' ? 'x' : ''); at = { look: box !== undefined ? 'todo' : c.ordered ? 'ol' : 'li', depth: Math.max(0, c.lists - 1), ...(box !== undefined ? { done: box === 'x' } : {}), ...(/^\d{1,9}$/.test(n.at['data-n'] ?? '') ? { n: Number(n.at['data-n']) } : {}) }; }
    else if (word) { const sign = textIn(n).trim(); at = { look: /^(\d+|[a-z]{1,4})[.)]/i.test(sign) ? 'ol' : 'li', depth: Number(word[1]) - 1 }; }
    else if (/MsoTitle/.test(kind)) at = { look: 'h1', depth: 0 };
    else if (/^(p|div|blockquote|dt|dd)$/.test(tag) && c.lists && !list) { if (out.length && was.look && first(was)) at = { look: inside.quote ? 'quote' : '', depth: was.depth + 1 }; }
    else if (!list) at = { look: inside.quote ? 'quote' : '', depth: tag === 'dd' ? 1 : 0 };
    if (inside.quote && !at.look) at = { ...at, look: 'quote' };
    const from = out.length;
    if (tag === 'li') start.set(at, from);
    for (const k of n.kids) walk(k, t, inside);
    end();
    if (/MsoTitle/.test(kind) && out[from]) out[from].title = true;
    at = was;
  };
  // The first paragraph of a point is the point; those after it stand under it.
  const start = new Map<object, number>(), first = (a: object): boolean => { const from = start.get(a); return from !== undefined && out.length > from; };
  walk({ tag: 'body', at: {}, kids: tree(html).kids }, {}, { size: { by: 1 }, lists: 0, ordered: false, quote: false, pre: false, para: false });
  end();
  const usual = most([...sized].flatMap(([p, r]) => (rank(p.look) ? [] : r)));
  for (const [p, r] of sized) { const m = measured(r, usual, rank(p.look) > 0); p.words = write(m.runs); if (m.size) p.size = m.size; }
  return out.map(bullet);
}
/** A sign typed at the start of a line, for a list the app it came from had no other way to say. */
function bullet(p: Piece): Piece {
  const m = p.look === '' ? /^([•◦▪‣⁃·]|[☐☑☒✓✔])\s+(?=\S)/.exec(p.words) : null, box = p.look === 'li' ? /^([☐☑☒])\s*(?=\S)/.exec(p.words) : null, sign = m ?? box;
  return sign ? { ...p, words: p.words.slice(sign[0].length), look: /[☐☑☒✓✔]/.test(sign[1]) ? 'todo' : 'li', ...(/[☐☑☒✓✔]/.test(sign[1]) ? { done: sign[1] !== '☐' } : {}) } : p;
}

// Markdown ------------------------------------------------------------------------------------------------------------

export function fromMd(md: string): Piece[] {
  const name = /^---\n(?:.*\n)*?title:\s*(.+)\n/.exec(md.slice(0, 2000).replace(/\r/g, ''))?.[1]?.replace(/^["']|["']$/g, ''), got = fromHtml(mdToHtml(md));
  return name && !got.some((p) => p.look === 'h1' && plain(p.words) === name) ? [{ words: typed(name), look: 'h1', depth: 0, title: true }, ...got] : got;
}

// text as it is typed ---------------------------------------------------------------------------------------------------

/** Each line is a line, whatever signs of Markdown are in it; how far in it stands is how deep it is. */
export function fromText(text: string): Piece[] {
  const out: Piece[] = [], lines = unwrapped(text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')), ins: number[] = [];
  let code: { fence: string; lang: string; text: string[] } | null = null;
  const from = (s: string): string => fromMarkdown(s.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/\s+$/, ''), fence = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/.exec(l);
    if (code) { if (fence && fence[1].startsWith(code.fence) && !fence[2]) { out.push({ words: typed(code.text.join('\n')), look: code.lang ? `code:${code.lang.toLowerCase()}` : 'code', depth: 0 }); code = null; } else code.text.push(lines[i]); continue; }
    if (fence) { code = { fence: fence[1], lang: fence[2], text: [] }; continue; }
    if (!l.trim()) continue;
    if (/^\s*([-*_])(\s*\1){2,}$/.test(l)) { out.push({ words: '', look: 'hr', depth: 0 }); continue; }
    if (/^\s*\|?.*\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '')) { const rows = [l]; for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(lines[i]); i--; out.push({ words: '', look: '', depth: 0, table: square(rows.map((r) => r.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => from(c.replace(/\\\|/g, '|'))))) }); continue; }
    const rows = tabbed(lines, i);
    if (rows) { out.push({ words: '', look: '', depth: 0, table: rows.map((r) => r.map(from)) }); i += rows.length - 1; continue; }
    const head = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?$/.exec(l), under = /^\s{0,3}(=+|-{3,})$/.exec(lines[i + 1]?.trimEnd() ?? '');
    if (head || (under && !/^\s*([-*•>|☐☑]|\d+[.)])/.test(l))) { out.push({ words: from(head ? head[2] : l), look: `h${head ? head[1].length : under![1][0] === '=' ? 1 : 2}`, depth: 0 }); ins.length = 0; if (!head) i++; continue; }
    if (/^\s{0,3}>/.test(l)) { out.push({ words: from(l.replace(/^\s*>\s?/, '')), look: 'quote', depth: 0 }); continue; }
    const wide = /^\s*/.exec(l)![0].replace(/\t/g, '    ').length;
    while (ins.length && wide <= ins.at(-1)! - 1) ins.pop();
    if (!ins.length || wide > ins.at(-1)!) ins.push(wide);
    const depth = ins.length - 1, item = /^\s*(?:([-*•◦▪‣⁃–])|(\d{1,3}|[a-z])[.)]|([☐☑☒✓✔]))\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(l) ?? /^\s*(?:()()()\[([ xX])\])\s+(.*)$/.exec(l);
    if (item && !(item[2] && /[a-z]/.test(item[2]) && !/^\s*[b-z][.)]/.test(lines[i + 1] ?? '') && item[2] === 'a')) { const box = item[4] !== undefined ? /x/i.test(item[4]) : item[3] ? item[3] !== '☐' : undefined; out.push({ words: from(item[5]), look: box !== undefined ? 'todo' : item[2] ? 'ol' : 'li', depth, ...(box !== undefined ? { done: box } : {}) }); } else out.push({ words: from(l), look: '', depth });
  }
  if (code) out.push({ words: typed(code.text.join('\n').trimEnd()), look: code.lang ? `code:${code.lang.toLowerCase()}` : 'code', depth: 0 });
  return out;
}
/** Cells with tabs between them, from this line on, the way a spreadsheet gives them as mere text: two rows or more, with as many in each. What only stands further in has its tabs before the words, and a list that was copied has them after its signs. */
function tabbed(lines: string[], i: number): string[][] | null {
  const rows: string[][] = [], wide = lines[i].split('\t').length;
  for (let j = i; wide > 1 && lines[j]?.split('\t').length === wide; j++) rows.push(lines[j].split('\t'));
  return rows.length > 1 && rows.some((r) => r[0].trim()) && rows.some((r) => r.slice(1).some((c) => c.trim())) && !rows.some((r) => /^\s*([-–*+•◦▪‣⁃·o☐☑☒✓✔]|\(?(\d{1,3}|[a-z]|[ivx]{2,5})[.)]|\[[ x]?\])\s*$/i.test(r[0])) ? rows : null;
}
/** Lines that were only broken because the page was full are one paragraph again: each would not have taken the next word. */
function unwrapped(lines: string[]): string[] {
  const out: string[] = [], own = (l: string): boolean => !l.trim() || /^\s*([-*•◦▪‣>#|☐☑]|\d+[.)]\s|```|~~~|\[[ x]\])/.test(l) || /^(\t| {4})|\S\t/.test(l);
  for (let i = 0; i < lines.length;) {
    let j = i;
    while (j < lines.length && !own(lines[j])) j++;
    const run = lines.slice(i, j), wide = Math.max(0, ...run.map((l) => l.length));
    if (run.length > 1 && wide >= 45 && wide <= 130 && run.slice(0, -1).every((l, k) => l.length + 1 + (run[k + 1].trim().split(/\s/)[0]?.length ?? 0) > wide)) out.push(run.map((l) => l.trim()).join(' ')); else out.push(...run);
    if (j < lines.length) out.push(lines[j]);
    if (/^\s*(```|~~~)/.test(lines[j] ?? '')) { for (j++; j < lines.length; j++) { out.push(lines[j]); if (/^\s*(```|~~~)\s*$/.test(lines[j])) break; } }
    i = j + 1;
  }
  return out;
}
const square = (rows: string[][]): string[][] => { const wide = Math.max(...rows.map((r) => r.length)); return rows.map((r) => Array.from({ length: wide }, (_, i) => r[i] ?? '')); };

// rich text -----------------------------------------------------------------------------------------------------------

const CHARSETS: Record<number, string> = { 0: 'windows-1252', 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const SIGNS: Record<string, string> = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', emspace: ' ', enspace: ' ', qmspace: ' ', tab: '\t', line: BREAK, zwj: '\u200d' };
const SKIP = /^(colortbl|generator|listtable|listoverridetable|rsidtbl|themedata|colorschememapping|datastore|latentstyles|header[lrf]?|footer[lrf]?|annotation|atn\w*|xe|tc|bkmkstart|bkmkend|nonshppict|objdata|pntxt[ab]|pnseclvl|pgptbl|filetbl|revtbl|xmlnstbl|wgrffmtfilter|mmathPr|picprop|blipuid|sp|sn|sv|fchars|lchars|userprops|private|expandedcolortbl)$/;

interface State { b: boolean; i: boolean; s: boolean; m: boolean; font: number; size: number; hide: boolean; up: string; to: string; dest: string; uc: number }
interface Para { runs: (Run & { size: number })[]; look: string; list: string; depth: number; left: number; right: number; style: string; outline: number; box?: boolean; pictures: string[]; title?: boolean; mono?: boolean; rule?: boolean }

/** `rtf` as it is in the file, a character for each byte. */
export function fromRtf(rtf: string): Piece[] {
  const fonts = new Map<number, { name: string; set: string }>(), styles = new Map<number, { name: string; outline: number }>(), paras: (Para | string[][])[] = [];
  const blank = (): Para => ({ runs: [], look: '', list: '', depth: 0, left: 0, right: 0, style: '', outline: 9, pictures: [] });
  let s: State = { b: false, i: false, s: false, m: false, font: 0, size: 24, hide: false, up: '', to: '', dest: '', uc: 1 }, p = blank(), skip = 0, bytes: number[] = [], font = 0, name = '', style = { n: 0, name: '', outline: 9 }, field = '', sign = '', pict: { mime: string; hex: string[]; bin?: string } | null = null, page = 'windows-1252';
  const stack: State[] = [], table: string[][] = [];
  let cells: string[] | null = null;
  const flushBytes = (): void => { if (!bytes.length) return; const all = Uint8Array.from(bytes); bytes = []; let t = ''; try { t = new TextDecoder(fonts.get(s.font)?.set || page).decode(all); } catch { t = String.fromCharCode(...all); } say(t); };
  const say = (t: string): void => {
    if (s.dest === 'fonts') { name += t; if (name.includes(';')) { const f = fonts.get(font); if (f) f.name ||= name.split(';')[0].trim(); name = ''; } return; }
    if (s.dest === 'styles') { style.name += t; if (style.name.includes(';')) { styles.set(style.n, { name: style.name.split(';')[0].trim(), outline: style.outline }); style = { n: 0, name: '', outline: 9 }; } return; }
    if (s.dest === 'field') { field += t; return; }
    if (s.dest === 'sign') { sign += t; return; }
    if (s.dest === 'pict') { if (pict) pict.hex.push(t.replace(/[^0-9a-f]/gi, '')); return; }
    if (s.dest || s.hide) return;
    const f = fonts.get(s.font)?.name ?? '';
    p.runs.push({ text: s.up ? shifted(t, s.up === 'up' ? RAISED : LOWERED) : t, size: s.size, ...(s.b ? { b: true } : {}), ...(s.i ? { i: true } : {}), ...(s.s ? { s: true } : {}), ...(s.m ? { m: true } : {}), ...(MONO.test(f) ? { c: true } : {}), ...(s.to ? { href: s.to } : {}) });
  };
  const para = (): void => {
    if (sign.trim()) { p.list = /^\s*(\d+|[a-z]{1,4})\s*[.):]/i.test(sign) ? 'ol' : 'li'; if (/[☐☑☒]/.test(sign)) p.box = !sign.includes('☐'); }
    sign = '';
    if (p.runs.length || p.pictures.length || p.rule) paras.push(p);
    p = { ...p, runs: [], pictures: [], box: undefined, rule: p.rule && !p.runs.length };
  };
  const re = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|([\r\n]+)|([^\\{}\r\n]+)/g;
  for (let m = re.exec(rtf); m; m = re.exec(rtf)) {
    const [, word, num, hex, symbol, brace, breaks, text] = m, n = num === undefined ? 1 : Number(num);
    if (breaks) continue;
    if (hex) { if (skip) skip--; else bytes.push(parseInt(hex, 16)); continue; }
    if (bytes.length) flushBytes();
    if (brace === '{') { stack.push(s); s = { ...s }; continue; }
    if (brace === '}') {
      const was = s;
      s = stack.pop() ?? s;
      if (was.dest === 'field' && s.dest !== 'field') { const to = /HYPERLINK\s+(?:\\l\s+)?"?([^"\s]+)/i.exec(field)?.[1] ?? ''; s.to = /^(https?|mailto):/i.test(to) ? to : ''; field = ''; }
      if (was.dest === 'pict' && s.dest !== 'pict' && pict) { const data = pict.hex.join(''); if (pict.mime && data.length > 40) p.pictures.push(`data:${pict.mime};base64,${base64(data)}`); pict = null; }
      skip = 0;
      continue;
    }
    if (text !== undefined) { const t = skip ? text.slice(skip) : text; skip = Math.max(0, skip - text.length); if (t) say(t); continue; }
    if (symbol) {
      if (symbol === '*') { if (!/^\s*\\(shppict|fldinst|pn|listtext|pntext)/.test(rtf.slice(re.lastIndex, re.lastIndex + 14))) s.dest = 'skip'; continue; }
      if (symbol === '~') say(' '); else if (symbol === '_') say('-'); else if (symbol === '\n' || symbol === '\r') para(); else if (/[\\{}]/.test(symbol)) { if (skip) skip--; else say(symbol); }
      continue;
    }
    if (word in SIGNS) { say(SIGNS[word]); continue; }
    if (SKIP.test(word)) { s.dest = 'skip'; continue; }
    if (s.dest === 'skip') { if (word === 'bin') re.lastIndex += Math.max(0, n); continue; }
    switch (word) {
      case 'u': say(String.fromCharCode(n < 0 ? n + 65536 : n)); skip = s.uc; break;
      case 'uc': s.uc = n; break;
      case 'ansicpg': page = n === 10000 ? 'macintosh' : n === 65001 ? 'utf-8' : `windows-${n}`; break;
      case 'mac': page = 'macintosh'; break;
      case 'fonttbl': s.dest = 'fonts'; break;
      case 'f': if (s.dest === 'fonts') { font = n; fonts.set(n, { name: '', set: '' }); } else s.font = n; break;
      case 'fcharset': { const f = fonts.get(font); if (f) f.set = CHARSETS[n] ?? ''; break; }
      case 'fmodern': { const f = fonts.get(font); if (f && s.dest === 'fonts') f.name = ''; break; }
      case 'stylesheet': s.dest = 'styles'; break;
      case 's': if (s.dest === 'styles') style.n = n; else { p.style = styles.get(n)?.name ?? ''; p.outline = Math.min(p.outline, styles.get(n)?.outline ?? 9); } break;
      case 'outlinelevel': if (s.dest === 'styles') style.outline = n; else p.outline = n; break;
      case 'info': s.dest = 'skip'; break;
      case 'pard': p = { ...blank(), runs: p.runs, pictures: p.pictures }; break;
      case 'plain': s = { ...s, b: false, i: false, s: false, m: false, hide: false, up: '', font: 0, size: 24 }; break;
      case 'par': case 'sect': case 'page': if (cells) p.runs.push({ text: BREAK, size: 24 }); else para(); break;
      case 'b': s.b = n !== 0; break;
      case 'i': s.i = n !== 0; break;
      case 'strike': case 'striked': s.s = n !== 0; break;
      case 'highlight': s.m = n !== 0; break;
      case 'fs': s.size = n; break;
      case 'v': s.hide = n !== 0; break;
      case 'super': s.up = 'up'; break;
      case 'sub': s.up = 'down'; break;
      case 'nosupersub': s.up = ''; break;
      case 'brdrb': p.rule = true; break;
      case 'li': case 'lin': p.left = n; break;
      case 'ri': case 'rin': p.right = n; break;
      case 'ls': if (n && !p.list) p.list = 'li'; break;
      case 'ilvl': p.depth = Math.max(0, Math.min(8, n)); break;
      case 'listtext': case 'pntext': s.dest = 'sign'; sign = ''; break;
      case 'pn': s.dest = 'skip'; break;
      case 'field': s.to = ''; break;
      case 'fldinst': s.dest = 'field'; field = ''; break;
      case 'pict': s.dest = 'pict'; pict = { mime: '', hex: [] }; break;
      case 'pngblip': if (pict) pict.mime = 'image/png'; break;
      case 'jpegblip': if (pict) pict.mime = 'image/jpeg'; break;
      case 'bin': { const from = re.lastIndex; re.lastIndex += Math.max(0, n); if (pict) for (const c of rtf.slice(from, re.lastIndex)) pict.hex.push((c.charCodeAt(0) & 255).toString(16).padStart(2, '0')); break; }
      case 'trowd': cells = []; break;
      case 'cell': if (cells) { cells.push(write(neat(p.runs.map(({ size: _, ...r }) => ({ ...r, c: undefined }))))); p = { ...p, runs: [] }; } break;
      case 'row': if (cells?.length) { table.push(cells); if (!/^[\s{}]*(\\[a-z]+-?\d* ?)*?\\trowd/.test(rtf.slice(re.lastIndex, re.lastIndex + 400))) { paras.push(square(table.splice(0))); } } cells = null; break;
    }
  }
  if (bytes.length) flushBytes();
  if (table.length) paras.push(square(table));
  para();
  // What was written here says itself which lines are headings.
  return settled(paras, /\\generator Outline\b/.test(rtf.slice(0, 4000)));
}
const MONO = /courier|menlo|monaco|consolas|mono\b|andale|typewriter|source code/i;
const base64 = (hex: string): string => { let s = ''; for (let i = 0; i + 1 < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16)); return btoa(s); };

/** What each paragraph is: by its style where it has one, else as a reader would see it, larger or bold and by itself. */
function settled(all: (Para | string[][])[], ours: boolean): Piece[] {
  const own = all.filter((p): p is Para => !Array.isArray(p)), sizes = new Map<number, number>(), textOf = (p: Para): string => p.runs.map((r) => r.text).join('');
  for (const p of own) for (const r of p.runs) sizes.set(r.size, (sizes.get(r.size) ?? 0) + r.text.trim().length);
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 24, named = ours || own.some((p) => headed(p) > 0);
  const stands = (p: Para): boolean => { const t = textOf(p).trim(); return !!t && !p.list && t.length <= 140 && !/[,;]$/.test(t); }, size = (p: Para): number => Math.min(...p.runs.filter((r) => r.text.trim()).map((r) => r.size)), bold = (p: Para): boolean => p.runs.every((r) => r.b || !r.text.trim());
  const larger = named ? [] : [...new Set(own.filter((p) => stands(p) && size(p) > usual * 1.1).map(size))].sort((a, b) => b - a).slice(0, 5);
  const out: Piece[] = [];
  own.forEach((p) => { p.mono = p.runs.some((r) => r.text.trim()) && p.runs.every((r) => r.c || !r.text.trim()); });
  for (const p of all) {
    if (Array.isArray(p)) { if (p.some((r) => r.some(Boolean))) out.push({ words: '', look: '', depth: 0, table: p }); continue; }
    if (p.rule && !textOf(p).trim() && !p.pictures.length) { if (out.at(-1)?.look !== 'hr') out.push({ words: '', look: 'hr', depth: 0 }); continue; }
    const text = textOf(p).trim(), n = headed(p) || (!named && stands(p) ? (size(p) > usual * 1.1 ? larger.indexOf(size(p)) + 1 : bold(p) && text.length <= 90 && own.length > 1 && !own.every(bold) ? larger.length + 1 : 0) : 0), title = /^(title|titel|titre|título|titolo)$/i.test(p.style);
    if (p.mono && !p.list && !n || /^(code|preformatted|source|verbatim|html preformatted)/i.test(p.style)) {
      const said = p.runs.map((r) => r.text).join('').replace(/\u000b/g, '\n').trimEnd(), last = out.at(-1);
      if (last?.look === 'code') last.words += typed(`\n${said}`); else if (said) out.push({ words: typed(said), look: 'code', depth: 0 });
      continue;
    }
    const { runs, size: by } = measured(neat(p.runs.map(({ size: px, ...r }) => ({ ...r, px, ...(n || title ? { b: undefined } : {}) }))), usual, !!(n || title)), tabs = /^\t+/.exec(textOf(p))?.[0].length ?? 0;
    if (!runs.length && !p.pictures.length) { if (/^[\s\u000b]*$/.test(textOf(p))) continue; }
    const look = title ? 'h1' : n ? `h${Math.min(6, n)}` : p.list ? (p.box !== undefined ? 'todo' : p.list) : /quot|citat|zitat|citação/i.test(p.style) || (p.left >= 300 && p.right >= 300) ? 'quote' : '';
    const got = bullet({ words: write(runs), look, ...(by ? { size: by } : {}), depth: n || title ? 0 : p.list ? p.depth : look === 'quote' ? 0 : p.left >= 300 ? Math.min(6, Math.max(1, Math.round(p.left / 720))) : tabs, ...(p.box !== undefined && look === 'todo' ? { done: p.box } : {}), ...(title ? { title: true } : {}), ...(p.pictures.length ? { pictures: p.pictures } : {}) });
    if (look === '' && /^(li|todo)$/.test(got.look)) got.depth = Math.max(0, Math.round((p.left - 360) / 420));
    out.push(got);
  }
  return out;
}
const headed = (p: Para): number => Number(/^(?:heading|überschrift|titre|título|titolo|rubrik|kop|otsikko|nagłówek|заголовок|標題|見出し)\s*(\d)/i.exec(p.style)?.[1] ?? 0) || (p.outline < 6 ? p.outline + 1 : 0);

// as an outline -------------------------------------------------------------------------------------------------------

/** Said shortly enough to stand over other lines. */
const short = (p: Piece): boolean => !p.table && !p.pictures && !p.things?.length && /^(|li|ol|quote)$/.test(p.look) && plain(p.words).length <= 90 && !p.words.includes('\n');

/** One name begins as the other does, however they are written. */
const alike = (a: string, b: string): boolean => { const [x, y] = [a, b].map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
/**
 * What came, as an outline: its name, and lines of which those that stand over others are headings. Headings stay as they
 * were. Where there were none, the points of a list that have others under them are headings, or short lines with longer ones
 * after them, or every line when all are short. A paragraph by itself comes apart into what it says, one thing at a time.
 */
export function outlineOf(all: Piece[], name = ''): { name: string; lines: Piece[] } {
  let lines = all.filter((p) => p.words || p.table || p.pictures?.length || p.things?.length || p.look === 'hr');
  const top = lines[0], ranks = lines.map((p) => rank(p.look)).filter(Boolean), least = Math.min(...ranks);
  if (ranks.length) {
    // A title alone at the top names the whole, and so does one that is what the document is called. Of headings all as large,
    // the first is the title when nothing stands under it and something does under the others.
    const said = plain(top.words), alone = !!top.title || (rank(top.look) === least && lines.length > 1 && (ranks.filter((r) => r === least).length === 1 || (rank(lines[1].look) === least && ranks.length < lines.length))), called = !!name && rank(top.look) > 0 && !!said && alike(said, name);
    if (called || (alone && !name)) { name = said; lines = lines.slice(1); }
    const first = Math.min(...lines.map((p) => rank(p.look)).filter(Boolean));
    return { name, lines: lines.map((p) => { const { title: _, ...rest } = p; return rank(p.look) ? { ...rest, look: `h${rank(p.look) - first + 1}` } : rest; }) };
  }
  // An outline is an item of it, and does not name it.
  if (lines.length === 1 && read(top.words)[0]?.to?.[0] === 'l') return { name, lines };
  if (lines.length === 1 && !top.table && !/^(code|hr)/.test(top.look)) {
    const said = sentences(top.words);
    return said.length > 1 ? { name, lines: said.map((words, i) => ({ ...top, id: undefined, words, look: 'h1', depth: 0, ...(i ? { things: undefined, pictures: undefined } : {}) })) } : { name: name || (plain(top.words).length <= 90 ? plain(top.words) : ''), lines: plain(top.words).length <= 90 && !name && !top.things?.length && !top.pictures ? [] : lines };
  }
  const nested = lines.some((p) => p.depth > 0), depth0 = lines.filter((p) => !p.depth);
  if (nested) {
    // One line over all the others is what the whole is called.
    if (depth0.length === 1 && !lines[0].depth && short(lines[0]) && !name) return outlineOf(lines.slice(1).map((p) => ({ ...p, depth: p.depth - 1 })), plain(lines[0].words));
    return { name, lines: raised(lines) };
  }
  const every = lines.every(short) && lines.length > 1;
  return { name, lines: every ? lines.map((p) => ({ ...p, look: 'h1' })) : lines.map((p, i) => { const next = lines[i + 1]; return short(p) && p.look === '' && !/[.,;!?]$/.test(p.words) && next && !short(next) ? { ...p, look: 'h1' } : p; }) };
}
/** Points that have others under them, and those beside them, as headings; what is under them stands in their section. */
function raised(lines: Piece[], level = 1): Piece[] {
  if (!lines.some((p) => p.depth > 0) || level > 6) return lines;
  const least = Math.min(...lines.map((p) => p.depth)), heads = lines.filter((p) => p.depth === least);
  if (!heads.every((p) => short(p) || p.look === 'code' || p.table)) return lines;
  const out: Piece[] = [];
  for (let i = 0; i < lines.length;) {
    let j = i + 1;
    while (j < lines.length && lines[j].depth > least) j++;
    if (lines[i].depth === least && short(lines[i])) out.push({ ...lines[i], look: `h${level}`, depth: 0 }, ...raised(lines.slice(i + 1, j).map((p) => ({ ...p, depth: p.depth - least - 1 })), level + 1)); else out.push(...lines.slice(i, j));
    i = j;
  }
  return out;
}
/** A paragraph, one sentence at a time, each with its own marks. */
export function sentences(words: string): string[] {
  const runs = read(words), text = runs.map((r) => (r.to ? '\ufffc' : r.text)).join(''), ends: number[] = [];
  for (const s of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)) if (s.segment.trim()) ends.push(s.index + s.segment.length);
  // A short word with a full stop (Dr., e.g.) is not the end of anything.
  const cuts = ends.filter((e, i) => i === ends.length - 1 || !/(^|[\s(])([A-Z]|[A-Za-z]{1,3}|e\.g|i\.e|approx|Prof|Figs?|vs)\.\s*$/.test(text.slice(0, e)) || /[?!]\s*$/.test(text.slice(0, e)));
  if (cuts.length < 2) return [words];
  const out: Run[][] = cuts.map(() => []);
  let at = 0, k = 0;
  for (const r of runs) {
    let t = r.to ? '\ufffc' : r.text;
    while (t) { const room = cuts[k] - at, part = t.slice(0, room); out[k].push(r.to ? r : { ...r, text: part }); at += part.length; t = t.slice(part.length); if (at >= cuts[k] && k < cuts.length - 1) k++; }
  }
  return out.map((r) => write(neat(r)).trim()).filter(Boolean);
}
/** What came in, as a page to read. */
export function asHtml(all: Piece[]): string {
  const made = new Map<string, Thing>(), thing = (t: Partial<Thing>): string => { const id = `p${made.size}`; made.set(id, { ...EMPTY.thing(), id, ...t }); return id; };
  const lines = all.map((p) => ({ words: p.words, look: p.look, depth: p.depth, done: p.done, things: [...p.pictures?.map((src) => thing({ kind: 'picture', src })) ?? [], ...(p.table ? [thing({ kind: 'piece', mime: 'table', words: p.table.map((r) => r.join('\t')).join('\n') })] : [])] }));
  return toHtml(leaving({ thing: (id) => made.get(id), name: () => '', picture: () => null }, lines), { src: (p) => p.thing.src, wide: 900 });
}
