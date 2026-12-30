import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { toDocx, toRtf, zip } from '../core/docx.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { atMoment, leaving, toHtml, toMd, toText, toWords, type Knows, type Leaf } from '../core/out.ts';
import { clean, type Thing } from '../core/model.ts';
import { Sender } from '../core/send.ts';

const thing = (id: string, f: Partial<Thing>): Thing => ({ id, kind: 'page', url: '', src: '', file: '', hash: '', bytes: 0, mime: '', title: '', by: '', site: '', about: '', w: 0, h: 0, secs: 0, tint: [], thumb: 0, of: '', spot: null, words: '', md: '', turns: [], via: '', show: false, made: Date.UTC(2026, 11, 25, 12), gone: 0, ...f });
const things = new Map([
  thing('book', { url: 'https://example.org/drawing#top', title: 'The Elements of Drawing', by: 'John Ruskin', site: 'example.org' }),
  thing('eye', { kind: 'piece', of: 'book', words: 'the innocence of the eye; that is to say, of a sort of childish perception', spot: { exact: 'the innocence of the eye' } }),
  thing('flat', { kind: 'piece', of: 'book', words: 'these flat stains of colour' }),
  thing('surf', { kind: 'picture', title: 'Surf', by: 'W. T. Richards', url: 'https://museum.example/surf', site: 'museum.example', w: 1200, h: 800, mime: 'image/jpeg' }),
  thing('mine', { kind: 'picture', w: 800, h: 600, mime: 'image/jpeg' }),
  thing('fix', { kind: 'piece', mime: 'code/ts', words: 'const a = b < c;\nreturn `x`;', url: 'https://forum.example/q/12#answer-3', title: 'Why is it undefined?', site: 'forum.example' }),
  thing('talk', { kind: 'film', url: 'https://www.youtube.com/watch?v=abc', title: 'A talk', site: 'youtube.com' }),
  thing('scan', { kind: 'pdf', title: 'Notes', url: 'https://example.org/n.pdf', site: 'example.org' }),
  thing('page7', { kind: 'piece', of: 'scan', words: 'on the seventh page', spot: { page: 7 } }),
].map((t) => [t.id, t]));
const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
const k: Knows = { thing: (id) => things.get(id), name: (to) => ({ 'l:lib': 'Light on water', 't:book': 'The Elements of Drawing' })[to] ?? '', picture: (t) => (t.id === 'surf' ? { mime: 'image/png', data: dot, w: 1200, h: 800 } : null), notes: (t) => (t.id === 'surf' ? [{ x: .2, y: .1, words: 'warm <here>' }] : []) };
const line = (words: string, more: Partial<Leaf> = {}): Leaf => ({ words, look: '', depth: 0, things: [], ...more });
const essay: Leaf[] = [
  line('To see it, _stop_ knowing', { look: 'h1' }), line('Begin with **the lock** at `four`, see [[l:lib]] & [a page](https://example.org/a_%28b%29).'),
  line('', { things: ['eye'] }), line('Like this.', { things: ['surf', 'mine'] }), line('one', { look: 'li' }), line('under it', { look: 'li', depth: 1 }), line('two', { look: 'li' }), line('done', { look: 'todo', done: true }),
  line('', { things: ['fix'] }), line('', { things: ['flat'] }), line('a loose one', { at: { x: 700, y: 4 } }), line('he says it here', { at: { t: 83, slug: 'talk' }, things: ['talk'] }), line('', { things: ['page7'] }), line('', { look: 'hr' }), line('if (a) { b(); }', { look: 'code' }),
];

test('sources are numbered in the order they are met, once each, and stand at the end', () => {
  const l = leaving(k, essay, { title: 'The slow essay' });
  assert.deepEqual(l.sources.map((s) => [s.n, s.title]), [[1, 'The Elements of Drawing'], [2, 'Surf'], [3, 'Why is it undefined?'], [4, 'Notes']]);
  assert.equal(l.of.get('flat')!.source, l.of.get('eye')!.source);
  assert.equal(l.of.has('mine'), false, 'one’s own photograph has no source');
  assert.equal(l.of.get('page7')!.at, 'p. 7');
  assert.equal(l.blocks.some((b) => b.is === 'beside'), false, 'notes in the margin stay here');
  assert.equal(leaving(k, essay, { beside: true }).blocks.filter((b) => b.is === 'beside').length, 1);
});

test('a link leads to the exact words, and to the moment', () => {
  assert.equal(toWords('https://a.b/c#answer-3', 'a - b, c'), 'https://a.b/c#answer-3:~:text=a%20%2D%20b%2C%20c');
  assert.equal(toWords('https://a.b/c', 'one two three four five six seven eight nine ten eleven'), 'https://a.b/c#:~:text=one%20two%20three%20four%20five,seven%20eight%20nine%20ten%20eleven');
  assert.equal(atMoment('https://www.youtube.com/watch?v=abc', 83.4), 'https://www.youtube.com/watch?v=abc&t=83s');
  assert.equal(atMoment('https://vimeo.com/1', 5), 'https://vimeo.com/1#t=5s');
  assert.equal(atMoment('https://example.org/a.mp4', 5), 'https://example.org/a.mp4#t=5');
});

test('as text, as Markdown, as HTML: headings, lists, code and quotations stay what they are', () => {
  const l = leaving(k, essay, { title: 'The slow essay' }), text = toText(l), md = toMd(l, (t) => `pics/${t.id} 1.png`), html = toHtml(l, { src: () => 'x.png', wide: 600 });
  assert.match(text, /- one\n    - under it\n- two\n\[x\] done/);
  assert.match(text, /Sources\n1\. John Ruskin, The Elements of Drawing, https:\/\/example\.org\/drawing#top\n2\. /);
  assert.match(md, /^# The slow essay\n\n## To see it, \*stop\* knowing/);
  assert.match(md, /- one\n  - under it\n- two\n- \[x\] done/);
  assert.match(md, /!\[W\. T\. Richards, Surf\]\(<pics\/surf 1\.png>\)\[\^2\]/);
  assert.match(md, /```ts\nconst a = b < c;\nreturn `x`;\n```/);
  assert.match(md, /\n\[\^1\]: John Ruskin, \*The Elements of Drawing\*/);
  assert.match(html, /<ul>\n<li>one\n<ul>\n<li>under it\n<\/li><\/ul>\n<\/li>\n<li>two\n<\/li>/);
  assert.match(html, /const a = b &lt; c;\nreturn `x`;/);
  assert.match(html, /<strong>the lock<\/strong> at <code[^>]*>four<\/code>, see Light on water &amp; <a href="https:\/\/example\.org\/a_%28b%29">a page<\/a>/);
  assert.match(html, /<a href="https:\/\/www\.youtube\.com\/watch\?v=abc&amp;t=83s">1:23<\/a>/);
  for (const tag of ['ul', 'li', 'p', 'blockquote', 'pre', 'ol']) assert.equal(html.split(new RegExp(`<${tag}[ >]`)).length, html.split(`</${tag}>`).length, tag);
});

test('one source is said where it is used, without a number', () => {
  const l = leaving(k, [line('', { things: ['eye'] })]), html = toHtml(l, { src: () => '', wide: 600 });
  assert.doesNotMatch(html, /<sup>|Sources/);
  assert.match(html, /John Ruskin, <a href="https:\/\/example\.org\/drawing#top:~:text=/);
});

test('what cannot be read as an address never becomes a link', () => {
  things.set('bad', thing('bad', { ...clean('thing', { url: 'javascript:alert(1)' }), title: 'Bad', site: 'bad', kind: 'page' }));
  const html = toHtml(leaving(k, [line('', { things: ['bad'] }), line('[x](javascript:alert(1))')]), { src: () => '', wide: 600 });
  assert.doesNotMatch(html, /href="javascript/i);
});

test('a Word document opens elsewhere with its headings, lists, links and pictures', { skip: !has('python3', ['-c', 'import docx']) }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'out-')), at = join(dir, 'a.docx');
  try {
    writeFileSync(at, toDocx(leaving(k, essay, { title: 'The slow essay' })));
    const said = JSON.parse(execFileSync('python3', ['-I', '-c', `import docx,json,sys
d=docx.Document(sys.argv[1]); print(json.dumps({"p":[[p.style.name,p.text] for p in d.paragraphs],"pics":len(d.inline_shapes),"links":[r.target_ref for r in d.part.rels.values() if r.is_external],"title":d.core_properties.title}))`, at], { encoding: 'utf8' })) as { p: [string, string][]; pics: number; links: string[]; title: string };
    assert.equal(said.title, 'The slow essay');
    assert.equal(said.pics, 1);
    assert.deepEqual(said.p.slice(0, 2), [['Title', 'The slow essay'], ['Heading 1', 'To see it, stop knowing']]);
    assert.ok(said.p.some(([s, t]) => s === 'Quote' && t.startsWith('the innocence')) && said.p.some(([s, t]) => s === 'Code' && t.includes('b < c;\nreturn')));
    assert.equal(said.p.filter(([s]) => s === 'List Paragraph').length, 4 + 4);
    assert.ok(said.links.includes('https://example.org/a_%28b%29'));
  } finally { rmSync(dir, { recursive: true }); }
});

test('rich text and archives are well formed', () => {
  const rtf = toRtf(leaving(k, essay, { title: 'Ünïcode {braces} \\ 🌊' }));
  let deep = 0;
  for (let i = 0; i < rtf.length; i++) { if (rtf[i] === '\\') { i++; continue; } if (rtf[i] === '{') deep++; else if (rtf[i] === '}') { deep--; assert.ok(deep >= 0); } }
  assert.equal(deep, 0);
  assert.match(rtf, /\\u220\?n\\u239\?code \\\{braces\\\} \\\\ \\u-10180\?\\u-8438\?/);
  assert.doesNotMatch(rtf, /[^\x00-\x7f]/);
  const z = zip([{ name: 'a.txt', data: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, { name: 'é/b.png', data: dot }]);
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
});

test('a page leaves as a file under an address of its own, with its pictures in it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'out-'));
  const o = new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own')));
  try {
    const put = await o.put({ to: 'The slow essay', data: dot.toString('base64'), name: 'dot.png', title: 'Dot', from: { url: 'https://museum.example/dot' } });
    await o.put({ to: 'The slow essay', text: 'and **so** it goes' });
    o.store.change([['line', 'note000001', { page: `t:${put.thing}`, words: 'here', at: { x: .5, y: .5 }, in: put.line, made: Date.now() }]]);
    for (let i = 0; i < 200 && !o.store.things.get(put.thing)!.file; i++) await new Promise((r) => setTimeout(r, 5));   // its file is written just after
    const s = new Sender(o, dir), ask = async (body: object): Promise<{ url: string; name: string }> => (await (await s.answer('/api/out', new Request('http://x/api/out', { method: 'POST', body: JSON.stringify(body) }), new URL('http://x/api/out')))!.json()) as { url: string; name: string };
    const page = `l:${o.library('The slow essay')!.id}`, html = await ask({ as: 'html', page }), md = await ask({ as: 'md', page });
    assert.equal(html.name, 'The slow essay.html');
    assert.equal(md.name, 'The slow essay.zip', 'a text with pictures leaves with them');
    const got = await (await s.answer(new URL(`http://x${html.url}`).pathname, new Request(`http://x${html.url}`), new URL(`http://x${html.url}`)))!.text();
    assert.match(got, /<title>The slow essay<\/title>[^]*src="data:image\/png;base64,[^]*<span class="mine">here<\/span>[^]*<strong>so<\/strong>/);
    const clip = s.clip({ as: 'clip', page });
    assert.match(clip.html, /<img src="data:image\/png/); assert.match(clip.rtf, /\\pngblip/); assert.match(clip.text, /and so it goes/);
    s.keepFair(put.thing, 'abc123', dot);
    assert.throws(() => s.keepFair('../../x', 'abc', dot)); assert.throws(() => s.keepFair(put.thing, '../x', dot));
  } finally { o.close(); rmSync(dir, { recursive: true }); }
});

// as it stands in the page -------------------------------------------------------------------------------------------

test('a plain line set in under another leaves as one of its points, in every form', () => {
  const l = leaving(k, [line('notes from using it'), line('need a way to find', { depth: 1 }), line('and deeper', { depth: 2 }), line('he says it here', { depth: 1, at: { t: 83, slug: 'talk' } }), line('at the edge again')]);
  assert.deepEqual(l.blocks.map((b) => [b.is, 'depth' in b ? b.depth : 0]), [['words', 0], ['point', 1], ['point', 2], ['words', 1], ['words', 0]]);
  assert.match(toText(l), /notes from using it\n\n    - need a way to find\n        - and deeper/);
  assert.match(toHtml(l, { src: () => '', wide: 600 }), /<p>notes from using it<\/p>\n<ul>\n<li style="list-style:none">\n<ul>\n<li>need a way to find\n<ul>\n<li>and deeper/);
});

test('a page that came with a picture leaves as it stands in the page: its picture, its name, where it is from as a link', () => {
  const pic = { mime: 'image/jpeg', data: dot, w: 640, h: 360 };
  things.set('post', thing('post', { url: 'https://x.com/ItzBasin/status/2137788805445029918', title: '@ItzBasin', by: '@ItzBasin', site: 'x.com', w: 168, h: 112, thumb: 5 }));
  things.set('large', thing('large', { url: 'https://x.com/SON/status/21', title: '@SON', by: '@SON', site: 'x.com', w: 1200, h: 800, thumb: 5 }));
  things.set('bare', thing('bare', { url: 'https://nothing.example/a', title: 'Nothing to show', site: 'nothing.example' }));
  const kk: Knows = { ...k, picture: (t) => (t.id === 'post' || t.id === 'large' ? pic : null) }, l = leaving(kk, [line('', { things: ['post'] }), line('said of it', { things: ['large'] }), line('', { things: ['bare'] })]);
  const page = toHtml(l, { src: () => 'p.jpg', wide: 650, page: true }), plain = toHtml(l, { src: () => 'p.jpg', wide: 600 });
  // A small picture stands beside the name; where it is from leads there; its number leads to the sources.
  assert.match(page, /<div class="card"><a href="https:\/\/x\.com\/ItzBasin\/status\/2137788805445029918"><img class="face" src="p\.jpg" alt="" width="84" height="\d+"><\/a><div><strong><span class="read"><a href="[^"]+">@ItzBasin<\/a><\/span><\/strong><small><span class="read"><a href="https:\/\/x\.com\/ItzBasin\/status\/2137788805445029918">x\.com\/ItzBasin\/status\/213…<\/a><\/span><sup><a href="#source-1">1<\/a><\/sup><\/small><\/div><\/div>/);
  // One to look at is a picture, no wider than the words and no taller than half a sheet, with its name under it.
  const m = /<figure class="posted" style="flex:0 1 ([\d.%px]+)"><span class="pic"><a href="https:\/\/x\.com\/SON\/status\/21"><img src="p\.jpg" alt="@SON" width="(\d+)" height="(\d+)"><\/a><\/span><figcaption><strong><span class="read">@SON<\/span><\/strong><small>/.exec(page);
  assert.ok(m, page);
  assert.deepEqual([m[1], Number(m[2]), Number(m[3])], ['100%', 650, 433]);
  assert.match(page, /<p><span class="mine">said of it<\/span><\/p>/);
  // One with no picture is still its name over where it is from, the address a link; for another app, a line that leads there.
  assert.match(page, /<div class="card"><div><strong><span class="read"><a href="https:\/\/nothing\.example\/a">Nothing to show<\/a><\/span><\/strong><small><span class="read"><a href="https:\/\/nothing\.example\/a">nothing\.example\/a<\/a><\/span>/);
  assert.match(plain, /<p><a href="https:\/\/nothing\.example\/a">Nothing to show<\/a><\/p>/);
  // Only the sources are set smaller: a numbered list of one's own is as large as one's points.
  assert.match(page, /<ol class="sources"><li id="source-1">/);
  assert.match(plain, /<ol><li id="source-1">/);
  // Another app gets the picture over the name.
  assert.match(plain, /<p><a href="https:\/\/x\.com\/ItzBasin[^"]+"><img src="p\.jpg" alt="" width="84" height="47"><\/a><\/p><p><a href="[^"]+">@ItzBasin<\/a><\/p>/);
  // A post known only by whose it is, is said once among the sources, with no empty name.
  assert.match(page, /<li id="source-1">@ItzBasin, <a href="https:\/\/x\.com\/ItzBasin\/status\/2137788805445029918">/);
  assert.doesNotMatch(page + plain, /, ,|<em><\/em>/);
  assert.doesNotMatch(toRtf(l), /\{\\i \}/);
});

test('a picture alone is as large as in the page, a film is its frame with its name, its length and where it is from', () => {
  things.set('clip', thing('clip', { kind: 'film', url: 'https://x.com/SON/status/22', title: '@SON', by: '@SON', site: 'x.com', w: 360, h: 640, secs: 83, thumb: 5 }));
  things.set('own', thing('own', { kind: 'film', title: 'On the way there', w: 640, h: 360, secs: 7, mime: 'video/webm' }));
  // The frame without its black bars is what the window made of it: wider than tall, though the film is upright.
  const kk: Knows = { ...k, picture: (t) => (t.id === 'clip' ? { mime: 'image/jpeg', data: dot, w: 360, h: 380 } : t.id === 'mine' ? { mime: 'image/jpeg', data: dot, w: 400, h: 2000 } : t.id === 'surf' ? { mime: 'image/png', data: dot, w: 1200, h: 800 } : null), notes: () => [] };
  const l = leaving(kk, [line('', { things: ['clip'] }), line('', { things: ['own'] }), line('', { things: ['mine'] }), line('', { things: ['surf'] }), line('one', { look: 'li' }), line('', { things: ['surf'], depth: 1 }), line('two', { look: 'li', depth: 1 })]), page = toHtml(l, { src: () => 'p.jpg', wide: 650, page: true });
  assert.match(page, /<figure style="flex:0 1 360px"><span class="pic"><a href="https:\/\/x\.com\/SON\/status\/22"><img src="p\.jpg" alt="@SON" width="360" height="380"><\/a><\/span><figcaption><a href="https:\/\/x\.com\/SON\/status\/22">@SON<\/a><sup><a href="#source-1">1<\/a><\/sup> · 1:23<\/figcaption><\/figure>/);
  assert.match(page, /<figcaption>On the way there · 0:07<\/figcaption>/);
  // Never taller than half a sheet, never wider than the words.
  assert.match(page, /<figure style="flex:0 1 640px"><span class="pic"><img src="p\.jpg" alt="On the way there" width="640" height="360">/);
  assert.match(page, /<figure style="flex:0 1 92px"><span class="pic"><img src="p\.jpg" alt="" width="92" height="460">/);
  assert.match(page, /<figure style="flex:0 1 100%"><span class="pic"><img src="p\.jpg" alt="W\. T\. Richards, Surf" width="650" height="433">/);
  // A thing whose line is set in under a point stands within that point, and the points after it go on there.
  assert.match(page, /<li><span class="mine">one<\/span>\n<div class="row"><figure [^]*?<\/figure><\/div>\n<ul>\n<li><span class="mine">two<\/span>\n<\/li><\/ul>\n<\/li><\/ul>/);
  for (const tag of ['ul', 'li', 'figure', 'div']) assert.equal(page.split(new RegExp(`<${tag}[ >]`)).length, page.split(`</${tag}>`).length, tag);
});

test('what is written on a film stands on the part of its frame that is left, and the film plays in that shape', () => {
  // 360 by 640, black over 150 lines of its top and 110 of its foot: the picture is the 380 lines between.
  const part = { x: 0, y: 150 / 640, w: 1, h: 380 / 640 }, kk: Knows = { ...k, picture: (t) => (t.id === 'own' ? { mime: 'image/jpeg', data: dot, w: 360, h: 380, part } : null), notes: (t) => (t.id === 'own' ? [{ x: .5, y: 340 / 640, words: 'the moon' }, { x: .1, y: .05, words: 'on the bar' }] : []) };
  const l = leaving(kk, [line('', { things: ['own'] })]), page = toHtml(l, { src: () => 'p.jpg', wide: 650, page: true, file: () => 'f.webm' });
  assert.match(page, /<span class="note" style="left:50\.0%;top:50\.0%"><span class="mine">the moon/);
  assert.match(page, /<span class="note" style="left:10\.0%;top:0\.0%"><span class="mine">on the bar/);
  // The film itself would take its own shape again, bars and all, once it is read: it is held to the picture's.
  assert.match(page, /<video [^>]*width="360" height="380" style="aspect-ratio:360\/380;object-position:50% 57\.7%"><\/video>/);
  // Without a part (a frame with no bars), where it was written.
  assert.match(toHtml(leaving({ ...kk, picture: () => ({ mime: 'image/jpeg', data: dot, w: 360, h: 640 }) }, [line('', { things: ['own'] })]), { src: () => 'p.jpg', wide: 650, page: true }), /left:10\.0%;top:5\.0%/);
});

test('a page for paper: its colour to every edge of the sheet, its margins within, nothing cut where it need not be', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'out-'));
  const o = new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own')));
  try {
    await o.put({ to: 'On paper', text: 'words' });
    const s = new Sender(o, dir), page = `l:${o.library('On paper')!.id}`, get = async (body: object): Promise<string> => { const { url } = await (await s.answer('/api/out', new Request('http://x/api/out', { method: 'POST', body: JSON.stringify(body) }), new URL('http://x/api/out')))!.json() as { url: string }; return (await s.answer(new URL(`http://x${url}`).pathname, new Request(`http://x${url}`), new URL(`http://x${url}`)))!.text(); };
    const got = await get({ as: 'html', page, print: true, look: { css: '--paper:#f99e45;--ink:#1d1610', faces: '' } });
    assert.match(got, /:root\{--paper:#f99e45;--ink:#1d1610\}/);
    assert.match(got, /html\{background:var\(--paper,#fff\)/);
    // No margin of the sheet's own, which would stay white: the page's own, on every sheet.
    assert.match(got, /@page\{margin:0\}@media print\{html\{[^}]*print-color-adjust:exact\}main\{max-width:none;padding:17mm 19mm;[^}]*box-decoration-break:clone\}\}/);
    assert.match(got, /figure,\.card,pre,tr,blockquote p,p,\.sources li\{break-inside:avoid\}/);
    assert.match(got, /\.pic video\{object-fit:cover\}/);
    assert.doesNotMatch(got, /[^.\w]ol\{font-size/, 'a numbered list is not set smaller than the points beside it');
    // The part of a film's frame a picture shows is kept beside it, and given with it; a picture made again whole has none.
    s.keepFair('film1', '0', Buffer.from([0xff, 0xd8, 0xff, 0xd9]), '0.0000,0.2344,1.0000,0.5938');
    assert.equal(readFileSync(join(o.settings.dir, 'fair', 'film1-0.jpg.part'), 'utf8'), '0.0000,0.2344,1.0000,0.5938');
    s.keepFair('film1', '0', Buffer.from([0xff, 0xd8, 0xff, 0xd9]), '../../x');
    assert.equal(existsSync(join(o.settings.dir, 'fair', 'film1-0.jpg.part')), false);
    // On white: the letters only, no colour of the page's.
    assert.doesNotMatch(await get({ as: 'html', page, print: true, look: { css: '--own:"o-x",sans-serif', faces: '' } }), /--paper:/);
  } finally { o.close(); rmSync(dir, { recursive: true }); }
});

function has(what: string, args: string[]): boolean { try { execFileSync(what, args, { stdio: 'ignore' }); return true; } catch { return false; } }
