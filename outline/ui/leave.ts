// What leaves the page: copied, cut, carried into another app, or taken as a file. There is nothing to choose for the
// first three: what is selected, or lies under the pointer, goes as what it is, with its form, its pictures and its sources.
import { placed, unbarred, type Part } from '../core/bars.ts';
import { dayName, dayOf, squash } from '../core/bits.ts';
import { fromHtml } from '../core/in.ts';
import { leaves } from '../core/item.ts';
import { notesOn, noteWords } from '../core/life.ts';
import type { Thing } from '../core/model.ts';
import { fairKey, leaving, needsFair, type Leaf, type Leaving, type Note } from '../core/out.ts';
import { typed } from '../core/words.ts';
import { apps, sendTo } from './apps.ts';
import { h, ink } from './draw.ts';
import { copyMarkdown, formatted } from './passage.ts';
import { mem } from './memory.ts';
import { shell } from './shell.ts';
import { drawable, hasFace, nameOf, placeName, smallOf, wholeOf } from './things.ts';

/** What another page of ours reads of a copy: the lines themselves, so that they stand there as the same ones. */
export interface Ours { lines: Leaf[]; /** Only some words of a line. */ inline?: boolean; cut?: boolean; /** Words of something that was being read. */ quote?: { words: string; of: string; /** Of a PDF. */ page?: number } }

// as other apps take it ---------------------------------------------------------------------------------------------

/** A copy and a drag cannot wait, so this doesn't either: the app is asked, and answers within the same moment. */
function clip(lines: Leaf[], title: string, most?: number): { html: string; text: string; rtf: string } {
  const x = new XMLHttpRequest();
  x.open('POST', '/api/out', false);
  x.send(JSON.stringify({ as: 'clip', lines, title, most }));
  return JSON.parse(x.responseText) as { html: string; text: string; rtf: string };
}
const quoted = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function give(dt: DataTransfer, own: Ours, { title = '', drag = false }: { title?: string; drag?: boolean } = {}): void {
  const c = clip(own.lines, title, drag ? 8 << 20 : undefined), words = own.inline ? /^<p>([^]*)<\/p>$/.exec(c.html)?.[1] : undefined, tag = words === undefined ? 'div' : 'span';
  const html = `<${tag} data-outline="${quoted(JSON.stringify(own))}">${words ?? c.html}</${tag}>`;
  dt.setData('text/html', html);
  dt.setData('text/plain', c.text);
  // The app can put rich text beside it, which Word and Pages take with the pictures.
  if (!drag) shell?.copy({ html, text: c.text, rtf: c.rtf });
}
/** What was copied from a page of ours, if it was. */
export function ours(html: string): Ours | null {
  if (!html.includes('data-outline=')) return null;
  try {
    const o = JSON.parse(new DOMParser().parseFromString(html, 'text/html').querySelector<HTMLElement>('[data-outline]')!.dataset.outline!) as Ours;
    return Array.isArray(o.lines) && o.lines.every((l) => typeof l.words === 'string' && Array.isArray(l.things)) ? o : null;
  } catch { return null; }
}

/** The lines of a page, as they stand, with those of the outlines that stand open there. */
export const leavesOf = (page: string): Leaf[] => leaves(mem, page);
/** Words of a page that is being read, with their headings and lists, and none of the colours they stood in. */
export function read(range: Range, of: string): Ours {
  const box = document.createElement('div');
  box.append(range.cloneContents());
  const words = squash(range.toString()), all = fromHtml(box.innerHTML);
  if (all.length < 2 && !all[0]?.look) return { lines: [{ words: all[0]?.words ?? typed(words), look: '', depth: 0, things: [] }], inline: true, ...(words.split(' ').length > 3 ? { quote: { words: range.toString().trim(), of } } : {}) };
  return { lines: all.map((p) => ({ words: p.table ? p.table.map((r) => r.join('\t')).join('\n') : p.words, look: p.look, depth: p.depth, things: [] })), quote: { words: range.toString().replace(/\n{3,}/g, '\n\n').trim(), of } };
}

/** What a page says of where it is from, for the foot of it and for the numbers in it. The same as when it leaves. */
export const sources = (page: string): Leaving => leaving({ thing: (id) => (mem.shut.has(id) ? undefined : mem.things.get(id)), name: placeName, picture: () => null }, leavesOf(page));

// pictures, made ready ----------------------------------------------------------------------------------------------

const made = new Map<string, Promise<void>>();
const notesFor = (t: Thing, line: string): Note[] => notesOn(mem, t.id, line).shown.map(({ line: l }) => ({ x: l.at!.x!, y: l.at!.y ?? 0, words: noteWords(mem, l), ...(l.size === 1 ? {} : { size: l.size }) }));
/** Some pictures other apps can't read, and what is written on them would stay behind: those are drawn once more, before they are asked for. */
export async function ready(lines: Leaf[], web = false): Promise<void> {
  const all: Promise<void>[] = [];
  for (const l of lines) for (const id of l.things) {
    const t = mem.things.get(id);
    // What is a card in the page leaves with its picture too: a page's, a PDF's first page.
    if (!t || t.gone || mem.shut.has(id) || !(['picture', 'film'].includes(t.kind) || (t.kind === 'piece' && !t.words) || hasFace(t) || (t.kind === 'pdf' && smallOf(t)))) continue;
    const notes = web ? [] : notesFor(t, l.id ?? ''), key = fairKey(notes), name = `${id}-${key}`;
    if (!notes.length && !needsFair(t, web)) continue;
    if (!made.has(name)) made.set(name, draw(t, notes).then(async (c) => { const b = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', .88)), at = parts.get(c); if (b) await fetch(`/fair?id=${id}&k=${key}${at ? `&at=${[at.x, at.y, at.w, at.h].map((v) => v.toFixed(4)).join(',')}` : ''}`, { method: 'POST', body: b }); }).catch(() => { made.delete(name); }));
    all.push(made.get(name)!);
  }
  await Promise.all(all);
}
const WIDE = 1800;
/** Of a film's frame drawn without its black bars: the part of the whole that was drawn. */
const parts = new WeakMap<HTMLCanvasElement, Part>();
async function draw(t: Thing, notes: Note[]): Promise<HTMLCanvasElement> {
  const of = t.kind === 'piece' ? mem.things.get(t.of)! : t, img = new Image(), whole = drawable(of);
  // A page's picture as it came, where that is kept: the small one would be soft on paper.
  img.src = whole ? wholeOf(of) : of.kind === 'page' && hasFace(of) ? `/face/${of.id}?${of.thumb}` : smallOf(of);
  await img.decode().catch(() => { img.src = smallOf(of); return img.decode(); });
  const at = t.kind === 'piece' && t.spot?.w ? t.spot : t.kind === 'film' ? shown(img) : { x: 0, y: 0, w: 1, h: 1 }, w0 = img.naturalWidth * at.w!, h0 = img.naturalHeight * at.h!, k = Math.min(1, WIDE / w0), c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, at.x! * img.naturalWidth, at.y! * img.naturalHeight, w0, h0, 0, 0, c.width, c.height);
  // What is written on a film stands on its whole frame: here, on the part of it that is left.
  const cut = t.kind === 'film' && (at.w! < 1 || at.h! < 1) ? at as Part : undefined;
  if (cut) parts.set(c, cut);
  if (notes.length) await writeOut(g, c, notes.map((n) => placed(n, cut)));
  return c;
}
/** The part of a film's frame that is the picture, without the black bars it was packed in: parts of its width and height. */
function shown(img: HTMLImageElement): { x: number; y: number; w: number; h: number } {
  const w = img.naturalWidth, tall = img.naturalHeight, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  c.width = w; c.height = tall;
  g.drawImage(img, 0, 0);
  const p = unbarred(g.getImageData(0, 0, w, tall).data, w, tall);
  return { x: p.x / w, y: p.y / tall, w: p.w / w, h: p.h / tall };
}
/** The words on it, tight on their colour, as large beside the picture as they are on the page. */
async function writeOut(g: CanvasRenderingContext2D, c: HTMLCanvasElement, notes: Note[]): Promise<void> {
  const probe = h('div.page', { style: { position: 'fixed', left: '-9999px', height: '0' } }, h('div.writing', null, h('div.note', null, ink('x'))));
  document.body.append(probe);
  const s = getComputedStyle(probe.querySelector('.ink')!), usual = parseFloat(s.fontSize) * c.width / Math.min(660, Math.max(420, c.width)), font = (px: number): string => `${s.fontWeight} ${px}px ${s.fontFamily}`, ink_ = s.color, on = s.backgroundColor;
  await document.fonts.load(font(usual));
  probe.remove();
  g.textBaseline = 'alphabetic';
  for (const n of notes) {
    const px = usual * (n.size ?? 1);
    g.font = font(px);
    const right = n.x > .62, room = (right ? n.x : 1 - n.x) * c.width, rows: string[] = [];
    for (const line of textOf(n.words).split('\n')) { let row = ''; for (const w of line.split(/(?<=\s)/)) { if (row && g.measureText((row + w).trimEnd()).width > room) { rows.push(row.trimEnd()); row = w; } else row += w; } rows.push(row.trimEnd()); }
    rows.forEach((r, i) => { const { width: w, fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText(r), x = right ? n.x * c.width - w : n.x * c.width, y = n.y * c.height + i * px * 1.38; if (!r) return; g.fillStyle = on; g.fillRect(x, y, w, up + down); g.fillStyle = ink_; g.fillText(r, x, y + up); });
  }
}
const textOf = (words: string): string => { const d = document.createElement('div'); d.textContent = words; return d.textContent.replace(/\\([\\*_~=`[\]{}])/g, '$1'); };

/** A picture by itself on the clipboard: the picture, and for a page of words its name and where it is from. */
export async function copyThing(t: Thing, line = ''): Promise<void> {
  const leaf: Leaf = { id: line, words: '', look: '', depth: 0, things: [t.id] }, seen = t.kind === 'picture' || t.kind === 'film' || (t.kind === 'piece' && !t.words);
  const said = (): { html: string; text: string } => { const c = clip([leaf], ''); return { html: `<div data-outline="${quoted(JSON.stringify({ lines: [leaf] } satisfies Ours))}">${c.html}</div>`, text: t.words || t.src || t.url || nameOf(t) }; };
  const text = async (what: 'html' | 'text'): Promise<Blob> => { await ready([leaf]); return new Blob([said()[what]], { type: what === 'html' ? 'text/html' : 'text/plain' }); };
  const png = async (): Promise<Blob> => { const c = await draw(t, notesFor(t, line)); return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png')); };
  await navigator.clipboard.write([new ClipboardItem({ ...(seen ? { 'image/png': png() } : {}), 'text/html': text('html'), 'text/plain': text('text') })]);
}

// as a file ---------------------------------------------------------------------------------------------------------

export type As = 'docx' | 'rtf' | 'html' | 'md' | 'pdf';
const NAMES: [As, string][] = [['docx', 'Word'], ['html', 'Web page'], ['pdf', 'PDF'], ['rtf', 'Rich text'], ['md', 'Markdown']];
interface Made { url: string; name: string; mime: string }

function make(page: string, as: Exclude<As, 'pdf'>, print = false): Made {
  const x = new XMLHttpRequest(), title = page[0] === 'd' ? dayName(page.slice(2), dayOf(0)) : placeName(page);
  x.open('POST', '/api/out', false);
  x.send(JSON.stringify({ as, page, lines: leavesOf(page), title, beside: as !== 'docx', print, look: as === 'html' ? look() : undefined }));
  return JSON.parse(x.responseText) as Made;
}
/** A web page and a PDF are in the page's own colours, unless one would rather have them on white: asked once, kept on this computer. */
const WHITE = 'out white';
export const onWhite = (): boolean => localStorage.getItem(WHITE) === '1';
/** The colours and letters it is in now, for a page that keeps them. On white, the letters only. */
function look(): { css: string; faces: string } {
  const s = getComputedStyle(document.documentElement), css = [...(onWhite() ? [] : ['--paper', '--ink', '--muted', '--line', '--mine', '--mine-ink', '--read', '--read-ink']), '--own', '--theirs'].map((k) => [k, s.getPropertyValue(k).trim()]).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';');
  const used = [s.getPropertyValue('--own'), s.getPropertyValue('--theirs')].map((f) => /"(o-[\w-]+)"/.exec(f)?.[1]).filter(Boolean), faces: string[] = [];
  for (const sheet of document.styleSheets) for (const r of sheet.cssRules) if (r instanceof CSSFontFaceRule && used.includes(r.style.getPropertyValue('font-family').replace(/["']/g, ''))) faces.push(r.cssText);
  return { css, faces: faces.join('\n') };
}
export async function save(page: string, as: As): Promise<void> {
  // A PDF is the web page, printed: what is written on a picture is words over it there too, so it wants the picture without them.
  await ready(leavesOf(page), as === 'html' || as === 'pdf');
  if (as === 'pdf') { await print(page); return; }
  const f = make(page, as), a = h('a', { href: f.url, download: f.name });
  document.body.append(a); a.click(); a.remove();
}
/** A page of paper is the web page, printed: by the app to a file, by a browser through its own window. */
async function print(page: string): Promise<void> {
  const f = make(page, 'html', true);
  if (shell) { shell.pdf(f.url, f.name.replace(/\.html$/, '.pdf')); return; }
  const frame = h('iframe', { src: f.url, style: { position: 'fixed', left: '-9999px', width: '800px', height: '600px', border: '0' } });
  document.body.append(frame);
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));
  frame.contentWindow!.addEventListener('afterprint', () => frame.remove());
  frame.contentWindow!.print();
}

/** The ways out, as words under the sign: pressed, it is saved; carried off, it lands where it is let go. Under them the other apps on this computer that take things. */
export function waysOut(page: string, copied: () => void): HTMLElement {
  const box = ways(page, copied);
  void apps().then((all) => box.append(...all.map(({ app, name }, i) => {
    const say = (words: string): void => b.replaceChildren(ink(words)), b = h('button', { role: 'menuitem', class: i ? undefined : 'apps', onclick: () => {
      say(`To ${name}…`);
      sendTo(app, page).then(copied, (e) => say(e instanceof Error ? e.message : String(e)));
    } }, ink(`To ${name}`));
    return b;
  })));
  return box;
}
function ways(page: string, copied: () => void): HTMLElement {
  const t = page[0] === 't' ? mem.things.get(page.slice(2)) : undefined, file = (e?: DragEvent): void => {
    const url = `/thing/${t!.id}`, name = `${nameOf(t!).replace(/[:/\\]/g, ' ').slice(0, 80)}.${t!.file.split('.').at(-1)}`;
    if (e) { e.dataTransfer!.setData('DownloadURL', `${t!.mime}:${name}:${location.origin}${url}`); return; }
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove(); copied();
  };
  void ready(leavesOf(page));
  if (t && !leavesOf(page).some((l) => l.at?.x === undefined)) return h('div.ways', { role: 'menu' }, h('button', { role: 'menuitem', onclick: () => void copyThing(t).then(copied) }, ink('Copy')), formatted(t) ? h('button', { role: 'menuitem', onclick: () => void copyMarkdown(t).then(copied) }, ink('Copy as Markdown')) : null, t.file ? h('button', { role: 'menuitem', draggable: 'true', onclick: () => file(), ondragstart: file }, ink('The file')) : null);
  return h('div.ways', { role: 'menu' }, t?.file ? h('button', { role: 'menuitem', draggable: 'true', onclick: () => file(), ondragstart: file }, ink('The file')) : null,
    h('button', { role: 'menuitem', onclick: () => { void copyPage(page).then(copied); } }, ink('Copy all')),
    NAMES.map(([as, name]) => h('button', { role: 'menuitem', draggable: as === 'pdf' && !shell ? undefined : 'true', onclick: () => { void save(page, as); copied(); }, ondragstart: (e: DragEvent) => {
      if (as === 'pdf') { e.preventDefault(); return; }
      const f = make(page, as);
      e.dataTransfer!.effectAllowed = 'copy';
      e.dataTransfer!.setData('DownloadURL', `${f.mime.split(';')[0]}:${f.name}:${location.origin}${f.url}`);
      e.dataTransfer!.setData('text/plain', f.name);
    } }, ink(name))), tone());
}
/** Whether a web page and a PDF keep the page's colour, said in words; pressed, it is the other, and the ways out stay. */
function tone(): HTMLElement {
  const says = (): string => (onWhite() ? 'Web page and PDF: on white' : 'Web page and PDF: in the page’s colour'), b = h('button.tone', { role: 'menuitemcheckbox', 'aria-checked': String(!onWhite()), title: 'Press to change', onclick: (e: Event) => {
    e.stopPropagation();
    if (onWhite()) localStorage.removeItem(WHITE); else localStorage.setItem(WHITE, '1');
    b.setAttribute('aria-checked', String(!onWhite())); b.replaceChildren(ink(says()));
  } }, ink(says()));
  return b;
}
export async function copyPage(page: string): Promise<void> {
  const lines = leavesOf(page), title = page[0] === 'l' ? placeName(page) : '';
  await ready(lines);
  const c = clip(lines, title), html = `<div data-outline="${quoted(JSON.stringify({ lines } satisfies Ours))}">${c.html}</div>`;
  if (shell) shell.copy({ html, text: c.text, rtf: c.rtf }); else await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([c.text], { type: 'text/plain' }) })]);
}
