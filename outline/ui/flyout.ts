// The viewer: one item at a time in a small window of its own inside the window it was opened in, beside what was pressed.
// It covers and dims nothing and has no page of its own to scroll. A head that is always there (the name, where it is
// from, Pop out or Dock, Close); the item, fitted; beside it (under it when narrow) all that was said of it and the box to
// write a note in; under that a strip of the few items before and after it. Pulled out of its window by its head, or by
// "Pop out", it is a floating window (card.ts) that stays open; there it is the same thing, and Dock puts it back.
// In the main window it has a tab of its own while it is open (tabs.ts): the tab puts it away and shows it again, as it
// was. It is small until one makes it large: "Fill the window" (or two presses on its head) and "Back to small".
import { ago, clamp } from '../core/bits.ts';
import { leaves } from '../core/item.ts';
import type { Thing } from '../core/model.ts';
import { pickUp } from './drag.ts';
import { elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { webActs, webOf } from './kept.ts';
import { writeOn } from './marks.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { player, youtubeOf } from './player.ts';
import { Said } from './said.ts';
import { outside, shell } from './shell.ts';
import { draw, filmed, fromOf, nameOf, pictureOf, ratio, smallOf, veiled } from './things.ts';
import { ALL, sides } from './window.ts';

/** Where it was opened from: the page and the line the item stands in; the items it is one of, when those are not the page's; what was pressed; a film's moment; and whether a note is to be begun at once. */
export interface From { page: string; line?: string; run?: string[]; at?: { left: number; top: number; right: number; bottom: number } | null; t?: number; still?: boolean; write?: boolean }
/** What a viewer that floats is given, and gives back when it docks. */
export interface Seen { page: string; line: string; run: string[]; t?: number; still?: boolean }
interface One { id: string; line: string }

const SIZE = 'viewer size', W = 520, H = 420, LEAST = { w: 280, h: 250 }, NEAR = 3;
/** As large as it was left, and never more than seven tenths of its window when it opens. */
const liked = (key = SIZE): { w: number; h: number } => { const [w, t] = (localStorage.getItem(key) ?? '').split(',').map(Number); return w >= LEAST.w && t >= LEAST.h ? { w, h: t } : { w: W, h: H }; };
export const likedSize = liked;
/** The source and, where there is one, who it is by: what "More from" leads to. */
export const sourceOf = (t: Thing): { site: string; by: string } => { let x: Thing | undefined = t, site = ''; for (let n = 0; x && n < 4 && !site; x = mem.things.get(x.of), n++) site = x.site; const by = t.by || (/^@\w+$/.test(t.title) ? t.title : ''); return { site, by: by && by !== site ? by : '' }; };
/** Every item of a page, in the order they stand there. */
export function runOf(page: string, line = ''): One[] {
  const out: One[] = [];
  if (/^[lnd]:/.test(page)) for (const l of leaves(mem, page)) for (const t of l.things) { const x = mem.things.get(t); if (x && !x.gone && !out.some((o) => o.id === t)) out.push({ id: t, line: l.id ?? line }); }
  return out;
}

export class Flyout {
  readonly el = h('section.flyout', { role: 'dialog', 'aria-label': 'Viewer', tabindex: '-1' });
  private readonly head = h('header.flyhead');
  private readonly stage = h('div.flystage');
  private readonly body = h('div.flybody', null, this.stage);
  private readonly strip = h('nav.flystrip', { 'aria-label': 'Items before and after' });
  private readonly run: One[];
  private readonly page: string;
  private readonly host: Host;
  private readonly floats: boolean;
  private readonly shut: () => void;
  /** It is another item, it was put away or shown, it fills its window or does not: its tab says so. */
  private readonly told: () => void;
  /** Where it stood, small, while it fills its window. */
  private small: { x: number; y: number; w: number; h: number } | null = null;
  /** What had the keys before it, which has them again after it. */
  private before: HTMLElement | null = null;
  private at = 0;
  private said: Said | null = null;
  private off: (() => void)[] = [];
  private from: From;

  /** `floats`: it is all of a floating window, which moves and resizes it. */
  constructor(id: string, from: From, host: Host, shut: () => void, floats = false, told: () => void = () => {}) {
    this.page = from.page; this.from = from; this.floats = floats; this.shut = shut; this.told = told;
    this.host = floats ? host : { ...host, go: (to, how, on) => host.go(to, how, on) };
    this.run = from.run ? from.run.flatMap((x) => (mem.things.get(x) && !mem.things.get(x)!.gone ? [{ id: x, line: x === id ? from.line ?? '' : '' }] : [])) : runOf(from.page, from.line);
    this.at = this.run.findIndex((x) => x.id === id && (!from.line || x.line === from.line));
    if (this.at < 0) this.at = this.run.findIndex((x) => x.id === id);
    if (this.at < 0) { this.run.splice(0, this.run.length, { id, line: from.line ?? '' }); this.at = 0; }
    this.el.append(this.head, this.body, this.strip);
    if (floats) this.el.classList.add('floats');
    else {
      // Its sides and corners are its own: not a window's, which lie at the edge of the screen's window.
      const pulls = sides(ALL, { least: LEAST, from: () => this.box, pulled: (to) => this.put(to), done: () => localStorage.setItem(SIZE, `${this.el.offsetWidth},${this.el.offsetHeight}`) });
      for (const s of pulls) s.className = 'tug';
      this.el.append(...pulls);
      this.head.addEventListener('pointerdown', (e) => this.hold(e));
      this.head.addEventListener('dblclick', (e) => { if (!elsewhere(e.target, 'button, a')) { e.preventDefault(); getSelection()?.removeAllRanges(); this.fill(); } });
      // Its window made smaller, it is still all in it.
      const fits = (): void => { if (!this.up) return; if (this.fills) this.whole(); else this.put(this.box); };
      addEventListener('resize', fits); this.off.push(() => removeEventListener('resize', fits));
    }
    const size = new ResizeObserver(() => { this.el.classList.toggle('lean', this.el.clientWidth < 440); this.fit(); if (this.beside() !== this.sided) this.near(); });
    size.observe(this.el); size.observe(this.stage);
    this.off.push(() => size.disconnect(), mem.on((rows) => { const now = this.run[this.at]; if (rows.some((r) => r[1] === 'thing' && r[2] === now.id)) { const t = mem.things.get(now.id); if (!t || t.gone) this.close(); else if (rows.some((r) => r[2] === now.id && (r[3].file !== undefined || r[3].thumb !== undefined || r[3].title !== undefined || r[3].kind !== undefined))) this.show(true); } }));
    this.stage.addEventListener('click', (e) => this.pressed(e));
    this.stage.addEventListener('dblclick', (e) => this.twice(e));
    this.stage.addEventListener('dragstart', (e) => { const x = elsewhere(e.target, '[data-thing]'); if (x) pickUp(e, { lines: [], things: [x.dataset.thing!] }); });
    this.stage.addEventListener('go', (e) => host.go((e as CustomEvent<string>).detail, 'beside'));
    this.strip.addEventListener('click', (e) => { const b = elsewhere(e.target, 'button[data-i], button[data-by]'); if (!b || (b as HTMLButtonElement).disabled) return; if (b.dataset.by) this.step(Number(b.dataset.by) as 1 | -1); else this.to(Number(b.dataset.i)); });
  }
  get id(): string { return this.run[this.at].id; }
  get name(): string { return nameOf(this.thing); }
  /** In sight: not put away by its tab. */
  get up(): boolean { return !this.el.hidden; }
  /** It is all of its window, because one made it so. */
  get fills(): boolean { return !!this.small; }
  private get thing(): Thing { return veiled(mem.things.get(this.id)!); }
  /** What it is, for the window it floats in. */
  get seen(): Seen { const t = player.id === this.id && this.el.contains(player.video) ? { t: player.time, still: !player.playing } : {}; return { page: this.page, line: this.run[this.at].line, run: this.run.map((x) => x.id), ...t }; }

  // where it stands ---------------------------------------------------------------------------------------------------

  /** Into a window, beside what was pressed: to its right, else its left, else under or over it; always inside. */
  open(on: HTMLElement): void {
    // First in its window, not last: the page that is last there keeps the room it leaves for the names.
    if (this.floats) on.append(this.el); else on.prepend(this.el);
    if (!this.floats) {
      const all = on.getBoundingClientRect(), o = { left: all.left, top: all.top, width: all.width - this.kept(on), height: all.height }, want = liked(), w = Math.round(clamp(want.w, LEAST.w, Math.max(LEAST.w, o.width * .7))), t = Math.round(clamp(want.h, LEAST.h, Math.max(LEAST.h, o.height * .7))), a = this.from.at, GAP = 12;
      let x = o.width - w - 16, y = 16;
      if (a) {
        const l = a.left - o.left, r = a.right - o.left, top = a.top - o.top, low = a.bottom - o.top;
        if (r + GAP + w <= o.width - 8) { x = r + GAP; y = top; } else if (l - GAP - w >= 8) { x = l - GAP - w; y = top; } else if (low + GAP + t <= o.height - 8) { x = l; y = low + GAP; } else if (top - GAP - t >= 8) { x = l; y = top - GAP - t; } else { x = o.width - w - 12; y = top; }
      }
      this.put({ x, y, w, h: t });
    }
    const a = document.activeElement;
    this.before = a instanceof HTMLElement && a !== document.body ? a : null;
    const write = this.from.write;
    this.show();
    // The keys are its own from the first: Tab goes through it, not through the page under it.
    if (write) this.write(); else if (!this.floats) this.el.focus({ preventScroll: true });
  }
  /** Put away by its tab, as it is; shown again where and as it was. A film in it goes back to its page meanwhile. */
  away(put: boolean): void {
    if (put === !this.up) return;
    if (put) { this.leave(false); if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
    this.el.hidden = put;
    if (!put) { if (this.fills) this.whole(); else this.put(this.box); this.el.focus({ preventScroll: true }); }
    this.told();
  }
  /** All of its window, and back to where and how large it was. Only one's own doing: it never opens so. */
  fill(on = !this.fills): void {
    if (this.floats || on === this.fills) return;
    const was = this.small;
    this.small = on ? this.box : null;
    this.el.classList.toggle('fills', on);
    if (on) this.whole(); else this.put(was!);
    this.head.querySelector('.fillbtn')?.replaceWith(this.filler()); this.told();
  }
  private filler(): HTMLElement { const name = this.fills ? 'Back to small' : 'Fill the window'; return h('button.act.fillbtn', { 'aria-label': name, title: `${name} (or press its head twice)`, onclick: () => this.fill() }, sign(this.fills ? SIGNS.small : SIGNS.large)); }
  private whole(): void { const o = this.el.offsetParent as HTMLElement | null; Object.assign(this.el.style, { left: '0', top: '0', width: `${(o?.clientWidth ?? innerWidth) - this.kept(o)}px`, height: `${o?.clientHeight ?? innerHeight}px` }); }
  private get box(): { x: number; y: number; w: number; h: number } { return { x: this.el.offsetLeft, y: this.el.offsetTop, w: this.el.offsetWidth, h: this.el.offsetHeight }; }
  /** Never out of its window, not even in part; by hand as large as all of it. */
  private put(to: { x: number; y: number; w: number; h: number }): void {
    const o = this.el.offsetParent as HTMLElement | null, W0 = (o?.clientWidth ?? innerWidth) - this.kept(o), H0 = o?.clientHeight ?? innerHeight, w = Math.min(to.w, W0), t = Math.min(to.h, H0);
    Object.assign(this.el.style, { left: `${Math.round(clamp(to.x, 0, Math.max(0, W0 - w)))}px`, top: `${Math.round(clamp(to.y, 0, Math.max(0, H0 - t)))}px`, width: `${Math.round(w)}px`, height: `${Math.round(t)}px` });
  }
  /** The room at the side of its window that is the names' (the strip's), not the page's. */
  private kept(o: Element | null): number { const last = [...o?.querySelectorAll(':scope > .pane') ?? []].at(-1); return last ? parseFloat(getComputedStyle(last).paddingRight) || 0 : 0; }
  /** Taken by its head: it moves in its window; taken out of that, it floats where it is let go. */
  private hold(e: PointerEvent): void {
    if (e.button || this.fills || elsewhere(e.target, 'button, a, .tug')) return;
    const was = this.box, x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    this.head.setPointerCapture(e.pointerId);
    const end = (): void => { this.head.onpointermove = this.head.onpointerup = this.head.onpointercancel = null; this.el.classList.remove('held'); };
    this.head.onpointermove = (m) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      moved = true; this.el.classList.add('held');
      const far = 28, outside_ = m.clientX < -far || m.clientY < -far || m.clientX > innerWidth + far || m.clientY > innerHeight + far;
      if (outside_ && this.host.pop) { end(); this.pop(m.screenX, m.screenY); return; }
      this.put({ ...was, x: was.x + m.clientX - x0, y: was.y + m.clientY - y0 });
    };
    this.head.onpointerup = this.head.onpointercancel = end;
    e.preventDefault();
  }
  /** Out of its window, over the other apps. */
  pop(x = screenX + this.el.getBoundingClientRect().left + 24, y = screenY + this.el.getBoundingClientRect().top + 12): void { const { id, seen } = this; if (!this.host.pop) return; if (player.id === id && this.stage.contains(player.video)) player.stop(); this.close(false); this.host.pop(id, seen, x, y); }

  // what it shows -----------------------------------------------------------------------------------------------------

  /** `again`: the same item, which has changed. */
  private show(again = false): void {
    const { id, line } = this.run[this.at], t = this.thing, web = webOf(t), from = this.from;
    this.from = { page: this.page };
    this.el.setAttribute('aria-label', `Viewer: ${nameOf(t)}`);
    this.el.dataset.thing = id; this.el.dataset.kind = t.kind;
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button.act', { 'aria-label': name, title: name, onclick: does }, sign(d)), src = sourceOf(t), of = t.of && !mem.shut.has(t.id) ? mem.things.get(t.of) : undefined, said = t.kind === 'piece' ? fromOf(t) : [t.by && t.by !== nameOf(t) ? t.by : '', src.site].filter(Boolean).join(' · ');
    this.head.replaceChildren(
      h('div.flyname', null,
        h('h2', { title: nameOf(t) }, ink(nameOf(t))),
        h('p.flyfrom', null,
          said ? (of || web ? h('a.ink', { href: web || undefined, title: of ? `Go to ${nameOf(of)}` : web, onclick: (e: MouseEvent) => { e.preventDefault(); if (of && t.kind === 'piece' && t.spot && this.host.back) this.host.back(`t:${of.id}`, t.spot); else if (of) this.host.go(`t:${of.id}`); else outside(web); } }, said) : ink(said)) : null,
          src.site && this.host.more ? h('button.morefrom', { 'aria-label': `More from ${src.by || src.site}`, title: `More from ${src.by ? `${src.by} on ` : ''}${src.site}, in the Library`, onclick: () => this.host.more!(id) }, sign(SIGNS.onward)) : null,
          h('span.flywhen', { title: new Date(t.made).toLocaleString() }, ink(`added ${ago(t.made)}`)))),
      h('div.flyacts', null, ...webActs(t, 'act'), act('Open as a page', SIGNS.sheet, () => { if (!this.floats) this.close(); this.host.go(`t:${id}`, 'here', line); }),
        this.floats ? null : this.filler(),
        this.floats ? act('Dock', SIGNS.dock, () => this.host.dock?.()) : this.host.pop ? act('Pop out', SIGNS.float, () => this.pop()) : null,
        act('Close', SIGNS.close, () => this.close())));
    if (!again || !this.stage.contains(player.video)) this.stand(t, line, from);
    if (!again) { this.said?.close(); this.said = new Said(id, line, (to) => this.host.go(to, 'here')); this.body.replaceChildren(this.stage, this.said.el); }
    this.near();
    if (!again) this.told();
  }
  /** The item itself, as large as there is room for. */
  private stand(t: Thing, line: string, from: From): void {
    const words = t.kind === 'piece' && !!t.words, pic = words ? null : pictureOf(t, true);
    let fig: HTMLElement;
    if (words || (!pic && t.kind !== 'film')) { fig = draw(t); fig.classList.add('whole'); if (!words && t.about) fig.querySelector('.said p')?.replaceChildren(ink(t.about)); } else {
      fig = h(`figure.thing.large.${t.kind}`, { 'data-thing': t.id, draggable: 'true' }, pic, t.kind === 'sound' ? h('button.play', { 'aria-label': 'Play' }, sign(SIGNS.play)) : null);
      if (t.kind === 'film') filmed(fig, t);
      if (pic instanceof HTMLImageElement) pic.addEventListener('load', () => { if (!t.w && pic.naturalWidth) { fig.dataset.r = String(pic.naturalWidth / pic.naturalHeight); this.fit(); } });
    }
    // What the item says of itself, when its picture is what is shown.
    const about = pic && !['picture', 'film'].includes(t.kind) && t.about ? h('p.flycap', null, ink(t.about)) : null;
    this.stage.replaceChildren(fig, ...(about ? [about] : []));
    this.fit();
    if (t.kind === 'picture' || (t.kind === 'piece' && !t.words)) writeOn(fig, t, { line }, false);
    // A film that plays on the page goes on here, the very same; one that floated or docked goes on from its moment.
    if (t.kind === 'film' && player.id === t.id && !player.away) player.into(fig);
    else if (t.kind === 'film' && from.t !== undefined) { player.play(t.id, { page: /^[lnd]:/.test(this.page) ? this.page : `t:${t.id}`, frame: fig, at: from.t }); if (from.still) player.still(); }
  }
  private fit(): void {
    const fig = this.stage.querySelector<HTMLElement>('figure.large'), t = fig && mem.things.get(fig.dataset.thing!);
    if (!fig || !t) return;
    const cap = this.stage.querySelector<HTMLElement>('.flycap'), r = Number(fig.dataset.r) || ratio(t), w = this.stage.clientWidth - 20, tall = this.stage.clientHeight - 20 - (cap ? Math.min(cap.scrollHeight, 66) + 8 : 0);
    if (w < 20 || tall < 20) return;
    fig.style.width = `${Math.floor(Math.min(w, tall * r))}px`; fig.style.aspectRatio = String(r);
  }
  /** The few before and after, small, the one that is shown marked; and which of how many it is. */
  /** How many of its neighbours are shown on each side: three, fewer where it is narrow, so that the one shown is always among them. */
  private beside(): number { return clamp(Math.floor(((this.el.clientWidth || 520) - 150) / 48 / 2 - .5), 1, NEAR); }
  private sided = NEAR;
  private near(): void {
    const n = this.run.length;
    this.strip.hidden = n < 2;
    if (n < 2) return;
    const side = this.beside(), first = clamp(this.at - side, 0, Math.max(0, n - 2 * side - 1)), some = this.run.slice(first, first + 2 * side + 1);
    this.sided = side;
    this.strip.replaceChildren(
      h('button.flystep', { 'data-by': '-1', 'aria-label': 'Previous', title: 'Previous (Left arrow)', disabled: !this.at }, sign(SIGNS.back)),
      h('div.flynear', null, some.map((x, k) => { const t = veiled(mem.things.get(x.id)!), i = first + k, small = smallOf(t); return h('button', { 'data-i': String(i), class: `flythumb ${t.kind}`, 'aria-current': i === this.at ? 'true' : undefined, 'aria-label': nameOf(t), title: nameOf(t) }, small ? h('img', { src: small, alt: '', draggable: 'false' }) : h('span', null, nameOf(t).slice(0, 14))); })),
      h('button.flystep', { 'data-by': '1', 'aria-label': 'Next', title: 'Next (Right arrow)', disabled: this.at === n - 1 }, sign(SIGNS.next)),
      h('span.flynth', { 'aria-live': 'polite' }, `${this.at + 1} of ${n}`));
  }

  // what is done in it ------------------------------------------------------------------------------------------------

  /** One press: a film or a sound plays, or stands still. A picture is only looked at. */
  private pressed(e: MouseEvent): void {
    const fig = elsewhere(e.target, 'figure[data-thing]'), t = fig && mem.things.get(fig.dataset.thing!);
    if (!fig || !t || e.defaultPrevented || elsewhere(e.target, '.note, a, .morefrom')) return;
    if ((t.kind === 'film' || t.kind === 'sound') && e.detail < 2) player.play(t.id, { page: /^[lnd]:/.test(this.page) ? this.page : `t:${t.id}`, frame: youtubeOf(t) || t.kind === 'sound' ? null : fig });
  }
  /** Two presses: a note is begun, on the spot of a picture that was pressed; of anything else, in the box, and a film stands still for it. */
  private twice(e: MouseEvent): void {
    const fig = elsewhere(e.target, 'figure[data-thing]'), t = fig && mem.things.get(fig.dataset.thing!);
    if (!fig || !t || elsewhere(e.target, '.note')) return;
    e.preventDefault(); getSelection()?.removeAllRanges();
    if (t.kind === 'picture' || (t.kind === 'piece' && !t.words)) { writeOn(fig, t, { line: this.run[this.at].line })?.at(e.clientX, e.clientY); return; }
    if (player.id === t.id && player.playing) player.still();
    this.write();
  }
  /** The pencil in the note box. */
  write(): void { this.said?.focus(); }
  to(i: number): void {
    if (!this.run[i] || i === this.at) return;
    this.leave(true); this.host.relay?.(this.id);
    this.at = i; this.show();
  }
  step(by: 1 | -1): void { this.to(this.at + by); }
  /** A film that plays in it goes back to where it stands on the page; with no such place, it ends. */
  private leave(still: boolean): void {
    if (!player.id || !this.stage.contains(player.video)) return;
    if (still) player.still();
    if (!player.into()) player.stop();
  }
  /** Whether the key was for it. Escape puts the pencil down first; with none in it, it closes. */
  key(e: KeyboardEvent, escape = true): boolean {
    if (!this.up) return false;
    const a = document.activeElement as HTMLElement | null, writes = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)), inside = !!a && this.el.contains(a);
    if (e.key === 'Escape' && escape) { if (writes && inside) { a!.blur(); return true; } if (writes) return false; this.close(); return true; }
    if (writes || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { this.step(e.key === 'ArrowLeft' ? -1 : 1); return true; }
    return false;
  }
  /** `back`: a film in it goes on where it stands on the page. */
  close(back = true): void {
    if (!this.el.isConnected) return;
    if (back) this.leave(false);
    // After the film has gone back: what was written on the item here is on it where it stands on the page.
    if (back && !(player.id === this.id && player.video?.isConnected)) this.host.relay?.(this.id);
    for (const f of this.off) f();
    this.said?.close(); this.said = null;
    const here = this.el.contains(document.activeElement) || document.activeElement === document.body;
    this.el.remove(); this.shut(); this.told();
    if (here && back && this.before?.isConnected) this.before.focus({ preventScroll: true });
  }
}
