// What a block says, written in several places at once: from two versions alone it can be told whether one has the other in
// it, and if neither has, both are put together in the same way by whoever does it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { has, holds, knows, madeIn, madeOf, marksOf, meet, wrote, type Text } from '../core/met.ts';
import { dice, type Dice } from './beside.ts';

let last = 0;
const at = (who: string, ms = ++last): string => `${String(1_800_000_000_000 + ms).padStart(16, '0')}-0000-${who}`;
const says = (b: Text): string => b.text![0], beside = (b: Text): string[] => madeOf(b)?.or ?? [];
const begin = (text: string, who = 'aa'): Text => wrote({}, text, at(who));

test('what one wrote on what the other had said is simply the later; what both wrote apart is there from both', () => {
  const a = begin('the wheel turns'), b = wrote(a, 'the big wheel turns', at('bb')), c = wrote(b, 'the big wheel turns fast', at('aa'));
  assert.deepEqual([meet(a, c), meet(c, a)], [c, c]);
  const x = wrote(c, 'the big red wheel turns fast', at('aa')), y = wrote(c, 'the big wheel turns fast now', at('bb')), z = meet(x, y);
  assert.equal(says(z), 'the big red wheel turns fast now');
  assert.deepEqual(z, meet(y, x), 'whoever does it');
  assert.deepEqual([meet(z, x), meet(y, z), meet(z, z)], [z, z, z], 'both are in it');
  assert.ok(z.text![1] > y.text![1] && z.text![1] < at('cc'), 'and it is only a little later than they are');
});

test('where both put something else for the same words the later stand, the other are kept beside until someone chooses', () => {
  const a = begin('a small wheel'), x = wrote(a, 'a wooden wheel', at('aa')), y = wrote(a, 'a brass wheel', at('bb')), z = meet(x, y);
  assert.deepEqual([says(z), beside(z)], ['a brass wheel', ['a wooden wheel']]);
  const more = wrote(z, 'a brass wheel, turning', at('aa'));
  assert.deepEqual(beside(more), ['a wooden wheel'], 'written on, it still is to be chosen');
  const chosen = wrote(more, 'a brass wheel, turning', at('bb'), []);
  assert.deepEqual([says(meet(chosen, z)), beside(meet(chosen, z))], ['a brass wheel, turning', []]);
  assert.equal(wrote(chosen, 'a brass wheel, turning', at('aa')), chosen, 'the same said once more says nothing');
});

test('done or not is no word, nor that it is code, and what an older app wrote is only later or earlier', () => {
  const a = begin('\\[ \\] oil the axle'), x = wrote(a, '\\[x\\] oil the axle', at('aa')), y = wrote(a, '\\[ \\] oil the axle well', at('bb'));
  assert.deepEqual([says(meet(x, y)), beside(meet(x, y))], ['\\[x\\] oil the axle well', []]);
  const p = begin('turn the wheel'), code = wrote(p, '```js\nturn(wheel)\n```', at('aa')), more = wrote(p, 'turn the wheel twice', at('bb')), z = meet(code, more);
  assert.deepEqual([says(z), beside(z)], ['```js\nturn(wheel) twice\n```', []]);
  const back = meet(wrote(code, 'turn the *wheel*', at('aa')), wrote(code, '```js\nturn(wheel, 2)\n```', at('bb')));
  assert.deepEqual([says(back), beside(back)], ['turn(wheel, 2)', ['turn the *wheel*']], 'no code any more, and the words of the later');
  const old: Text = { text: ['what it says there', at('old')] };
  assert.equal(says(meet(more, old)), 'what it says there');
  assert.equal(says(meet(wrote(old, 'and here', at('aa')), old)), 'and here');
});

test('what someone else may have written there is taken for what it can be', () => {
  for (const no of [null, 3, 'x', []]) assert.ok(!madeIn(no)?.was.length);
  const s = at('aa'), of = madeIn({ all: [s, 'x', 4], was: [['words', s, [s, null]], ['no stamp', 'x', []], 'x', ...Array.from({ length: 9 }, () => ['w', s, []])], or: ['one', 2, 'three', 'four', 'five'] })!;
  assert.deepEqual([of.all, of.was.length, of.was[0], of.or], [[s], 5, ['words', s, [s]], ['one', 'three', 'four']]);
});

test('a log can say which version words are, and whether another has all of it', () => {
  const a = begin('one'), b = wrote(a, 'one two', at('bb')), marks = marksOf(b);
  assert.deepEqual(marks, [`=${b.text![1]}`, `~${a.text![1]}`]);
  const bare = marks.map((x) => x.slice(1)), later = wrote(b, 'one two three', at('aa'));
  assert.deepEqual([holds(later, bare), holds(a, bare), holds(b, bare), holds(b, [])], [true, false, true, false]);
  assert.ok(knows(has(a, [at('cc')])).some((x) => x.endsWith('-cc')));
});

/** Devices that write in one block, each word another one, and hear of each other now and then. */
function history(r: Dice, n: number, steps: number): void {
  const all: Text[] = Array.from({ length: n }, () => ({})), put = new Set<string>(), out = new Set<string>(), did: string[] = [];
  let word = 0, clash = false;
  const start = begin(Array.from({ length: 4 }, () => { const w = `w${++word}`; put.add(w); return w; }).join(' '));
  all.fill(start);
  const hear = (i: number, j: number): void => { all[i] = meet(all[i], all[j]); clash ||= beside(all[i]).length > 0; did.push(`${i}<${j}`); };
  for (let k = 0; k < steps; k++) {
    const i = r.int(n), words = says(all[i]).split(' ').filter(Boolean), at0 = r.int(words.length + 1), w = `w${++word}`;
    if (r.is(.4)) { hear(i, r.int(n)); continue; }
    if (r.is(.6) || at0 >= words.length) { words.splice(at0, 0, w); put.add(w); } else if (r.is(.5)) out.add(words.splice(at0, 1)[0]); else { out.add(words.splice(at0, 1, w)[0]); put.add(w); }
    all[i] = wrote(all[i], words.join(' '), at(`d${i}`)); did.push(`${i}: ${says(all[i])}`);
  }
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) hear(i, j);
  const why = did.join(' | '), now = says(all[0]), words = now.split(' '), kept = all.flatMap(beside).join(' ').split(' ');
  for (const b of all) assert.deepEqual(b, all[0], why);
  assert.equal(new Set(words).size, words.length, `twice: ${now}: ${why}`);
  for (const w of put) assert.ok(out.has(w) || words.includes(w) || kept.includes(w) || clash, `${w} is lost: ${now}: ${why}`);
  if (!clash) for (const w of out) assert.ok(!words.includes(w), `${w} is back: ${now}: ${why}`);
}
test('whoever hears of whom, and when: all come to the same, and no word is lost, there twice or back again', () => {
  for (let seed = 1; seed <= 700; seed++) { const r = dice(seed); history(r, 2 + (seed % 3), 6 + r.int(14)); }
});

test('it stays small however long one goes on writing', () => {
  let a = begin('one'), b = a;
  for (let k = 0; k < 300; k++) { a = wrote(a, `a${k} ${says(a)}`.slice(0, 80), at('aa')); b = wrote(b, `${says(b)} b${k}`.slice(-80), at('bb')); if (k % 3 === 0) { a = meet(a, b); b = a; } }
  assert.ok(JSON.stringify(a).length < 4000, `${JSON.stringify(a).length} letters`);
});
