// Dragging: anything here can be picked up and let go anywhere, and what comes from another app is taken the same way.
// A place that takes things says so once (`takes`); what is being carried is one thing wherever it goes.
import { squash } from '../core/bits.ts';
import { pieces, type Piece } from '../core/in.ts';
import type { Leaf } from '../core/out.ts';
import { clean, type Spot } from '../core/model.ts';
import { reach, type Row } from '../core/section.ts';
import { typed } from '../core/words.ts';
import { give, leavesOf } from './leave.ts';
import { codeIn } from './paste.ts';
import { carried, nameOf, placeName, wordsOf } from './things.ts';
import { mem } from './memory.ts';
import { MAC } from './draw.ts';
import { edge, shell, type Taken } from './shell.ts';
import { hasKeys } from './window.ts';

/** What letting go does with what was picked up: it goes there, or it stands there as well. */
export type Way = 'move' | 'also';
/** Where something is from. `spot`: where in that; `tint`, `about`: how it was marked there; `note`: what was written on it. */
export interface From { url: string; title: string; by?: string; of?: string; page?: number; spot?: Spot; tint?: string; about?: string; note?: string }
export interface Carry { lines: string[]; things: string[]; /** Picked up by the thing itself, not by its line: elsewhere, only the thing goes. */ alone?: boolean; /** A place, by its tab: a library, a day. */ place?: string; /** The line at the edge that keeps it at hand, when it was pulled off there. */ kept?: string; words?: string; /** Where the words are from: a page, or something kept here. */ from?: From; /** What another app gave, with its form. */ html?: string; rtf?: string; /** What an editor says of the code that was copied in it. */ editor?: string;
  /** What the app it was picked up in calls it: the first line it becomes here goes by that name, as by “put” on the wire. `at`: the moment of a film it is at. */ as?: string; at?: Spot }
/** Where it was picked up: how far to a side it has been taken says how deep it is to stand. */
export const picked = { x: 0, y: 0 };
/** One thing is carried at a time, whichever window it was picked up in. */
export const carrying = (): Carry | null => mem.carry;

/** On its own page it moves; let go on another it stands there as well. Shift moves it all the same; ⌥ (Ctrl) leaves it where it was. */
export const wayOf = (e: DragEvent, from: string | undefined, to: string): Way => (e.altKey || (!MAC && e.ctrlKey) ? 'also' : e.shiftKey || (from && from === to) ? 'move' : 'also');
const OURS = 'application/x-outline';
/** Let an element be picked up. What is carried is asked for when it is. */
export function pickUp(e: DragEvent, what: Carry): void {
  const dt = e.dataTransfer!;
  mem.carry = what; mem.landed = false; picked.x = e.clientX; picked.y = e.clientY;
  dt.effectAllowed = 'copyMove';
  dt.setData(OURS, JSON.stringify(what));
  const things = what.things.flatMap((id) => (mem.shut.has(id) ? [] : mem.things.get(id) ?? [])), first = things[0], url = first?.src || first?.url || '';
  // For other apps: the lines with their form and pictures, the address, and the file itself.
  const lines: Leaf[] = what.lines.length && !what.alone ? leaves(what.lines) : what.place && /^[dl]:/.test(what.place) ? leavesOf(what.place) : what.things.length ? [{ id: what.lines[0], words: '', look: '', depth: 0, things: what.things }] : [{ words: typed(what.words ?? (what.place ? placeName(what.place) : '')), look: '', depth: 0, things: [] }];
  give(dt, { lines, ...(what.words ? { inline: true } : {}) }, { drag: true, title: what.place?.[0] === 'l' ? placeName(what.place) : '' });
  if (first && !what.lines.some((id) => mem.line(id)?.words)) { if (/^https?:/.test(url)) dt.setData('text/uri-list', url); if (!first.words) dt.setData('text/plain', url || nameOf(first)); }
  if (first?.file) dt.setData('DownloadURL', `${first.mime}:${nameOf(first).replace(/[:/\\]/g, ' ')}.${first.file.split('.').at(-1)}:${location.origin}/thing/${first.id}`);
  const look = carried(what.things, what.lines.map((id) => wordsOf(mem.lines.get(id))).join(' ') || what.words || (what.place ? placeName(what.place) : ''));
  document.body.append(look);
  dt.setDragImage(look, 24, 24);
  setTimeout(() => look.remove(), 0);
  document.documentElement.classList.add('carrying');
}

/** Lines with what is under them, as they stand on their pages. */
function leaves(ids: string[]): Leaf[] {
  const all = new Map<string, Leaf[]>(), out: Leaf[] = [], had = new Set<string>();
  for (const id of ids) {
    const page = mem.lines.get(id)?.page;
    if (!page || had.has(id)) continue;
    const on = all.get(page) ?? leavesOf(page), i = on.findIndex((l) => l.id === id);
    all.set(page, on);
    for (let j = i, stop = i < 0 ? i : reach(on as Row[], i); j >= 0 && j < stop; j++) if (!had.has(on[j].id!)) { had.add(on[j].id!); out.push({ ...on[j], depth: on[j].depth - on[i].depth }); }
  }
  return out;
}

addEventListener('dragend', (e) => {
  // On Linux a browser that was reached in one quick move says it has taken what it has not. Our own windows say so themselves.
  const had = mem.carry, effect = e.dataTransfer?.dropEffect, none = effect === 'none' || (effect === 'move' && !mem.landed && shell?.platform === 'linux');
  mem.carry = null;
  document.documentElement.classList.remove('carrying');
  clearMarks();
  // Let go over the screen, where nothing took it: it stays there, over the other apps.
  edge()?.focused(window, hasKeys());
  if (had && none && shell) void shell.pointer().then(({ x, y }) => { const on = document.elementFromPoint(x - screenX, y - screenY); if (!on || on === document.documentElement || on === document.body) void edge()?.float(had, x, y); });
});

// What was taken hold of may be drawn anew where it was let go, and then the browser never says that it is over.
addEventListener('drop', () => { mem.landed = true; setTimeout(() => { if (!mem.carry) return; mem.carry = null; dispatchEvent(new DragEvent('dragend', { dataTransfer: new DataTransfer() })); }, 60); }, true);

/** Something from another app is over the page: which kinds, before it is let go. */
const formats = new Set([OURS, 'Files', 'text/uri-list', 'text/plain', 'text/html', 'text/x-moz-url', 'public.url']);
export const comes = (dt: DataTransfer | null): boolean => !!dt && (Array.from(dt.types).some(t => formats.has(t)) || Array.from(dt.items ?? []).some(i => i.kind === 'file'));

/** A link-only drag rejects a copy cursor. Never ask an outside app to delete its original. */
export function dropEffect(e: DragEvent, move = false): DataTransfer['dropEffect'] {
  const allowed = e.dataTransfer!.effectAllowed;
  return move ? 'move' : allowed === 'link' || allowed === 'linkMove' ? 'link' : 'copy';
}

/** What was let go: ours as it was, or what another app gave, taken in. */
export async function received(dt: DataTransfer): Promise<Carry> {
  const own = dt.getData(OURS);
  if (own) { const c = JSON.parse(own) as Carry; return { ...c, lines: c.lines.filter((id) => mem.lines.has(id)), things: c.things.filter((id) => mem.things.has(id)) }; }
  return takeFrom(dt);
}

/** What only the app it was picked up in can say, on the wire: what its first line here is to be called, and of a thing what it is. A drag never says so: any page can write one. */
export interface Said { as?: string; about?: string; by?: string; what?: string; via?: string; t?: number; end?: number }
export interface Given extends Said { files: File[]; url: string; urls?: string[]; /** What it was called where it was a link. */ name?: string; image: string; html: string; text: string; rtf: string; from?: From }
interface Told { from?: From; name: string; url: string; src: string }
const word = (v: unknown, most: number): string => (typeof v === 'string' ? v.trim().slice(0, most) : '');
/** What the one who made the drag or the copy says of it itself: an element with `data-outline`, in the words of the wire (WIRE.md). It has to say where it is from. */
function told(doc: Document): Told & { from: From } | null { try { const x = heard(JSON.parse(doc.querySelector('[data-outline]')?.getAttribute('data-outline') ?? 'null') ?? {}); return x.from ? { ...x, from: x.from } : null; } catch { return null; } }
/** Any page can say so, so it is read like anything from outside. */
function heard(m: Record<string, unknown>): Told {
  const of = (m.from ?? {}) as Record<string, unknown>, web = (v: unknown): string => (/^https?:\/\//i.test(word(v, 8000)) && URL.canParse(word(v, 8000)) ? word(v, 8000) : ''), url = web(of.url), x = clean('thing', { spot: m.spot, tint: [m.tint] });
  const all = { by: word(of.by, 300), spot: x.spot ?? undefined, tint: x.tint?.[0], about: word(m.about, 300), note: word(m.text, 20_000) };
  return { ...(url ? { from: { url, title: word(of.title, 600), ...Object.fromEntries(Object.entries(all).filter(([, v]) => v)) } } : {}), name: word(m.title, 300), url: web(m.url), src: web(m.src) };
}
const webLink = (value?: string | null): string => {
  const url = value?.trim() ?? '';
  return /^https?:\/\/\S+$/i.test(url) && URL.canParse(url) ? url : '';
};
/** Read the whole transfer synchronously before the event ends. */
export function given(dt: DataTransfer, dragging = false): Given {
  const html = dt.getData('text/html'), text = dt.getData('text/plain');
  const urls = [...new Set(dt.getData('text/uri-list').split(/[\r\n]+/).map(webLink).filter(Boolean))];
  const [moz, title] = dt.getData('text/x-moz-url').split(/\r?\n/);
  let image = '', name = '', media = '', anchor = '', says: Told | null = null;
  if (html) {
    const doc = new DOMParser().parseFromString(html, 'text/html'), imgs = doc.querySelectorAll('img'), links = doc.querySelectorAll('a[href]'), said = squash(doc.body.textContent ?? '');
    says = told(doc);
    if (imgs.length === 1 && !said) image = imgs[0].getAttribute('src') ?? '';
    if (links.length === 1 && squash(links[0].textContent ?? '') === said) {
      if (dragging) anchor = webLink(links[0].getAttribute('href'));
      if (!/^(https?:|www\.)/i.test(said)) name = said;
    }
    if (!image && !said) media = webLink(doc.querySelector('video[src],audio[src],video source[src],audio source[src]')?.getAttribute('src'));
  }
  const files = [...dt.files];
  if (!files.length) for (const item of dt.items ?? []) {
    const file = item.kind === 'file' && item.getAsFile();
    if (file) files.push(file);
  }
  const url = says?.url || urls[0] || webLink(moz) || webLink(dt.getData('public.url')) || webLink(text) || media || anchor;
  return { files, url, ...(dragging && urls.length > 1 ? { urls } : {}), name: says?.name || name || title || '',
    image: says?.src || (/^data:image\//i.test(image) ? image : webLink(image)), html, text, rtf: dt.getData('text/rtf'), ...(says ? { from: says.from } : {}) };
}

/**
 * What an app said on the wire when this was picked up there, an extension of the browser say: which page it is from, and
 * where it stands on that. What the drag said of that itself stands; what the line here is to be called (`as`) and what the
 * thing is are taken from this answer alone, which is the app's own and no page's.
 */
export async function known<T extends Pick<Given, 'text' | 'image' | 'url' | 'from' | 'name'>>(g: T): Promise<T & Pick<Given, 'from' | 'name'> & Said> {
  const said = await fetch('/api/carried', { method: 'POST', body: JSON.stringify({ text: g.text.slice(0, 100_000), image: g.image.slice(0, 8000), url: g.url }) }).then((r) => r.json(), () => null) as Record<string, unknown> | null;
  if (!said) return g;
  const x = heard(said), secs = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined), own = { as: /^[\w-]{1,40}$/.test(word(said.id, 41)) ? word(said.id, 41) : '', about: word(said.about, 300), by: word(said.by, 300), what: word(said.what, 20), via: word(said.via, 60), t: secs(said.t), end: secs(said.end) };
  return { ...g, ...(g.from ? {} : { ...(x.from ? { from: x.from } : {}), url: x.url || g.url, image: x.src || g.image, name: x.name || g.name }), ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== '' && v !== undefined)) };
}
export async function takeFrom(dt: DataTransfer): Promise<Carry> { const g = await known(given(dt, true)); g.from ??= looked.size ? await shell?.site.pulled() ?? undefined : undefined; return takeIn(g); }
/** A page says what it is called, and until then it is called what the link to it said; a file is called that for good. */
const direct = /\.(pdf|docx?|xlsx?|pptx?|epub|zip|mp3|m4a|wav|flac|ogg|oga|opus|aac|aiff?|mp4|m4v|mov|webm|mkv|ogv|m3u8)([?#]|$)/i;
const called = (g: Given): Record<string, string> => (g.name ? { [direct.test(g.url) ? 'title' : 'until']: g.name } : {});
/** Of a picture: what it is called, its own address, and where it leads to or was found. */
function shown(g: Given): Record<string, string> {
  const src = /^https?:/i.test(g.image) ? g.image : '', url = (g.url !== src && !/\.(png|jpe?g|gif|webp|avif|svg)([?#]|$)/i.test(g.url) ? g.url : '') || g.from?.url || '';
  return { ...(url || src ? { url: url || src } : {}), ...(url && src ? { src } : {}), ...(g.name ? { title: g.name } : {}) };
}
export async function takeIn(g: Given): Promise<Carry> {
  // What its app said of it, for the thing it becomes: as what is put by the wire has it (takeIn in core/outline.ts).
  const things: string[] = [], said = { ...(g.about ? { about: g.about } : {}), ...(g.by ? { by: g.by } : {}), ...(g.via ? { via: g.via } : {}) }, is = { ...said, ...(g.what ? { kind: g.what } : {}) }, one = g.files.length === 1 ? said : {};
  // A linked poster can arrive as a real PNG file plus the actual video URL.
  // Prefer that destination over the poster, but never discard a batch of local files.
  if (g.urls && !g.files.length) {
    for (const url of g.urls) things.push(await takeUrl(url));
  } else if (g.url && (g.image || g.files[0]?.type.startsWith('image/')) && g.files.length <= 1 &&
    (direct.test(g.url) || /^https?:\/\/(?:[\w-]+\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?|shorts\/|embed\/))/i.test(g.url))) {
    things.push(await takeUrl(g.url, { ...is, ...called(g) }));
  }
  // A picture dragged out of a browser comes as a file and as an address: the address says where it was, the file is it.
  else if (g.files.length) for (const f of g.files) things.push(await takeFile(f, { ...one, ...(g.files.length === 1 && g.image ? shown(g) : g.from?.url ? { url: g.from.url } : g.files.length === 1 && g.url.startsWith('http') ? { url: g.url } : {}) }));
  else if (g.image) things.push(await takeUrl(g.image, { ...is, kind: 'picture', ...shown(g) }));
  else if (g.url) things.push(await takeUrl(g.url, { ...is, ...called(g) }));
  const as = g.as ? { as: g.as } : {};
  if (things.length) return { lines: [], things, ...as, ...(g.t !== undefined && things.length === 1 ? { at: { t: g.t, ...(g.end !== undefined ? { end: g.end } : {}) } } : {}) };
  return { lines: [], things: [], words: g.text, from: g.from, html: g.html, rtf: g.rtf, ...as };
}
// Files and links are already library entries after takeIn. Plain text has no
// such entry until we keep the passage itself. Nothing is pinned or journalled.
export async function toLibrary(c: Carry): Promise<void> {
  if (c.things.length || c.lines.length || c.place) return;
  const words = c.words?.trim();
  if (!words) throw new Error('No file, web address or text was provided by the source app.');
  const { url, title, by, of, spot, tint, about } = c.from ?? {};
  await askPiece({ words, from: { url, title, by, of }, spot, tint, about });
}

/** Words that came, as what they are. A passage of a page is quoted, joined to that page. What has a form of its own, or is
    longer than that, is lines, to go on working with; the page it is from stands after them. Code stays code. */
export async function came(c: Pick<Carry, 'words' | 'html' | 'rtf' | 'from' | 'editor'>): Promise<Piece[]> {
  const text = c.words ?? '', code = codeIn(c.editor ?? '', c.html ?? '', text), { url = '', title = '', by, of, spot, tint, about, note = '' } = c.from ?? {}, from = { url, title, ...(by ? { by } : {}) }, as = { ...(spot ? { spot } : {}), ...(tint ? { tint } : {}), ...(about ? { about } : {}) }, one = (thing: string): Piece => ({ words: typed(note), look: '', depth: 0, things: [thing] }), far = squash(text).length > 12 || !!spot;
  // From a page that is open beside: it is kept as one sees it there, not asked for again.
  if (url && !of && looked.has(url) && (far || code !== null)) await takeUrl(url, title ? { title } : {});
  if (of) return [one(await askPiece({ words: text.trim(), from: { of }, ...(c.from!.page ? { spot: { page: c.from!.page } } : {}) }))];
  if (code !== null) return url ? [one(await askPiece({ words: text.replace(/\s+$/, ''), from, ...as, code }))] : [{ words: typed(text.replace(/\n$/, '')), look: code ? `code:${code.toLowerCase()}` : 'code', depth: 0 }];
  const all = pieces({ html: c.html, rtf: c.rtf, text });
  if (!url || !far) return alive(all);
  if (all.length < 4 && all.every((p) => !p.look && !p.depth && !p.table && !p.pictures?.length)) return [one(await askPiece({ words: text.trim(), from, ...as }))];
  return [...await alive(all), one(await takeUrl(url, title ? { title } : {}))];
}
/** What is on the clipboard, from whichever app it was copied in, with the page it is from. */
export async function takeCopied(): Promise<Carry> {
  const c = await shell!.copied(), x = await known({ text: c.text, image: c.image, url: '' }), from = x.from ?? (c.url ? { url: c.url, title: '' } : undefined), as = x.as ? { as: x.as } : {};
  if (c.files.length) return { lines: [], things: await Promise.all(c.files.map((path) => takePath(path))) };
  if (c.image && !squash(c.text)) { const src = /<img[^>]+src="(https?:[^"]+)"/i.exec(c.html)?.[1]; return { lines: [], things: [await takeUrl(c.image, { kind: 'picture', ...(from ? { url: from.url } : {}), ...(src ? { src: src.replace(/&amp;/g, '&') } : {}) })], ...as }; }
  const only = /^https?:\/\/\S+$/i.test(c.text.trim()) ? c.text.trim() : '';
  return only ? { lines: [], things: [await takeUrl(only)] } : { lines: [], things: [], words: c.text, html: c.html, rtf: c.rtf, from, ...as };
}
/** The pages of the web one is looking at, by their address: what is taken of them is what one sees. */
export const looked = new Map<string, () => Promise<Taken | null>>();
export async function takeUrl(url: string, { until, ...hint }: Record<string, unknown> = {}): Promise<string> {
  const seen = hint.kind ? null : await looked.get(url)?.().catch(() => null);
  return ask('/api/take', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, hint, until, ...(seen?.html ? { html: seen.html, face: seen.face } : {}) }) });
}
export async function takeFile(f: File, about: Record<string, string> = {}): Promise<string> {
  const path = shell?.pathOf(f);
  if (path) { const { url, title, src, ...more } = about; return takePath(path, url, false, title, src, more); }
  return ask(`/api/take?${new URLSearchParams({ name: f.name, ...about })}`, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
}
/** `ours`: the file was fetched for us, and is taken rather than copied. */
export const takePath = (path: string, url = '', ours = false, title = '', src = '', more: Record<string, string> = {}): Promise<string> => ask('/api/take', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, hint: { ...more, ...(url ? { url } : {}), ...(src ? { src } : {}), ...(title ? { title } : {}) }, ours }) });
async function ask(path: string, init: RequestInit): Promise<string> {
  const got = await (await fetch(path, init)).json() as { id?: string; error?: string };
  if (!got.id) throw new Error(got.error ?? 'it could not be taken in');
  // The thing is told to every window as it is made; this one may be asked to draw it a moment sooner.
  for (let i = 0; i < 100 && !mem.things.has(got.id); i++) await new Promise((r) => setTimeout(r, 5));
  return got.id;
}

/** Words taken from somewhere, joined to where they are from, or a table; its name, once this window has it. */
export async function askPiece(what: { words: string; from: object; spot?: object; code?: string; table?: boolean; tint?: string; about?: string }): Promise<string> {
  return ask('/api/piece', { method: 'POST', body: JSON.stringify(what) });
}
/** The pictures and tables of what came, as things. */
export function alive(all: Piece[]): Promise<Piece[]> {
  return Promise.all(all.map(async ({ table, pictures, ...p }) => {
    const own = [...p.things ?? [], ...(table ? [await askPiece({ words: table.map((r) => r.join('\t').replace(/\n/g, ' ')).join('\n'), from: {}, table: true })] : []), ...await Promise.all((pictures ?? []).map((u) => takeUrl(u, { kind: 'picture' }).catch(() => '')))].filter(Boolean);
    return { ...p, ...(own.length ? { things: own } : {}) };
  }));
}

// where it would go -------------------------------------------------------------------------------------------------

const marks: HTMLElement[] = [];
export function clearMarks(): void { for (const m of marks) m.remove(); marks.length = 0; for (const e of document.querySelectorAll('.over')) e.classList.remove('over'); }
/** A line of colour where what is carried would land; or, let go on something and not by it, a frame about that. */
export function showMark(x: number, y: number, w: number, tall: number, frame = false): void {
  let m = marks[0];
  if (!m) { m = document.createElement('div'); m.className = 'landing'; document.body.append(m); marks.push(m); }
  m.classList.toggle('frame', frame);
  m.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${tall}px`;
}

export function dropFailed(error: unknown): void {
  alert('Could not import this drop. ' + (error instanceof Error ? error.message : String(error)));
}

/** An element that takes what is let go on it. */
export function takes(el: HTMLElement, let_go: (pending: Promise<Carry>, e: DragEvent) => Promise<void>, over?: (e: DragEvent) => boolean | void): void {
  el.addEventListener('dragover', (e) => {
    if (!comes(e.dataTransfer) || over?.(e) === false) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer!.dropEffect = dropEffect(e, !!mem.carry && !e.altKey);
    if (!over) { clearMarks(); el.classList.add('over'); }
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget as Node | null)) { el.classList.remove('over'); if (over) clearMarks(); } });
  el.addEventListener('drop', (e) => {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    clearMarks();
    void let_go(received(e.dataTransfer!), e).catch(dropFailed);
  });
}
