// Taking something in: an address, a file, a picture from the clipboard. It is on the page at once, by its name; what it
// is, its own copy and its picture follow. The same thing taken twice is one thing.
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { cut, hubAt, hubTo, idOf, newId, squash } from './bits.ts';
import { asHtml, fromRtf } from './in.ts';
import { byName, cutShort, extForMime, extOf, fileName, headOf, isOdd, keep, kindOfUrl, markOf, redrawn, sizeOf, sniff, totalOf } from './files.ts';
import { hashOf, isMark, shared } from './face.ts';
import { get, headerOf, isSiteArt, whole, type Got } from './get.ts';
import { moves, START } from './moving.ts';
import { canonical, type Fields, type Store, type Thing } from './store.ts';

const MB = 1 << 20;
/** A film from the web is kept here too when it is no longer than this; a longer one is played from where it is. */
const FILM = 400 * MB;
export type Hint = Fields<'thing'>;
/** What a page or a document says, for reading. */
export interface Text { text: string; type: 'html' | 'md' | 'txt'; base: string }
/** The hub's documents: what one is, by where it is there; what it says; and its file. They stay in the hub's folder. */
export interface Beside { /** An address as we have it: that of the hub's own page is the document shown there. */ from(address: string): string; hint(path: string): Hint | null; text(t: Thing): Promise<Text>; file(t: Thing): Promise<string | null> }
/** A page as one sees it: what stands on it now, and a picture of that. */
export interface Seen { html: string; face?: Buffer }

const youtube = (url: string): string => {
  try {
    const u = new URL(url), h = u.hostname.replace(/^(www|m|music)\./, '');
    const v = h === 'youtu.be' ? u.pathname.slice(1) : /^youtube(-nocookie)?\.com$/.test(h) ? u.searchParams.get('v') ?? /^\/(shorts|embed|live)\/([\w-]{11})/.exec(u.pathname)?.[2] ?? '' : '';
    return /^[\w-]{11}$/.test(v) ? v : '';
  } catch { return ''; }
};
export const siteOf = (url: string): string => { try { return new URL(url).hostname.replace(/^(www|m)\./, ''); } catch { return ''; } };
const nameFrom = (url: string): string => { try { const u = new URL(url), last = decodeURIComponent(u.pathname.split('/').filter(Boolean).at(-1) ?? ''); return last ? last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim() || u.hostname : siteOf(url); } catch { return url; } };

/** It is in the hub's folder. */
export const theirs = (t: Thing): boolean => !t.file && t.kind !== 'piece' && ofHub(t);
/** It is one of the hub's documents, or was taken out of one. */
export const ofHub = (t: Thing): boolean => /^hub:/.test(t.url);

/** How pages from the web are kept (Own.web). */
export type Web = 'ask' | 'always' | 'never';
/** What is known by its address until it is asked for: a page, a document, a PDF or another file. A picture, a film or a sound is fetched as it comes. */
const waits = (kind: string): boolean => !['picture', 'film', 'sound', 'piece'].includes(kind);
/** Why a copy could not be had, in words for the person: what the site said, or that it said nothing. Never its address. */
function whyNot(e: unknown): string {
  const { status, code, message } = (e ?? {}) as { status?: number; code?: string; message?: string };
  if (status) return status === 404 || status === 410 ? `The site says this page is not there any more (${status}).` : status === 401 || status === 403 ? `The site would not give this page without signing in (${status}).` : status === 429 ? 'The site says it was asked too often (429). Try again later.' : status >= 500 ? `The site has a fault of its own just now (${status}).` : `The site answered with an error (${status}).`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'The site could not be found. Is this computer online?';
  if (code === 'EINNER' || /not on the open web/.test(message ?? '')) return 'That address is inside this network, and Outline does not fetch from there.';
  if (message === 'no answer' || code === 'ETIMEDOUT' || code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'The site did not answer.';
  if (message === 'short') return 'It broke off half way.';
  if (message === 'too large') return 'It is too large to keep.';
  return 'It could not be fetched.';
}

export class Taker {
  private store: Store;
  readonly dir: string;
  /** Things with something to make a small picture from, for a window to make it. */
  readonly toMake = new Set<string>();
  onMake: () => void = () => {};
  hub: Beside | null = null;
  /** How it asks the web: its own way, or, where it is tried out, another. */
  get: typeof get = get;
  /** A copy of its own could not be had, or was not all of it: which thing, and in a word why. Never its address. */
  onFail: (id: string, why: string) => void = () => {};
  /**
   * Pages from the web: 'ask', a page is known by its address until someone says "Keep a copy", and is asked about when it is
   * added; 'always', it is fetched when it is added; 'never', it is not asked about either. A picture, a film or a sound is
   * fetched as it comes, whatever this says.
   */
  web: () => Web = () => 'ask';
  /** Something was added whose page could be kept, and is not: a window may ask whether to. */
  onAsk: (id: string) => void = () => {};
  /** Why the last try to keep a copy came to nothing, in words for the person. */
  private whys = new Map<string, string>();
  /** When a copy was last asked for in vain, so that it is not asked for at every press. */
  private tried = new Map<string, number>();
  /** How often one could not be had at all: after three times it is left until the app is opened again. */
  private fails = new Map<string, number>();
  private busy = 0;
  private queue: (() => Promise<void>)[] = [];

  constructor(store: Store) {
    this.store = store; this.dir = store.dir;
    // A Mac can draw what another computer could not.
    // And of a page that came with a picture before its size was kept: it is looked at once more, to know how large it is.
    for (const t of store.things.values()) if (!t.gone && (!t.thumb || (t.thumb === 1 && isOdd(t.mime) && process.platform === 'darwin') || (t.kind === 'page' && t.thumb > 1 && !t.w))) this.canMake(t);
  }
  get small(): string { return join(this.dir, '.small'); }
  face(id: string): string { return join(this.small, `${id}.face`); }
  /** Where a thing's file is, if it has one here. */
  path(t: Thing): string | null { return t.file ? join(this.dir, t.file) : null; }
  /**
   * The same, looked for when it is not what it was. Two computers may each have called a file the same before they heard of
   * one another, and the cloud then gave one of them another name; or someone did, in the folder. It is known by what is in it.
   */
  async sought(t: Thing): Promise<string | null> {
    if (theirs(t)) return this.hub?.file(t) ?? null;
    const own = this.path(t), s = own && await stat(own).catch(() => null);
    if (!own || !t.hash || (s && (!t.bytes || s.size === t.bytes)) || Date.now() - (this.lost.get(t.id) ?? 0) < 20_000) return own;
    const all = join(this.dir, 'Things'), dirs = new Set([dirname(own), ...(await readdir(all).catch(() => [])).sort().reverse().map((n) => join(all, n))]);
    for (const dir of dirs) for (const name of await readdir(dir).catch(() => [])) {
      const at = join(dir, name), is = await stat(at).catch(() => null);
      if (!is?.isFile() || is.size !== t.bytes || (await markOf(at).catch(() => null))?.hash !== t.hash) continue;
      this.put(t.id, { file: at.slice(this.dir.length + 1).split('\\').join('/') });
      return at;
    }
    this.lost.set(t.id, Date.now());
    return own;
  }
  private lost = new Map<string, number>();
  /** Where an app can draw what the system's own programs cannot. */
  redraw: ((from: string, to: string) => Promise<boolean>) | null = null;
  private drawing = new Map<string, Promise<string | null>>();
  /** Its picture as any window can draw it: its own file, or, for one that no window can, a copy kept with the small ones. Null where nothing here can make that. */
  drawn(t: Thing, own: string): Promise<string | null> {
    const at = join(this.small, `${t.id}.jpg`), part = join(this.small, `${t.id}.part.jpg`);
    if (!isOdd(t.mime)) return Promise.resolve(own);
    if (existsSync(at)) return Promise.resolve(at);
    if (!this.drawing.has(t.id)) this.drawing.set(t.id, (async () => {
      await mkdir(this.small, { recursive: true });
      try { if (!await redrawn(own, part, t.mime) && !await this.redraw?.(own, part)) return null; await rename(part, at); return at; } catch { return null; } finally { await rm(part, { force: true }); setTimeout(() => this.drawing.delete(t.id), 60_000).unref(); }
    })());
    return this.drawing.get(t.id)!;
  }
  private moving = new Map<string, boolean>();
  /** Whether it is a picture that moves. A file of ours never changes, so it is looked at once. */
  async moves(t: Thing, own: string): Promise<boolean> {
    if (t.kind !== 'picture' || !/^image\/(gif|webp|png|avif)$/.test(t.mime)) return false;
    const known = this.moving.get(t.id), does = known ?? await headOf(own, START).then((b) => moves(b, t.mime), () => false);
    if (known === undefined && !theirs(t)) this.moving.set(t.id, does);
    return does;
  }
  /** Its small picture was asked for and is not here: it is made again, from what is. */
  again(t: Thing): void { if (!t.gone && !this.toMake.has(t.id)) this.canMake(t); }

  private canMake(t: Thing): void {
    const own = t.file && ['picture', 'film', 'pdf', 'sound'].includes(t.kind), web = (t.kind === 'film' || t.kind === 'picture') && t.src || (theirs(t) && !!this.hub && ['picture', 'film', 'pdf'].includes(t.kind));
    if (own || web || existsSync(this.face(t.id))) { this.toMake.add(t.id); this.onMake(); }
  }

  private put(id: string, fields: Hint): void { const url = this.at(fields.url ?? ''); this.store.change([['thing', id, url && url !== fields.url ? { ...fields, url, site: 'hub' } : fields]]); }
  /** An address as we have it (Beside.from). */
  at(address: string): string { return this.hub?.from(address) ?? address; }
  /** Work that waits its turn: four at a time, so that fifty pictures dropped at once don't stop the rest. */
  private later(work: () => Promise<void>): void {
    this.queue.push(work);
    while (this.busy < 4 && this.queue.length) { const next = this.queue.shift()!; this.busy++; next().catch(() => {}).finally(() => { this.busy--; const n = this.queue.shift(); if (n) this.later(n); }); }
  }

  /** What is being found out about a thing now, and is asked for only once. */
  private finding = new Map<string, Promise<void>>();
  private about(id: string, work: () => Promise<void>): void {
    let done = (): void => {};
    this.finding.set(id, new Promise((r) => { done = r; }));
    this.later(() => work().finally(() => { this.finding.delete(id); done(); }));
  }

  // an address -------------------------------------------------------------------------------------------------------

  /** `id`: what it is to be called, if it is new. `quiet`: what it leads to is not asked for now. `until`: its name until it says one of its own. */
  url(address: string, hint: Hint = {}, seen?: Seen, id = newId(), quiet = false, until = ''): string {
    if (/^data:/i.test(address)) {
      const m = /^data:([^;,]*)(;base64)?,(.*)$/is.exec(address);
      if (!m) throw new Error('not an address');
      return this.bytes(m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])), '', m[1], hint);
    }
    // Among the hub's documents: a picture is the one it is, on whatever page it was seen; and one from elsewhere is not the page.
    const { src = '', url: _, title, ...rest } = hint, at = this.at(address), own = hubAt(this.at(src)), beside = hubAt(at);
    if (own || (beside && !src)) return this.beside((own ?? beside)!.path, { ...rest, ...(title && !own && at === address ? { title } : {}) });
    if (beside) return this.url(src, { ...rest, ...(title ? { title } : {}) }, undefined, id, quiet, until);
    const url = new URL(address).href;
    if (!/^https?:/.test(url)) throw new Error('not a web address');
    const yt = youtube(url), kind = hint.kind ?? (yt ? 'film' : kindOfUrl(hint.src || url) ?? 'page'), page = this.store.byUrl.get(canonical(url));
    // A picture or a film on a page is not that page, which may be here as well.
    const had = this.store.byUrl.get(canonical(hint.src || url)) ?? (hint.src && kind !== 'page' && this.store.things.get(page ?? '')?.kind === 'page' ? undefined : page);
    // What was sent with it is kept; nothing more is asked of its site unless pages are always kept.
    const always = this.web() === 'always';
    if (had && this.store.things.has(had)) { if (seen && !existsSync(join(this.small, `${had}.html`))) this.later(() => this.saw(had, seen.html, url, { title: this.store.things.get(had)!.title }, seen.face, always)); else if (!quiet) this.asks(had); return had; }
    this.put(id, { url, kind, site: siteOf(hint.url || url), title: cut(squash(until), 300) || nameFrom(url), made: Date.now(), ...hint });
    // A page waits for the person's word: it is known by its address, and what was sent with it. A picture, a film or a sound is fetched as before.
    if (seen && !yt) { if (!quiet) this.about(id, () => this.saw(id, seen.html, url, hint, seen.face, always)); }
    else if (waits(kind) && !yt && !always) { if (!quiet) this.asks(id); }
    else if (!quiet) this.about(id, () => this.look(id, url, hint));
    return id;
  }
  /** Added, and its page could be kept: a window is told, to ask. Not where pages are never kept, nor for what is here or cannot be. */
  private asks(id: string): void {
    const t = this.store.things.get(id);
    if (t && !t.gone && this.web() === 'ask' && waits(t.kind) && !this.finding.has(id) && this.kept(t).can) this.onAsk(id);
  }
  /** A document of the hub's: it goes by the same name here on every computer, whichever of them took it in. */
  private beside(path: string, hint: Hint): string {
    const url = hubTo(path), id = this.store.byUrl.get(canonical(url)) ?? idOf(`hub ${path.normalize('NFC')}`), t = this.store.things.get(id), name = path.slice(path.lastIndexOf('/') + 1);
    if (!t || t.gone) { this.put(id, { url, site: 'hub', kind: 'doc', ...byName(name), title: name, made: Date.now(), ...(t ? { gone: 0 } : {}), ...this.hub?.hint(path), ...hint }); this.canMake(this.store.things.get(id)!); }
    return id;
  }

  /** Find out what an address leads to, and keep it. */
  private async look(id: string, url: string, hint: Hint): Promise<void> {
    if (youtube(url)) {
      try {
        const said = JSON.parse((await whole(await this.get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtube(url)}`)}`), MB)).toString()) as { title?: string; author_name?: string; thumbnail_url?: string };
        this.put(id, { ...(said.title && !hint.title ? { title: said.title } : {}), by: said.author_name ?? '', site: 'youtube.com' });
      } catch { /* its address is enough */ }
      await this.faceFrom(id, `https://i.ytimg.com/vi/${youtube(url)}/hqdefault.jpg`);
      return;
    }
    const src = hint.src || url;
    let got: Got;
    try { got = await this.get(src, { accept: 'text/html,application/xhtml+xml,image/avif,image/webp,video/*,*/*;q=0.8' }); if (got.status >= 400) { got.stop(); throw Object.assign(new Error('status'), { status: got.status }); } } catch (e) { this.whys.set(id, whyNot(e)); return; }
    // Asked who one is, instead of the page: its address is enough.
    if (siteOf(got.url) !== siteOf(src) && /\b(accounts?|login|log-in|signin|sign-in|auth|sso)\b/i.test(got.url)) { got.stop(); this.whys.set(id, 'The site asks you to sign in first, so there was no page to keep.'); return; }
    if (/^(text\/html|application\/xhtml)/.test(got.type)) {
      await this.saw(id, (await whole(got, 12 * MB)).toString('utf8'), got.url, hint);
      return;
    }
    await this.fetched(id, src, got);
  }
  /** A film that broke off half way is fetched again, or it would never be kept here. After three times it is left for now (want). */
  private async fetched(id: string, src: string, open?: Got): Promise<void> {
    for (let n = 0; ; n++) try { await this.save(id, src, n ? undefined : open); this.tried.delete(id); this.fails.delete(id); return; } catch (e) { if (n > 1) { this.tried.set(id, Date.now()); this.fails.set(id, (this.fails.get(id) ?? 0) + 1); this.onFail(id, e instanceof Error && e.message === 'short' ? 'short' : String((e as { code?: unknown } | null)?.code ?? 'failed').replace(/[^\w]/g, '').slice(0, 30)); throw e; } await new Promise((r) => { setTimeout(r, this.pause * (n + 1)).unref(); }); }
  }
  /** How long it waits before it asks again. */
  pause = 2000;
  /** How long all of it is where it is from, asked with one byte; 0 when that is not said. */
  private async total(src: string): Promise<number> {
    try { const got = await this.get(src, { range: 'bytes=0-0' }); got.stop(); return got.status === 206 ? totalOf(got.headers['content-range']) : 0; } catch { return 0; }
  }
  /**
   * A film or a sound is asked for that is not kept here, though it could be: it is fetched once more, and not again within a
   * minute. So one that could not be had when it came is not played from its site for ever.
   */
  want(t: Thing): void {
    const src = t.src || t.url;
    if (t.file || t.gone || (t.kind !== 'film' && t.kind !== 'sound') || !/^https?:/.test(src) || youtube(t.url) || t.bytes > FILM || (this.fails.get(t.id) ?? 0) > 2 || this.finding.has(t.id) || Date.now() - (this.tried.get(t.id) ?? 0) < 60_000) return;
    this.tried.set(t.id, Date.now());
    this.about(t.id, async () => {
      const got = await this.get(src);
      if (got.status >= 400 || !/^(video|audio)\/|octet-stream/.test(got.type)) { got.stop(); this.fails.set(t.id, (this.fails.get(t.id) ?? 0) + 1); this.onFail(t.id, got.status >= 400 ? `site ${got.status}` : 'site sent no film'); return; }
      await this.fetched(t.id, src, got);
    });
  }
  /** How much of a copy that is being fetched has come, and of how much (0 when its site does not say). */
  private coming = new Map<string, { got: number; of: number }>();
  /**
   * Whether Outline has its own copy of something from the web, and whether it could have one. A picture, a film, a sound,
   * a PDF or another file is kept when its file is in the Outline folder; a page or a document when its words are here as
   * they were read; a passage is its words, which are always here. A film of YouTube's is never kept, nor one over 400 MB.
   */
  kept(t: Thing): { kept: boolean; can: boolean; busy: boolean; got: number; of: number; why: string } {
    const src = t.src || t.url, web = /^https?:/.test(src), page = t.kind === 'page' || t.kind === 'doc', own = this.path(t), c = this.coming.get(t.id);
    const kept = t.kind === 'piece' || (page && !t.file ? existsSync(join(this.small, `${t.id}.html`)) : !!own && existsSync(own));
    const why = kept ? '' : youtube(t.url) && !t.file ? 'YouTube films are played in the browser and not kept.' : t.bytes > FILM ? 'Over 400 MB: it is played from its site and not kept.' : !web ? 'It has no address to fetch it from.' : '';
    return { kept, can: !kept && !why, busy: !kept && this.finding.has(t.id), got: c?.got ?? 0, of: c?.of ?? 0, why };
  }
  /** Asked for by name: its own copy is fetched now, however often that failed before. The same request as when it was taken, with the same rules. */
  keep(t: Thing): void {
    const src = t.src || t.url;
    if (t.gone || !this.kept(t).can || this.finding.has(t.id)) return;
    this.fails.delete(t.id); this.whys.delete(t.id); this.tried.set(t.id, Date.now());
    // What is known as a page, a document or a file by its address alone is looked at for what it is; what is known to be a picture, a film or a sound is fetched as that.
    // Who wrote it and what was said of it when it was sent stay: the page's own word is for where nothing was said.
    const work = waits(t.kind) && !t.src ? () => this.look(t.id, t.url, { title: t.title, kind: t.kind, ...(t.by ? { by: t.by } : {}), ...(t.about ? { about: t.about } : {}) }) : async (): Promise<void> => {
      const got = await this.get(src);
      if (got.status >= 400 || /^text\/html/.test(got.type)) { got.stop(); this.whys.set(t.id, got.status >= 400 ? whyNot({ status: got.status }) : 'The site sent a page where its file was expected.'); this.onFail(t.id, got.status >= 400 ? `site ${got.status}` : 'site sent a page'); return; }
      await this.fetched(t.id, src, got);
    };
    this.about(t.id, async () => { await work().catch((e) => { if (!this.whys.has(t.id)) this.whys.set(t.id, whyNot(e)); }); const now = this.store.things.get(t.id); if (now && !this.kept(now).kept) this.fails.set(t.id, (this.fails.get(t.id) ?? 0) + 1); else this.whys.delete(t.id); });
  }
  /** Whether the last try to keep it came to nothing. */
  failed(id: string): boolean { return (this.fails.get(id) ?? 0) > 0 && !this.finding.has(id); }
  /** Why, in words for the person; '' when none did. */
  whyNot(id: string): string { return this.failed(id) ? this.whys.get(id) ?? 'It could not be fetched.' : ''; }
  /**
   * A film that is kept here would not play. Where it is from it may be longer than what is here: then what is here is not
   * the film, and it is fetched again. The short one goes when nothing else is that file.
   */
  async recheck(t: Thing): Promise<boolean> {
    const src = t.src || t.url, own = this.path(t);
    if (!own || t.gone || (t.kind !== 'film' && t.kind !== 'sound') || !/^https?:/.test(src) || this.finding.has(t.id) || Date.now() - (this.tried.get(t.id) ?? 0) < 60_000) return false;
    this.tried.set(t.id, Date.now());
    const all = await this.total(src), has = (await stat(own).catch(() => null))?.size ?? 0;
    if (!all || has >= all) return false;
    this.onFail(t.id, 'short');
    const was = t.file;
    this.about(t.id, async () => {
      await this.fetched(t.id, src);
      const now = this.store.things.get(t.id)?.file;
      if (now && now !== was && ![...this.store.things.values()].some((x) => x.file === was)) await rm(own, { force: true });
    });
    return true;
  }

  /** A page as it came, or as one sees it: its words are kept, what it says of itself, and the picture it shows of itself; with none, how it looks. */
  private async saw(id: string, html: string, base: string, hint: Hint, face?: Buffer, asked = true): Promise<void> {
    const said = headerOf(html, base);
    await mkdir(this.small, { recursive: true });
    await writeFile(join(this.small, `${id}.html`), html);
    // The picture a page shows of itself and the film it names are on its site: they are fetched with the page, or when pages are always kept, not because a page was sent. Sent so, it is a page, and its film is not played from its site unasked.
    const film = asked ? said.film : '';
    this.put(id, { kind: 'page', ...(said.title && !hint.title ? { title: cut(said.title, 300) } : {}), by: hint.by ?? said.by, about: hint.about ?? said.about, site: said.site || siteOf(base), ...(film ? { kind: 'film', src: film } : {}) });
    if (said.picture && asked) await this.faceFrom(id, said.picture);
    if (!existsSync(this.face(id))) { if (face && sniff(face).kind === 'picture') await writeFile(this.face(id), face); this.toMake.add(id); this.onMake(); }
    if (film) await this.save(id, film);
  }

  /** The pictures pages came with, by their bytes: to tell a site's own picture, which comes for every address (face.ts). */
  private faces: Promise<Map<string, { url: string; hash: string; mark: boolean }>> | null = null;
  private faced(t: Thing): boolean { return !t.gone && !t.file && (t.kind === 'page' || t.kind === 'doc') && existsSync(this.face(t.id)); }
  private async faceOf(t: Thing): Promise<{ url: string; hash: string; mark: boolean } | null> {
    const b = await readFile(this.face(t.id)).catch(() => null);
    return b ? { url: t.url || t.id, hash: hashOf(b), mark: isMark(b, sizeOf(b)) } : null;
  }
  /**
   * Its picture has been made small: the items whose picture is their site's and not their own, this one and those that
   * had the same picture all along. They show their name and address, no picture (a thumb of 1).
   */
  async sitesOwn(id: string): Promise<string[]> {
    const t = this.store.things.get(id);
    if (!t || !this.faced(t)) return [];
    const all = await this.known(), own = await this.faceOf(t);
    if (!own) return [];
    all.set(id, own);
    const same = shared([...all].filter(([, f]) => f.hash === own.hash).map(([k, f]) => ({ id: k, ...f })));
    return [...new Set([...(own.mark ? [id] : []), ...same])];
  }
  /** Every picture a page came with, read once while the app runs; what has been removed since is not among them. */
  private async known(): Promise<Map<string, { url: string; hash: string; mark: boolean }>> {
    this.faces ??= (async () => { const all = new Map<string, { url: string; hash: string; mark: boolean }>(); for (const x of [...this.store.things.values()]) { const f = this.faced(x) ? await this.faceOf(x) : null; if (f) all.set(x.id, f); } return all; })();
    const all = await this.faces;
    for (const k of [...all.keys()]) { const x = this.store.things.get(k); if (!x || x.gone) all.delete(k); }
    return all;
  }
  /**
   * What is in the files already: a site's own picture that items show is taken from them. Every picture is read for it, so
   * it is done once for a folder (`.small/swept` says it was); what comes later is looked at as it comes (`sitesOwn`).
   */
  async sweep(): Promise<void> {
    const done = join(this.small, 'swept');
    if (existsSync(done)) return;
    const all = await this.known(), out = new Set([...[...all].filter(([, f]) => f.mark).map(([id]) => id), ...shared([...all].map(([id, f]) => ({ id, ...f })))]);
    const ops = [...out].filter((id) => (this.store.things.get(id)?.thumb ?? 0) > 1).map((id) => ['thing', id, { thumb: 1 }] as const);
    if (ops.length) this.store.change(ops as never);
    await mkdir(this.small, { recursive: true }); await writeFile(done, '1');
  }

  /** Those that came with a picture of what they look like: that one stays. */
  private worn = new Set<string>();
  /** Whoever sent it saw it so. What has a file of its own, or a picture already, shows that. */
  async wear(id: string, from: string | Buffer): Promise<void> {
    const t = this.store.things.get(id);
    // A thumb of 1 says that nothing was found to draw of it: that is no picture.
    if (!t || t.gone || t.file || t.thumb > 1 || existsSync(this.face(id))) return;
    this.worn.add(id);
    const data = typeof from === 'string' ? await readFile(from) : from;
    if (sniff(data).kind !== 'picture') { this.worn.delete(id); return; }
    await mkdir(this.small, { recursive: true });
    await writeFile(this.face(id), data);
    this.toMake.add(id); this.onMake();
  }
  /** The picture a page says of itself, for one that has none yet: one it came with stays, also when the page is read on a later day. */
  private async faceFrom(id: string, picture: string): Promise<void> {
    // A site's own sign or splash is no picture of this page.
    if (this.worn.has(id) || existsSync(this.face(id)) || isSiteArt(picture)) return;
    try {
      const got = await this.get(picture, { accept: 'image/*' }), data = await whole(got, 20 * MB);
      if (got.status >= 400 || sniff(data).kind !== 'picture') return;
      await mkdir(this.small, { recursive: true });
      await writeFile(this.face(id), data);
      this.toMake.add(id); this.onMake();
    } catch { /* it has its name */ }
  }

  /** Our own copy of a picture, a film or a file from the web. */
  private async save(id: string, src: string, open?: Got): Promise<void> {
    const got = open ?? await this.get(src);
    if (got.status >= 400) { got.stop(); return; }
    const said = sniff(Buffer.alloc(0), new URL(got.url).pathname, got.type), t = this.store.things.get(id)!;
    if (got.size > FILM) { got.stop(); this.put(id, { kind: /^video/.test(got.type) ? 'film' : /^audio/.test(got.type) ? 'sound' : said.kind, src, bytes: got.size, mime: got.type }); this.canMake(this.store.things.get(id)!); return; }
    const part = join(this.small, `${id}.part`);
    await mkdir(this.small, { recursive: true });
    let n = 0, over = false;
    try {
      got.body.on('data', (b: Buffer) => { n += b.length; this.coming.set(id, { got: n, of: got.size }); if (n > FILM && !over) { over = true; got.stop(); } });
      await pipeline(got.body, createWriteStream(part)).catch((e) => { if (!over) throw e; });
      // It said no length and is more than is kept: that is known now, and it is not asked for again.
      if (over) { this.put(id, { bytes: n }); return; }
      // Fewer bytes than were said, or, of a film that said no number, than its site says when asked: it broke off, and is not kept as if it were whole.
      if (cutShort(got.size || (/^(video|audio)\//.test(got.type) ? await this.total(src) : 0), n)) throw new Error('short');
      await this.settle(id, part, new URL(got.url).pathname, got.type, true);
      if (src !== t.src) this.put(id, { src });
    } finally { this.coming.delete(id); await rm(part, { force: true }); }
  }

  // a file -----------------------------------------------------------------------------------------------------------

  /** A file on this computer. `move`: it was made for us, so it is taken rather than cloned. */
  async file(path: string, hint: Hint = {}, move = false, id = newId()): Promise<string> {
    const { hash, bytes } = await markOf(path), had = this.store.byHash.get(hash);
    if (had && !this.store.things.get(had)!.gone) return had;
    const name = basename(path), head = await headOf(path, 4096), is = sniff(head, name);
    this.put(id, { kind: is.kind, title: name.replace(/\.[^.]{1,8}$/, ''), mime: is.mime, hash, bytes, made: Date.now(), ...(this.store.things.get(id)?.gone ? { gone: 0 } : {}), ...hint });
    await this.settle(id, path, name, hint.mime ?? '', move);
    return id;
  }

  bytes(data: Buffer, name: string, mime: string, hint: Hint = {}): string {
    const is = sniff(data.subarray(0, 4096), name, mime), id = newId(), size = is.kind === 'picture' ? sizeOf(data) : null;
    this.put(id, { kind: is.kind, title: squash(name.replace(/\.[^.]{1,8}$/, '')), mime: is.mime, bytes: data.length, made: Date.now(), ...(size ?? {}), ...hint });
    this.later(async () => {
      await mkdir(this.small, { recursive: true });
      const part = join(this.small, `${id}.part`);
      await writeFile(part, data);
      await this.settle(id, part, name, mime, true);
    });
    return id;
  }

  /** Put a file among the things, under its title, and say what it is. */
  private async settle(id: string, from: string, name: string, mime: string, move: boolean): Promise<void> {
    const head = await headOf(from), is = sniff(head, name, mime), mark = await markOf(from), t = this.store.things.get(id)!;
    const twin = this.store.byHash.get(mark.hash), kept = twin && twin !== id ? this.store.things.get(twin) : null;
    const year = String(new Date(t.made).getFullYear()), stem = fileName(t.title || `${is.kind} ${id.slice(0, 4)}`), ext = is.ext || extOf(name) || extForMime(mime);
    let file = kept?.file ?? '';
    for (let n = 1; !file; n++) {
      const name = `Things/${year}/${stem}${n > 1 ? ` ${n}` : ''}${ext ? `.${ext}` : ''}`, to = join(this.dir, name), there = await stat(to).catch(() => null);
      // Another computer, or another program here, may have put the very same there already; or something else just now.
      if (there ? there.size === mark.bytes && (await markOf(to)).hash === mark.hash : await keep(from, to, move)) file = name; else if (!there) n--;
    }
    if (move) await rm(from, { force: true });
    const size = is.kind === 'picture' ? sizeOf(head) : null;
    this.put(id, { kind: is.kind, mime: is.mime, file, hash: mark.hash, bytes: mark.bytes, ...(size ?? {}) });
    this.canMake(this.store.things.get(id)!);
  }

  /** What a page or a document says, for reading: what is kept of it. A page that is not kept says nothing, and is not fetched for being opened: "Keep a copy" does that. */
  async text(t: Thing): Promise<Text> {
    if (theirs(t) && this.hub) return this.hub.text(t);
    const own = this.path(t);
    if (own && t.mime === 'text/rtf') return { text: asHtml(fromRtf(await readFile(own, 'latin1'))), type: 'html', base: t.url };
    if (own && t.kind === 'doc') return { text: await readFile(own, 'utf8'), type: /markdown/.test(t.mime) ? 'md' : /html/.test(t.mime) ? 'html' : 'txt', base: t.url };
    const kept = join(this.small, `${t.id}.html`);
    await this.finding.get(t.id);
    return { text: await readFile(kept, 'utf8').catch(() => ''), type: 'html', base: t.url };
  }
}
