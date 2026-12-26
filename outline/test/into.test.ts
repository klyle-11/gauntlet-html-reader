import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { toRtf } from '../core/docx.ts';
import { Settings } from '../core/home.ts';
import { fromText, outlineOf } from '../core/in.ts';
import { leaving, toMd } from '../core/out.ts';
import { Outline } from '../core/outline.ts';
import { apart, outlined, section } from '../core/place.ts';

const dir = mkdtempSync(join(tmpdir(), 'into-')), o = new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own')));
after(() => { o.close(); rmSync(dir, { recursive: true, force: true }); });
const drawn = (page: string): string[] => o.store.page(page).map(({ line, depth }) => `${'  '.repeat(depth)}${line.look ? `${line.look} ` : ''}${o.plain(line.words)}`);

test('text sent as an outline is one: its name, its headings, what is under them', async () => {
  const { page, name } = await o.outline({ md: '# Light on water\n\n## Edges\n\n- near is hard\n- far is lost\n\n## Colour\n\nIt is the sky, darker.\n' });
  assert.equal(name, 'Light on water');
  assert.deepEqual(drawn(page), ['h1 Edges', 'li near is hard', 'li far is lost', 'h1 Colour', 'It is the sky, darker.']);
  assert.deepEqual(o.menu().find((x) => x.id === page)!.heads.map((h) => h.text), ['Edges', 'Colour']);
});

test('what is sent under a heading stands at the end of what that heading says, its own headings within it', async () => {
  const page = o.where('Light on water')!, edges = o.store.page(page)[0].line.id;
  await o.put({ under: edges, text: 'one more' });
  await o.put({ under: edges, text: '# Seen\n- from the pier\n- from the boat' });
  await o.put({ under: edges, text: 'and one after that' });
  assert.deepEqual(drawn(page).slice(0, 8), ['h1 Edges', 'li near is hard', 'li far is lost', 'one more', 'and one after that', 'h2 Seen', 'li from the pier', 'li from the boat']);
  assert.equal(section(o.store, edges).length, 8);
});

test('lines that are there already become an outline and stay where they were, the same lines', async () => {
  const day = 'd:2026-12-24';
  for (const text of ['Locks', 'Barges', 'What the keeper said about the winter of 1963, when the whole cut froze from the mill down to the basin and stayed so until March.']) await o.put({ to: day, text });
  const own = o.store.page(day).map(({ line }) => line), { name, lines } = outlineOf(own.map((l) => ({ id: l.id, words: l.words, look: l.look, depth: 0 })), 'The canal'), { id, ops } = outlined(o.store, lines, name);
  o.store.change(ops);
  assert.deepEqual(drawn(`l:${id}`).map((x) => x.slice(0, 18)), ['Locks', 'h1 Barges', 'What the keeper sa']);
  assert.deepEqual(o.store.page(`l:${id}`).map(({ line }) => o.store.says(line.id)), own.map((l) => l.id));
  o.store.change([['line', own[1].id, { words: 'Barges, 1963' }]]);
  assert.equal(drawn(`l:${id}`)[1], 'h1 Barges, 1963', 'the words are one, how large they stand is each place\'s own');
  assert.equal(drawn(day)[1], 'Barges, 1963');
});

test('pictures and tables in what comes become things, and a file of rich text is read', async () => {
  const dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const { page } = await o.outline({ to: 'With things', html: `<h2>Seen</h2><p>before</p><p><img src="${dot}"></p><table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>` });
  const things = o.store.page(page).map(({ line }) => line.things.map((t) => o.store.things.get(t)!).map((t) => t.mime || t.kind).join());
  assert.deepEqual(things, ['', '', 'image/png', 'table']);
  writeFileSync(join(dir, 'said.rtf'), toRtf(leaving({ thing: () => undefined, name: () => '', picture: () => null }, fromText('# Said\n1. one\n2. two').map((p) => ({ ...p, things: [] })))), 'latin1');
  const t = o.store.things.get(await o.taker.file(join(dir, 'said.rtf')))!;
  assert.equal(t.kind, 'doc');
  assert.match((await o.taker.text(t)).text.replace(/\n/g, ''), /<h1>Said<\/h1><ol><li>one<\/li><li>two<\/li><\/ol>/);
});

test('a note beside a line stays beside it in the outline made of them, and a heading under a point leaves as one of the points', () => {
  const day = 'd:2026-03-04', m = o.store, id0 = 'bright00', made = Date.now();
  m.change([['line', id0, { page: day, up: '', pos: 'n', words: 'The brightest place is the sky', things: [], look: 'li', made }], ['line', 'loose000', { page: day, up: id0, pos: 'n', words: 'horizon this low?', things: [], look: '', at: { x: 700, y: 4 }, made }]]);
  const { id, ops } = outlined(m, m.page(day).map(({ line: l, depth }) => ({ id: l.id, words: l.words, look: l.look, depth, things: l.things })), 'Water');
  m.change(ops);
  const beside = m.page(`l:${id}`).find(({ line }) => line.words.startsWith('horizon'))!;
  assert.equal(beside.depth, 1); assert.equal(beside.line.at?.x, 700);
  const md = toMd(leaving({ thing: () => undefined, name: () => '', picture: () => null }, [{ words: 'One', look: 'li', depth: 0, things: [] }, { words: 'Within', look: 'h2', depth: 1, things: [] }]));
  assert.match(md, /- One\n {2}- \*\*Within\*\*/);
});

test('a line with all that is under it becomes an outline of its own, and stands where it stood by its name', async () => {
  const day = 'd:2026-12-20', named = (l: { words: string }): string => o.plain(l.words);
  await o.put({ to: day, text: 'before' }); await o.put({ to: day, md: '- Gears\n  - a model\n    - to think with\n  - in the body' }); await o.put({ to: day, text: 'after' });
  const gears = o.store.page(day)[1].line.id, { id, ops } = apart(o.store, [gears], named);
  o.store.change(ops);
  assert.deepEqual(drawn(day), ['before', 'li Gears', 'after']);
  assert.equal(o.store.line(gears)!.words, `[[l:${id}]]`);
  assert.deepEqual(drawn(`l:${id}`), ['li a model', '  li to think with', 'li in the body']);
});

test('lines whose first says too much for a name go into an outline whole, and one without a name stands for them', async () => {
  const day = 'd:2026-12-19', long = 'What the keeper said about the winter of 1963, when the whole cut froze from the mill down to the basin and stayed so.';
  for (const text of ['before', long, 'and what came of it', 'after']) await o.put({ to: day, text });
  const own = o.store.page(day).map(({ line }) => line.id), { id, ops } = apart(o.store, own.slice(1, 3), (l) => o.plain(l.words));
  o.store.change(ops);
  assert.equal(o.store.libraries.get(id)!.name, '');
  assert.deepEqual(drawn(`l:${id}`), [long, 'and what came of it']);
  assert.deepEqual(o.store.page(day).map(({ line }) => line.words), ['before', `[[l:${id}]]`, 'after']);
});

test('a heading takes everything under it, to the next as large, into the outline it becomes', async () => {
  const day = 'd:2026-12-18';
  await o.put({ to: day, md: '# Edges\n\nnear\n\n## Seen\n\nfrom the pier\n\n# Colour\n\nthe sky' });
  const { id, ops } = apart(o.store, [o.store.page(day)[0].line.id], (l) => o.plain(l.words));
  o.store.change(ops);
  assert.deepEqual(drawn(`l:${id}`), ['near', 'h2 Seen', 'from the pier']);
  assert.deepEqual(drawn(day), ['Edges', 'h1 Colour', 'the sky']);
});
