// Other apps on this computer put things into Outline, ask it, open a page of it and follow what changes; and its window sends to them.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Answers, connect, TAKES, type Asker } from '../core/answers.ts';
import { api, type Handler } from '../core/api.ts';
import { dayOf, hueOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { Wire, type Message, type Reply } from '../core/wire.ts';

const dirs: string[] = [], open: { close(): void }[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'answers-')); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const opened = (home = place()): Outline => { const o = new Outline(home, new Settings(place())); open.push(o); return o; };
const TODAY = `d:${dayOf(Date.now())}`, PAGE = 'https://essay.localhost/a', PLAYER: Asker = { app: 'player', name: 'PiP Player' }, NOTER: Asker = { app: 'noter', name: 'Noter' };
/** What an app asks, as it would over the wire: words in, words out. */
const asks = (o: Outline, from = PLAYER): (m: Message) => Promise<Record<string, any>> => { const a = new Answers(o); return async (m) => JSON.parse(JSON.stringify(await a.answer(JSON.parse(JSON.stringify(m)), from))); };
const words = (o: Outline, page = TODAY): string[] => o.store.page(page).map(({ line, depth }) => '>'.repeat(depth) + (line.look ? `${line.look}:` : '') + line.words);
/** The first bytes of a film, for it to be known as one. */
const FILM = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]);
const until = async (is: () => boolean | Promise<boolean>, what = '', most = 4000): Promise<void> => { const t = Date.now(); while (!await is()) { if (Date.now() - t > most) throw new Error(`it did not happen: ${what || is}`); await new Promise((r) => setTimeout(r, 5)); } };

test('words, a file and an outline are put where they were sent, and the app is told where that is', async () => {
  const o = opened(), ask = asks(o), film = join(place(), 'talk.mp4');
  writeFileSync(film, FILM);
  const a = await ask({ do: 'put', text: 'Watch the rest' });
  assert.deepEqual([a.page, a.name, words(o)], [TODAY, 'Saved for later', ['Watch the rest']]);
  const b = await ask({ do: 'put', to: 'Loops', file: film, title: 'A talk', by: 'Dijkstra', t: 83, text: 'the *invariant*' }), line = o.store.lines.get(b.at.slice(2))!, thing = o.store.things.get(b.thing.slice(2))!;
  assert.deepEqual([b.name, line.words, line.at, line.things], ['Loops', 'the _invariant_', { t: 83 }, [thing.id]]);
  assert.deepEqual([thing.title, thing.by, thing.via, thing.kind], ['A talk', 'Dijkstra', 'PiP Player', 'film'], 'it is said which app brought it');
  await until(() => !!thing.file && existsSync(o.taker.path(thing)!), 'its own copy');
  assert.ok(existsSync(film), 'the file it was made from is left alone');
  await ask({ do: 'put', to: b.at, md: '- under it\n  - and under that' });
  assert.deepEqual(words(o, b.page), ['the _invariant_', '>li:under it', '>>li:and under that']);
  const c = await ask({ do: 'put', as: 'outline', to: 'Structured programming', md: '# One\n\nfirst\n\n# Two' });
  assert.deepEqual([c.name, words(o, c.at)], ['Structured programming', ['h1:One', 'first', 'h1:Two']]);
  assert.equal([...o.store.libraries.values()].filter((l) => !l.gone).length, 2, 'one of each name');
});

test('what an app gave a name is put once; sent again with a later time it is changed, and what was written here since then stands', async () => {
  const o = opened(), ask = asks(o, NOTER), other = asks(o, PLAYER), T = Date.now() - 60_000, put = (text: string, more = {}) => ask({ do: 'put', id: 'note/7', text, ...more });
  const a = await put('first\n\nin two parts', { when: T });
  assert.deepEqual([(await put('first')).at, words(o)], [a.at, ['first\n\nin two parts']], 'however long, it is one line, and without a time nothing is changed');
  await put('second', { when: T + 10_000 });
  await put('older than that', { when: T + 5000 });
  assert.deepEqual(words(o), ['second']);
  o.store.change([['line', a.at.slice(2), { words: 'mine now' }]]);
  await put('third', { when: T + 20_000 });
  assert.deepEqual(words(o), ['mine now'], 'what someone wrote here later stands');
  assert.notEqual((await other({ do: 'put', id: 'note/7', text: 'of another app' })).at, a.at, 'two apps may call something the same');
  await ask({ do: 'take back', id: 'note/7', when: T + 30_000 });
  assert.deepEqual(words(o), ['mine now', 'of another app'], 'words written after it was taken away keep it, as with another computer');
  await ask({ do: 'take back', id: 'note/7' });
  assert.deepEqual(words(o), ['of another app'], 'taken away now, it is gone');
});

test('what was taken away here stays away when it is only sent again, and is back when someone asks for it once more', async () => {
  const o = opened(), ask = asks(o, NOTER), gears = `l:${o.newLibrary('Gears').id}`, toys = `l:${o.newLibrary('Toys').id}`;
  const send = (to: string, more = {}) => ask({ do: 'put', id: 'mark-0001', to, quote: 'What the hand has turned', from: { url: 'https://essays.localhost/gears', title: 'How gears think' }, text: 'so', ...more });
  const { at, thing } = await send(gears), line = String(at).slice(2), of = () => { const l = o.store.lines.get(line)!; return [l.gone > 0, l.page, l.words, l.things.map((t) => o.store.things.get(t)!.words).join()]; };
  o.store.change([['line', line, { gone: Date.now() }], ['thing', String(thing).slice(2), { gone: Date.now() }]]);
  assert.equal((await send(gears)).gone, true);
  assert.deepEqual(of(), [true, gears, 'so', 'What the hand has turned']);
  const back = await send(toys, { text: 'and once more', again: true });
  assert.deepEqual([back.at, back.page, back.gone], [at, toys, undefined]);
  assert.deepEqual(of(), [false, toys, 'and once more', 'What the hand has turned']);
  assert.equal(o.store.things.get(String(thing).slice(2))!.gone, 0);
  assert.equal((await send(gears, { again: true })).page, toys, 'what is there is not moved');
  assert.equal(o.store.page(toys).length, 1);
});

test('an app takes back what it brought, and nothing else', async () => {
  const o = opened(), ask = asks(o), noter = asks(o, NOTER), a = await ask({ do: 'put', md: '- one\n- two' }), mine = await o.put({ text: 'mine' });
  assert.deepEqual(words(o), ['li:one', 'li:two', 'mine']);
  await assert.rejects(noter({ do: 'take back', at: a.at }), /can take back what it put here/);
  await assert.rejects(ask({ do: 'take back', at: `n:${mine.line}` }), /can take back what it put here/);
  await ask({ do: 'take back', at: a.at });
  assert.deepEqual(words(o), ['mine']);
  await assert.rejects(ask({ do: 'take back', at: a.at }), /can take back/, 'once');
  // By its own name for it, also when Outline was closed in between.
  await noter({ do: 'put', id: 'list', md: '- a\n- b\n- c' });
  await asks(o, NOTER)({ do: 'take back', id: 'list' });
  assert.deepEqual(words(o), ['mine']);
});

test('notes on the words of a page go both ways, by the page’s own address', async () => {
  const o = opened(), ask = asks(o, NOTER), spot = { exact: 'every address', before: 'it answers ', after: ' it has' };
  const a = await ask({ do: 'put', to: PAGE, id: 'h1', text: 'Not so', spot: { ...spot, odd: 1 } });
  assert.equal(o.store.things.get(a.page.slice(2))!.url, PAGE, 'a page that was not here yet is');
  await ask({ do: 'put', quote: 'loops end', from: { url: `${PAGE}?utm_source=x`, title: 'An essay' }, text: 'Do they?' });
  const back = await ask({ do: 'read', at: 'http://www.essay.localhost/a/' });
  assert.deepEqual([back.thing.url, back.lines.map((l: Reply) => [l.text, l.spot])], [PAGE, [['Not so', spot]]]);
  assert.deepEqual([back.pieces[0].text, back.pieces[0].in[0].page], ['loops end', TODAY], 'and what was taken from it, and where that is');
  await assert.rejects(ask({ do: 'read', at: 'https://other.localhost/' }), /Nothing is kept from/);
});

test('a line can be changed and ticked, wherever else it stands', async () => {
  const o = opened(), ask = asks(o), a = await ask({ do: 'put', to: 'Work', md: '- [ ] write it down' });
  const { line } = await o.put({ text: 'x' });
  o.store.change([['line', line, { same: a.at.slice(2), words: 'write it down', look: 'todo' }]]);
  const now = await ask({ do: 'change', at: `n:${line}`, done: true });
  assert.deepEqual([now.done, o.store.line(a.at.slice(2))!.done], [true, true]);
  await ask({ do: 'change', at: a.at, text: 'write it **all** down' });
  assert.deepEqual([o.store.line(a.at.slice(2))!.words, o.store.line(line)!.words], ['write it **all** down', 'write it **all** down']);
  await assert.rejects(ask({ do: 'change', at: a.at }), /Say what to change/);
  // What a line says can be sent back as it was read: its marks, and where its names lead, stay.
  const { page } = await o.put({ to: 'Gears', text: 'x' }), { thing } = await o.put({ to: 'Gears', url: 'https://wheels.localhost/a', title: 'A wheel' }), one = o.store.page(page)[0].line.id, says = `**turns** \\= big \\* small, see [[l:${o.library('Work')!.id}]], [[t:${thing}]], [[${TODAY}]] and [the mill](https://mill.localhost/)`;
  o.store.change([['line', one, { words: says }]]);
  const was = (await ask({ do: 'read', at: page })).lines[0];
  assert.deepEqual([was.md, was.text], [`**turns** = big \\* small, see [[Work]], [[t:${thing}]], [[${TODAY.slice(2)}]] and [the mill](https://mill.localhost/)`, `turns = big * small, see Work, A wheel, ${TODAY.slice(2)} and the mill`]);
  await ask({ do: 'change', at: was.at, text: `${was.md}, at last` });
  assert.equal(o.store.line(one)!.words, `${says}, at last`);
  await assert.rejects(ask({ do: 'change', at: 'n:nothing-there' }), /Nothing here is called|no line/);
});

test('what is found has an address, and what has an address can be read: as lines, as Markdown, or the things of it', async () => {
  const o = opened(), ask = asks(o), film = join(place(), 'talk.mp4');
  writeFileSync(film, FILM);
  await ask({ do: 'put', to: 'Loops', md: '# Invariants\n\nWhat stays true, see [[Talks]]\n\n- [x] read' });
  await ask({ do: 'put', to: 'Talks', file: film, title: 'On loops' });
  await ask({ do: 'put', to: 'Loops', text: '#Talks' });
  const { hits } = await ask({ do: 'find', q: 'stays true' });
  assert.deepEqual([hits.length, hits[0].kind, hits[0].name], [1, 'line', 'Loops']);
  const all = await ask({ do: 'read', at: 'loops' });
  assert.deepEqual(all.lines.map((l: Reply) => [l.depth ?? 0, l.look ?? '', l.text, l.done ?? false]), [[0, 'h1', 'Invariants', false], [0, '', 'What stays true, see [[Talks]]', false], [0, 'todo', 'read', true], [0, '', 'Talks', false]]);
  const md = (await ask({ do: 'read', at: 'Loops', as: 'md' })).md;
  assert.match(md, /^# Invariants\n\nWhat stays true, see \[\[Talks\]\]\n- \[x\] read\n/);
  const one = await ask({ do: 'read', at: all.lines[0].at });
  assert.deepEqual([one.page, one.lines.length], [all.at, 4], 'a heading with all that is under it');
  assert.deepEqual((await ask({ do: 'read', at: all.lines[1].at })).lines.map((l: Reply) => l.depth ?? 0), [0]);
  // An outline that stands open in another brings its films along.
  const item = all.lines[3];
  assert.deepEqual((await ask({ do: 'read', at: 'Loops', as: 'things' })).things, []);
  o.store.change([['line', item.at.slice(2), { open: true }]]);
  const { things } = await ask({ do: 'read', at: 'Loops', as: 'things' });
  assert.deepEqual([things.length, things[0].kind, things[0].title, things[0].file.endsWith('.mp4')], [1, 'film', 'On loops', true]);
  assert.deepEqual((await ask({ do: 'read', at: 'Talks' })).in.map((x: Reply) => x.name), ['Loops'], 'and where it is named');
  const { places } = await ask({ do: 'places' });
  assert.deepEqual(places.map((p: Reply) => p.name).sort(), ['Loops', 'Saved for later', 'Talks']);
  assert.deepEqual(places.find((p: Reply) => p.name === 'Loops').heads.map((h: Reply) => h.name), ['Invariants']);
});

test('an outline that has the first of all hues has one as well as the others', async () => {
  const o = opened(), a = new Answers(o), id = Array.from({ length: 9000 }, (_, i) => (i * 7919).toString(36).padStart(10, 'm')).find((x) => hueOf({ id: x, tint: '' }) === 0)!;
  assert.ok(id); o.store.change([['place', id, { name: 'Madder', pos: 'm', made: Date.now() }]]); o.pencil!.went(`l:${id}`, '');
  const { here, places } = await a.answer({ do: 'places' }, PLAYER) as { here: Reply; places: Reply[] };
  assert.deepEqual([here, places.find((p) => p.name === 'Madder')!.hue], [{ at: `l:${id}`, name: 'Madder', hue: 0 }, 0]);
  // And a chosen colour is on the circle too, however near to its end.
  for (let r = 200; r < 256; r++) for (const [g, b] of [[80, 140], [90, 150], [100, 160], [20, 120]]) { const hue = hueOf({ id, tint: `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}` }); assert.ok(hue >= 0 && hue < 360, `${hue}`); }
});

test('what is asked wrongly is said, and nothing is put', async () => {
  const o = opened(), ask = asks(o);
  for (const [m, why] of [[{ do: 'dance' }, /does not know how to “dance”. It can: put, change/], [{ do: 'constructor' }, /does not know/], [{ do: 'put' }, /nothing to put/], [{ do: 'put', text: 5 }, /“text” has to be words/], [{ do: 'put', file: 'here.png' }, /no such file/], [{ do: 'put', text: 'x', when: 'soon' }, /“when” has to be a time/], [{ do: 'put', text: 'x', t: 'x' }, /number of seconds/], [{ do: 'put', text: 'x', as: 'list' }, /“as”/], [{ do: 'read', at: 'Nowhere' }, /Nothing here is called “Nowhere”/], [{ do: 'read', as: 'pdf' }, /“as” can be/]] as [Message, RegExp][]) await assert.rejects(ask(m), why, JSON.stringify(m));
  assert.deepEqual([words(o), o.store.libraries.size], [[], 0]);
  assert.deepEqual(TAKES, Object.keys(new Answers(o).can), 'what it says it takes is what it can do');
});

// over the wire --------------------------------------------------------------------------------------------------------

const app = async (dir: string, answer: (m: Message, from: string, name: string) => Reply | void = () => {}): Promise<Wire> => { const w = new Wire({ app: 'player', name: 'PiP Player', takes: ['put'] }, answer, dir); open.push(w); await w.start(); return w; };
const onWire = (o: Outline, dir: string, start: string[] = []): Handler => api(o, dir, [connect(o, start, { dir, again: 50 })]);
const post = async (h: Handler, path: string, body: unknown): Promise<any> => (await h(new Request(`http://x${path}`, { method: 'POST', body: JSON.stringify(body) }))).json();
/** A window of Outline: what it is told. */
async function window(h: Handler, by: string): Promise<{ told: any[]; shut(): void }> {
  const told: any[] = [], reader = (await h(new Request(`http://x/api/follow?by=${by}`))).body!.pipeThrough(new TextDecoderStream() as any).getReader();
  void (async () => { for (let rest = ''; ;) { const { done, value } = await reader.read(); if (done) return; const parts = (rest + value).split('\n'); rest = parts.pop()!; told.push(...parts.filter(Boolean).map((p) => JSON.parse(p))); } })().catch(() => {});
  const w = { told, shut: () => void reader.cancel() };
  open.push({ close: w.shut });
  return w;
}

test('an app follows what changes and what is in sight, and has a page opened in the window that is used', async () => {
  const dir = place(), o = opened(), h = onWire(o, dir), w = await app(dir), heard: any[] = [];
  await until(() => w.here().includes('outline'));
  w.follow('outline', 'changed', (v) => heard.push(['changed', v])); w.follow('outline', 'open', (v) => heard.push(['open', v]));
  const { at, page: on } = await w.ask('outline', { do: 'put', to: 'Loops', text: 'one' }) as { at: string; page: string };
  await until(() => heard.some(([what, v]) => what === 'changed' && v.at.includes(on)), 'the page it is on');
  for (const text of ['one more', 'one again']) await w.ask('outline', { do: 'put', to: 'Loops', text });
  assert.deepEqual([((await w.ask('outline', { do: 'find', q: 'one' })).hits as Reply[]).length, ((await w.ask('outline', { do: 'find', q: 'one', most: 2 })).hits as Reply[]).length], [3, 2]);
  heard.length = 0;
  o.store.change([['line', at.slice(2), { page: TODAY }]]);
  await until(() => heard.some(([what, v]) => what === 'changed' && v.at.includes(on) && v.at.includes(TODAY)), 'both the page it left and the one it came to');
  const first = await window(h, 'first'), second = await window(h, 'second');
  assert.deepEqual(await post(h, '/api/open', { by: 'first', at: [on, 'days', 'wall'] }), {});
  await until(() => heard.some(([what]) => what === 'open'));
  assert.deepEqual(heard.find(([what]) => what === 'open')[1], { at: [{ at: on, name: 'Loops' }, { at: TODAY, name: TODAY.slice(2) }], here: { at: on, name: 'Loops' } });
  assert.equal((await w.ask('outline', { do: 'open', at: 'loops' })).at, on);
  await until(() => first.told.some((t) => t.open?.at === on));
  assert.equal(second.told.some((t) => t.open), false, 'only the window that was used last goes there');
  await post(h, '/api/open', { by: 'second', at: [TODAY] });
  await w.ask('outline', { do: 'open', at: on, as: 'card' });
  await until(() => second.told.some((t) => t.open?.as === 'card'));
  second.shut(); await new Promise((r) => setTimeout(r, 20));
  assert.equal((await w.ask('outline', { do: 'open', at: TODAY })).waiting, undefined, 'closed, the one before it goes there');
  await until(() => first.told.some((t) => t.open?.at === TODAY));
  await assert.rejects(w.ask('outline', { do: 'open', at: on, as: 'song' }), /“as” can be “desk” or “card”/);
});

test('what is sent “here” goes where the pencil lies, one after the other; or on the page in sight, or today’s', async () => {
  const o = opened(), a = new Answers(o), ask = (m: Message) => a.answer(m, PLAYER), texts = (page: string): string[] => words(o, page);
  await ask({ do: 'put', to: 'here', text: 'nowhere yet' });
  assert.deepEqual(texts(TODAY), ['nowhere yet']);
  const { page } = await o.put({ to: 'Loops', md: 'one\n\ntwo\n\nthree' }), [one, two] = o.store.page(page).map(({ line }) => line.id);
  a.told('w', { at: ['wall', page] });
  await ask({ do: 'put', to: 'here', text: 'at the end' });
  a.told('w', { pencil: { page, line: one } });
  for (const text of ['first', 'second']) await ask({ do: 'put', to: 'here', text });
  assert.deepEqual(texts(page), ['one', 'first', 'second', 'two', 'three', 'at the end']);
  a.told('w', { pencil: { page, line: two, before: true } });
  for (const text of ['third', 'fourth']) await ask({ do: 'put', to: 'here', text });
  a.told('w', { pencil: { page, line: two, depth: 1 } });
  await ask({ do: 'put', to: 'here', text: 'under it' });
  assert.deepEqual(texts(page), ['one', 'first', 'second', 'third', 'fourth', 'two', '>under it', 'three', 'at the end']);
  assert.deepEqual([(await ask({ do: 'read', at: 'here' })).at, a.sight.here], [page, { at: page, name: 'Loops' }]);
  // The line it lay on was taken away; then the whole outline.
  o.store.change([['line', two, { gone: Date.now() }]]);
  a.told('w', { pencil: { page, line: two } });
  await ask({ do: 'put', to: 'here', text: 'the last' });
  assert.equal(texts(page).at(-1), 'the last');
  o.store.change([['place', page.slice(2), { gone: Date.now() }]]);
  await ask({ do: 'put', to: 'here', text: 'today again' });
  assert.deepEqual(texts(TODAY), ['nowhere yet', 'today again']);
});

test('what an app says of what was picked up in it is known when that lands here, and is written down nowhere', async () => {
  const dir = place(), o = opened(), h = onWire(o, dir), w = await app(dir), from = { url: PAGE, title: 'An essay' }, spot = { exact: 'theloopends', before: 'so', after: 'here', heading: 'Loops', slug: 'loops' };
  const lands = (what: object): Promise<any> => h(new Request('http://x/api/carried', { method: 'POST', body: JSON.stringify(what) })).then((r) => r!.json());
  await until(() => w.here().includes('outline'));
  assert.equal(await lands({ text: 'the loop ends' }), null);
  const said = (m: object): Promise<unknown> => w.ask('outline', { do: 'carry', ...m });
  await said({ quote: 'the loop\nends', from, spot, tint: '#CFE0F5', about: 'Question', text: 'does it?' });
  await said({ src: 'https://pictures.localhost/leaf.png', url: 'https://essay.localhost/ponds', title: 'A leaf', from });
  await said({ url: 'https://essay.localhost/ponds', title: 'Ponds and patience', from });
  const { quote, tint, about, text, spot: at } = await lands({ text: ' the loop ends ' });
  assert.deepEqual([quote, tint, about, text, at.slug], ['the loop\nends', '#cfe0f5', 'Question', 'does it?', 'loops'], 'white space is not what tells words apart');
  assert.deepEqual([(await lands({ image: 'https://pictures.localhost/leaf.png', url: 'https://essay.localhost/ponds' })).title, (await lands({ url: 'https://essay.localhost/ponds', text: 'https://essay.localhost/ponds' })).title], ['A leaf', 'Ponds and patience'], 'a picture that leads somewhere is not the link to it');
  assert.deepEqual([await lands({ text: 'the loop' }), await lands({ image: 'https://pictures.localhost/other.png' }), await lands({}), await lands({ text: '' })], [null, null, null, null]);
  for (let i = 0; i < 20; i++) await said({ quote: `later ${i}`, from });
  assert.equal(await lands({ text: 'the loop ends' }), null, 'only what was picked up last');
  assert.deepEqual([o.store.things.size, words(o)], [0, []]);
});

test('a page asked for while no window is open is shown by the first that opens', async () => {
  const dir = place(), o = opened(), h = onWire(o, dir), w = await app(dir);
  await until(() => w.here().includes('outline'));
  assert.equal((await w.ask('outline', { do: 'open' })).waiting, true);
  assert.deepEqual(await post(h, '/api/open', { by: 'a', at: ['days'] }), { open: { at: TODAY } });
  assert.deepEqual(await post(h, '/api/open', { by: 'a', at: ['days'] }), {}, 'once');
});

test('what is sent while Outline is closed waits for it, and says who sent it', async () => {
  const dir = place(), first = opened();
  onWire(first, dir, ['node-that-is-not-there']);
  await until(() => existsSync(join(dir, 'outline.json')));
  first.close();
  const w = await app(dir), film = join(place(), 'a.mp4');
  writeFileSync(film, FILM);
  assert.deepEqual(await w.send('outline', { do: 'put', file: film }), { waiting: true });
  const o = opened();
  onWire(o, dir);
  await until(() => o.store.things.size === 1);
  assert.equal([...o.store.things.values()][0].via, 'PiP Player');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'outline.json'), 'utf8')).start, ['node-that-is-not-there'], 'opened in a browser, it can still be started as the app it was before');
});

test('of two programs of one Outline the second takes over when the first is closed', async () => {
  const dir = place(), a = opened(), b = opened();
  onWire(a, dir); await until(() => existsSync(join(dir, 'outline.json')));
  onWire(b, dir);
  const w = await app(dir);
  await w.ask('outline', { do: 'put', text: 'to the first' });
  assert.deepEqual([words(a), words(b)], [['to the first'], []]);
  a.close();
  await until(() => w.ask('outline', { do: 'put', text: 'to the second' }).then(() => true, () => false));
  assert.deepEqual(words(b), ['to the second']);
});

test('the example in WIRE.md does what it says', { skip: process.platform === 'win32' || spawnSync('python3', ['--version']).status !== 0 }, async () => {
  const dir = place(), o = opened(), example = /```python\n([^]*?)```/.exec(readFileSync(join(import.meta.dirname, '..', 'WIRE.md'), 'utf8'))![1];
  onWire(o, dir);
  await until(() => existsSync(join(dir, 'outline.json')));
  const run = async (code: string): Promise<string> => new Promise((done) => { const p = spawn('python3', ['-c', code], { env: { ...process.env, WIRE_DIR: dir } }); let said = ''; p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; }); p.on('close', () => done(said.trim())); });
  assert.equal(await run(example), 'What the hand has turned, the head can use');
  assert.deepEqual(words(o, `l:${o.library('Gears')!.id}`), ['What the hand has turned, the head can use']);
  assert.match(await run(`${example}\noutline({"do": "read", "at": "nowhere"})`), /RuntimeError: Nothing here is called “nowhere”/);
});

test('the window sends a page, or a thing, to an app that takes them', async () => {
  const dir = place(), o = opened(), h = onWire(o, dir), got: Message[] = [], film = join(place(), 'talk.mp4');
  writeFileSync(film, FILM);
  await app(dir, (m) => { got.push(m); return { ok: true }; });
  await until(async () => (await (await h(new Request('http://x/api/apps'))).json()).length === 1);
  assert.deepEqual(await (await h(new Request('http://x/api/apps'))).json(), [{ app: 'player', name: 'PiP Player' }]);
  const { page, thing } = await o.put({ to: 'Loops', file: film, title: 'A talk', by: 'Dijkstra', text: 'watch it' });
  await until(() => !!o.store.things.get(thing)!.file);
  assert.equal((await post(h, '/api/send', { to: 'player', at: page })).ok, true);
  assert.deepEqual([got[0].do, got[0].as, got[0].title, (got[0].things as Reply[])[0].title, (got[0].from as Reply).at], ['put', 'outline', 'Loops', 'A talk', page]);
  assert.match(String(got[0].md), /watch it/);
  await post(h, '/api/send', { to: 'player', at: `t:${thing}` });
  assert.deepEqual([got[1].title, got[1].by, got[1].kind, got[1].file], ['A talk', 'Dijkstra', 'film', o.taker.path(o.store.things.get(thing)!)]);
  assert.match((await post(h, '/api/send', { to: 'nobody', at: page })).error, /not on this computer/);
});

test('“Saved for later” is a place by that name: first of the places, never an outline; what is sent there keeps all it says of itself', async () => {
  const o = opened(), ask = asks(o, NOTER);
  o.newLibrary('Gears');
  const { places, here } = await ask({ do: 'places' });
  assert.deepEqual(places.map((p: Reply) => [p.at, p.name, p.later]), [[TODAY, 'Saved for later', true], [`l:${o.library('Gears')!.id}`, 'Gears', undefined]]);
  assert.deepEqual([here.at, here.name, here.later], [TODAY, 'Saved for later', true], 'with no pencil down, what goes “here” is saved for later');
  assert.equal((await ask({ do: 'places', most: 1 })).places[0].later, true, 'also when one place is asked for');
  // By its name, in any letters, by the id an extension made for it, by “today”, by its address, and with no place at all.
  const all = [];
  for (const to of ['Saved for later', 'saved for later', 'saved-for-later', 'today', TODAY, undefined]) all.push(await ask({ do: 'put', ...(to ? { to } : {}), url: `https://essay.localhost/${all.length}`, title: `Essay ${all.length}`, by: 'Ada', about: 'What it says of itself' }));
  assert.deepEqual(all.map((a) => [a.page, a.name]), all.map(() => [TODAY, 'Saved for later']));
  assert.equal([...o.store.libraries.values()].filter((l) => !l.gone).length, 1, 'no outline was made for it');
  const t = o.store.things.get(all[0].thing.slice(2))!;
  assert.deepEqual([t.url, t.title, t.by, t.about, t.via, t.kind, t.made > Date.now() - 5000], ['https://essay.localhost/0', 'Essay 0', 'Ada', 'What it says of itself', 'Noter', 'page', true], 'its address, who it is by, what it is, which app sent it and when');
  const q = await ask({ do: 'put', to: 'Saved for later', quote: 'the hand turns', from: { url: PAGE, title: 'How gears think', by: 'Seymour' } }), piece = o.store.things.get(q.thing.slice(2))!, from = o.store.things.get(piece.of)!;
  assert.deepEqual([q.page, piece.kind, piece.words, piece.via, from.url, from.title, from.by], [TODAY, 'piece', 'the hand turns', 'Noter', PAGE, 'How gears think', 'Seymour']);
});

test('an outline that an extension made by the name “Saved for later” is none: its lines stand on their days, and it is put away', async () => {
  const o = opened(), made = Date.parse('2026-12-29T10:00:00'), { id } = o.newLibrary('Saved for later');
  o.store.change([['line', 'kept0001', { page: `l:${id}`, up: '', pos: 'b', words: 'read this', made }], ['line', 'kept0002', { page: `l:${id}`, up: 'kept0001', pos: 'b', words: 'a note under it', made }], ['line', 'kept0003', { page: `l:${id}`, up: '', pos: 'c', words: 'and this', made: made + 1000 }]]);
  o.settle();
  assert.deepEqual(words(o, 'd:2026-12-29'), ['read this', '>a note under it', 'and this']);
  assert.ok(o.store.libraries.get(id)!.gone > 0); assert.equal(o.library('Saved for later'), null);
  assert.deepEqual(words(o, `l:${id}`), []);
});
