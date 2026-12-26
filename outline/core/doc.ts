// What a document says, heading by heading: so that any part of it can be found, and gone to. It is read quickly and without
// its looks, from Markdown or from a page of the web as it was saved; the window reads it once more to show it (ui/read.ts),
// and calls its headings by the same names.
import { cut, slugify, squash } from './bits.ts';
import { unescape } from './get.ts';

/** A part of a document, from one heading to the next. What stands before the first has level 0 and no name. `hub`: what the hub calls it; '' for one it does not go by. */
export interface Section { level: number; heading: string; slug: string; hub: string; text: string }
export interface Said {
  title: string;
  /** What its front matter says it is about. */
  tags: string[];
  sections: Section[];
}
export type Type = 'md' | 'html' | 'txt';

/** `name`: what its file is called, for one that has no title. */
export function saidIn(text: string, type: Type, name = ''): Said {
  const { title, tags = [], parts, deep = 3 } = type === 'md' ? fromMd(text) : type === 'html' ? fromPage(text) : { title: '', parts: [{ level: 0, heading: '', text }] }, used = new Set<string>(), theirs = new Set<string>();
  // A few words over the title, a day or who wrote it, belong to it.
  if (parts[1]?.level === 1 && parts[0].text.length < 300) parts.splice(0, 2, { ...parts[1], text: [parts[0].text, parts[1].text].filter(Boolean).join('\n') });
  // The hub numbers those that are called the same among all there are on the page, down to a certain depth.
  return { title: cut(squash(title), 300) || name, tags, sections: parts.map(({ out, all, ...p }) => ({ ...p, slug: p.level && !out ? slugify(p.heading, used) : '', hub: p.level && p.level <= deep ? slugify(all ?? p.heading, theirs) : '', out })).filter((p) => !p.out && (p.level || p.text)).map(({ out: _, ...p }) => p) };
}

/** `out`: a heading in a part of a page that is left out here; `all`: with the words of a button in it, that is left out too. */
interface Part { level: number; heading: string; text: string; out?: boolean; all?: string }
/** `deep`: the deepest headings that the hub goes by: its own notes can be under no deeper one. */
interface Raw { title: string; tags?: string[]; parts: Part[]; deep?: number }

// Markdown ------------------------------------------------------------------------------------------------------------

/** What stands between two lines of --- at the beginning, and how many lines that is. */
function front(lines: string[]): { title: string; tags: string[]; to: number } {
  const none = { title: '', tags: [], to: 0 };
  if (lines[0]?.trim() !== '---') return none;
  const end = lines.findIndex((l, i) => i > 0 && /^\s*(---|\.\.\.)\s*$/.test(l)), tags: string[] = [], bare = (s: string): string => s.trim().replace(/^(["'])(.*)\1$/, '$2'), tag = (s: string): void => { const t = bare(s).replace(/^#+/, '').trim().replace(/\s+/g, '-'); if (t && !tags.includes(t)) tags.push(t); };
  let title = '', listing = false;
  if (end < 0) return none;
  for (const l of lines.slice(1, end)) {
    const one = /^\s*-(?:\s+(.*))?$/.exec(l), m = /^([\w-]+):(.*)$/.exec(l);
    if (listing && one) { tag(one[1] ?? ''); continue; }
    listing = false;
    if (m?.[1].toLowerCase() === 'title') title = bare(m[2]);
    else if (m?.[1].toLowerCase() === 'tags') { const v = m[2].trim(), flow = v[0] === '['; if (!v) listing = true; else for (const [t] of (flow ? v.slice(1).replace(/\]$/, '') : v).matchAll(flow ? /"[^"]*"|'[^']*'|[^,]+/g : /"[^"]*"|'[^']*'|[^,\s]+/g)) tag(t); }
  }
  return { title, tags, to: end + 1 };
}
/** A text without what its front matter says of it. */
export function bare(text: string): string { const lines = text.split(/\r\n?|\n/), { to } = front(lines); return to ? lines.slice(to).join('\n') : text; }
/** Words of a line without the signs in it. */
const worded = (l: string, alt = true): string => unescape((/[*_`[\]~=<&\\]/.test(l) ? l.replace(/!\[([^\]]*)\]\([^)]*\)/g, alt ? '$1' : '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<\/?[a-z][^>]*>/gi, '').replace(/(\*\*|__|~~|==|`+)(?=\S)(.*?\S)\1/g, '$2').replace(/(^|[^\p{L}\p{N}\\])([*_])(?=\S)(.*?\S)\2(?![\p{L}\p{N}])/gu, '$1$3').replace(/\\([\\`*_{}[\]()#+\-.!~=>|$<])/g, '$1') : l)).trim();
function fromMd(text: string): Raw {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n?|\n/), { title, tags, to } = front(lines), parts: Part[] = [{ level: 0, heading: '', text: '' }];
  let said: string[] = [], fence = '', named = '';
  const begin = (level: number, words: string): void => { parts.at(-1)!.text = said.join('\n').trim(); said = []; const heading = squash(worded(words, false)); parts.push({ level, heading, text: '' }); if (level === 1) named ||= heading; };
  for (const l of lines.slice(to)) {
    // Of a table, what is in it.
    if (!fence && /^\s*\|/.test(l)) { if (!/^[\s|:-]+$/.test(l)) said.push(...l.replace(/^\s*\||\|\s*$/g, '').split(/(?<!\\)\|/).map((c) => worded(c)).filter(Boolean)); continue; }
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(l)?.[1];
    if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length && !l.trim().slice(f.length).trim()) fence = ''; else said.push(l); continue; }
    if (f) { fence = f; continue; }
    const h = /^ {0,3}(#{1,6})\s+(\S.*?)(?:\s+#+)?\s*$/.exec(l), tag = /^\s*<h([1-6])\b[^>]*>(.*)<\/h\1>\s*$/i.exec(l), under = said.at(-1)?.trim() && !said.at(-2)?.trim() ? /^ {0,3}(=+|-{2,})\s*$/.exec(l) : null;
    if (h) begin(h[1].length, h[2]); else if (tag) begin(Number(tag[1]), tag[2]); else if (under) { const words = said.pop()!; begin(under[1][0] === '=' ? 1 : 2, words); } else said.push(worded(l.replace(/^\s*(?:>\s?)*(?:[-*+]\s+|\d{1,9}[.)]\s+)?(?:\[[ xX]?\]\s+)?/, '')));
  }
  parts.at(-1)!.text = said.join('\n').trim();
  return { title: named || title, tags, parts };
}

// a page of the web ---------------------------------------------------------------------------------------------------

/** What is on a page around what it says: the same is left out where one reads it. */
const OUT = /^(noscript|svg|nav|aside|form|button|select|iframe|object|dialog|head)$/, ASIDE = /\s(?:hidden(?=[\s=>/]|$)|aria-hidden\s*=\s*["']?true|role\s*=\s*["']?(?:navigation|complementary|search)\b|class\s*=\s*(["'])(?:(?!\1).)*?(?<![\w-])(?:sidebar|comments|share|social|related|newsletter|advert|ad|cookie|breadcrumb|toc|noprint|navbox|reflist)(?![\w-]))/i;
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/, WITHIN = /^(a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|label|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/;
function fromPage(html: string): Raw {
  const tag = /<(?:!--|[!?][^>]*>|(\/?)([a-z][a-z0-9-]*)([^>]*)>)/gi, parts: Part[] = [{ level: 0, heading: '', text: '' }], page = html.slice(0, 65_536);
  let said: string[] = [], at = 0, skip = '', deep = 0, last = parts[0], head: { level: number; own: string[]; all: string[]; out: boolean } | null = null;
  const tidy = (words: string[]): string => unescape(words.join('')).replace(/[ \t\r\f\u00a0]+/g, ' ').replace(/ ?\n[\n ]*/g, '\n').trim(), end = (): string => { const s = tidy(said); said = []; return s; };
  const text = (to: number): void => { const s = html.slice(at, to).replace(/\s+/g, ' '); if (head) { head.all.push(s); if (!skip) head.own.push(s); } else if (!skip) said.push(s); };
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    text(m.index);
    at = tag.lastIndex;
    if (!m[2]) { if (m[0] === '<!--') { const to = html.indexOf('-->', at); at = tag.lastIndex = to < 0 ? html.length : to + 3; } continue; }
    const name = m[2].toLowerCase(), shut = m[1] === '/', h = /^h([1-6])$/.exec(name);
    // What is in these is no page, whatever it looks like.
    if (!shut && /^(script|style|template|title|textarea)$/.test(name)) { const close = new RegExp(`</${name}\\s*>`, 'gi'); close.lastIndex = at; at = tag.lastIndex = close.exec(html) ? close.lastIndex : html.length; continue; }
    if (skip) { if (name === skip) deep += shut ? -1 : 1; if (!deep) skip = ''; }
    else if (!shut && !VOID.test(name) && !m[3].endsWith('/') && !/^(body|html|main|article)$/.test(name) && (OUT.test(name) || (m[3] && ASIDE.test(m[3])))) { skip = name; deep = 1; }
    if (h && !shut) { if (!skip) last.text = [last.text, end()].filter(Boolean).join('\n'); head = { level: Number(h[1]), own: [], all: [], out: !!skip }; }
    else if (h && head) {
      const heading = squash(tidy(head.own)), all = squash(tidy(head.all));
      if (heading || all) { const p: Part = { level: head.level, heading, text: '', ...(head.out || !heading ? { out: true } : {}), ...(all !== heading ? { all } : {}) }; parts.push(p); if (!p.out) last = p; }
      head = null;
    } else if (!skip && !head && !WITHIN.test(name)) said.push('\n');
  }
  text(html.length);
  last.text = [last.text, end()].filter(Boolean).join('\n');
  return { title: unescape(/<title[^>]*>([^<]*)<\/title>/i.exec(page)?.[1] ?? ''), parts, deep: /<html\s[^>]*\bdata-skin\b/i.test(page) ? 4 : 3 };
}

// what the hub calls them ---------------------------------------------------------------------------------------------

/** Which section the hub means. */
export function meant({ sections }: Said, slug: string, heading: string): Section | undefined {
  const want = squash(heading).toLowerCase(), same = (s: Section): boolean => s.level > 0 && s.heading.toLowerCase() === want;
  return sections.find((s) => !!slug && s.hub === slug && (!want || same(s))) ?? sections.find(same) ?? sections.find((s) => !!slug && s.hub === slug);
}
/** Which of the headings the hub goes by a section is under, and what it is called there. */
export function under({ sections }: Said, slug: string, heading: string): { slug: string; heading: string } {
  const want = squash(heading);
  let i = sections.findIndex((s) => s.level && s.slug === slug && (!want || s.heading === want));
  if (i < 0) i = sections.findIndex((s) => s.level && s.heading === want);
  // It is not in there as the window has it: what it says is all there is to go by.
  if (i < 0) return { slug, heading: want };
  while (i > 0 && !sections[i].hub) i--;
  return { slug: sections[i].hub, heading: sections[i].hub && sections[i].heading };
}
