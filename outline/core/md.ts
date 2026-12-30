// Markdown to HTML, for reading. What comes out is cleaned again by the page before it is shown (ui/read.ts), so HTML
// written in a document goes through as it is.
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * Words from a page nobody chose (a passage sent by an extension): nothing in them is HTML, they only say how they were
 * formatted. A tag is the letters of it, a link leads to the web or to a letter or is its words, a line that was broken
 * stays broken, and a picture is whatever `picture` makes of it (its words, by default): it is not asked for by being read.
 */
export interface Wary { picture?: (alt: string, src: string) => string }
let wary: Wary | null = null;
const LEADS = /^(https?:\/\/|mailto:)[^\s]/i;
/** So far from where it began, at the most, does a bold, slanted, struck or marked run of words end. */
const NEAR = 3000;
const TAG = /^<\/?[a-z][a-z0-9-]*(\s[^<>]*)?\/?>|^<!--[\s\S]*?-->/i;

export function inline(s: string, refs: Map<string, string> = new Map()): string {
  let out = '', i = 0;
  while (i < s.length) {
    // What is set off by stars, lines or waves ends near where it began (`near`): looked for to the end of a long paragraph
    // at every star of it, a page of stars that close nothing took minutes to read. In a stranger's words a link does too
    // (one's own document may hold a whole picture in an address).
    const rest = s.slice(i);
    const near = rest.length > NEAR ? rest.slice(0, NEAR) : rest, link = wary ? near : rest;
    let m: RegExpExecArray | null;
    if ((m = /^\\([\\`*_{}[\]()#+\-.!~=>|$<&"'])/.exec(rest))) { out += esc(m[1]); i += 2; continue; }
    if ((m = /^(`+)([\s\S]+?)\1(?!`)/.exec(rest))) { const c = m[2].replace(/\n/g, ' '); out += `<code>${esc(/^ .* $/.test(c) && c.trim() ? c.slice(1, -1) : c)}</code>`; i += m[0].length; continue; }
    if ((m = /^\$\$([\s\S]+?)\$\$/.exec(rest))) { out += `<span class="tex block">${esc(m[1].trim())}</span>`; i += m[0].length; continue; }
    if ((m = /^\$(?=[^\s$])((?:\\.|[^$\\\n])+?)(?<=[^\s\\])\$(?!\d)/.exec(rest)) || (m = /^\\\(([\s\S]+?)\\\)/.exec(rest))) { out += `<span class="tex">${esc(m[1])}</span>`; i += m[0].length; continue; }
    if ((m = /^!\[((?:[^\]\\]|\\.)*)\]\(\s*<?([^\s)>]+)>?(?:\s+["'(][^)]*["')])?\s*\)/.exec(link))) { out += wary ? wary.picture?.(m[1].replace(/\\(.)/g, '$1'), m[2]) ?? esc(m[1]) : `<img alt="${esc(m[1])}" src="${esc(m[2])}">`; i += m[0].length; continue; }
    if ((m = /^\[((?:[^[\]\\]|\\.|\[[^\]]*\])*)\]\(\s*<?((?:[^\s()<>]|\([^\s()]*\))*)>?(?:\s+["'(][^)]*["')])?\s*\)/.exec(link))) { out += wary && !LEADS.test(m[2]) ? inline(m[1], refs) : `<a href="${esc(m[2])}">${inline(m[1], refs)}</a>`; i += m[0].length; continue; }
    if ((m = /^\[((?:[^[\]\\]|\\.)+)\](?:\[([^\]]*)\])?/.exec(link))) { const to = refs.get((m[2] || m[1]).toLowerCase()); if (to) { out += `<a href="${esc(to)}">${inline(m[1], refs)}</a>`; i += m[0].length; continue; } }
    if ((m = /^<(https?:\/\/[^\s<>]+)>/.exec(rest))) { out += `<a href="${esc(m[1])}">${esc(m[1])}</a>`; i += m[0].length; continue; }
    if (!wary && (m = TAG.exec(rest))) { out += m[0]; i += m[0].length; continue; }
    if ((m = /^https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"*_]/.exec(rest)) && !/[\w/]$/.test(s.slice(0, i))) { out += `<a href="${esc(m[0])}">${esc(m[0])}</a>`; i += m[0].length; continue; }
    if ((m = /^(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1(?!\*)/.exec(near)) && (m[1] === '**' || !/\w$/.test(s.slice(0, i)))) { out += `<strong>${inline(m[2], refs)}</strong>`; i += m[0].length; continue; }
    if ((m = /^([*_])(?=[^\s*_])((?:\*\*(?:(?!\*\*)[\s\S])+\*\*|`[^`]*`|\\.|[^*_\\]|(?<=\w)_(?=\w))+?)(?<=\S)\1(?!\1)/.exec(near)) && (m[1] === '*' || (!/\w$/.test(s.slice(0, i)) && !/^\w/.test(rest.slice(m[0].length))))) { out += `<em>${inline(m[2], refs)}</em>`; i += m[0].length; continue; }
    if ((m = /^~~(?=\S)([\s\S]+?)(?<=\S)~~/.exec(near))) { out += `<s>${inline(m[1], refs)}</s>`; i += m[0].length; continue; }
    if (!wary && (m = /^==(?=\S)([\s\S]+?)(?<=\S)==/.exec(near))) { out += `<mark>${inline(m[1], refs)}</mark>`; i += m[0].length; continue; }
    if ((m = /^( {2,}|\\)\n/.exec(rest)) || (wary && (m = /^\n/.exec(rest)))) { out += '<br>'; i += m[0].length; continue; }
    if ((m = /^&(#\d+|#x[0-9a-f]+|[a-z]+);/i.exec(rest))) { out += m[0]; i += m[0].length; continue; }
    out += esc(s[i]); i++;
  }
  return out;
}

const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +|\t|$)/;
const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const RULE = /^ {0,3}([-*_])( *\1){2,} *$/;

export function mdToHtml(text: string, as: Wary | null = null): string {
  wary = as;
  try { return read(text); } finally { wary = null; }
}
function read(text: string): string {
  let lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\t/g, '    '));
  if (wary) return blocks(lines, new Map());
  if (lines[0] === '---') { const end = lines.indexOf('---', 1); if (end > 0) lines = lines.slice(end + 1); }
  const refs = new Map<string, string>();
  lines = lines.filter((l) => { const m = /^ {0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(\s+["'(].*)?$/.exec(l); if (m) refs.set(m[1].toLowerCase(), m[2]); return !m; });
  return blocks(lines, refs);
}

const DEEP = 24;
let deep = 0;
function blocks(lines: string[], refs: Map<string, string>, tight = false): string {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m: RegExpExecArray | null;
    if ((m = FENCE.exec(l))) {
      const code: string[] = [], pad = m[1].length;
      for (i++; i < lines.length && !new RegExp(`^ {0,3}${m[2][0]}{${m[2].length},}\\s*$`).test(lines[i]); i++) code.push(lines[i].replace(new RegExp(`^ {0,${pad}}`), ''));
      i++; out.push(`<pre data-lang="${esc(m[3])}"><code>${esc(code.join('\n'))}</code></pre>`); continue;
    }
    if (/^\s*\$\$/.test(l)) { const math = [l.replace(/^\s*\$\$/, '')]; while (!/\$\$\s*$/.test(math.at(-1)!) && i + 1 < lines.length) math.push(lines[++i]); i++; out.push(`<p><span class="tex block">${esc(math.join('\n').replace(/\$\$\s*$/, '').trim())}</span></p>`); continue; }
    if ((m = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(l))) { out.push(`<h${m[1].length}>${inline(m[2] ?? '', refs)}</h${m[1].length}>`); i++; continue; }
    if (RULE.test(l)) { out.push('<hr>'); i++; continue; }
    // A quotation within a quotation, and so on: so deep and no deeper (thousands of them were more than could be read at all).
    if (/^ {0,3}>/.test(l) && deep < DEEP) { const q: string[] = []; while (i < lines.length && (/^ {0,3}>/.test(lines[i]) || (lines[i].trim() && !starts(lines[i])))) q.push(lines[i++].replace(/^ {0,3}> ?/, '')); deep++; try { out.push(`<blockquote>${blocks(q, refs)}</blockquote>`); } finally { deep--; } continue; }
    if (ITEM.test(l) && deep < DEEP) { deep++; try { const [html, next] = list(lines, i, refs); out.push(html); i = next; } finally { deep--; } continue; }
    if (l.includes('|') && /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
      const cells = (row: string): string[] => row.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')), head = cells(l), body: string[] = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) body.push(`<tr>${cells(lines[i]).map((c) => `<td>${inline(c, refs)}</td>`).join('')}</tr>`);
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c, refs)}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table>`); continue;
    }
    if (/^ {4}/.test(l)) { const code: string[] = []; while (i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim())) code.push(lines[i++].slice(4)); out.push(`<pre><code>${esc(code.join('\n').trimEnd())}</code></pre>`); continue; }
    if (!wary && /^ {0,3}<(\/?(address|article|aside|blockquote|details|summary|div|dl|dt|dd|figure|figcaption|footer|h\d|header|hr|iframe|li|main|nav|ol|p|pre|section|table|tbody|td|th|thead|tr|ul|img|br|center|svg|picture|video)[\s>/]|!--)/i.test(l)) { const raw: string[] = []; while (i < lines.length && lines[i].trim()) raw.push(lines[i++]); out.push(raw.join('\n')); continue; }
    const para = [l.trimStart()];
    let level = 0;
    for (i++; i < lines.length && lines[i].trim(); i++) {
      if (/^ {0,3}(=+|-+) *$/.test(lines[i])) { level = lines[i].includes('=') ? 1 : 2; i++; break; }
      if (starts(lines[i])) break;
      para.push(lines[i].trimStart());
    }
    const html = inline(para.join('\n').trimEnd(), refs);
    out.push(level ? `<h${level}>${html}</h${level}>` : tight ? html : `<p>${html}</p>`);
  }
  return out.join('\n');
}
const starts = (l: string): boolean => FENCE.test(l) || /^ {0,3}#{1,6}(\s|$)/.test(l) || /^ {0,3}>/.test(l) || RULE.test(l) || (ITEM.test(l) && !/^ {0,3}(\d*[2-9]|\d{2,})[.)]/.test(l));

function list(lines: string[], from: number, refs: Map<string, string>): [string, number] {
  const first = ITEM.exec(lines[from])!, ordered = /\d/.test(first[2]), sign = first[2].at(-1), items: string[] = [];
  const start = ordered ? Number(first[2].slice(0, -1)) : 1;
  let i = from, loose = false;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]);
    if (!m || /\d/.test(m[2]) !== ordered || m[2].at(-1) !== sign || (RULE.test(lines[i]) && !ordered)) break;
    const inner = m[1].length + m[2].length + Math.min(4, Math.max(1, m[3].length)), body = [lines[i].slice(inner)];
    let gap = false;
    for (i++; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) { gap = true; body.push(''); continue; }
      const indent = /^ */.exec(l)![0].length;
      if (indent >= inner) { if (gap && body.length > 1) loose ||= !ITEM.test(l.slice(inner)); body.push(l.slice(inner)); gap = false; continue; }
      if (gap || starts(l) || ITEM.test(l)) break;
      body.push(l.trimStart());
    }
    while (body.length && !body.at(-1)) body.pop();
    const next = gap && i < lines.length ? ITEM.exec(lines[i]) : null;
    if (next && /\d/.test(next[2]) === ordered && next[2].at(-1) === sign) loose = true;
    const box = /^\[([ xX])\] /.exec(body[0]);
    if (box) body[0] = body[0].slice(4);
    // Points taken from the middle of a list keep their numbers (a passage: the third point stays the third).
    items.push(`<li${box ? ` data-box="${box[1] === ' ' ? '' : 'x'}"` : ''}${wary && start !== 1 ? ` data-n="${start + items.length}"` : ''}>${blocks(body, refs, !loose)}</li>`);
  }
  return [ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`, i];
}
