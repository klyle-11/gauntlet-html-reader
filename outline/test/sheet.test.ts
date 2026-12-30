// The window has one stylesheet, and a name in it is heard everywhere: when two different things go by one name, the rules of
// each reach the other as well, and nothing says so. A film's bar was as wide as the scroll bar for a while, and every table
// one could write in was as high as one line.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const UI = join(import.meta.dirname, '..', 'ui');

/** Names that several files of the window give, and that are the same thing in each. */
const SAME = 'act grip ink knows life lines look names page paper peek place roomed row seen sheet sum thing words writing';
/** And those where it is not the same thing, but none of the rules does anything to the other. */
const APART = 'rest room';

/** The names that have a rule of their own: one that holds wherever they stand. */
function ruled(css: string): Set<string> {
  const all = new Set<string>();
  for (const [, before] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const one of before!.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '').split(',')) { const name = /^\s*\.([\w-]+)(?=$|[\s:>+~[])/.exec(one); if (name) all.add(name[1]!); }
  return all;
}
/** The names that a file gives to what it makes. */
function given(code: string): Set<string> {
  const all = new Set<string>();
  for (const [, spec] of code.matchAll(/\bh\(\s*['`]([\w.-]+)/g)) for (const name of spec!.split('.').slice(1)) all.add(name);
  for (const [, words] of code.matchAll(/(?:\bclass: |\.className = )['`]([^'`$]+)/g)) for (const name of words!.split(' ')) if (name) all.add(name);
  for (const [, words] of code.matchAll(/classList\.(?:add|toggle|replace)\(([^)]*)\)/g)) for (const [, name] of words!.matchAll(/'([\w-]+)'/g)) all.add(name!);
  return all;
}

test('a name in the stylesheet is one kind of thing', () => {
  const free = ruled(readFileSync(join(UI, 'app.css'), 'utf8')), where = new Map<string, string[]>(), known = new Set(`${SAME} ${APART}`.split(' '));
  assert.ok(free.size > 100, `${free.size} names were found`);
  for (const file of readdirSync(UI).filter((f) => f.endsWith('.ts'))) for (const name of given(readFileSync(join(UI, file), 'utf8'))) if (free.has(name)) where.set(name, [...where.get(name) ?? [], file]);
  const several = [...where].filter(([, files]) => files.length > 1);
  assert.deepEqual(several.filter(([name]) => !known.has(name)).map(([name, files]) => `${name}: ${files.join(', ')}`), [], 'give the newer one another name, or say in SAME that it is the same thing');
  assert.deepEqual([...known].filter((name) => !several.some(([n]) => n === name)), [], 'these need not stand here any more');
});

/** All that lines are added to: a rule that looks into one of them, to see what is there, has the browser look at every line again for each that is added. */
const WIDE = /(?:^|[\s>+~])(?:html|body|main|:root|\.(?:desk|pane|page|sheet|lines|strip))(?=[.:#[]|$)/;
test('no rule looks into all of a page to see what is in it', () => {
  const css = readFileSync(join(UI, 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), wide: string[] = [];
  for (const [, before] of css.matchAll(/([^{};]+)\{[^{}]*\}/g)) for (const { index } of before!.matchAll(/:has\(/g)) {
    // What the rule asks it of: the part right before, without what stands in brackets.
    const of = /(?:^|[\s>+~,])([^\s>+~,]*)$/.exec(before!.slice(0, index).replace(/:(?:not|is|where)$|:(?:not|is|where)\($/, '').replace(/\([^()]*\)/g, ''))?.[1] ?? '';
    if (WIDE.test(of)) wide.push(before!.trim());
  }
  assert.deepEqual(wide, [], 'let the page say it, with an attribute');
});
