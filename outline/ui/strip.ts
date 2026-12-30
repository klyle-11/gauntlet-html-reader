// The edge: names at the side of the screen, each only its words with its own colour tight behind them. Today, what is kept
// at hand, the outlines, one more to begin, the look, the wall. Each takes what is let go on it, and shows itself while the
// pointer rests on it; while something is carried, an outline shows its headings, to let go under one of them.
import { between, cut, dayOf, LATER, MONTHS, newId, WEEKDAYS } from '../core/bits.ts';
import { rank, type Line, type Op, type Place } from '../core/model.ts';
import type { Came } from '../core/outline.ts';
import { carrying, clearMarks, comes, dropEffect, dropFailed, pickUp, received, showMark, toLibrary, wayOf, type Carry, type Way } from './drag.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { finds, found } from './errand.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { arrival, lookAt, rows } from './peek.ts';
import { fresh, into } from './put.ts';
import { edge } from './shell.ts';
import { nameOf, placeName, smallOf, wordsOf } from './things.ts';
import { standing } from './live.ts';

/** So long what came from another app is seen beside the name of its page. */
const SEEN = 2600;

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
  private pressed = false;

  constructor(host: Host) {
    this.host = host;
    this.el = h('nav.strip', { 'aria-label': 'The edge' });
    this.draw();
    mem.on((rows) => { if (rows.some(([, kind, id]) => kind === 'place' || (kind === 'line' && (mem.lines.get(id)?.page === 'edge' || mem.lines.get(id)?.page.startsWith('l:'))) || (kind === 'thing' && this.el.querySelector(`[data-to="t:${id}"]`)))) this.draw(); if (this.arrived && rows.some(([, kind, id]) => kind === 'thing' && this.came!.lines.some((l) => mem.lines.get(l)?.things.includes(id)))) this.arrives(); });
    mem.onSaid((said) => { if (said.errand || typeof said.trouble === 'string') this.draw(); if (said.came) this.comes(said.came as Came); if (said.unseen) this.late(); });
    this.el.addEventListener('click', (e) => { const to = elsewhere(e.target, '[data-to]')?.dataset.to; if (to && performance.now() - this.pulled > 80) { const c = this.came; this.peek(null); this.pressed = true; const [first] = c?.page === to && performance.now() < c.until ? c.lines : mem.unseen(to); host.go(first ? `n:${first}` : to, cmd(e) || e.shiftKey ? 'beside' : e.detail > 1 && edge() ? 'desk' : 'here'); } });
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    this.el.addEventListener('contextmenu', (e) => { if (this.onAsk) { e.preventDefault(); this.peek(null); this.onAsk(elsewhere(e.target, '[data-to]')); } });
    const show = (e: Event): void => { const tab = elsewhere(e.target, '[data-to]'); clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(tab), tab ? 90 : 180); };
    this.el.addEventListener('pointerover', (e) => { if (!this.pressed) show(e); });
    // Where one has pressed, the names may move under a pointer that rests: they show themselves when it moves again.
    this.el.addEventListener('pointermove', (e) => { if (this.pressed) { this.pressed = false; show(e); } }, { passive: true });
    this.el.addEventListener('pointerleave', () => { this.pressed = false; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(null), 180); });
    this.el.addEventListener('dragstart', (e) => { const tab = elsewhere(e.target, '[data-to]'), id = tab?.dataset.line; if (!tab || tab.dataset.to === 'new') return; this.peek(null); const l = id ? mem.lines.get(id) : undefined; pickUp(e, l ? { lines: [l.id], things: l.things } : { lines: [], things: [], place: tab.dataset.to }); });
    // An OS drag may land and be released before the first dragover.
    this.el.addEventListener('dragenter', (e) => this.over(e));
    this.el.addEventListener('dragover', (e) => this.over(e));
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget as Node | null)) { this.lit(null); clearMarks(); clearTimeout(this.spring); this.springs = null; clearTimeout(this.rolls); this.rolls = window.setTimeout(() => this.unroll(null), 400); if (this.waits && !carrying() && !this.rolled) this.draw(); } });
    this.el.addEventListener('drop', (e) => this.drop(e));
    for (const k of ['dragend', 'drop']) addEventListener(k, () => { this.unroll(null); this.springs = null; clearTimeout(this.spring); clearTimeout(this.timer); this.pressed = true; setTimeout(() => { if (this.waits) this.draw(); }, 0); });
    addEventListener('resize', () => this.draw());
    setInterval(() => { if (this.el.dataset.day !== dayOf(Date.now())) this.draw(); }, 20_000);
  }

  /** Pressed and moved, a name is in the hand; pressed and let go, it is opened. */
  private pulled = 0;
  private press(e: PointerEvent): void {
    if (e.button || !this.onPull) return;
    if (elsewhere(e.target, '.take')) { e.preventDefault(); this.peek(null); this.onTake?.(e); return; }
    const tab = elsewhere(e.target, '[data-to]'), to = tab?.dataset.to ?? '', id = tab?.dataset.line, x0 = e.screenX, y0 = e.screenY;
    if (!tab || /^(wall|when|looks|where|cards)$/.test(to) || (to === 'sought' && !finds(mem.errand!).length)) return;
    const end = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); }, move = (m: PointerEvent): void => {
      if (Math.hypot(m.screenX - x0, m.screenY - y0) < 5) return;
      end();
      this.peek(null); clearTimeout(this.timer);
      const l = id ? mem.lines.get(id) : undefined, name = to === 'new' ? note() : '';
      const c: Carry = name || to === 'sought' ? { lines: [name || mem.errand!.line], things: [] } : !l ? { lines: [], things: [], place: to } : { ...(l.things.length ? { lines: [l.id], things: l.things, alone: !l.words } : to[0] === 'n' ? { lines: [to.slice(2)], things: [] } : { lines: [], things: [], place: to }), kept: l.id };
      void this.onPull!(c, m, tab).then(() => { this.pulled = performance.now(); this.draw(); });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end);
  }

  /** The page the pencil lies on: its name has the caret after it. */
  pencil = '';
  lies(page: string): void { this.pencil = page; for (const t of this.el.querySelectorAll<HTMLElement>('[data-to]')) t.classList.toggle('pencil', t.dataset.to === page); }
  /** Something came there that nobody has looked at yet: the name says so until somebody does. */
  private late(): void { for (const t of this.el.querySelectorAll<HTMLElement>('.later, .lib')) { const n = t.matches('.later') ? mem.unseenLater() : mem.unseen(t.dataset.to!).length; t.classList.toggle('unseen', n > 0); if (n) t.setAttribute('aria-description', `${n} new`); else t.removeAttribute('aria-description'); } }
  mark(places: string[]): void {
    this.open = places;
    for (const t of this.el.querySelectorAll<HTMLElement>('[data-to]')) t.classList.toggle('open', places.includes(t.dataset.to!));
    // What came is in sight on its page now, and is not shown over it as well.
    if (this.arrived && places.includes(this.came!.page)) { clearTimeout(this.timer); this.peek(null); }
  }

  /** Nothing here moves while something is being carried to it. */
  private waits = false;
  draw(): void {
    if (carrying() || this.springs) { this.waits = true; return; }
    this.waits = false;
    // At the edge of the screen a thing that is pulled off is in the hand at once; in a browser it is the browser that carries it.
    const now = new Date(), day = dayOf(now), kept = mem.page('edge').map(({ line }) => line), room = this.tall(), lifts = edge() ? undefined : 'true';
    this.el.dataset.day = day;
    const had = new Set<string>(), own = kept.map((l) => { const t = mem.things.get(l.things[0] ?? ''); const to = t ? `t:${t.id}` : /^\[\[(\w:[\w-]+)\]\]$/.exec(l.words)?.[1] ?? `n:${l.id}`, day = !t && to[0] === 'd'; return { l, t, pic: t && smallOf(t) && standing(smallOf(t), true), to: day ? 'when' : to, name: day ? 'Library' : t ? nameOf(t) : wordsOf(l) }; }).filter((k) => !had.has(k.to) && had.add(k.to));   // pinned twice by an older Outline, or by another computer: it stands there once
    // A day pinned by an older Outline is no outline and has no name of its own: it is the Library by date, in the main window, and says "Library", never its date.
    // What is pinned here is always on the screen, so it stands still, and moves in what is shown beside it.
    // The outlines used last, as many as there is room for, in the order they were given.
    const sought = mem.errand;
    let left = room - 190 - this.long(LATER) - (sought ? this.long(sought.words) : 0) - own.reduce((n, k) => n + (k.pic ? 38 : this.long(k.name)), 0);
    // An outline that is pinned has its name there, and not once more among the others.
    const most = this.used().filter((l) => !had.has(`l:${l.id}`) && (left -= this.long(placeName(`l:${l.id}`))) > 0), shown = most.sort((a, b) => (a.pos < b.pos ? -1 : 1));
    this.el.replaceChildren(
      ...(this.onTake ? [h('div.take', { title: 'Drag to any edge · Right-click for position and size' }, h('i'))] : []),
      h('button.tab.today', { 'data-to': 'when', 'aria-label': `Library by date: what was made, changed and added each day. Today is ${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}` }, ink(h('b', null, now.getDate()), h('span', null, WEEKDAYS[now.getDay()].slice(0, 3)))),
      // What is being looked up: what is found goes there, and pressed, so does one.
      ...(sought ? [h('button.tab.sought', { 'data-to': 'sought', draggable: lifts && String(finds(sought).length > 0), 'aria-label': `Back to “${sought.words}”` }, ink(sought.words))] : []),
      h('div.kept', null, own.map(({ l, t, pic, to, name }) => h('button.tab', { class: `tab sliver${pic ? ' pic' : ''}`, 'data-to': to, 'data-line': l.id, draggable: lifts, 'aria-label': name, style: t?.tint[0] ? { '--tint': t.tint[0] } : undefined }, pic ? h('img', { src: pic, alt: '', draggable: 'false' }) : ink(name)))),
      // What has no outline chosen: always there to press and to let go on, before the outlines.
      h('div.libs', null, h('button.tab.later', { 'data-to': 'later', 'aria-label': `${LATER}: what was kept with no outline chosen. Let anything go here to save it for later` }, ink(LATER)), shown.map((l) => h('button.tab.lib', { 'data-to': `l:${l.id}`, draggable: lifts, style: { '--h': String(hueOf(l)) } }, ink(placeName(`l:${l.id}`)))), h('button.tab.new', { 'data-to': 'new', 'aria-label': 'New outline' }, ink('+'))),
      // Something could not be written down: what, is said when the pointer rests on it, and what to do when it is pressed.
      h('div.last', null, mem.trouble ? h('button.tab.wrong', { 'data-to': 'where', 'aria-label': mem.trouble }, ink('!')) : null, this.floats ? h('button.tab.cards', { class: `tab cards ${this.floats}`, 'data-to': 'cards', 'aria-label': this.floats === 'seen' ? 'Hide floating windows' : 'Show floating windows' }, h('span.ink', null, sign(SIGNS.float))) : null, h('button.tab.how', { 'data-to': 'looks', 'aria-label': 'Settings: Appearance' }, ink('Aa')), h('button.tab.all', { 'data-to': 'wall', 'aria-label': 'Library' }, h('span.ink', null, sign(SIGNS.wall))), h('button.tab.set', { 'data-to': 'where', 'aria-label': 'Settings: Storage & sync' }, h('span.ink', null, sign(SIGNS.gear)))),
    );
    this.mark(this.open); this.lies(this.pencil); this.late();
    for (const page of this.taken.keys()) this.tab(page)?.classList.add('took');
  }
  /** The outlines, the one something was written in last before the others. */
  used(): Place[] { return lately(); }
  /** How much of the edge a name takes, written down it. */
  private long(name: string): number { return Math.min(144, name.length * 7.5) + 7; }

  // showing itself ----------------------------------------------------------------------------------------------------

  private peek(tab: HTMLElement | null): void {
    if (carrying() || this.rolled) return;
    this.arrived = false;
    if (!tab) { this.onPeek(null, null); return; }
    const to = tab.dataset.to!, line = tab.dataset.line ? mem.lines.get(tab.dataset.line) : undefined, t = to[0] === 't' ? mem.things.get(to.slice(2)) : undefined;
    if (!tab.isConnected || /^(wall|looks|new|cards)$/.test(to) || tab.matches('.set') || this.open.includes(to)) { this.onPeek(null, null); return; }
    let el: HTMLElement;
    if (to === 'where') el = h('div.look.words', null, h('p', null, ink(mem.trouble)));
    else if (to === 'later') { const n = mem.unseenLater(); el = h('div.look.some', null, h('h3', null, ink(LATER)), h('p', null, ink(`${n ? `${n} new. ` : ''}What you keep with no outline chosen waits here. Press to see it in the Library; let anything go on this name to save it for later.`))); }
    // The date says what it opens, in words.
    else if (to === 'when') { const now = new Date(); el = h('div.look.some', null, h('h3', null, ink('Library by date')), h('p', null, ink(`Today is ${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}. Press to see what was created, edited and added on each day.`))); }
    else if (to === 'sought') { const e = mem.errand!, own = finds(e), all = mem.page(e.page), i = all.findIndex(({ line: l }) => l.id === e.line), over = all[i]?.depth ?? 0; el = h('div.look.some', null, h('h3', null, ink(e.words)), own.length ? rows(all.slice(i + 1).slice(0, Math.max(0, all.slice(i + 1).findIndex(({ depth }) => depth <= over)) || undefined).slice(-9), over + 1, all) : h('p', null, ink('What you keep now lands here.'))); }
    else {
      // A thing, or a page: what is new there; else its first lines, of a day its last. Kept with a word of its own, that is said.
      const late = mem.unseen(to), own = late.length && late.length < mem.page(to).length ? arrival(to, late, true) : lookAt(to, 9);
      if (!own) { this.onPeek(null, null); return; }
      if (t && line?.words) { own.querySelector('p')?.remove(); own.append(h('p', null, ink(wordsOf(line)))); }
      el = own;
    }
    this.onPeek(el, tab);
  }

  // taking ------------------------------------------------------------------------------------------------------------

  private lit(tab: HTMLElement | null): void { for (const t of this.el.querySelectorAll('.over')) if (t !== tab) t.classList.remove('over'); tab?.classList.add('over'); }
  private spring = 0; private springs: HTMLElement | null = null; private rolls = 0;
  private destination(e: DragEvent, c: Carry | null): HTMLElement | null {
    return elsewhere(e.target, '.today, .later, .lib, .new, .sought, .all, .sliver[data-to^="l:"], .sliver[data-to="when"]') ?? this.beside(e, c);
  }
  /**
   * Let go in the gap between the names of two outlines, something is meant for one of them, and not to be kept at the edge:
   * the nearer takes it. Before the first and after the last it is kept, as ever; and an outline that is itself carried
   * along the edge goes between them (slot).
   */
  private beside(e: DragEvent, c: Carry | null): HTMLElement | null {
    const libs = [...this.el.querySelectorAll<HTMLElement>('.lib')], at = this.horizontal ? e.clientX : e.clientY, [start, end] = this.horizontal ? ['left', 'right'] as const : ['top', 'bottom'] as const, far = (t: HTMLElement): number => { const r = t.getBoundingClientRect(); return Math.max(r[start] - at, at - r[end], 0); };
    if (c?.place || !(e.target instanceof Element && e.target.matches('.libs')) || libs.length < 2 || at < libs[0].getBoundingClientRect()[start] || at > libs.at(-1)!.getBoundingClientRect()[end]) return null;
    return libs.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  private over(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    const c = carrying(), tab = this.destination(e, c);
    e.dataTransfer!.dropEffect = dropEffect(e, !!c && !!tab && !tab.matches('.sought, .all, .today') && this.way(e, c, tab.dataset.to!) === 'move');
    this.lit(tab);
    clearTimeout(this.rolls);
    if (tab) clearMarks(); else { const r = this.el.getBoundingClientRect(), y = this.slot(this.horizontal ? e.clientX : e.clientY, c).y; if (this.horizontal) showMark(y, r.top + 1, 3, r.height - 2); else showMark(r.left + 1, y, r.width - 2, 3); }
    if (tab === this.springs) return;
    clearTimeout(this.spring); this.springs = tab;
    // A pause reveals the headings; a longer one opens the page, and its lines are there to let go on.
    const heads = tab?.matches('[data-to^="l:"]') ? this.heads(tab) : null;
    this.unroll(heads, tab);
    // What comes from another app never takes the keyboard from that app: the page is only lent to it, where it can be.
    if ((c || this.host.lend) && tab && !tab.matches('.new, .sought, .all, .today, .later') && !own(c, tab.dataset.to)) this.spring = window.setTimeout(() => { this.unroll(null); if (c) this.host.go(tab.dataset.to!); else this.host.lend!(tab.dataset.to!); }, heads ? 1300 : 550);
  }
  private way(e: DragEvent, c: Carry, to: string): Way { return to === 'later' ? (c.lines.length ? 'move' : 'also') : wayOf(e, c.lines[0] && mem.lines.get(c.lines[0])?.page, to); }

  /** The headings of a page, beside its tab, each a place to let go. Where there are more than there is room for, the smaller ones come out under the one that is rested on. */
  private heads(tab: HTMLElement): HTMLElement | null {
    const page = tab.dataset.to!, all = mem.page(page).filter(({ line, depth }) => rank(line.look) && !depth && line.words).map(({ line }) => ({ line, size: rank(line.look) })), room = Math.max(6, Math.floor((edge() ? this.tall() : innerHeight * .78) / 27) - 1);
    if (!all.length) return null;
    const most = [6, 5, 4, 3, 2].find((n) => all.filter((x) => x.size <= n).length <= room) ?? 1, over = (i: number): number => { let k = i; while (k >= 0 && all[k].size > most) k--; return k; }, small = (i: number): boolean => i >= 0 && all[i].size > most && over(i) >= 0;
    let open = -1, wait = 0, on: HTMLElement | null = null;
    const row = (name: string, line: string, size: number, i = -1): HTMLElement => h('button', { style: { '--d': String(Math.max(0, size - 1)) }, 'data-under': line, class: small(i) ? 'small' : undefined, 'data-of': small(i) ? over(i) : undefined, 'data-i': i }, ink(cut(name, 64)));
    /** All of the list takes what is carried, for the heading that is nearest: nobody has to hit the words, and nothing falls between two of them. */
    const near = (e: DragEvent): HTMLElement => { const far = (el: HTMLElement): number => { const r = el.getBoundingClientRect(); return Math.max(r.top - e.clientY, e.clientY - r.bottom, 0); }; return [...box.querySelectorAll<HTMLElement>('button:not([hidden])')].reduce((a, b) => (far(b) < far(a) ? b : a)); };
    const light = (el: HTMLElement | null): void => {
      if (el === on) return;
      on?.classList.remove('over'); el?.classList.add('over'); on = el;
      clearTimeout(wait);
      const i = Number(el?.dataset.i ?? -1);
      if (i >= 0 && !small(i) && i !== open) wait = window.setTimeout(() => { open = i; for (const x of box.querySelectorAll<HTMLElement>('.small')) x.hidden = Number(x.dataset.of) !== i; }, 260);
    };
    const accept = (e: DragEvent): void => {
      if (!comes(e.dataTransfer)) return;
      e.preventDefault(); e.stopPropagation(); clearTimeout(this.spring); clearTimeout(this.rolls);
      e.dataTransfer!.dropEffect = dropEffect(e, !!carrying() && e.shiftKey);
      light(near(e));
    };
    const box = h('div.heads', { style: { '--h': tab.style.getPropertyValue('--h') || undefined },
      ondragenter: accept, ondragover: accept,
      ondrop: (e: DragEvent) => {
        if (!comes(e.dataTransfer)) return;
        e.preventDefault(); e.stopPropagation(); clearTimeout(wait);
        const c = carrying(), way = c ? this.way(e, c, page) : 'also', line = near(e).dataset.under!;
        void received(e.dataTransfer!).then((got) => into(got, page, way, line)).then(() => this.took(page)).catch(dropFailed);
        this.unroll(null);
      },
      ondragleave: (e: DragEvent) => { if (box.contains(e.relatedTarget as Node | null)) return; light(null); if (!this.el.contains(e.relatedTarget as Node | null)) this.unroll(null); } }, all.map(({ line, size }, i) => { const el = row(wordsOf(line), line.id, size, i); el.hidden = small(i); return el; }), row('at the end', '', 1));
    return box;
  }
  private rolled = false;
  private unroll(what: HTMLElement | null, tab: HTMLElement | null = null): void { if (what || this.rolled) this.onPeek(what, tab, true); this.rolled = !!what; }
  /** Something came to a page: its name says so for a moment, also when it is drawn anew meanwhile. */
  private taken = new Map<string, number>();
  /** The name of a place at the edge. What is in no outline is saved for later. */
  private tab(to: string): HTMLElement | null { return this.el.querySelector<HTMLElement>(to[0] === 'd' ? '.later' : `[data-to="${CSS.escape(to)}"]`); }
  took(page: string): void {
    clearTimeout(this.taken.get(page));
    this.taken.set(page, window.setTimeout(() => { this.taken.delete(page); this.tab(page)?.classList.remove('took'); }, 700));
    this.tab(page)?.classList.add('took');
  }
  /** What another app put somewhere last. It is seen beside the name of that page for a moment, and the page opens there while it is. */
  private came: Came & { since: number; until: number } | null = null;
  private comes(c: Came): void {
    const now = performance.now(), had = this.came?.page === c.page && now < this.came.until ? this.came : null;
    this.came = { ...c, lines: [...had?.lines ?? [], ...c.lines], since: had?.since ?? now, until: now + SEEN };
    this.took(c.page);
    // Not over what one looks at just now, nor on and on where ever more comes.
    if (carrying() || this.rolled || this.open.includes(c.page) || this.el.matches(':hover') || now - this.came.since > 3 * SEEN) return;
    if (this.arrives()) { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.peek(null), SEEN); }
  }
  /** Drawn, and drawn again when its picture has come. */
  private arrives(): boolean {
    const { page, lines } = this.came!, tab = this.tab(page), what = tab && arrival(page, lines);
    if (what) this.onPeek(what, tab);
    this.arrived = !!what;
    return !!what;
  }
  private arrived = false;

  /** Between which of the kept things, or, for an outline that is moved along the edge, between which outlines. */
  private get horizontal(): boolean { return !!this.onTake && ['top','bottom'].includes(mem.own.side); }
  private slot(y: number, c: Carry | null): { before: string | null; after: string | null; y: number; libs?: boolean } {
    const start = this.horizontal ? "left" : "top", end = this.horizontal ? "right" : "bottom";
    const libs = [...this.el.querySelectorAll<HTMLElement>('.lib')];
    if (c?.place?.[0] === 'l' && libs.length && y > libs[0].getBoundingClientRect()[start] - 8) {
      const i = libs.findIndex((t) => { const r = t.getBoundingClientRect(); return y < r[start] + (r[end] - r[start]) / 2; }), n = i < 0 ? libs.length : i, pos = (t?: HTMLElement): string | null => (t ? mem.libraries.get(t.dataset.to!.slice(2))?.pos ?? null : null);
      return { before: pos(libs[n - 1]), after: pos(libs[n]), y: (libs[n]?.getBoundingClientRect()[start] ?? libs.at(-1)!.getBoundingClientRect()[end] + 8) - 6, libs: true };
    }
    const all = [...this.el.querySelectorAll<HTMLElement>('.sliver')], i = all.findIndex((s) => { const r = s.getBoundingClientRect(); return y < r[start] + (r[end] - r[start]) / 2; }), n = i < 0 ? all.length : i, pos = (s?: HTMLElement): string | null => (s ? mem.lines.get(s.dataset.line!)?.pos ?? null : null);
    const at = all[n]?.getBoundingClientRect()[start] ?? all.at(-1)?.getBoundingClientRect()[end] ?? (this.el.querySelector('.sought') ?? this.el.querySelector('.today'))!.getBoundingClientRect()[end] + 2;
    return { before: pos(all[n - 1]), after: pos(all[n]), y: at - 2 };
  }
  private drop(e: DragEvent): void {
    if (!comes(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(this.spring); this.springs = null; clearMarks(); this.unroll(null);
    const had = carrying(), tab = this.destination(e, had), to = tab?.dataset.to;
    const slot = this.slot(this.horizontal ? e.clientX : e.clientY, had);
    const way = had && to ? this.way(e, had, to) : 'also';
    this.lit(null);
    // Read the transfer before leaving this event. Only the destination ID
    // survives a redraw while the file is imported.
    // A page that floats, let go on its own name: it is out at the edge again.
    if (own(had, to)) { setTimeout(() => this.host.go(to!), 0); return; }
    void received(e.dataTransfer!).then(async (c) => {
      if (!to) {
        if (slot.libs && c.place) mem.change([['place', c.place.slice(2), { pos: between(slot.before, slot.after) }]]);
        else keep(c, slot);
        return;
      }
      // On the Library, and on the date, which is the Library by date: it is kept, in no outline, which is saved for later.
      // On that name itself, lines of an outline leave it too, and wait on today.
      // What waits there already stays on the day it came.
      if (to === 'later' && c.lines.length) { const lines = c.lines.filter((id) => mem.lines.get(id)?.page[0] !== 'd'); if (lines.length) await into({ ...c, lines }, `d:${dayOf(Date.now())}`, way); }
      else if (to === 'wall' || to === 'when' || to === 'later') await toLibrary(c);
      else if (to === 'sought') await found(c);
      else if (to === 'new') { this.took(`l:${await fresh(c)}`); return; }
      else await into(c, to, way);
      this.took(to === 'later' ? 'd:' : to);
    }).catch(dropFailed);
  }
}

/** The outlines, the one something was written in last before the others. */
export function lately(): Place[] {
  const last = new Map<Place, number>();
  for (const l of mem.libraries.values()) if (!l.gone) { let at = l.made; for (const n of mem.pages.get(`l:${l.id}`) ?? []) at = Math.max(at, mem.lines.get(n)!.made); last.set(l, at); }
  return [...last].sort((a, b) => b[1] - a[1]).map(([l]) => l);
}
/** What is carried is this place itself, and nothing else. */
const own = (c: Carry | null, to?: string): boolean => !!c && !!to && c.place === to && !c.lines.length && !c.things.length;
/** A blank note: a line of today, with nothing on it yet. */
function note(): string { const id = newId(), page = `d:${dayOf(Date.now())}`; mem.change([['line', id, { page, up: '', pos: between(mem.lastPos(page), null), made: Date.now() }]], { keep: false }); return id; }
/** Keep it at hand, at the edge: a thing, a line, a page. What is kept is still where it was. What is there already is
 *  not kept once more: carried to a place there it is moved to it. Whether anything was newly kept. */
export function keep(c: Carry, slot?: { before: string | null; after: string | null }): boolean {
  // A day is no outline: it is not kept at the edge as a name (it read as its date there). The date at the edge is the way to it.
  if (c.place?.[0] === 'd' && !c.lines.length && !c.things.length) return false;
  const { before, after } = slot ?? { before: mem.lastPos('edge'), after: null };
  const at = mem.lines.get(c.kept ?? ''), own = at?.page === 'edge' && !at.gone ? at : c.lines.length === 1 ? mem.lines.get(c.lines[0]) : undefined, pos = between(before, after);
  if (own?.page === 'edge') { mem.change([['line', own.id, { pos }]]); return false; }
  if (c.things.length) {
    let p = before;
    const ops = c.things.filter((t) => !mem.page('edge').some(({ line }) => line.things.includes(t))).map((t): Op => { p = between(p, after); return ['line', newId(), { page: 'edge', pos: p, things: [t], made: Date.now() }]; });
    if (ops.length) mem.change(ops);
    return ops.length > 0;
  }
  const words = c.place ? `[[${c.place}]]` : own ? `[[n:${own.id}]]` : c.words ?? '';
  const there = words ? mem.page('edge').find(({ line }) => line.words === words)?.line : undefined;
  if (there) { if (slot) mem.change([['line', there.id, { pos }]]); return false; }
  if (words) mem.change([['line', newId(), { page: 'edge', pos, words, made: Date.now() }]]);
  return !!words;
}
/** Taken off the edge. What stood nowhere else is put on today's page, so that it is never lost. */
export function unhand(id: string): void {
  const l = mem.lines.get(id);
  if (!l || l.page !== 'edge') return;
  const only = (l.words && !/^\[\[[\w:-]+\]\]$/.test(l.words)) || l.things.some((t) => ![...mem.uses.get(`t:${t}`) ?? []].some((n) => n !== id && !mem.lines.get(n)?.gone)), day = `d:${dayOf(Date.now())}`;
  // Pinned more than once by an older Outline: taken off, all of them go.
  const same = only || !l.words ? [] : mem.page('edge').filter(({ line }) => line.id !== id && line.words === l.words);
  mem.change([['line', id, only ? { page: day, up: '', pos: between(mem.lastPos(day), null) } : { gone: Date.now() }], ...same.map(({ line }): Op => ['line', line.id, { gone: Date.now() }])]);
}
export const unkeep = (id: string): void => mem.change(mem.page('edge').filter(({ line }) => line.id === id || line.things.includes(id)).map(({ line }) => ['line', line.id, { gone: Date.now() }]));
