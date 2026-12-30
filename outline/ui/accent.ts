// The accent, worked out from the paper it is seen on, so that it always stands apart from it: the points' dots, the marks,
// the links. A theme's accent on that theme's own paper is as it was meant. On a paper of one's own choosing it may be the
// paper's own colour (orange dots on orange): then its hue is turned to the other side of the wheel, as the levels turn
// theirs, and it is made as dark or as light as it must be to be seen.
import { contrast, fromOklab, oklab } from './levels.mjs';

const hueOf = (a: number, b: number): number => (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, away = (x: number, y: number): number => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };
/** How far apart in hue an accent and a paper with a colour of its own must be: nearer, it reads as the paper, only darker. */
export const NEAR = 70;
/**
 * An accent for that paper. `least`: the contrast it must have there (3 for what only marks, 4.5 for words). Its hue stays
 * unless the paper has that hue too; its lightness moves away from the paper's until it is seen.
 */
export function apart(accent: string, paper: string, least = 3.4): string {
  let [l, a, b] = oklab(accent) as [number, number, number];
  const [, pa, pb] = oklab(paper) as [number, number, number], strong = Math.hypot(pa, pb), own = Math.max(.09, Math.hypot(a, b));
  if (strong > .035 && away(hueOf(a, b), hueOf(pa, pb)) < NEAR) { const turn = (hueOf(pa, pb) + 180) * Math.PI / 180; a = Math.cos(turn) * own; b = Math.sin(turn) * own; }
  // Away from the paper: darker on a light one, lighter on a dark one; a paper in between takes whichever side has more room.
  const dark = contrast(paper, '#ffffff') > contrast(paper, '#000000'), step = dark ? .01 : -.01;
  let out = fromOklab(l, a, b) as string;
  for (let n = 0; contrast(out, paper) < least && n < 100; n++) { l = Math.max(0, Math.min(1, l + step)); out = fromOklab(l, a, b) as string; }
  return out;
}
