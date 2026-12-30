// The accent stands apart from whatever paper is chosen: in lightness always, and in hue where the paper has the accent's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, NEAR } from '../ui/accent.ts';
import { contrast, oklab } from '../ui/levels.mjs';

const hue = (c: string): number => { const [, a, b] = oklab(c) as number[]; return (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; }, away = (x: number, y: number): number => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };
const ACCENTS = ['#c4481c', '#ff9566', '#1f5fbf', '#0f6c78', '#4f6b1c', '#a83a4c'], PAPERS = ['#f99d45', '#f3efe6', '#10161e', '#2456a6', '#7fb069', '#e8c8d0', '#808080', '#000000', '#ffffff', '#c4481c', '#ffd23f', '#5b2a86'];

test('on any paper the accent is seen: three to one for a mark, four and a half for words', () => {
  for (const p of PAPERS) for (const a of ACCENTS) { assert.ok(contrast(apart(a, p), p) >= 3.4 - .05, `${a} on ${p}: ${contrast(apart(a, p), p)}`); assert.ok(contrast(apart(a, p, 4.5), p) >= 4.45, `${a} on ${p} as words`); }
});
test('an orange accent on an orange paper is no orange: its hue is turned away from the paper’s', () => {
  const got = apart('#c4481c', '#f99d45');
  assert.ok(away(hue(got), hue('#f99d45')) > 120, `${got}: ${hue(got)} against ${hue('#f99d45')}`);
  for (const p of PAPERS.filter((x) => { const [, a, b] = oklab(x) as number[]; return Math.hypot(a, b) > .035; })) for (const a of ACCENTS) assert.ok(away(hue(apart(a, p)), hue(p)) >= NEAR - 8, `${a} on ${p}`);
});
test('where the paper has another colour, or none, the accent keeps its own hue', () => {
  assert.ok(away(hue(apart('#c4481c', '#f3efe6')), hue('#c4481c')) < 6);
  assert.ok(away(hue(apart('#1f5fbf', '#f99d45')), hue('#1f5fbf')) < 6);
  assert.equal(apart('#c4481c', '#f3efe6', 3), '#c4481c', 'and is left alone where it is seen already');
});
