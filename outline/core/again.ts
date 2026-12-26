// Lines that come back. One asks a line to return; on the day it does, it is at the foot of today, what is marked in it or
// what is under it covered until one has tried to say it, and one says when it is to come next. What one knew comes
// ever more rarely, what one did not comes tomorrow. Nothing is a card: it is the line itself, where it was written.
import { addDays, dayName, dayOf, daysApart, WEEKDAYS } from './bits.ts';
import type { Fields, Line, Model } from './model.ts';

export type Answer = 'soon' | 'later' | 'enough';
/** Asked to come back for the first time: tomorrow. */
export const asks = (today = dayOf(Date.now())): Fields<'line'> => ({ back: addDays(today, 1), gap: 1 });

/** What a line is told when it has come back. One that was late and is still known has shown that it can wait longer. */
export function answer(l: Pick<Line, 'back' | 'gap'>, how: Answer, today = dayOf(Date.now())): Fields<'line'> {
  if (how === 'enough') return { back: '', gap: 0 };
  if (how === 'soon') return asks(today);
  const late = l.back ? Math.max(0, daysApart(l.back, today)) : 0, gap = Math.min(3650, Math.max(3, Math.round((Math.max(1, l.gap) + late / 2) * 2.5)));
  return { back: addDays(today, gap), gap };
}

/** The lines that are back, the ones that have waited longest first. */
export function due(m: Model, today = dayOf(Date.now())): Line[] {
  const out: Line[] = [];
  for (const id of m.backs) { const l = m.lines.get(id)!; if (!l.gone && l.page && l.back <= today && (m.seen(l).words || l.things.length)) out.push(m.seen(l)); }
  return out.sort((a, b) => (a.back < b.back ? -1 : a.back > b.back ? 1 : a.made - b.made));
}
/** The day the next one comes, when none is here. */
export function upcoming(m: Model, today = dayOf(Date.now())): string { let next = ''; for (const id of m.backs) { const l = m.lines.get(id)!; if (!l.gone && l.back > today && (!next || l.back < next)) next = l.back; } return next; }

/** When that is, the way one would say it. */
export function until(day: string, today = dayOf(Date.now())): string {
  const n = daysApart(today, day);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 7) return `on ${WEEKDAYS[new Date(`${day}T12:00`).getDay()]}`;
  if (n < 14) return 'next week';
  if (n < 60) return `in ${Math.round(n / 7)} weeks`;
  return n < 365 ? `in ${Math.round(n / 30.4)} months` : `on ${dayName(day, today).replace(/^\S+ /, '')}`;
}
