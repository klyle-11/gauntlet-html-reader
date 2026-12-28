// Reading: any document or page as a run of blocks, each a paragraph, a heading, a picture, a point of a list, so that
// one can write between any two of them. Only words, pictures and tables come through; nothing in them can run.
import { hubAt, hubTo, slugify, squash } from '../core/bits.ts';
import type { Spot, Thing } from '../core/model.ts';
import { mdToHtml } from '../core/md.ts';
import { clock, h } from './draw.ts';
import { calmed, moving } from './live.ts';

export interface Block {
  /** The same as long as its words are the same, so what was written at it is found again. */
  key: string;
  el: HTMLElement; text: string;
  /** 1 to 6 for a heading. The heading it is under, by the name the hub gives it. */
  level: number; slug: string; heading: string;
  /** What it goes by in the addresses of its own page. */
  ids?: string[];
}

const kept = new Map<string, Promise<Block[]>>();
export function readable(t: Thing, again = false): Promise<Block[]> {
  const had = kept.get(t.id);
  // One of the hub's is a file there: it is read as it is now.
  if (had && !again && !/^hub:/.test(t.url)) return had;
  const work = (async () => {
    const { text, type, base } = await (await fetch(`/read/${t.id}`)).json() as { text: string; type: 'html' | 'md' | 'txt'; base: string };
    if (type === 'txt') return blocksIn(new DOMParser().parseFromString(text.split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join(''), 'text/html').body, base);
    const doc = new DOMParser().parseFromString(type === 'md' ? mdToHtml(text) : text, 'text/html'), first = squash(doc.querySelector('h1')?.textContent ?? '');
    // The name of its window says more than its title does: which site it is, too.
    return blocksIn(type === 'md' ? doc.body : article(doc), base, type === 'md' ? '' : first && squash(doc.title).includes(first) ? first : doc.title);
  })();
  kept.set(t.id, work);
  work.then((b) => { if (!b.length) kept.delete(t.id); }, () => kept.delete(t.id));
  if (kept.size > 40) kept.delete(kept.keys().next().value!);
  return work;
}

// what came to be read, out of a whole web page ---------------------------------------------------------------------

const OUT = 'script,style,noscript,template,nav,aside,form,button,input,select,textarea,iframe,object,embed,dialog,[hidden],[aria-hidden="true"],[role="navigation"],[role="complementary"],[role="search"],.sidebar,.comments,#comments,.share,.social,.related,.newsletter,.advert,.ad,.cookie,.breadcrumb,.toc,#toc,.mw-editsection,.navbox,.metadata,.reflist,.noprint,.hatnote';
function article(doc: Document): HTMLElement {
  for (const e of doc.querySelectorAll(OUT)) if (e !== doc.body && !e.matches('main,article') && !e.querySelector('main,article')) e.remove();
  const own = [...doc.querySelectorAll<HTMLElement>('article,main,[role="main"],[itemprop="articleBody"],#content,.post-content,.entry-content')].filter((e) => long(e) > 400);
  if (own.length) { const best = own.reduce((a, b) => (long(b) > long(a) * 1.05 ? b : a.contains(b) && long(b) > long(a) * .7 ? b : a)); if (long(best) > long(doc.body) * .4) return best; }
  const score = new Map<Element, number>();
  for (const p of doc.querySelectorAll('p,pre,blockquote,li')) {
    const n = squash(p.textContent ?? '').length;
    if (n < 40) continue;
    let up = p.parentElement;
    for (let share = 1; up && share > .1; share /= 2, up = up.parentElement) score.set(up, (score.get(up) ?? 0) + n * share);
  }
  let best: Element = doc.body, most = 0;
  for (const [e, n] of score) if (n > most) { best = e; most = n; }
  return best as HTMLElement;
}
const long = (e: Element): number => [...e.querySelectorAll('p,li,pre')].reduce((n, p) => n + (p.textContent?.length ?? 0), 0);

// cleaning ----------------------------------------------------------------------------------------------------------

const INLINE = new Set(['A', 'STRONG', 'B', 'EM', 'I', 'S', 'DEL', 'INS', 'U', 'CODE', 'KBD', 'SAMP', 'VAR', 'SUB', 'SUP', 'MARK', 'SMALL', 'Q', 'CITE', 'ABBR', 'TIME', 'BR', 'IMG', 'VIDEO', 'WBR', 'SPAN', 'FONT', 'LABEL', 'PICTURE', 'DFN', 'BDI']);
const WHOLE = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'BLOCKQUOTE', 'TABLE', 'FIGURE', 'HR', 'DL', 'DETAILS']);
const KEEP = new Set([...WHOLE, 'A', 'STRONG', 'B', 'EM', 'I', 'S', 'DEL', 'INS', 'U', 'CODE', 'KBD', 'SAMP', 'VAR', 'SUB', 'SUP', 'MARK', 'SMALL', 'Q', 'CITE', 'BR', 'IMG', 'UL', 'OL', 'LI', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'FIGCAPTION', 'CAPTION', 'DT', 'DD', 'SUMMARY']);
const NEVER = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'AUDIO', 'FORM', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'LINK', 'META', 'BASE', 'TITLE', 'HEAD']);

/** The address of something a document shows or points to, if it is one that may be shown. None is none, and not the document itself. */
export function addressIn(raw: string, base: string): string {
  if (!raw.trim()) return '';
  if (/^data:image\/(png|jpeg|gif|webp|avif);/i.test(raw)) return raw;
  if (/^hub:/.test(base) && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) {
    const own = hubAt(base)!.path, [, path, hash] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/s.exec(raw)!, parts = raw.startsWith('/') ? [] : own.split('/').slice(0, -1);
    if (!path) return hash ? hubTo(own, hash) : '';
    for (const p of (() => { try { return decodeURIComponent(path); } catch { return path; } })().split('/')) if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p);
    return hubTo(parts.join('/'), hash);
  }
  try { const u = new URL(raw, /^https?:/.test(base) ? base : undefined); return /^(https?|mailto):$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
}
const shown = (address: string): string => (address.startsWith('data:') ? address : address.startsWith('hub:') ? `/hub/${hubAt(address)!.path.split('/').map(encodeURIComponent).join('/')}` : `/web?u=${encodeURIComponent(address)}`);

const FILM = /\.(mp4|m4v|mov|webm|ogv)$/i, MOVES = /\.(gif|webp|apng)$/i, ends = (address: string): string => address.replace(/[?#].*$/s, '');
/** A film that stands in it: like every other here it plays by itself, without its sound, and is heard when it is pressed. */
function filmIn(e: Element, src: string, base: string): HTMLElement {
  const [w, tall] = [Number(e.getAttribute('width')), Number(e.getAttribute('height'))], poster = addressIn(e.getAttribute('poster') ?? '', base), time = h('span.time'), v = h('video', { title: e.getAttribute('title') || e.getAttribute('alt') || undefined });
  if (w && tall) { v.width = w; v.height = tall; }
  if (poster) v.poster = shown(poster);
  // It keeps its size while it is put away.
  v.addEventListener('loadedmetadata', () => { if (v.videoWidth && !v.width) { v.width = v.videoWidth; v.height = v.videoHeight; } if (Number.isFinite(v.duration)) time.dataset.long = clock(v.duration); });
  return h('span.clip', null, moving(v, { id: src, src: shown(src), size: (w || 1280) * (tall || 720) }), time);
}

function clean(from: Node, base: string): Node | null {
  if (from.nodeType === 3) return document.createTextNode(from.nodeValue ?? '');
  if (!(from instanceof Element) && from.nodeType !== 1) return null;
  const e = from as Element, tag = e.tagName.toUpperCase();
  if (NEVER.has(tag)) return null;
  if (tag === 'MATH') { const tex = e.querySelector('annotation[encoding="application/x-tex"]')?.textContent; return tex ? texNode(tex, e.getAttribute('display') === 'block') : document.createTextNode(e.textContent ?? ''); }
  if (e.classList.contains('tex')) return texNode(e.textContent ?? '', e.classList.contains('block'));
  if (tag === 'VIDEO') {
    const can = document.createElement('video'), all = [e, ...e.querySelectorAll('source')].flatMap((x) => { const src = addressIn(x.getAttribute('src') || x.getAttribute('data-src') || '', base); return /^(https?|hub):/.test(src) ? [{ src, type: x.getAttribute('type') }] : []; }), one = all.find((x) => !x.type || can.canPlayType(x.type)) ?? all[0];
    return one ? filmIn(e, one.src, base) : null;
  }
  const out: HTMLElement | DocumentFragment = KEEP.has(tag) ? document.createElement(tag) : document.createDocumentFragment();
  if (out instanceof HTMLElement) {
    if (tag === 'A') { const href = addressIn(e.getAttribute('href') ?? '', base); if (href) out.setAttribute('href', href); }
    if (tag === 'IMG') {
      const src = addressIn(e.getAttribute('src')?.replace(/^data:image\/(svg|gif)[^]*$/i, '') || e.getAttribute('data-src') || (e.getAttribute('srcset') ?? '').trim().split(/\s/)[0] || '', base);
      if (!src || (Number(e.getAttribute('width')) || 99) < 24) return null;
      if (FILM.test(ends(src))) return filmIn(e, src, base);
      if (MOVES.test(ends(src))) { out.dataset.goes = ''; out.addEventListener('load', () => calmed(out as HTMLImageElement)); }
      out.setAttribute('src', shown(src)); out.dataset.src = src; out.setAttribute('alt', e.getAttribute('alt') ?? ''); out.setAttribute('loading', 'lazy');
      const w = Number(e.getAttribute('width')), tall = Number(e.getAttribute('height'));
      if (w && tall) { out.setAttribute('width', String(w)); out.setAttribute('height', String(tall)); }
      return out;
    }
    if (tag === 'OL' && e.getAttribute('start')) out.setAttribute('start', String(Number(e.getAttribute('start')) || 1));
    if (tag === 'LI' && e.hasAttribute('data-box')) out.dataset.box = e.getAttribute('data-box') ?? '';
    for (const a of ['colspan', 'rowspan']) if ((tag === 'TD' || tag === 'TH') && Number(e.getAttribute(a)) > 1) out.setAttribute(a, String(Math.min(50, Number(e.getAttribute(a)))));
  }
  for (const kid of e.childNodes) { const k = clean(kid, base); if (k) out.appendChild(k); }
  return out;
}

/** Maths is set by a renderer that is only fetched when a document has some. */
function texNode(tex: string, block: boolean): HTMLElement {
  const el = document.createElement('span');
  el.className = block ? 'tex block' : 'tex'; el.textContent = tex;
  void import('./maths.ts').then(({ set }) => set(el, tex, block));
  return el;
}

// blocks ------------------------------------------------------------------------------------------------------------

const SHOWS = 'img, video';
export function blocksIn(root: HTMLElement, base: string, title = ''): Block[] {
  const els: HTMLElement[] = [], names = new Map<HTMLElement, string[]>();
  let run: HTMLElement | null = null, ids: string[] = [];
  // What an address on this page can point to belongs to the next paragraph there is.
  const called = (n: Node, all = true): void => { if (n.nodeType === 1) for (const e of [n as Element, ...(all ? (n as Element).querySelectorAll('[id], a[name]') : [])]) { const id = e.id || (e.tagName === 'A' && e.getAttribute('name')); if (id) ids.push(id); } };
  const add = (el: HTMLElement): void => { els.push(el); if (ids.length) names.set(el, ids); ids = []; };
  const end = (): void => { if (run && (squash(run.textContent ?? '') || run.querySelector(SHOWS))) add(run); run = null; };
  const put = (n: Node | null): void => { if (n && (n.nodeType !== 3 || n.nodeValue?.trim() || run)) { run ??= document.createElement('p'); run.append(n); } };
  const walk = (box: Node): void => {
    for (const kid of box.childNodes) {
      const tag = kid.nodeType === 1 ? (kid as Element).tagName.toUpperCase() : '';
      if (kid.nodeType === 3 || INLINE.has(tag) || (kid as Element).classList?.contains('tex')) { called(kid); put(clean(kid, base)); }
      else if (tag === 'UL' || tag === 'OL') {
        end(); called(kid, false);
        // Every point of a list is a block of its own: one can write under any of them.
        let n = Number((kid as Element).getAttribute('start')) || 1;
        for (const li of (kid as Element).children) { called(li); const got = clean(li, base); if (!got || !squash(got.textContent ?? '') && !(got as Element).querySelector(SHOWS)) continue; const list = document.createElement(tag); if (tag === 'OL') (list as HTMLOListElement).start = n++; list.append(got.nodeName === 'LI' ? got : Object.assign(document.createElement('li'), { textContent: got.textContent })); add(list); }
      } else if (WHOLE.has(tag)) { end(); called(kid); const got = clean(kid, base); if (got instanceof HTMLElement && (tag === 'HR' || squash(got.textContent ?? '') || got.querySelector(SHOWS))) add(got); }
      else if (tag && !NEVER.has(tag)) { end(); called(kid, false); walk(kid); end(); }
    }
  };
  walk(root);
  end();

  if (title && !els.slice(0, 6).some((e) => e.tagName === 'H1')) { const h1 = document.createElement('h1'); h1.textContent = title; els.unshift(h1); }
  for (const el of els) backed(el);
  const used = new Set<string>(), times = new Map<string, number>(), out: Block[] = [];
  let slug = '', heading = '';
  for (const el of els) {
    const text = squash(el.textContent ?? ''), level = /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0;
    if (level) { heading = text; slug = slugify(text, used); }
    let n = 5381;
    for (let i = 0; i < text.length && i < 400; i++) n = ((n * 33) ^ text.charCodeAt(i)) >>> 0;
    const base = `${el.tagName[0].toLowerCase()}${n.toString(36)}`, nth = (times.get(base) ?? 0) + 1;
    times.set(base, nth);
    out.push({ key: nth > 1 ? `${base}-${nth}` : base, el, text, level, slug, heading, ...(names.has(el) ? { ids: names.get(el) } : {}) });
  }
  return out;
}

/** The words of each paragraph, cell and point in one element of their own, so that they can have their own colour behind them. */
function backed(el: HTMLElement): void {
  for (const box of [el, ...el.querySelectorAll<HTMLElement>('p,li,td,th,h1,h2,h3,h4,h5,h6,figcaption,caption,dt,dd,summary,blockquote')]) {
    if (/^(UL|OL|TABLE|DL|FIGURE|DETAILS|HR|PRE)$/.test(box.tagName)) continue;
    let run: HTMLElement | null = null;
    for (const kid of [...box.childNodes]) {
      const inline = kid.nodeType === 3 || (INLINE.has((kid as Element).tagName) && (kid as Element).tagName !== 'IMG' && !(kid as Element).matches('.block, .clip'));
      if (!inline) { run = null; continue; }
      if (!run) { if (kid.nodeType === 3 && !kid.nodeValue!.trim()) continue; run = document.createElement('span'); run.className = 'ink'; box.insertBefore(run, kid); }
      run.append(kid);
    }
  }
}

// Words are found again by their letters: lines of a PDF have no room between them where they meet, and a word may be
// parted there. Of several that are alike it is the one that stands between the same words.
const GAPS = /[\s\u00ad\u2010-]+/g, solid = (s = ''): string => s.replace(GAPS, '');
/** The words either side of some that are selected, in the paragraphs they begin and end in. */
export function beside(on: Range): Pick<Spot, 'before' | 'after'> {
  const side = (n: Node, i: number, first: boolean): string => { const el = (n instanceof Element ? n : n.parentElement)?.closest('.theirs'), r = document.createRange(); if (!el) return ''; r.selectNodeContents(el); if (first) r.setEnd(n, i); else r.setStart(n, i); return r.toString(); };
  return { before: squash(side(on.startContainer, on.startOffset, true).slice(-400)).slice(-40), after: squash(side(on.endContainer, on.endOffset, false).slice(0, 400)).slice(0, 40) };
}
type Said = Pick<Spot, 'exact' | 'before' | 'after'>;
/** Words in one element or over several, as a range in each, whatever the spaces and tags between them. */
export function wordsRange(els: HTMLElement[], { exact, before, after }: Said): Range[] {
  const want = solid(exact), at: [Text, number, number][] = [], gap = /[\s\u00ad\u2010-]/;
  if (!want) return [];
  let text = '';
  els.forEach((el, k) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (let i = 0; i < n.length; i++) if (!gap.test(n.data[i])) { text += n.data[i]; at.push([n, i, k]); } });
  const b = solid(before), a = solid(after), like = (i: number): number => { let n = 0, m = 0; while (n < b.length && b[b.length - 1 - n] === text[i - 1 - n]) n++; while (m < a.length && a[m] === text[i + want.length + m]) m++; return n + m; };
  let best = -1, most = -1;
  for (let i = text.indexOf(want); i >= 0; i = text.indexOf(want, i + 1)) { const n = like(i); if (n > most) { most = n; best = i; } }
  const out: Range[] = [];
  if (best >= 0) for (let i = best, end = best + want.length; i < end;) { let j = i; while (j + 1 < end && at[j + 1][2] === at[i][2]) j++; const r = document.createRange(); r.setStart(at[i][0], at[i][1]); r.setEnd(at[j][0], at[j][1] + 1); out.push(r); i = j + 1; }
  return out;
}
/** Words that end in a paragraph, and may have begun in one before it. */
export function wordsIn(blocks: Block[], b: Block, at: Said): Range[] {
  const one = wordsRange([b.el], at), els = [b.el], want = solid(at.exact).length;
  if (one.length) return one;
  for (let i = blocks.indexOf(b) - 1, much = 0; i >= 0 && much < want; i--) { els.unshift(blocks[i].el); much += solid(blocks[i].el.textContent ?? '').length; }
  return els.length > 1 ? wordsRange(els, at) : one;
}

/** What an address in a document points to: by its name on that page, by what its heading is called here, or as others call that, who leave other signs out. `own`: the address is one of ours. */
export function partOf(blocks: Block[], slug: string, own = false): Block | undefined {
  const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), want = plain(slug), heads = blocks.filter((b) => b.level), by = [(): Block | undefined => blocks.find((b) => b.ids?.includes(slug)), () => heads.find((b) => b.slug === slug)];
  for (const f of own ? by.reverse() : by) { const b = f(); if (b) return b; }
  return want ? heads.find((b) => plain(b.slug) === want) ?? heads.find((b) => plain(b.slug).startsWith(want)) : undefined;
}
/** The block something was written at, though the document has changed since: by its words, then its heading. */
export function blockFor(blocks: Block[], at: Spot | null): Block | undefined {
  if (!at) return undefined;
  return blocks.find((b) => b.key === at.block) ?? (at.exact ? blocks.find((b) => b.text.includes(squash(at.exact!))) : undefined) ?? (at.slug ? blocks.find((b) => b.slug === at.slug && b.level) : undefined);
}

/** A hand is not exact to the letter: over several words, the first and the last are taken whole. Within one word, it is as it was drawn. */
export function wholeWords(r: Range): { range: Range; head: string; tail: string } {
  const range = r.cloneRange(), { startContainer: a, endContainer: b, startOffset: i, endOffset: j } = r, letter = /[\p{L}\p{N}]/u;
  let from = i, to = j;
  if (/\s/.test(r.toString().trim())) {
    const s = a instanceof Text ? a.data : '', t = b instanceof Text ? b.data : '';
    if (s && letter.test(s[i] ?? '')) while (from > 0 && letter.test(s[from - 1])) from--;
    if (t && j > 0 && letter.test(t[j - 1])) while (to < t.length && letter.test(t[to])) to++;
    range.setStart(a, from); range.setEnd(b, to);
  }
  return { range, head: from < i ? (a as Text).data.slice(from, i) : '', tail: to > j ? (b as Text).data.slice(j, to) : '' };
}
