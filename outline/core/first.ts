// What was written in the first Outline and never left it: notes on a gauntlet that the hub does not have, those from before
// they were shared, and answers, which are shared only when someone says so. They lie in that app's own file, which is only
// read here. Nothing of it comes by itself: someone asks for it, in the settings. Each goes where it was written, to the
// section of the hub's document; one whose document is not known goes into an outline that is called after its volume.
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { between, cut, idOf, squash } from './bits.ts';
import type { Said, Section } from './doc.ts';
import { firstHome } from './home.ts';
import type { Behind } from './hub.ts';
import { isObject, LAID, line, list, NAME, time, words, type Note } from './notes.ts';
import type { Outline } from './outline.ts';
import { by } from './place.ts';
import { reach } from './section.ts';
import { typed } from './words.ts';

/** One of them: in which volume, module and section it was written, or on which page of the hub's; on which words, or what question it answers. */
export interface Own { id: string; at: number; edited: number; volume: string; path: string; module: string; unit: string; doc: string; page: string; title: string; slug: string; text: string; quote: string; before: string; after: string; asks: string }
const MOST = { bytes: 64 << 20, text: 200_000, quote: 4000 };

/** What the first Outline calls a section, from its heading. */
const unitOf = (heading: string): string => squash(heading.replace(/^Ground Floor\s*[—–-]\s*/, 'Ground Floor: ').replace(/`/g, '')).toLowerCase();
const squeezed = (s: string): string => s.replace(/\s+/g, '');

/** All that is in its file. Any program could have written that. */
export function ownIn(text: string): Own[] {
  let all: unknown;
  try { all = JSON.parse(text); } catch { return []; }
  if (!isObject(all)) return [];
  const out = new Map<string, Own>(), add = (n: Record<string, unknown>, more: Partial<Own>): void => {
    const at = time(n.at), one: Own = { id: String(n.id), at, edited: time(n.edited) || at, volume: '', path: '', module: '', unit: '', doc: '', page: '', title: '', slug: '', text: words(n.text, MOST.text).trim(), quote: '', before: '', after: '', asks: '', ...more };
    if (NAME.test(one.id) && at && (one.text || one.quote)) out.set(one.id, one);
  }, on = (n: Record<string, unknown>): Partial<Own> => ({ quote: squash(words(n.exact, MOST.quote)), before: words(n.prefix, 200), after: words(n.suffix, 200) });
  for (const [name, v] of Object.entries(isObject(all.volumes) ? all.volumes : {})) {
    if (!isObject(v)) continue;
    const of = { volume: line(name, 200), path: typeof v.path === 'string' ? v.path.slice(0, 4000) : '' };
    // Without words of its own a note says only where it is: at the heading, or at the task.
    for (const n of list(v.annotations)) { const unit = line(n.unit, 300); add(n, { ...of, module: line(n.module, 40), unit, ...((n.selected ?? unitOf(line(n.exact, 300)) !== unitOf(unit)) ? on(n) : {}) }); }
    // An answer has no name in there; where it is shared it goes by this one.
    for (const n of list(v.notebook)) if (typeof n.answer === 'string' && n.answer.trim()) add(n, { ...of, id: createHash('sha256').update(`${n.at}\n${n.id}\n${n.answer}`).digest('hex').slice(0, 24), module: line(n.module, 40), unit: line(n.unit, 300), text: words(n.answer, MOST.text).trim(), asks: words(n.prompt, MOST.quote).trim() || line(n.title, 300) });
  }
  if (isObject(all.outline)) for (const n of list(all.outline.notes)) add(n, { unit: line(n.heading, 300), doc: line(n.doc, 1000), page: line(n.page, 300), title: line(n.title, 300), slug: line(n.slug, 300), ...on(n) });
  return [...out.values()];
}

/** Where one was written: `doc` is '' when that is not known; `says`: all that stands in that section, also in the smaller ones in it. `shut`: it is locked in the hub, and nothing is said of it. */
interface At { doc: string; section: Section | undefined; says: string; shut: boolean }

export class First {
  private o: Outline;
  private file: string;
  private mark = '';
  private run: Promise<void> | null = null;
  private all: Own[] = [];
  /** Those that are on what is locked. */
  private shut = new Set<string>();
  /** What became of them, once someone asked: how many are on their pages, and in which outlines the others are. */
  came: { on: number; in: string[] } | null = null;

  constructor(o: Outline, dir = firstHome()) { this.o = o; this.file = join(dir, 'state.json'); }
  /** How many are only there. */
  get waits(): number { return this.only(this.all).filter((n) => !this.shut.has(n.id)).length; }
  private only(all: Own[]): Own[] { return all.filter((n) => !this.o.store.lines.has(n.id)); }

  /** Read again, if there is something new in it, or something else is locked than before. */
  look(): Promise<void> { return this.run ??= this.read().finally(() => { this.run = null; }); }
  private async read(): Promise<void> {
    const s = await lstat(this.file).catch(() => null), there = !!s?.isFile() && s.size <= MOST.bytes, mark = there ? `${s!.size} ${s!.mtimeMs} ${this.o.hub.locks}` : '';
    if (mark === this.mark) return;
    const all = there ? ownIn(await readFile(this.file, 'utf8').catch(() => '')) : [], shut = new Set<string>();
    for (const [n, at] of await this.places(this.only(all))) if (at.shut) shut.add(n.id);
    this.all = all; this.shut = shut; this.mark = mark;
  }

  /** All that is not here yet, each at its place. */
  async bring(): Promise<void> {
    await this.run;
    this.mark = '';
    await this.look();
    const { o } = this, { store: s } = o, all = (await this.places(this.only(this.all))).filter(([, { shut }]) => !shut), notes = all.flatMap(([n, { doc, section, says }]): Note[] => (doc ? [{
      id: n.id, at: n.at, edited: n.edited, page: basename(doc), doc, title: n.title, heading: section?.heading ?? '', slug: section?.hub ?? '', ...(says && n.asks && !n.quote ? asked(says, n.asks) : { quote: n.quote, before: n.before, after: n.after }), text: n.text, lines: [], thing: '', spot: '', own: '',
    }] : []));
    if (notes.length) await o.sent.brings(notes);
    const on = notes.filter((n) => s.lines.has(n.id)).length, names = new Set<string>(), order = new Intl.Collator('en', { numeric: true });
    for (const [n, { doc }] of all.sort(([a], [b]) => order.compare(a.volume, b.volume) || order.compare(a.module, b.module) || a.at - b.at)) if (!s.lines.has(n.id) && !(doc && o.hub.locked(doc))) names.add(await this.apart(n));
    this.came = { on, in: [...names] };
  }
  /** One whose page is not known: under its module and its section, in an outline called after the volume. */
  private async apart(n: Own): Promise<string> {
    const { o } = this, { store: s } = o, place = o.newLibrary(n.volume || 'From the first Outline', n.at), to = `l:${place.id}`;
    // A new section is after those that are there, at the end of what it is in.
    const head = (of: string, says: string, look: string): string => {
      const id = idOf(`first ${to}\n${of}\n${says}`), rows = s.page(to).map(({ line: l, depth }) => ({ id: l.id, depth, look: s.seen(l).look })), i = rows.findIndex((r) => r.id === of), last = rows.slice(0, i < 0 ? rows.length : reach(rows, i)).findLast((r) => !r.depth), at = last ? by(s, last.id, true) : { page: to };
      if (says && !s.lines.has(id)) s.change([['line', id, { page: to, up: '', pos: between(at.after ?? null, at.before ?? null), words: typed(says), look, made: n.at }]], '', n.at);
      return says ? id : of;
    };
    const under = head(head('', n.module || n.title, 'h2'), n.unit, 'h3'), pictures: string[] = [], quote = n.quote || cut(squash(n.asks), 600);
    for (const [, path] of n.text.matchAll(LAID)) { const id = await o.sent.shared.picture(path, '', n.at).catch(() => ''); if (id) pictures.push(id); }
    const md = n.text.replace(/!\[[^\]]*\]\((Shared\/Outline\/pictures\/[^)\s]+)\)/g, '').trim();
    await o.put({ id: n.id, to, ...(under ? { under } : {}), ...(quote ? { quote, from: { title: n.title || [n.volume, n.module].filter(Boolean).join(', ') } } : {}), ...(md || !pictures.length ? { md: md || n.text } : { md: '**·**' }), at: n.at, then: true, quiet: true });
    if (pictures.length) s.change([['line', n.id, { things: [...s.lines.get(n.id)!.things, ...pictures], ...(md ? {} : { words: '' }) }]], '', n.at);
    return place.name;
  }

  /** Where each of them was written. */
  private async places(all: Own[]): Promise<[Own, At][]> {
    const known = new Map<string, At>(), out: [Own, At][] = [], behind = all.length ? await this.o.hub.behind() : [];
    for (const n of all) { const key = [n.path, n.module, n.unit, n.doc, n.page].join('\n'); let at = known.get(key); if (!at) known.set(key, at = await this.place(n, behind)); out.push([n, at]); }
    return out;
  }
  private async place(n: Own, behind: Behind[] | null): Promise<At> {
    const { hub } = this.o, none: At = { doc: '', section: undefined, says: '', shut: false }, file = n.path.split('::')[0], rel = hub.on && isAbsolute(file) ? relative(hub.dir, file).split(sep).join('/') : '';
    if (!hub.on) return none;
    if (!behind) return { ...none, shut: true };
    const there = rel && !/^\.\.(\/|$)/.test(rel) && !isAbsolute(rel) ? rel : '', at = async (path: string): Promise<At> => { const said = await hub.parts(path).catch(() => null), section = sectionOf(said, n.unit), i = section ? said!.sections.indexOf(section) : -1, to = i < 0 ? -1 : said!.sections.findIndex((x, j) => j > i && x.level <= section!.level); return { doc: path, section, says: i < 0 ? '' : said!.sections.slice(i, to < 0 ? undefined : to).map((x) => `${x.heading}\n${x.text}`).join('\n'), shut: hub.locked(path) }; };
    const page = n.page || (/\.x?html?$/i.test(file) ? basename(file) : '');
    // What belongs to a page that is locked is known by the same: by where that is, or by what it is called and has in it.
    if ((there && hub.locked(there)) || (n.doc && hub.locked(n.doc)) || behind.some((b) => (page ? basename(b.path) === page : calls(b.title, n.module) && !!sectionOf(b, n.unit)))) return { ...none, shut: true };
    if (n.doc || n.page) { const d = (n.doc && await hub.get(n.doc)) || await hub.get(n.page) || await hub.moved(n.page); return d ? at(d.path) : n.doc ? { ...none, doc: n.doc, section: { level: 2, heading: n.unit, slug: n.slug, hub: n.slug, text: '' } } : none; }
    // A page by itself goes by its file; one of a site, or of a volume in Markdown, by what it is called there: `M3 — Services`.
    if (/\.x?html?$/i.test(file)) { const d = (there && await hub.get(there)) || await hub.moved(basename(file)); if (d) return at(d.path); }
    const open = (await hub.all()).filter((d) => calls(d.title, n.module)), beside = open.filter((d) => there && d.path.startsWith(there.replace(/[^/]*$/, ''))), all = await Promise.all((beside.length ? beside : open).slice(0, 40).map((d) => at(d.path))), with1 = all.filter((x) => x.section);
    return with1.length === 1 ? with1[0] : !with1.length && all.length === 1 ? all[0] : none;
  }
}
/** `M3 — Services` is called `M3`. */
const calls = (title: string, module: string): boolean => !!module && title.startsWith(module) && /^\s+[—–-]\s/.test(title.slice(module.length));
const sectionOf = (said: Pick<Said, 'sections'> | null, unit: string): Section | undefined => (unit ? said?.sections.find((s) => s.level && unitOf(s.heading) === unitOf(unit)) : undefined);
/** The first words of a question that stand on its page: an answer is a note on those. */
function asked(says: string, asks: string): Pick<Note, 'quote' | 'before' | 'after'> {
  const all = squeezed(says);
  for (const l of asks.split('\n')) {
    const quote = squash(l.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)(?=\S)(.+?)(?<=\S)\1/g, '$2')).slice(0, 300).trim(), is = squeezed(quote), i = is.length >= 12 ? all.indexOf(is) : -1;
    if (i >= 0) return { quote, before: all.slice(Math.max(0, i - 24), i), after: all.slice(i + is.length, i + is.length + 24) };
  }
  return { quote: '', before: '', after: '' };
}
