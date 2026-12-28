// The app's sign: three names one under the other, stepped in as in an outline, each a colour of its own. It is drawn here,
// at whatever size is wanted, and kept nowhere as a picture. On a Mac only its shape stands in the menu bar, and the system
// gives it the colour that can be read there.

type Tint = [number, number, number];
/** Something with four sides, in sixteenths of the whole; `round`: how far its corners are. `cut`: taken out of what is there. */
interface Part { x: number; y: number; w: number; h: number; round?: number; tint?: Tint; cut?: boolean }

/** Light enough for a dark bar, and dark enough for a light one. */
const NAMES: Tint[] = [[224, 122, 48], [52, 153, 92], [74, 132, 224]], PAPER: Tint = [249, 244, 234], NEW: Tint = [214, 58, 42], BLACK: Tint = [0, 0, 0];
/** The three, `k` times as large, their sides on whole dots of a picture of `n`. */
function bars(n: number, one?: Tint, k = 1): Part[] {
  const on = (v: number): number => Math.round((8 + (v - 8) * k) * n / 16) * 16 / n;
  return ([[1, 1, 12, 5], [4, 6, 15, 10], [4, 11, 12, 15]] as const).map(([x, y, to, down], i) => ({ x: on(x), y: on(y), w: on(to) - on(x), h: on(down) - on(y), tint: one ?? NAMES[i]! }));
}
/** Something came that nobody has looked at yet: a dot at its corner, with a little air round it. */
const dot = (tint: Tint): Part[] => [{ x: 8.5, y: -1.5, w: 9, h: 9, round: 4.5, cut: true }, { x: 10, y: 0, w: 6, h: 6, round: 3, tint }];

/** `n` by `n` dots, each blue, green, red and how much there is of it, the colours weighed by that: as Electron takes a picture. */
function drawn(n: number, parts: Part[]): Buffer {
  const all = Buffer.alloc(n * n * 4), FINE = 4, one = n / 16;
  for (const { x, y, w, h, round = 0, tint = BLACK, cut } of parts) {
    const inside = (px: number, py: number): boolean => { const dx = Math.max(x + round - px, px - (x + w - round), 0), dy = Math.max(y + round - py, py - (y + h - round), 0); return px >= x && px < x + w && py >= y && py < y + h && dx * dx + dy * dy <= round * round + 1e-9; };
    for (let row = Math.max(0, Math.floor(y * one)); row < Math.min(n, Math.ceil((y + h) * one)); row++) for (let col = Math.max(0, Math.floor(x * one)); col < Math.min(n, Math.ceil((x + w) * one)); col++) {
      let hit = 0;
      for (let i = 0; i < FINE * FINE; i++) if (inside((col + (i % FINE + .5) / FINE) / one, (row + (Math.floor(i / FINE) + .5) / FINE) / one)) hit++;
      const much = hit / (FINE * FINE), at = (row * n + col) * 4;
      for (let i = 0; i < 4; i++) all[at + i] = Math.round(all[at + i]! * (1 - much) + (cut ? 0 : (i < 3 ? tint[2 - i]! : 255) * much));
    }
  }
  return all;
}

/** In a bar, `n` dots wide and high: `plain` for a Mac's; `fresh` when something is new. */
export const inBar = (n: number, plain: boolean, fresh: boolean): Buffer => drawn(n, [...bars(n, plain ? BLACK : undefined), ...(fresh ? dot(plain ? BLACK : NEW) : [])]);
/** On a piece of paper, for where apps stand in a row. */
export const onPaper = (n: number): Buffer => drawn(n, [{ x: 1.25, y: 1.25, w: 13.5, h: 13.5, round: 3, tint: PAPER }, ...bars(n, undefined, .6)]);
