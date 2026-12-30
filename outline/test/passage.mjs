// A passage keeps its formatting: what Marginalia sends beside the plain words (`quoteMd`, `turns`: WIRE.md), by the line
// to an extension and by the folder, drawn in a real browser. A table is a table, a link is a link with its address, a
// chat is its turns; what a page wrote is never HTML, and a picture is asked of nobody until "Show picture" is pressed
// (a site on this computer counts what it is asked).
//   npm run test:page          OUTLINE_SHOTS=<folder> writes pictures there
import assert from 'node:assert/strict';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, before, test } from 'node:test';
import { framed, messages, relay } from '../core/relay.ts';

const SHOTS = process.env.OUTLINE_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** The web, as Outline reaches it here: every site is this one, and it writes down what it was asked. */
const asked = [], web = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  asked.push(`${req.method} ${u.hostname}${u.pathname}`);
  if (u.pathname.endsWith('.png')) { res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length }).end(PNG); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>A page</title><p>Words.</p>');
});
let open;
before(async () => {
  await new Promise((done) => web.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${web.address().port}`;
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) process.env[k] = at;
  for (const k of ['NO_PROXY', 'no_proxy']) process.env[k] = '127.0.0.1,localhost';
  ({ open } = await import('./browser.mjs'));
});
after(() => web.close());
const shot = async (p, name, of) => { if (!SHOTS) return; await p.waitForTimeout(300); await (of ?? p).screenshot({ path: join(SHOTS, `${name}.png`) }); };
const until = async (is, what) => { for (const t = Date.now(); ;) { const r = await is(); if (r) return r; if (Date.now() - t > 8000) throw new Error(`it did not happen: ${what}`); await new Promise((r) => setTimeout(r, 20)); } };

// The owner's passage: an answer in a chat, selected whole.
const ANSWER = { quote: `What I'd do with your 2TB configuration
Partition Size
macOS Tahoe — APFS 900GB
Linux — Btrfs or ext4 900GB
Shared files — exFAT 200GB
The shared partition would allow you to access music, PDFs, photographs, documents and other files from either operating system without duplicating them. I'd keep sensitive files on encrypted partitions.

Alternatively, a straight 1TB/1TB split is perfectly sensible.

How much could you actually do?
With either OS booted natively, 64GB would comfortably accommodate substantial combinations of:

Hundreds of browser tabs, depending on their contents.
Multiple development environments.
Docker containers.
Virtual machines.
Music production and sample libraries.
Large archival and OCR projects.
Local language models.
Multiple external monitors.
You'd generally encounter the limits of the 2019 processor, graphics hardware or cooling system before exhausting the memory during ordinary productivity work.`,
quoteMd: `## What I'd do with your 2TB configuration

| Partition | Size |
| --- | --- |
| macOS Tahoe — APFS | 900GB |
| Linux — Btrfs or ext4 | 900GB |
| Shared files — exFAT | 200GB |

The shared partition would allow you to access music, PDFs, photographs, documents and other files from either operating system without duplicating them. I'd keep sensitive files on **encrypted** partitions.

Alternatively, a straight 1TB/1TB split is perfectly sensible.

## How much could you actually do?

With either OS booted natively, 64GB would comfortably accommodate substantial combinations of:

- Hundreds of browser tabs, depending on their contents.
- Multiple development environments.
- Docker containers.
- Virtual machines.
- Music production and sample libraries.
- Large archival and OCR projects.
- Local language models.
- Multiple external monitors.

You'd generally encounter the limits of the 2019 processor, graphics hardware or cooling system before exhausting the memory during ordinary productivity work.` };
const GEARS = { quote: "Gears mesh (here's an example) or slip.", quoteMd: "Gears **mesh** ([here's an example](https://example.news/mesh?x=1#how)) or slip." };
const CHAT = { quote: 'How much memory do I need?\nFor ordinary work 16GB is enough; see the table of sizes.', quoteMd: '**You:**\n\nHow much memory do I need?\n\n**ChatGPT:**\n\nFor *ordinary* work `16GB` is enough; see the [table of sizes](https://example.news/sizes).',
  turns: [{ role: 'user', by: 'You', md: 'How much memory do I need?' }, { role: 'assistant', by: 'ChatGPT', md: 'For *ordinary* work `16GB` is enough; see the [table of sizes](https://example.news/sizes).\n\n1. Count what is open.\n2. Double it.' }] };
const from = (path, title, more = {}) => ({ url: `https://example.news/${path}`, title, ...more });

/** An outline in sight, to put things in. */
async function outline(o, name) {
  const { page } = await o.put({ as: 'outline', to: name, md: `# ${name}\n\n- What I read` });
  await o.page.evaluate((x) => window.outline.desk.go(x, 'here'), page);
  await o.page.locator('.pane.main .line').filter({ hasText: 'What I read' }).first().waitFor();
  return page;
}
/** A browser's extension on the line, as its small program is started for it: let in first, as in the settings. */
async function extension(o) {
  const id = 'abcdefghijklmnopabcdefghijklmnop', input = new PassThrough(), output = new PassThrough(), got = [];
  assert.ok(await o.ask('/api/extensions', { id, on: true }), 'let in');
  const done = relay(['/manifest.json', `chrome-extension://${id}/`], input, output, join(o.dir, 'wire'), join(o.dir, 'own'));
  void (async () => { for await (const m of messages(output)) got.push(m); })();
  let n = 0;
  return { ask: async (m) => { const k = ++n; input.write(framed({ ...m, n: k })); return until(() => got.find((g) => g.n === k), `an answer to ${m.do}`); }, shut: async () => { input.end(); await done; } };
}
/** By the folder: the list an extension keeps there of what it sent, written as a browser writes a file. */
function folder(o, items) {
  const at = join(o.home, 'sent-marginalia-abc123.json');
  writeFileSync(`${at}.crswap`, JSON.stringify({ format: 'outline-sent/1', app: 'marginalia', name: 'Marginalia in Chromium', at: new Date().toISOString(), items }));
  renameSync(`${at}.crswap`, at);
}
const quoteWith = (p, words) => p.locator('.pane.main figure.piece').filter({ hasText: words }).first();
const shape = (fig) => fig.evaluate((el) => ({
  heads: [...el.querySelectorAll('.passage [role=heading]')].map((x) => x.textContent),
  rows: [...el.querySelectorAll('.passage table tr')].map((r) => [...r.cells].map((c) => `${c.localName}:${c.textContent}`)),
  points: [...el.querySelectorAll('.passage li')].map((x) => x.textContent),
  links: [...el.querySelectorAll('.passage a')].map((a) => [a.textContent, a.getAttribute('href')]),
  who: [...el.querySelectorAll('.passage .who')].map((x) => x.textContent),
  strong: [...el.querySelectorAll('.passage strong')].map((x) => x.textContent),
  wide: el.querySelector('.passage').scrollWidth <= el.querySelector('.passage').clientWidth + 1,
}));
const ROWS = [['th:Partition', 'th:Size'], ['td:macOS Tahoe — APFS', 'td:900GB'], ['td:Linux — Btrfs or ext4', 'td:900GB'], ['td:Shared files — exFAT', 'td:200GB']];

test('by the line: the answer is drawn with its headings, its table and its points; a link has its address; a chat is its turns', { timeout: 100_000 }, async () => {
  const o = await open({ width: 1180, height: 1080, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  let ext;
  try {
    const at = await outline(o, 'A new disk'), n = asked.length;
    ext = await extension(o);
    const put = await ext.ask({ do: 'put', to: 'A new disk', id: 'answer-0001', ...ANSWER, spot: { exact: ANSWER.quote.slice(0, 200) }, from: from('chat/1', 'Partitioning a 2TB disk', { by: 'ChatGPT', site: 'Example Chat' }), pictures: ['https://example.news/pixel.png'] });
    assert.ok(put.thing, JSON.stringify(put));
    const fig = quoteWith(p, 'Docker containers');
    await fig.waitFor();
    const s = await shape(fig);
    assert.deepEqual(s.heads, ["What I'd do with your 2TB configuration", 'How much could you actually do?']);
    assert.deepEqual(s.rows, ROWS, 'a real table, each cell by itself');
    assert.equal(s.points.length, 8); assert.equal(s.points[2], 'Docker containers.');
    assert.deepEqual(s.strong, ['encrypted']);
    assert.ok(s.wide, 'nothing of it is wider than the quote');
    // What is searched, anchored and copied as plain words is the plain quote, as before.
    const kept = await p.evaluate((id) => { const t = window.outline.mem.things.get(id); return { words: t.words, md: t.md, exact: t.spot.exact, by: t.by }; }, put.thing.slice(2));
    assert.equal(kept.words, ANSWER.quote); assert.equal(kept.md, ANSWER.quoteMd); assert.equal(kept.by, 'ChatGPT');
    assert.ok((await o.ask('/api/find?q=Docker+containers')).hits.length > 0, 'found by its plain words');
    await p.locator('.askkeep button', { hasText: 'Not now' }).click().catch(() => {});
    await shot(p, 'passage-page', p.locator('.pane.main'));

    // A paragraph with a link in its middle, sent again (the same id): once there, with its address.
    await ext.ask({ do: 'put', to: 'A new disk', id: 'gears-0001', again: true, ...GEARS, from: from('gears', 'How gears think', { by: 'Ada Wheelwright' }) });
    const gears = quoteWith(p, 'Gears mesh');
    await gears.waitFor();
    assert.deepEqual((await shape(gears)).links, [["here's an example", 'https://example.news/mesh?x=1#how']]);
    assert.equal(await gears.locator('.passage').innerText(), GEARS.quote, 'the words are the plain ones');
    // Where the pointer rests on it, its address is said; pressed, it goes to the browser (here: a new tab) and nothing else opens.
    await o.context.route('https://example.news/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>there</title>' }));
    await gears.locator('.passage a').hover();
    await p.locator('.tip', { hasText: 'https://example.news/mesh?x=1#how' }).waitFor();
    await shot(p, 'passage-link', gears);
    const [tab] = await Promise.all([o.context.waitForEvent('page'), gears.locator('.passage a').click()]);
    assert.equal(tab.url(), 'https://example.news/mesh?x=1#how'); await tab.close();
    await p.waitForTimeout(700);
    assert.equal(await p.locator('.viewer').count(), 0, 'the press on a link is not a press on the quote');

    // Carried (dragged out of the browser): what the extension says of it goes with what lands.
    assert.deepEqual(await ext.ask({ do: 'carry', ...CHAT, from: from('chat/2', 'Memory') }).then(({ n: _, ...r }) => r), {});
    // A chat: each turn under who said it.
    await ext.ask({ do: 'put', to: 'A new disk', id: 'chat-0001', ...CHAT, from: from('chat/2', 'Memory', { by: 'ChatGPT' }) });
    const chat = quoteWith(p, 'How much memory');
    await chat.waitFor();
    const c = await shape(chat);
    assert.deepEqual(c.who, ['You', 'ChatGPT']);
    assert.deepEqual(c.links, [['table of sizes', 'https://example.news/sizes']]);
    assert.deepEqual(c.points, ['Count what is open.', 'Double it.']);
    assert.equal(await chat.locator('.turn.assistant code').innerText(), '16GB');
    await shot(p, 'passage-chat', chat);

    // Exports keep the link's address, the table and the turns.
    const lines = await p.evaluate((x) => window.outline.mem.page(x).map(({ line, depth }) => ({ id: line.id, words: line.words, look: line.look, depth, things: line.things })), at);
    const out = async (as, more = {}) => { const f = await o.ask('/api/out', { as, page: at, lines, title: 'A new disk', beside: true, ...more }); return { ...f, text: await p.evaluate(async (u) => (await fetch(u)).text(), f.url) }; };
    const md = (await out('md')).text;
    assert.match(md, /> Gears \*\*mesh\*\* \(\[here's an example\]\(https:\/\/example\.news\/mesh\?x=1#how\)\) or slip\./);
    assert.match(md, /> \| Partition \| Size \|\n> \| --- \| --- \|\n> \| macOS Tahoe — APFS \| 900GB \|/);
    assert.match(md, /> - Docker containers\./); assert.match(md, /> \*\*ChatGPT\*\*/);
    // The colours and letters the page is in, as the window says them for a page that keeps them (`look` in ui/leave.ts).
    const look = await p.evaluate(() => { const s = getComputedStyle(document.documentElement), css = ['--paper', '--ink', '--muted', '--line', '--mine', '--mine-ink', '--read', '--read-ink', '--own', '--theirs'].map((k) => [k, s.getPropertyValue(k).trim()]).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';'), used = [s.getPropertyValue('--own'), s.getPropertyValue('--theirs')].map((f) => /"(o-[\w-]+)"/.exec(f)?.[1]).filter(Boolean), faces = []; for (const sheet of document.styleSheets) for (const r of sheet.cssRules) if (r instanceof CSSFontFaceRule && used.includes(r.style.getPropertyValue('font-family').replace(/["']/g, ''))) faces.push(r.cssText); return { css, faces: faces.join('\n') }; });
    const html = await out('html', { print: true, look });
    assert.match(html.text, /<a href="https:\/\/example\.news\/mesh\?x=1#how">/); assert.match(html.text, /<blockquote>[\s\S]*<table>[\s\S]*<th>[\s\S]*Partition[\s\S]*<\/table>[\s\S]*<\/blockquote>/);
    if (SHOTS) { const paper = await o.context.newPage(); await paper.setViewportSize({ width: 794, height: 1123 }); await paper.goto(new URL(html.url, o.url).href); await paper.emulateMedia({ media: 'print' }); await paper.waitForTimeout(400); await paper.screenshot({ path: join(SHOTS, 'passage-pdf.png'), fullPage: true }); await paper.pdf({ path: join(SHOTS, 'passage.pdf'), format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' } }); await paper.close(); }
    const copied = await o.ask('/api/out', { as: 'clip', lines: [{ id: '', words: '', look: '', depth: 0, things: [put.thing.slice(2)] }], title: '' });
    assert.match(copied.html, /<table/); assert.match(copied.html, /<li>/); assert.ok(copied.rtf.includes('\\trowd'), 'rich text has the table');

    // On its tile in the Library: its beginning, formatted, with nothing in it to press.
    await p.evaluate(() => window.outline.desk.go('wall', 'here'));
    const tile = p.locator('.tile.piece').filter({ hasText: 'Partition' }).first();
    await tile.waitFor();
    assert.equal(await tile.locator('.passage.short table tr').count(), 4); assert.equal(await tile.locator('a[href]').count(), 0);
    assert.equal(await p.locator('.tile.piece').filter({ hasText: 'Gears' }).first().locator('.passage .a').innerText(), "here's an example");
    await shot(p, 'passage-tile');

    // In the viewer, which two presses open beside it: the same. A link pressed there goes to the browser too.
    await p.evaluate((x) => window.outline.desk.go(x, 'here'), at);
    await quoteWith(p, 'Docker containers').locator('.passage p').first().dblclick({ position: { x: 4, y: 4 } });
    const view = p.locator('.flystage figure.piece');
    await view.waitFor();
    assert.deepEqual((await shape(view)).rows, ROWS); assert.equal((await shape(view)).points.length, 8);
    await shot(p, 'passage-viewer');
    await p.keyboard.press('Escape');
    // Opened as a page of its own.
    await p.evaluate((x) => window.outline.desk.go(x, 'here'), put.thing);
    const large = p.locator('.viewer figure.piece.large');
    await large.waitFor();
    assert.deepEqual((await shape(large)).rows, ROWS);
    assert.ok(await large.evaluate((el) => el.getBoundingClientRect().right <= el.closest('.stage').getBoundingClientRect().right + 1), 'all of it is in sight, no wider than its pane');
    await shot(p, 'passage-opened');
    assert.deepEqual(asked.slice(n), [], 'nothing was asked of any site');
    assert.deepEqual(o.errors, []);
  } finally { await ext?.shut(); await o.stop(); }
});

test('by the folder: the same three; what came with plain words only is shown as it was', { timeout: 60_000 }, async () => {
  const o = await open({ width: 560, height: 1300, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    const at = await outline(o, 'From the folder'), id = at.slice(2), item = (n, x) => ({ id: `item-000${n}`, at: new Date(Date.now() + n).toISOString(), kind: 'text', outline: id, name: 'From the folder', ...x });
    folder(o, [
      item(1, { text: ANSWER.quote, quoteMd: ANSWER.quoteMd, href: 'https://example.news/chat/1', title: 'Partitioning a 2TB disk', by: 'ChatGPT', from: { url: 'https://example.news/chat/1', title: 'Partitioning a 2TB disk', by: 'ChatGPT', site: 'Example Chat' }, pictures: [] }),
      item(2, { text: GEARS.quote, quoteMd: GEARS.quoteMd, href: 'https://example.news/gears', title: 'How gears think' }),
      item(3, { text: CHAT.quote, quoteMd: CHAT.quoteMd, turns: CHAT.turns, href: 'https://example.news/chat/2', title: 'Memory' }),
      item(4, { text: 'Only the words,\nas an older one sends them: **no** [link](https://example.news/x).', href: 'https://example.news/old', title: 'Before' }),
    ]);
    const fig = quoteWith(p, 'Docker containers');
    await fig.waitFor({ timeout: 20_000 });
    const s = await shape(fig);
    assert.deepEqual(s.rows, ROWS); assert.equal(s.points.length, 8); assert.equal(s.heads.length, 2);
    assert.ok(s.wide, 'on a narrow page too');
    assert.ok(await fig.locator('.pt').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'the table fits a narrow page');
    assert.deepEqual((await shape(quoteWith(p, 'Gears mesh'))).links, [["here's an example", 'https://example.news/mesh?x=1#how']]);
    assert.deepEqual((await shape(quoteWith(p, 'How much memory'))).who, ['You', 'ChatGPT']);
    const old = quoteWith(p, 'Only the words');
    assert.equal(await old.locator('.passage').count(), 0);
    assert.equal(await old.locator('blockquote').innerText(), 'Only the words,\nas an older one sends them: **no** [link](https://example.news/x).');
    await shot(p, 'passage-narrow', p.locator('.pane.main'));
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});

test('what a page wrote is words: no HTML of its own, no link but to the web or a letter, and no picture is asked for until it is', { timeout: 60_000 }, async () => {
  const o = await open({ width: 900, height: 900, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    await outline(o, 'Hostile');
    const n = asked.length;
    const md = ['<img src="https://example.news/track.png" onerror="window.hacked=1"> <script>window.hacked=2</script> <b>bold?</b>', '<div onclick="window.hacked=3">a block</div>', '<iframe src="https://example.news/frame"></iframe>',
      '[press](javascript:window.hacked=4) [file](file:///etc/passwd) [data](data:text/html,<script>window.hacked=5</script>) [fine](https://example.news/fine) [letter](mailto:ada@example.news)',
      'A chart: ![sizes, as bars](http://example.news/pixel.png) and ![](https://example.news/second.png) ![inline](data:image/png;base64,AAAA)', '| a | b |\n| --- | --- |\n| <i>x</i> | ![cell](https://example.news/cell.png) |'].join('\n\n');
    const plain = 'bold? a block press file data fine letter A chart: and a b x';
    await o.put({ to: 'Hostile', quote: plain, quoteMd: md, from: { url: 'https://example.news/hostile', title: '<img src=x onerror=window.hacked=6>', by: '<b onmouseover=window.hacked=7>Mallory</b>' }, turns: [{ role: 'user', by: '<script>window.hacked=8</script>', md: 'one turn alone is no chat' }] });
    const fig = quoteWith(p, 'a block');
    await fig.waitFor();
    const text = await fig.locator('.passage').innerText();
    assert.ok(text.includes('<img src="https://example.news/track.png" onerror="window.hacked=1"> <script>window.hacked=2</script> <b>bold?</b>'), text);
    assert.ok(text.includes('<div onclick="window.hacked=3">a block</div>') && text.includes('<iframe src="https://example.news/frame"></iframe>'));
    assert.equal(await fig.locator('.passage :is(img, script, iframe, b, i, div[onclick], [onerror], [onclick])').count(), 0, 'none of it is an element');
    // An address written out is a link to itself, as anywhere; nothing leads anywhere but to the web or to a letter.
    const links = (await shape(fig)).links;
    assert.ok(links.every(([, to]) => /^(https?:\/\/|mailto:)/.test(to)), JSON.stringify(links));
    assert.deepEqual(links.filter(([says]) => !/^https:/.test(says)), [['fine', 'https://example.news/fine'], ['letter', 'mailto:ada@example.news']]);
    assert.equal(await fig.locator('.passage').evaluate((el) => /javascript:|file:|data:text/.test(el.innerHTML.replace(/&[a-z]+;/g, '')) && [...el.querySelectorAll('[href], [src]')].some((x) => /^(javascript|file|data):/.test(x.getAttribute('href') ?? x.getAttribute('src')))), false);
    assert.match(await fig.locator('figcaption').innerText(), /<img src=x onerror=window\.hacked=6>/);
    assert.equal(await p.evaluate(() => window.hacked), undefined);
    // The pictures: their words, and a way to see each. Nothing was asked of their sites.
    const pics = fig.locator('.passage .pic');
    assert.equal(await pics.count(), 3); assert.match(await pics.first().innerText(), /sizes, as bars\s*Show picture/);
    await p.waitForTimeout(600);
    assert.deepEqual(asked.slice(n), [], 'no site was asked for anything');
    await shot(p, 'passage-hostile', fig);
    await pics.first().locator('button').click();
    await fig.locator('.pic.seen img').waitFor();
    await until(() => asked.slice(n).length > 0, 'the picture is asked for');
    assert.deepEqual(asked.slice(n), ['GET example.news/pixel.png'], 'the one that was pressed, by the app');
    assert.match(await fig.locator('.pic.seen img').getAttribute('src'), /^\/web\?u=http%3A%2F%2Fexample\.news%2Fpixel\.png$/);
    assert.equal(await p.locator('.viewer').count(), 0, 'the press on “Show picture” opens nothing');
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});

test('as the real Marginalia writes it: a link of several looks is one link, points keep their numbers, a wide table stays in a narrow page, and the item’s buttons copy it as Markdown', { timeout: 60_000 }, async () => {
  const o = await open({ width: 380, height: 1200, scale: SHOTS ? 2 : 1 }), { page: p } = o;
  try {
    await outline(o, 'At the edge');
    // What src/markdown.js of Marginalia 0.10.1 makes of an answer whose link wraps styled words, and of points 3 to 5 of a list.
    const md = "Alternatively, a straight 1TB/1TB split is perfectly sensible; see [Disk *Utility*'s guide](https://support.example.com/guide/disk-utility?utm_source=chat) for how to split one.\n\n3. Shrink the container.\n4. Install on the free space.\n   - Keep `EFI` as it is.\n5. Start it.\n\n> What the hand has turned,\n>\n> the head can use.";
    await o.put({ to: 'At the edge', quote: "Alternatively, a straight 1TB/1TB split is perfectly sensible; see Disk Utility's guide for how to split one.", quoteMd: md, from: from('chat/3', 'Splitting a disk') });
    const fig = quoteWith(p, 'Alternatively');
    await fig.waitFor();
    assert.deepEqual((await shape(fig)).links, [["Disk Utility's guide", 'https://support.example.com/guide/disk-utility?utm_source=chat']], 'one link, not one for each look of its words');
    assert.equal(await fig.locator('.passage a em').innerText(), 'Utility');
    assert.deepEqual(await fig.locator('.passage ol > li').evaluateAll((all) => all.map((li) => li.value)), [3, 4, 5]);
    assert.equal(await fig.locator('.passage .pq').count(), 2);
    // Twelve columns, and a word and a line of code with no place to break: the page is no wider for them.
    const cols = Array.from({ length: 12 }, (_, i) => `Column ${i + 1}`);
    await o.put({ to: 'At the edge', quote: `Twelve ${cols.join(' ')}`, quoteMd: `## Twelve\n\n| ${cols.join(' | ')} |\n|${' --- |'.repeat(12)}\n| ${cols.map((_, i) => `an_unbroken_value_${i}`).join(' | ')} |\n\n${'unbroken'.repeat(30)}\n\n\`\`\`\n${'code.'.repeat(60)}\n\`\`\``, from: from('wide', 'Wide') });
    const wide = quoteWith(p, 'Twelve');
    await wide.waitFor();
    assert.equal(await wide.locator('table tr').first().locator('th').count(), 12);
    assert.ok((await shape(wide)).wide, 'the passage is as wide as the quote');
    assert.ok(await wide.locator('.pt').evaluate((el) => el.scrollWidth > el.clientWidth), 'the table is moved from side to side in its own place');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.pane.main figure.piece')].every((f) => f.getBoundingClientRect().right <= innerWidth)), 'nothing reaches past the page');
    await shot(p, 'passage-edge', p.locator('.pane.main'));
    // Stars that close nothing, as many as a passage may hold: drawn, as the words they are, and the page goes on.
    const began = Date.now();
    await o.put({ to: 'At the edge', quote: 'stars and stars', quoteMd: `stars and stars ${'**a '.repeat(14_900)}`, from: from('stars', 'Stars') });
    await quoteWith(p, 'stars and stars').waitFor();
    assert.ok(Date.now() - began < 6000, `${Date.now() - began} ms`);
    // The item’s own buttons: as Markdown, as it came.
    await fig.scrollIntoViewIfNeeded(); await fig.locator('.passage p').first().hover({ position: { x: 5, y: 5 } });
    await p.getByRole('button', { name: 'Copy as Markdown' }).click();
    assert.equal(await until(() => p.evaluate(() => navigator.clipboard.readText()), 'copied'), md);
    assert.deepEqual(o.errors, []);
  } finally { await o.stop(); }
});
