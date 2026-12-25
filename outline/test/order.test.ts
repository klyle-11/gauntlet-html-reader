import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesFor, type Kept, type Standing } from '../ui/order.ts';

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
