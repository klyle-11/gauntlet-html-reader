// The edge: names at the side of the screen, each only its words with its own colour tight behind them. Today, what is kept
// at hand, the outlines, one more to begin, the look, the wall. Each takes what is let go on it, and shows itself while the
// pointer rests on it; while something is carried, an outline shows its headings, to let go under one of them.
import { between, cut, dayOf, newId, WEEKDAYS } from '../core/bits.ts';
import { outlineOf, pieces, type Piece } from '../core/in.ts';
import { rank, type Op } from '../core/model.ts';
import { by, fitted, laid, outlined, section, sent, under, type Where } from '../core/place.ts';
import { reach, type Row } from '../core/section.ts';
import { alive, came, carrying, clearMarks, comes, pickUp, received, showMark, wayOf, type Carry, type Way } from './drag.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { edge } from './shell.ts';
import { draw, nameOf, placeName, smallOf, wordsOf } from './things.ts';

export class Strip {
  readonly el: HTMLElement;
  private host: Host;
  /** The places that are open now, to mark their tabs. */
  private open: string[] = [];
  /** How much of the screen it may take. */
  tall: () => number = () => this.el.clientHeight || innerHeight;
  /** Shown beside its tab: large, to look at, or its headings, to let go on. */
  onPeek: (what: HTMLElement | null, tab: HTMLElement | null, takes?: boolean) => void = () => {};
  /** At the edge of the screen: a name is pulled off, the strip itself is taken along the side, or asked what can be done. */
  onPull: ((c: Carry, e: PointerEvent, tab: HTMLElement) => Promise<void>) | null = null;
  onTake: ((e: PointerEvent) => void) | null = null;
  onAsk: ((tab: HTMLElement | null) => void) | null = null;
  /** Something floats over the other apps: whether that is seen now. */
  floats: 'seen' | 'hidden' | '' = '';
  private timer = 0;

  constructor(host: Host) {
    this.host = host;
    this.el = h('nav.strip', { 'aria-label': 'The edge' });
    this.draw();
    mem.on((rows) => { if (rows.some(([, kind, id]) => kind === 'place' || (kind === 'line' && (mem.lines.get(id)?.page === 'edge' || mem.lines.get(id)?.page.startsWith('l:'))) || (kind === 'thing' && this.el.querySelector(`[data-to="t:${id}"]`)))) this.draw(); });
    this.el.addEventListener('click', (e) => { const to = elsewhere(e.target, '[data-to]')?.dataset.to; if (to && performance.now() - this.pulled > 80) { this.peek(null); host.go(to, cmd(e) || e.shiftKey ? 'beside' : e.detail > 1 && edge() ? 'desk' : 'here'); } });
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    this.el.addEventListener('contextmenu', (e) => { if (this.onAsk) { e.preventDefault(); this.peek(null); this.onAsk(elsewhere(e.target, '[data-to]')); } });
    this.el.addEventListener('pointerover', (e) => { const tab = elsewhere(e.target, '[data-to]'); clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(tab), tab ? 90 : 180); });
    this.el.addEventListener('pointerleave', () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(null), 180); });
    this.el.addEventListener('dragstart', (e) => { const tab = elsewhere(e.target, '[data-to]'), id = tab?.dataset.line; if (!tab || tab.dataset.to === 'new') return; this.peek(null); const l = id ? mem.lines.get(id) : undefined; pickUp(e, l ? { lines: [l.id], things: l.things } : { lines: [], things: [], place: tab.dataset.to }); });
    this.el.addEventListener('dragover', (e) => this.over(e));
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget as Node | null)) { this.lit(null); clearMarks(); clearTimeout(this.spring); this.springs = null; clearTimeout(this.rolls); this.rolls = window.setTimeout(() => this.unroll(null), 400); if (this.late && !carrying() && !this.rolled) this.draw(); } });
    this.el.addEventListener('drop', (e) => this.drop(e));
    for (const k of ['dragend', 'drop']) addEventListener(k, () => { this.unroll(null); this.springs = null; clearTimeout(this.spring); setTimeout(() => { if (this.late) this.draw(); }, 0); });
    addEventListener('resize', () => this.draw());
    setInterval(() => { if (this.el.dataset.day !== dayOf(Date.now())) this.draw(); }, 20_000);
  }

  /** Pressed and moved, a name is in the hand; pressed and let go, it is opened. */
  private pulled = 0;
  private press(e: PointerEvent): void {
    if (e.button || !this.onPull) return;
    if (elsewhere(e.target, '.take')) { e.preventDefault(); this.peek(null); this.onTake?.(e); return; }
    const tab = elsewhere(e.target, '[data-to]'), to = tab?.dataset.to ?? '', id = tab?.dataset.line, x0 = e.screenX, y0 = e.screenY;
    if (!tab || /^(wall|looks|cards)$/.test(to)) return;
    const end = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); }, move = (m: PointerEvent): void => {
      if (Math.hypot(m.screenX - x0, m.screenY - y0) < 5) return;
      end();
      this.peek(null); clearTimeout(this.timer);
      const l = id ? mem.lines.get(id) : undefined, name = to === 'new' ? note() : '';
      const c: Carry = name ? { lines: [name], things: [] } : !l ? { lines: [], things: [], place: to } : { ...(l.things.length ? { lines: [l.id], things: l.things, alone: !l.words } : to[0] === 'n' ? { lines: [to.slice(2)], things: [] } : { lines: [], things: [], place: to }), kept: l.id };
      void this.onPull!(c, m, tab).then(() => { this.pulled = performance.now(); this.draw(); });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end);
  }

  /** The page the pencil lies on: its name has the caret after it. */
  pencil = '';
  lies(page: string): void { this.pencil = page; for (const t of this.el.querySelectorAll<HTMLElement>('[data-to]')) t.classList.toggle('pencil', t.dataset.to === page); }
  mark(places: string[]): void { this.open = places; for (const t of this.el.querySelectorAll<HTMLElement>('[data-to]')) t.classList.toggle('open', places.includes(t.dataset.to!)); }

  /** Nothing here moves while something is being carried to it. */
  private late = false;
  draw(): void {
    if (carrying() || this.springs) { this.late = true; return; }
    this.late = false;
    // At the edge of the screen a thing that is pulled off is in the hand at once; in a browser it is the browser that carries it.
    const now = new Date(), day = dayOf(now), kept = mem.page('edge').map(({ line }) => line), room = this.tall(), lifts = edge() ? undefined : 'true';
    this.el.dataset.day = day;
    const last = new Map<string, number>();
    for (const l of mem.libraries.values()) if (!l.gone) { let at = l.made; for (const n of mem.pages.get(`l:${l.id}`) ?? []) at = Math.max(at, mem.lines.get(n)!.made); last.set(l.id, at); }
    const own = kept.map((l) => { const t = mem.things.get(l.things[0] ?? ''); return { l, t, pic: t && smallOf(t), to: t ? `t:${t.id}` : /^\[\[(\w:[\w-]+)\]\]$/.exec(l.words)?.[1] ?? `n:${l.id}`, name: t ? nameOf(t) : wordsOf(l) }; });
    // The outlines used last, as many as there is room for, in the order they were given.
    let left = room - 190 - own.reduce((n, k) => n + (k.pic ? 38 : this.long(k.name)), 0);
    const most = [...last].sort((a, b) => b[1] - a[1]).map(([id]) => mem.libraries.get(id)!).filter((l) => { left -= this.long(placeName(`l:${l.id}`)); return left > 0; }), shown = most.sort((a, b) => (a.pos < b.pos ? -1 : 1));
    this.el.replaceChildren(
      ...(this.onTake ? [h('div.take', { title: 'Take it along the side, or to the other one' }, h('i'))] : []),
      h('button.tab.today', { 'data-to': `d:${day}`, draggable: lifts, 'aria-label': 'Today' }, ink(now.getDate()), ink(WEEKDAYS[now.getDay()].slice(0, 3))),
      h('div.kept', null, own.map(({ l, t, pic, to, name }) => h('button.tab', { class: `tab sliver${pic ? ' pic' : ''}`, 'data-to': to, 'data-line': l.id, draggable: lifts, 'aria-label': name, style: t?.tint[0] ? { '--tint': t.tint[0] } : undefined }, pic ? h('img', { src: pic, alt: '', draggable: 'false' }) : ink(name)))),
      h('div.libs', null, shown.map((l) => h('button.tab.lib', { 'data-to': `l:${l.id}`, draggable: lifts, style: { '--h': String(hueOf(l)) } }, ink(placeName(`l:${l.id}`)))), h('button.tab.new', { 'data-to': 'new', 'aria-label': 'A new outline' }, ink('+'))),
      h('div.last', null, this.floats ? h('button.tab.cards', { class: `tab cards ${this.floats}`, 'data-to': 'cards', 'aria-label': this.floats === 'seen' ? 'Hide what floats' : 'Show what floats' }, h('span.ink', null, sign(SIGNS.float))) : null, h('button.tab.how', { 'data-to': 'looks', 'aria-label': 'How it looks' }, ink('Aa')), h('button.tab.all', { 'data-to': 'wall', 'aria-label': 'Everything' }, h('span.ink', null, sign(SIGNS.wall)))),
    );
    this.mark(this.open); this.lies(this.pencil);
  }
  /** How much of the edge a name takes, written down it. */
  private long(name: string): number { return Math.min(120, 6 + name.length * 6.9) + 9; }

  // showing itself ----------------------------------------------------------------------------------------------------

  private peek(tab: HTMLElement | null): void {
    if (carrying() || this.rolled) return;
    if (!tab) { this.onPeek(null, null); return; }
    const to = tab.dataset.to!, line = tab.dataset.line ? mem.lines.get(tab.dataset.line) : undefined, t = to[0] === 't' ? mem.things.get(to.slice(2)) : undefined;
    if (/^(wall|looks|new|cards)$/.test(to) || (this.open.includes(to) && !line)) { this.onPeek(null, null); return; }
    let el: HTMLElement;
    if (t) { el = h('div.look', null, draw(t, { large: true })); const said = [...mem.pages.get(`t:${t.id}`) ?? []].map((n) => mem.lines.get(n)!).filter((l) => l.words && l.at?.x === undefined); if (line?.words || said.length) el.append(h('p', null, ink(wordsOf(line?.words ? line : said[0])))); }
    else if (line && to === `n:${line.id}`) el = h('div.look.words', null, h('p', null, ink(wordsOf(line))));
    else {
      // A page: its last lines, as they are.
      const page = to[0] === 'n' ? mem.lines.get(to.slice(2))?.page ?? '' : to, all = mem.page(page).filter(({ line: l }) => l.at?.x === undefined), some = to[0] === 'd' ? all.slice(-9) : all.slice(0, 9);
      el = h('div.look.some', null, h('h3', null, ink(to[0] === 'd' ? 'Today' : placeName(to))), some.map(({ line: l, depth }) => { const pics = l.things.map((x) => mem.things.get(x)).filter((x) => x && smallOf(x)).slice(0, 4); return h('div', { style: { '--d': String(depth) }, class: l.look || undefined }, pics.length ? h('span.pics', null, pics.map((x) => h('img', { src: smallOf(x!), alt: '' }))) : null, ink(wordsOf(l) || (pics.length ? '' : l.things.map((x) => mem.things.get(x)).filter(Boolean).map((x) => nameOf(x!)).join(', ')))); }), !some.length ? h('p', null, ink('Nothing here yet.')) : null);
    }
    this.onPeek(el, tab);
  }

  // taking ------------------------------------------------------------------------------------------------------------

  private lit(tab: HTMLElement | null): void { for (const t of this.el.querySelectorAll('.over')) if (t !== tab) t.classList.remove('over'); tab?.classList.add('over'); }
  private spring = 0; private springs: HTMLElement | null = null; private rolls = 0;
  private over(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    const tab = elsewhere(e.target, '.today, .lib, .new'), c = carrying();
    e.dataTransfer!.dropEffect = c && tab && this.way(e, c, tab.dataset.to!) === 'move' ? 'move' : 'copy';
    this.lit(tab);
    clearTimeout(this.rolls);
    if (tab) clearMarks(); else { const r = this.el.getBoundingClientRect(), y = this.slot(e.clientY, c).y; showMark(r.left + 1, y, r.width - 2, 3); }
    if (tab === this.springs) return;
    clearTimeout(this.spring); this.springs = tab;
    // Rested on, it shows its headings; rested on longer, it opens, so that one can go on into the page with what one carries.
    const heads = tab?.matches('.lib, .today') ? this.heads(tab) : null;
    this.unroll(heads, tab);
    if (tab && !tab.matches('.new')) this.spring = window.setTimeout(() => { this.unroll(null); this.host.go(tab.dataset.to!); }, heads ? 1300 : 550);
  }
  private way(e: DragEvent, c: Carry, to: string): Way { return wayOf(e, c.lines[0] && mem.lines.get(c.lines[0])?.page, to); }

  /** The headings of a page, beside its tab, each a place to let go. Where there are more than there is room for, the smaller ones come out under the one that is rested on. */
  private heads(tab: HTMLElement): HTMLElement | null {
    const page = tab.dataset.to!, all = mem.page(page).filter(({ line, depth }) => rank(line.look) && !depth && line.words).map(({ line }) => ({ line, size: rank(line.look) })), room = Math.max(6, Math.floor((edge() ? this.tall() : innerHeight * .78) / 27) - 1);
    if (!all.length) return null;
    const most = [6, 5, 4, 3, 2].find((n) => all.filter((x) => x.size <= n).length <= room) ?? 1, over = (i: number): number => { let k = i; while (k >= 0 && all[k].size > most) k--; return k; }, small = (i: number): boolean => i >= 0 && all[i].size > most && over(i) >= 0;
    let open = -1, wait = 0;
    const row = (name: string, line: string, size: number, i = -1): HTMLElement => h('button', { style: { '--d': String(Math.max(0, size - 1)) }, 'data-under': line, class: small(i) ? 'small' : undefined, 'data-of': small(i) ? over(i) : undefined,
      ondragover: (e: DragEvent) => {
        if (!comes(e.dataTransfer)) return;
        e.preventDefault(); e.stopPropagation(); clearTimeout(this.spring); clearTimeout(this.rolls); e.dataTransfer!.dropEffect = e.shiftKey ? 'move' : 'copy';
        const el = e.currentTarget as HTMLElement;
        if (el.matches('.over')) return;
        for (const x of box.querySelectorAll('.over')) x.classList.remove('over');
        el.classList.add('over');
        clearTimeout(wait);
        if (!small(i) && i >= 0 && i !== open) wait = window.setTimeout(() => { open = i; for (const x of box.querySelectorAll<HTMLElement>('.small')) x.hidden = Number(x.dataset.of) !== i; }, 260);
      },
      ondrop: (e: DragEvent) => { if (!comes(e.dataTransfer)) return; e.preventDefault(); e.stopPropagation(); const c = carrying(), way = c ? this.way(e, c, page) : 'also'; void received(e.dataTransfer!).then((got) => { into(got, page, way, line); this.took(page); }); this.unroll(null); } }, ink(cut(name, 64)));
    const box = h('div.heads', { style: { '--h': tab.style.getPropertyValue('--h') || undefined }, ondragleave: (e: DragEvent) => { if (!box.contains(e.relatedTarget as Node | null) && !this.el.contains(e.relatedTarget as Node | null)) this.unroll(null); } }, all.map(({ line, size }, i) => { const el = row(wordsOf(line), line.id, size, i); el.hidden = small(i); return el; }), row('at the end', '', 1));
    return box;
  }
  private rolled = false;
  private unroll(what: HTMLElement | null, tab: HTMLElement | null = null): void { if (what || this.rolled) this.onPeek(what, tab, true); this.rolled = !!what; }
  /** Something came to a page: its name says so for a moment. */
  took(page: string): void { const tab = this.el.querySelector(`[data-to="${CSS.escape(page)}"]`); tab?.classList.add('took'); setTimeout(() => tab?.classList.remove('took'), 700); }

  /** Between which of the kept things, or, for an outline that is moved along the edge, between which outlines. */
  private slot(y: number, c: Carry | null): { before: string | null; after: string | null; y: number; libs?: boolean } {
    const libs = [...this.el.querySelectorAll<HTMLElement>('.lib')];
    if (c?.place?.[0] === 'l' && libs.length && y > libs[0].getBoundingClientRect().top - 8) {
      const i = libs.findIndex((t) => { const r = t.getBoundingClientRect(); return y < r.top + r.height / 2; }), n = i < 0 ? libs.length : i, pos = (t?: HTMLElement): string | null => (t ? mem.libraries.get(t.dataset.to!.slice(2))?.pos ?? null : null);
      return { before: pos(libs[n - 1]), after: pos(libs[n]), y: (libs[n]?.getBoundingClientRect().top ?? libs.at(-1)!.getBoundingClientRect().bottom + 8) - 6, libs: true };
    }
    const all = [...this.el.querySelectorAll<HTMLElement>('.sliver')], i = all.findIndex((s) => { const r = s.getBoundingClientRect(); return y < r.top + r.height / 2; }), n = i < 0 ? all.length : i, pos = (s?: HTMLElement): string | null => (s ? mem.lines.get(s.dataset.line!)?.pos ?? null : null);
    const at = all[n]?.getBoundingClientRect().top ?? all.at(-1)?.getBoundingClientRect().bottom ?? this.el.querySelector('.today')!.getBoundingClientRect().bottom + 2;
    return { before: pos(all[n - 1]), after: pos(all[n]), y: at - 2 };
  }
  private drop(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(this.spring); this.springs = null; clearMarks(); this.unroll(null);
    const had = carrying(), tab = elsewhere(e.target, '.today, .lib, .new'), slot = this.slot(e.clientY, had), way = had && tab ? this.way(e, had, tab.dataset.to!) : 'also';
    this.lit(null);
    void received(e.dataTransfer!).then(async (c) => { if (!tab && slot.libs) { mem.change([['place', c.place!.slice(2), { pos: between(slot.before, slot.after) }]]); return; } if (!tab) { keep(c, slot); return; } if (tab.matches('.new')) this.took(`l:${await fresh(c)}`); else { into(c, tab.dataset.to!, way); this.took(tab.dataset.to!); } });
  }
}

/** A blank note: a line of today, with nothing on it yet. */
function note(): string { const id = newId(), page = `d:${dayOf(Date.now())}`; mem.change([['line', id, { page, up: '', pos: between(mem.lastPos(page), null), made: Date.now() }]], { keep: false }); return id; }
/** What came from another app, as lines of today; their names. */
export async function written(c: Carry): Promise<string[]> { const { ops, made } = laid(mem, await asPieces(c), { page: `d:${dayOf(Date.now())}` }); mem.change(ops); return made; }

/** What was carried, as pieces: lines with what stands under them, a document's text, words from anywhere. */
async function asPieces(c: Carry): Promise<Piece[]> {
  if (c.lines.length && !c.alone) {
    const out: Piece[] = [], had = new Set<string>();
    for (const id of c.lines) {
      const on = mem.page(mem.lines.get(id)?.page ?? ''), i = on.findIndex(({ line }) => line.id === id);
      if (i < 0 || had.has(id)) continue;
      for (const { line: l, depth } of on.slice(i, reach(on.map(({ line, depth: d }): Row => ({ id: line.id, depth: d, look: line.look })), i))) if (!had.has(l.id)) { had.add(l.id); out.push({ id: l.id, words: l.words, look: l.look, depth: depth - on[i].depth, done: l.done, things: l.things }); }
    }
    return out;
  }
  if (c.place && /^[dl]:/.test(c.place)) return mem.page(c.place).map(({ line: l, depth }) => ({ id: l.id, words: l.words, look: l.look, depth, done: l.done, things: l.things }));
  if (c.place) return [{ words: `[[${c.place}]]`, look: '', depth: 0 }];
  const t = c.things.length === 1 ? mem.things.get(c.things[0]) : undefined;
  if (t && /^(doc|page)$/.test(t.kind)) {
    const { text, type } = await (await fetch(`/read/${t.id}`)).json() as { text: string; type: string }, all = pieces(type === 'md' ? { md: text } : type === 'html' ? { html: text } : { text });
    if (all.length) return alive(all);
  }
  if (c.things.length) return [{ words: '', look: '', depth: 0, things: c.things }];
  return came(c);
}

/** An outline of its own, of what was carried. Nothing is taken from where it was. */
export async function fresh(c?: Carry): Promise<string> {
  const t = c?.things.length === 1 && !c.lines.length ? mem.things.get(c.things[0]) : undefined, all = c ? await asPieces(c) : [];
  const { name, lines } = outlineOf(all, t && all.length > 1 ? t.title : ''), { id, ops } = outlined(mem, lines, name);
  mem.change(ops);
  return id;
}

/** What stands under a heading already, or on the page before its first: let go there once more, it is still there once. */
function stands(page: string, line: string): Set<string> {
  const all = mem.page(page), rows = all.map(({ line: l, depth }): Row => ({ id: l.id, depth, look: l.look })), i = line ? rows.findIndex((x) => x.id === line) : -1;
  return new Set(all.slice(i + 1, line ? reach(rows, i) : undefined).map(({ line: l }) => mem.root(l.id)));
}
/** Put what was carried into a page: at its end, or under one of its headings. A line stands there as well as where it was; with Shift, only there. */
export function into(c: Carry, page: string, way: Way = 'also', line = ''): void {
  const where = line && mem.lines.has(line) ? under(mem, line) : { page, up: '', size: 0 }, had = way === 'move' ? new Set<string>() : stands(page, line), lines = c.alone ? [] : c.lines.flatMap((id) => section(mem, id)).filter((id) => !had.has(mem.root(id)));
  if (!lines.length && c.lines.length && !c.alone) return;
  if (lines.length) { const own = rank(mem.line(lines[0])?.look ?? ''); mem.change(sent(mem, lines, where, way, own && where.size ? Math.min(6, Math.max(own, where.size + 1)) : 0)); return; }
  void put(c, where, where.size);
}
/** Lay down what came where it is to be; the last line of it. */
async function put(c: Carry, where: Where, size = 0): Promise<string> {
  const { ops, made } = laid(mem, fitted(await asPieces(c), size), where);
  mem.change(ops);
  return made.at(-1) ?? '';
}
/** What was caught in another app goes after a line, or to the end of a page. The line it is on now, for what comes next. */
export const caught = (c: Carry, page: string, after = ''): Promise<string> => { const l = mem.lines.get(after); return put(c, l && !l.gone && l.page === page ? by(mem, after, true) : { page }); };
/** Keep it at hand, at the edge: a thing, a line, a page. What is kept is still where it was. */
export function keep(c: Carry, { before, after }: { before: string | null; after: string | null } = { before: mem.lastPos('edge'), after: null }): void {
  const at = mem.lines.get(c.kept ?? ''), own = at?.page === 'edge' && !at.gone ? at : c.lines.length === 1 ? mem.lines.get(c.lines[0]) : undefined, pos = between(before, after);
  if (own?.page === 'edge') { mem.change([['line', own.id, { pos }]]); return; }
  if (c.things.length) {
    let p = before;
    mem.change(c.things.filter((t) => !mem.page('edge').some(({ line }) => line.things.includes(t))).map((t): Op => { p = between(p, after); return ['line', newId(), { page: 'edge', pos: p, things: [t], made: Date.now() }]; }));
    return;
  }
  const words = c.place ? `[[${c.place}]]` : own ? `[[n:${own.id}]]` : c.words ?? '';
  if (words) mem.change([['line', newId(), { page: 'edge', pos, words, made: Date.now() }]]);
}
/** Taken off the edge. What stood nowhere else is put on today's page, so that it is never lost. */
export function unhand(id: string): void {
  const l = mem.lines.get(id);
  if (!l || l.page !== 'edge') return;
  const only = (l.words && !/^\[\[[\w:-]+\]\]$/.test(l.words)) || l.things.some((t) => ![...mem.uses.get(`t:${t}`) ?? []].some((n) => n !== id && !mem.lines.get(n)?.gone)), day = `d:${dayOf(Date.now())}`;
  mem.change([['line', id, only ? { page: day, up: '', pos: between(mem.lastPos(day), null) } : { gone: Date.now() }]]);
}
export const unkeep = (id: string): void => mem.change(mem.page('edge').filter(({ line }) => line.id === id || line.things.includes(id)).map(({ line }) => ['line', line.id, { gone: Date.now() }]));
