// The hub's folder beside Outline: its documents are found and read where they are, and what is locked there is not there.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { Answers } from '../core/answers.ts';
import { api } from '../core/api.ts';
import { hubAt, hubTo } from '../core/bits.ts';
import { meant, saidIn, under } from '../core/doc.ts';
import { findHub, Settings } from '../core/home.ts';
import { Hub } from '../core/hub.ts';
import { LOCKED, Outline } from '../core/outline.ts';
import { where } from '../core/where.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'hub-'))); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** A workspace of the hub's, with these files in it. */
const folder = (files: Record<string, string | object>): string => { const dir = place(); put(dir, files); return dir; };
const put = (dir: string, files: Record<string, string | object>): void => { for (const [name, what] of Object.entries(files)) { const at = join(dir, name); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, typeof what === 'string' ? what : JSON.stringify(what)); } };
const opened = (hub: string, home = place()): Outline => { const o = new Outline(home, new Settings(place()), 'test', false, hub); open.push(o); return o; };
const LOCK = { salt: 'c2FsdA==', hash: 'aGFzaA==' };
const names = async (h: Hub, q: string): Promise<string[]> => (await h.find(q)).map((x) => x.key.slice(2)).sort();
/** Changed later than it was, for a disk that keeps no parts of a second. */
let tick = Date.now() / 1000;
const change = (dir: string, files: Record<string, string | object>): void => { put(dir, files); tick += 5; for (const name of Object.keys(files)) utimesSync(join(dir, name), tick, tick); };
const again = async (h: Hub): Promise<void> => { (h as unknown as { looked: number }).looked = 0; await h.ready(); };

const PAGE = `<!doctype html><html lang="en" data-skin="dots"><head><title>M82 — The Practice · Gauntlet</title><style>h1 { content: "bramble" }</style></head><body>
<header class="topbar"><nav>bramble</nav></header>
<main><h1>The Practice</h1><p>What it is like.</p>
<section><h2>Story</h2><p>The lighthouse keeper counts the ships &amp; writes them down.</p></section>
<section><h2>Research targets</h2><ul><li>Ring buffers in a kernel</li><li>What a tariff is</li></ul></section>
<section><h2>Story</h2><h5>A small one</h5><p>Told twice, with a lantern.</p></section></main>
<script>const bramble = 1 < 2;</script></body></html>`;

test('a document is read heading by heading, from a page and from Markdown, without what is only its looks', () => {
  const page = saidIn(PAGE, 'html');
  assert.equal(page.title, 'M82 — The Practice · Gauntlet');
  assert.deepEqual(page.sections.map((s) => [s.level, s.heading, s.slug]), [[1, 'The Practice', 'the-practice'], [2, 'Story', 'story'], [2, 'Research targets', 'research-targets'], [2, 'Story', 'story-2'], [5, 'A small one', 'a-small-one']]);
  assert.equal(page.sections[1].text, 'The lighthouse keeper counts the ships & writes them down.');
  assert.ok(!JSON.stringify(page).includes('bramble'), 'what is in scripts, styles and menus is not what it says');
  const md = saidIn('---\ntitle: Another name\ntags: [work, "two words"]\n---\n\nFirst **words**, a [link](https://example.org).\n\n# Tides\n\n- [ ] a point with `code`\n\n```js\n# not a heading\n```\n\nUnder a line\n---\nmore\n\n| Moon | Tide |\n|---|:-:|\n| **full** | high |\n', 'md');
  assert.deepEqual([md.title, md.tags], ['Tides', ['work', 'two-words']]);
  assert.deepEqual(md.sections.map((s) => [s.level, s.heading, s.text]), [[1, 'Tides', 'First words, a link.\na point with code\n\n# not a heading'], [2, 'Under a line', 'more\n\nMoon\nTide\nfull\nhigh']]);
  assert.equal(saidIn('---\ntitle: Only here\n---\nwords', 'md', 'file').title, 'Only here');
  assert.equal(saidIn('no title', 'md', 'file').title, 'file');
});

test('a heading is called what the hub calls it: there only some of them are counted', () => {
  // Twice the same name, the first time on a heading the hub does not go by.
  const said = saidIn('# A\n\n#### Notes\n\nx\n\n## Notes\n\ny\n\n## Notes\n\nz', 'md');
  assert.deepEqual(said.sections.map((s) => s.slug), ['a', 'notes', 'notes-2', 'notes-3']);
  assert.deepEqual(said.sections.map((s) => s.hub), ['a', '', 'notes', 'notes-2']);
  assert.deepEqual(under(said, 'notes-3', 'Notes'), { slug: 'notes-2', heading: 'Notes' });
  assert.deepEqual(under(said, 'notes', 'Notes'), { slug: 'a', heading: 'A' }, 'under one that it does not go by, it is the one above');
  assert.equal(meant(said, 'notes-2', 'Notes')?.text, 'z');
  assert.equal(meant(said, 'gone', 'notes')?.text, 'x', 'by its words, when its name is not there');
  assert.deepEqual(under(said, 'nowhere', 'Nowhere'), { slug: 'nowhere', heading: 'Nowhere' });
  // On a page it counts those in a menu as well, and the words of a button in a heading.
  const page = saidIn('<nav><h2>Story</h2></nav><h1>Page &rarr; one<br>more</h1><h2>Story</h2><p>x</p><div class="toc"><h3>Story</h3></div><h2>Told <button>Copy</button></h2><h4>Low</h4>', 'html');
  assert.deepEqual(page.sections.map((s) => [s.heading, s.slug, s.hub]), [['Page → onemore', 'page-onemore', 'page-onemore'], ['Story', 'story', 'story-2'], ['Told', 'told', 'told-copy'], ['Low', 'low', '']]);
});

test('an address says where a document is, whatever it is called', () => {
  for (const [path, slug] of [['Gauntlet/VII-M82.html', 'research-targets'], ['C# notes/100% sure?.md', ''], ['Bücher/Straße 7.md', 'überblick']]) assert.deepEqual(hubAt(hubTo(path, slug)), { path, slug });
  assert.equal(hubAt('https://example.org'), null);
});

test('its documents are listed and found by any of their words, each part of them by itself', async () => {
  const dir = folder({
    'hub.json': {}, 'Gauntlet/VII-M82.html': PAGE, 'Sea/tides.md': '# Tides\n\nThe moon pulls the water.\n\n## Spring tide\n\nWhen the lantern moon is full.', 'code/wave.py': 'def wave():\n    return "lantern"\n',
    'links.txt': 'https://example.org/lantern', 'plain.txt': 'a lantern in a text without a link', 'CLAUDE.md': 'lantern', 'notes/notes.json': '{"lantern":1}', 'notes/mine.md': 'lantern', 'Notes/yours.md': 'the other lantern', '.hidden/x.md': 'lantern', 'a.json': '{"x":"lantern"}', 'Sea/chart lantern.png': 'x',
    'Shared/Outline/Pages/Days/2026-12-25.md': 'my lantern', 'Apps/Other/list.md': 'lantern',
  }), h = new Hub(dir);
  await h.ready();
  assert.deepEqual(await names(h, 'lantern'), ['Gauntlet/VII-M82.html#a-small-one', 'Notes/yours.md', 'Sea/chart lantern.png', 'Sea/tides.md#spring-tide', 'code/wave.py', 'links.txt']);
  assert.equal(h.size, 6);
  const [ring] = await h.find('ring buffer kernel');
  assert.deepEqual([ring.key, ring.sort, ring.title, ring.part, ring.text], ['h:Gauntlet/VII-M82.html#research-targets', 'doc', 'M82 — The Practice · Gauntlet', 'Research targets', 'Ring buffers in a kernel What a tariff is']);
  assert.deepEqual(await names(h, '"moon pulls the"'), ['Sea/tides.md#tides']);
  assert.deepEqual(await names(h, '"moon pulls a"'), []);
  // Changed, taken away and put there since.
  change(dir, { 'Sea/tides.md': '# Tides\n\nNothing of that any more.', 'Sea/new.md': 'a third lantern' });
  rmSync(join(dir, 'code'), { recursive: true });
  await again(h);
  assert.deepEqual(await names(h, 'lantern'), ['Gauntlet/VII-M82.html#a-small-one', 'Notes/yours.md', 'Sea/chart lantern.png', 'Sea/new.md', 'links.txt']);
  h.stop();
});

test('what is locked is not listed, found, read or shown, by its folder, by a tag, by a collection', async () => {
  const secret = 'the word is heliotrope', dir = folder({
    'hub.json': { locks: { Private: LOCK, 'Sea/Deep': {} }, tagLocks: { Diary: LOCK }, collLocks: { c1: LOCK }, collections: [{ id: 'c1', items: [{ target: 'Set/one%20thing.md#part' }], keep: ['Kept/'], tags: ['money'], rule: { tags: ['tax'] } }, { id: 'c2', items: [{ target: 'Open/two.md' }] }] },
    '.hub.tags.json': [{ tag: 'diary:2026', items: [{ target: 'Year/' }, { target: 'collection:c2' }, { target: '#other' }] }, { tag: 'Money', items: [{ target: 'Bank/list.md' }] }, { tag: 'diaryx', items: [{ target: 'Open/two.md' }] }],
    'Private/a.md': secret, 'private/b.md': secret, 'Sea/Deep/c.html': `<p>${secret}</p>`, 'Year/d.md': secret, 'Bank/list.md': secret, 'Set/one thing.md': secret, 'Kept/e.md': secret,
    'f.md': `---\ntags: diary\n---\n${secret}`, 'g.md': `---\ntags:\n  - tax:2025\n---\n${secret}`, 'Private/face.png': 'x',
    'Open/two.md': secret, 'Open/three.md': `---\ntags: [diaries]\n---\n${secret}`, 'Open/list.md': '![](../Private/face.png)', 'Open/face.png': 'x',
  }), h = new Hub(dir), shut = ['Private/a.md', 'private/b.md', 'Sea/Deep/c.html', 'Year/d.md', 'Bank/list.md', 'Set/one thing.md', 'Kept/e.md', 'f.md', 'g.md'];
  await h.ready();
  assert.deepEqual(await names(h, 'heliotrope'), ['Open/three.md', 'Open/two.md']);
  for (const p of shut) { assert.equal(await h.get(p), null, p); assert.equal(await h.read(p), null, p); assert.equal(await h.moved(p), null, p); assert.ok(h.locked(p), p); }
  assert.equal(await h.shows('Private/face.png'), null);
  assert.ok(await h.shows('Open/face.png'));
  assert.equal(await h.shows('Open/two.md'), null, 'a document is read, never handed out as a file');
  // Locked while Outline runs: from then on it is not there.
  change(dir, { 'hub.json': { locks: { Open: LOCK } } });
  assert.deepEqual(await names(h, 'heliotrope'), []);
  assert.equal(await h.read('Open/two.md'), null);
  // The settings cannot be read: what was known holds.
  change(dir, { 'hub.json': '{"locks": {' });
  assert.equal(await h.read('Open/two.md'), null);
  assert.match(h.failed, /settings could not be read/);
  // A document that gives itself a locked tag is locked from the moment it does.
  change(dir, { 'hub.json': { tagLocks: { diary: LOCK } } });
  await again(h);
  assert.equal(h.failed, '');
  assert.ok(await h.read('Open/two.md'));
  change(dir, { 'Open/two.md': `---\ntags: diary:now\n---\n${secret}` });
  assert.ok(!(await names(h, 'heliotrope')).includes('Open/two.md'));
  assert.equal(await h.read('Open/two.md'), null);
  h.stop();
  // Settings that never could be read: nothing is known, so everything is locked.
  const odd = new Hub(folder({ 'hub.json': '{"locks', 'x.md': secret }));
  await odd.ready();
  assert.equal(await odd.read('x.md'), null); assert.deepEqual(await names(odd, 'heliotrope'), []); assert.equal(odd.size, 0);
  const cloud = new Hub(folder({ '.hub.json.icloud': 'x', 'x.md': secret }));
  await cloud.ready();
  assert.equal(await cloud.read('x.md'), null, 'the settings are in a cloud and not on this disk');
});

test('nothing outside its folder can be reached, but for the folders the hub shows as well', async (t) => {
  const dir = folder({ 'hub.json': {}, 'in.md': 'lantern' }), away = folder({ 'out.md': 'lantern', 'sub/more.md': 'lantern' }), shown = folder({ 'shown.md': 'lantern' }), state = place();
  try { symlinkSync(away, join(dir, 'Away')); symlinkSync(join(away, 'out.md'), join(dir, 'file.md')); symlinkSync(shown, join(dir, 'Shown')); symlinkSync(dir, join(dir, 'Loop')); symlinkSync(join(dir, 'in.md'), join(dir, 'also.md')); } catch { t.skip('no links on this disk'); return; }
  writeFileSync(join(state, 'served.json'), JSON.stringify({ folders: [{ path: shown, name: 'Shown', workspace: dir }, { path: away, name: 'Away', workspace: '/another' }] }));
  const h = new Hub(dir, '', state);
  await h.ready();
  assert.deepEqual(await names(h, 'lantern'), ['Shown/shown.md', 'also.md', 'in.md']);
  for (const p of ['Away/out.md', 'file.md', '../in.md', `../${away.split('/').pop()}/out.md`, 'Shown/../../x.md', '/etc/passwd', '.hub.tags.json', 'hub.json']) assert.equal(await h.get(p), null, p);
  assert.ok(await h.get('Shown/shown.md'));
});

test('one is opened as a thing by the same name on every computer, and read from where it is', async () => {
  const dir = folder({ 'hub.json': {}, 'Gauntlet/VII-M82.html': PAGE, 'code/wave.py': '# a wave\n\ndef wave():\n    return "```"\n\n\nwave()\n', 'Sea/tides.md': '---\ntags: x\n---\n# Tides\n\n![](map.png)', 'Sea/map.png': 'x' }), a = opened(dir), b = opened(''), ask = api(a, ''), json = async (path: string, body?: object): Promise<Record<string, string>> => (await ask(new Request(`http://x${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}))).json() as Promise<Record<string, string>>;
  const files = (): string => readdirSync(dir, { recursive: true, withFileTypes: true }).map((f) => `${f.name} ${statSync(join(f.parentPath, f.name)).mtimeMs}`).sort().join('\n'), before = files();
  const { id } = await json('/api/take', { url: 'hub:Gauntlet/VII-M82.html#research-targets' }), t = a.store.things.get(id)!;
  assert.deepEqual([t.url, t.kind, t.title, t.site], ['hub:Gauntlet/VII-M82.html', 'doc', 'M82 — The Practice · Gauntlet', 'hub']);
  assert.equal(b.taker.url('hub:Gauntlet/VII-M82.html'), id);
  assert.equal((await json('/api/take', { url: 'hub:Gauntlet/VII-M82.html' })).id, id, 'opened twice, it is one thing');
  assert.deepEqual(await json(`/read/${id}`), { text: PAGE, type: 'html', base: 'hub:Gauntlet/VII-M82.html' });
  const code = await json(`/read/${(await json('/api/take', { url: 'hub:code/wave.py' })).id}`);
  assert.equal(code.text, '# wave.py\n\n````py\n# a wave\n````\n\n````py\ndef wave():\n    return "```"\n````\n\n````py\nwave()\n````');
  assert.equal((await json(`/read/${(await json('/api/take', { url: 'hub:Sea/tides.md' })).id}`)).text, '# Tides\n\n![](map.png)');
  assert.equal((await ask(new Request('http://x/hub/Sea/map.png'))).status, 200);
  for (const p of ['hub.json', 'Sea/tides.md', 'Sea/%2e%2e/hub.json', '../hub.json']) assert.equal((await ask(new Request(`http://x/hub/${p}`))).status, 404, p);
  assert.match((await json('/api/take', { url: 'hub:Sea/none.md' })).error, /not in the hub’s folder/);
  // It was put into another folder there: it is still that one, by its name.
  put(dir, { 'Older/VII-M82.html': PAGE }); rmSync(join(dir, 'Gauntlet'), { recursive: true });
  await again(a.hub);
  assert.equal((await json(`/read/${id}`)).base, 'hub:Older/VII-M82.html');
  assert.ok(!files().includes('.part') && before.split('\n').every((l) => /VII-M82|Gauntlet/.test(l) || files().includes(l) || !/\.\w+ /.test(l)), 'nothing in that folder was changed');
  // Of what it says nothing is in Outline's own folder.
  await a.store.flush();
  for (const f of readdirSync(a.home, { recursive: true, withFileTypes: true })) if (f.isFile()) assert.ok(!readFileSync(join(f.parentPath, f.name), 'utf8').includes('lighthouse'), f.name);
});

test('on a computer it is not on, a document is its headings and what was written on it', async () => {
  const o = opened(''), id = o.taker.url('hub:Gauntlet/VII-M82.html', { title: 'The Practice' });
  await o.put({ to: `t:${id}`, text: 'ask about this', spot: { slug: 'research-targets', heading: 'Research targets', exact: 'Ring buffers in a kernel', w: 1 } });
  await o.put({ to: `t:${id}`, text: 'and this', spot: { slug: 'story', heading: 'Story <b>' } });
  assert.deepEqual(await o.taker.text(o.store.things.get(id)!), { text: '<title>The Practice</title><article><h2>Research targets</h2><p>Ring buffers in a kernel</p>\n<h2>Story &lt;b&gt;</h2></article>', type: 'html', base: '' });
  assert.equal(await o.taker.sought(o.store.things.get(id)!), null);
});

test('one that is locked later is not read any more, and what was written on it stays', async () => {
  const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Tides\n\nThe moon.', 'Sea/map.png': 'x' }), o = opened(dir), id = o.taker.url('hub:Sea/tides.md'), map = o.taker.url('hub:Sea/map.png');
  await o.put({ to: `t:${id}`, text: 'mine', spot: { slug: 'tides', heading: 'Tides', exact: 'The moon.', w: 1 } });
  assert.match((await o.taker.text(o.store.things.get(id)!)).text, /moon/);
  assert.ok(await o.taker.sought(o.store.things.get(map)!));
  change(dir, { 'hub.json': { locks: { Sea: LOCK } } });
  assert.equal((await o.taker.text(o.store.things.get(id)!)).text, '');
  assert.equal(await o.taker.sought(o.store.things.get(map)!), null);
  assert.deepEqual(o.store.page(`t:${id}`).map(({ line }) => line.words), ['mine']);
});

test('of one that is locked not even its name is said, to a window or to another app, from the first moment on', async () => {
  const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Heliotrope\n\nThe moon.', 'Sea/open.md': '# Harbour' }), home = place(), a = opened(dir, home), shut = async (o: Outline): Promise<string[]> => (JSON.parse((await (await api(o, '')(new Request('http://x/api/all'))).text()).split('\n')[0]) as { shut: string[] }).shut;
  await a.hub.ready();
  const id = a.taker.url('hub:Sea/tides.md'), other = a.taker.url('hub:Sea/open.md'), told: string[][] = [];
  await a.put({ text: `see [[t:${id}]]` });
  assert.deepEqual([await shut(a), a.name(`t:${id}`), (await a.find('heliotrope')).hits.length > 0], [[], 'Heliotrope', true]);
  a.onShut = (x) => { told.push(x); };
  change(dir, { 'hub.json': { locks: { 'Sea/tides.md': LOCK } } });
  assert.deepEqual([a.isShut(id), a.isShut(other)], [true, false]);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(told, [[id]], 'the windows are told');
  assert.deepEqual([a.name(`t:${id}`), a.plain(`see [[t:${id}]]`)], [LOCKED, `see ${LOCKED}`]);
  assert.deepEqual([(await a.find('heliotrope')).hits, a.near('heliotrope', [])], [[], []]);
  const said = await new Answers(a).answer({ do: 'read', at: `t:${id}` }, { app: 'x', name: 'X' });
  assert.ok(JSON.stringify(said).includes(LOCKED) && !/heliotrope|tides/i.test(JSON.stringify(said)), JSON.stringify(said));
  await a.store.flush(); a.close();
  assert.deepEqual(await shut(opened(dir, home)), [id], 'the first thing a window hears');
});

test('what was taken out of a document is locked with it: a passage, a picture; not what one wrote oneself', async () => {
  const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Heliotrope\n\nThe moon pulls the water.', 'Sea/open.md': '# Harbour' }), o = opened(dir), from = { url: 'hub:Sea/tides.md' }, PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await o.hub.ready();
  const said = await o.put({ quote: 'The moon pulls the water.', from, text: 'my own words' }), pic = await o.put({ data: PNG, kind: 'image/png', from }), ask = api(o, ''), get = async (path: string): Promise<number> => (await ask(new Request(`http://x${path}`))).status, sent = async (): Promise<string> => (await ask(new Request('http://x/api/out', { method: 'POST', body: JSON.stringify({ as: 'clip', lines: o.store.page(said.page).map(({ line }) => ({ ...line, depth: 0 })) }) }))).text();
  for (let i = 0; i < 400 && await get(`/thing/${pic.thing}`) !== 200; i++) await new Promise((done) => setTimeout(done, 5));   // its file is written just after
  assert.deepEqual([await get(`/thing/${pic.thing}`), /pulls the water/.test(await sent()), (await o.find('water', 60, false)).hits.length], [200, true, 1]);
  change(dir, { 'hub.json': { locks: { 'Sea/tides.md': LOCK } } });
  assert.deepEqual([o.isShut(said.thing), o.isShut(pic.thing), o.name(`t:${said.thing}`)], [true, true, LOCKED]);
  assert.deepEqual([await get(`/thing/${pic.thing}`), (await o.find('water', 60, false)).hits.length, (await o.find('own words', 60, false)).hits.length], [404, 0, 1]);
  const out = await sent(), read = JSON.stringify(await new Answers(o).answer({ do: 'read', at: said.page }, { app: 'x', name: 'X' }));
  assert.ok(/my own words/.test(out) && !/water|heliotrope|tides/i.test(out), out); assert.ok(/my own words/.test(read) && !/water|heliotrope|tides/i.test(read), read);
  change(dir, { 'hub.json': {} });
  assert.deepEqual([o.isShut(said.thing), await get(`/thing/${pic.thing}`)], [false, 200]);
});

test('a lock is seen by itself, while nothing is asked for', async () => {
  const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Heliotrope' }), o = opened(dir), said: boolean[] = [];
  const t = (await o.put({ url: 'hub:Sea/tides.md' })).thing;
  o.onShut = () => said.push(o.isShut(t));
  o.follow(); await o.hub.ready(); await new Promise((r) => setTimeout(r, 30)); said.length = 0;
  for (const [locks, shut] of [[{ Sea: LOCK }, true], [{}, false]] as const) {
    // As the hub writes it: beside its place, and then put there.
    writeFileSync(join(dir, '.hub.new'), JSON.stringify({ locks })); renameSync(join(dir, '.hub.new'), join(dir, 'hub.json'));
    for (const from = Date.now(); !said.length && Date.now() - from < 5000;) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(said.splice(0), [shut]);
  }
});

test('an address of the hub’s own page is the document that is shown there, wherever that page was opened', async () => {
  const dir = folder({ 'hub.json': {}, 'Gauntlet/VII (1).html': '<title>Gears</title><h1 id="top">Gears</h1><h2 id="ratio">Ratio</h2><p>The ratio of the teeth.</p>', 'Refs/dusk.png': 'x', 'Apps/Writings/w.json': '{}' }), o = opened(dir), at = (a: string): string => o.taker.at(a);
  await o.hub.ready();
  assert.equal(at('http://localhost:4444/?doc=Gauntlet%2FVII%20(1).html#ratio'), hubTo('Gauntlet/VII (1).html', 'ratio'));
  for (const a of ['http://127.0.0.1:4444/raw/Refs/dusk.png', 'https://mini.local:4444/?doc=Refs/dusk.png', 'http://100.101.102.103:4444/?doc=Refs/dusk.png', 'https://mini.tail0000.ts.net/?doc=Refs/dusk.png']) assert.equal(at(a), 'hub:Refs/dusk.png', a);
  // Not a page of the hub's, nothing that is there, nothing that is a document.
  for (const a of ['https://example.org/?doc=Refs/dusk.png', 'http://localhost:4444/?doc=Refs/none.png', 'http://localhost:4444/?doc=../../etc/passwd', 'http://localhost:4444/?doc=app:writings', 'http://localhost:4444/?doc=Apps/Writings/w.json', 'http://localhost:3000/other?doc=Refs/dusk.png', 'http://localhost:4444/', 'hub:Refs/dusk.png', 'x']) assert.equal(at(a), a);
  const t = (id: string) => o.store.things.get(id)!, words = await o.put({ quote: 'The ratio of the teeth', from: { url: 'http://localhost:4444/?doc=Gauntlet%2FVII%20(1).html#ratio', title: 'VII (1).html · My hub' } });
  assert.deepEqual([t(words.thing).url, t(words.thing).title, t(words.thing).spot?.slug, t(t(words.thing).of).url, t(t(words.thing).of).title], ['hub:Gauntlet/VII (1).html', 'Gears', 'ratio', 'hub:Gauntlet/VII (1).html', 'Gears']);
  // A picture on it is the one it is, and one from elsewhere is not the page.
  const page = 'http://localhost:4444/?doc=Gauntlet/VII%20(1).html', own = await o.put({ url: page, src: 'http://localhost:4444/raw/Refs/dusk.png', what: 'picture' }), other = await o.put({ url: page, src: 'https://pictures.localhost/a.png', what: 'picture', quiet: true });
  assert.deepEqual([t(own.thing).url, t(own.thing).kind, t(other.thing).url, t(other.thing).kind], ['hub:Refs/dusk.png', 'picture', 'https://pictures.localhost/a.png', 'picture']);
});

test('its folder is chosen, left out and looked for again in the settings, and goes on being the one when Outline’s own is moved', async () => {
  const had = [process.env.OUTLINE_HUB, process.env.OUTLINE_HOME];
  delete process.env.OUTLINE_HUB; delete process.env.OUTLINE_HOME;
  try {
    const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Tides', 'Shared/Outline/log/x.txt': '' }), other = folder({ 'hub.json': {}, 'one.md': 'one', 'two.md': 'two' }), home = join(dir, 'Shared', 'Outline'), o = opened(dir, home);
    let again = 0;
    const ask = where(o, () => { again++; }), post = async (path: string, body: object): Promise<any> => (await ask(path, new Request(`http://x${path}`, { method: 'POST', body: JSON.stringify(body) }), new URL('http://x')))!.json();
    assert.equal((await post('/api/hub', { to: '' })).hub.size, 1);
    assert.equal((await post('/api/hub', { to: other })).hub.size, 2);
    const none = await post('/api/hub', { to: 'none' });
    assert.deepEqual([none.hub.home, none.hub.none, o.hub.on, (await o.find('tides')).hits], ['', true, false, []]);
    assert.match((await post('/api/hub', { to: place() })).error, /no hub.json in it/);
    assert.equal(o.settings.now.hub, 'none', 'what cannot be one changes nothing');
    assert.equal((await post('/api/hub', { to: '' })).hub.size, 1, 'found again, being the folder Outline is in');
    const to = join(place(), 'Outline');
    await post('/api/where', { to, go: true });
    assert.deepEqual([o.settings.now.home, o.settings.now.hub], [to, dir]);
    await new Promise((r) => setTimeout(r, 90)); assert.equal(again, 1);
  } finally { for (const [i, k] of ['OUTLINE_HUB', 'OUTLINE_HOME'].entries()) if (had[i] !== undefined) process.env[k] = had[i]; }
});

test('what is found in the hub stands among one’s own, and other apps do not get it', async () => {
  const dir = folder({ 'hub.json': {}, 'Sea/tides.md': '# Tides\n\nThe moon pulls the water.' }), o = opened(dir);
  await o.put({ text: 'the moon was large tonight' });
  await o.hub.ready();
  assert.deepEqual((await o.find('moon')).hits.map((x) => x.key[0]).sort(), ['h', 'n']);
  assert.deepEqual((await o.find('moon', 60, false)).hits.map((x) => x.key[0]), ['n']);
  // Read here, or written on, it is a thing as well, and found once.
  const id = o.taker.url('hub:Sea/tides.md');
  assert.deepEqual((await o.find('tides')).hits.map((x) => x.key), ['h:Sea/tides.md#tides']);
  await o.put({ to: `t:${id}`, text: 'the moon does it' });
  assert.deepEqual((await o.find('moon')).hits.map((x) => x.key[0]).sort(), ['h', 'n', 'n']);
});

test('while one writes, a part of a document on the same thing is named, and nothing else is', async () => {
  const h = new Hub(folder({ 'hub.json': { locks: { Shut: LOCK } }, 'Sea/tides.md': '# Tides\n\nThe moon pulls the water of the ocean twice a day.\n\n## Boats\n\nBread, rope and a lantern.', 'Vol.md': '# Volume\n\n## Tides\n\nThe moon pulls the water of the ocean twice a day.', 'Shut/moon.md': 'the moon pulls the water of the ocean' }));
  assert.deepEqual(await h.near('why does the moon pull the ocean'), [], 'not before it was looked through: nobody waits for that');
  await h.ready();
  const got = await h.near('why does the moon pull the ocean');
  assert.deepEqual(got.map((x) => [/#tides$/.test(x.key), x.text]), [[true, 'The moon pulls the water of the ocean twice a day.']], 'once, though it is in two documents');
  for (const line of ['buy bread and milk for Ana', 'the moon', 'call Sam about the lantern', '']) assert.deepEqual(await h.near(line), [], line);
  assert.deepEqual(await h.near('why does the moon pull the ocean', ['Sea/tides.md', 'Vol.md']), [], 'what stands on the page already is not named');
});

test('the hub’s folder is the one Outline is in, or the one that was chosen, or none', () => {
  const dir = folder({ 'hub.json': {}, 'Shared/Outline/x': '' }), home = join(dir, 'Shared', 'Outline'), beside = place(), other = folder({ 'FRONTPAGE.md': '' }), own = new Settings(place()).now, env = { GROUNDFLOOR_HOME: place() };
  assert.equal(findHub(own, home, env, beside), dir);
  assert.equal(findHub(own, place(), env, beside), '');
  assert.equal(findHub({ ...own, hub: other }, home, env, beside), other);
  assert.equal(findHub({ ...own, hub: 'none' }, home, env, beside), '');
  put(beside, { 'cs-learning/data/hub.json': '{}' });
  assert.equal(findHub(own, place(), env, beside), join(beside, 'cs-learning', 'data'));
  assert.equal(findHub(own, place(), { ...env, OUTLINE_HOME: 'x' }, beside), '', 'started with a folder of its own it looks nowhere else');
  put(beside, { 'just/Shared/Outline/x': '' });
  assert.equal(findHub({ ...own, hub: '' }, join(beside, 'just', 'Shared', 'Outline'), env, place()), '', 'a folder that is only called Shared is not the hub’s');
});
