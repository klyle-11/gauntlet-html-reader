// The app's sign: whole dots at the small sizes it is seen in, room for the dot that says something is new, and on a Mac
// nothing but a shape.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inBar, onPaper } from '../shell/sign.ts';

/** What stands at a place given in sixteenths: red, green, blue, and how much of it. */
const at = (b: Buffer, n: number, x: number, y: number): number[] => { const i = (Math.floor(y * n / 16) * n + Math.floor(x * n / 16)) * 4; return [b[i + 2]!, b[i + 1]!, b[i]!, b[i + 3]!]; };
const SIZES = [16, 20, 24, 32, 48];

test('three names, one under the other, each a colour of its own', () => {
  for (const n of SIZES) {
    const b = inBar(n, false, false);
    assert.equal(b.length, n * n * 4);
    assert.deepEqual([at(b, n, 5, 3), at(b, n, 8, 8), at(b, n, 8, 13)], [[224, 122, 48, 255], [52, 153, 92, 255], [74, 132, 224, 255]], `${n}`);
    // The first is out to the left, the others stand in from it.
    assert.deepEqual([at(b, n, 2.5, 3)[3], at(b, n, 2.5, 8)[3], at(b, n, 2.5, 13)[3]], [255, 0, 0], `${n}`);
  }
});

test('their sides are on whole dots, so that nothing is blurred', () => {
  for (const n of SIZES) { const b = inBar(n, false, false); for (let i = 3; i < b.length; i += 4) assert.ok(b[i] === 0 || b[i] === 255, `${n}: ${b[i]}`); }
});

test('something new is a dot at the corner, with air round it', () => {
  for (const n of SIZES) {
    const b = inBar(n, false, true);
    assert.deepEqual(at(b, n, 13, 3), [214, 58, 42, 255], `${n}`);
    assert.equal(at(b, n, 9.4, 3)[3], 0, `${n}: air`);
    assert.deepEqual(at(b, n, 5, 3), [224, 122, 48, 255], `${n}: the name beside it`);
  }
});

test('on a Mac it is only a shape, for the system to colour', () => {
  for (const fresh of [false, true]) { const b = inBar(32, true, fresh); let seen = 0; for (let i = 0; i < b.length; i += 4) { assert.deepEqual([b[i], b[i + 1], b[i + 2]], [0, 0, 0]); if (b[i + 3]) seen++; } assert.ok(seen > 200, `${seen}`); }
});

test('where apps stand in a row it is on a piece of paper; colours are weighed by how much there is of them', () => {
  for (const n of [64, 128]) {
    const b = onPaper(n);
    assert.equal(at(b, n, .3, .3)[3], 0); assert.deepEqual(at(b, n, 8, 2), [249, 244, 234, 255]); assert.deepEqual(at(b, n, 8, 8), [52, 153, 92, 255]);
    for (let i = 0; i < b.length; i += 4) for (let k = 0; k < 3; k++) assert.ok(b[i + k]! <= b[i + 3]! , 'no more colour than there is of it');
  }
});
