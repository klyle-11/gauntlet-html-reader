// A passage that keeps its formatting (core/passage.ts): what is taken of `quoteMd` and `turns`, how much, that it is kept,
// that nothing a page wrote becomes more than words, and that what leaves has the links' addresses. A real browser, the
// line and the folder are in passage.mjs.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { toDocx, toRtf } from '../core/docx.ts';
import { Answers } from '../core/answers.ts';
import { cutOf, given } from '../core/given.ts';
import { Settings } from '../core/home.ts';
import { clean, mdOf, MOST_MD, MOST_TURNS, MOST_WORDS, turnsOf, type Thing } from '../core/model.ts';
import { leaving, toHtml, toMd, toText, type Knows } from '../core/out.ts';
import { Outline } from '../core/outline.ts';
import { markdownOf, passage } from '../core/passage.ts';
import { listIn } from '../core/sent.ts';
import { read } from '../core/words.ts';

const dirs: string[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'passage-')); dirs.push(d); return d; };
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const thing = (id: string, f: Partial<Thing>): Thing => ({ id, kind: 'piece', url: '', src: '', file: '', hash: '', bytes: 0, mime: '', title: '', by: '', site: '', about: '', w: 0, h: 0, secs: 0, tint: [], thumb: 0, of: '', spot: null, words: '', md: '', turns: [], via: '', show: false, made: Date.UTC(2026, 11, 30, 12), gone: 0, ...f });
const GEARS = "Gears **mesh** ([here's an example](https://example.news/mesh?x=1#how)) or slip.";
const TABLE = '## Sizes\n\n| Partition | Size |\n| --- | --- |\n| Linux — [Btrfs](https://example.news/btrfs) or ext4 | 900GB |\n\n- one\n- two\n  1. inner';
const TURNS = [{ role: 'user', by: 'You', md: 'How *much*?' }, { role: 'assistant', by: 'ChatGPT', md: 'See [sizes](https://example.news/sizes).' }];

test('what is taken: Markdown and turns only beside plain words, whole or not at all, and names as words', () => {
  const from = { app: 'ext', name: 'Marginalia' } as Parameters<typeof given>[1];
  const p = given({ do: 'put', quote: 'Gears mesh', quoteMd: GEARS, turns: TURNS, pictures: ['https://example.news/p.png'], from: { url: 'https://example.news/gears', title: 'How gears think', by: 'Ada', site: 'Example News' } }, from);
  assert.equal(p.quoteMd, GEARS); assert.deepEqual(p.turns, TURNS); assert.deepEqual(p.from, { url: 'https://example.news/gears', title: 'How gears think', by: 'Ada' });
  assert.equal('pictures' in p, false, 'the pictures are those in the Markdown: no list of addresses is kept');
  const bare = given({ do: 'put', text: 'my own words', quoteMd: GEARS, turns: TURNS }, from);
  assert.equal(bare.quoteMd, undefined); assert.equal(bare.turns, undefined);
  assert.equal(given({ do: 'put', quote: 'x', quoteMd: 5, turns: 'no' }, from).quoteMd, undefined);
  // Too long, it is left out whole: half a table is worse than plain words.
  assert.equal(mdOf('x'.repeat(MOST_MD)), 'x'.repeat(MOST_MD)); assert.equal(mdOf('x'.repeat(MOST_MD + 1)), '');
  assert.deepEqual(turnsOf(Array.from({ length: MOST_TURNS + 1 }, () => TURNS[0])), []);
  assert.deepEqual(turnsOf([TURNS[0], { role: 'user', by: 'You', md: 'y'.repeat(MOST_MD) }]), []);
  assert.deepEqual(turnsOf([{ role: 'system', by: ' <b>Mallory</b>\n\u0007 said ', md: 'so' }, { role: 'user', md: '   ' }, null, 'x', { by: 'no words' }]), [{ role: 'assistant', by: '<b>Mallory</b> said', md: 'so' }]);
  assert.equal(turnsOf([{ role: 'user', by: 'n'.repeat(500), md: 'so' }])![0].by.length, 120);
  // Through the store, as from another computer: the same checks.
  assert.deepEqual(clean('thing', { md: GEARS, turns: TURNS, nothing: 1 }), { md: GEARS, turns: TURNS });
  assert.deepEqual(clean('thing', { md: 'x'.repeat(MOST_MD + 1) }), { md: '' });
  // By the folder, the same names.
  const [item] = listIn(JSON.stringify({ format: 'outline-sent/1', app: 'ext', items: [{ id: 'item-0001', at: new Date().toISOString(), kind: 'text', outline: 'abcdefghij', text: 'Gears mesh', quoteMd: GEARS, turns: TURNS, href: 'https://example.news/gears', title: 'How gears think' }] }))!.items;
  assert.equal(item.put.quoteMd, GEARS); assert.deepEqual(item.put.turns, TURNS); assert.equal(item.put.quote, 'Gears mesh');
});

test('it is kept with the quote, and is there when Outline is opened again; the same words sent again with it gain it', async () => {
  const home = place(), own = place();
  let o = new Outline(home, new Settings(own));
  const { id } = o.newLibrary('Gears'), from = { url: 'https://example.news/gears', title: 'How gears think' };
  const plain = await o.put({ to: `l:${id}`, quote: 'Gears mesh (here\'s an example) or slip.', from, quiet: true } as Parameters<Outline['put']>[0]);
  const t0 = [...o.store.things.values()].find((t) => t.kind === 'piece')!;
  assert.equal(t0.md, ''); assert.deepEqual(t0.turns, []); assert.equal(passage(t0), null, 'only its words: shown as it was');
  await o.put({ to: `l:${id}`, quote: t0.words, quoteMd: GEARS, from, quiet: true } as Parameters<Outline['put']>[0]);
  assert.equal([...o.store.things.values()].filter((t) => t.kind === 'piece').length, 1, JSON.stringify(plain));
  assert.equal(o.store.things.get(t0.id)!.md, GEARS);
  await o.put({ to: `l:${id}`, quote: 'How much? See sizes.', quoteMd: 'x', turns: TURNS, from: { url: 'https://example.news/chat' }, quiet: true } as Parameters<Outline['put']>[0]);
  await o.store.flush?.(); o.close();
  o = new Outline(home, new Settings(own)); await o.ready();
  const kept = [...o.store.things.values()].filter((t) => t.kind === 'piece');
  assert.deepEqual(kept.map((t) => t.md).sort(), [GEARS, 'x'].sort()); assert.deepEqual(kept.find((t) => t.turns.length)!.turns, TURNS);
  assert.equal(o.store.things.get(t0.id)!.words, "Gears mesh (here's an example) or slip.", 'the plain words are what they were');
  o.close();
});

test('read by the one Markdown reader: a table, points, a link; a page’s own HTML, scripts and odd addresses are words', () => {
  const p = passage({ md: TABLE, turns: [] })!;
  assert.deepEqual(p.said[0].bits.map((b) => [b.look, b.depth, b.table ? 'table' : b.words]), [['h2', 0, 'Sizes'], ['', 0, 'table'], ['li', 0, 'one'], ['li', 0, 'two'], ['ol', 1, 'inner']]);
  assert.deepEqual(read(p.said[0].bits[1].table![1][0]).find((r) => r.href), { text: 'Btrfs', href: 'https://example.news/btrfs' });
  const bad = passage({ md: '<img src=x onerror=alert(1)> <script>alert(2)</script> [a](javascript:alert(3)) [b](data:text/html,x) [c](/relative) [d](mailto:d@example.news) ![alt words](https://example.news/pic.png) ![tiny](data:image/png;base64,AA) 2 \\* 3 \\<b\\>\n\n<div onclick="x">block</div>\n\n<!-- hidden -->', turns: [] })!;
  const runs = bad.said.flatMap((s) => s.bits).flatMap((b) => read(b.words));
  assert.deepEqual(runs.filter((r) => r.href).map((r) => [r.text, r.href]), [['d', 'mailto:d@example.news'], ['alt words', 'https://example.news/pic.png']]);
  assert.deepEqual([...bad.pictures], ['https://example.news/pic.png'], 'a picture is known as one: drawn as its words until asked for');
  const text = runs.map((r) => r.text).join('|');
  for (const says of ['<img src=x onerror=alert(1)>', '<script>alert(2)</script>', '2 * 3 <b>', '<div onclick="x">block</div>', '<!-- hidden -->', 'tiny']) assert.ok(text.includes(says), `${says} in ${text}`);
  // One turn is no chat; several are, each under who said it, a missing name by its role.
  assert.equal(passage({ md: 'so', turns: [TURNS[0]] as Thing['turns'] })!.said[0].by, '');
  assert.deepEqual(passage({ md: 'x', turns: [{ ...TURNS[0], by: '' }, TURNS[1]] as Thing['turns'] })!.said.map((s) => [s.by, s.role]), [['You', 'user'], ['ChatGPT', 'assistant']]);
  assert.equal(passage({ md: '  ', turns: [] }), null);
  assert.equal(markdownOf({ md: 'x', turns: TURNS as Thing['turns'], words: 'plain' }), '**You:**\n\nHow *much*?\n\n**ChatGPT:**\n\nSee [sizes](https://example.news/sizes).');
  assert.equal(markdownOf({ md: '', turns: [], words: 'plain' }), 'plain');
});

test('what leaves keeps the link’s address, the table and the turns: Markdown, a web page, plain words, Word and rich text', () => {
  const things = new Map([thing('page', { kind: 'page', url: 'https://example.news/gears', title: 'How gears think', by: 'Ada Wheelwright', site: 'example.news' }), thing('gears', { of: 'page', words: "Gears mesh (here's an example) or slip.", md: GEARS }), thing('table', { of: 'page', words: 'Sizes Partition Size', md: TABLE }), thing('chat', { of: 'page', words: 'How much? See sizes.', md: 'x', turns: TURNS as Thing['turns'] }), thing('old', { of: 'page', words: 'only **words**' })].map((t) => [t.id, t]));
  const k: Knows = { thing: (id) => things.get(id), name: () => '', picture: () => null, notes: () => [] };
  const l = leaving(k, ['gears', 'table', 'chat', 'old'].map((id) => ({ words: '', look: '', depth: 0, things: [id] })), { title: 'Read' });
  const md = toMd(l);
  assert.match(md, /^> Gears \*\*mesh\*\* \(\[here's an example\]\(https:\/\/example\.news\/mesh\?x=1#how\)\) or slip\./m);
  assert.match(md, /^> \| Partition \| Size \|\n> \| --- \| --- \|\n> \| Linux — \[Btrfs\]\(https:\/\/example\.news\/btrfs\) or ext4 \| 900GB \|/m);
  assert.match(md, /^> - two\n> {3}1\. inner/m); assert.match(md, /^> \*\*You\*\*\n>\n> How \*much\*\?/m); assert.match(md, /^> only \\\*\\\*words\\\*\\\*/m);
  const html = toHtml(l, { src: () => '', wide: 600 });
  assert.match(html, /<blockquote><p>Gears <(b|strong)>mesh<\/\1> \(<a href="https:\/\/example\.news\/mesh\?x=1#how">here(&#39;|')s an example<\/a>\) or slip\.<\/p><\/blockquote>/);
  assert.match(html, /<blockquote>.*<table[^>]*>.*<th[^>]*>Partition<\/th>.*<a href="https:\/\/example\.news\/btrfs">Btrfs<\/a>.*<\/table>.*<ul>.*<li>one\s*<\/li>.*<\/blockquote>/s);
  assert.match(toText(l), /Partition\tSize\nLinux — Btrfs \(https:\/\/example\.news\/btrfs\) or ext4\t900GB/);
  const rtf = toRtf(l);
  assert.ok(rtf.includes('HYPERLINK "https://example.news/mesh?x=1#how"') && rtf.includes('\\trowd'), 'rich text');
  const docx = toDocx(l).toString('latin1');
  assert.ok(docx.length > 2000);
});

test('words made to take for ever, or to go deeper than can be read, are read in a moment or are only words', () => {
  // Stars that close nothing: 240 letters of them were never done with, before.
  for (const unit of ['**a ', '*a **b ', '__a ', '~~a ', '[a ', '![a](', '`a ', '$a ']) {
    const from = performance.now(), p = passage({ md: unit.repeat(Math.floor(MOST_MD / unit.length)), turns: [] });
    assert.ok(performance.now() - from < 5000, `${unit}: ${Math.round(performance.now() - from)} ms`); assert.ok(p, unit);
  }
  assert.equal(passage({ md: '**a '.repeat(60), turns: [] })!.said[0].bits[0].words, '\\*\\*a '.repeat(60).trim());
  // A quotation in a quotation, thirty thousand deep, and a point in a point: so deep and no deeper, and what is left is words.
  for (const unit of ['> ', '1. ', '- ']) assert.ok(passage({ md: `${unit.repeat(MOST_MD / unit.length - 1)}x`, turns: [] }), unit);
  assert.equal(passage({ md: '> > > deep', turns: [] })!.said[0].bits[0].look, 'quote');
  // What is bold, and ends near where it began, is bold as before.
  assert.deepEqual(read(passage({ md: `**${'bold '.repeat(200)}words** after`, turns: [] })!.said[0].bits[0].words).map((r) => !!r.b), [true, false]);
});

test('points taken from the middle of a list keep their numbers; a link of several looks is one link with one address', () => {
  const p = passage({ md: '3. third\n4. fourth\n   1. inner\n5. fifth\n\nand\n\n1. one\n2. two', turns: [] })!;
  assert.deepEqual(p.said[0].bits.map((b) => [b.words, b.n]), [['third', 3], ['fourth', 4], ['inner', undefined], ['fifth', 5], ['and', undefined], ['one', undefined], ['two', undefined]]);
  const things = new Map([thing('page', { kind: 'page', url: 'https://example.news/steps', title: 'Steps' }), thing('steps', { of: 'page', words: 'third fourth', md: '3. third\n4. fourth' }), thing('link', { of: 'page', words: "see Disk Utility's guide.", md: "see [Disk *Utility*'s guide](https://example.news/disk) and ==no mark==." })].map((t) => [t.id, t]));
  const l = leaving({ thing: (id) => things.get(id), name: () => '', picture: () => null, notes: () => [] }, ['steps', 'link'].map((id) => ({ words: '', look: '', depth: 0, things: [id] })), { title: '' });
  assert.match(toMd(l), /^> 3\. third\n> 4\. fourth/m); assert.match(toText(l), /^3\. third\n4\. fourth/m);
  assert.match(toHtml(l, { src: () => '', wide: 600 }), /<ol start="3">/);
  assert.match(toText(l), /see Disk Utility's guide \(https:\/\/example\.news\/disk\) and ==no mark==\./, 'its address once, after its words; and two signs of equality mark nothing in a stranger’s words');
  assert.equal(toText(l).split('https://example.news/disk').length, 2);
});

test('the sender is told what of a passage was cut or left out; a put that kept all of it answers as before', async () => {
  const o = new Outline(place(), new Settings(place())), a = new Answers(o), from = { app: 'player', name: 'PiP Player' };
  const ask = async (m: Record<string, unknown>): Promise<Record<string, any>> => JSON.parse(JSON.stringify(await a.answer(JSON.parse(JSON.stringify({ do: 'put', from: { url: 'https://example.news/long' }, ...m })), from)));
  try {
    const whole = await ask({ quote: 'Gears mesh', quoteMd: GEARS, turns: TURNS });
    assert.equal('cut' in whole, false, 'nothing cut: no such field, as an older sender expects');
    const long = await ask({ quote: 'w'.repeat(MOST_WORDS + 5), quoteMd: 'x'.repeat(MOST_MD + 1), turns: [TURNS[0], { role: 'user', by: 'You', md: 'y'.repeat(MOST_MD) }] }), kept = o.store.things.get(long.thing.slice(2))!;
    assert.deepEqual(long.cut, ['quote', 'quoteMd', 'turns']);
    assert.ok(long.at && long.page, 'it is put all the same');
    assert.deepEqual([kept.words.length, kept.md, kept.turns], [MOST_WORDS, '', []]);
    assert.deepEqual((await ask({ quote: 'short', quoteMd: 'x'.repeat(MOST_MD + 1) })).cut, ['quoteMd']);
    assert.deepEqual((await ask({ id: 'again-1', quote: 'named', turns: Array.from({ length: MOST_TURNS + 1 }, () => TURNS[0]) })).cut, ['turns']);
    assert.deepEqual((await ask({ id: 'again-1', quote: 'named', turns: Array.from({ length: MOST_TURNS + 1 }, () => TURNS[0]) })).cut, ['turns'], 'sent again, it hears the same');
    // What was never a passage, or was not words at all, is not said to be cut.
    assert.deepEqual([cutOf({ text: 'mine', quoteMd: 'x'.repeat(MOST_MD + 1) }), cutOf({ quote: 'x', quoteMd: 5, turns: 'no' }), cutOf({ quote: 'x', turns: [{ md: '  ' }] })], [[], [], []]);
  } finally { o.close(); }
});
