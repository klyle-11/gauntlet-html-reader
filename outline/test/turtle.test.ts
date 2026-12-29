// The turtle goes where it is told, learns words, and never runs away.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draw, type Drawing } from '../core/turtle.ts';

const at = (d: Drawing): number[] => { const s = d.steps.at(-1)!; return [s.x, s.y, ((s.heading % 360) + 360) % 360].map((n) => Math.round(n) + 0); };
const drawn = (d: Drawing): number => d.steps.filter((s) => s.draws).length;

test('it goes on, turns, and comes back to where it began', () => {
  assert.deepEqual(at(draw('forward 100')), [0, -100, 0]);
  assert.deepEqual(at(draw('fd 100 rt 90 fd 50')), [50, -100, 90]);
  const square = draw('repeat 4 [ forward 100 right 90 ]');
  assert.deepEqual([at(square), drawn(square), square.wrong], [[0, 0, 0], 4, '']);
  assert.deepEqual([Math.round(square.box.w), Math.round(square.box.h)], [102, 102]);
});

test('it learns a word, with what it is told each time, and one word can use another or itself', () => {
  const d = draw('to flower\n  repeat 6 [ petal 40 right 60 ]\nend\nto petal :size\n  repeat 2 [ arc 60 :size right 120 ]\nend\nflower');
  assert.equal(d.wrong, ''); assert.deepEqual(at(d), [0, 0, 0]);
  const tree = draw('to tree :n\n if :n < 5 [ stop ]\n forward :n left 30 tree :n * 0.6 right 60 tree :n * 0.6 left 30 back :n\nend\ntree 50');
  assert.equal(tree.wrong, ''); assert.deepEqual(at(tree), [0, 0, 0]); assert.ok(drawn(tree) > 20);
});

test('numbers have names, are counted, and are worked out', () => {
  assert.deepEqual(at(draw('make "side 30 fd :side * 2 + 10')), [0, -70, 0]);
  assert.deepEqual(at(draw('repeat 3 [ fd repcount * 10 ]')), [0, -60, 0]);
  assert.deepEqual(at(draw('for :i = 1 to 4 [ fd :i ]')), [0, -10, 0]);
  assert.deepEqual(at(draw('to twice :n output :n * 2 end fd twice 21')), [0, -42, 0]);
  assert.deepEqual(at(draw('fd 10 - 4 bk -4')), [0, -10, 0]);
});

test('with the pen up nothing is drawn; its colour and width go with it', () => {
  const d = draw('fd 10 pu fd 10 pd colour red width 5 fd 10 colour #00f fd 1 colour 120 fd 1');
  assert.deepEqual(d.steps.slice(1).map((s) => [s.draws, s.colour, s.width]), [[true, '', 2], [false, '', 2], [true, 'red', 5], [true, '#00f', 5], [true, 'hsl(120 70% 50%)', 5]]);
});

test('what it does not understand it says, and what came before is drawn', () => {
  const d = draw('fd 10 jump 5');
  assert.equal(d.wrong, 'It does not know “jump”.'); assert.deepEqual(at(d), [0, -10, 0]);
  assert.match(draw('fd').wrong, /how much/);
  assert.match(draw('repeat 4 [ fd 10').wrong, /not closed/);
  assert.match(draw('fd :size').wrong, /:size/);
  assert.match(draw('to square fd 10').wrong, /no “end”/);
});

test('it never goes on for ever, and nothing it is told takes long', () => {
  // Loops, words that use themselves, long sums, long words: none may hold the window for more than a moment. What is measured is what it takes of the processor: other programs may be at work as well.
  const many = (n: number, w: string, by = ''): string => Array(n).fill(w).join(by), far = (does: string): string => `make "z 1 to f :n if :n > 0 [ f :n - 1 stop ] repeat 1000000 [ ${does} ] end f 180`;
  for (const text of [
    'repeat 100000000 [ fd 1 ]', 'to again again end again', 'to more :n more :n + 1 end more 1', 'while 1 [ rt 1 ]', 'repeat 1000 [ repeat 1000 [ repeat 1000 [ make "a 1 ] ] ]', `repeat 1000000 [ rt ${many(1000, '1', '+')} ]`, `repeat 1000000 [ rt ${many(1000, '1', '^')} ]`, `repeat 1000000 [ rt ${many(1500, '-')}1 ]`,
    `to f :n output :n + 1 end repeat 1000000 [ rt ${many(500, 'f ')}1 ]`, far('make "q :z + :z + :z'), far('make "z 1'), far('rt repcount'), `repeat 1000000 [ rt "${many(100_000, '0')}1 ]`, `repeat 1000000 [ if '${many(90_000, 'a')}' = '${many(90_000, 'a')}' [ ] ]`,
  ]) {
    const t = process.cpuUsage(), d = draw(text), { user, system } = process.cpuUsage(t), took = (user + system) / 1000;
    assert.ok(d.wrong, text.slice(0, 80)); assert.ok(d.steps.length <= 60_002); assert.ok(took < 400, `${Math.round(took)} ms: ${text.slice(0, 80)}`);
  }
});

test('a number is as large as it is written, a drawing no larger than can be seen, and what is said of a mistake is short', () => {
  assert.deepEqual([at(draw('fd 1e2 fd 2.5e+1')), at(draw('to a fd 10end a'))], [[0, -125, 0], [0, -10, 0]]);
  for (const text of ['fd 1e300', 'repeat 400 [ fd 1e6 ]', 'setxy 1e200 (-1e200)']) { const d = draw(text); assert.match(d.wrong, /too far away/); assert.ok(d.box.w < 1e8 && d.box.h < 1e8); }
  for (const text of [`fd ${'a'.repeat(5000)}`, `fd :${'a'.repeat(5000)}`, `fd "${'a'.repeat(5000)}`, 'a'.repeat(5000)]) { const { wrong } = draw(text); assert.ok(wrong.length < 100, wrong.slice(0, 120)); }
});

test('the same words draw the same each time, chance and all', () => {
  const text = 'repeat 20 [ fd random 30 rt random 90 ]';
  assert.deepEqual(draw(text), draw(text));
});
