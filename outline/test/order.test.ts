import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesFor, placesWithin, type Kept, type Root, type Standing } from '../ui/order.ts';

test('lines keep their places, and only what moved gets a new one', () => {
  let kept = new Map<string, Kept>();
  const lay = (s: string): string[] => {
    const lines: Standing[] = s.split(' ').map((x) => ({ id: x.replace(/>/g, ''), depth: x.length - x.replace(/>/g, '').length })), now = placesFor(lines, (id) => kept.get(id));
    const moved = [...now].filter(([id, k]) => kept.get(id)?.pos !== k.pos || kept.get(id)?.up !== k.up).map(([id]) => id);
    // Read back in order, it is the same page.
    const under = (up: string, d: number): string[] => [...now].filter(([, k]) => k.up === up).sort((a, b) => (a[1].pos < b[1].pos ? -1 : 1)).flatMap(([id]) => ['>'.repeat(d) + id, ...under(id, d + 1)]);
    assert.equal(under('', 0).join(' '), lines.map((l, i) => '>'.repeat(Math.min(l.depth, i ? 9 : 0)) + l.id).join(' '));
    kept = now;
    return moved;
  };
  lay('a b c d e');
  assert.deepEqual(lay('a b x c d e'), ['x']);
  assert.deepEqual(lay('b x c d a e'), ['a']);
  assert.deepEqual(lay('b x >c >>d a e'), ['c', 'd']);
  assert.deepEqual(lay('b x >c >>d a e'), []);
  assert.deepEqual(lay('e b x >c >>d a'), ['e']);
});

test('a line by itself keeps its place, and what is written after it stays with it', () => {
  const stand = (s: string): Standing[] => s.split(' ').map((x) => ({ id: x.replace(/>/g, ''), depth: x.length - x.replace(/>/g, '').length }));
  const page = placesFor(stand('a b >c >d e H p q K r'), () => undefined), had = (id: string): Kept | undefined => page.get(id), at = (id: string): string => page.get(id)!.pos;
  const root = (id: string, heads: boolean, next: string): Root => ({ id, up: page.get(id)!.up, heads, next: { id: next, pos: at(next) } });
  // Under a line that is no heading, all of it is under that line, however it looks by itself.
  const note = placesWithin(root('b', false, 'e'), stand('b c d x >y'), had);
  assert.deepEqual([...note.keys()], ['c', 'd', 'x', 'y']);
  assert.deepEqual(note.get('c'), page.get('c')); assert.deepEqual(note.get('d'), page.get('d'));
  assert.equal(note.get('x')!.up, 'b'); assert.ok(note.get('x')!.pos > at('d')); assert.equal(note.get('y')!.up, 'x');
  // What a heading says stands beside it, before the next heading.
  const part = placesWithin(root('H', true, 'K'), stand('H p x q >y z'), had);
  assert.deepEqual([...part.keys()].sort(), ['p', 'q', 'x', 'y', 'z']);
  assert.equal(part.get('p')!.pos, at('p')); assert.equal(part.get('q')!.pos, at('q'));
  assert.ok(at('p') < part.get('x')!.pos && part.get('x')!.pos < at('q'));
  assert.equal(part.get('y')!.up, 'q');
  assert.deepEqual([part.get('z')!.up, at('q') < part.get('z')!.pos, part.get('z')!.pos < at('K')], ['', true, true]);
  // The same for one that is itself under another line.
  const deep = placesFor(stand('a >H >>s >p >K b'), () => undefined), in_ = placesWithin({ id: 'H', up: 'a', heads: true, next: { id: 'K', pos: deep.get('K')!.pos } }, stand('H >s p n'), (id) => deep.get(id));
  assert.deepEqual([in_.get('s'), in_.get('p'), in_.get('n')!.up], [deep.get('s'), deep.get('p'), 'a']);
  assert.ok(deep.get('p')!.pos < in_.get('n')!.pos && in_.get('n')!.pos < deep.get('K')!.pos);
});
