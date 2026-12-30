// Things, drawn as what they are: a picture is the picture, a film plays, words taken from somewhere are those words, and
// a page is its picture and its name.
import { cut, dayName, LATER, squash } from '../core/bits.ts';
import { itemOf } from '../core/item.ts';
import type { Line, Thing } from '../core/model.ts';
import { GAP, justify, part, px } from '../core/size.ts';
import { told } from '../core/table.ts';
import { plain, read } from '../core/words.ts';
import { clock, h, ink, sign, SIGNS } from './draw.ts';
import { moving, standing, type Clip } from './live.ts';
import { globe, webOf } from './kept.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { passageOf } from './passage.ts';
import { tabKey } from './tabplace.ts';

/** A thing as it may be shown: of a document that is locked in the hub, and of what was taken out of one, only that it is. */
export const veiled = (t: Thing): Thing => (mem.shut.has(t.id) ? { ...t, kind: 'doc', mime: '', title: 'Locked in the hub', words: '', about: '', by: '', site: '', url: '', src: '', tint: [], thumb: 0, of: '', spot: null } : t);
export const smallOf = (t: Thing): string => (t.thumb > 1 && !mem.shut.has(t.id) ? `/small/${t.id}?${t.thumb}` : '');
/** Photographs from a phone and scans, which no window can draw: a copy that it can is asked for, and there is one if there is a small picture. */
const odd = (t: Thing): boolean => /heic|tiff/.test(t.mime);
export const wholeOf = (t: Thing): string => `/thing/${t.id}${odd(t) ? '?drawn' : ''}`;
export const drawable = (t: Thing): boolean => t.kind === 'picture' && (!odd(t) || t.thumb > 1);
export const isSeen = (t: Thing): boolean => t.kind === 'picture' || t.kind === 'film' || (t.kind === 'piece' && !t.words) || (t.kind === 'pdf' && t.thumb > 1);
/** It is somewhere to go rather than something to look at: beside other things it is said on one line. */
export const leads = (t: Thing): boolean => ['page', 'doc', 'pdf', 'file', 'sound'].includes(t.kind);
/** It has a picture of its own to show beside its name: a page's, a document's first page. Of a sound it is only how loud it is. */
export const hasFace = (t: Thing): boolean => leads(t) && t.kind !== 'sound' && !!smallOf(t);
/** Under this many pixels across, a page's picture is a sign or a mark of its site rather than something to look at. */
const SMALL = 200;
/** A page that came with a picture to look at (a post's, a link's): in a line it is that picture, as large as a picture is, with its name and where it is from under it. One whose picture is only a small mark keeps it small beside its name. */
export const shows = (t: Thing): boolean => t.kind === 'page' && hasFace(t) && Math.max(t.w, t.h) >= SMALL;
/** The picture a page came with, as it came: the small one is made from this. */
const faceOf = (t: Thing): string => `/face/${t.id}?${t.thumb}`;
/** How the things of a line are drawn: as what they are; under a line, where a link belongs to that line; or small, where they are said of something. */
export type Drawn = 'whole' | 'under' | 'small';
/** Width over height. */
export function ratio(t: Thing): number {
  if (t.kind === 'piece' && !t.words && t.spot?.w && t.spot.h) { const of = mem.things.get(t.of); return ((of?.w || 4) * t.spot.w) / ((of?.h || 3) * t.spot.h); }
  if (t.w && t.h) return Math.max(.3, Math.min(5, t.w / t.h));
  return t.kind === 'film' ? 16 / 9 : t.kind === 'pdf' ? .76 : t.kind === 'sound' ? 4 : 1.4;
}
/** What to call it: a table without a name goes by its columns. */
export const nameOf = (it: Thing): string => { const t = veiled(it); return t.title || (t.mime === 'table' ? cut(told(t.words)[0].map((c) => squash(plain(c))).filter(Boolean).join(', '), 60) || 'a table' : t.words ? cut(squash(t.words), 60) : { picture: 'a picture', film: 'a film', sound: 'a sound', pdf: 'a PDF', doc: 'a document', page: t.site || 'a page', piece: 'a part', file: 'a file' }[t.kind]); };
/** Where it is from, in a few words. */
export const fromOf = (it: Thing): string => {
  const t = veiled(it), of = t.of ? mem.things.get(t.of) : undefined, at = t.spot?.t !== undefined ? clock(t.spot.t) : t.spot?.page ? `p. ${t.spot.page}` : '';
  // The heading it stands under there, unless the page is called that.
  const page = of ? nameOf(of) : t.title || t.site, head = t.kind === 'piece' && t.spot?.heading && !page.includes(t.spot.heading) ? cut(t.spot.heading, 60) : '';
  return [t.kind === 'piece' ? cut(page, 70) : t.by || t.site, head, at].filter(Boolean).join(', ');
};
export const placeName = (to: string): string => {
  const id = to.slice(2);
  if (to === 'edge') return 'the edge';
  // One without a name goes by its first words.
  if (to[0] === 'o') return `about ${placeName(`l:${id}`)}`;
  if (to[0] === 'l') { const l = mem.libraries.get(id); return !l ? '' : l.name || cut(mem.page(to).map(({ line }) => (itemOf(mem, line.words) ? '' : squash(plain(line.words, inner)))).find(Boolean) ?? '', 40) || 'New outline'; }
  if (to[0] === 't') { const t = mem.things.get(id); return t ? nameOf(t) : ''; }
  if (to[0] === 'n') return cut(plain(mem.lines.get(id)?.words ?? '', inner), 60) || 'a line';
  return id;
};
/** What a page is called over it (its bar, its window): a day is where what was saved for later stands, and is called so, as on its tab. */
export const pageName = (to: string): string => (to[0] === 'd' ? LATER : placeName(to));
/** A name in what something is named by: only of what has one of its own, since two could name each other. */
const inner = (to: string): string => (to[0] === 'l' ? mem.libraries.get(to.slice(2))?.name ?? '' : /^[no]/.test(to) ? '' : placeName(to));
/** What a place is called on its tab, on its window and wherever it is one of several: the Library and the settings by their names, and a day's page, which is no outline, never by its date. */
export const tabName = (place: string): string => { const k = tabKey(place), t = place[0] === 't' ? mem.things.get(place.slice(2)) : undefined; return k === 'wall' ? 'Library' : k === 'looks' ? 'Settings' : k === 'days' ? LATER : (t ? nameOf(t) : placeName(place)) || 'Untitled'; };
export const wordsOf = (l: Line | undefined): string => (l ? plain(l.words, placeName) : '');

/** Words with their marks, only to look at. */
export const marked = (words: string): Node[] => read(words).map((r) => {
  let n: Node = document.createTextNode(r.to ? placeName(r.to) : r.text);
  for (const [k, tag] of [['c', 'code'], ['m', 'mark'], ['s', 's'], ['i', 'em'], ['b', 'strong']] as const) if (r[k]) n = h(tag, null, n);
  if (r.z) n = h('span', { 'data-z': String(r.z), style: { fontSize: `${r.z}em` } }, n);
  return r.href ? h('a', { href: r.href }, n) : n;
});

/** A picture, by its address. Of some kinds only the file knows whether they move: these are given as they are, or, where all is to stand still, standing still. */
const image = (t: Thing, src: string, props: Record<string, unknown> = {}): HTMLImageElement => { const may = /^image\/(gif|webp|png|avif)$/.test(t.mime); return h('img', { src: may ? standing(src) : src, 'data-moves': may, alt: '', draggable: 'false', ...props }); };
/** A film that is kept here, or in the hub, plays by itself. One that is only on the web waits until it is pressed: it plays then where it stands, passed on by the app from its site. */
const clipOf = (t: Thing): Clip | null => (t.kind === 'film' && (t.file || /^hub:/.test(t.url)) && !mem.shut.has(t.id) ? { id: t.id, src: wholeOf(t), size: (t.w || 1280) * (t.h || 720) } : null);
/** What a film has on it, and that it plays. */
export function filmed<E extends HTMLElement>(el: E, t: Thing): E {
  el.append(h('button.play', { 'aria-label': `Play ${nameOf(t)}` }, sign(SIGNS.play)), h('span.time', null, t.secs ? clock(t.secs) : ''));
  const clip = clipOf(t);
  if (!clip) return el;
  el.classList.add('goes');
  return moving(el, clip);
}
/** A small picture of a thing among words. One that moves, moves there too. */
export const tiny = (t: Thing, props: Record<string, unknown> = {}): HTMLElement => { const clip = clipOf(t); return clip ? moving(h('video', { poster: smallOf(t), ...props }), clip) : image(t, smallOf(t), props); };

/** The picture of a thing: the small one where it is shown small, the whole one where it is large. */
export function pictureOf(t: Thing, large = false): HTMLElement | null {
  if (mem.shut.has(t.id)) return null;
  if (t.kind === 'piece' && !t.words && t.spot?.w && t.spot.h) {
    // Part of a picture: the picture itself, with only that part of it in the frame.
    const of = mem.things.get(t.of), { x = 0, y = 0, w, h: tall } = t.spot;
    return !of ? null : h('div.crop', null, image(of, wholeOf(of), { style: { width: `${100 / w}%`, height: `${100 / tall}%`, left: `${-100 * x / w}%`, top: `${-100 * y / tall}%` } }));
  }
  const small = smallOf(t), whole = drawable(t) ? wholeOf(t) : '';
  const src = large ? whole || small : small || whole;
  return src ? image(t, src, { alt: nameOf(t), decoding: 'async', loading: large ? 'eager' : 'lazy' }) : null;
}

/** The words of a passage: they can be selected, so a press on them does not take the item along. */
export const QUOTED = '.thing.piece :is(blockquote, pre)';
/** Whether a point is on written words of what is there: on a letter, not on the room beside, between or around them. */
export function onWords(target: EventTarget | null, x: number, y: number): boolean {
  if (!(target instanceof Element)) return false;
  for (const n of target.childNodes) {
    if (n.nodeType !== Node.TEXT_NODE || !n.nodeValue!.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    if ([...r.getClientRects()].some((b) => x >= b.left - 2 && x <= b.right + 2 && y >= b.top && y <= b.bottom)) return true;
  }
  return false;
}
/**
 * A passage is taken hold of anywhere but on its words: by its bar at the left, by the room around and between its
 * paragraphs, at the end of a short line, by the line under it that says where it is from. A press on the words
 * themselves selects them, and the item is not carried then. The pointer says which it will be: the one for words over
 * words, the open hand elsewhere.
 */
export function selects(el: HTMLElement): HTMLElement {
  const words = (e: MouseEvent): boolean => !!(e.target as Element).closest?.('blockquote, pre') && !(e.target as Element).closest?.('a, button') && onWords(e.target, e.clientX, e.clientY);
  el.addEventListener('mousedown', (e) => { if (e.button || !words(e)) return; el.draggable = false; addEventListener('mouseup', () => { el.draggable = true; }, { once: true, capture: true }); });
  el.addEventListener('mousemove', (e) => { if (!e.buttons) el.classList.toggle('onwords', words(e)); }, { passive: true });
  return el;
}
/** Where something is on the web, as an address one can read: its host, and the way there cut short. The whole of it is behind the link. */
export function addressOf(t: Thing): string {
  if (!/^https?:/.test(t.url)) return t.site;
  try { const u = new URL(t.url), path = decodeURI(u.pathname).replace(/\/$/, ''); return u.hostname.replace(/^www\./, '') + (path.length > 22 ? `${path.slice(0, 20)}…` : path); } catch { return t.site; }
}
/** The words of something with where they are from as a second line: what "Copy" puts on the clipboard. */
export function saidOf(it: Thing): string {
  const t = veiled(it), from = [fromOf(t), /^https?:/.test(t.url) ? t.url : ''].filter(Boolean).join(' · ');
  return [t.mime === 'table' ? t.words : textOf(t.words) || nameOf(t), from].filter(Boolean).join('\n');
}
const textOf = (words: string): string => words.replace(/\\([\\*_~=`[\]{}])/g, '$1');
/** "Copy", in words: it says "Copied" in its place for a moment. */
export function copier(text: () => string, cls = ''): HTMLElement {
  const el = h('button', { class: `copies ${cls}`.trim(), type: 'button', title: 'Copy the words, with where they are from' }, 'Copy');
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); void navigator.clipboard.writeText(text()).then(() => { el.textContent = 'Copied'; el.classList.add('done'); setTimeout(() => { el.textContent = 'Copy'; el.classList.remove('done'); }, 1400); }, () => { el.textContent = 'Not copied'; setTimeout(() => { el.textContent = 'Copy'; }, 1400); }); });
  for (const k of ['mousedown', 'dblclick'] as const) el.addEventListener(k, (e) => e.stopPropagation());
  return el;
}
/**
 * Under words that were taken from somewhere: where from. Its name opens Outline's own page of it at those words (the page
 * it stands in hears the press); the globe beside it opens the live page in the browser. On a tile, "Copy" as well.
 */
function under(t: Thing, tile: boolean): HTMLElement {
  const of = t.of ? mem.things.get(t.of) : undefined, from = fromOf(t), web = webOf(t);
  return h('figcaption', null, of && !of.gone && !mem.shut.has(of.id) ? h('a.from', { role: 'button', tabindex: '-1', 'data-back': of.id, title: `Open ${cut(nameOf(of), 60)} in Outline, at these words` }, from || nameOf(of)) : from ? h('span.ink', null, from) : null, web && !tile ? globe(t, 'capweb') : null, tile ? copier(() => saidOf(t)) : null);
}

/** A thing as it stands in a line, on the wall or at the edge. The page decides how large; this decides what is in it. */
/** `card`: its small picture with its name and where it is from beside it, also of what is else shown as its picture alone (a PDF). */
export function draw(t: Thing | undefined, { large = false, tile = false, card = false }: { large?: boolean; tile?: boolean; card?: boolean } = {}): HTMLElement {
  if (!t || t.gone) return h('figure.thing.lost', null, ink('thrown away'));
  t = veiled(t);
  const el = h(`figure.thing.${t.kind}`, { 'data-thing': t.id, draggable: 'true', tabindex: '-1', title: tile ? nameOf(t) : (t.kind === 'piece' && t.about) || undefined }), pic = pictureOf(t, large);
  if (t.tint.length) el.style.setProperty('--tint', t.tint[0]);
  if (t.kind === 'piece' && t.words) {
    selects(el);
    if (t.mime === 'table') { el.classList.add('table'); el.append(h('table', null, told(t.words).map((row, i) => h('tr', null, row.map((c) => h(i ? 'td' : 'th', null, ink(marked(c))))))), ...(t.of || tile ? [under(t, tile)] : [])); }
    else if (/^code\//.test(t.mime)) { el.classList.add('code'); el.append(h('pre', null, t.words), under(t, tile)); } else el.append(h('blockquote', null, passageOf(t, { short: tile }) ?? ink(t.words)), under(t, tile));
    if (t.words.length > 240 && tile) el.classList.add('long');
  } else if (isSeen(t) && !card) {
    if (pic) el.append(pic); else el.append(h('span.name', null, ink(nameOf(t))));
    if (t.kind === 'film') filmed(el, t);
    if (t.kind === 'pdf' && pic) el.append(h('span.name', null, ink(nameOf(t))));
  } else {
    // A page, a document, a sound, a file: its picture if it has one, and its name.
    if (pic) el.append(h('div.face', null, pic));
    el.append(calledOf(t, tile, !!pic));
    if (t.kind === 'sound') el.append(h('button.play', { 'aria-label': `Play ${nameOf(t)}` }, sign(SIGNS.play)));
  }
  return el;
}

/** What a page, a document, a sound or a file is called, what it says of itself, and where it is from, with the arrow to more from there. */
const calledOf = (t: Thing, tile = false, pic = false): HTMLElement => h('div.said', null, h('strong', null, ink(cut(nameOf(t), 140))), t.about && (!tile || !pic) ? h('p', null, ink(cut(t.about, tile ? 400 : 180))) : null, h('small', null, ink([t.kind === 'sound' && t.secs ? clock(t.secs) : '', addressOf(t) || (t.kind === 'doc' ? 'document' : t.kind === 'pdf' ? 'PDF' : t.kind === 'file' ? t.mime.split('/').pop() : '')].filter(Boolean).join(' · ')), !tile && t.site && t.site !== 'hub' ? moreFrom(t) : null));
/** A page by its picture, in a line: the picture in its own proportions, and under it its name, where it is from, and the arrow to more from there. `whole`: the picture as it came; else the small one, which is there at once. */
function shown(t: Thing, whole: boolean): HTMLElement {
  const el = h('figure.thing.page.posted', { 'data-thing': t.id, draggable: 'true', tabindex: '-1' }, h('div.face', { style: { aspectRatio: String(ratio(t)) } }, image(t, whole ? faceOf(t) : smallOf(t), { alt: nameOf(t), decoding: 'async' })), calledOf(t));
  if (t.tint.length) el.style.setProperty('--tint', t.tint[0]);
  return el;
}
/** Beside where something is from: more from there, in the Library (the page it stands in hears the press). */
const moreFrom = (t: Thing): HTMLElement => h('button.more', { 'aria-label': `More from ${t.site}`, title: `More from ${t.site}, in the Library` }, sign(SIGNS.onward));

/** On one line: what it is called, and where it is from. */
export function lead(t: Thing): HTMLElement {
  if (t.gone) return draw(t);
  t = veiled(t);
  const from = [t.kind === 'sound' && t.secs ? clock(t.secs) : '', t.site && t.site !== nameOf(t) ? t.site : t.kind === 'pdf' ? 'PDF' : t.kind === 'file' ? t.mime.split('/').pop() ?? '' : ''].filter(Boolean).join(' · ');
  return h(`figure.thing.lead.${t.kind}`, { 'data-thing': t.id, draggable: 'true', tabindex: '-1', title: /^https?:/.test(t.url) ? t.url : undefined }, t.kind === 'sound' ? h('button.go', { 'aria-label': `Play ${nameOf(t)}` }, sign(SIGNS.play)) : null, h('span.ink', null, t.kind === 'sound' ? null : sign(SIGNS.to), cut(nameOf(t), 120)), from ? h('small', null, ink(from)) : null);
}

/** How wide each is: as it was made by hand here, `wide`; else as they fit, a lone one no larger than it is. */
function widths(seen: Thing[], alone: boolean, width: number, wide: Record<string, number>, most: number, small: boolean): number[] {
  const usual = small ? seen.map((t) => Math.min(width, (alone ? 150 : 96) * ratio(t))) : alone ? [Math.min(width, seen[0].w && (seen[0].kind === 'picture' || shows(seen[0])) ? seen[0].w : width, 460 * ratio(seen[0]))] : justify(seen.map(ratio), width, Math.min(230, width / 2.4), GAP).map((s) => s.w);
  return seen.some((t) => wide[t.id]) ? seen.map((t, i) => px(Math.min(most, wide[t.id] ?? part(usual[i], width)), width) - .02) : usual;
}
/** How wide an element is, in whole pixels that are really there. */
export const widthOf = (el: Element): number => Math.floor(el.getBoundingClientRect().width);
/** Wider than this, a page's picture is drawn from the one it came with: the small one would be soft on a screen of two dots to the point. */
const CRISP = 300;
/** Pictures that were asked for and did not come (their site refuses, their file is away), as they were then: said on a line until there is one to show. */
const none = new Set<string>();
const asIs = (t: Thing): string => `${t.id}.${t.thumb}.${t.file}`;
/** The things of a line, laid out for the width there is. What is there already is only made larger or smaller. */
export function layRow(box: HTMLElement, things: string[], width: number, wide: Record<string, number> = {}, most = 1, as: Drawn = 'whole'): void {
  const all = things.flatMap((id) => mem.things.get(id) ?? []).map(veiled), hid = (t: Thing): boolean => mem.own.hid.includes(t.id), lacks = (t: Thing): boolean => none.has(asIs(t)), posted = (t: Thing): boolean => as !== 'small' && shows(t), large = (t: Thing): boolean => !hid(t) && !lacks(t) && (posted(t) || (isSeen(t) && (as === 'whole' || t.kind !== 'pdf' || !!wide[t.id]))), seen = all.filter(large), rest = all.filter((t) => !large(t)),
    // Beside other things a link is said on one line. One that came with a picture is that picture, with its name under it; only said of something else, or with no more than a small mark for a picture, it shows it small beside its name.
    line = (t: Thing): boolean => hid(t) || lacks(t) || (as !== 'whole' && leads(t) && !hasFace(t)), w = widths(seen, seen.length === 1 && !rest.length, width, wide, most, as === 'small');
  // Put beside one another by hand (each has its part of the width): every kind stands in the row then, a link, a passage or a sound beside a picture, in the order of the line.
  const rowed = as !== 'small' && all.length > 1 && all.some((t) => !large(t) && !hid(t) && wide[t.id] > 0);
  const cells = (): void => {
    box.classList.toggle('rowed', rowed);
    if (!rowed) return;
    all.forEach((t, i) => { const el = box.querySelector<HTMLElement>(`[data-thing="${CSS.escape(t.id)}"]`); if (!el) return; el.style.order = String(i); if (!large(t)) el.style.width = wide[t.id] > 0 && !hid(t) ? `${(px(Math.min(most, wide[t.id]), width) - .02).toFixed(2)}px` : '100%'; });
  };
  const key = as + (rowed ? 'rowed' : '') + all.map((t) => `${t.id}.${t.thumb}.${t.w}x${t.h}.${t.title}.${t.gone}.${t.kind}.${t.secs}.${t.about.length}.${t.words.length}.${hid(t)}.${t.file}.${lacks(t)}`).join();
  if (box.dataset.key === key && box.firstChild) { seen.forEach((t, i) => { const el = box.firstElementChild!.children[i] as HTMLElement; el.style.width = `${w[i].toFixed(2)}px`; if (w[i] > (posted(t) ? CRISP : 420)) sharp(el, t); }); cells(); return; }
  box.dataset.key = key; box.classList.toggle('slim', as !== 'whole' && !seen.length && all.every(line));
  const playing = box.querySelector('video');
  const seenBox = h('div.seen', null, seen.map((t, i) => { const post = posted(t), el = post ? shown(t, w[i] > CRISP) : draw(t, { large: w[i] > 420 }); el.style.width = `${w[i].toFixed(2)}px`; if (!post) el.style.aspectRatio = String(ratio(t));
    // The whole picture did not come: its small one does. Neither: it is a line with its name, not an empty frame.
    const img = t.kind === 'picture' || post ? el.querySelector('img') : null;
    img?.addEventListener('error', () => { const small = smallOf(t); if (small && !img.src.endsWith(small)) { img.src = small; return; } none.add(asIs(t)); layRow(box, things, width, wide, most, as); });
    return el;
  }));
  box.replaceChildren(...(seen.length ? [seenBox] : []), ...rest.map((t) => (line(t) ? lead(t) : draw(t, { card: leads(t) }))));
  cells();
  if (playing) box.dispatchEvent(new CustomEvent('redrawn', { bubbles: true }));
}
/** The things of a line that one can stand beside, in the order they are seen in: each a figure. */
export function cellsOf(row: Element): HTMLElement[] {
  const all = [...row.querySelectorAll<HTMLElement>(':scope > [data-thing], :scope > .seen > [data-thing]')];
  return row.classList.contains('rowed') ? all.sort((a, b) => Number(a.style.order) - Number(b.style.order)) : all;
}
/** What is shown as a picture whatever stands with it: those lie side by side without being told to. */
export const pictured = (t: Thing): boolean => isSeen(t) || shows(t);
/** The small picture is changed for the whole one when it has become large, once that is ready to be seen. */
function sharp(el: HTMLElement, t: Thing): void {
  const post = el.classList.contains('posted'), img = el.querySelector<HTMLImageElement>(post ? ':scope > .face > img' : ':scope > img'), whole = post ? image(t, faceOf(t)) : drawable(t) ? image(t, wholeOf(t)) : null;
  if (!img || !whole || img.dataset.whole || img.src === whole.src) return;
  img.dataset.whole = '1';
  void whole.decode().then(() => { img.src = whole.src; }, () => {});
}

/** A picture of what is being dragged, small, the way it would look on the table. */
export function carried(things: string[], words: string): HTMLElement {
  const first = things.map((id) => mem.things.get(id)).find((t) => t && smallOf(t)), el = h('div.carried', null, first ? image(first, smallOf(first)) : ink(cut(words || placeName(`t:${things[0]}`), 80)));
  if (things.length > 1) el.append(h('b', null, things.length));
  return el;
}

/** A name in a line, drawn as what it is the name of: an outline in its colour, with its mark; a day; a line; a thing. */
export function named(el: HTMLElement): HTMLElement {
  const to = el.dataset.to!, lib = to[0] === 'l' ? mem.libraries.get(to.slice(2)) : undefined;
  if (lib) el.style.setProperty('--h', String(hueOf(lib)));
  el.replaceChildren(...(lib ? [h('i.mark')] : []), to[0] === 'd' ? dayName(to.slice(2)) : placeName(to) || '…');
  return el;
}
/** The name of a place, to rest on, press or take along, and no longer than a name should be. */
export function nameFor(to: string): HTMLElement {
  const el = named(h(`a.place.${to[0] === 'l' ? 'library' : 'other'}`, { 'data-to': to, draggable: 'true' })), last = el.lastChild!;
  last.textContent = cut(last.textContent!, 48);
  return el;
}
