// Films and sounds, heard one at a time. A film that played by itself (live.ts) goes on as it is, now with its sound, in its
// place on the page; when that goes out of view it stays in view in the corner, with the page's other films in a row under
// it. A line begun while it plays remembers the moment.
import { clamp } from '../core/bits.ts';
import { leaves } from '../core/item.ts';
import type { Thing } from '../core/model.ts';
import { clock, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { again, heardFrom, hush, SHORT, silently, watching } from './live.ts';
import { mem } from './memory.ts';
import { nameOf, placeName, smallOf, wholeOf } from './things.ts';

const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/|live\/))([\w-]{11})/;
export const youtubeOf = (t: Thing): string => (t.file ? '' : YT.exec(t.url)?.[1] ?? '');

class Player {
  video = h('video', { playsInline: true, preload: 'metadata' });
  readonly bar = h('div.passed', { title: '' }, h('i'));
  private box = h('div.screen', null, this.video, this.bar, h('button.hush', { title: 'Without its sound', 'aria-label': 'Without its sound', onclick: (e: Event) => { e.stopPropagation(); this.stop(); } }, sign(SIGNS.sound)));
  readonly dock = h('aside.dock', { hidden: true });
  id = ''; page = '';
  /** Plays in PiP Player instead, when that is there: told where to, and what is asked of it. */
  outside: ((t: Thing, at: number, list: Thing[], page: string) => Promise<boolean>) | null = null;
  /** What plays there: the same thing, moment by moment. */
  away: { id: string; t: number; playing: boolean } | null = null;
  private watch: IntersectionObserver;
  private frame: HTMLElement | null = null;
  private hears = new Set<() => void>();
  private ends = new AbortController();
  /** It is to play. One that is taken out of the window with its page is paused for that by the browser, and goes on where it is put next. */
  private goes = false;
  /** How often it was asked for anew without getting on, and how far it had come. */
  private tries = 0; private reached = 0;

  constructor() {
    this.wear(this.video);
    this.box.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!elsewhere(e.target, '.passed')) this.toggle(); });
    this.bar.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.bar.setPointerCapture(e.pointerId); const to = (m: PointerEvent): void => { const r = this.bar.getBoundingClientRect(); this.seek(clamp((m.clientX - r.left) / r.width, 0, 1) * (this.video.duration || 0)); }; to(e); this.bar.onpointermove = to; this.bar.onpointerup = () => { this.bar.onpointermove = null; }; });
    // Its place on the page went out of view: it comes along.
    this.watch = new IntersectionObserver((all) => { const last = all.at(-1)!; if (last.target === this.frame) this.put(last.isIntersecting); }, { threshold: .25 });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing && this.kind === 'film' && document.pictureInPictureEnabled) void this.video.requestPictureInPicture().catch(() => {}); });
  }
  /** What is heard: one of its own, or the very film that played there by itself. */
  private wear(v: HTMLVideoElement): void {
    this.ends.abort(); this.ends = new AbortController();
    const on = (what: string, does: () => void): void => v.addEventListener(what, does, { signal: this.ends.signal }), tell = (): void => { this.draw(); for (const f of this.hears) f(); };
    for (const what of ['play', 'pause', 'timeupdate', 'loadedmetadata']) on(what, tell);
    on('loadedmetadata', () => this.round()); on('play', hush); on('play', () => { this.goes = true; }); on('pause', () => { if (v.paused && v.isConnected) this.goes = false; });
    this.goes = !v.paused;
    on('ended', () => { const list = this.list(), i = list.findIndex((t) => t.id === this.id); if (list[i + 1]) this.play(list[i + 1].id, { page: this.page }); else if (this.kind === 'film' && this.dock.hidden) this.stop(); });
    on('error', () => { if (!this.id) return; if (this.tries++ < 3) { const id = this.id; setTimeout(() => { if (this.id === id && this.video === v) this.revive(); }, 700 * this.tries); } else this.box.dataset.odd = 'It cannot be played. Press to try again.'; });
    on('timeupdate', () => { if (v.currentTime > this.reached + 2) { this.reached = v.currentTime; this.tries = 0; } });
    Object.assign(v, { muted: false, loop: false, disablePictureInPicture: false, className: '' });
    if (v !== this.video) { v.removeAttribute('aria-hidden'); this.video.replaceWith(v); this.video = v; }
  }
  private round(): void { const v = this.video; v.loop = this.kind === 'film' && v.duration < SHORT; if (v.videoWidth) this.box.style.aspectRatio = String(v.videoWidth / v.videoHeight); }
  /** It is no longer the one that is heard: a film goes on without its sound where it stands. */
  private leave(): void {
    const v = this.video, { id, kind, frame } = this;
    this.wear(h('video', { playsInline: true, preload: 'metadata' }));
    if (id && kind === 'film') silently(v, id, frame); else { v.pause(); v.removeAttribute('src'); v.load(); }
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
    if (this.id === t.id && at === undefined) { this.toggle(); return; }
    const place = frame ?? [...document.querySelectorAll<HTMLElement>(`figure[data-thing="${CSS.escape(t.id)}"]`)].find((f) => f.clientWidth > 160 && !f.closest('.dock,.wall,.strip')) ?? null;
    let mute = false;
    if (this.id !== t.id) {
      this.leave();
      const own = heardFrom(place, t.id);
      this.id = t.id; mute = !!own?.mute;
      this.tries = 0; this.reached = 0; again(t.id);
      delete this.box.dataset.odd; this.box.classList.toggle('mute', mute); this.box.style.aspectRatio = String((t.w || 16) / (t.h || 9));
      if (own) { this.wear(own.video); this.round(); } else { this.video.src = wholeOf(t); this.video.poster = smallOf(t); }
      watching(t.id);
    }
    if (at !== undefined) this.seek(at);
    this.settle(place);
    // Pressed, it plays, whether it has a sound or not; pressed again, it stands still.
    void this.video.play().catch(() => {});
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
      const move = to as HTMLElement & { moveBefore?: (n: Node, b: Node | null) => void }, goes = this.goes;
      if (this.box.isConnected && to.isConnected && move.moveBefore) move.moveBefore(this.box, to.firstChild); else { to.prepend(this.box); if (goes) void this.video.play().catch(() => {}); }
    }
    this.dock.hidden = to !== this.dock;
    this.draw();
  }
  /** What did not come through is asked for anew, and goes on from where it was. */
  private revive(): void {
    const v = this.video, at = v.currentTime || this.reached;
    delete this.box.dataset.odd;
    v.load(); if (at) v.currentTime = at;
    void v.play().catch(() => {});
  }
  toggle(): void { if (this.away) return; if (this.video.error) { this.tries = 0; this.revive(); return; } if (this.video.paused) void this.video.play(); else this.still(); }
  /** Said by the browser only a moment later, when its page may have gone. */
  private still(): void { this.goes = false; this.video.pause(); }
  seek(t: number): void { this.video.currentTime = t; }
  step(by: 1 | -1): void { const l = this.list(), i = l.findIndex((t) => t.id === this.id); if (l[i + by]) this.play(l[i + by].id, { page: this.page }); }
  stop(): void { this.leave(); if (this.frame) this.watch.unobserve(this.frame); this.frame = null; this.box.remove(); this.id = ''; watching(''); this.dock.hidden = true; for (const f of this.hears) f(); }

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
    this.dock.querySelector('.below')?.remove();
    this.dock.append(h('div.below', null,
      h('div.name', null, h('button', { onclick: () => this.back(), title: 'Go to where it is' }, ink(nameOf(t))), h('button.quiet', { onclick: () => this.stop(), 'aria-label': 'Stop' }, sign(SIGNS.close))),
      list.length > 1 ? h('div.queue', null, list.map((x) => h('button', { class: x.id === this.id ? 'now' : undefined, title: nameOf(x), onclick: () => this.play(x.id, { page: this.page }) }, smallOf(x) ? h('img', { src: smallOf(x), alt: nameOf(x) }) : nameOf(x).slice(0, 12)))) : null));
  }
  private back(): void { this.frame?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  title(): string { return placeName(this.page); }
}
export const player = new Player();
