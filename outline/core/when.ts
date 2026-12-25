// Times as people say them: "today", "last march", "2 weeks ago", "12 may 2025", "summer".
import { addDays, dayOf, MONTHS, WEEKDAYS } from './bits.ts';

export interface When { from: string; to: string; said: string; words: string[] }

const month = (w: string): number => { const i = MONTHS.findIndex((m) => m.toLowerCase() === w || (w.length >= 3 && m.slice(0, 3).toLowerCase() === w) || (w === 'sept' && m === 'September')); return i; };
const weekday = (w: string): number => WEEKDAYS.findIndex((d) => d.toLowerCase() === w || d.slice(0, 3).toLowerCase() === w);
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const iso = (y: number, m: number, d: number): string => dayOf(new Date(y, m, d, 12));
const SEASONS: Record<string, [number, number]> = { spring: [2, 4], summer: [5, 7], autumn: [8, 10], fall: [8, 10], winter: [11, 13] };

/**
 * The first time named in some words, and which words named it. A month that is also a word ("may", "march") counts only
 * when it stands with a number, a year or "last", or alone.
 */
export function whenIn(words: string[], today = dayOf(Date.now())): When | null {
  const w = words.map((x) => x.toLowerCase().replace(/[,.]$/, '')), [ty, tm, td] = today.split('-').map(Number);
  const found = (from: string, to: string, i: number, n: number): When => ({ from, to, said: words.slice(i, i + n).join(' '), words: words.slice(i, i + n) });
  for (let i = 0; i < w.length; i++) {
    const a = w[i], b = w[i + 1] ?? '', c = w[i + 2] ?? '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(a)) return found(a, a, i, 1);
    if (/^\d{4}-\d{2}$/.test(a)) { const [y, m] = a.split('-').map(Number); return found(iso(y, m - 1, 1), iso(y, m, 0), i, 1); }
    if (a === 'today') return found(today, today, i, 1);
    if (a === 'yesterday') return found(addDays(today, -1), addDays(today, -1), i, 1);
    if (a === 'tomorrow') return found(addDays(today, 1), addDays(today, 1), i, 1);
    if (a === 'this' || a === 'last' || a === 'past') {
      const back = a === 'this' ? 0 : 1, day = new Date(ty, tm - 1, td, 12), sinceMonday = (day.getDay() + 6) % 7;
      if (b === 'week') return a === 'past' ? found(addDays(today, -6), today, i, 2) : found(addDays(today, -sinceMonday - 7 * back), addDays(today, 6 - sinceMonday - 7 * back), i, 2);
      if (b === 'month') return a === 'past' ? found(addDays(today, -30), today, i, 2) : found(iso(ty, tm - 1 - back, 1), iso(ty, tm - back, 0), i, 2);
      if (b === 'year') return a === 'past' ? found(addDays(today, -365), today, i, 2) : found(iso(ty - back, 0, 1), iso(ty - back, 11, 31), i, 2);
      if (month(b) >= 0) { const m = month(b), y = a === 'this' ? ty : m < tm - 1 ? ty : ty - 1; return found(iso(y, m, 1), iso(y, m + 1, 0), i, 2); }
      if (weekday(b) >= 0) { const n = (day.getDay() - weekday(b) + 7) % 7 || 7; return found(addDays(today, -n), addDays(today, -n), i, 2); }
      if (SEASONS[b]) { const [m1, m2] = SEASONS[b], y = a === 'this' || m2 < tm - 1 ? ty : ty - 1; return found(iso(y, m1, 1), iso(y, m2 + 1, 0), i, 2); }
      const n = COUNT[b] ?? (/^\d{1,3}$/.test(b) ? Number(b) : 0), unit = /^(day|week|month|year)s?$/.exec(c)?.[1];
      if (n && unit) return found(back1(today, n, unit), today, i, 3);
    }
    const n = COUNT[a] ?? (/^\d{1,3}$/.test(a) ? Number(a) : 0), unit = /^(day|week|month|year)s?$/.exec(b)?.[1];
    if (n && unit && c === 'ago') {
      const at = back1(today, n, unit), loose = unit === 'day' ? 0 : unit === 'week' ? 3 : unit === 'month' ? 15 : 180;
      return found(addDays(at, -loose), addDays(at, loose), i, 3);
    }
    const day = /^(\d{1,2})(st|nd|rd|th)?$/.exec(a), m = month(a);
    if (day && month(b) >= 0 && Number(day[1]) >= 1 && Number(day[1]) <= 31) {
      const year = /^\d{4}$/.test(c) ? Number(c) : 0, at = one(Number(day[1]), month(b), year, today);
      return found(at, at, i, year ? 3 : 2);
    }
    if (m >= 0) {
      const d2 = /^(\d{1,2})(st|nd|rd|th)?$/.exec(b), year = /^\d{4}$/.test(b) ? Number(b) : /^\d{4}$/.test(c) ? Number(c) : 0;
      if (d2 && Number(d2[1]) >= 1 && Number(d2[1]) <= 31) { const at = one(Number(d2[1]), m, year, today); return found(at, at, i, year ? 3 : 2); }
      if (year) return found(iso(year, m, 1), iso(year, m + 1, 0), i, 2);
      if ((a !== 'may' && a !== 'march' && a !== 'mar' && a !== 'dec' && a !== 'jan' && a !== 'sep' && a !== 'oct') || w.length === 1 || w[i - 1] === 'in') { const y = m <= tm - 1 ? ty : ty - 1; return found(iso(y, m, 1), iso(y, m + 1, 0), i, 1); }
    }
    if (weekday(a) >= 0 && a.length > 3) { const back = (new Date(ty, tm - 1, td, 12).getDay() - weekday(a) + 7) % 7; return found(addDays(today, -back), addDays(today, -back), i, 1); }
    if (/^(19|20)\d{2}$/.test(a)) return found(`${a}-01-01`, `${a}-12-31`, i, 1);
  }
  return null;
}
const one = (d: number, m: number, year: number, today: string): string => { const y = Number(today.slice(0, 4)), at = iso(year || y, m, d); return year || at <= today ? at : iso(y - 1, m, d); };
function back1(today: string, n: number, unit: string): string {
  const [y, m, d] = today.split('-').map(Number);
  return unit === 'day' ? addDays(today, -n) : unit === 'week' ? addDays(today, -7 * n) : unit === 'month' ? iso(y, m - 1 - n, d) : iso(y - n, m - 1, d);
}
