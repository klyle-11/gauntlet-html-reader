// How large something is where it stands. A width is a part of the column, the gap beside it counted in, so that a half and
// a half fill it, or a third and two thirds. Words are as many times as large as the rest of the page's.

export const GAP = 6;
export const px = (part: number, width: number): number => part * (width + GAP) - GAP;
export const part = (wide: number, width: number): number => (wide + GAP) / (width + GAP);

const PARTS = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];
/** Within a few pixels of a half, a third, a quarter or the whole, or of another place that is `also` one to stop at, it is that. */
export function near(to: number, width: number, also: number[] = [], reach = 7): number { return [...also, ...PARTS].find((p) => Math.abs(p - to) * width <= reach) ?? to; }

/** Things side by side in rows of one height that fill the width, each in its own shape. */
export function justify(shapes: number[], width: number, height: number, gap: number): { w: number; h: number }[] {
  const out: { w: number; h: number }[] = [];
  for (let from = 0; from < shapes.length;) {
    let to = from, sum = 0;
    while (to < shapes.length) { sum += shapes[to++]; if ((width - gap * (to - from - 1)) / sum <= height) break; }
    const full = (width - gap * (to - from - 1)) / sum;
    // The last row is not blown up to fill the width.
    const tall = to === shapes.length && full > height * 1.25 ? height : full;
    for (let i = from; i < to; i++) out.push({ w: Math.floor(shapes[i] * tall * 100) / 100, h: Math.round(tall) });
    from = to;
  }
  return out;
}

/** Which of them stand side by side: as many in a row as there is room for. */
export function lanes(parts: number[]): number[][] {
  const out: number[][] = [];
  let sum = 0;
  parts.forEach((p, i) => { if (out.length && sum + p <= 1.002) { out.at(-1)!.push(i); sum += p; } else { out.push([i]); sum = p; } });
  return out;
}
/**
 * One of them made `to` wide. Pulled by its side, it takes the room there is, and then of what stands after it in the row,
 * which gives way as long as it can still be seen; let go of room, the next takes it where the row was full. Made larger
 * where it is (`all`), everything in its row gives way, and when they no longer can it has a row of its own.
 */
export function widened(parts: number[], i: number, to: number, { least = .1, most = 1, all = false }: { least?: number; most?: number; all?: boolean } = {}): number[] {
  const out = [...parts], lane = lanes(parts).find((l) => l.includes(i))!, rest = lane.filter((k) => k !== i), room = Math.max(0, 1 - lane.reduce((n, k) => n + parts[k], 0)), after = rest.filter((k) => k > i);
  to = Math.max(least, Math.min(most, to));
  if (!rest.length) { out[i] = to; return out; }
  const need = to - parts[i] - room, give = all ? rest : after;
  if (need <= 0) { out[i] = to; if (!all && after.length && room < .01) out[after[0]] += parts[i] - to; return out; }
  const had = give.reduce((n, k) => n + Math.max(0, parts[k] - least), 0);
  if (need > had) { if (all) { out[i] = to; return out; } out[i] = parts[i] + room + had; for (const k of give) out[k] = Math.min(parts[k], least); return out; }
  out[i] = to;
  let left = need;
  for (const k of give) { const take = all ? need * Math.max(0, parts[k] - least) / had : Math.min(left, Math.max(0, parts[k] - least)); out[k] -= take; left -= take; }
  return out;
}
/** One taken out. Those beside it take its room, so that what is below stays where it is; in the last row nothing has to. */
export function without(parts: number[], i: number): number[] {
  const all = lanes(parts), lane = all.find((l) => l.includes(i)) ?? [], left = lane.reduce((n, k) => (k === i ? n : n + parts[k]), 0), by = left && lane !== all.at(-1) ? (left + parts[i]) / left : 1;
  return parts.map((p, k) => (lane.includes(k) ? p * by : p)).filter((_, k) => k !== i);
}
/** Others put among them at `i`, in the row of the one at `by`: as large as they were, or as one of so many, and all of the row makes room. */
export function joined(parts: number[], i: number, sizes: number[], by = Math.max(0, i - 1)): number[] {
  const lane = lanes(parts).find((l) => l.includes(by)) ?? [], each = 1 / (lane.length + sizes.length), sum = (all: number[]): number => all.reduce((n, x) => n + x, 0);
  const k = Math.min(1, (1 - each * sizes.filter((s) => !s).length) / (sum(lane.map((x) => parts[x])) + sum(sizes) || 1));
  return parts.map((p, x) => (lane.includes(x) ? p * k : p)).toSpliced(i, 0, ...sizes.map((s) => s * k || each));
}
/** The widths of a line's things when some of them, `carried`, come to stand by another, `by`. None where none was made by hand. */
export function relaid(had: string[], wide: Record<string, number>, now: string[], carried: string[], by = ''): Record<string, number> {
  if (!had.some((t) => wide[t])) return {};
  let left = had, parts = had.map((t) => wide[t] ?? 1 / 3);
  for (const t of had) if (carried.includes(t) || !now.includes(t)) { const i = left.indexOf(t); parts = without(parts, i); left = left.toSpliced(i, 1); }
  const put = now.filter((t) => !left.includes(t));
  if (put.length) parts = joined(parts, now.indexOf(put[0]), put.map((t) => wide[t] ?? 0), left.includes(by) ? left.indexOf(by) : undefined);
  return Object.fromEntries(now.map((t, i) => [t, Math.round(parts[i] * 10000) / 10000]));
}

const STEPS = [.5, .6, .7, .8, .9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.4, 3, 3.6, 4.5, 6, 8], SMALL = STEPS[0], LARGE = STEPS.at(-1)!;
/** A size words can have: near that of the rest, it is that. */
export const settled = (size: number): number => { const to = Math.round(Math.max(SMALL, Math.min(LARGE, size)) * 100) / 100; return Math.abs(to - 1) < .045 ? 1 : to; };
/** One step larger or smaller. */
export const stepped = (size: number, by: number): number => (by > 0 ? STEPS.find((s) => s > size * 1.02) ?? LARGE : STEPS.findLast((s) => s < size * .98) ?? SMALL);
/** The size of a run within a line that has one of its own, together. */
export const times = (a?: number, b?: number): number => Math.round((a || 1) * (b || 1) * 100) / 100;
