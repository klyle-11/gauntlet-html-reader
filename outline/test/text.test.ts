// A page as a text any app can open, and what was written in that text taken back to the page: only what differs is
// changed, and a line that was mended or moved there is still that line.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock, spread } from '../core/bits.ts';
import { Model, type Fields, type Op } from '../core/model.ts';
import { merged } from '../core/both.ts';
import { addresses, agree, isBorn, markOf, missing, owned, parts, sealed, taken, unsealed, written, type How, type Names, type Written } from '../core/text.ts';

const P = 'l:pageaaaaaa', clock = new Clock('test');
type Row = [depth: number, look: string, words: string, more?: Fields<'line'>];
const put = (m: Model, ...ops: Op[]): void => { for (const [kind, id, fields] of ops) m.take(clock.stamp(), kind, id, fields); };
/** A page of these lines; the first is line00, the next line01. */
function page(...rows: Row[]): Model {
  const m = new Model(), pos = spread(null, null, rows.length), over: string[] = [];
  put(m, ['place', 'gearsaaaaa', { name: 'Gears', pos: 'i' }], ['thing', 'clockaaaaa', { kind: 'picture', title: 'A clock (old)', file: 'Things/2026/A clock (old).jpg', made: 1 }], ['thing', 'quoteaaaaa', { kind: 'piece', title: 'Gear', url: 'https://example.com/wiki/Gear', words: 'The teeth of one\npush the teeth of the other.', made: 1 }],
    ['thing', 'tableaaaaa', { kind: 'piece', mime: 'table', words: 'What\tPrice\nOak\t£32\nScrews\t£7.50\nAll of it\t\\=', made: 1 }], ['thing', 'codeaaaaaa', { kind: 'piece', mime: 'code/ts', words: 'let a = 1;\n\nif (a) a++;', made: 1 }], ['thing', 'pageaaaaaa', { kind: 'page', title: 'Gear — an encyclopedia', url: 'https://example.com/wiki/Gear_(mechanics)', made: 1 }]);
  rows.forEach(([depth, look, words, more], i) => { over.length = depth; const id = `line${String(i).padStart(2, '0')}`; put(m, ['line', id, { page: P, up: over.at(-1) ?? '', pos: pos[i], look, words, made: 1, ...more }]); over.push(id); });
  return m;
}
const names = (m: Model): Names => ({
  page: (to) => (to[0] === 'l' ? m.libraries.get(to.slice(2))?.name ?? '' : to[0] === 'd' ? to.slice(2) : ''),
  name: (to) => (to[0] === 't' ? m.things.get(to.slice(2))?.title : to[0] === 'n' ? m.lines.get(to.slice(2))?.words : m.libraries.get(to.slice(2))?.name) ?? '',
  file: (t) => (t.file ? `../${t.file.replace(/[\s()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` : ''),
});
const how = (m: Model): How => ({ names: names(m), place: (n) => (n === 'Gears' ? 'l:gearsaaaaa' : /^\d{4}-\d\d-\d\d$/.test(n) ? `d:${n}` : null), thing: (a) => (a === 'IMG_1.jpg' ? 'clockaaaaa' : ''), now: 1000 });
const text = (m: Model): string => written(m, P, names(m)).text;
/** What the page is after this was made of its text. */
function edited(m: Model, make: (text: string) => string, was: Written = written(m, P, names(m))): Op[] { const { ops } = taken(m, P, was, make(was.text), how(m)); put(m, ...ops); return ops; }
const lines = (m: Model): string[] => m.page(P).map(({ line: l, depth }) => `${'  '.repeat(depth)}${l.id.length < 7 ? l.id.slice(4) : 'new'} ${l.look && `[${l.look}] `}${l.words}${l.things.map((t) => ` <${t.slice(0, 5)}>`).join('')}`.trimEnd());

const PLAN = (): Model => page([0, 'h1', 'A clock of oak'], [0, '', 'It has to **stand** by itself, see [[l:gearsaaaaa]].'], [1, '', 'one hand'], [1, '', 'no glass'], [0, 'li', 'wood'], [1, 'li', 'oak, 2 \\* 4 m'], [0, 'ol', 'saw'], [0, 'ol', 'glue'], [0, 'todo', 'buy screws', { done: true }], [0, 'todo', 'ask Ada'], [0, 'quote', 'Time is\nwhat a clock says.'], [0, '', '', { things: ['clockaaaaa'] }], [0, 'code:js', 'let x = 1;\nx++;'], [0, 'hr', ''], [0, '', '', { things: ['tableaaaaa'] }], [0, '', '# not a heading']);

test('a page is a text as anyone would write it', () => {
  assert.equal(text(PLAN()), `# A clock of oak

It has to **stand** by itself, see [[Gears]].
- one hand
- no glass
- wood
    - oak, 2 * 4 m
1. saw
2. glue
- [x] buy screws
- [ ] ask Ada

> Time is
> what a clock says.

![A clock (old)](../Things/2026/A%20clock%20%28old%29.jpg)

\`\`\`js
let x = 1;
x++;
\`\`\`

---

| What | Price |
| --- | --- |
| Oak | £32 |
| Screws | £7.50 |
| All of it | £39.50 |

\\# not a heading
`);
});

test('the text as it was written changes nothing', () => {
  const m = PLAN();
  assert.deepEqual(edited(m, (t) => t), []);
  // Nor do the empty lines, the ends of lines and the signs another app may prefer.
  assert.deepEqual(edited(m, (t) => `\ufeff${t.replace(/\n\n/g, '\n\n\n').replace(/^- (?=o|n)/gm, '* ').replace(/\n/g, '\r\n')}\r\n\r\n`), []);
});

test('a line that is mended, ticked, set in or moved is still that line, and nothing else is touched', () => {
  const m = PLAN(), before = lines(m);
  assert.deepEqual(edited(m, (t) => t.replace('no glass', 'no glass at all')), [['line', 'line03', { words: 'no glass at all' }]]);
  assert.deepEqual(edited(m, (t) => t.replace('[ ] ask Ada', '[x] ask Ada')), [['line', 'line09', { done: true }]]);
  assert.deepEqual(edited(m, (t) => t.replace('- wood\n', '- [ ] wood\n')), [['line', 'line04', { look: 'todo' }]]);
  assert.deepEqual(edited(m, (t) => t.replace('# A clock of oak', '## A clock of oak')), [['line', 'line00', { look: 'h2' }]]);
  const set = edited(m, (t) => t.replace('2. glue', '    - glue'));
  assert.deepEqual(set.map((o) => o[1]), ['line07', 'line07']); assert.equal(m.lines.get('line07')!.up, 'line06');
  const moved = edited(m, (t) => t.replace('- one hand\n', '').replace('- no glass at all\n', '- no glass at all\n- one hand\n'));
  assert.deepEqual(moved.map((o) => [/line0[23]/.test(o[1]), Object.keys(o[2])]), [[true, ['up', 'pos']]]);
  assert.deepEqual(lines(m), before.map((l) => l.replace('no glass', 'no glass at all').replace('[li] wood', '[todo] wood').replace('[h1]', '[h2]').replace('07 [ol] glue', '  07 [li] glue')).toSpliced(2, 2, '  03 no glass at all', '  02 one hand'));
});

test('new lines go where they were written, and lines taken out are taken away', () => {
  const m = page([0, '', 'first'], [1, '', 'a point of it'], [0, 'li', 'wood'], [0, '', 'last']);
  edited(m, (t) => t.replace('- a point of it\n', '- a point of it\n- one more\n    - under that\n').replace('- wood', '- oak\n- wood').replace('last\n', 'last\n\nAnd [[Gears]], [Gears](../Gears.md), [[2026-12-25]] and [[nothing]].\n1. one\n2. two\n'));
  assert.deepEqual(lines(m), ['00 first', '  01 a point of it', '  new one more', '    new under that', '  new oak', '02 [li] wood', '03 last', 'new And [[l:gearsaaaaa]], [[l:gearsaaaaa]], [[d:2026-12-25]] and \\[\\[nothing\\]\\].', 'new [ol] one', 'new [ol] two']);
  edited(m, (t) => t.replace('- one more\n    - under that\n', '').replace('last\n\n', ''));
  assert.deepEqual(lines(m).slice(0, 5), ['00 first', '  01 a point of it', '  new oak', '02 [li] wood', 'new And [[l:gearsaaaaa]], [[l:gearsaaaaa]], [[d:2026-12-25]] and \\[\\[nothing\\]\\].']);
  assert.equal(m.lines.get('line03')!.gone, 1000);
});

test('what was done to the page meanwhile stays', () => {
  const m = page([0, '', 'first'], [0, '', 'second'], [0, '', 'third']), was = written(m, P, names(m));
  put(m, ['line', 'line00', { words: 'first, mended here' }], ['line', 'newhere000', { page: P, pos: 'z', words: 'new here' }]);
  // Both were changed: the text is the later one. What was taken out there but changed here is still wanted.
  edited(m, () => 'second, mended there\n\nthird\n\nnew there\n', was);
  assert.deepEqual(lines(m), ['00 first, mended here', '01 second, mended there', '02 third', 'new new there', 'new new here']);
  // It has gone here, and comes back if it was changed there.
  const now = written(m, P, names(m));
  put(m, ['line', 'line02', { gone: 5 }], ['line', 'line01', { gone: 5 }]);
  edited(m, (t) => t.replace('third', 'third, after all'), now);
  assert.deepEqual(lines(m).slice(0, 2), ['00 first, mended here', '02 third, after all']);
});

test('of a line that both changed, what each did to it is there', () => {
  assert.equal(merged('buy milk and eggs', 'buy oat milk and eggs', 'buy milk and six eggs'), 'buy oat milk and six eggs');
  assert.equal(merged('buy milk', 'buy milk and eggs', 'buy milk today'), 'buy milk and eggs today');
  assert.equal(merged('buy milk', 'buy milk and', 'buy milk and eggs'), 'buy milk and eggs');
  assert.equal(merged('buy milk', 'buy oats', 'buy eggs'), null); assert.equal(merged('a b c', 'a c', 'a b c d'), 'a c d');
  // A comma, or signs, beside a word are not the word; a number is always one that someone wrote.
  assert.equal(merged('one', 'one, here', 'one, there'), 'one, here, there'); assert.equal(merged('the gears turn', 'the **gears** turn', 'the gears turn slowly'), 'the **gears** turn slowly');
  assert.equal(merged('it is £7.50', 'it is £8.50', 'it is £7.25'), null); assert.equal(merged('gears', '**gears**', '_gears_'), '**_gears_**'); assert.equal(merged('gears', '**gears**', 'gears, too'), '**gears**, too');
  // How a word looks is for itself: never is half a sign left over, whatever stands beside it now.
  assert.equal(merged('k4 k18', 'k4 ==k22== k18', 'k4 ==k18=='), 'k4 ==k22== ==k18=='); assert.equal(merged('**a b c**', '**a** b c', '**a b** c'), '**a** b c'); assert.equal(merged('**a b**', 'a b', '**a and b**'), 'a **and** b');
  assert.equal(merged('a wheel', 'a {1.4|wheel}', 'a [wheel](https://a.localhost)'), 'a [{1.4|wheel}](https://a.localhost)'); assert.equal(merged('see [[l:abcdefgh]]', 'see _[[l:abcdefgh]]_', 'see [[l:abcdefgh]] and [[l:bcdefghi]]'), 'see _[[l:abcdefgh]]_ and [[l:bcdefghi]]');
  // One goes on after the very words the other changed.
  assert.equal(merged('a slow clock', 'a fast clock', 'a slow and loud clock'), 'a fast and loud clock'); assert.equal(merged('a clock', 'a watch', 'a fine clock'), 'a fine watch'); assert.equal(merged('a clock ticks', 'a ticks', 'a clock that ticks'), 'a that ticks');
  // Nearly the same put in at one place by both: what both have is there once, and never two spaces for one. What only begins alike is there from both, whole.
  assert.equal(merged('one', 'one, from a phone', 'one, from a tablet'), 'one, from a phone, from a tablet');
  assert.equal(merged('it has two wheels', 'it has two wheels of oak', 'it has two wheels of old oak'), 'it has two wheels of old oak'); assert.equal(merged('one three', 'one a three', 'one b three'), 'one a b three'); assert.equal(merged('a\n  b', 'a\nx;\n  b', 'a\ny;\n  b'), 'a\nx;\ny;\n  b');
  // What we have a sign for and the other has none stays, where it left the words alone.
  assert.equal(merged('see Toys and this', 'see [[l:abcdefgh]] and {1.4|this}', 'see Toys, and that', true), 'see [[l:abcdefgh]], and that'); assert.equal(merged('gears', '**gears**', 'wheels', true), 'wheels');
  const m = page([0, '', 'the clock has {1.4|two} hands'], [0, '', 'and no glass']), was = written(m, P, names(m)), both: Op[] = [];
  put(m, ['line', 'line00', { words: 'the old clock has {1.4|two} hands' }], ['line', 'line01', { words: 'and thick glass' }]);
  const { ops } = taken(m, P, was, was.text.replace('hands', 'hands of brass').replace('no glass', 'some glass'), { ...how(m), both });
  assert.deepEqual(ops, [['line', 'line00', { words: 'the old clock has {1.4|two} hands of brass' }]]);
  assert.deepEqual(both, [['line', 'line01', { words: 'and some glass' }]]);
});

test('the same edit taken in twice, or by two computers, is one', () => {
  const m = page([0, '', 'first'], [0, '', 'last']), was = written(m, P, names(m)), other = page([0, '', 'first'], [0, '', 'last']), text = was.text.replace('last', 'milk\n\nmilk\n\nlast');
  const one = taken(m, P, was, text, how(m)), two = taken(other, P, written(other, P, names(other)), text, how(other));
  assert.deepEqual(one.ops, two.ops); assert.equal(one.ops.length, 2); assert.ok(one.ops.every((o) => isBorn(o[1]))); assert.ok(!isBorn('line01'));
  put(m, ...one.ops); const before = lines(m);
  put(m, ...taken(m, P, was, text, how(m)).ops); assert.deepEqual(lines(m), before);
  // Which line each piece is now, for the next time.
  assert.deepEqual(one.now.rows.map(([id]) => id), m.page(P).map((r) => r.line.id)); assert.deepEqual(taken(m, P, one.now, text, how(m)).ops, []);
});

test('what a text has no sign for is not lost by it', () => {
  const m = page([0, '', 'some {1.4|large} words', { size: 2 }], [0, '', '', { things: ['tableaaaaa'], wide: { tableaaaaa: { w: .5 } } as never }], [0, '', 'under a clock', { things: ['clockaaaaa'] }]);
  assert.match(text(m), /some large words/);
  edited(m, (t) => t.replace('large words', 'large words, and more').replace('£32', '£40').replace('| Screws | £7.50 |', '| Screws | £7.50 |\n| Glue | £4 |'));
  assert.equal(m.lines.get('line00')!.words, 'some {1.4|large} words, and more'); assert.equal(m.lines.get('line00')!.size, 2);
  // It is still added up, with the row that is new in it.
  assert.equal(m.things.get('tableaaaaa')!.words, 'What\tPrice\nOak\t£40\nScrews\t£7.50\nGlue\t£4\nAll of it\t\\=');
  assert.match(text(m), /\| All of it \| £51\.50 \|/);
  edited(m, (t) => t.replace('under a clock', 'under the clock')); assert.deepEqual(m.lines.get('line02')!.things, ['clockaaaaa']);
  edited(m, (t) => t.replace(/!\[A clock.*\n\n/, '')); assert.deepEqual([m.lines.get('line02')!.things, m.lines.get('line02')!.words], [[], 'under the clock']);
});

test('a quotation whose words are changed in the text forgets how the page had formatted them; one left alone keeps it', () => {
  const m = page([0, '', 'first'], [0, '', '', { things: ['quoteaaaaa'] }]), md = 'The **teeth** of one\npush the [teeth](https://example.com/teeth) of the other.';
  put(m, ['thing', 'quoteaaaaa', { md, turns: [{ role: 'user', by: 'You', md: 'a' }, { role: 'assistant', by: 'It', md: 'b' }] }]);
  edited(m, (t) => t.replace('first', 'first of all'));
  assert.equal(m.things.get('quoteaaaaa')!.md, md, 'nothing of it was changed');
  edited(m, (t) => t.replace('the teeth of the other', 'the teeth of all others'));
  const t = m.things.get('quoteaaaaa')!;
  assert.equal(t.words, 'The teeth of one\npush the teeth of all others.'); assert.equal(t.md, '', 'or the old words would go on being shown'); assert.deepEqual(t.turns, []);
});

test('pictures, quotations, code and tables are things there too', () => {
  const m = page([0, '', 'first'], [0, '', '', { things: ['quoteaaaaa'] }], [0, '', '', { things: ['codeaaaaaa'] }], [0, 'li', 'a [[t:pageaaaaaa]] in words']);
  assert.match(text(m), /> The teeth of one\n> push the teeth of the other\.\n> — \[Gear\]\(https:\/\/example\.com\/wiki\/Gear\)\n\n```ts\nlet a = 1;\n\nif \(a\) a\+\+;\n```\n\n- a \[Gear — an encyclopedia\]\(https:\/\/example\.com\/wiki\/Gear_%28mechanics%29\) in words/);
  edited(m, (t) => t.replace('a++', 'a--').replace('the teeth of the other', 'the teeth of all others').replace('in words', 'in more words').replace('first\n', 'first\n![[IMG_1.jpg]]\nwhat it shows\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'));
  assert.equal(m.things.get('codeaaaaaa')!.words, 'let a = 1;\n\nif (a) a--;'); assert.equal(m.things.get('quoteaaaaa')!.words, 'The teeth of one\npush the teeth of all others.'); assert.equal(m.lines.get('line03')!.words, 'a [[t:pageaaaaaa]] in more words');
  const [, pic, table] = m.page(P).map((r) => r.line);
  assert.deepEqual([pic.things, pic.words], [['clockaaaaa'], 'what it shows']); assert.equal(m.things.get(table.things[0])!.words, 'a\tb\n1\t2');
  assert.deepEqual(addresses('![a](x%20y.png) ![[b c.jpg|300]]'), ['x%20y.png', 'b c.jpg']); assert.deepEqual(addresses('see ![a](x.png)'), []); assert.deepEqual(addresses('[my words](https://a.b)'), []); assert.deepEqual(addresses('https://a.b/c_(d)'), ['https://a.b/c_(d)']);
});

test('a text is read as other apps write it', () => {
  const said = (t: string): string[] => parts(t).map((p) => `${p.in}${p.mark ? '•' : ''}${p.look}${p.done ? '!' : ''} ${JSON.stringify(p.text)}`);
  assert.deepEqual(said('* a\n\t* b\n\t\tc\n1) d\n[ ] e\n- [X] f\n+ g'), ['0•li "a"', '4•li "b"', '8 "c"', '0•ol "d"', '0•todo "e"', '0•todo! "f"', '0•li "g"']);
  assert.deepEqual(said('one  \ntwo\\\nthree\nfour \\\n\n#tag\n# head\n***\n> a\n>b\n\n> c'), ['0 "one\\ntwo\\nthree"', '0 "four \\\\\\\\"', '0 "#tag"', '0h1 "head"', '0hr ""', '0quote "a\\nb"', '0quote "c"']);
  const same = (a: string, b: string): boolean => agree(parts(a), parts(b));
  assert.ok(same('- a *b* __c__\n\n\n- d', '* a _b_ **c**\n* d\n')); assert.ok(!same('- a *b*', '- a b')); assert.ok(!same('- a\n    - b', '- a\n- b')); assert.ok(!same('```\n*a*\n```', '```\n_a_\n```'));
  assert.deepEqual(said('- ```js\n  a\n\n    b\n  ```\n~~~\n```\n~~~\nx | y\n--|--\n1 | 2 \\| 3'), ['0•code:js "a\\n\\n  b"', '0code "```"', '0table "x\\ty\\n1\\t2 | 3"']);
});

test('a line that is also another gets words of its own there, and one whose parent has gone stays where it is', () => {
  const m = page([0, '', 'over'], [1, '', 'under'], [2, 'li', 'deep'], [0, 'todo', 'ask Ada']);
  put(m, ['line', 'first00000', { page: 'd:2026-12-25', words: 'ask Ada', look: 'todo', made: 1 }], ['line', 'line03', { same: 'first00000' }], ['line', 'line00', { gone: 1 }]);
  assert.equal(text(m), 'under\n- deep\n- [ ] ask Ada\n');
  assert.deepEqual(edited(m, (t) => t), []);
  // Done is done everywhere; what is written here is only here.
  edited(m, (t) => t.replace('[ ] ask Ada', '[x] ask Ada about the oak').replace('under\n', 'under\n- before it\n'));
  assert.deepEqual(lines(m), ['01 under', '  new [li] before it', '  02 [li] deep', '03 [todo] ask Ada about the oak']);
  assert.deepEqual([m.lines.get('first00000')!.words, m.lines.get('first00000')!.done, m.lines.get('line03')!.grown], ['ask Ada', true, true]);
});

test('the last line of a text says which one it was, whatever is written before and after it', () => {
  const now = 'one\n\n```\n                                    far in\n                                \n```\n', as = sealed(P, now), mark = markOf(P, now);
  assert.deepEqual(unsealed(as), { text: now, mark });
  assert.match(as.slice(now.length), /^[ \t]{32}\n$/);
  // Room before code, or a line of nothing but blanks, is no mark.
  assert.deepEqual(unsealed(now), { text: now, mark: '' });
  assert.deepEqual(unsealed(`before\n${as}after`), { text: `before\n${now}after`, mark });
  // On the very line, or on the next one that an editor began as far in.
  assert.deepEqual(unsealed(as.replace(/\n$/, 'after')), { text: `${now}after`, mark });
  assert.deepEqual(unsealed(`${as}${as.slice(now.length, -1)}after`), { text: `${now}after`, mark });
  assert.deepEqual(unsealed(as.replace(/\n/g, '\r\n')), { text: now.replace(/\n/g, '\r\n'), mark });
  assert.notEqual(markOf(P, now), markOf('d:2026-12-25', now)); assert.notEqual(mark, markOf(P, `${now}x`));
});

test('of a text that two wrote in, only what each of them did is theirs', () => {
  const m = page([0, '', 'one'], [0, '', 'two'], [0, '', 'three']), first = written(m, P, names(m));
  // Here a line was added and another one mended; there someone wrote in the text as it was before.
  put(m, ['line', 'line03', { page: P, pos: 'z', words: 'four, from here', made: 4 }], ['line', 'line01', { words: 'two, mended here' }]);
  const was = written(m, P, names(m)), text = first.text.replace('three', 'three, from there'), { ops, now } = taken(m, P, was, text, how(m));
  assert.deepEqual(ops.map(([, id, f]) => [id, 'words' in f ? f.words : Object.keys(f)[0]]), [['line01', 'two'], ['line02', 'three, from there'], ['line03', 'gone']]);
  assert.deepEqual(owned(ops, now, first).map(([, id, f]) => [id, f]), [['line02', { words: 'three, from there' }]]);
  assert.deepEqual([missing(first, parts(text)), missing(was, parts(text)), missing(first, parts('one\n\ntwofold\n'))], [0, 5, 1]);
});

test('what is new in a text has the same name wherever that text is read', () => {
  const read = (mark: string): string[] => { const m = page([0, '', 'one'], [0, '', 'two']), was = written(m, P, names(m)); return taken(m, P, was, `${was.text}\nthree\n\nthree\n\nfour\n`, { ...how(m), mark }).ops.map(([, id]) => id); };
  const a = read('0101');
  assert.equal(new Set(a).size, 3); assert.ok(a.every(isBorn)); assert.deepEqual(read('0101'), a); assert.ok(read('1101').every((id) => !a.includes(id)));
  // Someone went on writing in one that was taken in before: it is still that line.
  const m = page([0, '', 'one'], [0, '', 'two']), was = written(m, P, names(m)), more = (text: string): string[] => { put(m, ...taken(m, P, was, was.text + text, { ...how(m), mark: '0101', now: 5, since: 4 }).ops); return lines(m).slice(2); };
  assert.deepEqual(more('\nmi\n\neggs\n'), ['new mi', 'new eggs']); assert.deepEqual(more('\nmilk\n\neggs\n'), ['new milk', 'new eggs']);
  assert.deepEqual(more('\nmilk and honey\n\neggs\n'), ['new milk and honey', 'new eggs']); assert.equal(m.page(P).length, 4);
  // But two that are both there are two, and so are two that only begin alike.
  assert.deepEqual(more('\nmilk and honey\n\neggs\n\neggs and ham\n\nmilk and bread\n'), ['new milk and honey', 'new eggs', 'new eggs and ham', 'new milk and bread']);
});

test('whatever is on a page and whatever is done to its text: every word is there, and it comes to rest', () => {
  let seed = 11;
  const rnd = (n: number): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }, pick = <T>(l: T[]): T => l[rnd(l.length)];
  const WORDS = ['gears', 'a\\*b', '**bold**', '_soft_ words', '`c*de`', '[a link](https://example.com/x_y)', '[[l:gearsaaaaa]]', '[[t:pageaaaaaa]]', '- dash', '1. one', '# head', '> more', '| a | b |', 'end\\\\', '---', '光の歯車', 'a\nb', '$x^2$', '\\~ tilde', '<b>', '[[n:elsewhere0]]'], LOOKS = ['', '', '', 'h2', 'li', 'li', 'ol', 'todo', 'quote', 'hr'];
  const ADDED = ['new words', '- a new point', '1. first', '- [x] done', '## A heading', '    - set in', '        - deep', '\tby a tab', '![](IMG_1.jpg)', '| a | b |\n| --- | --- |\n| 1 | 2 |', '```js\nlet z = 1;\n\nz++\n```', '#tag', 'ends with \\'];
  const plainly = (l: string[]): string[] => l.map((t) => t.replace(/\\([^a-z0-9\s])/gi, '$1').replace('![](IMG_1.jpg)', '![A clock (old)](../Things/2026/A%20clock%20%28old%29.jpg)')).filter(Boolean);
  for (let n = 0; n < 400; n++) {
    const rows: Row[] = [];
    for (let i = 0; i <= rnd(12); i++) { const look = pick(LOOKS); rows.push([Math.min((rows.at(-1)?.[0] ?? -1) + 1, rnd(4)), look, look === 'hr' ? '' : Array.from({ length: 1 + rnd(3) }, () => pick(WORDS)).join(' '), rnd(8) || look === 'hr' ? {} : { things: [pick(['clockaaaaa', 'codeaaaaaa', 'pageaaaaaa'])] }]); }
    const m = page(...rows), was = written(m, P, names(m));
    assert.deepEqual(taken(m, P, was, was.text, how(m)).ops, [], was.text);
    const l = was.text.split(/\n(?=(?:[^`]*```[^`]*```)*[^`]*$)/);
    for (let e = 0; e <= rnd(3); e++) { const at = rnd(l.length + 1), act = rnd(3); if (act) l.splice(at, 0, '', pick(ADDED), ''); else { const [t] = l.splice(rnd(l.length), 1); if (rnd(2)) l.splice(rnd(l.length + 1), 0, '', t, ''); } }
    edited(m, () => l.join('\n'), was);
    const now = written(m, P, names(m));
    assert.deepEqual(plainly(now.parts.map((p) => p.text)), plainly(parts(l.join('\n')).map((p) => p.text)), `${was.text}\n=====\n${l.join('\n')}\n=====\n${now.text}`);
    assert.deepEqual(taken(m, P, now, now.text, how(m)).ops, [], now.text);
  }
});
