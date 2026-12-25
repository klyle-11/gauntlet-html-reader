// What was copied in another app, as lines: headings, points of a list, things to do, and what was bold or a link in them.
import { squash } from '../core/bits.ts';
import { fromMarkdown, typed, write, type Run } from '../core/words.ts';

export interface Piece { words: string; look: string; depth: number; done?: boolean; things?: string[]; pictures?: string[] }

export function fromText(text: string): Piece[] {
  const out: Piece[] = [];
  let code: string[] | null = null, least = Infinity;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (const l of lines) if (/^\s*([-*•]|\d+[.)])\s/.test(l)) least = Math.min(least, /^\s*/.exec(l)![0].replace(/\t/g, '    ').length);
  for (const l of lines) {
    if (/^\s*```/.test(l)) { if (code) { out.push({ words: typed(code.join('\n')), look: 'code', depth: 0 }); code = null; } else code = []; continue; }
    if (code) { code.push(l); continue; }
    if (!l.trim()) continue;
    const item = /^(\s*)(?:[-*•]|(\d+[.)]))\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(l), head = /^(#{1,6})\s+(.*)$/.exec(l);
    if (head) out.push({ words: fromMarkdown(head[2]), look: `h${Math.min(3, head[1].length)}`, depth: 0 });
    else if (item) out.push({ words: fromMarkdown(item[2] ? `${item[2]} ${item[4]}` : item[4]), look: item[3] !== undefined ? 'todo' : item[2] ? '' : 'li', depth: Math.floor((item[1].replace(/\t/g, '    ').length - least) / 2), done: /x/i.test(item[3] ?? '') });
    else out.push({ words: fromMarkdown(l.trim()), look: '', depth: 0 });
  }
  if (code?.length) out.push({ words: typed(code.join('\n')), look: 'code', depth: 0 });
  return out;
}

/** Code that was copied: from an editor, which says in what language, or from a page that shows it as code. Null when it is none. */
export function codeIn(dt: DataTransfer, html: string, text: string): string | null {
  const from = dt.getData('vscode-editor-data');
  if (from) { try { const lang = String((JSON.parse(from) as { mode?: string }).mode ?? ''); return /^(markdown|plaintext)$/.test(lang) || !text.trim().includes('\n') ? null : lang; } catch { return ''; } }
  if (!/<(pre|code)[\s>]/i.test(html)) return null;
  const body = new DOMParser().parseFromString(html, 'text/html').body, pre = body.querySelector('pre') ?? body.querySelector('code');
  if (!pre || squash(pre.textContent ?? '') !== squash(body.textContent ?? '') || !text.trim().includes('\n')) return null;
  return /(?:language|lang|source|brush:?)[- ]([\w+#]+)/.exec(`${pre.className} ${pre.querySelector('code')?.className ?? ''} ${pre.parentElement?.className ?? ''}`)?.[1] ?? '';
}

const BLOCK = /^(P|DIV|LI|H[1-6]|PRE|BLOCKQUOTE|TR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|UL|OL|TABLE|TBODY|THEAD|FIGURE|FIGCAPTION|DL|DT|DD|HR)$/;
export function fromHtml(html: string): Piece[] {
  const out: Piece[] = [], doc = new DOMParser().parseFromString(html, 'text/html');
  let runs: Run[] = [], pictures: string[] = [], look = '', depth = 0;
  const end = (): void => {
    const all = runs.map((r) => ({ ...r, text: r.text.replace(/\s+/g, ' ') })), text = squash(all.map((r) => r.text).join(''));
    if (all.length) { all[0].text = all[0].text.trimStart(); all[all.length - 1].text = all.at(-1)!.text.trimEnd(); }
    if (text || pictures.length) out.push({ words: write(all), look, depth, ...(pictures.length ? { pictures } : {}) });
    runs = []; pictures = [];
  };
  const walk = (n: Node, style: Partial<Run>, lists: number): void => {
    if (n.nodeType === 3) { if (n.nodeValue) runs.push({ ...style, text: n.nodeValue }); return; }
    if (n.nodeType !== 1) return;
    const e = n as HTMLElement, tag = e.tagName;
    if (/^(SCRIPT|STYLE|META|LINK|TITLE|TEMPLATE|NOSCRIPT|SVG)$/i.test(tag)) return;
    if (tag === 'BR') { end(); return; }
    if (tag === 'IMG') { const src = e.getAttribute('src') ?? ''; if (/^https?:/i.test(src)) pictures.push(src); return; }
    if (tag === 'PRE') { end(); out.push({ words: typed((e.textContent ?? '').replace(/\n$/, '')), look: 'code', depth: 0 }); return; }
    const block = BLOCK.test(tag), was = [look, depth] as const;
    if (block) { end(); look = /^H[1-6]$/.test(tag) ? `h${Math.min(3, Number(tag[1]))}` : tag === 'LI' ? 'li' : tag === 'UL' || tag === 'OL' ? look : ''; if (tag === 'LI') depth = Math.max(0, lists - 1); }
    const s = { ...style }, w = e.style;
    if (/^(B|STRONG)$/.test(tag) && w.fontWeight !== 'normal' || Number(w.fontWeight) >= 600 && !/^H/.test(tag)) s.b = true;
    if (/^(I|EM|CITE)$/.test(tag) || w.fontStyle === 'italic') s.i = true;
    if (/^(S|DEL|STRIKE)$/.test(tag)) s.s = true;
    if (tag === 'MARK') s.m = true;
    if (/^(CODE|KBD|SAMP|TT)$/.test(tag)) s.c = true;
    if (tag === 'A') { const href = e.getAttribute('href') ?? ''; if (/^https?:/i.test(href)) s.href = href; }
    for (const kid of e.childNodes) walk(kid, s, lists + (tag === 'UL' || tag === 'OL' ? 1 : 0));
    if (block) { end(); [look, depth] = was; }
  };
  walk(doc.body, {}, 0);
  end();
  return out;
}
