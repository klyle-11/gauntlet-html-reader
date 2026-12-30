// On which days each outline was worked on. The model knows only when each field was changed last, so that a line edited
// on Monday and again on Tuesday is known as Tuesday's. Here every day is kept: for each outline, the set of days on which
// its lines' words, things, order or look, or its own name, were changed. Not folding, and not what is only a window's.
//
// It is made from the changes as they are taken in, whoever made them: every change says when it was made, so every
// computer that reads the same logs comes to the same days, and what two of them know is put together as a union. A day
// is kept once for an outline, however much was done on it.
import { dayAt, isDay, stampTime } from './bits.ts';
import type { Kind, Model } from './model.ts';

/** The fields whose change is work on an outline. */
const COUNTS: Record<Kind, Set<string>> = { line: new Set(['page', 'up', 'pos', 'look', 'words', 'things', 'done', 'gone', 'at', 'same']), place: new Set(['name']), thing: new Set() };
/** Whether a change says anything that counts. */
export const counts = (kind: Kind, fields: object): boolean => { for (const k in fields) if (COUNTS[kind].has(k)) return true; return false; };
/** The outline a page belongs to: its lines, or what is said about it. '' for a day, an item, the edge. */
const outlineOf = (page: string): string => (/^[lo]:/.test(page) ? page.slice(2) : '');

/** Outlines, each with its days as one text, the days in order with a space between: as it is kept and sent. */
export type Days = Record<string, string>;
/** One day: the outlines that were made on it, and those that were changed on it and made on another. */
export interface Day { day: string; created: string[]; edited: string[] }

export class Active {
  private by = new Map<string, Set<string>>();
  /** Lines changed before it was known which page they are on: a log may be read before the one that made the line. */
  private loose = new Map<string, Set<string>>();
  /** Something was added since it was last kept. */
  fresh = false;

  /** An outline was worked on that day. Whether that is new. */
  add(outline: string, day: string): boolean {
    const had = this.by.get(outline);
    if (had?.has(day)) return false;
    if (had) had.add(day); else this.by.set(outline, new Set([day]));
    return (this.fresh = true);
  }
  /** A change that was taken in, after it was: its mark says when. `was`: the page a line was on before. */
  saw(m: Model, stamp: string, kind: Kind, id: string, fields: object, was = ''): void {
    if (!stamp || !counts(kind, fields)) return;
    const day = dayAt(stampTime(stamp));
    if (kind === 'place') { this.add(id, day); return; }
    if (kind !== 'line') return;
    const now = m.lines.get(id)?.page ?? '', waited = now ? this.loose.get(id) : undefined;
    if (!now && !was) { const had = this.loose.get(id); if (had) had.add(day); else if (this.loose.size < 5000) this.loose.set(id, new Set([day])); return; }
    for (const page of was === now ? [now] : [was, now]) { const o = outlineOf(page); if (o) { this.add(o, day); if (page === now && waited) for (const d of waited) this.add(o, d); } }
    if (waited) this.loose.delete(id);
  }
  /** What another one knows is known here as well: both, never less. */
  join(all: unknown): void {
    if (!all || typeof all !== 'object') return;
    for (const [id, days] of Object.entries(all)) if (typeof days === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)) for (const d of days.split(' ')) if (isDay(d)) this.add(id, d);
  }
  /** The days of one outline, in order. */
  of(outline: string): string[] { return [...this.by.get(outline) ?? []].sort(); }
  get all(): Days { return Object.fromEntries([...this.by].map(([id, days]) => [id, [...days].sort().join(' ')])); }
}

/**
 * What was done, day by day, the latest day first, only days on which something was: an outline under "created" on the
 * day it was made, and under "edited" on every other day it was changed. On its first day it is only created. Outlines
 * that were taken away are not said.
 */
export function byDay(m: Model, active: Active): Day[] {
  const days = new Map<string, Day>(), on = (day: string): Day => { let d = days.get(day); if (!d) days.set(day, d = { day, created: [], edited: [] }); return d; };
  for (const lib of [...m.libraries.values()].sort((a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : a.id < b.id ? -1 : 1))) {
    if (lib.gone) continue;
    const made = lib.made ? dayAt(lib.made) : '';
    if (made) on(made).created.push(lib.id);
    for (const day of active.of(lib.id)) if (day !== made) on(day).edited.push(lib.id);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}
