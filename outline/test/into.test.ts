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
import { apart, joined, outlined, section } from '../core/place.ts';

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
  assert.deepEqual(drawn(page).slice(0, 8), ['h1 Edges', 'li near is hard', 'li far is lost', 'li one more', 'li and one after that', 'h2 Seen', 'li from the pier', 'li from the boat']);
  assert.equal(section(o.store, edges).length, 8);
});

test('words put into a list are one more point of it; thrown at a day they are what they were', async () => {
  const { page } = await o.outline({ md: '# Shopping\n\n# Today\n\n- [x] milk\n- [ ] eggs\n\n# How\n\n1. get up\n2. go' }), [today] = o.store.page(page).map(({ line }) => line.id), day = 'd:2026-12-13';
  await o.put({ under: today, text: 'bread' });
  await o.put({ under: today, text: 'butter\njam' });
  await o.put({ under: today, md: 'whatever else there is' });
  assert.deepEqual(drawn(page), ['h1 Today', 'todo milk', 'todo eggs', 'todo bread', 'todo butter', 'todo jam', 'todo whatever else there is', 'h1 How', 'ol get up', 'ol go']);
  assert.deepEqual(o.store.page(page).map(({ line }) => line.done).filter(Boolean).length, 1, 'and are still to do');
  for (const text of ['- [ ] a thing to do', 'something else']) await o.put({ to: day, text });
  assert.deepEqual(drawn(day), ['todo a thing to do', 'something else']);
  // Sent to an outline and no place on it, they join when it is nothing but a list.
  const list = (await o.outline({ md: '# To bring\n\n- [ ] rope' })).page;
  await o.put({ to: list, text: 'a lamp' }); await o.put({ to: page, text: 'and come back' });
  assert.deepEqual([drawn(list), drawn(page).at(-1)], [['todo rope', 'todo a lamp'], 'and come back']);
  o.store.change([['line', o.store.page(page).at(-1)!.line.id, { gone: Date.now() }]]);
  // Where it is not one more of them: between a point and a paragraph, a picture, a name, something said about a thing.
  const at = (from: string, to: string | null): Parameters<typeof joined>[2] => ({ page, up: '', after: from, before: to }), all = o.store.page(page).map(({ line }) => line), look = (words: string, where = at(all.at(-1)!.pos, null)): string => joined(o.store, [{ words, look: '', depth: 0 }], where, true)[0].look;
  assert.deepEqual([look('x'), look('x', at(all[0].pos, all[1].pos)), look('x', at(all[6].pos, all[7].pos)), look(`[[${page}]]`)], ['ol', 'todo', 'todo', '']);
  o.store.change([['line', all[1].id, { look: '' }]]);
  assert.deepEqual([look('x', at(all[0].pos, all[1].pos)), look('x', at(all[1].pos, all[2].pos))], ['', '']);
});

test('a sign before a line of text says what it is, and what is said about a thing stands with it', async () => {
  const day = 'd:2026-12-12', file = join(dir, 'list.txt');
  writeFileSync(file, 'milk');
  for (const text of ['- [x] done', '- 5 degrees', '-5 degrees', '1984. A year', '> said', '#nothing by that name']) await o.put({ to: day, text });
  assert.deepEqual(drawn(day), ['todo done', 'li 5 degrees', '-5 degrees', '1984. A year', 'quote said', '#nothing by that name']);
  const own = 'd:2026-12-11', a = await o.put({ to: own, file, text: 'two lines\n- of words' }), b = await o.put({ to: own, file, md: 'About it\n\n- one\n  - more\n- two' }), c = await o.put({ to: own, url: 'https://films.localhost/x', md: '- only points' });
  assert.deepEqual(drawn(own), ['two lines\n- of words', 'About it', '  li one', '    li more', '  li two', '', '  li only points']);
  assert.deepEqual([a, b, c].map(({ line, thing }) => !!thing && o.store.lines.get(line)!.things[0] === thing), [true, true, true], 'and neither the words nor the thing is lost');
  assert.equal(b.undo.length, 4);
  await assert.rejects(o.put({ to: own, text: '  ' }), /nothing to put/);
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

test('a page is called what the link to it said, until it says its own name', async () => {
  const at = (path: string): string => `https://essays.localhost/${path}`, title = (id: string): string => o.store.things.get(id)!.title;
  assert.equal(title(o.taker.url(at('ponds-2'), {}, undefined, undefined, true, '  Ponds and\n patience ')), 'Ponds and patience');
  assert.equal(title(o.taker.url(at('the-red-kite.html'), {}, undefined, undefined, true)), 'the red kite', 'with no words of a link, what its address says');
  const seen = o.taker.url(at('gears'), {}, { html: '<title>How gears think</title><p>Two wheels.</p>' }, undefined, false, 'this one');
  assert.equal(title(seen), 'this one');
  for (let n = 0; title(seen) === 'this one' && n < 200; n++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(title(seen), 'How gears think');
});

test('a picture that was taken from a page is not that page: words from there, and the page itself, are kept for themselves', async () => {
  const at = 'https://ponds.localhost/essay', data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', pic = await o.put({ data, kind: 'image/png', from: { url: at } });
  const said = await o.put({ quote: 'A pond keeps its own time.', from: { url: at, title: 'Ponds' }, quiet: true }), page = await o.put({ url: at, quiet: true }), t = (id: string) => o.store.things.get(id)!;
  assert.deepEqual([t(pic.thing).kind, t(pic.thing).url, t(t(said.thing).of).kind, t(t(said.thing).of).title, page.thing], ['picture', at, 'page', 'Ponds', t(said.thing).of]);
  // And another one from there does not make the page forgotten.
  await o.put({ data: Buffer.concat([Buffer.from(data, 'base64'), Buffer.from('more')]).toString('base64'), kind: 'image/png', from: { url: at } });
  for (const wait of [0, 60]) { await new Promise((r) => setTimeout(r, wait)); assert.equal(t((await o.put({ quote: `Said after ${wait}`, from: { url: at }, quiet: true })).thing).of, page.thing); }
});
