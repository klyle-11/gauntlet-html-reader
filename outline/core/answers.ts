// What other apps on this computer can ask of Outline, and what it tells those who follow it. WIRE.md says so to whoever
// writes such an app. A command in a terminal and an assistant get the same answers (terminal.ts).
import { isOpen, tellWindows, type More } from './api.ts';
import { hueOf, idOf } from './bits.ts';
import { mayAsk } from './extension.ts';
import { cutOf, given, no, own, says, time, type Asker } from './given.ts';
import { opened } from './item.ts';
import { LOCKED, type Outline, type Put } from './outline.ts';
import { changed, type Pencil } from './place.ts';
import { over, reach, type Row } from './section.ts';
import { canonical, rank, type Line, type Op, type Spot, type Thing } from './store.ts';
import { addressed, written, type Names } from './text.ts';
import { Wire, type Message, type Reply } from './wire.ts';
import { places } from './words.ts';
export type { Asker } from './given.ts';

/** Without what says nothing. */
const said = (all: Record<string, unknown>): Reply => Object.fromEntries(Object.entries(all).filter(([, v]) => v !== '' && v !== 0 && v !== null && v !== undefined && v !== false && !(Array.isArray(v) && !v.length)));

/** Where a window is to go: a page or a line; at the edge or in the tab one has, on the whole desk, or over the other apps as a card. `on`: where in what one reads there someone wants to write. */
export interface Go { at: string; as?: 'desk' | 'card'; on?: Spot }
/** So long is it still where one writes. */
const LIES = 30 * 60_000;
/** So long is something still to be shown that no window was there for. */
const WAITS = 12 * 3_600_000;
/** So long is it known what something is that was copied. */
const KNOWN = 60 * 60_000;

/** What there is to choose from: “Saved for later” first (`later: true`, the day's page), then every outline, the one written in last first, each with its headings. */
export const placesOf = (o: Outline, most = Infinity): Reply[] => o.menu().slice(0, most).map(({ id, title, at, heads, hue, later }) => ({ at: id, name: title, ...(hue === undefined ? {} : { hue }), ...(later ? { later } : {}), used: at, ...said({ heads: heads.map((h) => said({ at: `n:${h.id}`, name: h.text, depth: h.depth })) }) }));

/** One for each Outline that is open. */
export class Answers {
  private o: Outline;
  /** What each app put here since Outline was opened, by where that is. */
  private brought = new Map<string, Op[]>();
  /** What is in sight in each window, the one that was used last at the end. */
  private windows = new Map<string, string[]>();
  /** Where a window is to go as soon as there is one, since when, and who is told that it did. */
  private wanted: { go: Go; at: number; done?: () => void } | null = null;
  /** Where the pencil was put down last, and when. */
  private pencil: Pencil & { at: number } = { page: '', line: '', at: 0 };
  constructor(o: Outline) { this.o = o; o.unseen.sight = () => this.shown; o.pencil = { here: () => this.here(), went: (page, line) => this.went(page, line) }; o.sent.notes.onNow = (to, done) => { this.goes(to, done); }; }

  /** What was picked up in other apps last, dragged or copied: what it is, should it land here. Nothing of it is written down. */
  private picked: { p: Put; at: number }[] = [];

  /** What each app is changing here now. The next that it asks for comes after that, so what it sends lies in the order it was sent. */
  private busy = new Map<string, Promise<unknown>>();

  async answer(m: Message, from: Asker): Promise<Reply> {
    const can = Object.hasOwn(this.can, m.do) ? this.can[m.do] : no(`Outline does not know how to “${m.do}”. It can: ${TAKES.join(', ')}.`);
    // Also what one left here while Outline was closed, when it was let go since.
    if (!mayAsk(from.app, this.o.settings.now.extensions)) no('This extension was not let in. That is done in Outline’s settings, where it is kept.');
    if (!['put', 'change', 'take back'].includes(m.do)) return can(m, from);
    const now = (this.busy.get(from.app) ?? Promise.resolve()).then(() => can(m, from)), done = now.catch(() => {}).finally(() => { if (this.busy.get(from.app) === done) this.busy.delete(from.app); });
    this.busy.set(from.app, done);
    return now;
  }

  readonly can: Record<string, (m: Message, from: Asker) => Reply | Promise<Reply>> = {
    put: async (m, from) => {
      const { o } = this, p = given(m, from), cut = cutOf(m);
      if (p.as === 'outline') { const { page, name } = await o.outline(p); this.brought.set(`${from.app} ${page}`, [['place', page.slice(2), {}]]); return { at: page, name }; }
      const had = p.id ? o.store.lines.get(p.id) : undefined;
      if (had && !(had.gone && p.again)) {
        // Sent again, and later than what stands there: it says now what it says there.
        if (p.text && p.at) o.store.change(changed(o.store, had.id, { words: o.words(p.text) }), '', Math.min(p.at, Date.now()), true);
        return said({ at: `n:${had.id}`, page: had.page, name: o.called(had.page), gone: had.gone > 0, cut });
      }
      const here = /^here$/i.test(p.to ?? '') ? this.here() : null;
      if (here) Object.assign(p, { to: here.page, pencil: here }); else if (p.to) p.to = this.place(p.to, true);
      const { line, last, thing, page, undo } = await o.put(p);
      // What comes next comes after it; also when the person chose this place just now.
      if (here ? here.line && !here.before : m.here === true && /^[dl]:/.test(page)) this.went(page, last);
      this.brought.set(`${from.app} n:${line}`, undo.map((id) => ['line', id, {}]));
      o.came({ page, lines: undo, via: p.via ?? from.app });
      return said({ at: `n:${line}`, thing: thing && `t:${thing}`, page, name: o.called(page), cut });
    },
    change: (m, from) => {
      const s = this.o.store, at = m.id !== undefined ? `n:${own(from, m.id)}` : this.place(says(m, 'at') ?? ''), text = says(m, 'text'), l = at[0] === 'n' ? s.lines.get(at.slice(2)) : undefined, when = time(m.when);
      if (!l || l.gone) return no(`There is no line ${m.id ?? at}.`);
      if (m.done !== undefined && typeof m.done !== 'boolean') no('“done” has to be true or false.');
      if (text === undefined && m.done === undefined) no('Say what to change: “text” or “done”.');
      s.change(changed(s, l.id, { ...(text === undefined ? {} : { words: this.o.words(text) }), ...(m.done === undefined ? {} : { done: m.done as boolean }) }), '', when ? Math.min(when, Date.now()) : 0, !!when);
      return this.line(s.line(l.id)!, 0);
    },
    'take back': (m, from) => {
      const s = this.o.store, id = m.id === undefined ? '' : own(from, m.id), key = `${from.app} ${id ? `n:${id}` : says(m, 'at')}`, when = time(m.when), lines = id && s.lines.has(id) ? [id] : [];
      // Of a text with a name, the lines after the first are called after it.
      for (let n = 1; lines.length && s.lines.has(idOf(`${id} ${n}`)); n++) lines.push(idOf(`${id} ${n}`));
      const ops = id ? lines.map((l): Op => ['line', l, {}]) : this.brought.get(key) ?? no('An app can take back what it put here since Outline was opened, or what it gave an “id”.');
      s.change(ops.map(([kind, of]) => [kind, of, { gone: Math.min(when ?? Infinity, Date.now()) }]), '', when ? Math.min(when, Date.now()) : 0, !!when);
      this.brought.delete(key);
      return {};
    },
    carry: (m, from) => { this.picked = [{ p: given(m, from), at: Date.now() }, ...this.picked].slice(0, 20); return {}; },
    find: async (m) => {
      // What one keeps here. The hub's documents are for the person at this computer alone: the hub hands them to no program either.
      const { hits, when } = await this.o.find(says(m, 'q') ?? '', Math.min(500, Number(m.most) || 60), false);
      return { ...said({ when }), hits: hits.flatMap((x) => this.hit(x.key)) };
    },
    read: (m, from) => {
      // What became of what the app put here itself, by the names it gave: where it stands now. What was taken away is left out.
      if (Array.isArray(m.ids)) {
        const mine = m.ids.slice(0, 1000).flatMap((id) => { const l = typeof id === 'string' && id && id.length < 1000 ? this.o.store.lines.get(own(from, id)) : undefined; return l && !l.gone && l.page ? [said({ id, at: `n:${l.id}`, page: l.page, name: this.o.called(l.page) })] : []; }), had = m.at && this.o.store.byUrl.get(canonical(String(m.at)));
        return { ...(had ? this.can.read({ do: 'read', at: `t:${had}` }, from) as Reply : {}), mine };
      }
      const { o } = this, s = o.store, at = this.place(says(m, 'at') ?? ''), id = at.slice(2), page = at[0] === 'n' ? s.lines.get(id)!.page : at, t = at[0] === 't' ? s.things.get(id) : undefined;
      let rows = s.page(page);
      if (at[0] === 'n') { const all = rows.map(({ line: l, depth }): Row => ({ id: l.id, depth, look: l.look })), i = all.findIndex((r) => r.id === id); rows = i < 0 ? [] : rows.slice(i, reach(all, i)).map((r) => ({ ...r, depth: r.depth - all[i].depth })); }
      const head = { at, name: o.name(at), ...said({ page: at === page ? '' : page, thing: t && this.thing(t), pieces: t && [...s.pieces.get(id) ?? []].flatMap((p) => { const x = s.things.get(p)!; return x.gone ? [] : [{ ...this.thing(x), ...said({ in: this.stands(`t:${p}`) }) }]; }), in: this.stands(at) }) };
      if (m.as === 'md') return { ...head, md: written({ page: () => rows, things: s.things }, at, this.names).text };
      if (m.as === 'things') { const had = new Set<string>(); return { ...head, things: opened(s, rows, new Set([page])).flatMap(({ line: l }) => l.things.flatMap((x) => { const of = s.things.get(x); if (!of || of.gone || had.has(x)) return []; had.add(x); return [{ ...this.thing(of), line: `n:${l.id}` }]; })) }; }
      if (m.as !== undefined && m.as !== 'lines') no('“as” can be “lines”, “md” or “things”.');
      return { ...head, lines: rows.filter((r) => r.line.words || r.line.things.length || r.line.look === 'hr').map((r) => this.line(r.line, r.depth)) };
    },
    places: (m) => ({ here: this.pen(), places: placesOf(this.o, Number(m.most) || Infinity) }),
    open: (m) => {
      const at = this.place(says(m, 'at') ?? ''), as = says(m, 'as'), go: Go = { at }, name = this.o.called(at);
      if (as === 'desk' || as === 'card') go.as = as; else if (as) no('“as” can be “desk” or “card”; without it, the page comes out where pages do.');
      return { at, name, ...(this.goes(go) ? {} : { waiting: true }) };
    },
  };

  /** What landed here from another app, if one said what it is when it was picked up there: by its words, its own address or where it leads. */
  carried({ text = '', image = '', url = '' }: { text?: string; image?: string; url?: string }): Put | null {
    const solid = (s: string): string => s.replace(/\s+/g, ''), said = solid(text);
    return this.picked.find(({ p, at }) => Date.now() - at < KNOWN && (p.quote ? !image && !!said && solid(p.quote) === said : p.src ? p.src === image : !image && !!p.url && p.url === url))?.p ?? null;
  }

  /** The window that was used last goes there; false when there is none yet, and the next one will. `done`: a window has it. */
  private goes(go: Go, done?: () => void): boolean {
    this.wanted = null;
    for (const window of [...this.windows.keys()].reverse()) { if (tellWindows(this.o, { open: go }, window)) { done?.(); return true; } this.windows.delete(window); }
    this.wanted = { go, at: Date.now(), done };
    return false;
  }
  /** A window says what is in sight in it, when that changes and when one comes back to it, and where the pencil was put down. It hears where it was to go while there was none. */
  told(window: string, { at, pencil }: { at?: string[]; pencil?: Pencil }): { open?: Go } {
    if (at) { if (at.length) this.windows.delete(window); this.windows.set(window, at); this.o.unseen.looked(); }
    if (pencil) this.pencil = { ...pencil, at: Date.now() };
    const { wanted } = this;
    this.wanted = null;
    if (!wanted || Date.now() - wanted.at > WAITS) return {};
    wanted.done?.();
    return { open: wanted.go };
  }
  /** The pages in sight, of every window that is still there. */
  private get shown(): string[] { return [...this.windows].flatMap(([window, at]) => (at.length && isOpen(this.o, window) ? at : [])); }
  /** What is in sight, in the window that is used first, and the page one writes on. */
  get sight(): { at: Reply[]; here: Reply } { const at = [...new Set([...this.windows.values()].reverse().flat())], { page } = this.here(); return { at: at.flatMap((p) => this.seen(p)), here: { at: page, name: this.o.name(page) } }; }
  /** Where that is, for someone to choose it: the page, and the heading on it. */
  private pen(): Reply {
    const { page, line } = this.here(), rows = line ? this.o.store.page(page) : [], i = rows.findIndex((r) => r.line.id === line), all = rows.map(({ line: l, depth }): Row => ({ id: l.id, depth, look: l.look })), up = i < 0 ? -1 : rank(all[i].look) ? i : over(all, i);
    const lib = page[0] === 'l' ? this.o.store.libraries.get(page.slice(2)) : undefined;
    // A hue of nought is a hue: it is not left out as what is empty is.
    return { ...said({ at: page, name: this.o.called(page), later: page[0] === 'd', under: up < 0 ? '' : this.o.plain(rows[up].line.words) }), ...(lib ? { hue: hueOf(lib) } : {}) };
  }
  private went(page: string, line: string): void { this.pencil = { page, line, at: Date.now() }; tellWindows(this.o, { pencil: { page, line } }); }
  /** Where one writes: where the pencil lies; with none, the first page in sight that can be written on; today's when there is none either. */
  private here(): Pencil {
    const { o, pencil: p } = this, is = (to: string): boolean => /^d:/.test(to) || (/^l:/.test(to) && o.store.libraries.get(to.slice(2))?.gone === 0);
    if (Date.now() - p.at < LIES && is(p.page)) return { page: p.page, line: p.line, ...(p.before ? { before: true } : {}), ...(p.depth === undefined ? {} : { depth: p.depth }) };
    return { page: [...this.windows.values()].reverse().flat().find(is) ?? o.where('today')!, line: '' };
  }
  /** A page or a thing, as it is told to those who follow what is in sight. */
  private seen(at: string): Reply[] { const to = at === 'days' ? this.o.where('today')! : at, t = to[0] === 't' ? this.o.store.things.get(to.slice(2)) : undefined; return /^[dlt]:/.test(to) ? [t ? this.thing(t) : { at: to, name: this.o.name(to) }] : []; }
  /** A page or a thing, for another app to be put there. */
  async sent(at: string): Promise<Message> {
    const t = at[0] === 't' ? this.o.store.things.get(at.slice(2)) : undefined, from = { at, title: 'Outline' };
    if (t) { const { text, kind, mime: _m, at: _a, ...x } = this.thing(t); return { do: 'put', ...x, kind, ...(t.kind === 'piece' ? { quote: text, ...(t.md ? { quoteMd: t.md } : {}), ...(t.turns.length ? { turns: t.turns } : {}), from: { ...from, url: t.url, title: t.title, by: t.by } } : { text, from }) }; }
    const { name, md } = await this.can.read({ do: 'read', at, as: 'md' }, { app: '', name: '' }), { things } = await this.can.read({ do: 'read', at, as: 'things' }, { app: '', name: '' });
    return { do: 'put', as: 'outline', title: name, md, things, from };
  }

  /** What someone means: a place, a line or a thing by its address, a day, an outline by its name, something of the web by its address there. `make`: it is made, if there is none. */
  private place(to: string, make = false): string {
    const { o } = this, s = o.store, id = to.slice(2);
    if (/^here$/i.test(to)) return this.here().page;
    if (/^https?:\/\//i.test(to)) { const at = o.taker.at(to), had = s.byUrl.get(canonical(at)) ?? (make ? o.taker.url(at) : ''); return had ? `t:${had}` : no(`Nothing is kept from ${to}`); }
    if (/^[ntlo]:[\w-]{8,40}$/.test(to)) { const r = (to[0] === 'n' ? s.lines : to[0] === 't' ? s.things : s.libraries).get(id); if (r && !r.gone) return to; if (r) no(`${to} was taken away.`); }
    return o.where(to, make) ?? no(`Nothing here is called “${to}”.`);
  }
  /** Outlines and days by their names, files by where they are on this computer. */
  private names: Names = { page: (to) => (/^[dl]/.test(to) ? this.o.name(to) : ''), name: (to) => this.o.name(to), file: (t) => (t.file ? addressed(this.o.taker.path(t)!) : '') };
  /** The lines that name a place, or have a thing in them. */
  private stands(to: string): Reply[] { return [...this.o.store.uses.get(to) ?? []].flatMap((id) => { const l = this.o.store.lines.get(id)!; return l.gone || !l.page || l.page === to ? [] : [{ at: `n:${id}`, page: l.page, name: this.o.name(l.page) }]; }); }
  private thing(t: Thing): Reply { return this.o.isShut(t.id) ? { at: `t:${t.id}`, kind: t.kind, title: LOCKED } : said({ at: `t:${t.id}`, kind: t.kind, title: t.title, text: t.words || t.about, by: t.by, site: t.site, url: t.url, src: t.src === t.url ? '' : t.src, file: this.o.taker.path(t), mime: t.mime, w: t.w, h: t.h, secs: t.secs, of: t.of && `t:${t.of}`, spot: t.of && t.spot, made: t.made }); }
  private line(l: Line, depth: number): Reply { const text = this.o.plain(l.words), md = this.o.marked(l.words); return said({ at: `n:${l.id}`, depth, look: l.look, text, md: md === text ? '' : md, done: l.done, names: places(l.words), spot: l.at, made: l.made, things: l.things.flatMap((id) => { const t = this.o.store.things.get(id); return t && !t.gone ? [this.thing(t)] : []; }) }); }
  /** What was found, by its key. */
  private hit(key: string): Reply[] {
    const s = this.o.store, id = key.slice(2), l = key[0] === 'n' ? s.line(id) : undefined, t = key[0] === 't' ? s.things.get(id) : undefined, lib = key[0] === 'l' ? s.libraries.get(id) : undefined;
    return l ? [{ kind: 'line', page: l.page, name: this.o.name(l.page), ...this.line(l, 0) }] : t ? [this.thing(t)] : lib ? [{ at: key, kind: 'outline', name: lib.name, made: lib.made }] : [];
  }
}
export const TAKES = ['put', 'change', 'take back', 'carry', 'find', 'read', 'places', 'open'];

/** So often at most is it said that pages have changed. */
const OFTEN = 250;
/**
 * Outline on the wire: it answers, says which pages are in sight and which have changed, and its window can send to the
 * other apps that are there. `start`: how another app starts it when it is not running. Two programs of one Outline have one
 * name between them: whoever came second takes it up when the first has gone.
 */
export function connect(o: Outline, start: string[] = [], { dir, again = 20_000 }: { dir?: string; again?: number } = {}): More {
  const answers = new Answers(o), card = { app: 'outline', name: 'Outline', start, takes: TAKES }, wire = new Wire(card, (m, app, name) => answers.answer(m, { app, name }), dir);
  // In a browser it cannot be started by another app; the app can, if there is one.
  if (!start.length) card.start = wire.known().find((c) => c.app === 'outline')?.start ?? [];
  let trying: NodeJS.Timeout | null = null, telling: NodeJS.Timeout | null = null, closed = false, open = '';
  const news = new Set<string>(), begin = (): void => { void wire.start().catch(() => false).then((on) => { if (closed) wire.close(); else if (!on) trying = setTimeout(begin, again).unref(); }); };
  const off = o.store.on(({ rows, left }) => {
    for (const page of left) news.add(page);
    for (const [, kind, id] of rows) if (kind === 'line') { news.add(o.store.lines.get(id)?.page ?? ''); for (const l of o.store.family(id)) news.add(l.page); } else news.add(`${kind === 'thing' ? 't' : 'l'}:${id}`);
    telling ??= setTimeout(() => { telling = null; news.delete(''); if (news.size) wire.say('changed', { at: [...news] }); news.clear(); }, OFTEN).unref();
  });
  o.closing.push(() => { closed = true; off(); if (trying) clearTimeout(trying); if (telling) clearTimeout(telling); wire.close(); });
  begin();
  const json = (v: unknown): Response => Response.json(v, { headers: { 'cache-control': 'no-store' } });
  return async (path, req) => {
    // The apps something can be sent to.
    if (path === '/api/apps') return json(wire.known().filter((c) => c.app !== 'outline' && c.takes.includes('put')).map(({ app, name }) => ({ app, name })));
    if (req.method !== 'POST') return null;
    if (path === '/api/send') { const { to, at } = await req.json() as { to: string; at: string }; return json(await wire.send(to, await answers.sent(at))); }
    if (path === '/api/carried') return json(answers.carried(await req.json() as object));
    if (path === '/api/open') { const { by, ...told } = await req.json() as { by: string; at?: string[]; pencil?: Pencil }, go = answers.told(by, told), now = answers.sight, text = JSON.stringify(now); if (text !== open) { open = text; wire.say('open', now); } return json(go); }
    return null;
  };
}
