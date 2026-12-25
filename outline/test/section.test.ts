import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deeper, end, higher, numbers, reach, seams, sizes, step, type Row } from '../core/section.ts';

/** Rows from a drawing: "h1 A", "- a point", "words"; two spaces a step in. */
const page = (s: string): Row[] => s.trim().split('\n').map((l) => { const [, gap, look, id] = /^(\s*)(h\d |- |1 )?(.*)$/.exec(l.replace(/^ {4}/, ''))!; return { id, depth: gap.length / 2, look: look?.[0] === 'h' ? look.trim() : look === '- ' ? 'li' : look ? 'ol' : '' }; });
const drawn = (all: Row[]): string => all.map((r) => `${'  '.repeat(r.depth)}${rank(r)}${r.id}`).join('\n'), rank = (r: Row): string => (r.look === 'li' ? '- ' : r.look === 'ol' ? '1 ' : r.look ? `${r.look} ` : '');
const at = (all: Row[], id: string): number => all.findIndex((r) => r.id === id);
const essay = 'h1 Light\nintro\nh2 Edges\nhard\n- one\n  - in one\nh3 Lost\ngone\nh2 Water\nwet\nh1 End\nlast';

test('a section is what follows its heading', () => {
  const all = page(essay), of = (id: string): string[] => all.slice(at(all, id), reach(all, at(all, id))).map((r) => r.id);
  assert.deepEqual(of('Light'), ['Light', 'intro', 'Edges', 'hard', 'one', 'in one', 'Lost', 'gone', 'Water', 'wet']);
  assert.deepEqual(of('Edges'), ['Edges', 'hard', 'one', 'in one', 'Lost', 'gone']);
  assert.deepEqual(of('one'), ['one', 'in one']);
  assert.equal(all[end(all, at(all, 'Edges'))].id, 'Lost', 'what is added to a section stands before its first smaller heading');
  assert.equal(all[end(all, at(all, 'Light'))].id, 'Edges');
});

test('one key goes in through every step, the other back out through the same ones', () => {
  let all = page('h1 A\na\nh1 B\nb\nh2 C\nc');
  const seen = [drawn(all)], back: string[] = [];
  for (let next = deeper(all, 2); next && seen.length < 9; next = deeper(all, 2)) seen.push(drawn(all = next));
  assert.deepEqual(seen, ['h1 A\na\nh1 B\nb\nh2 C\nc', 'h1 A\na\nh2 B\nb\nh3 C\nc', 'h1 A\na\nB\n  b\n  h3 C\n  c', 'h1 A\na\n  B\n    b\n    h3 C\n    c'], 'a heading, one within the one above, a line there, a line under a line');
  for (let next = higher(all, 2); next && back.length < 9; next = higher(all, 2)) back.push(drawn(all = next));
  assert.deepEqual(back, [...seen].reverse().slice(1));
});

test('words become a point where there is nothing to stand under, and a heading going out', () => {
  assert.equal(drawn(deeper(page('h1 A\nword'), 1)!), 'h1 A\n- word');
  assert.equal(deeper(page('h1 A\n- word'), 1), null);
  assert.equal(drawn(higher(page('h1 A\n- word\n  - under'), 1)!), 'h1 A\nh2 word\n- under');
  assert.equal(drawn(higher(page('word'), 0)!), 'h1 word');
  assert.equal(higher(page('h1 A'), 0), null);
  assert.equal(deeper(page('h1 A'), 0), null, 'the first heading has nothing to go under');
  assert.equal(drawn(deeper(page('- a\n- b\n  - c'), 1)!), '- a\n  - b\n    - c');
});

test('a section goes past the next as a whole; out of the first, into the one before', () => {
  const move = (id: string, by: 1 | -1): string => { const all = page(essay), i = at(all, id), j = reach(all, i), to = step(all, i, by); if (to === null) return 'stays'; const own = all.slice(i, j), rest = [...all.slice(0, i), ...all.slice(j)]; rest.splice(to > i ? to - own.length : to, 0, ...own); return rest.map((r) => r.id).join(' '); };
  assert.equal(move('Water', -1), 'Light intro Water wet Edges hard one in one Lost gone End last');
  assert.equal(move('Edges', 1), 'Light intro Water wet Edges hard one in one Lost gone End last');
  assert.equal(move('Water', 1), 'Light intro Edges hard one in one Lost gone End last Water wet', 'into the next larger section, after what it says');
  assert.equal(move('End', -1), 'End last Light intro Edges hard one in one Lost gone Water wet');
  assert.equal(move('Edges', -1), 'stays');
  assert.equal(move('hard', -1), 'Light intro hard Edges one in one Lost gone Water wet End last');
  assert.equal(move('hard', 1), 'Light intro Edges one in one hard Lost gone Water wet End last');
  assert.equal(move('gone', 1), 'Light intro Edges hard one in one Lost Water gone wet End last');
});

test('a section is let go between sections, as large as fits there', () => {
  const all = page(essay);
  assert.deepEqual(seams(all).map((i) => all[i]?.id ?? 'the end'), ['Light', 'Edges', 'Lost', 'Water', 'End', 'the end']);
  assert.deepEqual(sizes(all, at(all, 'Water')), [2, 4]);
  assert.deepEqual(sizes(all, at(all, 'End')), [1, 3]);
  assert.deepEqual(sizes(all, 0), [1, 1]);
});

test('numbers run through a list and begin again', () => {
  assert.deepEqual([...numbers(page('1 a\n1 b\n  1 x\n  1 y\n1 c\nwords\n1 d')).entries()].map(([k, v]) => `${k}${v}`), ['a1', 'b2', 'x1', 'y2', 'c3', 'd1']);
});
