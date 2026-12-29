// The hub's folder, when it is on this computer: a library of documents beside Outline, as plain files. They can be read
// here, written on, and found. They stay where they are: nothing in that folder is changed, nothing a document says is
// written down anywhere else, and what is locked there is not there for Outline (locks.ts).
import { existsSync, readFileSync, statSync, watch, type FSWatcher } from 'node:fs';
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, join, sep } from 'node:path';
import { cut, hubAt, hubTo, squash } from './bits.ts';
import { bare, saidIn, type Said, type Section, type Type } from './doc.ts';
import { byName, isOdd } from './files.ts';
import { asked, Finder, flat, type Hit } from './find.ts';
import { isNear } from './get.ts';
import { Locks, pathIn } from './locks.ts';
import type { ThingKind } from './model.ts';
import type { Store, Thing } from './store.ts';
import type { Beside } from './take.ts';

/** A file in that folder which can be shown here. */
interface There { path: string; real: string; kind: ThingKind; mime: string; type: Type | 'code' | ''; at: number; bytes: number }
/** A document of the hub's. `keys`: what of it can be found. `is`: whether it is one; a text without a link in it is not listed there, and one can be locked by a tag it gives itself. */
export interface Doc extends There { title: string; tags: string[]; keys: string[]; is: 'in' | 'shut' | 'no' }
/** One that is locked: where it is, what it is called and what its headings are, for Outline alone. */
export interface Behind extends Pick<Said, 'title' | 'sections'> { path: string }
/** Found in it: a document, and which part of it. */
export interface Passage extends Hit { title: string; part: string; text: string }

/** Longer than this it is only known by its name, and so are those that come after so much of it in all; so many at most are listed, and so deep. */
const LONG = 3 << 20, ALL = 96 << 20, MOST = 20_000, DEEP = 40;
/** What is in the folder is looked through again when that was so long ago; how long one passage may keep everything else waiting. */
const OLD = 15_000, SLICE = 8;
/** Where it says what is locked, and how often that is looked at when nothing tells of a change. */
const SAYS = ['hub.json', '.hub.tags.json'], BEAT = 3000;
const CODE = new Set('asm bash bat c cc cfg cjs cl clj cmake cpp cs css cu dart ex exs fish frag fs glsl go gradle graphql h hh hpp hs ini java jl js jsx kt kts less lua m mjs ml mm nim nix php pl proto ps1 py pyi r rb rs s sass scala scss sh sql svelte sv swift tf toml ts tsx v vert vhd vue wgsl yaml yml zig zsh'.split(' ')), NAMED = /^(Makefile|Dockerfile|CMakeLists\.txt)$/;

/** What a file there is, by its name; null for one that is not a document. */
function sortOf(name: string): Pick<There, 'kind' | 'mime' | 'type'> | null {
  const file = name.slice(name.lastIndexOf('/') + 1), ext = extname(file).slice(1).toLowerCase(), code = { kind: 'doc', mime: 'text/plain', type: 'code' } as const;
  if (NAMED.test(file)) return code;
  if (/^(md|html?|xhtml|txt)$/.test(ext)) return { kind: 'doc', mime: ext === 'md' ? 'text/markdown' : ext === 'txt' ? 'text/plain' : 'text/html', type: ext === 'md' ? 'md' : ext === 'txt' ? 'txt' : 'html' };
  if (CODE.has(ext)) return code;
  const of = byName(file);
  return of && of.kind !== 'doc' && !isOdd(of.mime) && !/^(ico|bmp)$/.test(ext) ? { ...of, type: '' } : null;
}
/** What is not among its documents though it is there: what the hub, its apps and other programs keep for themselves. */
const KEPT = /^(?:shared\/outline|apps)(?:\/|$)/i, ITS = /^(?:notes|node_modules)$/;
const inside = (path: string, dir: string): boolean => path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);

export class Hub {
  /** '' when it is not on this computer. */
  readonly dir: string;
  /** Why its folder could not be read. */
  failed = '';
  /** It was looked through, and there is more to find than before, or less. */
  onFound: () => void = () => {};
  /** What is locked has changed. */
  onLocks: () => void = () => {};
  private own: string;
  private state: string;
  private docs = new Map<string, Doc>();
  private finder = new Finder();
  private known: Locks | null = null;
  private print = '';
  private ignore: string[] = [];
  private run: Promise<void> | null = null;
  private looked = 0;
  private much = 0;
  private timer: NodeJS.Timeout | null = null;
  private beat: NodeJS.Timeout | null = null;
  private watcher: FSWatcher | null = null;
  private closed = false;
  /** What was read last, for the words around what is found. */
  private texts = new Map<string, Said>();

  /** `own`: Outline's folder, which may be in there; what is in it is no document. `state`: where the hub says which folders outside its own it shows as well. */
  constructor(dir: string, own = '', state = process.env.HUB_STATE ?? join(homedir(), '.config', 'hub')) { this.dir = dir; this.own = own; this.state = state; }
  get on(): boolean { return !!this.dir && existsSync(this.dir); }
  /** How many documents there are, as far as it was looked through. */
  get size(): number { let n = 0; const { lock } = this; if (lock) for (const d of this.docs.values()) if (this.open(d, lock)) n++; return n; }
  /** Looks through it after a while, and from now on sees by itself what is locked there: that is to be gone here also while nobody asks for anything. */
  start(after = 1500): void {
    if (!this.dir) return;
    this.timer = setTimeout(() => this.look(0), after).unref();
    try { this.watcher = watch(this.dir, { persistent: false }, (_, name) => { if (!name || SAYS.includes(name)) void this.lock; }); this.watcher.on('error', () => this.watcher?.close()); } catch { /* the beat does it */ }
    this.beat = setInterval(() => void this.lock, BEAT).unref();
  }
  stop(): void { this.closed = true; for (const t of [this.timer, this.beat]) if (t) clearTimeout(t); this.timer = this.beat = null; this.watcher?.close(); }
  /** When it was looked through once. */
  async ready(): Promise<void> { this.look(0); await this.run; }

  // what is locked ----------------------------------------------------------------------------------------------------

  /** What is locked, as its settings say now. Null when that is not known: then everything is. */
  private get lock(): Locks | null {
    if (!this.dir) return null;
    const files = SAYS.map((n) => join(this.dir, n)), print = files.map((f) => { try { const s = statSync(f); return `${s.mtimeMs} ${s.size} ${s.ino}`; } catch { return ''; } }).join('|');
    if (print === this.print) return this.known;
    try {
      // One that a cloud took off this disk, or that was here before, is not one that never was.
      const read = (f: string, had: boolean): unknown => { try { const v: unknown = JSON.parse(readFileSync(f, 'utf8')); if (!v || typeof v !== 'object') throw new Error('it is damaged'); return v; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT' && !had && !existsSync(join(this.dir, `.${basename(f)}.icloud`))) return undefined; throw e; } };
      const [had, tagged] = this.print.split('|'), settings = read(files[0], !!had) as { ignore?: unknown } | undefined, tags = read(files[1], !!tagged);
      this.known = new Locks(settings, tags);
      this.ignore = Array.isArray(settings?.ignore) ? settings.ignore.filter((x): x is string => typeof x === 'string' && !!x) : ['CLAUDE.md'];
      this.print = print; this.looked = 0; this.failed = '';
      queueMicrotask(this.onLocks);
    } catch (e) { this.failed = `The hub’s settings could not be read (${e instanceof Error ? e.message : String(e)}).`; }
    return this.known;
  }
  /** Another one after each change of what is locked. */
  get locks(): string { void this.lock; return this.print; }
  private open(d: Doc | undefined, lock: Locks): d is Doc { return d?.is === 'in' && !lock.shut(d.path, d.tags); }
  private skipped(path: string): boolean { const name = path.slice(path.lastIndexOf('/') + 1); return KEPT.test(path) || path.split('/').slice(0, -1).some((p) => ITS.test(p)) || this.ignore.some((x) => x === path || x === name || (x.endsWith('/') && `${path}/`.startsWith(x))); }

  // which there are ---------------------------------------------------------------------------------------------------

  /** Folders elsewhere that are shown in it as well, each by a link in it. */
  private async roots(): Promise<string[]> {
    const own = await realpath(this.dir);
    try { const { folders } = JSON.parse(await readFile(join(this.state, 'served.json'), 'utf8')) as { folders: { path: string; workspace: string }[] }; return [own, ...folders.filter((f) => f.workspace === own || f.workspace === this.dir).map((f) => f.path)]; } catch { return [own]; }
  }
  private async list(): Promise<Map<string, There>> {
    const out = new Map<string, There>(), roots = await this.roots();
    const walk = async (dir: string, rel: string, way: string[]): Promise<void> => {
      if (this.closed || out.size > MOST || way.length > DEEP) return;
      const folders: [string, string][] = [];
      await Promise.all((await readdir(dir, { withFileTypes: true }).catch(() => [])).map(async (d) => {
        const path = rel + d.name, link = d.isSymbolicLink(), sort = sortOf(d.name);
        if (!pathIn(d.name) || (!sort && !link && !d.isDirectory())) return;
        // A link that leads out of the folder is followed only where the hub does.
        const real = link ? await realpath(join(dir, d.name)).catch(() => '') : join(dir, d.name);
        if (!real || (link && !roots.some((r) => inside(real, r)))) return;
        const s = link || !d.isDirectory() ? await stat(real).catch(() => null) : null;
        if (d.isDirectory() || s?.isDirectory()) { if (!this.skipped(path) && !ITS.test(d.name) && !way.includes(real) && real !== this.own) folders.push([real, path]); return; }
        if (s?.isFile() && sort && !this.skipped(path)) out.set(path, { path, real, ...sort, at: s.mtimeMs, bytes: s.size });
      }));
      for (const [real, path] of folders) await walk(real, `${path}/`, [...way, real]);
    };
    await walk(roots[0], '', [roots[0]]);
    return out;
  }
  /** One of them, by where it is. */
  private async file(path: string): Promise<There | null> {
    const sort = sortOf(path), real = sort ? await realpath(join(this.dir, path)).catch(() => '') : '';
    if (!sort || !real || !(await this.roots().catch(() => [])).some((r) => inside(real, r))) return null;
    const s = await stat(real).catch(() => null);
    return s?.isFile() ? { path, real, ...sort, at: s.mtimeMs, bytes: s.size } : null;
  }

  /** The folder is looked through once more, when that was a while ago. Nobody waits for it. */
  private look(old = OLD): void {
    if (this.closed || this.run || !this.lock || Date.now() - this.looked < old) return;
    this.run = this.through().then(() => { this.failed = ''; }, (e: unknown) => { this.failed = `The hub’s folder could not be read (${e instanceof Error ? e.message : String(e)}).`; }).finally(() => { this.run = null; this.looked = Date.now(); });
  }
  private async through(): Promise<void> {
    const all = await this.list();
    let since = performance.now(), any = false;
    for (const [path] of this.docs) if (!all.has(path)) { this.forget(path); any = true; }
    for (const f of all.values()) {
      const { lock } = this, had = this.docs.get(f.path);
      if (this.closed || !lock) return;
      // Behind a lock it is not even read.
      if (lock.shut(f.path)) { this.forget(f.path); continue; }
      if (had?.at === f.at && had.bytes === f.bytes && (had.is === 'shut') === lock.shut(f.path, had.tags)) continue;
      await this.take(f).catch(() => this.forget(f.path)); any = true;
      if (performance.now() - since > SLICE) { await new Promise((r) => { setTimeout(r, 1); }); since = performance.now(); }
    }
    if (any) this.onFound();
  }
  private forget(path: string): void { const d = this.docs.get(path); if (!d) return; for (const k of d.keys) this.finder.drop(k); if (d.keys.length > 1) this.much -= d.bytes; this.docs.delete(path); }

  /** One is read, for what it is called and what can be found in it. */
  private async take(f: There): Promise<Doc> {
    const { lock } = this, name = basename(f.path), stem = f.type === 'code' || f.type === 'txt' ? name : name.slice(0, name.length - extname(name).length) || name, said = f.type ? await this.said(f) : null, tags = said?.tags ?? [];
    const d: Doc = { ...f, title: said?.title || stem, tags, keys: [], is: !lock || lock.shut(f.path, tags) ? 'shut' : f.type === 'txt' && !said?.sections.some((s) => /https?:\/\//i.test(s.text)) ? 'no' : 'in' };
    this.forget(f.path); this.docs.set(f.path, d);
    if (d.is !== 'in') return d;
    const where = f.path.replace(/[/_.-]+/g, ' '), put = (key: string, text: [string, number][], whole: () => string): void => { d.keys.push(key); this.finder.put({ key, sort: f.kind as Hit['sort'], at: f.at, text, site: 'hub' }, whole); };
    let since = performance.now();
    if (!said?.sections.length || this.much + f.bytes > ALL) put(keyOf(f.path), [[d.title, 3], [where, .5]], () => d.title);
    else for (const [i, s] of said.sections.entries()) {
      put(keyOf(f.path, s.slug), [[d.title, i ? .4 : 3], [i ? '' : where, .5], [s.heading, 2.5], [s.text, 1]], () => this.passage(d, s.slug)?.text ?? '');
      if (performance.now() - since > SLICE) { await new Promise((r) => { setTimeout(r, 1); }); since = performance.now(); if (this.docs.get(f.path) !== d) break; }
    }
    if (d.keys.length > 1) this.much += d.bytes;
    return d;
  }
  private async said(f: There): Promise<Said> {
    const key = `${f.path}\n${f.at}\n${f.bytes}`, had = this.texts.get(key);
    if (had) { this.texts.delete(key); this.texts.set(key, had); return had; }
    let text: string;
    if (f.bytes <= LONG) text = await readFile(f.real, 'utf8'); else { const h = await open(f.real, 'r'); try { const b = Buffer.alloc(64 << 10), { bytesRead } = await h.read(b, 0, b.length, 0); text = b.toString('utf8', 0, bytesRead); } finally { await h.close(); } }
    return this.keep(key, saidIn(text, f.type === 'code' ? 'txt' : f.type || 'txt'), f.bytes > LONG);
  }
  private keep(key: string, all: Said, long = false): Said { const s = long ? { ...all, sections: all.sections.slice(0, 1).map((x) => ({ ...x, text: '' })) } : all; this.texts.set(key, s); if (this.texts.size > 24) this.texts.delete(this.texts.keys().next().value!); return s; }
  /** A part of one that was found, for the exact words in it. */
  private passage(d: Doc, slug: string): Section | undefined {
    const key = `${d.path}\n${d.at}\n${d.bytes}`;
    try { return (this.texts.get(key) ?? this.keep(key, saidIn(readFileSync(d.real, 'utf8'), d.type === 'code' ? 'txt' : d.type || 'txt'))).sections.find((s) => s.slug === slug); } catch { return undefined; }
  }

  // what is asked -----------------------------------------------------------------------------------------------------

  /** A document as it is now. Null when there is none, or it is locked. */
  async get(path: string): Promise<Doc | null> {
    const at = pathIn(path), { lock } = this;
    if (!at || !lock || lock.shut(at) || this.skipped(at)) return null;
    const f = await this.file(at), had = this.docs.get(at);
    if (!f) { this.forget(at); return null; }
    const d = had?.at === f.at && had.bytes === f.bytes && (had.is === 'shut') === lock.shut(at, had.tags) ? had : await this.take(f);
    return this.open(d, lock) ? d : null;
  }
  /** Of these, the ones nothing may be said of: they are locked, or whether they are can't be known. Asked after `get`, which reads the tags one gives itself. */
  shut(paths: string[]): Set<string> { const lock = paths.length && this.on ? this.lock : null; return new Set(paths.length && this.on ? paths.filter((p) => { const at = pathIn(p); return !lock || lock.shut(at) || this.docs.get(at)?.is === 'shut'; }) : []); }
  locked(path: string): boolean { return this.shut([path]).size > 0; }
  /** An address of the hub's own page, as we have it: the document that is shown there, and which heading. Any other stays what it is. */
  from(address: string): string {
    if (!/^https?:/i.test(address) || !URL.canParse(address)) return address;
    const u = new URL(address), said = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } }, path = pathIn(u.pathname === '/' ? u.searchParams.get('doc') ?? '' : u.pathname.startsWith('/raw/') ? said(u.pathname.slice(5)) : '');
    return path && isNear(u.hostname) && this.on && !this.skipped(path) && existsSync(join(this.dir, path)) ? hubTo(path, said(u.hash.slice(1))) : address;
  }
  /** One that is not where it was: the only one that is called so, a page of the Gauntlet's own first. */
  async moved(path: string): Promise<Doc | null> {
    const name = basename(path), { lock } = this;
    if (!name || !lock || this.locked(path) || await this.file(pathIn(path))) return null;
    if (!this.looked) await this.ready();
    const same = [...this.docs.values()].filter((d) => this.open(d, lock) && basename(d.path) === name), own = same.filter((d) => /(^|\/)gauntlet\//i.test(d.path));
    return this.get((own[0] ?? (same.length === 1 ? same[0] : undefined))?.path ?? '');
  }
  /** All that can be read here, once it was looked through. */
  async all(): Promise<Doc[]> { const { lock } = this; if (lock && !this.looked) await this.ready(); return lock ? [...this.docs.values()].filter((d) => !!d.type && this.open(d, lock)) : []; }
  /** What is locked, read only so that what belongs to it is known and kept out of sight as well: never to be shown, nor said to be there. Null when that is not known: then everything is. */
  async behind(): Promise<Behind[] | null> {
    const { lock } = this, out: Behind[] = [];
    if (!this.on) return out;
    if (!lock) return null;
    if (!this.looked) await this.ready();
    for (const f of (await this.list()).values()) if (f.type && f.type !== 'code' && f.bytes <= LONG && (lock.shut(f.path) || this.docs.get(f.path)?.is === 'shut')) try { const { title, sections } = saidIn(await readFile(f.real, 'utf8'), f.type); out.push({ path: f.path, title, sections: sections.map((s) => ({ ...s, text: '' })) }); } catch { /* nothing is known of it */ }
    return out;
  }
  /** The same, without asking whether it is there still. */
  had(path: string): Doc | null { const { lock } = this, d = this.docs.get(pathIn(path)); return lock && this.open(d, lock) ? d : null; }
  /** What its parts are called, and what they say. */
  async parts(path: string): Promise<Said | null> { const d = await this.get(path); return d?.type ? this.said(d) : null; }
  /** What one says, to be read. */
  async read(path: string): Promise<{ text: string; type: Type; base: string } | null> {
    const d = await this.get(path);
    if (!d?.type) return null;
    const text = (await readFile(d.real, 'utf8')).replace(/^\ufeff/, ''), base = hubTo(d.path);
    // Of code, each stretch between two empty lines is a piece that can be written on.
    if (d.type !== 'code') return { text: d.type === 'md' ? bare(text) : text, type: d.type, base };
    const fence = '`'.repeat(Math.max(3, ...(text.match(/`{3,}/g) ?? []).map((t) => t.length + 1)));
    return { text: `# ${d.title.replace(/([\\`*_[\]<>#])/g, '\\$1')}\n\n${text.split(/\r?\n(?:[ \t]*\r?\n)+/).filter((p) => p.trim()).map((p) => `${fence}${extname(d.path).slice(1)}\n${p.replace(/\s+$/, '')}\n${fence}`).join('\n\n')}`, type: 'md', base };
  }
  /** The file of a picture, a film, a sound or a PDF there; also of one that only stands in a document. */
  async shows(path: string): Promise<{ real: string; mime: string } | null> {
    const at = pathIn(path), { lock } = this, f = at && lock && !lock.shut(at) ? await this.file(at) : null;
    return f && !f.type ? { real: f.real, mime: f.mime } : null;
  }

  /** What was asked for by its words, best first: of each document the best few parts. */
  async find(q: string, n = 40): Promise<Passage[]> {
    const { lock } = this, ask = asked(q), times = new Map<string, number>(), best: Hit[] = [];
    this.look();
    if (!lock || !(ask.words.length || ask.exact.length) || ask.colour) return [];
    for (const x of this.finder.find(ask, { only: (key) => this.open(this.docs.get(whereIs(key).path), lock) })) {
      const { path } = whereIs(x.key), had = times.get(path) ?? 0;
      if (had > 2) continue;
      times.set(path, had + 1);
      if (best.push(x) >= n) break;
    }
    // One's own words come before what others say as well.
    return (await Promise.all(best.map((x) => this.told({ ...x, score: x.score * .8 }, [...ask.exact, ...ask.words])))).flat();
  }
  /** What in it is on the same thing as some words: only what has nearly all that is particular in them, and one part of a document. */
  async near(text: string, not: string[] = [], n = 2): Promise<Passage[]> {
    const { lock } = this, had = new Set(not), fresh = (what: string): boolean => !had.has(what) && !!had.add(what);
    if (!lock || !this.looked) return [];
    const all = this.finder.near(text, { not: (key) => !this.open(this.docs.get(whereIs(key).path), lock), n: 12, share: .6 }).filter((x) => fresh(whereIs(x.key).path)).slice(0, 2 * n), told = (await Promise.all(all.map((x) => this.told(x, text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])))).flat();
    // The same page can be there twice, by itself and in the volume it is from.
    return told.filter((x) => fresh(x.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60) || x.key)).slice(0, n);
  }
  /** Something found in it: what document it is, which part of it, and the words around those that were asked for. */
  private async told(x: Hit, words: string[]): Promise<Passage[]> {
    const { path, slug } = whereIs(x.key), d = await this.get(path), s = d?.type ? (await this.said(d)).sections.find((p) => p.slug === slug) : undefined;
    return d ? [{ ...x, title: d.title, part: s && s.heading !== d.title ? s.heading : '', text: around(s?.text ?? '', words) }] : [];
  }
}

/** The hub's documents as things of Outline's. `small`: where what is known of a page is kept. */
export function beside(hub: Hub, store: Store, small: () => string): Beside {
  const find = async (t: Thing): Promise<Doc | null> => { const { path } = hubAt(t.url)!; return await hub.get(path) ?? await hub.moved(path); };
  return {
    from: (address) => hub.from(address),
    hint: (path) => { const d = hub.had(path); return d && { kind: d.kind, mime: d.mime, title: d.title }; },
    file: async (t) => { const { path } = hubAt(t.url)!; return (await hub.shows(path) ?? await hub.shows((await hub.moved(path))?.path ?? ''))?.real ?? null; },
    text: async (t) => {
      const d = await find(t), said = d && await hub.read(d.path), { path } = hubAt(t.url)!;
      return said ?? { text: hub.locked(path) ? '' : outlineOf(t, store, await readFile(join(small(), `${t.id}.html`), 'utf8').catch(() => '')), type: 'html', base: '' };
    },
  };
}
const safe = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The headings of a document, for a computer it is not on. */
export const headings = (title: string, heads: { text: string; level: number }[]): string => `<title>${safe(title)}</title>${heads.map(({ text, level }) => `<h${level}>${safe(text)}</h${level}>`).join('\n')}`;
/** What is known of one that is not on this computer: its name, its headings, if the hub sent them, and the words one wrote on, each under its heading. */
function outlineOf(t: Thing, store: Store, kept: string): string {
  const heads = saidIn(kept, 'html').sections.filter((s) => s.level).map((s) => ({ ...s, on: [] as string[] })), top: string[] = [];
  for (const { line: { at }, depth } of store.page(`t:${t.id}`)) {
    if (depth || !at || !(at.exact || at.heading)) continue;
    let head = heads.find((h) => at.slug ? h.slug === at.slug : !!at.heading && h.heading === at.heading);
    if (!head && at.heading) heads.push(head = { level: 2, heading: at.heading, slug: at.slug ?? '', hub: '', text: '', on: [] });
    const all = head?.on ?? top;
    if (at.exact && at.exact !== head?.heading && !all.includes(at.exact)) all.push(at.exact);
  }
  const said = (on: string[]): string => on.map((x) => `<p>${safe(x)}</p>`).join('\n');
  return `<title>${safe(t.title)}</title><article>${said(top)}${heads.map((h) => `<h${h.level}>${safe(h.heading)}</h${h.level}>${said(h.on)}`).join('\n')}</article>`;
}

/** What a part of a document goes by among what is found, and which it is. */
export const keyOf = (path: string, slug = ''): string => `h:${hubTo(path, slug).slice(4)}`;
export const whereIs = (key: string): { path: string; slug: string } => hubAt(`hub:${key.slice(2)}`)!;

/** The words about the first of those that were asked for. */
function around(text: string, words: string[]): string {
  const said = squash(text), low = flat(said), at = Math.min(...words.map((w) => { const i = low.search(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[^\p{L}\p{N} ]/gu, '.')}`, 'u')); return i < 0 ? Infinity : i; }));
  if (at === Infinity || at < 80) return cut(said, 220);
  const from = said.indexOf(' ', at - 60) + 1;
  return `…${cut(said.slice(from), 220)}`;
}
