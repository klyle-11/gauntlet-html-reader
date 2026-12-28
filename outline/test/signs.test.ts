// The words of a line as another app writes them, and back: the same words, the same looks, and the same text to the last letter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alike, asWords, cellsIn, codeIn, fenced, isLink, markdownOf, plainly, runsOf, tabled } from '../core/signs.ts';
import type { Run } from '../core/words.ts';
import { dice } from './beside.ts';

/** Runs in a few letters: what they say, and how. */
const seen = (runs: Run[]): string => runs.map((r) => { const is = (['b', 'i', 's', 'm', 'c'] as const).filter((k) => r[k]).join(''); return is || r.href ? `<${r.text}|${is}${r.href ? `→${r.href}` : ''}>` : r.text; }).join('');

test('signs are read as people write them, and what is none stays a letter', () => {
  const of: [text: string, is: string][] = [
    ['a **bold** word', 'a <bold|b> word'], ['*one* and _the other_', '<one|i> and <the other|i>'], ['~~gone~~ ==kept==', '<gone|s> <kept|m>'], ['`a *b*`', '<a *b*|c>'],
    ['**all *of* it**', '<all |b><of|bi>< it|b>'], ['***both***', '<both|bi>'], ['==**two** looks==', '<two|bm>< looks|m>'],
    ['snake_case_name', 'snake_case_name'], ['2 * 3 * 4', '2 * 3 * 4'], ['a ~ b = c', 'a ~ b = c'], ['\\*not\\* this', '*not* this'], ['half **open', 'half **open'], ['a `b', 'a `b'],
    ['[here](https://a.localhost/x)', '<here|→https://a.localhost/x>'], ['[a **b**](#part)', '<a |→#part><b|b→#part>'], ['see https://a.localhost/x.', 'see <https://a.localhost/x|→https://a.localhost/x>.'], ['(https://a.localhost/x_(y))', '(<https://a.localhost/x_(y)|→https://a.localhost/x_(y)>)'],
    ['[no](javascript:alert(1))', '[no](javascript:alert(1))'], ['[a] (b)', '[a] (b)'], ['two\nlines', 'two\nlines'],
  ];
  for (const [text, is] of of) assert.equal(seen(runsOf(text)), is, text);
  for (const to of ['https://a.localhost', 'mailto:a@b', '#here', './x', 'a/b.md', 'ann:1']) assert.ok(isLink(to), to);
  for (const to of ['javascript:x', 'file:///etc', 'data:text/html,x', ' ', 'JavaScript:x']) assert.ok(!isLink(to), to);
});

test('whatever looks stand side by side, the text says them, and is the same when it is written again', () => {
  const r = dice(11), WORDS = ['gear', 'two words', 'a*b', '_x_', '[y]', '`z`', '==', '~~', '\\', 'snake_case', '1.', '#', 'https://a.localhost/x', '|', ' ', '  ', '\n', 'é', '日本', '**', '(', ')', '!', '<b>', '&amp;'];
  for (let n = 0; n < 4000; n++) {
    const runs: Run[] = Array.from({ length: 1 + r.int(5) }, () => ({ text: Array.from({ length: 1 + r.int(3) }, () => r.of(WORDS)).join(''), ...Object.fromEntries((['b', 'i', 's', 'm', 'c'] as const).filter(() => r.is(.25)).map((k) => [k, true])), ...(r.is(.15) ? { href: r.of(['https://b.localhost/a_(b)', '#writing=abc', 'a b.md']) } : {}) }));
    const text = markdownOf(runs), again = runsOf(text), why = JSON.stringify([runs, text]);
    // A few words and signs in a row can not be said with these signs at all: then the words are there without the look, and none is lost.
    assert.equal(again.map((x) => x.text).join('').replace(/\s+/g, ''), plainly(runs).map((x) => x.text).join('').replace(/\s+/g, ''), why);
    assert.equal(markdownOf(again), text, why);
    assert.ok(alike(runsOf(markdownOf(again)), again), why);
  }
});

test('code and tables are whole texts of their own; what only looks like one is words', () => {
  assert.deepEqual(codeIn('```ts\nlet a = 1;\n\nb();\n```'), { code: 'let a = 1;\n\nb();', lang: 'ts' });
  assert.deepEqual(codeIn('`a`\n`b`'), { code: 'a\nb', lang: '' });
  for (const none of ['`a`', 'x ```\na\n```', '```\nopen', 'words']) assert.equal(codeIn(none), null, none);
  for (const [code, lang] of [['a\n```\nb', ''], ['', 'js'], ['  in\n\n', 'c++'], ['````', '']]) assert.deepEqual(codeIn(fenced(code, lang)), { code, lang });
  const rows = [['Gear', 'Teeth | each'], ['**one**', '12'], ['two\nlines', '']];
  assert.equal(tabled(rows), '| Gear | Teeth \\| each |\n| --- | --- |\n| **one** | 12 |\n| two<br>lines |  |');
  assert.deepEqual(cellsIn(tabled(rows)), rows);
  for (const none of ['| a |', '| a |\nb', 'a\n| --- |', '| a |\n| -x- |']) assert.equal(cellsIn(none), null, none);
  assert.equal(asWords('---'), '\\---');
  for (const [text, is] of [['---', false], ['`a`\n`b`', false], ['| a |\n| - |', false], ['a --- b', true], ['`a`', true]] as const) { const t = asWords(text); assert.equal(t === text, is, text); assert.ok(t.trim() !== '---' && !codeIn(t) && !cellsIn(t), text); assert.equal(runsOf(t).map((x) => x.text).join('').replace(/\s+/g, ' ').trim(), runsOf(text).map((x) => x.text).join('').replace(/\s+/g, ' ').trim()); }
});

test('a text made to be slow is read in a moment', () => {
  // By what it takes of the computer, not by the clock: others may be at work on it.
  const t = process.cpuUsage(), took = (): number => { const { user, system } = process.cpuUsage(t); return Math.round((user + system) / 1000); };
  for (const text of ['['.repeat(20_000), '*a '.repeat(20_000), '`'.repeat(3) + '``` '.repeat(10_000), '**a_'.repeat(10_000), '[a]('.repeat(10_000), 'https://a.localhost/('.repeat(3000)]) markdownOf(runsOf(text));
  assert.ok(took() < 12_000, `${took()} ms`);
});
