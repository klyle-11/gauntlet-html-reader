import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { toDocx, toRtf } from '../core/docx.ts';
import { fromHtml, fromMd, fromRtf, fromText, outlineOf, pieces, sentences, tree, type Piece } from '../core/in.ts';
import { leaving, toHtml, toMd, type Knows, type Leaf } from '../core/out.ts';
import { typed } from '../core/words.ts';

const none: Knows = { thing: () => undefined, name: () => '', picture: () => null };
const line = (words: string, look = '', depth = 0, more: Partial<Leaf> = {}): Leaf => ({ words, look, depth, things: [], ...more });
const every: Leaf[] = [
  line('Functions', 'h1'), line('A **bold _and italic_** word, `code()`, ~~struck~~, ==marked==, [a link](https://example.org/a?b=1&c=2) é — “q” 🌊.'),
  line('What it is', 'h2'), line('one', 'li'), line('under one', 'li', 1), line('deeper', 'li', 2), line('two', 'li'),
  line('Steps', 'h3'), line('first', 'ol'), line('second', 'ol'), line('a part', 'ol', 1), line('another', 'ol', 1), line('third', 'ol'),
  line('Fourth', 'h4'), line('Fifth', 'h5'), line('Sixth', 'h6'), line('to do', 'todo', 0, { done: false }), line('did it', 'todo', 0, { done: true }),
  line('said by _me_', 'quote'), line('', 'hr'), line(typed('if (a < b) {\n  c = "x";\n}'), 'code:ts'), line('1984 was a year. 2\\* is not a list'), line('two\nrows'),
];
const like = (p: Piece | Leaf): unknown[] => [p.look, p.depth, p.words, ...(p.look === 'todo' ? [!!p.done] : [])];

test('what goes out in Markdown, as a web page or as rich text comes back as the same lines', () => {
  const l = leaving(none, every), want = every.map(like);
  assert.deepEqual(fromMd(toMd(l)).map(like), want, 'Markdown');
  assert.deepEqual(fromHtml(toHtml(l, { src: () => '', wide: 600 })).map(like), want, 'HTML');
  assert.deepEqual(fromRtf(toRtf(l)).map(like), want.map((x) => (x[0] === 'code:ts' ? ['code', ...x.slice(1)] : x)), 'rich text keeps everything but the name of the language');
});

test('tables come in, and go out again', () => {
  const md = '| Name | Is |\n| --- | --- |\n| a | **one** |\n| b \\| c | two |\n', want = [['Name', 'Is'], ['a', '**one**'], ['b | c', 'two']];
  assert.deepEqual(fromMd(md)[0].table, want);
  assert.deepEqual(fromText(md)[0].table, want);
  const t = { id: 'tab', kind: 'piece', mime: 'table', words: want.map((r) => r.join('\t')).join('\n'), gone: 0, url: '', src: '', by: '', title: '', site: '', spot: null, of: '' }, l = leaving({ ...none, thing: () => t as never }, [{ ...line(''), things: ['tab'] }]);
  assert.equal(toMd(l), md);
  assert.deepEqual(fromHtml(toHtml(l, { src: () => '', wide: 600 }))[0].table, want);
  assert.deepEqual(fromRtf(toRtf(l))[0].table!.map((r) => r.map((c) => c.replace(/\*\*/g, ''))), want.map((r) => r.map((c) => c.replace(/\*\*/g, ''))));
});

test('cells that come as mere text, with tabs between them, are a table; lists with tabs in them are not', () => {
  const is = (text: string) => fromText(text).map((p) => (p.table ? p.table : `${'  '.repeat(p.depth)}${p.look}${p.look && ' '}${p.words}`));
  assert.deepEqual(is('What\tHow many\nOak\t4\nBrass\t12\n'), [[['What', 'How many'], ['Oak', '4'], ['Brass', '12']]]);
  assert.deepEqual(is('To buy\n\n\tPrice\tHow many\nOak\t£64\t\nOil\t£12\t2\n\nAnd that is all'), ['To buy', [['', 'Price', 'How many'], ['Oak', '£64', ''], ['Oil', '£12', '2']], 'And that is all']);
  assert.deepEqual(is('•\tOne\n•\tTwo'), ['li One', 'li Two']); assert.deepEqual(is('1.\tOne\n2.\tTwo'), ['ol One', 'ol Two']);
  assert.deepEqual(is('One\n\tUnder it\n\tAnd this\nTwo'), ['One', '  Under it', '  And this', 'Two']); assert.deepEqual(is('\tOne\n\tTwo'), ['One', 'Two']);
  assert.equal(fromText('Only one\trow of it').length, 1); assert.equal(fromText('Only one\trow of it')[0].table, undefined);
});

test('text as people type it: signs, how far in it stands, lines broken by a full page', () => {
  assert.deepEqual(fromText('Topic\n\tSub topic\n\t\tDetail\n\tOther\nNext').map(like), [['', 0, 'Topic'], ['', 1, 'Sub topic'], ['', 2, 'Detail'], ['', 1, 'Other'], ['', 0, 'Next']]);
  assert.deepEqual(fromText('# A\n- one\n  - two\n    - three\n- [x] done\n1. first\n2) second\n> said\n---\n☐ later').map(like), [['h1', 0, 'A'], ['li', 0, 'one'], ['li', 1, 'two'], ['li', 2, 'three'], ['todo', 0, 'done', true], ['ol', 0, 'first'], ['ol', 0, 'second'], ['quote', 0, 'said'], ['hr', 0, ''], ['todo', 0, 'later', false]]);
  assert.deepEqual(fromText('The whole technical power of painting depends on our recovery\nof what may be called the innocence of the eye; that is to say,\nof a sort of childish perception.\n\nMilk\nBread').map((p) => p.words), ['The whole technical power of painting depends on our recovery of what may be called the innocence of the eye; that is to say, of a sort of childish perception.', 'Milk', 'Bread']);
  assert.deepEqual(fromText('```py\n# not a heading\n\nx = 1\n```').map(like), [['code:py', 0, '\\# not a heading\n\nx \\= 1'.replace('\\#', '#')]]);
  assert.deepEqual(fromText('snake_case_name and 2*3*4 and C:\\dir').map((p) => p.words), ['snake\\_case\\_name and 2\\*3\\*4 and C:\\\\dir']);
});

test('pages of other apps: Google Docs, Word, a badly written one', () => {
  const docs = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-weight:400;">Light</span></h2><p dir="ltr"><span style="font-weight:700;">bold</span><span style="font-weight:400;"> and </span><span style="font-style:italic;">it</span><span style="background-color:#ffff00;">!</span></p><ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span>one</span></p></li><ul><li aria-level="2"><p role="presentation"><span>in</span></p></li></ul></ul><ol><li><p>first</p><p>more of it</p></li></ol></b>';
  assert.deepEqual(fromHtml(docs).map(like), [['h2', 0, 'Light'], ['', 0, '**bold** and _it_==!=='], ['li', 0, 'one'], ['li', 1, 'in'], ['ol', 0, 'first'], ['', 1, 'more of it']]);
  const word = `<html><head><style>p{x:y}</style></head><body><p class=MsoTitle>My paper<o:p></o:p></p><h1>Part<o:p></o:p></h1><p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;</span></span><![endif]>a point</p><p class=MsoListParagraphCxSpLast style='mso-list:l1 level2 lfo2'><span style='mso-list:Ignore'>1.<span>&nbsp;</span></span>a step</p></body></html>`;
  const got = fromHtml(word);
  assert.deepEqual([got[0].title, ...got.map(like)], [true, ['h1', 0, 'My paper'], ['h1', 0, 'Part'], ['li', 0, 'a point'], ['ol', 1, 'a step']].map((x) => x));
  assert.deepEqual(fromHtml('<p>one<p>two <b>three</p><li>x<li>y<script>alert(1)</script><a href="javascript:x">z').map((p) => p.words), ['one', 'two **three**', 'x', 'yz']);
  assert.deepEqual(fromHtml('<div>a<br>b<br><br>c</div><p>x<br>y</p><p>H<sub>2</sub>O and x<sup>2</sup></p>').map((p) => p.words), ['a', 'b', 'c', 'x\ny', 'H₂O and x²']);
  const t0 = performance.now();
  for (const odd of ['<a '.repeat(60_000), '<'.repeat(200_000), '<div>'.repeat(60_000), '<p "'.repeat(40_000), '<li>'.repeat(40_000), '&'.repeat(200_000)]) { tree(odd); fromHtml(odd.slice(0, 60_000)); }
  assert.ok(performance.now() - t0 < 4000, `odd pages took ${Math.round(performance.now() - t0)} ms`);
});

test('rich text as TextEdit, Word and LibreOffice write it', () => {
  const textedit = String.raw`{\rtf1\ansi\ansicpg1252\cocoartf2761
\cocoatextscaling0\cocoaplatform0{\fonttbl\f0\fswiss\fcharset0 Helvetica-Bold;\f1\fswiss\fcharset0 Helvetica;\f2\fnil\fcharset0 Menlo-Regular;}
{\colortbl;\red255\green255\blue255;}
{\*\listtable{\list\listtemplateid1\listhybrid{\listlevel\levelnfc23{\leveltext\leveltemplateid1\'01\uc0\u8226 ;}{\levelnumbers;}\fi-360\li720\lin720 }{\listname ;}\listid1}}
{\*\listoverridetable{\listoverride\listid1\listoverridecount0\ls1}}
\pard\tx720\pardirnatural\partightenfactor0

\f0\b\fs36 \cf0 Light on water\
\f1\b0\fs24 It\'92s the sky, {\field{\*\fldinst{HYPERLINK "https://example.org/x"}}{\fldrslt a little}} darker \uc0\u8212  \f0\b always\f1\b0 .\
\f0\b Edges
\f1\b0 \
\pard\tx220\tx720\li720\fi-720\pardirnatural
\ls1\ilvl0{\listtext	\uc0\u8226 	}one hard\
\pard\li1440\fi-1440\ls1\ilvl1{\listtext	\uc0\u8259 	}one lost\
\pard\tx720
\f2 let x = 1;\
let y = 2;}`;
  assert.deepEqual(fromRtf(textedit).map(like), [['h1', 0, 'Light on water'], ['', 0, 'It’s the sky, [a little](https://example.org/x) darker — **always**.'], ['h2', 0, 'Edges'], ['li', 0, 'one hard'], ['li', 1, 'one lost'], ['code', 0, 'let x \\= 1;\nlet y \\= 2;']]);
  assert.deepEqual(fromRtf(String.raw`{\rtf1\ansi\ansicpg1251{\fonttbl{\f0\fcharset204 Arial;}}{\stylesheet{\s0 Normal;}{\s15\outlinelevel1 heading 2;}}\pard\plain\s15\f0 \'cf\'f0\'e8\par\pard\plain\f0 text\u-10180?\u-8438?\par}`).map(like), [['h2', 0, 'При'], ['', 0, 'text🌊']]);
  assert.deepEqual(fromRtf('{\\rtf1 {{{ broken \\par more'), [{ words: 'broken', look: '', depth: 0 }, { words: 'more', look: '', depth: 0 }]);
});

test('a file LibreOffice made is read as it looks there', { skip: !has('soffice') }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'in-'));
  try {
    writeFileSync(join(dir, 'a.docx'), toDocx(leaving(none, every, { title: 'The whole' })));
    execFileSync('soffice', ['--headless', `-env:UserInstallation=file://${dir}/p`, '--convert-to', 'rtf', '--outdir', dir, join(dir, 'a.docx')], { stdio: 'ignore', timeout: 50_000 });
    const got = fromRtf(readFileSync(join(dir, 'a.rtf'), 'latin1'));
    assert.deepEqual(got.filter((p) => /^h/.test(p.look)).slice(0, 4).map((p) => [p.look, p.words]), [['h1', 'The whole'], ['h1', 'Functions'], ['h2', 'What it is'], ['h3', 'Steps']]);
    assert.deepEqual(got.filter((p) => /^(li|ol)$/.test(p.look)).slice(0, 9).map((p) => [p.look, p.depth, p.words]), every.filter((p) => /^(li|ol)$/.test(p.look)).map((p) => [p.look, p.depth, p.words]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('text becomes an outline by itself: what stands over other lines is a heading', () => {
  const of = (text: string, name = ''): unknown => { const o = outlineOf(fromText(text), name); return [o.name, ...o.lines.map((p) => `${p.look}${p.depth ? `+${p.depth}` : ''} ${p.words}`)]; };
  assert.deepEqual(of('Injective\nSurjective\nBijective'), ['', 'h1 Injective', 'h1 Surjective', 'h1 Bijective'], 'a few lines are its headings');
  assert.deepEqual(of('# Functions\n## Injective\ntext\n## Surjective'), ['Functions', 'h1 Injective', ' text', 'h1 Surjective'], 'a title alone at the top is its name');
  assert.deepEqual(of('- Functions\n  - Injective\n    - one to one\n  - Surjective\n- Sets'), ['', 'h1 Functions', 'h2 Injective', 'li one to one', 'h2 Surjective', 'h1 Sets'], 'a list in steps is headings and points');
  assert.deepEqual(of('Light\n\tMorning\n\tNoon\n\t\tno shadow'), ['Light', 'h1 Morning', 'h1 Noon', ' no shadow'], 'one line over all the others is its name');
  assert.deepEqual(of('First the lock. Then what Dr. Ruskin said, e.g. on flat stains! And why?', 'The essay'), ['The essay', 'h1 First the lock.', 'h1 Then what Dr. Ruskin said, e.g. on flat stains!', 'h1 And why?'], 'a paragraph comes apart into what it says');
  assert.deepEqual(of('Edges\nThe near side of every wave is hard and the far side is lost, which is what makes it look wet to anyone who sees it from the shore.'), ['', 'h1 Edges', ' The near side of every wave is hard and the far side is lost, which is what makes it look wet to anyone who sees it from the shore.'], 'a short line over a long one is its heading');
  assert.deepEqual(sentences('One **bold. Two** three.'), ['One **bold.**', '**Two** three.']);
});

function has(what: string): boolean { try { execFileSync('which', [what], { stdio: 'ignore' }); return true; } catch { return false; } }

test('a document is called what its first heading says, though it has others as large', () => {
  const md = '# Functions and Proofs, From Zero\n\n## How to read\n\nSlowly.\n\n# Part 1\n\nSets.\n';
  assert.equal(outlineOf(pieces({ md }), 'Functions and proofs').name, 'Functions and Proofs, From Zero');
  assert.deepEqual(outlineOf(pieces({ md }), 'Functions and proofs').lines.map((p) => p.words), ['How to read', 'Slowly.', 'Part 1', 'Sets.']);
  // Three beside each other are three, and none of them the name.
  assert.deepEqual([outlineOf(pieces({ md: '# Gears\n\n# In the mill\n\nof wood\n\n# In a clock\n' }))].map((o) => [o.name, ...o.lines.map((p) => p.words)]), [['Gears', 'In the mill', 'of wood', 'In a clock']], 'the first, with nothing under it');
  assert.deepEqual(outlineOf(pieces({ md: '# One\n\n# Two\n\n# Three\n' })), { name: '', lines: ['One', 'Two', 'Three'].map((words) => ({ words, look: 'h1', depth: 0 })) });
});
