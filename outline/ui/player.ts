// Films and sounds, heard one at a time. A film that played by itself (live.ts) goes on as it is, now with its sound, in its
// place on the page; when that goes out of view it stays in view in the corner, with the page's other films in a row under
// it. A line begun while it plays remembers the moment.
import { clamp } from '../core/bits.ts';
import { leaves } from '../core/item.ts';
import type { Thing } from '../core/model.ts';
import { clock, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { again, heardFrom, hush, SHORT, silently, watching } from './live.ts';
import { mem } from './memory.ts';
import { edge, outside } from './shell.ts';
import { nameOf, placeName, smallOf, wholeOf } from './things.ts';

const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/|live\/))([\w-]{11})/;
export const youtubeOf = (t: Thing): string => (t.file ? '' : YT.exec(t.url)?.[1] ?? '');
/** It is from the web, at an address the app can pass it on from. */
const webbed = (t: Thing): boolean => /^https?:/.test(t.src || t.url) && !youtubeOf(t);
/**
 * Where a film is read from. Never its site: the app passes it on from there (`?src`), so the site learns nothing of the page.
 * One that is not kept here yet is read so from its first byte to its last, also when its copy arrives meanwhile: nothing
 * changes under a film that plays.
 */
const readFrom = (t: Thing, web: boolean): string => (web ? `/thing/${t.id}?src` : wholeOf(t));
const STALL = 8000;
const far = (v: HTMLVideoElement): number => (v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0);

class Player {
  video = h('video', { playsInline: true, preload: 'metadata' });
  readonly bar = h('div.passed', { title: '' }, h('i'));
  private box = h('div.screen', null, this.video, this.bar, h('button.hush', { title: 'Mute', 'aria-label': 'Mute', onclick: (e: Event) => { e.stopPropagation(); this.stop(); } }, sign(SIGNS.sound)));
  readonly dock = h('aside.dock', { hidden: true });
  id = ''; page = '';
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
  /** It is read from where it is on the web, passed on by the app; and the other of the two, its copy here or that, was tried already. */
  private web = false; private swapped = false;
  /** It is to play and nothing comes: counted from then. */
  private stall = 0;
  /** That it cannot be played, in words, with what one can do about it. */
  private said: HTMLElement | null = null;
  private saidAt = 0;

  constructor() {
    this.wear(this.video);
    // A press on it where it stands as an item is that item's (press.ts: it selects it and stops it, or begins a note on a spot of it, or two open a viewer); anywhere else it plays or stops. Its bar is its own.
    this.box.addEventListener('click', (e) => { if (!elsewhere(e.target, '.passed') && this.box.closest('figure[data-thing]')) return; e.preventDefault(); e.stopPropagation(); /* The second press of a double press is not another press: it would stop what the first began. */ if (e.detail < 2 && !elsewhere(e.target, '.passed')) this.toggle(); });
    this.bar.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.bar.setPointerCapture(e.pointerId); const to = (m: PointerEvent): void => { const r = this.bar.getBoundingClientRect(); this.seek(clamp((m.clientX - r.left) / r.width, 0, 1) * (this.video.duration || 0)); }; to(e); this.bar.onpointermove = to; this.bar.onpointerup = () => { this.bar.onpointermove = null; }; });
    // Its place on the page went out of view: it comes along.
    this.watch = new IntersectionObserver((all) => { const last = all.at(-1)!; if (last.target === this.frame) this.put(last.isIntersecting); }, { threshold: .25 });
  }
  /** What is heard: one of its own, or the very film that played there by itself. */
  private wear(v: HTMLVideoElement): void {
    this.ends.abort(); this.ends = new AbortController(); this.calm();
    const on = (what: string, does: () => void): void => v.addEventListener(what, does, { signal: this.ends.signal }), tell = (): void => { this.draw(); for (const f of this.hears) f(); };
    for (const what of ['play', 'pause', 'timeupdate', 'loadedmetadata']) on(what, tell);
    on('loadedmetadata', () => this.round()); on('play', hush); on('play', () => { this.goes = true; }); on('pause', () => { if (v.paused && v.isConnected) this.goes = false; });
    this.goes = !v.paused;
    on('ended', () => { const list = this.list(), i = list.findIndex((t) => t.id === this.id); if (list[i + 1]) this.play(list[i + 1].id, { page: this.page }); else if (this.kind === 'film' && this.dock.hidden) this.stop(); });
    on('error', () => this.failed(v, `error ${v.error?.code ?? 0}`));
    // It is to play and gets no further: no error is ever said of that. Eight seconds without a moment passing, and with nothing more of it arriving, is one.
    for (const what of ['play', 'waiting', 'stalled']) on(what, () => this.watched(v));
    for (const what of ['timeupdate', 'pause', 'ended']) on(what, () => this.calm());
    // Once it moves, it can be played: the words that said otherwise go.
    on('timeupdate', () => { if (v.currentTime > this.reached + 2) { this.reached = v.currentTime; this.tries = 0; } if (this.said && !v.paused && v.currentTime > this.saidAt + .3) this.unsay(); });
    Object.assign(v, { muted: false, loop: false, disablePictureInPicture: false, className: '' });
    if (v !== this.video) { v.removeAttribute('aria-hidden'); this.video.replaceWith(v); this.video = v; }
  }
  private calm(): void { clearTimeout(this.stall); this.stall = 0; }
  private watched(v: HTMLVideoElement): void {
    if (this.stall || !this.id) return;
    const had = far(v), at = v.currentTime;
    this.stall = window.setTimeout(() => {
      this.stall = 0;
      if (!this.goes || this.video !== v || v.paused || v.ended || v.currentTime !== at) return;
      // A slow line is not a broken one: while more of it arrives, it is waited for.
      if (far(v) > had + .5) this.watched(v); else this.failed(v, 'stall');
    }, STALL);
  }
  /**
   * It did not come through, or stands still. First the other source is tried, once: its site instead of a copy here that may
   * not be all of it, or the copy that has arrived meanwhile. Then the same is asked for anew, three times. Then it says so.
   */
  private failed(v: HTMLVideoElement, why: string): void {
    const t = this.thing;
    if (!t || this.video !== v) return;
    this.calm();
    const at = v.currentTime || this.reached, id = t.id;
    // The app notes which film and how, and measures a copy it keeps against where that is from.
    void fetch(`/api/short?id=${encodeURIComponent(id)}&why=${encodeURIComponent(`${why} ${this.web ? 'passed on' : 'kept'} at ${Math.floor(at)}s ready ${v.readyState} net ${v.networkState}${document.hidden ? ' unseen' : ''}`)}`, { method: 'POST' }).catch(() => {});
    if (!this.swapped && t.file && webbed(t)) {
      this.swapped = true; this.web = !this.web;
      v.src = readFrom(t, this.web); if (at) v.currentTime = at;
      if (this.goes) void v.play().catch(() => {});
      return;
    }
    // One that stands still has been waited for already: asked for anew once, not three times, before it is said.
    if (why === 'stall' && this.tries < 2) this.tries = 2;
    if (this.tries++ < 3) { setTimeout(() => { if (this.id === id && this.video === v) this.revive(); }, 700 * this.tries); return; }
    const to = [t.url, t.src].find((u) => /^https?:/.test(u));
    this.said?.remove();
    this.said = h('p.nofilm', { role: 'alert' }, h('span', null, t.kind === 'sound' ? 'This sound cannot be played.' : 'This film cannot be played.'),
      h('button', { onclick: (e: Event) => { e.stopPropagation(); this.tries = 0; this.swapped = false; this.web = !t.file && webbed(t); v.src = readFrom(t, this.web); this.revive(); } }, 'Try again'),
      to ? h('button', { onclick: (e: Event) => { e.stopPropagation(); outside(to); } }, 'Open in browser') : null);
    this.saidAt = at;
    this.box.append(this.said);
  }
  private unsay(): void { this.said?.remove(); this.said = null; }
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
    const out: Thing[] = [], pages = [this.page];
    for (const p of pages) for (const line of leaves(mem, p)) for (const id of line.things) { const t = mem.things.get(id); if (t && (t.kind === 'film' || t.kind === 'sound') && !out.includes(t)) out.push(t); }
    return out;
  }

  play(id: string, { at, page = this.page, frame = null }: { at?: number; page?: string; frame?: HTMLElement | null } = {}): void {
    const t = mem.things.get(id);
    if (!t) return;
    const of = t.kind === 'piece' ? mem.things.get(t.of) : t, moment = at ?? (t.kind === 'piece' ? t.spot?.t : undefined);
    if (!of) return;
    this.page = page;
    this.here(of, moment, frame);
  }
  private here(t: Thing, at: number | undefined, frame: HTMLElement | null): void {
    if (youtubeOf(t)) { outside(`${t.url}${at ? `${t.url.includes('?') ? '&' : '?'}t=${Math.floor(at)}s` : ''}`); return; }
    if (this.id === t.id && at === undefined) { this.toggle(); return; }
    const place = frame ?? [...document.querySelectorAll<HTMLElement>(`figure[data-thing="${CSS.escape(t.id)}"]`)].find((f) => f.clientWidth > 160 && !f.closest('.dock,.wall,.strip')) ?? null;
    let mute = false;
    if (this.id !== t.id) {
      this.leave();
      const own = heardFrom(place, t.id);
      this.id = t.id; mute = !!own?.mute;
      this.tries = 0; this.reached = 0; again(t.id);
      this.web = !t.file && webbed(t); this.swapped = false;
      this.unsay(); this.box.classList.toggle('mute', mute); this.box.style.aspectRatio = String((t.w || 16) / (t.h || 9));
      if (own) { this.wear(own.video); this.round(); } else { this.video.src = readFrom(t, this.web); this.video.poster = smallOf(t); }
      watching(t.id);
    }
    if (at !== undefined) this.seek(at);
    this.settle(place);
    // Pressed, it plays, whether it has a sound or not; pressed again, it stands still.
    this.start();
  }
  /** Rows are drawn again as the page changes: the film that plays goes back into its place. */
  dress(row: HTMLElement): void {
    if (!this.id || this.away) return;
    const f = row.querySelector<HTMLElement>(`figure[data-thing="${CSS.escape(this.id)}"]`);
    if (f && f !== this.frame && !this.frame?.isConnected && f.clientWidth > 160) this.settle(f);
  }
  /** The film that is heard, as it is (playing or still, at its moment), into another place: the viewer, or, with none given, where it stands on the page. False when there is no such place. */
  into(frame?: HTMLElement | null): boolean {
    if (!this.id || this.away) return false;
    const to = frame ?? [...document.querySelectorAll<HTMLElement>(`figure[data-thing="${CSS.escape(this.id)}"]`)].find((f) => f.clientWidth > 160 && !f.closest('.dock,.wall,.strip,.flyout')) ?? null;
    if (!to) return false;
    this.settle(to);
    return true;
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
    this.unsay();
    v.load(); if (at) v.currentTime = at;
    this.start();
  }
  /** It is to play. Refused, no error is raised and it would stand there as a still picture: that counts as one. */
  private start(): void { const v = this.video; void v.play().catch((e: Error) => { if (e?.name !== 'AbortError' && this.video === v && v.paused) this.failed(v, `play ${e?.name ?? ''}`); }); }
  toggle(): void { if (this.away) return; if (this.video.error || this.said) { this.tries = 0; this.revive(); return; } if (this.video.paused) void this.video.play(); else this.still(); }
  /** Said by the browser only a moment later, when its page may have gone. */
  still(): void { this.goes = false; this.video.pause(); }
  seek(t: number): void { this.video.currentTime = t; }
  step(by: 1 | -1): void { const l = this.list(), i = l.findIndex((t) => t.id === this.id); if (l[i + by]) this.play(l[i + by].id, { page: this.page }); }
  stop(): void { this.unsay(); this.leave(); if (this.frame) this.watch.unobserve(this.frame); this.frame = null; this.box.remove(); this.id = ''; watching(''); this.dock.hidden = true; for (const f of this.hears) f(); }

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

/** What begins to play in this window is told to the edge: one film or sound is heard at a time, in all of the app. */
export function heard(): void { let was = false; player.on(() => { const is = player.playing && !player.away; if (is && !was) edge()?.playing(window); was = is; }); }
