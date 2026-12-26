// Sizes: of a line, of some words in it, of the pictures in a row. Each place has its own, they leave with the page, and
// come back in from other apps.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pieces } from '../core/in.ts';
import { clean, EMPTY, type Thing } from '../core/model.ts';
import { leaving, row, toHtml, toMd, toText, type Knows, type Leaf } from '../core/out.ts';
import { toDocx, toRtf } from '../core/docx.ts';
import { also, changed } from '../core/place.ts';
import { Store } from '../core/store.ts';
import { joined, lanes, near, part, px, relaid, settled, stepped, widened, without } from '../core/size.ts';
import { plain, read, write } from '../core/words.ts';

const sum = (all: number[]): number => all.reduce((n, x) => n + x, 0), round = (all: number[]): number[] => all.map((x) => Math.round(x * 1000) / 1000);

test('words of another size are written in the line, and read back the same', () => {
  const runs = [{ text: 'a ' }, { text: 'large', z: 1.5 }, { text: ' and ' }, { text: 'bold large', b: true, z: 2 }, { text: ' {1.5|not a size} [x](y)' }];
  assert.equal(write(runs), 'a {1.5|large} and {2|**bold large**} \\{1.5|not a size\\} \\[x\\](y)');
  assert.deepEqual(read(write(runs)), runs);
  assert.equal(plain(write(runs)), 'a large and bold large {1.5|not a size} [x](y)');
  // With a link, a mark and code in it, and a sign that closes nothing.
  const all = [{ text: 'see ', z: 1.3 }, { text: 'this }', z: 1.3, href: 'https://a.b/c' }, { text: 'code}', c: true, z: 1.3 }, { text: ' {2|' }];
  assert.deepEqual(read(write(all)), all);
  assert.deepEqual(read('{3|open'), [{ text: '{3|open' }]);
  assert.deepEqual(read('{ "a": 1 }'), [{ text: '{ "a": 1 }' }]);
});

test('a width is a part of the column with its gap: two halves fill it, and so do a third and two thirds', () => {
  for (const all of [[.5, .5], [1 / 3, 2 / 3], [.25, .25, .5], [1]]) assert.ok(Math.abs(sum(all.map((p) => px(p, 660))) + 6 * (all.length - 1) - 660) < 1e-9);
  assert.equal(Math.round(part(px(.4, 660), 660) * 1000), 400);
  assert.equal(near(.497, 660), .5); assert.equal(near(.46, 660), .46); assert.equal(near(.46, 660, [.455]), .455);
  assert.deepEqual(lanes([.5, .5, .3, .3, .5, 1]), [[0, 1], [2, 3], [4], [5]]);
});

test('pulled by its side, the next one gives way and the row stays full; made larger, all of the row does', () => {
  assert.deepEqual(round(widened([.5, .5], 0, .7)), [.7, .3]);
  assert.deepEqual(round(widened([.5, .5], 0, .2)), [.2, .8]);
  assert.deepEqual(round(widened([.3, .3, .4], 0, .75)), [.75, .1, .15]);
  assert.deepEqual(round(widened([.3, .3], 0, .6)), [.6, .3], 'the room there is, is taken first');
  assert.deepEqual(round(widened([.4], 0, .8)), [.8]);
  assert.deepEqual(round(widened([.4], 0, 1.6, { most: 1.4 })), [1.4]);
  // The last of a row has nothing after it: it goes as far as there is room.
  assert.deepEqual(round(widened([.5, .3], 1, .9)), [.5, .5]);
  assert.deepEqual(round(widened([.4, .4, .2], 0, .7, { all: true })), [.7, .175, .125]);
  assert.deepEqual(round(widened([.5, .5], 1, .95, { all: true })), [.5, .95], 'and then it has a row of its own');
  for (let i = 0; i < 400; i++) {
    const n = 1 + i % 5, raw = Array.from({ length: n }, (_, k) => .1 + ((i * 7 + k * 13) % 17) / 17), parts = raw.map((x) => x / sum(raw)), k = i % n, to = ((i * 31) % 100) / 100, out = widened(parts, k, to);
    assert.ok(out.every((x) => x >= .0999 || parts.some((p) => p < .1)), JSON.stringify({ parts, k, to, out }));
    if (n > 1 && k < n - 1) assert.ok(Math.abs(sum(out) - 1) < 1e-9, JSON.stringify({ parts, k, to, out }));
  }
});

test('words stop at the size of the rest, and go up and down by the same steps', () => {
  assert.deepEqual([.97, 1.04, 1.06, .9, 1.234, 40, .1].map(settled), [1, 1, 1.06, .9, 1.23, 8, .5]);
  assert.deepEqual([stepped(1, 1), stepped(1.15, 1), stepped(1.15, -1), stepped(1.2, -1), stepped(.93, 1), stepped(8, 1), stepped(.5, -1)], [1.15, 1.3, 1, 1.15, 1, 8, .5]);
});

test('a picture put among others that were made a size has room made for it, and what it leaves is taken', () => {
  assert.deepEqual(round(joined([.5, .5], 1, [0])), [.333, .333, .333]);
  assert.deepEqual(round(joined([.75, .25], 2, [0])), [.5, .167, .333]);
  assert.deepEqual(round(joined([.4], 1, [0])), [.4, .5], 'one that fits takes nothing from the other');
  assert.deepEqual(round(joined([.4], 1, [.6])), [.4, .6], 'and is as large as it was');
  assert.deepEqual(round(joined([], 0, [0, 0])), [.5, .5]);
  assert.deepEqual(round(joined([.5, .5, .4, .6], 2, [0], 2)), [.5, .5, .333, .267, .4], 'before the first of a row, it stands in that row');
  assert.deepEqual(round(without([.7, .3, .4, .2, .4], 0)), [1, .4, .2, .4]);
  assert.deepEqual(round(without([.7, .3, .4, .2, .4], 3)), [.7, .3, .4, .4], 'in the last row nothing has to be filled');
  const said = (now: string, carried: string, by: string): number[] => round(Object.values(relaid([...'abcde'], { a: .7, b: .3, c: .4, d: .2, e: .4 }, [...now], [...carried], by)));
  assert.deepEqual(said('bacde', 'a', 'b'), [.588, .412, .4, .2, .4], 'changed about in its row');
  assert.deepEqual(said('bcdea', 'a', 'e'), [1, .235, .118, .235, .412], 'carried to the row below');
  assert.deepEqual(said('bcde', 'a', ''), [1, .4, .2, .4]);
  assert.deepEqual(relaid(['a', 'b'], {}, ['b', 'a'], ['a'], 'b'), {}, 'none made a size by hand: they are laid out as they fit');
});

test('a size belongs to the place: the same line and picture are as large elsewhere as they are made there', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'size-')), s = new Store(dir, 'test-1');
  t.after(() => { s.close(); rmSync(dir, { recursive: true, force: true }); });
  const d = 'd:2026-05-01', l = 'l:library1';
  s.change([['place', 'library1', { name: 'Study', pos: 'i', made: 1 }], ['thing', 'picture1', { kind: 'picture', w: 800, h: 600, made: 1 }], ['line', 'line0001', { page: d, pos: 'i', words: 'a caption', things: ['picture1'], size: 1.4, wide: { picture1: .4 }, made: 1 }]]);
  const { ops, made } = also(s, ['line0001'], { page: l });
  s.change(ops);
  const there = (): { size: number; wide: object } => { const { size, wide } = s.line(made[0])!; return { size, wide }; };
  assert.deepEqual(there(), { size: 1.4, wide: { picture1: .4 } }, 'it comes as it was');
  s.change(changed(s, made[0], { size: 2, wide: { picture1: 1 } }));
  assert.deepEqual(there(), { size: 2, wide: { picture1: 1 } });
  assert.equal(s.line('line0001')!.size, 1.4); assert.deepEqual(s.line('line0001')!.wide, { picture1: .4 });
  // It is still the same line: what is said in the one is said in the other.
  s.change(changed(s, 'line0001', { words: 'another caption' }));
  assert.equal(s.line(made[0])!.words, 'another caption');
});

test('from a file, only sizes that can be are taken', () => {
  assert.deepEqual(clean('line', { size: 1.5, wide: { good1: .5, 'bad id!': .5, zero: 0, huge: 40, word: 'x', gone: null } }), { size: 1.5, wide: { good1: .5 } });
  assert.deepEqual(clean('line', { size: 40, wide: [1, 2] }), {}); assert.deepEqual(clean('line', { size: '2', wide: 'x' }), {});
  assert.equal(EMPTY.line().size, 1); assert.deepEqual(EMPTY.line().wide, {});
  // One frozen object stands for no widths: nobody can write in it.
  assert.throws(() => { EMPTY.line().wide.x = 1; });
});

const picture = (id: string, w: number, h: number): Thing => ({ ...EMPTY.thing(), id, kind: 'picture', w, h, made: 1 }), things = new Map([picture('one', 800, 400), picture('two', 400, 400)].map((t) => [t.id, t]));
const knows: Knows = { thing: (id) => things.get(id), name: () => '', picture: (t) => ({ mime: 'image/png', data: new Uint8Array([1, 2, 3]), w: t.w, h: t.h }) };
const leaf = (words: string, more: Partial<Leaf> = {}): Leaf => ({ words, look: '', depth: 0, things: [], ...more });

test('they leave with the page: in rich text, in Word and on a web page; text and Markdown have no sizes', () => {
  const l = leaving(knows, [leaf('all of it', { size: 1.5 }), leaf('some {2|words} of it'), leaf('large {2|larger}', { size: 1.5 }), leaf('Head', { look: 'h2', size: 1.5 }), leaf('', { things: ['one'], wide: { one: .5 } }), leaf('', { things: ['one', 'two'], wide: { one: .75, two: .25 } })]), html = toHtml(l, { src: () => 'x', wide: 600 });
  assert.match(html, /<p><span style="font-size:150%">all of it<\/span><\/p>/);
  assert.match(html, /some <span style="font-size:200%">words<\/span> of it/);
  assert.match(html, /<span style="font-size:150%">large <\/span><span style="font-size:300%">larger<\/span>/);
  assert.match(html, /<h2><span style="font-size:150%">Head<\/span><\/h2>/);
  assert.deepEqual([...html.matchAll(/width="(\d+)" height="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]), [[297, 149], [449, 224], [146, 146]]);
  const rtf = toRtf(l);
  assert.match(rtf, /\{\\fs35 all of it\}/); assert.match(rtf, /\{\\fs46 words\}/); assert.match(rtf, /\{\\fs69 larger\}/); assert.match(rtf, /\{\\fs41 Head\}/);
  const xml = toDocx(l).toString('latin1');
  assert.ok(xml.length > 1000);
  assert.equal(toText(l).includes('{'), false);
  assert.match(toMd(l), /^all of it\n\nsome words of it\n\nlarge larger\n\n## Head/);
  const three = row([{ w: 900, h: 600 }, { w: 900, h: 600 }, { w: 500, h: 500 }], 600, [2 / 3, 1 / 3, .5], 11);
  assert.ok(three[0].w + three[1].w + 22 <= 600.01 && three[0].w > 370, 'a number stands behind each and still they fit');
  assert.ok(Math.abs(three[0].w / three[1].w - 2.03) < .02 && Math.abs(three[0].w / three[0].h - 1.5) < .001, 'smaller together, and in their own shape');
  assert.deepEqual(row([{ w: 1600, h: 900 }, { w: 1600, h: 900 }, { w: 1600, h: 900 }, { w: 1600, h: 900 }], 600).map((s) => Math.round(s.w)), [297, 297, 297, 297], 'and in as many rows as in the app');
  assert.deepEqual(row([{ w: 100, h: 50 }], 600, [1]).map((s) => [Math.round(s.w), Math.round(s.h)]), [[600, 300]]);
});

test('and come in again: by what the most of the words are', () => {
  const l = leaving(knows, [leaf('all of it, said at some length', { size: 1.5 }), leaf('some {2|words} of a longer line that has the usual size'), leaf('and another line of the usual size to be the most of it')]);
  const same = [{ size: 1.5, words: 'all of it, said at some length' }, { size: undefined, words: 'some {2|words} of a longer line that has the usual size' }, { size: undefined, words: 'and another line of the usual size to be the most of it' }];
  for (const came of [pieces({ html: toHtml(l, { src: () => 'x', wide: 600 }) }), pieces({ rtf: toRtf(l) })]) assert.deepEqual(came.map((p) => ({ size: p.size && Math.round(p.size * 10) / 10, words: p.words })), same);
  // Google Docs says a size of every word. The usual one is nothing; a heading has its own.
  const docs = '<p><span style="font-size:11pt">The usual words of a text, most of them.</span></p><p><span style="font-size:11pt">Then </span><span style="font-size:18pt">larger ones</span><span style="font-size:11pt"> in it, and on</span></p><h1><span style="font-size:20pt">A heading</span></h1><p><span style="font-size:22pt">Alone and large</span></p><p><span style="font-size:8pt">small print</span></p>';
  assert.deepEqual(pieces({ html: docs }).map((p) => [p.look, p.size ?? 1, p.words]), [['', 1, 'The usual words of a text, most of them.'], ['', 1, 'Then {1.64|larger ones} in it, and on'], ['h1', 1, 'A heading'], ['', 2, 'Alone and large'], ['', .73, 'small print']]);
  // A page where everything has one size has no sizes.
  assert.deepEqual(pieces({ html: '<p style="font-size:19px">one</p><p style="font-size:19px">two <code style="font-size:85%">x</code></p>' }).map((p) => [p.size, p.words]), [[undefined, 'one'], [undefined, 'two `x`']]);
});
