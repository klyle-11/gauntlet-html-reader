// A film often comes with black bars drawn into every frame of it: above and below, or at its sides, to fill a shape
// someone else chose. They are no part of the picture, and on paper they are only ink.

export interface Part { x: number; y: number; w: number; h: number }

/**
 * The part of a frame that is the picture. `px`: its dots as red, green, blue and alpha, row by row. It is the whole frame
 * unless black stands on both of two opposite sides, each more than a sliver, round something that is still a picture.
 */
export function unbarred(px: ArrayLike<number>, w: number, h: number): Part {
  const whole = { x: 0, y: 0, w, h }, step = Math.max(1, Math.floor(Math.min(w, h) / 200));
  const dark = (x: number, y: number): boolean => { const i = (y * w + x) * 4; return px[i] + px[i + 1] + px[i + 2] < 78; };
  // A line of it is a bar when nearly nothing in it is lit: what a film is packed with leaves a few dots that are.
  const row = (y: number, from = 0, to = w): boolean => { let lit = 0, n = 0; for (let x = from; x < to; x += step, n++) if (!dark(x, y)) lit++; return lit <= n * .015; };
  const col = (x: number, from: number, to: number): boolean => { let lit = 0, n = 0; for (let y = from; y < to; y += step, n++) if (!dark(x, y)) lit++; return lit <= n * .015; };
  let top = 0, bottom = h, left = 0, right = w;
  while (top < h && row(top)) top++;
  if (top === h) return whole;
  while (row(bottom - 1)) bottom--;
  while (left < w && col(left, top, bottom)) left++;
  while (col(right - 1, top, bottom)) right--;
  // Bars come in pairs. A dark sky over a lit street is a picture.
  if (top < h * .03 || h - bottom < h * .03) { top = 0; bottom = h; }
  if (left < w * .03 || w - right < w * .03) { left = 0; right = w; }
  if (bottom - top < h * .25 || right - left < w * .25) return whole;
  // The line where bar and picture meet is a little of both.
  const edge = (cut: boolean): number => (cut ? 1 : 0);
  top += edge(top > 0); bottom -= edge(bottom < h); left += edge(left > 0); right -= edge(right < w);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
