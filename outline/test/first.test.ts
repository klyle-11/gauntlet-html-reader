// What the first Outline has kept to itself: it comes when someone asks for it, each note to the page it was written on, and those
// whose page is not known into an outline called after their volume. That app's own file stays as it is.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { api } from '../core/api.ts';
import { First, ownIn } from '../core/first.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { kept, where } from '../core/where.ts';
import { looks } from './beside.ts';

const dirs: string[] = [], open: Outline[] = [];
const place = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'first-'))); dirs.push(d); return d; };
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const LOCK = { salt: 'c2FsdA==', hash: 'aGFzaA==' }, PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxAADCAYjEwAkAAQBnyxu2QAAAABJRU5ErkJggg==', 'base64');
const DOCS: Record<string, string> = {
  'Gauntlet/wheels-1.html': '<title>M1 — Gears</title><h1>M1 — Gears</h1><h2>Ground Floor — what a wheel does</h2><p>One turns when another one does.</p><h2>Try it</h2><p>By hand.</p><h3>One</h3><p>Count the teeth of both, then say which one is faster.</p>',
  'Gauntlet/water-1.html': '<title>M1 — Ponds</title><h1>M1 — Ponds</h1><h2>Still water</h2><p>A stone makes rings.</p>',
  'Gauntlet/secret-3.html': '<title>M3 — Hidden</title><h1>M3 — Hidden</h1><h2>Under it</h2><p>Nobody is to know.</p>',
  'Books/reader.html': '<title>Reader</title><h1>Reader</h1><h2>To think with</h2><p>What the hand has turned, the head can use.</p>',
};
let nth = 0;
const id = (): string => createHash('sha256').update(`note ${nth++}`).digest('hex').slice(0, 24), clock = (min: number): string => { const t = new Date(Date.UTC(2026, 11, 20, 10, min)); return t.toISOString().slice(0, -1).padEnd(26, '0'); };
const note = (module: string, unit: string, text: string, more = {}): Record<string, unknown> => ({ id: id(), at: clock(nth), module, unit, activity: '', text, selected: false, exact: unit, prefix: '', suffix: '', ...more });

/** A workspace of the hub's, the folder of the first Outline, and ours beside it. */
async function all(volumes: object, outline: object = {}, shares = true, hub = JSON.stringify({ locks: { 'Gauntlet/secret-3.html': LOCK } })): Promise<{ ws: string; home: string; o: Outline; first: First; state: string; ids: (path: string) => string; lines: (page: string) => string[]; told: () => { id: string; doc: string; heading: string; quote: string; text: string }[] }> {
  const ws = place(), home = join(ws, 'Shared', 'Outline'), own = place(), state = join(own, 'state.json'), s = new Settings(place());
  for (const d of ['Books', 'Gauntlet', 'Shared/Outline/pictures']) mkdirSync(join(ws, d), { recursive: true });
  for (const f in DOCS) writeFileSync(join(ws, f), DOCS[f]);
  writeFileSync(join(ws, 'hub.json'), hub);
  writeFileSync(state, JSON.stringify({ last: 'x', volumes, outline }));
  s.set({ who: 'linux-aaaaaa', shares });
  const o = new Outline(home, s, '', false, ws), first = new First(o, own);
  Object.assign(o, { first }); open.push(o);
  await o.hub.ready(); await looks(o);
  const ids = (path: string): string => `t:${[...o.store.things.values()].find((t) => t.url === `hub:${path}`)?.id ?? ''}`;
  return { ws, home, o, first, state, ids, lines: (page) => o.store.page(page).map(({ line: l, depth }) => `${'>'.repeat(depth)}${l.look && `${l.look}:`}${l.words}`), told: () => (JSON.parse(readFileSync(join(home, 'outline-2-linux-aaaaaa.json'), 'utf8')) as { notes: { id: string; doc: string; heading: string; quote: string; text: string }[] }).notes };
}

test('what was never shared comes when it is asked for, to the section it was written on, and is a note in the hub then', async () => {
  const wheel = note('M1', 'Ground Floor: what a wheel does', 'Which one first?\n\n- the small one'), on = note('M1', 'Still water', 'All of them?', { selected: true, exact: 'makes rings', prefix: 'Astone', suffix: '.' });
  const answer = { at: clock(30), id: 'task-4', module: 'M1', unit: 'Try it', title: 'Teeth', prompt: '**Count the teeth** of both, then say which one is faster.', answer: 'The one with fewer.' }, before = { id: id(), at: clock(1), page: 'reader.html', doc: 'Books/reader.html', title: 'Reader', heading: 'To think with', slug: 'to-think-with', text: 'Like a **gear**', exact: '', prefix: '', suffix: '' };
  const t = await all({ Wheels: { path: '/elsewhere/wheels.md', annotations: [wheel], notebook: [answer, { ...answer, id: 'task-5', answer: '  ' }] }, Water: { path: '/elsewhere/site::vol-2.html', annotations: [on] } }, { notes: [before], since: clock(59) }), { o, first, state } = t, was = readFileSync(state, 'utf8'), at = statSync(state).mtimeMs;
  await first.look();
  assert.deepEqual([kept(o).first, o.store.lines.size], [{ waits: 4, came: null }, 0], 'nothing comes by itself');
  const ask = async (): Promise<{ first: { waits: number; came: unknown } }> => (await api(o, '', [where(o, () => {})])(new Request('http://x/api/first', { method: 'POST' }))).json() as Promise<{ first: { waits: number; came: unknown } }>;
  assert.deepEqual((await ask()).first, { waits: 0, came: { on: 4, in: [] } });
  await looks(o);
  const key = createHash('sha256').update(`${answer.at}\n${answer.id}\n${answer.answer}`).digest('hex').slice(0, 24);
  assert.deepEqual(t.lines(t.ids('Gauntlet/wheels-1.html')), ['Which one first?', 'li:the small one', 'The one with fewer.']);
  assert.deepEqual([t.lines(t.ids('Gauntlet/water-1.html')), t.lines(t.ids('Books/reader.html'))], [['All of them?'], ['Like a **gear**']]);
  assert.deepEqual(t.told().map((n) => [n.id, n.doc, n.heading, n.quote]).sort(), [
    [wheel.id, 'Gauntlet/wheels-1.html', 'Ground Floor — what a wheel does', ''], [on.id, 'Gauntlet/water-1.html', 'Still water', 'makes rings'],
    [key, 'Gauntlet/wheels-1.html', 'Try it', 'Count the teeth of both, then say which one is faster.'], [before.id, 'Books/reader.html', 'To think with', ''],
  ].sort());
  assert.equal(o.store.lines.get(String(wheel.id))!.made, Date.parse(String(wheel.at)), 'it was written when it was written');
  // Asked again nothing comes twice, and what was taken away here since stays away.
  o.store.change([['line', String(on.id), { gone: Date.now() }]]);
  assert.deepEqual((await ask()).first, { waits: 0, came: { on: 0, in: [] } });
  assert.deepEqual([o.store.page(t.ids('Gauntlet/wheels-1.html')).length, t.lines(t.ids('Gauntlet/water-1.html'))], [3, []]);
  assert.deepEqual([readFileSync(state, 'utf8') === was, statSync(state).mtimeMs], [true, at], 'its own file is as it was');
  // Written there meanwhile, one more waits.
  writeFileSync(state, JSON.stringify({ volumes: { Water: { path: '', annotations: [on, note('M1', 'Still water', 'And later?')] } } }));
  await first.look();
  assert.equal(first.waits, 1);
});

test('without a page it goes to an outline called after its volume, under its module and its section', async () => {
  const t = await all({ 'Volume *Two*': { path: '/elsewhere/two.md', annotations: [note('M10', 'Last', 'At the end.'), note('M2', 'First', 'On words', { selected: true, exact: 'so it is said' }), note('M2', 'First', '![picture](Shared/Outline/pictures/2026-12-24-101500-a1b2c3.png)\n\n[Ports](https://ports.localhost/)')], notebook: [{ at: clock(40), id: 'q', module: 'M2', unit: 'Then', title: 'Why', prompt: 'Why is it so?', answer: 'Because.\n\nAnd so on.' }] } }), { o, first } = t;
  writeFileSync(join(t.home, 'pictures', '2026-12-24-101500-a1b2c3.png'), PNG);
  await first.look();
  assert.equal(first.waits, 4);
  await first.bring();
  assert.deepEqual([first.waits, first.came], [0, { on: 0, in: ['Volume *Two*'] }]);
  const page = `l:${[...o.store.libraries.values()].find((l) => l.name === 'Volume *Two*')!.id}`, said = o.store.page(page).map(({ line: l, depth }) => `${'>'.repeat(depth)}${l.look && `${l.look}:`}${l.words}${l.things.map((n) => { const x = o.store.things.get(n)!; return ` [${x.kind}${x.words && ` ${x.words}`}]`; }).join('')}`);
  assert.deepEqual(said, ['h2:M2', 'h3:First', 'On words [piece so it is said]', '[Ports](https://ports.localhost/) [picture]', 'h3:Then', 'Because. [piece Why is it so?]', '>And so on.', 'h2:M10', 'h3:Last', 'At the end.']);
  await first.bring();
  assert.equal(o.store.page(page).length, said.length);
});

test('of what is locked in the hub nothing comes and nothing is counted; and kept apart from the hub, it is here all the same', async () => {
  const volumes = { Water: { path: '', annotations: [note('M3', 'Under it', 'I know.'), note('M1', 'Still water', 'And I say.')] } };
  const t = await all(volumes, {}, false), { first, o } = t;
  await first.look();
  assert.equal(first.waits, 1);
  await first.bring();
  assert.deepEqual([first.waits, first.came, t.lines(t.ids('Gauntlet/water-1.html')), [...o.store.lines.values()].length], [0, { on: 1, in: [] }, ['And I say.'], 1]);
  // Shared after that, it is told like any other.
  o.settings.set({ shares: true }); o.sent.again();
  await looks(o);
  assert.deepEqual(t.told().map((n) => n.text), ['And I say.']);
  // Locked as well, what was written there is not counted any more; and while nobody knows what is locked, nothing is.
  writeFileSync(t.state, JSON.stringify({ volumes: { Water: { path: '', annotations: [note('M1', 'Still water', 'One more.')] } } }));
  await first.look(); assert.equal(first.waits, 1);
  writeFileSync(join(t.ws, 'hub.json'), JSON.stringify({ locks: { 'Gauntlet/secret-3.html': LOCK, 'Gauntlet/water-1.html': LOCK } }));
  await first.look(); await first.bring();
  assert.deepEqual([first.waits, first.came], [0, { on: 0, in: [] }]);
  const u = await all(volumes, {}, false, '{ "locks": ');
  await u.first.look(); await u.first.bring();
  assert.deepEqual([u.first.waits, u.first.came, u.o.store.lines.size], [0, { on: 0, in: [] }, 0]);
  // Opened there, the other one can come too.
  writeFileSync(join(t.ws, 'hub.json'), '{}'); await o.hub.ready();
  writeFileSync(t.state, JSON.stringify({ volumes, more: 1 }));
  await first.look();
  assert.equal(first.waits, 1);
});

test('its file is only read for what may be in it', async () => {
  for (const text of ['', '[]', '{', '{"volumes":[1]}', '{"volumes":{"a":null,"b":{"annotations":{},"notebook":"x"}},"outline":[]}', JSON.stringify({ volumes: { a: { annotations: [null, 3, { id: '../../x', at: clock(1), text: 'x' }, { id: 'a'.repeat(24), at: 'never', text: 'x' }, { id: 'b'.repeat(24), at: clock(1), text: '  ' }] } } })]) assert.deepEqual(ownIn(text), []);
  const [one] = ownIn(JSON.stringify({ volumes: { 'a\u0000\nb': { path: 7, annotations: [{ id: 'c'.repeat(24), at: clock(1), text: 'x\u0007y', unit: ['z'], exact: { a: 1 } }] } } }));
  assert.deepEqual([one.volume, one.path, one.text, one.unit, one.quote], ['a b', '', 'xy', '', '']);
  const t = await all({});
  rmSync(t.state);
  await t.first.look(); await t.first.bring();
  assert.deepEqual([t.first.waits, t.o.store.lines.size], [0, 0]);
});
