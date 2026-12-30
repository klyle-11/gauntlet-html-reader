import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { itemIn, itemOf, leaves, opened } from '../core/item.ts';
import { leaving, toMd, toText, type Knows } from '../core/out.ts';
import { also } from '../core/place.ts';
import type { Op } from '../core/model.ts';
import { Store } from '../core/store.ts';

const stores: [Store, string][] = [];
const fresh = (): Store => { const dir = mkdtempSync(join(tmpdir(), 'outline-')), s = new Store(dir, 'test-1'); stores.push([s, dir]); return s; };
after(() => { for (const [s, dir] of stores) { s.close(); rmSync(dir, { recursive: true, force: true }); } });
const POS = 'abcdefghijklmnopqrstuvwxyz';
/** Outlines, each with its lines: "  words" is one step in, "# words" a heading; a line's name is its outline's and its number. */
function made(all: Record<string, string[]>): Store {
  const s = fresh(), ops: Op[] = [];
  Object.entries(all).forEach(([name, lines], n) => {
    const over: string[] = [], id = name.padEnd(8, '0');
    if (!/^d:/.test(name)) ops.push(['place', id, { name: name[0].toUpperCase() + name.slice(1), pos: POS[n + 1] }]);
    lines.forEach((l, i) => {
      const depth = /^ */.exec(l)![0].length / 2, open = l.trim()[0] === '+', said = l.trim().replace(/^\+/, ''), h = /^(#+) /.exec(said)?.[1].length, me = `${name.replace(/\W/g, '')}${i}`;
      over.length = depth; over.push(me);
      ops.push(['line', me, { page: /^d:/.test(name) ? name : `l:${id}`, up: over[depth - 1] ?? '', pos: POS[i + 1], look: h ? `h${h}` : /^- /.test(said) ? 'li' : '', words: said.replace(/^(#+|-) /, '').replace(/\[\[(\w+)\]\]/g, (_, x: string) => `[[l:${x.padEnd(8, '0')}]]`), open }]);
    });
  });
  s.change(ops);
  return s;
}
const knows = (s: Store): Knows => ({ thing: () => undefined, name: (to) => s.libraries.get(to.slice(2))?.name ?? '', picture: () => null });
const seen = (s: Store, page: string, had = new Set([page])): string[] => opened(s, s.page(page), had).map((x) => '  '.repeat(x.base + x.depth) + x.line.words.replace(/\[\[l:(\w+?)0*\]\]/g, '<$1>'));
const md = (s: Store, page: string): string => toMd(leaving(knows(s), leaves(s, page), { title: 'Book' }), () => '').trim();

test('an outline stands in another as one line that begins with its name', () => {
  const s = made({ blue: ['lapis', '# Sky', 'cobalt'], book: ['[[blue]]', '[[blue]] needs the sky part', 'see [[blue]]', 'nothing'] });
  assert.deepEqual(s.page('l:book0000').map(({ line }) => itemOf(s, line.words)), ['l:blue0000', 'l:blue0000', '', '']);
  // A bold name is a name; one that was thrown away is only words.
  assert.equal(itemOf(s, '**[[l:blue0000]]**'), 'l:blue0000');
  s.change([['place', 'blue0000', { gone: 5 }]]);
  assert.equal(itemOf(s, '[[l:blue0000]]'), '');
});

test('opened, its own lines stand under it: the same ones, and what is under the line there comes after them', () => {
  const s = made({ blue: ['lapis', '  from Afghanistan', 'cobalt'], book: ['first', '+[[blue]]', '  said of it here', 'last'] });
  assert.deepEqual(seen(s, 'l:book0000'), ['first', '<blue>', '  lapis', '    from Afghanistan', '  cobalt', '  said of it here', 'last']);
  assert.deepEqual(opened(s, s.page('l:book0000'), new Set()).map((x) => [x.on, x.host]).slice(1, 6), [['', ''], ['l:blue0000', 'book1'], ['l:blue0000', 'book1'], ['l:blue0000', 'book1'], ['', '']]);
  s.change([['line', 'blue2', { words: 'cobalt, 1802' }]]);
  assert.equal(seen(s, 'l:book0000')[4], '  cobalt, 1802');
  // Its place on another page is closed or open there by itself.
  const { ops, made: [there] } = also(s, ['book1'], { page: 'd:2026-12-26' });
  s.change([...ops, ['line', 'book1', { open: false }]]);
  assert.deepEqual([seen(s, 'l:book0000').length, s.line(there)!.open], [4, true]);
});

test('outlines in outlines in outlines; none stands open in itself, and each once on a page', () => {
  const s = made({ a: ['one', '+[[b]]', 'two'], b: ['+[[c]]', 'three'], c: ['four', '+[[a]]', '+[[b]]'], 'd:2026-12-26': ['+[[c]]', '+[[c]]'] });
  assert.deepEqual(seen(s, 'l:a0000000'), ['one', '<b>', '  <c>', '    four', '    <a>', '    <b>', '  three', 'two']);
  assert.deepEqual(seen(s, 'd:2026-12-26', new Set()), ['<c>', '  four', '  <a>', '    one', '    <b>', '      <c>', '      three', '    two', '  <b>', '<c>']);
});

test('an outline says which outlines it is an item of', () => {
  const s = made({ blue: ['lapis'], book: ['[[blue]]', '[[blue]] again'], notes: ['see [[blue]]', '  [[blue]]'], self: ['x'] });
  s.change([['line', 'self1', { page: 'l:self0000', words: '[[l:self0000]]' }]]);
  assert.deepEqual(itemIn(s, 'l:blue0000'), [{ page: 'l:book0000', line: 'book0' }, { page: 'l:notes000', line: 'notes1' }]);
  assert.deepEqual(itemIn(s, 'l:self0000'), []);
});

test('it leaves as a section of what it stands in, its own headings below that; closed, as its name', () => {
  const s = made({ blue: ['lapis', '# Sky', 'cobalt', '## Noon', 'thin'], green: ['moss'], book: ['# Colours', 'What there is.', '+[[blue]]', '+[[green]]', '# Forms', '[[green]]', 'after'] });
  assert.equal(md(s, 'l:book0000'), '# Book\n\n## Colours\n\nWhat there is.\n\n### Blue\n\nlapis\n\n#### Sky\n\ncobalt\n\n##### Noon\n\nthin\n\n### Green\n\nmoss\n\n## Forms\n\nGreen\n\nafter');
  // A book that is only its chapters, one in another.
  const t = made({ one: ['a', '+[[two]]'], two: ['# Deep', 'b'], book: ['+[[one]]'] });
  assert.equal(md(t, 'l:book0000'), '# Book\n\n## One\n\na\n\n### Two\n\n#### Deep\n\nb');
});

test('what follows it is never read as a part of it, and one of a list stays one of the list', () => {
  // Plain lines set in under a line are its points, as they stand in the page.
  const s = made({ blue: ['lapis', '# Sky', 'cobalt'], book: ['+[[blue]]', 'and back to the book', '- one', '+- [[sky]]'], sky: ['one', '# Two'] });
  assert.equal(toText(leaving(knows(s), leaves(s, 'l:book0000'), {})).trim(), 'Blue\n\n    - lapis\n    - Sky\n    - cobalt\n\nand back to the book\n\n- one\n- Sky\n    - one\n    - Two');
  const t = made({ blue: ['lapis', '- cobalt'], list: ['- one', '- x', '- three'] });
  t.change([['line', 'list1', { words: '[[l:blue0000]]', open: true }]]);
  assert.equal(toMd(leaving(knows(t), leaves(t, 'l:list0000'), {}), () => '').trim(), '- one\n- Blue\n  - lapis\n  - cobalt\n- three');
});
