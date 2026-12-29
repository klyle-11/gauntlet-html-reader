// The foot of a page: what belongs to it without being written on it. Under an outline, what it rests on, the lines that
// name it, and those that only say its name. Under a day, what was written and kept that day elsewhere. Under today, the
// lines that are back; and while nothing is kept yet, what one can do here. Each is a few words until it is asked for.
import { answer, due, until, upcoming, type Answer } from '../core/again.ts';
import { cut, dayAt, dayOf } from '../core/bits.ts';
import type { There } from '../core/elsewhere.ts';
import { rank, type Line, type Row } from '../core/model.ts';
import { meant, names, saying, says } from '../core/named.ts';
import { sourceParts } from '../core/out.ts';
import { read, type Run } from '../core/words.ts';
import { keyed } from './does.ts';
import { h, ink } from './draw.ts';
import { sources } from './leave.ts';
import { said as whereSaid, where } from './life.ts';
import { mem } from './memory.ts';
import type { Page } from './page.ts';
import { rows } from './peek.ts';
import { named, nameFor, placeName, smallOf, tiny } from './things.ts';

type Part = 'sources' | 'names' | 'says' | 'back' | 'also';
const FEW = 12, FIRST = 5, NAMES = 6;

export class Foot {
  readonly el = h('footer.foot', { contenteditable: 'false' });
  private readonly on: string; private readonly page: Page;
  private open = new Set<Part>(); private every = new Set<Part>();
  private unsaid: string[] = [];
  private timer = 0; private asking = 0; private asked = 0;
  private off: () => void;
  /** `on`: the outline, or the day. */
  constructor(on: string, page: Page) {
    this.on = on; this.page = page;
    this.off = mem.on((given) => { if (given.some((r) => this.seen(r))) { this.soon(); this.ask(900); } });
    this.soon(0); this.ask(60);
  }
  close(): void { clearTimeout(this.timer); clearTimeout(this.asking); this.off(); }
  /** Whether a change can be seen here. A day that is over says only what was made that day, and stands still while one writes today. */
  private seen([stamp, kind, id, f]: Row): boolean {
    if (kind === 'thing') return this.on[0] === 'd' && (!stamp || 'title' in f) && mem.pages.has(`t:${id}`);
    if (kind === 'place') return true;
    if (!('words' in f || 'back' in f || 'gone' in f || 'page' in f || 'things' in f)) return false;
    const day = this.on[0] === 'd' ? this.on.slice(2) : '', l = mem.lines.get(id);
    return !day || day === dayOf(Date.now()) || !l || l.page === this.on || dayAt(l.made) === day;
  }
  /** A moment after the last of several changes; but the first time at once, so that it comes with the page. */
  soon(ms = 200): void { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.draw(), this.stood ? ms : 0); }
  private stood = false;
  /** Which lines say the name of the outline is known by the app, which has an index of every word. */
  private ask(ms: number): void {
    if (this.on[0] !== 'l') return;
    clearTimeout(this.asking);
    this.asking = window.setTimeout(async () => { const turn = ++this.asked; try { const got = await (await fetch(`/api/unsaid?page=${this.on}`)).json() as string[]; if (turn === this.asked && got.join() !== this.unsaid.join()) { this.unsaid = got; this.draw(); } } catch { /* the app is closing */ } }, ms);
  }
  private turn(part: Part): void { if (!this.open.delete(part)) this.open.add(part); this.draw(); }

  private draw(): void {
    if (!this.el.isConnected) { if (this.page.el.isConnected) this.timer = window.setTimeout(() => this.draw(), 60); return; }
    const parts = this.on[0] === 'l' ? this.outline() : [...(this.on.slice(2) === dayOf(Date.now()) ? this.today() : []), ...this.also()], at = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.part : undefined;
    this.el.replaceChildren(...parts); this.stood = true;
    // The keys are still where they were.
    if (at) this.el.querySelector<HTMLElement>(`[data-part="${at}"]`)?.focus({ preventScroll: true });
  }
  private word(part: Part, says: string): HTMLElement { return h('button', { 'data-part': part, 'aria-expanded': String(this.open.has(part)), class: this.open.has(part) ? 'on' : undefined, onclick: () => this.turn(part) }, ink(says)); }

  // under an outline --------------------------------------------------------------------------------------------------

  private outline(): Node[] {
    const l = sources(this.on), n = l.sources.length, first = new Map([...l.of].reverse().map(([id, r]) => [r.source.n, id])), cited = this.open.has('sources') && n > 0, about = names(mem, this.on), had = new Set(about.map((x) => mem.says(x.id))), name = mem.libraries.get(this.on.slice(2))?.name ?? '', only = this.unsaid.flatMap((id) => { const x = mem.line(id); return x && !x.gone && !had.has(id) && name && says(x.words, name) ? [x] : []; });
    // Each source has its number where it is used, while they are shown.
    this.page.el.classList.toggle('cited', cited);
    for (const el of this.page.view.dom.querySelectorAll<HTMLElement>('.row [data-thing]')) { const r = l.of.get(el.dataset.thing!); if (r) el.dataset.n = String(r.source.n); else delete el.dataset.n; }
    const many = (k: number, one: string): string => `${k} ${one}${k === 1 ? '' : 's'}`;
    return [
      ...(n ? [this.word('sources', many(n, 'source'))] : []), ...(about.length ? [this.word('names', `named in ${many(about.length, 'line')}`)] : []), ...(only.length ? [this.word('says', `said in ${about.length ? `${only.length} more` : many(only.length, 'line')}`)] : []),
      ...(cited ? [h('ol', null, l.sources.map((s) => { const p = sourceParts(s), id = first.get(s.n)!, of = mem.things.get(id)?.of || id; return h('li', { 'data-thing': of, draggable: 'true', title: s.url || undefined }, ink([p.by, p.title, p.more].filter(Boolean).join(', '))); }))] : []),
      ...(this.open.has('names') && about.length ? [this.list('names', about, (x) => spoken(read(x.words)))] : []),
      ...(this.open.has('says') && only.length ? [this.list('says', only, (x) => spoken(saying(x.words, name)), (x) => [h('button.join', { title: `Here “${name}” means this outline`, onclick: (e: Event) => { e.stopPropagation(); this.join([x], name); } }, ink('link it'))]), ...(only.length > 1 ? [h('button.join.every', { onclick: () => this.join(only, name) }, ink(`link all ${only.length}`))] : [])] : []),
    ];
  }
  /** What is said there means the outline from now on. All of it is one step to take back. */
  private join(some: Line[], name: string): void { mem.change(some.map((x) => ['line', mem.says(x.id), { words: meant(mem.line(x.id)!.words, name, this.on) }])); }
  private list(part: Part, all: Line[], words: (l: Line) => Node[], more: (l: Line) => HTMLElement[] = () => []): HTMLElement {
    const some = this.every.has(part) ? all : all.slice(0, FEW);
    return h('div.life', null, some.map((l) => h('div.said', { 'data-to': `n:${l.id}`, 'data-said': l.id, draggable: 'true' }, h('small', null, where({ page: l.page, at: l.made })), h('p', null, ink(words(l)), ...more(l)), pictures(l))), all.length > some.length ? h('button', { onclick: () => { this.every.add(part); this.draw(); } }, ink(`and ${all.length - some.length} more`)) : null);
  }

  // under a day -------------------------------------------------------------------------------------------------------

  /** What was written and kept that day in other places: how much and where, and then each of them as it stands there. */
  private also(): Node[] {
    const all = mem.elsewhere(this.on.slice(2)), n = all.reduce((k, x) => k + x.lines.length, 0), some = all.length > NAMES + 1 ? all.slice(0, NAMES) : all, more = all.length - some.length;
    if (!n) return [];
    const names = some.flatMap(({ page }, i) => [i ? ink(i === all.length - 1 ? ' and ' : ', ') : ink(' in '), nameFor(page)]);
    return [h('div.also', null, this.word('also', `${mem.pages.get(this.on)?.size ? 'also ' : ''}${n} line${n === 1 ? '' : 's'}`), ...names, more ? ink(` and ${more} others`) : null), ...(this.open.has('also') ? [h('div.life', null, all.map((x) => this.there(x)))] : [])];
  }
  private whole = new Set<string>();
  private there({ page, lines }: There): HTMLElement {
    const want = new Set(lines.map((l) => l.id)), of = [...mem.page(page), ...(page[0] === 'l' ? mem.page(`o:${page.slice(2)}`) : [])], all = of.filter(({ line }) => want.has(line.id)), some = this.whole.has(page) || all.length <= FIRST + 1 ? all : all.slice(0, FIRST);
    // A heading with nothing under it says nothing.
    while (some.length > 1 && some.length < all.length && rank(some.at(-1)!.line.look)) some.pop();
    const bits = rows(some, Math.min(...some.map((r) => r.depth)), of);
    for (const b of bits) { b.dataset.to = `n:${b.dataset.line}`; b.dataset.said = b.dataset.line; b.draggable = true; delete b.dataset.line; }
    return h('div.said.many', { 'data-to': page }, h('small', null, page[0] === 'l' ? where({ page, at: 0 }) : ink(cut(placeName(page), 60))), ...bits, all.length > some.length ? h('button.rest', { onclick: (e: Event) => { e.stopPropagation(); this.whole.add(page); this.draw(); } }, ink(`${all.length - some.length} more`)) : null);
  }

  // under today -------------------------------------------------------------------------------------------------------

  /** Seen again today, and what was covered shown. */
  private shown = new Set<string>(); private went = 0;
  private today(): Node[] {
    const all = due(mem), open = this.open.has('back'), next = upcoming(mem);
    if (!all.length && !(open && this.went)) { this.open.delete('back'); return fresh() ? [this.first()] : []; }
    return [
      all.length ? this.word('back', all.length === 1 ? '1 line comes back today' : `${all.length} lines come back today`) : this.word('back', `That is all for today.${next ? ` The next comes back ${until(next)}.` : ''}`),
      ...(open && all.length ? [h('div.backs', null, all.slice(0, FEW).map((l) => this.back(l)))] : []),
    ];
  }
  /** One of them. What is marked in it, or else what is under it, is covered until one has tried to say it. */
  private back(l: Line): HTMLElement {
    const shown = this.shown.has(l.id), runs = read(l.words), marks = runs.some((r) => r.m), all = mem.page(l.page), i = all.findIndex(({ line }) => line.id === l.id), under = i < 0 ? [] : all.slice(i + 1, i + 1 + Math.max(0, all.slice(i + 1).findIndex(({ depth }) => depth <= all[i].depth) < 0 ? all.length : all.slice(i + 1).findIndex(({ depth }) => depth <= all[i].depth))).slice(0, 12), covers = marks || under.length > 0;
    const show = (): void => { this.shown.add(l.id); this.draw(); this.el.querySelector<HTMLElement>(`[data-part="${l.id} later"]`)?.focus({ preventScroll: true }); };
    const way = (how: Answer, says: string, tip: string): HTMLElement => h('button', { 'data-part': `${l.id} ${how}`, title: tip, onclick: () => { this.shown.delete(l.id); this.went++; mem.change([['line', l.id, answer(l, how)]]); this.draw(); this.el.querySelector<HTMLElement>('.backs [data-part]')?.focus({ preventScroll: true }); } }, ink(says));
    return h('div.back', { 'data-back': l.id, class: `back${shown || !covers ? ' shown' : ''}` },
      h('small', null, h('a.place', { 'data-to': `n:${l.id}`, onclick: (e: Event) => { e.stopPropagation(); this.page.host.go(`n:${l.id}`, 'beside'); } }, whereSaid(l))),
      h('p', null, ink(spoken(runs, !shown))), pictures(l),
      under.length ? (shown || marks ? h('div.under', null, rows(under.map(({ line, depth }) => ({ line, depth: depth - all[i].depth })), 1, all)) : h('button.cover', { onclick: show }, ink('…'))) : null,
      h('div.choose', null, covers && !shown ? h('button', { 'data-part': `${l.id} show`, onclick: show }, ink('Show it')) : [h('span', null, ink('Again')), way('soon', 'tomorrow', 'It is not known yet'), way('later', until(answer(l, 'later').back!), 'It is known: it can wait longer'), way('enough', 'not any more', 'It does not come back')]));
  }
  /** Nothing is kept yet: what one can do here. */
  private first(): HTMLElement {
    const row = (sign: string, says: string): HTMLElement => h('div', null, h('kbd', null, ink(sign)), ink(says));
    return h('div.howto', null, h('p', null, ink('Write, or paste or drop anything in.')), row('/', 'what a line can be, and what can be put in it'), row('[[', 'the name of an outline, there already or new'), row(keyed('Mod-k'), 'find anything, and do anything'), h('button', { onclick: () => this.page.host.guide?.() }, ink('See how it works, in an outline to play with')));
  }
}

const fresh = (): boolean => { for (const l of mem.lines.values()) if (!l.gone && (l.words || l.things.length)) return false; for (const l of mem.libraries.values()) if (!l.gone) return false; return true; };
const pictures = (l: Line): HTMLElement | null => { const all = l.things.flatMap((id) => { const t = mem.things.get(id); return t && !t.gone && smallOf(t) ? [t] : []; }).slice(0, 5); return all.length ? h('span.pics', null, all.map((t) => tiny(t))) : null; };

/** What a line says, with the names in it to rest on or press; one that is only said has a line under it. `covered`: what is marked in it is not to be seen. */
function spoken(runs: (Run & { said?: true })[], covered = false): Node[] {
  return runs.map((r) => {
    let n: Node = r.to ? named(h(`a.place.${r.to[0] === 'l' ? 'library' : 'other'}`, { 'data-to': r.to })) : r.said ? h('span.unsaid', null, r.text) : document.createTextNode(r.text);
    for (const [k, tag] of [['c', 'code'], ['s', 's'], ['i', 'em'], ['b', 'strong']] as const) if (r[k]) n = h(tag, null, n);
    return r.m ? h('mark', { class: covered ? 'covered' : undefined, 'aria-label': covered ? 'Covered' : undefined }, n) : n;
  });
}
