// Outlines as several apps share them: what a file of them may say, which of two changes counts, how the words of a block
// are ours, and how two orders of the same lines become one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreed, calm, headed, seated, type Heads, type Seat, type Their } from '../core/agree.ts';
import { squash } from '../core/bits.ts';
import { blockText, heard, into, isOn, pathOf, pathsIn, pathTo, piecesIn, told, tree, whole, type Block, type Piece } from '../core/blocks.ts';
import { plain } from '../core/words.ts';
import { dice } from './beside.ts';

const T = 1_700_000_000_000, at = (n: number, who = 'other'): string => `${String(T + n).padStart(16, '0')}-0000-${who}`;
const block = (id: string, f: Record<string, unknown> = {}, n = 0): Block => ({ id, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, [v, at(n)]])) }) as Block;
const piece = (...all: Block[]): Piece => ({ id: 'gears-0001', made: T, f: { title: ['Gears', at(0)], state: ['draft', at(0)], outline: [true, at(0)] }, b: new Map(all.map((b) => [b.id, b])) });
const file = (b: unknown, more: object = {}): string => JSON.stringify({ format: 'outlines/1', app: 'x', name: 'Another', at: new Date(T).toISOString(), pieces: { 'gears-0001': { id: 'gears-0001', made: T, f: { title: ['Gears', at(0)], state: ['draft', at(0)], outline: [true, at(0)] }, b, vers: {} } }, ...more });
const read = (p: Piece): string[] => tree(p).map(({ b, depth }) => '>'.repeat(depth) + b.id);

test('a file is read for what can be, and what cannot is left out of it, not the rest with it', () => {
  const said = piecesIn(file({
    a: { id: 'a', kind: ['p', at(1)], text: ['good', at(1)], pos: ['I!', at(1)], parent: [7, at(1)] },
    b: { id: 'b', kind: ['script', at(1)], text: [{}, at(1)], gone: [false, 'yesterday'] },
    'no such name!': { id: 'no such name!', text: ['x', at(1)] }, c: 'x', d: { id: 'd', emb: [['x'], at(1)], pics: [[{ path: 1 }], at(1)], drop: [true, at(1)] },
  }, { withheld: ['a', 7, 'no such name!'] }), T)!;
  const p = said.all.get('gears-0001')!;
  assert.deepEqual([...p.b.values()], [{ id: 'a', kind: ['p', at(1)], text: ['good', at(1)] }, { id: 'b' }, { id: 'd', drop: [true, at(1)] }]);
  assert.deepEqual([said.name, [...said.held], isOn(p)], ['Another', ['a'], true]);
  for (const x of ['', '{"format":"outlines/1"', '[]', '{"format":"outlines/2","pieces":{}}', 'null']) assert.equal(piecesIn(x), null, x);
  assert.equal(piecesIn(JSON.stringify({ format: 'outlines/1', pieces: { short: { id: 'short', f: {}, b: {} }, 'other-0001': { id: 'another-01', f: {}, b: {} }, constructor: { id: 'constructor', f: { title: ['x', at(0)] } } } }), T)!.all.size, 1, 'only under a name that a page can have, and its own');
});

test('a change that is dated further ahead than a clock may be off waits, and only that one', () => {
  const said = piecesIn(file({ a: { id: 'a', text: ['later', at(3_600_000)], kind: ['li', at(60_000)] } }), T)!;
  assert.deepEqual(said.all.get('gears-0001')!.b.get('a'), { id: 'a', kind: ['li', at(60_000)] });
  assert.equal(said.wait, 3_600_000 - 5 * 60_000);
  assert.equal(piecesIn(file({ a: { id: 'a', text: ['later', at(3_600_000)] } }), T + 3_300_001)!.all.get('gears-0001')!.b.get('a')!.text![0], 'later');
});

test('the later change to a field counts, whichever file is read first; at the very same time the one that says more', () => {
  const a = (): Piece => piece(block('x', { text: 'one', kind: 'p' }, 1), { ...block('y', { text: 'here' }, 1), pos: ['k', at(9)] }), b = (): Piece => piece({ ...block('x', { kind: 'li' }, 2), text: ['two', at(1, 'zz')] }, block('z', { text: 'new' }, 1));
  const one = a(), two = b();
  assert.ok(into(one, b())); assert.ok(into(two, a())); assert.ok(!into(one, two), 'nothing of it is new then');
  const all = (p: Piece): string[] => [...p.b.keys()].sort().map((id) => blockText(p.b.get(id)!));
  assert.deepEqual(all(one), all(two));
  assert.deepEqual([one.b.get('x')!.text![0], one.b.get('x')!.kind![0], one.b.get('y')!.pos![0], one.b.size], ['two', 'li', 'k', 3]);
  const same = (x: unknown, y: unknown): unknown => { const p = piece(block('e', { emb: x }, 1)), q = piece(block('e', { emb: y }, 1)); into(p, q); into(q, p); assert.deepEqual(p.b.get('e'), q.b.get('e')); return p.b.get('e')!.emb![0]; };
  assert.deepEqual(same({ kind: 'note', text: 'z' }, { kind: 'file', path: 'a' }), { kind: 'file', path: 'a' });
  assert.deepEqual(same({ kind: 'note', text: 'a' }, { kind: 'note', text: 'b' }), { kind: 'note', text: 'b' });
});

test('blocks are read under what they stand under, by their place and then their name; none is lost to a loop or to one that is gone', () => {
  assert.deepEqual(read(piece(block('b', { pos: 'm' }), block('a', { pos: 'm' }), block('c', { parent: 'b', pos: 'z' }), block('d', { parent: 'b', pos: 'c' }), block('e'))), ['e', 'a', 'b', '>d', '>c']);
  assert.deepEqual(read(piece(block('a', { gone: true }), block('b', { parent: 'a' }), block('c', { parent: 'nowhere' }), block('d', { parent: 'c' }))), ['b', 'c', '>d']);
  assert.deepEqual(read(piece(block('a', { parent: 'b' }), block('b', { parent: 'a' }), block('c', { parent: 'c' }), block('d', { parent: 'a' }))), ['a', 'b', 'c', 'd']);
  const deep = piece(...Array.from({ length: 5000 }, (_, i) => block(`x${i}`, { parent: i ? `x${i - 1}` : '' })));
  assert.equal(tree(deep).length, 201, 'and nobody writes that deep');
});

test('a question nobody has answered is not shown when it says so of itself', () => {
  const asks = { kind: 'e', emb: { kind: 'application', text: 'Why?' }, drop: true, pos: 'b' };
  assert.deepEqual(read(piece(block('a', { pos: 'a' }), block('q', asks), block('empty', { drop: true, pos: 'c' }), block('h', { kind: 'h', pos: 'd' }), block('z', { text: 'x', pos: 'e' }))), ['a', 'h', 'z']);
  assert.deepEqual(read(piece(block('q', asks), block('p', { text: 'because', pos: 'c' }))), ['q', 'p']);
});

test('words come over as what they are, and go back the same', () => {
  const of = (to: string): { name: string; href?: string } => (to === 't:clockaaaaa' ? { name: 'A clock', href: 'https://clocks.localhost/a_(b)' } : { name: 'Toys' });
  for (const [ours, theirs, back = ours] of [
    ['**bold**, _italic_, ~~struck~~ and `code`', '**bold**, *italic*, ~~struck~~ and `code`'], ['[a page](https://a.localhost/x_y)', '[a page](https://a.localhost/x_y)'],
    ['2 \\* 4 = 8, snake\\_case, a\\[0\\]', '2 \\* 4 = 8, snake_case, a\\[0\\]', '2 \\* 4 = 8, snake_case, a\\[0\\]'],
    ['==marked== and {1.4|large}', 'marked and large', 'marked and large'], ['see [[l:toysaaaaaa]] and [[t:clockaaaaa]]', 'see Toys and [A clock](https://clocks.localhost/a_%28b%29)', 'see Toys and [A clock](https://clocks.localhost/a_%28b%29)'],
    ['one\ntwo', 'one\ntwo'], ['[bad](javascript:alert)', 'bad', 'bad'],
  ] as [string, string, string?][]) {
    assert.equal(squash(plain(told(ours, of))), squash(plain(theirs)), ours);
    assert.equal(squash(plain(heard(told(ours, of)))), squash(plain(back)), ours);
  }
  assert.equal(told('**bold**, _italic_, ~~struck~~ and `code`').replaceAll('_', '*'), '**bold**, *italic*, ~~struck~~ and `code`');
  assert.equal(told('see [[t:clockaaaaa]]', of), 'see [A clock](https://clocks.localhost/a_%28b%29)');
  // A document of the hub's is an address without anything before it there; which part of it, there is no word for.
  assert.equal(told('[gears](hub:Gauntlet/VII%20%281%29.html#ratio)'), '[gears](Gauntlet/VII%20%281%29.html)');
  assert.equal(told(heard('[gears](Gauntlet/VII%20%281%29.html), and more')), '[gears](Gauntlet/VII%20%281%29.html), and more');
  assert.equal(whole('**one** **two**'), '**one two**');
});

test('whatever signs stand among words, none of the words is lost on the way', () => {
  const r = dice(7), BITS = ['a', 'word', ' ', '  ', '*', '**', '_', '__', '~~', '`', '[', ']', '(', ')', '\\', '==', '\n', '[x](https://a.localhost/b)', '**b**', '_i_', 'é', '1.', '- ', '#'];
  for (let i = 0; i < 6000; i++) {
    const words = Array.from({ length: 1 + r.int(9) }, () => r.of(BITS)).join('');
    // Only the words of a link cannot have square brackets there.
    const round = (t: string): string => squash(plain(t)).replaceAll('[', '(').replaceAll(']', ')');
    assert.equal(round(heard(told(words))), round(words), JSON.stringify([words, told(words)]));
    assert.equal(told(heard(told(words))), told(whole(words)), `${JSON.stringify(words)} would never come to rest`);
  }
});

test('a file of the hub is an address of its own there, and is known by it here', () => {
  for (const path of ['Gauntlet/VII-M82.html', 'Refs/wheel (1).png', 'a b/ü#1?.md', '100%/x.txt']) { assert.equal(pathOf(pathTo(path)), path); assert.deepEqual(pathsIn(`see [this](${pathTo(path)}).`), [path]); }
  assert.deepEqual(['https://a.localhost/x', 'mailto:a@b', '#part', '../a/b.md', '%zz'].map(pathOf), ['', '', '', 'a/b.md', '']);
});

const never = '', seats = (s: string, when: Record<string, string> = {}): Seat[] => { const way: string[] = []; return s.split(' ').map((x) => { const depth = x.lastIndexOf('>') + 1, id = x.slice(depth); way.length = depth; const up = way.at(-1) ?? ''; way.push(id); return { id, up, at: when[id] ?? never }; }); };
const their = (s: string, when: Record<string, string> = {}): Their[] => seats(s, when).map((x) => ({ ...x, told: '1' }));
const both = (a: Seat[], b: Their[]): string => { const depth = new Map([['', -1]]); return agreed(a, b).map(({ id, up }) => { depth.set(id, depth.get(up)! + 1); return '>'.repeat(depth.get(id)!) + id; }).join(' '); };

test('one side moves a line and the other moves another: both stand where they were put', () => {
  assert.equal(both(seats('b a c d e', { b: '5' }), their('a b c e d', { e: '6' })), 'b a c e d');
  assert.equal(both(seats('a new b c', { new: '5' }), their('a b hers c', { hers: '5' })), 'a new b hers c');
  assert.equal(both(seats('a x y b', { x: '5', y: '5' }), their('b a', { b: '6' })), 'b a x y', 'what was put after a line goes along with it');
  assert.equal(both(seats('a b >c', { c: '4' }), their('a >c b', { c: '7' })), 'a >c b', 'where a line was put last is where it stands');
  assert.equal(both(seats('a >b', { b: '4' }), their('b >a', { a: '7' })), 'a >b', 'of two that are under each other one has to give way');
});

test('every line of both sides is there once, under one that is there, whatever was moved', () => {
  const r = dice(3), order = (ids: string[]): Seat[] => { const out: Seat[] = [], go = (left: string[], up: string): void => { while (left.length) { const id = left.shift()!, n = r.is(.3) ? r.int(left.length + 1) : 0; out.push({ id, up, at: r.is(.5) ? String(r.int(9)) : never }); go(left.splice(0, n), id); } }; go([...ids], ''); return out; };
  for (let i = 0; i < 3000; i++) {
    const ids = Array.from({ length: 1 + r.int(9) }, (_, n) => `x${n}`), mixed = (): string[] => ids.filter(() => r.is(.85)).sort(() => r.int(3) - 1), a = order(mixed()), b = order(mixed()).map((x) => ({ ...x, told: x.at }));
    const all = agreed(a, b), seen = new Set(['']);
    for (const { id, up } of all) { assert.ok(seen.has(up), `${id} comes before ${up}`); assert.ok(!seen.has(id), `${id} twice`); seen.add(id); }
    assert.equal(seen.size - 1, new Set([...a, ...b].map((x) => x.id)).size);
  }
});

test('of lines that have another order there, those that were put somewhere first stay, and what was moved last is moved', () => {
  const nth = new Map([['a', 0], ['c', 1], ['d', 2], ['b', 3]]);
  assert.deepEqual(calm(['a', 'b', 'c', 'd'], nth, (id) => ({ b: '9' })[id] ?? '1'), ['a', 'c', 'd']);
  assert.deepEqual(calm(['a', 'b', 'c', 'd'], nth, (id) => ({ c: '8', d: '9' })[id] ?? '1'), ['a', 'b']);
});

test('what follows a heading here stands under it there; and a heading that someone moved in or out there is as large here as that needs', () => {
  const size: Record<string, number> = { A: 1, B: 2, C: 1, D: 2 }, said: Record<string, string> = {}, h: Heads = { rank: (id) => size[id] ?? 0, up: (id) => said[id] ?? null, later: () => true };
  const met = (ids: string): { id: string; up: string; by: 'ours' }[] => ids.split(' ').map((id) => ({ id, up: '', by: 'ours' }));
  assert.deepEqual([...headed(met('x A a B b C c'), h).up], [['x', ''], ['A', ''], ['a', 'A'], ['B', 'A'], ['b', 'B'], ['C', ''], ['c', 'C']]);
  said.C = 'B';
  const now = headed(met('A a B b C c D'), h);
  assert.deepEqual([now.up.get('C'), now.up.get('c'), now.rank.get('C'), now.up.get('D')], ['B', 'C', 3, 'A']);
});

test('lines that have places in order keep them, and only the others are given new ones', () => {
  assert.deepEqual(seated([{ has: 'b' }, { has: 'd' }, { has: 'f' }]), ['b', 'd', 'f']);
  assert.deepEqual(seated([{ has: 'b' }, { likes: 'c' }, { has: 'd' }]), ['b', 'c', 'd']);
  const r = dice(11);
  for (let i = 0; i < 3000; i++) {
    const all = Array.from({ length: 1 + r.int(12) }, () => ({ has: r.is(.7) ? r.of([...'bcdefgh', 'bb', 'cz', 'i0']) : undefined, likes: r.is(.5) ? r.of([...'bdfh']) : undefined })), pos = seated(all);
    assert.ok(pos.length === all.length && pos.every((p, n) => /^[0-9a-z]{1,200}$/.test(p) && (!n || pos[n - 1] < p)), JSON.stringify([all, pos]));
  }
});
