// Reading: any document or page as a run of blocks, each a paragraph, a heading, a picture, a point of a list, so that
// one can write between any two of them. Only words, pictures and tables come through; nothing in them can run.
import { squash } from '../core/bits.ts';
import type { Spot, Thing } from '../core/model.ts';
import { mdToHtml } from '../core/md.ts';

export interface Block {
  /** The same as long as its words are the same, so what was written at it is found again. */
  key: string;
  el: HTMLElement; text: string;
  /** 1 to 6 for a heading. The heading it is under, by the name the hub gives it. */
  level: number; slug: string; heading: string;
}

const kept = new Map<string, Promise<Block[]>>();
export function readable(t: Thing, again = false): Promise<Block[]> {
  const had = kept.get(t.id);
  if (had && !again) return had;
  const work = (async () => {
    const { text, type, base } = await (await fetch(`/read/${t.id}`)).json() as { text: string; type: 'html' | 'md' | 'txt'; base: string };
    if (type === 'txt') return blocksIn(new DOMParser().parseFromString(text.split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join(''), 'text/html').body, base);
    const doc = new DOMParser().parseFromString(type === 'md' ? mdToHtml(text) : text, 'text/html');
    return blocksIn(type === 'md' ? doc.body : article(doc), base, type === 'md' ? '' : doc.title);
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

const INLINE = new Set(['A', 'STRONG', 'B', 'EM', 'I', 'S', 'DEL', 'INS', 'U', 'CODE', 'KBD', 'SAMP', 'VAR', 'SUB', 'SUP', 'MARK', 'SMALL', 'Q', 'CITE', 'ABBR', 'TIME', 'BR', 'IMG', 'WBR', 'SPAN', 'FONT', 'LABEL', 'PICTURE', 'DFN', 'BDI']);
const WHOLE = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'BLOCKQUOTE', 'TABLE', 'FIGURE', 'HR', 'DL', 'DETAILS']);
const KEEP = new Set([...WHOLE, 'A', 'STRONG', 'B', 'EM', 'I', 'S', 'DEL', 'INS', 'U', 'CODE', 'KBD', 'SAMP', 'VAR', 'SUB', 'SUP', 'MARK', 'SMALL', 'Q', 'CITE', 'BR', 'IMG', 'UL', 'OL', 'LI', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'FIGCAPTION', 'CAPTION', 'DT', 'DD', 'SUMMARY']);
const NEVER = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'VIDEO', 'AUDIO', 'FORM', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'LINK', 'META', 'BASE', 'TITLE', 'HEAD']);

/** The address of something a document shows or points to, if it is one that may be shown. */
export function addressIn(raw: string, base: string): string {
  if (/^data:image\/(png|jpeg|gif|webp|avif);/i.test(raw)) return raw;
  if (/^hub:/.test(base) && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) {
    const [path, hash = ''] = raw.split('#'), parts = raw.startsWith('/') ? [] : base.slice(4).split('/').slice(0, -1);
    if (!path) return `${base}${hash ? `#${hash}` : ''}`;
    for (const p of decodeURIComponent(path).split('/')) if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p);
    return `hub:${parts.join('/')}${hash ? `#${hash}` : ''}`;
  }
  try { const u = new URL(raw, /^https?:/.test(base) ? base : undefined); return /^(https?|mailto):$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
}
const shown = (address: string): string => (address.startsWith('data:') ? address : address.startsWith('hub:') ? `/hub/${address.slice(4).split('/').map(encodeURIComponent).join('/')}` : `/web?u=${encodeURIComponent(address)}`);

function clean(from: Node, base: string): Node | null {
  if (from.nodeType === 3) return document.createTextNode(from.nodeValue ?? '');
  if (!(from instanceof Element) && from.nodeType !== 1) return null;
  const e = from as Element, tag = e.tagName.toUpperCase();
  if (NEVER.has(tag)) return null;
  if (tag === 'MATH') { const tex = e.querySelector('annotation[encoding="application/x-tex"]')?.textContent; return tex ? texNode(tex, e.getAttribute('display') === 'block') : document.createTextNode(e.textContent ?? ''); }
  if (e.classList.contains('tex')) return texNode(e.textContent ?? '', e.classList.contains('block'));
  const out: HTMLElement | DocumentFragment = KEEP.has(tag) ? document.createElement(tag) : document.createDocumentFragment();
  if (out instanceof HTMLElement) {
    if (tag === 'A') { const href = addressIn(e.getAttribute('href') ?? '', base); if (href) out.setAttribute('href', href); }
    if (tag === 'IMG') {
      const src = addressIn(e.getAttribute('src')?.replace(/^data:image\/(svg|gif)[^]*$/i, '') || e.getAttribute('data-src') || (e.getAttribute('srcset') ?? '').trim().split(/\s/)[0] || '', base);
      if (!src || (Number(e.getAttribute('width')) || 99) < 24) return null;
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

export function blocksIn(root: HTMLElement, base: string, title = ''): Block[] {
  const els: HTMLElement[] = [];
  let run: HTMLElement | null = null;
  const end = (): void => { if (run && (squash(run.textContent ?? '') || run.querySelector('img'))) els.push(run); run = null; };
  const put = (n: Node | null): void => { if (n && (n.nodeType !== 3 || n.nodeValue?.trim() || run)) { run ??= document.createElement('p'); run.append(n); } };
  const walk = (box: Node): void => {
    for (const kid of box.childNodes) {
      const tag = kid.nodeType === 1 ? (kid as Element).tagName.toUpperCase() : '';
      if (kid.nodeType === 3 || INLINE.has(tag) || (kid as Element).classList?.contains('tex')) put(clean(kid, base));
      else if (tag === 'UL' || tag === 'OL') {
        end();
        // Every point of a list is a block of its own: one can write under any of them.
        let n = Number((kid as Element).getAttribute('start')) || 1;
        for (const li of (kid as Element).children) { const got = clean(li, base); if (!got || !squash(got.textContent ?? '')) continue; const list = document.createElement(tag); if (tag === 'OL') (list as HTMLOListElement).start = n++; list.append(got.nodeName === 'LI' ? got : Object.assign(document.createElement('li'), { textContent: got.textContent })); els.push(list); }
      } else if (WHOLE.has(tag)) { end(); const got = clean(kid, base); if (got instanceof HTMLElement && (tag === 'HR' || squash(got.textContent ?? '') || got.querySelector('img'))) els.push(got); }
      else if (tag && !NEVER.has(tag)) { end(); walk(kid); end(); }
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
    out.push({ key: nth > 1 ? `${base}-${nth}` : base, el, text, level, slug, heading });
  }
  return out;
}

/** The words of each paragraph, cell and point in one element of their own, so that they can have their own colour behind them. */
function backed(el: HTMLElement): void {
  for (const box of [el, ...el.querySelectorAll<HTMLElement>('p,li,td,th,h1,h2,h3,h4,h5,h6,figcaption,caption,dt,dd,summary,blockquote')]) {
    if (/^(UL|OL|TABLE|DL|FIGURE|DETAILS|HR|PRE)$/.test(box.tagName)) continue;
    let run: HTMLElement | null = null;
    for (const kid of [...box.childNodes]) {
      const inline = kid.nodeType === 3 || (INLINE.has((kid as Element).tagName) && (kid as Element).tagName !== 'IMG' && !(kid as Element).classList.contains('block'));
      if (!inline) { run = null; continue; }
      if (!run) { if (kid.nodeType === 3 && !kid.nodeValue!.trim()) continue; run = document.createElement('span'); run.className = 'ink'; box.insertBefore(run, kid); }
      run.append(kid);
    }
  }
}

/** The name the hub gives a heading: the two must agree, for what is written here to land there. */
function slugify(text: string, used: Set<string>): string {
  const s = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  let out = s, n = 2;
  while (used.has(out)) out = `${s}-${n++}`;
  used.add(out);
  return out;
}

/** The block something was written at, though the document has changed since: by its words, then its heading. */
export function blockFor(blocks: Block[], at: Spot | null): Block | undefined {
  if (!at) return undefined;
  return blocks.find((b) => b.key === at.block) ?? (at.exact ? blocks.find((b) => b.text.includes(squash(at.exact!))) : undefined) ?? (at.slug ? blocks.find((b) => b.slug === at.slug && b.level) : undefined);
}
