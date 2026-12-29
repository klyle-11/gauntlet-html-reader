import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, between, Clock, dayName, dayOf, isDay, isEarly, isStamp, spread } from '../core/bits.ts';
import { fromMarkdown, places, plain, read, toMarkdown, write, type Run } from '../core/words.ts';

// Asked before any other: once a day was seen, the answer comes from there.
assert.equal(isDay(''), false, 'no name is not a day');

test('what is written is read back the same, whatever signs are in it', () => {
  const bits = ['a', ' ', '*', '**', '_', '~~', '==', '`', '``', '[', ']', '[[', ']]', '(', ')', '\\', 'word', 'two words', '\n', 'é', '👋', '[[l:abc]]', 'x](y)', '__', '***'];
  let seed = 7;
  const pick = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let round = 0; round < 20000; round++) {
    const runs: Run[] = [];
    for (let n = pick(6); n >= 0; n--) {
      const look: Run = { text: Array.from({ length: 1 + pick(4) }, () => bits[pick(bits.length)]).join('') };
      if (pick(3) === 0) look.b = true;
      if (pick(3) === 0) look.i = true;
      if (pick(5) === 0) look.s = true;
      if (pick(5) === 0) look.m = true;
      if (pick(6) === 0) look.c = true;
      if (pick(6) === 0) look.href = 'https://example.org/a(b)c d'.replace(' ', '%20').replace('(', '%28').replace(')', '%29');
      if (pick(8) === 0) { look.to = 'l:abcdefgh'; look.text = ''; delete look.c; }
      runs.push(look);
    }
    const text = write(runs), again = write(read(text));
    assert.equal(again, text, JSON.stringify(runs));
    assert.equal(plain(text, () => '#'), runs.map((r) => (r.to ? '#' : r.text)).join(''), text);
  }
});

test('markdown from other apps', () => {
  assert.deepEqual(read(fromMarkdown('a **bold** and *slanted* `code_x` [here](https://a.b/c)')), [
    { text: 'a ' }, { text: 'bold', b: true }, { text: ' and ' }, { text: 'slanted', i: true }, { text: ' ' }, { text: 'code_x', c: true }, { text: ' ' }, { text: 'here', href: 'https://a.b/c' }]);
  assert.equal(plain(fromMarkdown('snake_case_name and 2 * 3 * 4')), 'snake_case_name and 2 * 3 * 4');
  assert.equal(toMarkdown(fromMarkdown('**a** b *c*'), () => ({ name: '' })), '**a** b *c*');
  assert.equal(toMarkdown(write([{ text: 'x ' }, { text: ' lead ', b: true }, { text: 'y' }]), () => ({ name: '' })), 'x  **lead** y');
  assert.deepEqual(places('see [[l:light123]] and [[n:abc]] and [[l:light123]]'), ['l:light123', 'n:abc']);
  assert.equal(fromMarkdown('in [[Light]]', (n) => (n === 'Light' ? 'l:light123' : null)), 'in [[l:light123]]');
});

test('there is always a place between two places', () => {
  let low: string | null = null, high: string | null = null;
  for (let i = 0; i < 300; i++) { const p: string = between(low, high); assert.ok((low === null || p > low) && (high === null || p < high), `${low} < ${p} < ${high}`); if (i % 3) high = p; else low = p; }
  const many = spread(null, null, 500);
  assert.deepEqual([...many].sort(), many);
  assert.equal(new Set(many).size, 500);
  assert.ok(Math.max(...many.map((p) => p.length)) <= 3);
  assert.deepEqual([between(null, null), between('i', null), between(null, 'i')], ['i', 'r', '9']);
});

test('stamps go forward, and are not believed from the future', () => {
  const clock = new Clock('abc123'), a = clock.stamp(1000), b = clock.stamp(1000), c = clock.stamp(900);
  assert.ok(a < b && b < c);
  clock.saw('0000000000005000-0007-other');
  assert.ok(clock.stamp(2000) > '0000000000005000-0007-other');
  assert.ok(isStamp(new Clock('x').stamp()));
  assert.ok(!isEarly(new Clock('x').stamp(Date.now() + 3 * 3_600_000)), 'a computer whose clock is hours ahead is still heard');
  assert.ok(isEarly(new Clock('x').stamp(Date.now() + 9 * 86_400_000)), 'one that is days ahead waits');
});

test('days', () => {
  assert.equal(dayName('2026-12-25', '2026-12-25'), 'Friday 25 December');
  assert.equal(dayName('2025-12-25', '2026-12-25'), 'Thursday 25 December 2025');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.ok(isDay('2028-02-29') && !isDay('2027-02-29') && !isDay('2027-13-01'));
  assert.equal(dayOf(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
