import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf, placed, unbarred } from '../core/bars.ts';

/** A frame of one colour, with other colours in parts of it. */
function frame(w: number, h: number, parts: [number, number, number, number, [number, number, number]][], ground: [number, number, number] = [0, 0, 0]): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([...ground, 255], i * 4);
  for (const [x0, y0, pw, ph, c] of parts) for (let y = y0; y < y0 + ph; y++) for (let x = x0; x < x0 + pw; x++) px.set([...c, 255], (y * w + x) * 4);
  return px;
}

test('a film packed in black leaves as its picture: the bars above and below are cut, however unequal', () => {
  // As a post's film comes: upright, the picture in the middle, more black above than below.
  const p = unbarred(frame(360, 640, [[0, 150, 360, 380, [200, 120, 90]]]), 360, 640);
  assert.deepEqual([p.x, p.w], [0, 360]);
  assert.ok(p.y >= 150 && p.y <= 152 && p.y + p.h <= 530 && p.y + p.h >= 528, JSON.stringify(p));
  // At its sides, and with the specks packing leaves in the black.
  const noisy = frame(640, 360, [[120, 0, 400, 360, [90, 140, 200]], [40, 100, 2, 2, [60, 60, 60]]]), q = unbarred(noisy, 640, 360);
  assert.ok(q.x >= 120 && q.x <= 122 && q.x + q.w >= 518 && q.x + q.w <= 520 && q.y === 0 && q.h === 360, JSON.stringify(q));
});

test('what is no bar stays: a frame with none, a dark one, black on one side only, a sliver', () => {
  const whole = { x: 0, y: 0, w: 320, h: 200 };
  assert.deepEqual(unbarred(frame(320, 200, [], [120, 130, 140]), 320, 200), whole);
  assert.deepEqual(unbarred(frame(320, 200, []), 320, 200), whole, 'all of it dark');
  assert.deepEqual(unbarred(frame(320, 200, [[0, 80, 320, 120, [200, 180, 90]]]), 320, 200), whole, 'a night sky over a lit street');
  assert.deepEqual(unbarred(frame(320, 200, [[0, 3, 320, 194, [200, 180, 90]]]), 320, 200), whole, 'three lines of black are no bar');
  assert.deepEqual(unbarred(frame(320, 200, [[150, 90, 20, 20, [255, 255, 255]]]), 320, 200), whole, 'a lamp in the dark is not cut out');
});

test('what is written on the whole frame is placed on the part that is left', () => {
  const part = { x: 0, y: .25, w: 1, h: .5 };
  assert.deepEqual(placed({ x: .3, y: .5, words: 'a' }, part), { x: .3, y: .5, words: 'a' });
  assert.deepEqual(placed({ x: .3, y: .375 }, part), { x: .3, y: .25 });
  // On a bar: at the nearest edge of the picture, not off it.
  assert.deepEqual([placed({ x: 0, y: .1 }, part).y, placed({ x: 0, y: .95 }, part).y], [0, 1]);
  assert.deepEqual(placed({ x: .3, y: .1 }), { x: .3, y: .1 });
  assert.deepEqual(partOf('0.0000,0.2344,1.0000,0.5938'), { x: 0, y: .2344, w: 1, h: .5938 });
  for (const no of ['', '0,0,1,1', '0,0,0,1', 'a,b,c,d', '0,0,2,1', '-1,0,1,.5', '0,0,1']) assert.equal(partOf(no), undefined, no);
});
