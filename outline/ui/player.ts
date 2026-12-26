// Films and sounds. One plays at a time. It plays in its place on the page; when its place goes out of view it stays in
// view in the corner, with the page's other films in a row under it. A line begun while it plays remembers the moment.
import { clamp } from '../core/bits.ts';
import { leaves } from '../core/item.ts';
import type { Thing } from '../core/model.ts';
import { clock, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { nameOf, placeName, smallOf, wholeOf } from './things.ts';

const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/|live\/))([\w-]{11})/;
export const youtubeOf = (t: Thing): string => (t.file ? '' : YT.exec(t.url)?.[1] ?? '');

class Player {
  readonly video = h('video', { playsInline: true, preload: 'metadata' });
  readonly bar = h('div.bar', { title: '' }, h('i'));
  private box = h('div.screen', null, this.video, this.bar);
  readonly dock = h('aside.dock', { hidden: true });
  id = ''; page = '';
  /** Plays in PiP Player instead, when that is there: told where to, and what is asked of it. */
  outside: ((t: Thing, at: number, list: Thing[], page: string) => Promise<boolean>) | null = null;
  /** What plays there: the same thing, moment by moment. */
  away: { id: string; t: number; playing: boolean } | null = null;
  private watch: IntersectionObserver;
  private frame: HTMLElement | null = null;
  private hears = new Set<() => void>();

  constructor() {
    const v = this.video, tell = (): void => { this.draw(); for (const f of this.hears) f(); };
    for (const e of ['play', 'pause', 'timeupdate', 'loadedmetadata']) v.addEventListener(e, tell);
    v.addEventListener('ended', () => { const list = this.list(), i = list.findIndex((t) => t.id === this.id); if (list[i + 1]) this.play(list[i + 1].id, { page: this.page }); });
    v.addEventListener('error', () => { if (this.id) this.box.dataset.odd = 'It cannot be played here.'; });
    this.box.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!elsewhere(e.target, '.bar')) this.toggle(); });
    this.bar.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.bar.setPointerCapture(e.pointerId); const to = (m: PointerEvent): void => { const r = this.bar.getBoundingClientRect(); this.seek(clamp((m.clientX - r.left) / r.width, 0, 1) * (v.duration || 0)); }; to(e); this.bar.onpointermove = to; this.bar.onpointerup = () => { this.bar.onpointermove = null; }; });
    // Its place on the page went out of view: it comes along.
    this.watch = new IntersectionObserver((all) => { const last = all.at(-1)!; if (last.target === this.frame) this.put(last.isIntersecting); }, { threshold: .25 });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing && this.kind === 'film' && document.pictureInPictureEnabled) void v.requestPictureInPicture().catch(() => {}); });
  }
  on(hear: () => void): () => void { this.hears.add(hear); return () => this.hears.delete(hear); }
  get thing(): Thing | undefined { return mem.things.get(this.id); }
  private get kind(): string { return this.thing?.kind ?? ''; }
  get playing(): boolean { return this.away ? this.away.playing : !!this.id && !this.video.paused; }
  get time(): number { return this.away ? this.away.t : this.video.currentTime; }

  /** The films and sounds of the page it plays from, in the order they stand there. */
  list(): Thing[] {
    const out: Thing[] = [], pages = this.page === 'days' ? [mem.lines.get([...mem.uses.get(`t:${this.id}`) ?? []].at(-1) ?? '')?.page ?? ''] : [this.page];
    for (const p of pages) for (const line of leaves(mem, p)) for (const id of line.things) { const t = mem.things.get(id); if (t && (t.kind === 'film' || t.kind === 'sound') && !out.includes(t)) out.push(t); }
    return out;
  }

  play(id: string, { at, page = this.page, frame = null }: { at?: number; page?: string; frame?: HTMLElement | null } = {}): void {
    const t = mem.things.get(id);
    if (!t) return;
    const of = t.kind === 'piece' ? mem.things.get(t.of) : t, moment = at ?? (t.kind === 'piece' ? t.spot?.t : undefined);
    if (!of) return;
    this.page = page;
    if (this.outside && of.kind === 'film') { void this.outside(of, moment ?? 0, this.films(of), page).then((ok) => { if (!ok) this.here(of, moment, frame); }); return; }
    this.here(of, moment, frame);
  }
  private films(t: Thing): Thing[] { const was = this.id; this.id ||= t.id; const all = this.list().filter((x) => x.kind === 'film'); this.id = was; return all; }
  private here(t: Thing, at: number | undefined, frame: HTMLElement | null): void {
    if (youtubeOf(t)) { window.open(`${t.url}${at ? `${t.url.includes('?') ? '&' : '?'}t=${Math.floor(at)}s` : ''}`, '_blank', 'noopener'); return; }
    const v = this.video;
    if (this.id !== t.id) { this.id = t.id; delete this.box.dataset.odd; v.src = wholeOf(t); v.poster = smallOf(t); this.box.style.aspectRatio = String((t.w || 16) / (t.h || 9)); } else if (at === undefined) { this.toggle(); return; }
    if (at !== undefined) this.seek(at);
    const place = frame ?? [...document.querySelectorAll<HTMLElement>(`figure[data-thing="${CSS.escape(t.id)}"]`)].find((f) => f.clientWidth > 160 && !f.closest('.dock,.wall,.strip')) ?? null;
    this.settle(place);
    void v.play().catch(() => {});
  }
  /** Rows are drawn again as the page changes: the film that plays goes back into its place. */
  dress(row: HTMLElement): void {
    if (!this.id || this.away) return;
    const f = row.querySelector<HTMLElement>(`figure[data-thing="${CSS.escape(this.id)}"]`);
    if (f && f !== this.frame && !this.frame?.isConnected && f.clientWidth > 160) this.settle(f);
  }
  private settle(frame: HTMLElement | null): void {
    if (this.frame) this.watch.unobserve(this.frame);
    this.frame = frame;
    if (frame) this.watch.observe(frame);
    this.put(!!frame);
  }
  /** In its place, or in the corner. A film that is moved goes on playing. */
  private put(inPlace: boolean): void {
    if (!this.id) return;
    const to = inPlace && this.frame?.isConnected ? this.frame : this.dock;
    if (this.box.parentElement !== to) {
      const move = to as HTMLElement & { moveBefore?: (n: Node, b: Node | null) => void }, was = this.playing;
      if (this.box.isConnected && to.isConnected && move.moveBefore) move.moveBefore(this.box, to.firstChild); else { to.prepend(this.box); if (was) void this.video.play().catch(() => {}); }
    }
    this.dock.hidden = to !== this.dock;
    this.draw();
  }
  toggle(): void { if (this.away) return; if (this.video.paused) void this.video.play(); else this.video.pause(); }
  seek(t: number): void { this.video.currentTime = t; }
  step(by: 1 | -1): void { const l = this.list(), i = l.findIndex((t) => t.id === this.id); if (l[i + by]) this.play(l[i + by].id, { page: this.page }); }
  stop(): void { this.video.pause(); if (this.frame) this.watch.unobserve(this.frame); this.frame = null; this.box.remove(); this.id = ''; this.dock.hidden = true; this.video.removeAttribute('src'); this.video.load(); for (const f of this.hears) f(); }

  /** The moment a line begun now would remember: only while a film of its page plays. */
  moment(page: string): { t: number; slug: string } | null {
    const t = mem.things.get(this.away?.id ?? this.id);
    return this.playing && t?.kind === 'film' && [...mem.uses.get(`t:${t.id}`) ?? []].some((n) => mem.lines.get(n)?.page === page) || (this.playing && t && page === `t:${t.id}`) ? { t: Math.floor(this.time), slug: t!.id } : null;
  }

  private draw(): void {
    const v = this.video, t = this.thing;
    (this.bar.firstElementChild as HTMLElement).style.width = `${v.duration ? v.currentTime / v.duration * 100 : 0}%`;
    this.box.dataset.time = `${clock(v.currentTime)}${v.duration ? ` / ${clock(v.duration)}` : ''}`;
    this.box.classList.toggle('still', v.paused);
    if (this.dock.hidden || !t) return;
    const list = this.list(), key = `${this.id} ${list.map((x) => `${x.id}${x.thumb}`).join()} ${v.paused}`;
    if (this.dock.dataset.key === key) return;
    this.dock.dataset.key = key;
    this.dock.querySelector('.foot')?.remove();
    this.dock.append(h('div.foot', null,
      h('div.name', null, h('button', { onclick: () => this.back(), title: 'Go to where it is' }, ink(nameOf(t))), h('button.quiet', { onclick: () => this.stop(), 'aria-label': 'Stop' }, sign(SIGNS.close))),
      list.length > 1 ? h('div.queue', null, list.map((x) => h('button', { class: x.id === this.id ? 'now' : undefined, title: nameOf(x), onclick: () => this.play(x.id, { page: this.page }) }, smallOf(x) ? h('img', { src: smallOf(x), alt: nameOf(x) }) : nameOf(x).slice(0, 12)))) : null));
  }
  private back(): void { this.frame?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  title(): string { return placeName(this.page); }
}
export const player = new Player();
