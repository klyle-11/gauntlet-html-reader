// Something that floats over the other apps: a picture, a film, a few lines, a whole outline. It is the thing itself, not
// a copy: written on here, it is written on. It is moved by taking hold of it, made larger by its sides, and goes back to
// the edge, or into a page, by being let go there.
import { clamp } from '../core/bits.ts';
import { itemOf } from '../core/item.ts';
import type { Thing } from '../core/model.ts';
import { reach, type Row } from '../core/section.ts';
import type { Carry } from './drag.ts';
import { cmd, elsewhere, h, sign, SIGNS, spread } from './draw.ts';
import { ask, asking, seek, type Errand } from './errand.ts';
import { Flyout, likedSize, sourceOf, type Seen } from './flyout.ts';
import { copies, stillness, writing } from './keys.ts';
import { copyThing } from './leave.ts';
import { count, recall, writeOn } from './marks.ts';
import { mem } from './memory.ts';
import { Page, type Host } from './page.ts';
import { player, youtubeOf } from './player.ts';
import { edge, shell } from './shell.ts';
import { carried, draw, nameOf, placeName, ratio, veiled, wordsOf } from './things.ts';
import { ALL, pressThrough, sides, takesKeys } from './window.ts';

/** What a thing, a line or a place is carried as. */
export const carryOf = (what: string): Carry => (what[0] === 't' ? { lines: [], things: [what.slice(2)] } : what[0] === 'n' ? { lines: [what.slice(2)], things: mem.line(what.slice(2))?.things ?? [] } : { lines: [], things: [], place: what });
/** What floats, of what is carried: each thing and each line by itself. A line that is only its picture is the picture, and
    one that is only an outline's name is the outline. */
export function floats(c: Carry): string[] {
  if (c.alone || (c.things.length && !c.lines.length)) return c.things.map((t) => `t:${t}`);
  if (!c.lines.length) return c.place ? [c.place] : [];
  // What stands under one of them comes with it.
  const out: string[] = [], had = new Set<string>();
  for (const id of c.lines) {
    if (had.has(id)) continue;
    const l = mem.line(id), on = mem.page(l?.page ?? ''), i = on.findIndex(({ line }) => line.id === id);
    if (!l) continue;
    for (const { line } of i < 0 ? [] : on.slice(i, reach(on.map(({ line: x, depth }): Row => ({ id: x.id, depth, look: x.look })), i))) had.add(line.id);
    const only = !mem.under(id).length, item = only && !l.things.length && /^\[\[[^\]]+\]\]\s*$/.test(l.words) ? itemOf(mem, l.words) : '';
    if (!l.words && !l.look && l.things.length && only) out.push(...l.things.map((t) => `t:${t}`)); else out.push(item || `n:${id}`);
  }
  return out;
}

const FLOAT = 'viewer float';

export class Floating {
  what = '';
  private readonly el = h('section.float');
  /** What it is, said on its bar: several of them over other apps are told apart by it. */
  private readonly name = h('span.cardname');
  private readonly back = h('button.act', { 'aria-label': 'Dock', title: 'Dock', onclick: () => edge()!.redock(window) }, sign(SIGNS.dock));
  private readonly bar = h('div.hold', null, this.name, this.back, h('button.act', { 'aria-label': 'Close', title: 'Close', onclick: () => edge()!.settled(window, true) }, sign(SIGNS.close)));
  private chip: HTMLElement | null = null;
  private page: Page | null = null;
  private off: (() => void)[] = [];
  /** Its shape, for one that is seen: width by height. */
  private shape = 0;

  constructor() {
    document.body.append(this.el, ...sides(ALL, { least: { w: 90, h: 44 }, ratio: () => this.shape, done: () => { if (this.fly) localStorage.setItem(FLOAT, `${innerWidth},${innerHeight}`); edge()!.settled(window); } }));
    pressThrough(); takesKeys();
    // Written in, it is Outline one is in: nothing of it is faint then.
    shell!.on('blur', () => edge()!.focused(window, false)); shell!.on('focus', () => edge()!.focused(window, true));
    const over = { x: 0, y: 0 }, hold = stillness();
    document.addEventListener('pointermove', (e) => { over.x = e.clientX; over.y = e.clientY; }, { passive: true });
    copies(over);
    document.addEventListener('keydown', (e) => {
      hold(true);
      // In the viewer the arrows go to the item before and the one after.
      if (this.fly?.key(e, false)) { e.preventDefault(); e.stopPropagation(); return; }
      if (cmd(e) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); const at = mem.undo(e.shiftKey); if (at) this.page?.write(at); return; }
      if (cmd(e) && !e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); e.stopPropagation(); ask(this.page ?? undefined, over, this.host.lookUp!); return; }
      if (cmd(e) && !e.altKey && e.key.toLowerCase() === 'w') { e.preventDefault(); edge()!.settled(window, true); return; }
      if (cmd(e) && !e.altKey && /^[-=+_0]$/.test(e.key) && !elsewhere(document.activeElement, '.paper, .note')) { e.preventDefault(); const by = e.key === '0' ? 0 : /[=+]/.test(e.key) ? 1 : -1; if (mem.things.get(this.what.slice(2))?.kind === 'pdf') this.page?.wider(by); else this.page?.hand?.step(by, document.elementFromPoint(over.x, over.y)); return; }
      // Escape puts the pencil down first, and a note that was being written away; with nothing of that, it closes the window.
      if (e.key === 'Escape') { const wrote = writing(); setTimeout(() => { if (e.defaultPrevented) return; if (wrote || this.page?.done()) { (document.activeElement as HTMLElement | null)?.blur(); getSelection()?.removeAllRanges(); return; } edge()!.settled(window, true); }, 0); }
      if (e.key === ' ' && player.id && !this.page && !writing()) { e.preventDefault(); player.toggle(); }
      if (!writing()) this.page?.aim(e);
    }, true);
    // It was moved, not written on.
    addEventListener('click', (e) => { if (performance.now() - this.moved < 80) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    // It is this window that is carried, not a picture of what is in it.
    this.el.addEventListener('dragstart', (e) => { if (!this.page) { e.preventDefault(); e.stopPropagation(); } }, true);
    this.el.addEventListener('dblclick', (e) => { if (!elsewhere(e.target, 'button, a, .side') && elsewhere(e.target, '.hold, .flyhead')) edge()!.redock(window); });
    document.addEventListener('contextmenu', (e) => { if (elsewhere(e.target, '.note')) return; e.preventDefault(); void this.menu(); });
    document.addEventListener('wheel', (e) => { if (!this.shape || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); this.scale(spread(e)); }, { passive: false });
  }
  private host: Host = {
    go: (to, how) => { if (/^(https?|mailto):/.test(to)) shell!.open(to); else if (how === 'beside') edge()!.desk(to); else edge()!.sheet(to); },
    lookUp: (words, met) => { seek(words, met); shell!.open(asking(words)); },
    more: (id) => { const t = mem.things.get(id); if (!t) return; const { site, by } = sourceOf(t); localStorage.setItem('wall by', 'source'); localStorage.setItem('wall to', site || ':here'); void edge()!.desk(by ? `wall:${by}` : 'wall'); },
    dock: () => edge()!.redock(window),
  };
  /** The viewer, when that is what floats here: one item with all about it, and the others a step away. */
  private fly: Flyout | null = null;
  /** What the viewer shows now, for the window it docks into; null for what floats by itself. */
  get viewed(): Seen | null { return this.fly?.seen ?? null; }

  /** A page one writes on or reads, not a picture. */
  get written(): boolean { return !!this.page; }
  /** As far down as it was read where it stood before, and the pencil in it again. */
  goesOn(down: number, keys: boolean): void { if (!this.page) return; this.page.el.scrollTop = down; if (keys) this.page.focus(); }
  /** Whether a line of a page is on it. */
  holds(page: string, line: string): boolean { return !!this.page && (this.what === page || (this.what[0] === 'n' && !!line && !!this.page.view.dom.querySelector(`[data-line="${CSS.escape(line)}"]`))); }
  /** Back from a look-up that began on it. */
  resume({ last, at }: Errand): void { if (last) this.page?.after(last); else if (at) this.page?.write(at); }

  /** Show something; how large it would like to be, and where in it the hand takes hold. */
  show(what: string, at?: { t: number }, view?: Seen): { w: number; h: number } {
    this.clear();
    this.what = what;
    const t = what[0] === 't' ? mem.things.get(what.slice(2)) : undefined;
    document.title = t ? nameOf(t) : placeName(what);
    this.name.textContent = document.title;
    if (t && view) {
      this.shape = 0;
      this.el.className = 'float view';
      const fly = new Flyout(t.id, { page: view.page, line: view.line, run: view.run, ...(at ? { t: at.t, still: view.still } : view.t !== undefined ? { t: view.t, still: view.still } : {}) }, this.host, () => { if (this.fly === fly) edge()!.settled(window, true); }, true);
      this.fly = fly; fly.open(this.el);
      edge()!.shows(window, [what]);
      return likedSize(FLOAT);
    }
    if (t && !['page', 'doc', 'pdf'].includes(t.kind)) return this.thing(t, at);
    this.shape = 0;
    this.page = new Page(what, this.host);
    this.el.className = 'float text';
    this.el.replaceChildren(this.bar, this.page.el);
    edge()!.shows(window, [what]);
    // A few lines are as large as they are; a page is a page.
    if (what[0] !== 'n') return t?.kind === 'pdf' ? { w: 460, h: 600 } : { w: 380, h: 470 };
    const pics = mem.line(what.slice(2))?.things.length;
    this.el.style.width = pics ? '340px' : '300px';
    const tall = this.page.view.dom.querySelector<HTMLElement>('.sheet:last-child > .lines')?.offsetHeight ?? 40, w = this.el.offsetWidth;
    this.el.style.width = '';
    return { w, h: clamp(tall + 46, 64, 480) };
  }
  private thing(it: Thing, at?: { t: number }): { w: number; h: number } {
    const t = veiled(it);
    const fig = draw(t, { large: true }), words = t.kind === 'piece' && !!t.words, seen = !words && ['picture', 'film', 'piece'].includes(t.kind);
    this.el.className = seen ? 'float seen' : 'float said';
    this.el.replaceChildren(fig, this.bar);
    edge()!.shows(window, [this.what]);
    if (seen || words) { writeOn(fig, t, {}, false); this.knows(); this.off.push(mem.on((rows) => { if (rows.some((r) => r[1] === 'line' || r[2] === t.id)) this.knows(); })); }
    fig.addEventListener('click', (e) => {
      if (elsewhere(e.target, '.knows')) { recall(this.what, ''); return; }
      if (e.defaultPrevented || elsewhere(e.target, '.note')) return;
      if (t.kind === 'film' && e.detail > 1) return;
      if (t.kind === 'film' || t.kind === 'sound') player.play(t.id, { page: this.what, frame: youtubeOf(t) || t.kind === 'sound' ? null : fig });
      else if (t.kind === 'piece' && t.spot?.t !== undefined) player.play(t.id, { page: this.what });
    });
    // Pressed twice, it is written on, at that spot: the same as on a page and in the viewer.
    fig.addEventListener('dblclick', (e) => { if (elsewhere(e.target, '.note, .knows') || t.kind === 'film' || t.kind === 'sound' || !(seen || words)) return; e.preventDefault(); getSelection()?.removeAllRanges(); writeOn(fig, t)?.at(e.clientX, e.clientY); });
    if (at) player.play(t.id, { at: at.t, page: this.what, frame: fig });
    if (!seen) { this.shape = 0; this.el.style.width = '320px'; const tall = fig.offsetHeight; this.el.style.width = ''; return { w: 320, h: clamp(tall, 44, 420) }; }
    // About as much of the screen whatever its shape, and never larger than it is.
    this.shape = ratio(t);
    const w = Math.min(t.w && t.kind === 'picture' ? Math.max(160, t.w) : 9999, Math.sqrt(92000 * this.shape), 560, 480 * this.shape);
    return { w: Math.round(w), h: Math.round(w / this.shape) };
  }
  /** How much is written on it that is not shown, at its corner. */
  private knows(): void { const fig = this.el.querySelector<HTMLElement>(':scope > figure'); fig?.querySelector(':scope > .knows')?.remove(); const n = count(this.what, ''); if (fig && n) fig.append(n); }
  clear(): void {
    if (player.id) player.stop();
    for (const f of this.off) f();
    this.off = [];
    this.page?.close(); this.page = null;
    const fly = this.fly; this.fly = null; fly?.close(false);
    this.el.replaceChildren(); this.small(null); this.what = '';
  }
  /** Over a place that takes it, it is only its small self at the pointer, so that one sees where it would go. */
  small(at: { x: number; y: number } | null): void {
    if (!at) { this.chip?.remove(); this.chip = null; document.documentElement.removeAttribute('data-small'); return; }
    if (this.chip) return;
    const c = carryOf(this.what);
    this.chip = carried(c.things, c.lines.map((id) => wordsOf(mem.lines.get(id))).join(' ') || (c.place ? placeName(c.place) : ''));
    this.chip.classList.add('chip');
    document.body.append(this.chip);
    // On the side of the pointer where there is room for it.
    this.chip.style.left = `${at.x > innerWidth / 2 ? at.x - this.chip.offsetWidth - 12 : at.x + 12}px`; this.chip.style.top = `${at.y + 8}px`;
    document.documentElement.setAttribute('data-small', '');
  }

  // taking hold -------------------------------------------------------------------------------------------------------

  /** Where it is held: a picture anywhere, a page by its margin at the top. */
  private held(on: Element): boolean { return !elsewhere(on, 'button, a, .note, .side') && (this.fly ? !!elsewhere(on, '.flyhead') : this.page ? !!elsewhere(on, '.hold') : !!elsewhere(on, 'figure, .hold')); }
  private press(e: PointerEvent): void {
    if (e.button || !this.held(e.target as Element)) return;
    // ⌥ and a pull: the file itself, into another app.
    const file = e.altKey && this.what[0] === 't', x0 = e.screenX, y0 = e.screenY, end = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); }, move = (m: PointerEvent): void => {
      if (Math.hypot(m.screenX - x0, m.screenY - y0) < 5) return;
      end();
      if (file) { shell!.drag([this.what.slice(2)]); return; }
      void edge()!.hold(window, carryOf(this.what), m, { x: e.clientX, y: e.clientY }).then(() => { this.moved = performance.now(); });
    };
    if (!this.page && !elsewhere(e.target, '.note')) e.preventDefault();
    addEventListener('pointermove', move); addEventListener('pointerup', end);
  }
  private moved = 0;
  private scale(by: number): void {
    const w = clamp(innerWidth * by, 90, .96 * Math.min(screen.availWidth, screen.availHeight * this.shape)), tall = w / this.shape;
    shell!.place({ x: screenX - (w - innerWidth) / 2, y: screenY - (tall - innerHeight) / 2, w, h: tall });
    clearTimeout(this.scaling); this.scaling = window.setTimeout(() => edge()!.settled(window), 300);
  }
  private scaling = 0;
  private async menu(): Promise<void> {
    const t = this.what[0] === 't' ? mem.things.get(this.what.slice(2)) : undefined;
    const does = await shell!.menu([
      { name: 'Close', is: 'away' }, { name: 'Dock', is: 'open' }, { name: 'Pin to the strip', is: 'keep' }, { name: '-', is: '' },
      ...(t ? [{ name: 'Copy', is: 'copy' }] : []), ...(t && /^https?:/.test(t.url) ? [{ name: 'Open source page', is: 'from' }] : []), ...(t?.file ? [{ name: 'Show in folder', is: 'file' }] : []),
    ]);
    if (does === 'away') edge()!.settled(window, true);
    if (does === 'keep') edge()!.keep(window);
    if (does === 'open') edge()!.redock(window);
    if (does === 'copy' && t) void copyThing(t);
    if (does === 'from' && t) shell!.open(t.url);
    if (does === 'file' && t) shell!.reveal(t.id);
  }
}
