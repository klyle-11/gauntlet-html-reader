// The small things everything else stands on: names, places in an order, times that can be compared between apps, days.
// Used by the core and by the page alike, so nothing here knows of files or of a browser.

const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyz';

/** A new name for a line, a thing or a library. Ten letters and digits, which every app that shares the folder accepts. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let id = '';
  for (const b of bytes) id += LETTERS[b % 36];
  return id;
}

/** The same name every time for the same words: for what two computers may each make out of one file. */
export function idOf(words: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < words.length; i++) { const c = words.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(10, '0').slice(-10);
}

/**
 * A place strictly between two others, as text that sorts so (null: before the first, after the last). The hub and the
 * first Outline work it out the same way, so a line put between two others lands there in all three.
 */
export function between(a: string | null, b: string | null): string {
  const low = a ?? '';
  let out = '';
  for (let i = 0; i < 400; i++) {
    const from = i < low.length ? LETTERS.indexOf(low[i]) : 0;
    const to = b === null ? 36 : i < b.length ? LETTERS.indexOf(b[i]) : 0;
    if (to - from > 1) return out + LETTERS[(from + to) >> 1];
    out += LETTERS[from];
    if (to - from === 1) b = null;   // from here on, anything after a's rest comes before b
  }
  return out + 'i';
}

/** `n` places in order, strictly between two others, spread out so that later ones stay short. */
export function spread(a: string | null, b: string | null, n: number): string[] {
  if (n <= 0) return [];
  const mid = between(a, b), left = (n - 1) >> 1;
  return [...spread(a, mid, left), mid, ...spread(mid, b, n - 1 - left)];
}

/**
 * Times as text that sorts in the order things happened: 16 digits of milliseconds, 4 of a counter, then who wrote it.
 * The later one wins wherever two apps changed the same thing. The hub stamps its notes the same way.
 */
export class Clock {
  readonly who: string;
  private last = 0;
  private count = 0;
  constructor(who: string) { this.who = who; }

  stamp(now = Date.now()): string {
    if (now > this.last) { this.last = now; this.count = 0; } else if (++this.count > 9999) { this.last++; this.count = 0; }
    return `${String(this.last).padStart(16, '0')}-${String(this.count).padStart(4, '0')}-${this.who}`;
  }

  /** Another app's stamp was seen: ours go on from there, even if this computer's clock is behind. */
  saw(stamp: string): void {
    const ms = Number(stamp.slice(0, 16)), n = Number(stamp.slice(17, 21));
    if (ms > this.last) { this.last = ms; this.count = n; } else if (ms === this.last && n > this.count) this.count = n;
  }
}

const STAMP = /^\d{16}-\d{4}-[A-Za-z0-9_-]{1,40}$/;
/** The time in one without who it is from: what was taken over from another app has the same. */
export const since = (stamp: string): string => stamp.slice(0, 21);
/** The next time after it, by `who`: as little later as can be, so that whatever else was changed since still wins. */
export function after(stamp: string, who: string): string { const n = Number(stamp.slice(17, 21)) + 1; return n > 9999 ? `${String(stampTime(stamp) + 1).padStart(16, '0')}-0000-${who}` : `${stamp.slice(0, 17)}${String(n).padStart(4, '0')}-${who}`; }
export const isStamp = (s: unknown): s is string => typeof s === 'string' && STAMP.test(s);
/** Whose change that was. */
export const byWhom = (stamp: string): string => stamp.slice(22);
/** Of marks, the latest of each writer: all that one wrote until then is in the earlier ones as well. */
export function newest(marks: string[]): string[] { const top = new Map<string, string>(); for (const st of marks) if (!((top.get(byWhom(st)) ?? '') >= st)) top.set(byWhom(st), st); return [...top.values()].sort(); }
/**
 * How far ahead of now a stamp may be and still count at once: a computer whose clock is fast, or set for another part of
 * the world, is heard all the same, and what is changed after it goes on from its time. One from further ahead would win
 * over every later change for as long as that; it waits until its time has come.
 */
export const AHEAD = 86_400_000;
export const isEarly = (s: string, now = Date.now()): boolean => stampTime(s) > now + AHEAD;
export const stampTime = (s: string): number => Number(s.slice(0, 16));

// days ------------------------------------------------------------------------------------------------------------

const two = (n: number): string => (n < 10 ? `0${n}` : String(n));
export const dayOf = (at: number | Date): string => {
  const d = typeof at === 'number' ? new Date(at) : at;
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const halves = new Map<number, [until: number, day: string, next: string]>();
/** The same for very many moments: half a day holds one midnight at the most, so each half is worked out once. Which day that was stays as it was found, also when one travels. */
export function dayAt(at: number): string {
  const n = Math.floor(at / 432e5); let half = halves.get(n);
  if (!half) { const a = dayOf(n * 432e5), b = dayOf(n * 432e5 + 432e5 - 1), [y, m, d] = b.split('-').map(Number); halves.set(n, half = [a === b ? Infinity : new Date(y, m - 1, d).getTime(), a, b]); }
  return at < half[0] ? half[1] : half[2];
}
let day = '2000-01-01';                               // the last one that was one: lines come a day at a time
export const isDay = (s: string): boolean => s === day || (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && dayOf(dateOf(s)) === s && ((day = s), true));
/** Noon, so that a clock change never moves it to another day. */
export const dateOf = (day: string): Date => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (day: string, n: number): string => { const d = dateOf(day); d.setDate(d.getDate() + n); return dayOf(d); };
export const daysApart = (a: string, b: string): number => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000);

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Friday 25 December", with the year when it isn't this one. */
export function dayName(day: string, today = dayOf(Date.now())): string {
  const d = dateOf(day), year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.getFullYear()}`;
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** How long ago, the way one would say it. */
/** How far off a day is, to be said beside its date: so never by a date. */
export function howFar(day: string, today = dayOf(Date.now())): string {
  const n = daysApart(day, today), k = Math.abs(n), months = Math.round(k / 30.44);
  if (k < 2) return k ? (n > 0 ? 'yesterday' : 'tomorrow') : 'today';
  const [many, one] = k < 14 ? [k, 'day'] : k < 60 ? [Math.round(k / 7), 'week'] : months < 24 && months !== 12 ? [months, 'month'] : [Math.round(k / 365.25), 'year'], said = many === 1 ? `a ${one}` : `${many} ${one}s`;
  return n > 0 ? `${said} ago` : `in ${said}`;
}
export function ago(at: number, now = Date.now()): string {
  const apart = daysApart(dayOf(at), dayOf(now));
  if (apart <= 0) return 'today';
  if (apart === 1) return 'yesterday';
  if (apart < 7) return WEEKDAYS[new Date(at).getDay()];
  if (apart < 14) return 'last week';
  if (apart < 60) return `${Math.round(apart / 7)} weeks ago`;
  const d = new Date(at), same = d.getFullYear() === new Date(now).getFullYear();
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${same ? '' : ` ${d.getFullYear()}`}`;
}

// pages -----------------------------------------------------------------------------------------------------------

/** Every line is on one page, named for what the page is: d:<day>, l:<library>, o:<library> what is said about it, t:<thing>, or the edge of the screen. */
export const EDGE = 'edge';
export const isPage = (p: unknown): boolean =>
  typeof p === 'string' && (p === EDGE || (p.startsWith('d:') && isDay(p.slice(2))) || /^[lot]:[A-Za-z0-9_-]{8,40}$/.test(p));

export const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
export const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
export const cut = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/** How much of two lines is the same, 0 to 1, by the pairs of letters in them. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const pairs = (s: string): Map<string, number> => { const m = new Map<string, number>(), t = s.toLowerCase(); for (let i = 0; i < t.length - 1; i++) { const p = t.slice(i, i + 2); m.set(p, (m.get(p) ?? 0) + 1); } return m; };
  const x = pairs(a), y = pairs(b);
  let both = 0;
  for (const [p, n] of x) both += Math.min(n, y.get(p) ?? 0);
  return 2 * both / (Math.max(1, a.length - 1) + Math.max(1, b.length - 1));
}
/** Two lines still say the same thing: one is the other with something mended or added, not something else in its place. */
export function alike(a: string, b: string): boolean {
  // A picture that was given a caption since is still that picture.
  return a === b || (!a || !b ? !a : likeness(a, b) >= .55);
}

// documents of the hub ---------------------------------------------------------------------------------------------

/** The name of a heading, that no other in the document has. The hub makes the same: what is written under one here lands under it there. */
export function slugify(text: string, used: Set<string>): string {
  const s = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  let out = s, n = 2;
  while (used.has(out)) out = `${s}-${n++}`;
  used.add(out);
  return out;
}
/** The address of a document, by where it is in the hub's folder, and of a heading in it; and the same read back. */
export const hubTo = (path: string, slug = ''): string => `hub:${path.replace(/[%#?]/g, encodeURIComponent)}${slug && `#${slug}`}`;
export function hubAt(address: string): { path: string; slug: string } | null {
  const m = /^hub:([^#]*)(?:#(.*))?$/s.exec(address);
  // In the words of a line an address has no spaces and brackets of its own.
  return m && { path: m[1].replace(/%(?:25|23|3f|20|28|29|5c)/gi, decodeURIComponent), slug: m[2] ?? '' };
}
/** A note of the hub's, by the name it has there: the passage it is on is a thing here, under this one. */
export const hubNote = (name: string): string => idOf(`note ${name}`);

/** An outline's own hue, 0 to 359, from its name's letters unless a colour was chosen. The same on every device, and for the apps that offer it. */
export function hueOf({ id, tint }: { id: string; tint: string }): number {
  let n = 7;
  if (!tint) { for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0; return (n * 47) % 360; }
  // As the eye sees it (OKLab): light as it is, then how red or green, and how yellow or blue.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return Math.round(Math.atan2(.0259040371 * l + .7827717662 * m - .808675766 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s) * 180 / Math.PI + 360) % 360;
}

/**
 * What is kept with no outline chosen is called so, wherever a person reads it. It is no outline: such lines stand on the
 * day they came (d:<day>), as they always did. `isLater`: the names another app may send it by ("Saved for later",
 * "saved-for-later"), which never make an outline called so.
 */
export const LATER = 'Saved for later';
export const isLater = (name: unknown): boolean => typeof name === 'string' && /^saved[ -]for[ -]later$/i.test(name.trim().replace(/\s+/g, ' '));
