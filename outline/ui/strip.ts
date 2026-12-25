// The edge: a slim row of tabs, always in sight and in nobody's way. Today, what is kept at hand, the libraries, the wall.
// Each takes what is let go on it, and shows itself large while the pointer rests on it.
import { between, dayOf, newId, WEEKDAYS } from '../core/bits.ts';
import { also, moved, section } from '../core/place.ts';
import { carrying, pickUp, received, showMark, clearMarks, comes, wayOf, type Carry, type Way } from './drag.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { hueOf } from './look.ts';
import type { Op } from '../core/model.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { draw, nameOf, placeName, smallOf, wordsOf } from './things.ts';

export class Strip {
  readonly el: HTMLElement;
  private host: Host;
  /** The place that is open now, to mark its tab. */
  private open = '';
  /** Shown large, beside its tab. */
  onPeek: (what: HTMLElement | null, tab: HTMLElement | null) => void = () => {};
  private timer = 0;

  constructor(host: Host) {
    this.host = host;
    this.el = h('nav.strip', { 'aria-label': 'The edge' });
    this.draw();
    mem.on((rows) => { if (rows.some(([, kind, id]) => kind === 'place' || (kind === 'line' && (mem.lines.get(id)?.page === 'edge' || mem.lines.get(id)?.page.startsWith('l:'))) || (kind === 'thing' && this.el.querySelector(`[data-to="t:${id}"]`)))) this.draw(); });
    this.el.addEventListener('click', (e) => { const to = elsewhere(e.target, '[data-to]')?.dataset.to; if (to) { this.peek(null); host.go(to, cmd(e) || e.shiftKey ? 'beside' : 'here'); } });
    this.el.addEventListener('pointerover', (e) => { const tab = elsewhere(e.target, '[data-to]'); clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(tab), tab ? 90 : 180); });
    this.el.addEventListener('pointerleave', () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(null), 180); });
    this.el.addEventListener('dragstart', (e) => { const tab = elsewhere(e.target, '[data-to]'), id = tab?.dataset.line; if (!tab) return; this.peek(null); const l = id ? mem.lines.get(id) : undefined; pickUp(e, l ? { lines: [l.id], things: l.things } : { lines: [], things: [], place: tab.dataset.to }); });
    this.el.addEventListener('dragover', (e) => this.over(e));
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget as Node | null)) { this.lit(null); clearMarks(); clearTimeout(this.spring); } });
    this.el.addEventListener('drop', (e) => this.drop(e));
    addEventListener('resize', () => this.draw());
    setInterval(() => { if (this.el.dataset.day !== dayOf(Date.now())) this.draw(); }, 20_000);
  }

  mark(place: string): void { this.open = place; for (const t of this.el.querySelectorAll<HTMLElement>('[data-to]')) t.classList.toggle('open', t.dataset.to === place); }

  private draw(): void {
    const now = new Date(), day = dayOf(now), kept = mem.page('edge').map(({ line }) => line), room = this.el.clientHeight || innerHeight;
    this.el.dataset.day = day;
    const last = new Map<string, number>();
    for (const l of mem.libraries.values()) if (!l.gone) { let at = l.made; for (const n of mem.pages.get(`l:${l.id}`) ?? []) at = Math.max(at, mem.lines.get(n)!.made); last.set(l.id, at); }
    // The libraries used last, as many as there is room for, in the order they were given.
    let left = room - 66 - kept.length * 32 - 128;
    const most = [...last].sort((a, b) => b[1] - a[1]).map(([id]) => mem.libraries.get(id)!).filter((l) => { left -= this.length(l.name) + 4; return left > 0; }), shown = most.sort((a, b) => (a.pos < b.pos ? -1 : 1));
    this.el.replaceChildren(
      h('button.tab.today', { 'data-to': `d:${day}`, draggable: 'true', 'aria-label': 'Today' }, h('b', null, ink(now.getDate())), h('small', null, ink(WEEKDAYS[now.getDay()].slice(0, 3)))),
      h('div.kept', null, kept.map((l) => { const t = mem.things.get(l.things[0] ?? ''), to = t ? `t:${t.id}` : /^\[\[(\w:[\w-]+)\]\]$/.exec(l.words)?.[1] ?? `n:${l.id}`, pic = t && smallOf(t); return h('button.tab.sliver', { 'data-to': to, 'data-line': l.id, draggable: 'true', 'aria-label': t ? nameOf(t) : wordsOf(l), style: t?.tint[0] ? { '--tint': t.tint[0] } : undefined }, pic ? h('img', { src: pic, alt: '', draggable: false }) : h('i', null, h('u'), h('u'), h('u'))); })),
      h('div.libs', null, shown.map((l) => h('button.tab.lib', { 'data-to': `l:${l.id}`, draggable: 'true', style: { '--h': String(hueOf(l)) } }, ink(l.name)))),
      h('div.last', null, h('button.tab.how', { 'data-to': 'looks', 'aria-label': 'How it looks' }, sign(SIGNS.look)), h('button.tab.all', { 'data-to': 'wall', 'aria-label': 'Everything' }, sign(SIGNS.wall))),
    );
    this.mark(this.open);
  }
  private length(name: string): number { return Math.min(130, 22 + name.length * 7.4); }

  // showing itself ----------------------------------------------------------------------------------------------------

  private peek(tab: HTMLElement | null): void {
    if (!tab || carrying()) { this.onPeek(null, null); return; }
    const to = tab.dataset.to!, line = tab.dataset.line ? mem.lines.get(tab.dataset.line) : undefined, t = to[0] === 't' ? mem.things.get(to.slice(2)) : undefined;
    if (to === 'wall' || to === 'looks' || (to === this.open && !line)) { this.onPeek(null, null); return; }
    let el: HTMLElement;
    if (t) { el = h('div.look', null, draw(t, { large: true })); const said = [...mem.pages.get(`t:${t.id}`) ?? []].map((n) => mem.lines.get(n)!).filter((l) => l.words && l.at?.x === undefined); if (line?.words || said.length) el.append(h('p', null, ink(wordsOf(line?.words ? line : said[0])))); }
    else if (line && to === `n:${line.id}`) el = h('div.look.words', null, h('p', null, ink(wordsOf(line))));
    else {
      // A page: its last lines, as they are.
      const page = to[0] === 'n' ? mem.lines.get(to.slice(2))?.page ?? '' : to, all = mem.page(page).filter(({ line: l }) => l.at?.x === undefined), some = to[0] === 'd' ? all.slice(-9) : all.slice(0, 9);
      el = h('div.look.lines', null, h('h3', null, ink(to[0] === 'd' ? 'Today' : placeName(to))), some.map(({ line: l, depth }) => { const pics = l.things.map((x) => mem.things.get(x)).filter((x) => x && smallOf(x)).slice(0, 4); return h('div', { style: { '--d': String(depth) }, class: l.look || undefined }, pics.length ? h('span.pics', null, pics.map((x) => h('img', { src: smallOf(x!), alt: '' }))) : null, ink(wordsOf(l) || (pics.length ? '' : l.things.map((x) => mem.things.get(x)).filter(Boolean).map((x) => nameOf(x!)).join(', ')))); }), !some.length ? h('p', null, ink('Nothing here yet.')) : null);
    }
    this.onPeek(el, tab);
  }

  // taking ------------------------------------------------------------------------------------------------------------

  private lit(tab: HTMLElement | null): void { for (const t of this.el.querySelectorAll('.over')) if (t !== tab) t.classList.remove('over'); tab?.classList.add('over'); }
  private spring = 0; private springs: HTMLElement | null = null;
  private over(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    const tab = elsewhere(e.target, '.today, .lib'), c = carrying();
    e.dataTransfer!.dropEffect = c && tab && this.way(e, c, tab.dataset.to!) === 'move' ? 'move' : 'copy';
    this.lit(tab);
    if (tab) clearMarks(); else { const r = this.el.getBoundingClientRect(), y = this.slot(e.clientY).y; showMark(r.left + 1, y, r.width - 2, 3); }
    // Rested on, a tab opens, so that one can go on into the page with it.
    if (tab !== this.springs) { clearTimeout(this.spring); this.springs = tab; if (tab) this.spring = window.setTimeout(() => this.host.go(tab.dataset.to!), 550); }
  }
  private way(e: DragEvent, c: Carry, to: string): Way { return wayOf(e, c.lines[0] && mem.lines.get(c.lines[0])?.page, to); }
  /** Between which of the kept things. */
  private slot(y: number): { before: string | null; after: string | null; y: number } {
    const all = [...this.el.querySelectorAll<HTMLElement>('.sliver')], i = all.findIndex((s) => { const r = s.getBoundingClientRect(); return y < r.top + r.height / 2; }), n = i < 0 ? all.length : i, pos = (s?: HTMLElement): string | null => (s ? mem.lines.get(s.dataset.line!)?.pos ?? null : null);
    const at = all[n]?.getBoundingClientRect().top ?? all.at(-1)?.getBoundingClientRect().bottom ?? this.el.querySelector('.today')!.getBoundingClientRect().bottom + 2;
    return { before: pos(all[n - 1]), after: pos(all[n]), y: at - 2 };
  }
  private drop(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(this.spring); clearMarks();
    const tab = elsewhere(e.target, '.today, .lib'), slot = this.slot(e.clientY), had = carrying(), way = had && tab ? this.way(e, had, tab.dataset.to!) : 'also';
    this.lit(null);
    void received(e.dataTransfer!).then((c) => { if (tab) into(c, tab.dataset.to!, way); else keep(c, slot); tab?.classList.add('took'); setTimeout(() => tab?.classList.remove('took'), 500); });
  }
}

/** Put what was carried into a page, at its end. A line stands there as well as where it was; with Shift, only there. */
export function into(c: Carry, page: string, way: Way = 'also'): void {
  const pos = between(mem.lastPos(page), null), lines = c.alone ? [] : c.lines.flatMap((id) => section(mem, id));
  if (lines.length) { mem.change(way === 'also' ? also(mem, lines, { page }).ops : moved(mem, lines, { page })); return; }
  if (c.place) { mem.change([['line', newId(), { page, pos, words: `[[${c.place}]]`, made: Date.now() }]]); return; }
  if (c.words && c.from?.url) { void fetch('/api/put', { method: 'POST', body: JSON.stringify({ to: page, quote: c.words, from: c.from }) }); return; }
  if (c.things.length || c.words) mem.change([['line', newId(), { page, pos, things: c.things, words: c.words ?? '', made: Date.now() }]]);
}
/** Keep it at hand, at the edge: a thing, a line, a page. What is kept is still where it was. */
export function keep(c: Carry, { before, after }: { before: string | null; after: string | null } = { before: mem.lastPos('edge'), after: null }): void {
  const own = c.lines.length === 1 ? mem.lines.get(c.lines[0]) : undefined, pos = between(before, after);
  if (own?.page === 'edge') { mem.change([['line', own.id, { pos }]]); return; }
  if (c.things.length) {
    let p = before;
    mem.change(c.things.filter((t) => !mem.page('edge').some(({ line }) => line.things.includes(t))).map((t): Op => { p = between(p, after); return ['line', newId(), { page: 'edge', pos: p, things: [t], made: Date.now() }]; }));
    return;
  }
  const words = c.place ? `[[${c.place}]]` : own ? `[[n:${own.id}]]` : c.words ?? '';
  if (words) mem.change([['line', newId(), { page: 'edge', pos, words, made: Date.now() }]]);
}
export const unkeep = (id: string): void => mem.change(mem.page('edge').filter(({ line }) => line.id === id || line.things.includes(id)).map(({ line }) => ['line', line.id, { gone: Date.now() }]));
