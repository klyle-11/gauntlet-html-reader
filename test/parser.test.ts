import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../src/build.ts';
import { parseCorpus } from '../src/parser/index.ts';
import { canonicalSection, headings, parseModuleHeading } from '../src/parser/split.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const corpus = parseCorpus(ROOT);
const count = (vol: string) => [...corpus.modules.values()].filter((m) => m.volume === vol).length;

test('module counts per volume', () => {
  assert.deepEqual(
    ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'PHP'].map(count),
    [25, 21, 13, 12, 13, 18, 3, 1, 4, 4, 7, 4, 5],
  );
});

test('IV and VI share M60–M71 but get distinct keys', () => {
  assert.equal(corpus.modules.get('IV-M60')!.title, 'Stop Writing Java in C#');
  assert.equal(corpus.modules.get('VI-M60')!.title, 'The Text Is the Contract');
});

test('module heading formats', () => {
  assert.deepEqual(parseModuleHeading('M1 — One Honest Endpoint · Java Spring Boot → React · (M)'), {
    id: 'M1', title: 'One Honest Endpoint', stack: 'Java Spring Boot → React', size: 'M',
  });
  assert.equal(parseModuleHeading('RR10 — The Community Board Has Rules · Review queues · Medium to Large')!.size, 'M–L');
  assert.equal(parseModuleHeading('M6 — The Cache You Can Explain · LRU in React · (M) · _hosts the rep circuit_')!.size, 'M');
  assert.equal(parseModuleHeading('M60 — Stop Writing Java in C#')!.stack, undefined);
  assert.equal(parseModuleHeading('34. Choosing the next hint'), null);
});

test('IV metadata line becomes size and stack', () => {
  const m = corpus.modules.get('IV-M60')!;
  assert.equal(m.size, 'M');
  assert.equal(m.meta, '~3 protected blocks');
  assert.match(m.stack!, /^C# · \.NET runtime/);
});

test('every volume I/II/III/VI module has the core sections', () => {
  for (const m of corpus.modules.values()) {
    if (m.volume === 'IV') continue;
    const have = new Set(m.sections.map((s) => s.canonical));
    for (const c of ['story', 'briefing', 'trap', 'feature', 'decisions', 'research', 'measure', 'prove'])
      assert.ok(have.has(c as never), `${m.key} is missing ${c}`);
  }
});

test('every module has exactly one Ground Floor, right after its Story', () => {
  for (const m of corpus.modules.values()) {
    const order = m.sections.map((s) => s.canonical);
    assert.equal(order.filter((c) => c === 'groundfloor').length, 1, `${m.key} needs exactly one Ground Floor`);
    const gf = order.indexOf('groundfloor');
    const story = order.indexOf('story');
    // IV-M70 (the capstone) has no Story, so its Ground Floor opens the module.
    if (story >= 0) assert.equal(gf, story + 1, `${m.key}: Ground Floor doesn't follow the Story`);
    else assert.equal(order.slice(0, gf).filter((c) => c !== 'lead').length, 0, `${m.key}: Ground Floor isn't first`);
    // Every volume except IV has a Briefing, and the Ground Floor leads into it.
    if (m.volume !== 'IV') assert.equal(order[gf + 1], 'briefing', `${m.key}: Ground Floor isn't followed by the Briefing`);
  }
});

test('section names normalize across schemas', () => {
  assert.equal(canonicalSection('Hints ladder'), 'hints');
  assert.equal(canonicalSection('Hint ladder'), 'hints');
  assert.equal(canonicalSection('Out of scope (fence)'), 'fence');
  assert.equal(canonicalSection('Research targets and stops'), 'research');
  assert.equal(canonicalSection('Prove it in three rooms'), 'prove');
  assert.equal(canonicalSection('The build'), 'feature');
  assert.equal(canonicalSection('Ground Floor — How a request becomes code'), 'groundfloor');
  assert.equal(canonicalSection('Concept translation'), 'extra');
});

test('headings inside code fences are not headings', () => {
  const hs = headings(['# Real', '```bash', '# comment', '```', '## Also real']);
  assert.deepEqual(hs.map((h) => h.text), ['Real', 'Also real']);
});

test('no source text is dropped from modules', () => {
  // Every non-heading, non-anchor line of a module's source span appears in its sections.
  const m = corpus.modules.get('I-M1')!;
  const all = m.sections.map((s) => s.md).join('\n');
  assert.ok(all.includes('**Anchors:** the Java book'));
  assert.ok(all.includes('**Near-spoiler (after two attempts):**'));
});

test('by-stack grouping covers every module of every volume exactly once', () => {
  const keys = corpus.stacks.flatMap((g) => g.keys);
  assert.equal(keys.length, corpus.modules.size);
  assert.equal(new Set(keys).size, corpus.modules.size);
  assert.equal(corpus.stacks.find((g) => g.title === 'UI / Frontend')!.keys.length >= 8, true);
  assert.ok(corpus.stacks.find((g) => g.title === '.NET & Microsoft')!.keys.includes('IV-M60'));
});

test('build writes a self-contained site with no broken internal links', () => {
  const out = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  build(out, corpus);
  const files = new Set(readdirSync(out));
  assert.ok(files.has('index.html') && files.has('I-M1.html') && files.has('VI-M60.html') && files.has('stacks.html'));
  for (const f of files) {
    if (!f.endsWith('.html')) continue;
    const html = readFileSync(join(out, f), 'utf8');
    for (const [, href] of html.matchAll(/href="([^"#:]+\.html)/g)) assert.ok(files.has(href), `${f} links to missing ${href}`);
  }
  const v = readFileSync(join(out, 'VI-M61.html'), 'utf8');
  assert.match(v, /href="VI-M60.html"/, 'VI cross-references resolve within VI');
});

test('the colour levels guide is in the site, linked, and its code gives the colours Ground Floor uses', () => {
  const out = mkdtempSync(join(tmpdir(), 'gauntlet-guide-'));
  build(out, corpus);
  assert.match(readFileSync(join(out, 'XI-M105.html'), 'utf8'), /href="colour-levels\.html"/);
  const html = readFileSync(join(out, 'colour-levels.html'), 'utf8');
  const script = (id: string) => new RegExp(`<script id="${id}"[^>]*>([^]*?)</script>`).exec(html)![1];
  const { levels, inMode, lowestContrast, complete } = new Function(`${script('levels-code')}; return { levels, inMode, lowestContrast, complete };`)();
  const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const cases = JSON.parse(script('levels-tests'));
  assert.ok(cases.length >= 12);
  for (const c of cases) {
    const got = levels(inMode(c.theme, c.dark), c.dark);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(c.levels).sort());
    for (const [name, want] of Object.entries<string>(c.levels))
      channels(got[name]).forEach((v, i) => assert.ok(Math.abs(v - channels(want)[i]) <= 1, `${c.name}, dark ${c.dark}: ${name} is ${got[name]}, not ${want}`));
    assert.ok(lowestContrast(got).ratio >= 4.5);
  }
  const cream = complete({ background: '#fbf3dc', ink: '#2b2618', accent: '#7a4810' });
  for (const dark of [false, true]) assert.ok(lowestContrast(levels(inMode(cream, dark), dark)).ratio >= 4.5);
});

test('every page names its own address, for notes imported into the hub', () => {
  const out = mkdtempSync(join(tmpdir(), 'gauntlet-address-'));
  build(out, corpus);
  for (const f of readdirSync(out).filter((n) => n.endsWith('.html'))) {
    const from = /<!--\s*Saved from:[ \t]*(\S+)\s[^]*?-->/.exec(readFileSync(join(out, f), 'utf8').slice(0, 8192));
    assert.equal(from?.[1], `https://klyle-11.github.io/gauntlet-html-reader/${f}`);
  }
});

test('the PHP section is the book, then the PHP gauntlet under its original keys', () => {
  const entries = corpus.volumes.find((v) => v.config.id === 'PHP')!.entries;
  const split = entries.findIndex((e) => e.kind === 'group');
  const book = entries.slice(0, split).flatMap((e) => (e.kind === 'page' ? [corpus.pages.get(e.slug)!] : []));
  assert.equal(book.length, 14, 'introduction, chapters 0–10, glossary, references');
  // Saved work is stored under the key, so moving the modules out of Volume VII must not change it.
  assert.deepEqual(
    entries.slice(split).flatMap((e) => (e.kind === 'module' ? [e.key] : [])),
    ['VII-M78', 'VII-M79', 'VII-M80', 'VII-M81', 'VII-M82'],
  );
  assert.ok(book.some((p) => p.title.startsWith('Chapter 7: Security')));
  const out = mkdtempSync(join(tmpdir(), 'gauntlet-book-'));
  build(out, corpus);
  const intro = readFileSync(join(out, `${book[0].slug}.html`), 'utf8');
  assert.match(intro, new RegExp(`href="${book.find((p) => p.title.startsWith('Chapter 0'))!.slug}\\.html"`), 'contents links resolve to chapter pages');
  const last = readFileSync(join(out, `${book.find((p) => p.title.startsWith('Chapter 10'))!.slug}.html`), 'utf8');
  assert.match(last, /href="VII-M78.html"/, 'module mentions link to the PHP gauntlet');
  assert.match(readFileSync(join(out, 'vol-PHP.html'), 'utf8'), /The PHP Gauntlet — Steward[\s\S]*VII-M82\.html/);
  assert.doesNotMatch(readFileSync(join(out, 'vol-VII.html'), 'utf8'), /VII-M78/);
});

test('pages default to the dots skin, and Export HTML carries it', () => {
  const out = mkdtempSync(join(tmpdir(), 'gauntlet-dots-'));
  build(out, corpus);
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<html lang="en" data-skin="dots">/);
  assert.match(readFileSync(join(out, 'assets/dots.css'), 'utf8'), /:root\[data-skin="dots"\] body \{/);
  const exportCss = readFileSync(join(out, 'assets/export-css.js'), 'utf8');
  assert.match(exportCss, /data-skin=/, 'Export HTML carries the skin too');
  assert.match(exportCss, /:has\(\.theme-switch:checked\)/, 'Export HTML switches theme with no script');
  assert.doesNotMatch(exportCss, /\[data-theme=\\"dark\\"\]/, 'no dark rule waits on a script to set data-theme');
});
