import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asked, Finder, stem, wordsIn, type Entry } from '../core/find.ts';
import { whenIn } from '../core/when.ts';

const T = '2026-12-25';
const at = (day: string): number => new Date(`${day}T12:00:00`).getTime();

test('times as they are said', () => {
  const w = (s: string): string => { const r = whenIn(s.split(' '), T); return r ? `${r.from}..${r.to}` : ''; };
  assert.equal(w('yesterday'), '2026-12-24..2026-12-24');
  assert.equal(w('last march'), '2026-03-01..2026-03-31');
  assert.equal(w('march 2025'), '2025-03-01..2025-03-31');
  assert.equal(w('12 may 2025'), '2025-05-12..2025-05-12');
  assert.equal(w('may 12'), '2026-05-12..2026-05-12');
  assert.equal(w('28 december'), '2025-12-28..2025-12-28', 'one still to come this year is last year’s');
  assert.equal(w('last week'), '2026-12-14..2026-12-20');
  assert.equal(w('two weeks ago'), '2026-12-08..2026-12-14');
  assert.equal(w('last summer'), '2026-06-01..2026-08-31');
  assert.equal(w('notes that may help'), '', '"may" in a sentence is a word');
  assert.equal(w('october'), '2026-10-01..2026-10-31');
  assert.equal(w('2025'), '2025-01-01..2025-12-31');
});

test('what a search says', () => {
  const lib = (n: string): string | null => ({ 'light studies': 'lib00001', raft: 'lib00002' })[n.toLowerCase()] ?? null;
  const a = asked('blue films last march', lib, T);
  assert.deepEqual([a.colour, a.sorts, a.when?.from, a.words], ['blue', ['film'], '2026-03-01', []]);
  assert.deepEqual([asked('#light studies candle', lib, T).library, asked('#light studies candle', lib, T).words], ['lib00001', ['candle']]);
  assert.deepEqual(asked('"at most one" vote', lib, T).exact, ['at most one']);
  assert.equal(asked('from wikipedia.org', lib, T).site, 'wikipedia.org');
  assert.deepEqual(asked('picture', lib, T).words, ['picture'], 'one word alone is looked for as a word');
  assert.deepEqual(asked('pictures', lib, T).sorts, ['picture']);
});

test('words that mean the same are found together', () => {
  assert.equal(stem('elections'), stem('election'));
  assert.equal(stem('running'), stem('run'));
  assert.equal(stem('studies'), stem('study'));
  assert.equal(stem('leaders'), stem('leader'));
  assert.equal(stem('replicated'), stem('replicate'));
  assert.notEqual(stem('bus'), stem('bu'));
  assert.deepEqual(wordsIn('Café — it’s “naïve”, 光'), ['cafe', 'it', 'naive', '光']);
});

const e = (key: string, text: string, day = '2026-12-01', more: Partial<Entry> = {}): Entry => ({ key, sort: 'line', at: at(day), text: [[text, 1]], ...more });
function some(): Finder {
  const f = new Finder();
  f.put(e('n:one', 'A leader is elected by a majority of votes', '2026-12-20'));
  f.put(e('n:two', 'Split votes: two candidates ask at once, so timeouts are random', '2026-12-21'));
  f.put(e('n:three', 'Candlelight makes one side of the face disappear', '2026-03-03'));
  f.put(e('t:blue', 'Harbour before the rain', '2026-03-05', { sort: 'picture', tint: ['#26474f', '#4d7fa6', '#c9d8d3'], site: 'museum.org' }));
  f.put(e('t:red', 'Poppies', '2026-03-06', { sort: 'picture', tint: ['#b3261e', '#3d5a2a'] }));
  return f;
}
const keys = (f: Finder, q: string): string[] => f.find(asked(q, () => null, T)).map((h) => h.key);

test('found by words, while they are being typed, and when they are mistyped', () => {
  const f = some();
  assert.deepEqual(keys(f, 'elect'), ['n:one']);
  assert.deepEqual(keys(f, 'elections'), [], 'elected is another word than election; no more is claimed');
  assert.equal(keys(f, 'vote')[0].slice(0, 2), 'n:');
  assert.deepEqual(keys(f, 'candl'), ['n:three']);
  assert.deepEqual(keys(f, 'harbuor'), ['t:blue']);
  assert.deepEqual(keys(f, 'timeouts random'), ['n:two']);
  assert.deepEqual(keys(f, '"two candidates ask"'), ['n:two']);
});

test('found by colour, kind, time and place', () => {
  const f = some();
  assert.deepEqual(keys(f, 'blue'), ['t:blue']);
  assert.deepEqual(keys(f, 'red pictures'), ['t:red']);
  assert.deepEqual(keys(f, 'last march'), ['t:red', 't:blue', 'n:three'], 'the latest first');
  assert.deepEqual(keys(f, 'museum.org'), ['t:blue']);
  assert.deepEqual(keys(f, 'pictures'), ['t:red', 't:blue']);
});

test('what was changed is found as it is now', () => {
  const f = some();
  f.put(e('n:one', 'nothing of the kind'));
  assert.deepEqual(keys(f, 'majority'), []);
  f.drop('n:two');
  assert.deepEqual(keys(f, 'timeouts'), []);
  for (let i = 0; i < 5000; i++) f.put(e('n:three', `version ${i} candle`));
  assert.deepEqual(keys(f, 'candle'), ['n:three']);
  assert.equal(f.size, 4);
});

test('what was kept before on the same thing comes back, and nothing else does', () => {
  const f = some();
  assert.equal(f.near('why do they pick random timeouts for votes?')[0].key, 'n:two');
  assert.deepEqual(f.near('buy milk and bread'), []);
  assert.deepEqual(f.near('the of and to'), []);
});

test('fast enough to be asked at every letter', () => {
  const f = new Finder(), pool = Array.from({ length: 4000 }, (_, i) => `word${(i * 7919) % 4000}`);
  let seed = 1;
  const pick = (): string => pool[(seed = (seed * 48271) % 2147483647) % (1 + (seed % pool.length))];
  // By the time the computer works on it, whatever else it is doing.
  let t = process.cpuUsage();
  const took = (): number => { const { user, system } = process.cpuUsage(t); return (user + system) / 1000; };
  for (let i = 0; i < 50_000; i++) f.put(e(`n:l${i}`, `${pick()} ${pick()} ${pick()} ${pick()} ${pick()} ${pick()} ${pick()} ${pick()}`));
  const filled = took();
  f.find(asked('word1'));
  t = process.cpuUsage();
  for (let i = 0; i < 50; i++) f.find(asked(`word${i} wor`));
  const each = took() / 50;
  t = process.cpuUsage();
  for (let i = 0; i < 50; i++) f.near(`${pick()} ${pick()} ${pick()} ${pick()} ${pick()}`);
  console.log(`# 50,000 lines: put in ${Math.round(filled)} ms; a search ${each.toFixed(1)} ms; what is near ${(took() / 50).toFixed(1)} ms`);
  assert.ok(each < 60);
});
