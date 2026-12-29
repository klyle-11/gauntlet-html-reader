// Numbers in what one writes, worked out where they stand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbersIn, pulled, sums, worked, type Row } from '../core/sums.ts';

/** Lines as one would type them, two spaces for each step in; what each comes to. */
const page = (text: string): Row[] => text.split('\n').filter((l, i, all) => l.trim() || (i && i < all.length - 1)).map((l) => ({ text: l.trim(), depth: Math.max(0, (/^ */.exec(l)![0].length - 2) / 2), ends: !l.trim() }));
const says = (text: string): string[] => sums(page(text)).map((s) => s?.says ?? '');

test('a number has the name it is written with, and what is worked out from it says what it comes to', () => {
  assert.deepEqual(says(`
  Flour: 500 g
  water = 70% of flour
  salt = 2% of flour
  dough = flour + water + salt
  loaves = 2
  each = dough / loaves`), ['', '350 g', '10 g', '860 g', '', '430 g']);
});

test('sums written out are worked out, in the usual order', () => {
  assert.deepEqual(says(`
  3 + 4 * 2 =
  (3 + 4) × 2 =
  2^10 =
  1,200 / 7 =
  £4.50 x 3 =
  -5 + 2 =`), ['11', '14', '1,024', '171.4', '£13.50', '−3']);
});

test('a total is of what stands above it, up to the total before; or of what is under it', () => {
  assert.deepEqual(says(`
  Paint £24
  2 brushes £8.50
  total =
  Sandpaper £3
  total =
  Materials =
    Wood £40
    Nails £2.25
    Glue
  Labour =
    Me 3 h at £20
  All of it = materials + labour`), ['', '', '£32.50', '', '£3', '£42.25', '', '', '', '£20', '', '£62.25']);
});

test('measures of one kind are added, and turned into another', () => {
  assert.deepEqual(says(`
  Walk: 45 min
  Train: 2 h
  way = train + walk
  way in min =
  far = 5 km in mi
  1 kg + 200 g =
  3 km + 2 kg =`), ['', '', '2.75 h', '', '3.11 mi', '1.2 kg', '']);
});

test('more and less by a part of itself, and a share of something', () => {
  assert.deepEqual(says(`
  price = £80
  with tax = price + 20%
  off = price - 25%
  share = 20 / 80`), ['', '£96', '£60', '0.25']);
});

test('words are left alone: times, dates, addresses, what is only said', () => {
  const none = (text: string): void => assert.deepEqual(sums(page(text)), page(text).map(() => null), text);
  none('  Meet at 10:30, platform 9');
  none('  Room: 12');
  none('  E = mc2');
  none('  He said: 40 is too many\n  Agenda: 3 things');
  none('  https://example.com/?a=1&b=2');
  none('  if x == 3 then y = 4');
  none('  a = b\n  b = a');
});

test('the name nearest above is meant, and one that comes later is known as well', () => {
  assert.deepEqual(says(`
  double = 2 * rate
  rate = 3
  again = 2 * rate
  rate = 5
  now = 2 * rate`), ['6', '', '6', '', '10']);
});

test('numbers are found where they are, with what they are of', () => {
  assert.deepEqual(numbersIn('2 brushes £8.50, 1,200 g on 2026-12-25 at 10:30, 3rd floor, 20%').map((n) => [n.n, n.unit]), [[2, ''], [8.5, '£'], [1200, 'g'], [20, '%']]);
  const text = 'about 1,250 of them', [n] = numbersIn(text);
  assert.equal(text.slice(n.from, n.to), '1,250');
});

test('a number that is pulled goes in steps that suit it, and stays written as it was', () => {
  assert.deepEqual([pulled('500', 1), pulled('500', -3), pulled('24', 2), pulled('8.50', 1), pulled('8.50', 1, true), pulled('1,990', 1), pulled('3', -5), pulled('0', 4), pulled('-2', -1)], ['505', '485', '26', '8.55', '8.51', '2,000', '0', '4', '-3']);
});

test('a table is worked out by the names of its columns, and has its totals', () => {
  const rows = ['What|Price|How many|Cost', 'Oak|£32|2|= price * how many', 'Screws|£0.15|50|= price * how many', 'Glue||1|= price * how many', 'All of it|= average|=|=', 'Tax|||20%', 'With tax|||= cost'].map((r) => r.split('|')), said = worked(rows);
  assert.deepEqual(said.map((r) => r[3]), ['', '£64', '£7.50', '', '£71.50', '', '']);
  assert.deepEqual([said[4][1], said[4][2], said[1][0]], ['£16.08', '53', '']);
  // One that leans on itself, by way of another, comes to nothing.
  assert.deepEqual(worked([['a', 'b'], ['= b', '= a']]), [['', ''], ['', '']]);
  assert.deepEqual(worked([['n'], ['3'], ['4'], ['='], ['5'], ['='], ['= most']]).map((r) => r[0]), ['', '', '', '7', '', '5', '5']);
});
