// What moves, moves by itself: a film in sight plays without its sound, round and round. Pressed, it is heard (player.ts):
// that very film goes on, from where it is. Out of sight it rests, and in sight again it goes on from there, on whatever
// page that is. Pictures that move do so by themselves; here they are only told to stand still, for one who wants that.
import { h, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { shell } from './shell.ts';

/** A film that is kept here: whose it is, where it is read from, and of how many points a picture of it is. */
export interface Clip { id: string; src: string; size: number }
/** Where one is shown. The film lies over its still picture there; or, among words, it is all there is (`alone`). */
interface Show { clip: Clip; el: HTMLElement; alone: boolean; video: HTMLVideoElement | null; seen: boolean; /** It stands in what one reads, and was pressed. */ heard: boolean; late: number; /** How many pictures of it there were by now, and how many of these were left out. */ drawn: [number, number] }

/** So many at once, and so many points in all of them, are no trouble to most computers. Of more, those nearest to the pointer play. */
const MOST = 24, POINTS = 36e6;
/** One no longer than this goes round and round also when it is heard; what is longer comes to an end. */
export const SHORT = 60;
const NEAR = '160px', root = document.documentElement, shows = new WeakMap<Element, Show>(), sight = new Set<Show>(), worn = new Set<Show>(), were = new Map<string, number>(), odd = new Set<string>(), failed = new Map<string, number>(), ends = new WeakMap<HTMLVideoElement, AbortController>();
let hidden = document.hidden, watched = '', turning = 0, moved = 0, crowded = false, x = innerWidth / 2, y = innerHeight / 2;
/** How many points this computer can keep up with, as far as one knows. */
let room = POINTS, since = 0, beat = 0, behind = 0;

const eye = new IntersectionObserver((all) => {
  for (const { target, isIntersecting } of all) { const s = shows.get(target); if (!s) continue; s.seen = isIntersecting; if (isIntersecting) sight.add(s); else if (sight.delete(s) && !(s.heard && !s.video?.paused)) { unheard(s); rest(s); } }
  soon();
}, { rootMargin: NEAR, scrollMargin: NEAR } as IntersectionObserverInit);

/** This film is shown here now, and plays whenever it is in sight. */
export function moving<E extends HTMLElement>(el: E, clip: Clip): E {
  shows.set(el, { clip, el, alone: el instanceof HTMLVideoElement, video: null, seen: false, heard: false, late: 0, drawn: [0, 0] });
  eye.observe(el);
  return el;
}
/** One that is watched does not also play by itself, wherever else it stands. */
export function watching(id: string): void { if (id === watched) return; watched = id; soon(); }
/** What plays here by itself, to be heard: it goes on as it is, and is another's from now on. `mute`: it has no sound, as far as one knows by now. */
export function heardFrom(el: HTMLElement | null, id: string): { video: HTMLVideoElement; mute: boolean } | null {
  const s = el && shows.get(el), v = s?.video;
  if (!s || !v || s.alone || s.clip.id !== id || v.readyState < 2) return null;
  s.video = null; worn.delete(s); s.el.classList.remove('lives');
  ends.get(v)?.abort();
  return { video: v, mute: mute(v) };
}
/** One that was given up is pressed: it is tried afresh. */
export function again(id: string): void { odd.delete(id); failed.delete(id); }
/** It was heard enough: without its sound it goes on where it was, if one still sees it there. */
export function silently(v: HTMLVideoElement, id: string, el: HTMLElement | null): void {
  const s = el?.isConnected ? shows.get(el) : undefined;
  were.set(id, v.currentTime);
  if (!s?.seen || s.video || hidden || root.hasAttribute('data-calm')) { empty(v); return; }
  wear(s, v);
  soon();
}

/** One that stands in what one reads is pressed: it is heard where it is, and has the browser's own buttons from then on. Without a sound there is nothing to hear: it stands still. */
export function aloud(v: HTMLVideoElement): void {
  const s = shows.get(v);
  if (!s || s.heard) return;
  const moves = !!s.video && !v.paused;
  hush();
  s.heard = true; go(s);
  Object.assign(v, { controls: true, muted: false, loop: !(v.duration >= SHORT), disablePictureInPicture: false });
  if (moves && mute(v)) v.pause();
}
/** None of them is heard any more, as something else is: it goes on without its sound. */
export function hush(): void { for (const s of worn) if (s.heard) unheard(s); soon(); }
function unheard(s: Show): void { if (!s.heard) return; s.heard = false; if (s.video) Object.assign(s.video, { controls: false, muted: true, loop: true, disablePictureInPicture: true }); }

const sounds = (v: HTMLVideoElement): boolean => { const of = v as unknown as { webkitAudioDecodedByteCount?: number; mozHasAudio?: boolean; audioTracks?: { length: number } }; return !!(of.webkitAudioDecodedByteCount || of.mozHasAudio || of.audioTracks?.length); };
/** For more than a second it played, and there was none. */
const mute = (v: HTMLVideoElement): boolean => !sounds(v) && v.played.length > 0 && v.played.end(v.played.length - 1) - v.played.start(0) > 1;
const empty = (v: HTMLVideoElement): void => { v.pause(); v.removeAttribute('src'); v.load(); };
/** A film is put in its place, over the still picture and under the signs, without a sound. */
function wear(s: Show, v: HTMLVideoElement): void {
  const { el, clip } = s, end = new AbortController(), on = (what: string, does: () => void): void => v.addEventListener(what, does, { signal: end.signal });
  ends.get(v)?.abort(); ends.set(v, end);
  s.video = v; s.drawn = [0, 0]; worn.add(s);
  Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', disablePictureInPicture: true });
  if (!s.alone) { v.className = 'runs'; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true'); const pic = el.querySelector(':scope > img'); if (pic) pic.after(v); else el.prepend(v); }
  on('playing', () => el.classList.add('lives'));
  for (const what of ['pause', 'emptied']) on(what, () => el.classList.remove('lives'));
  on('timeupdate', () => { if (v.currentTime > .3 && sounds(v)) loud(el); });
  // It may only not have come through: it is tried again, and left alone when that does not help.
  on('error', () => { const n = (failed.get(clip.id) ?? 0) + 1; failed.set(clip.id, n); drop(s); if (n > 3) { odd.add(clip.id); el.closest('.clip')?.classList.add('odd'); } else { odd.add(clip.id); setTimeout(() => { odd.delete(clip.id); soon(); }, 1000 * n); } });
  if (!v.paused) el.classList.add('lives');
  if (sounds(v)) loud(el);
}
/** That it has a sound is said beside how long it is. */
function loud(el: HTMLElement): void { const at = (el instanceof HTMLVideoElement ? el.parentElement : el)?.querySelector(':scope > .time'); if (!at || at.classList.contains('loud')) return; at.classList.add('loud'); at.prepend(sign(SIGNS.quiet)); }

function go(s: Show): void {
  clearTimeout(s.late); s.late = 0;
  if (!s.video) {
    // Its row was drawn anew: the film that stood in it goes on.
    const old = s.alone ? undefined : [...worn].find((o) => !o.alone && o.clip.id === s.clip.id && !o.el.isConnected), at = were.get(s.clip.id);
    if (old) { clearTimeout(old.late); wear(s, old.video!); old.video = null; worn.delete(old); } else { wear(s, s.alone ? s.el as HTMLVideoElement : h('video')); s.video!.src = s.clip.src; if (at) s.video!.currentTime = at; }
  }
  if (s.video!.paused) void s.video!.play().catch(() => {});
}
/** With no still picture of its own, the moment it is at is what one sees of it. */
function first(s: Show): void { const v = s.el as HTMLVideoElement; wear(s, v); v.preload = 'metadata'; v.src = s.clip.src; v.currentTime = were.get(s.clip.id) || .1; }
/** It waits a moment for one to come back to it, and is let go of then. */
function rest(s: Show): void {
  if (!s.video) return;
  s.video.pause();
  if (s.seen && bare(s)) return;
  s.late ||= window.setTimeout(() => drop(s), 5000);
}
function drop(s: Show): void {
  const v = s.video;
  s.late = 0;
  if (!v) return;
  s.video = null; worn.delete(s);
  if (v.currentTime) were.set(s.clip.id, v.currentTime);
  ends.get(v)?.abort(); empty(v); s.el.classList.remove('lives');
  if (!s.alone) v.remove();
}

const bare = (s: Show): boolean => s.alone && !(s.el as HTMLVideoElement).poster;

const soon = (): void => { turning ||= window.setTimeout(turn, 60); };
/** Who plays now. */
function turn(): void {
  turning = 0;
  if (hidden) for (const s of worn) unheard(s);
  const all = hidden ? [] : [...sight].filter((s) => s.el.isConnected && !odd.has(s.clip.id) && !s.heard), can = root.hasAttribute('data-calm') ? [] : all.filter((s) => s.clip.id !== watched);
  if (room < POINTS && performance.now() - since > 300e3) room = POINTS;
  let on = can, points = can.reduce((n, s) => n + s.clip.size, 0);
  crowded = can.length > MOST || points > room;
  if (crowded) {
    const far = new Map(can.map((s) => { const r = s.el.getBoundingClientRect(); return [s, Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y)]; }));
    points = 0;
    on = can.sort((a, b) => far.get(a)! - far.get(b)!).slice(0, MOST).filter((s, i) => (points += s.clip.size) < room || !i);
  }
  for (const s of on) go(s);
  for (const s of worn) if (!on.includes(s) && !s.heard) rest(s);
  for (const s of all) if (!s.video && bare(s)) first(s);
  if (on.length < 2) { clearInterval(beat); beat = 0; } else beat ||= window.setInterval(keeps, 2000);
}
/** Whether they are drawn as they should be. Where many pictures of them are left out, it is too much for this computer: fewer play, for some minutes. */
function keeps(): void {
  let all = 0, lost = 0, points = 0;
  for (const s of worn) {
    const { video: v, drawn: [a, b] } = s, q = v && !v.paused && v.getVideoPlaybackQuality();
    if (!q) continue;
    all += Math.max(0, q.totalVideoFrames - a); lost += Math.max(0, q.droppedVideoFrames - b); points += s.clip.size;
    s.drawn = [q.totalVideoFrames, q.droppedVideoFrames];
  }
  behind = all > 30 && lost > all * .3 ? behind + 1 : 0;
  if (behind > 1) { behind = 0; room = Math.max(4e6, points * .6); since = performance.now(); turn(); }
}
document.addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; if (crowded && !moved) moved = window.setTimeout(() => { moved = 0; turn(); }, 250); }, { passive: true });

// Nobody sees a window that is put away, though its page does not know that of itself.
document.addEventListener('visibilitychange', () => { hidden = document.hidden; soon(); });
shell?.on('seen', (v) => { hidden = !v; soon(); });

/** Of a picture in what one reads there is no small copy that stands still: it is drawn as it begins, for as long as it is to do so. */
export function calmed(img: HTMLImageElement): void {
  const own = img.dataset.goes;
  if (!root.hasAttribute('data-calm')) { if (own) { img.setAttribute('src', own); img.dataset.goes = ''; } return; }
  if (own || !img.complete || !img.naturalWidth) return;
  const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext('2d')!.drawImage(img, 0, 0);
  img.dataset.goes = img.getAttribute('src')!; img.setAttribute('src', c.toDataURL('image/webp', .9));
}

/** The address of a picture that may move, for it to move or to stand still. */
export const standing = (src: string, still = mem.own.still): string => { const bare = src.replace(/[?&]still$/, ''); return still ? `${bare}${bare.includes('?') ? '&' : '?'}still` : bare; };
// One wants it all to stand still, or is only seeing how that would be.
new MutationObserver(() => {
  for (const img of document.querySelectorAll('img[data-moves]')) img.setAttribute('src', standing(img.getAttribute('src')!, root.hasAttribute('data-calm')));
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-goes]')) calmed(img);
  turn();
}).observe(root, { attributeFilter: ['data-calm'] });
