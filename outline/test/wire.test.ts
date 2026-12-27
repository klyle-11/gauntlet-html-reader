import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Wire, type Message, type Reply } from '../core/wire.ts';

const dirs: string[] = [];
const folder = (): string => { const d = mkdtempSync(join(tmpdir(), 'wire-')); dirs.push(d); return d; };
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const app = (dir: string, name: string, answer: (m: Message, from: string) => Reply | void | Promise<Reply | void> = () => {}): Wire => new Wire({ app: name, name, takes: ['put', 'open'] }, answer, dir);

test('apps find each other and answer, whichever started first', async () => {
  const dir = folder(), a = app(dir, 'outline', (m, from) => ({ got: m.text, from })), b = app(dir, 'player', (m) => Promise.resolve({ playing: m.url }));
  await a.start(); await b.start();
  await wait(5);
  assert.deepEqual([a.here(), b.here()], [['player'], ['outline']]);
  assert.partialDeepStrictEqual(await b.ask('outline', { do: 'put', text: 'one\ntwo — “three” 光' }), { got: 'one\ntwo — “three” 光', from: 'player' });
  assert.partialDeepStrictEqual(await a.ask('player', { do: 'play', url: 'x' }), { playing: 'x' });
  const long = 'x'.repeat(3_000_000);
  assert.equal((await b.ask('outline', { do: 'put', text: long })).got, long);
  a.close(); b.close();
});

test('what is in an answer is its own, whatever it is called', async () => {
  const dir = folder(), a = app(dir, 'outline', () => ({ on: 'd:2026-12-25', do: 'nothing', value: 1, what: 'x' })), b = app(dir, 'player', () => assert.fail('nothing was asked of it')), heard: unknown[] = [];
  await a.start(); await b.start(); await wait(5);
  b.follow('outline', 'd:2026-12-25', (v) => heard.push(v));
  assert.partialDeepStrictEqual(await b.ask('outline', { do: 'put' }, 500), { on: 'd:2026-12-25', value: 1, what: 'x' });
  assert.deepEqual(heard, []);
  a.close(); b.close();
});

test('what an app says is heard by those who follow it, also after it was closed and opened', async () => {
  const dir = folder(), a = app(dir, 'outline'), heard: unknown[] = [];
  await a.start();
  a.follow('player', 'now', (v) => heard.push(v));
  let b = app(dir, 'player');
  await b.start(); await wait(5);
  b.say('now', { t: 1 }); b.say('else', { t: 0 });
  await wait(5);
  b.close(); await wait(10);
  assert.deepEqual(a.here(), []);
  b = app(dir, 'player'); b.say('now', { t: 2 });
  await b.start(); await wait(10);
  assert.deepEqual(heard, [{ t: 1 }, { t: 2 }], 'the last thing said is told to one who comes later');
  a.close(); b.close();
});

test('a message for an app that is closed is waiting when it opens', async () => {
  const dir = folder(), got: Message[] = [];
  let a = app(dir, 'outline'); await a.start(); a.close();
  const b = app(dir, 'player'); await b.start();
  assert.deepEqual(await b.send('outline', { do: 'open', at: 'd:2026-12-25' }), { waiting: true });
  await assert.rejects(b.send('nobody', { do: 'open' }), /not on this computer/);
  await assert.rejects(b.ask('outline', { do: 'open' }), /not running/);
  appendFileSync(join(dir, 'outline.jsonl'), 'half a line {\n');
  a = app(dir, 'outline', (m) => { got.push(m); }); await a.start();
  assert.deepEqual(got, [{ do: 'open', at: 'd:2026-12-25' }]);
  assert.equal(existsSync(join(dir, 'outline.jsonl')), false);
  a.close(); b.close();
});

test('private to this person, one of each app, and errors come back as errors', async () => {
  const dir = folder(), a = app(dir, 'outline', () => { throw new Error('no such page'); });
  assert.equal(await a.start(), true);
  assert.equal(await app(dir, 'outline').start(), false, 'a second one does not take the first one’s place');
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.equal(statSync(join(dir, 'outline.sock')).mode & 0o777, 0o600);
  assert.equal(statSync(join(dir, 'outline.json')).mode & 0o777, 0o600);
  const b = app(dir, 'player'); await b.start();
  await assert.rejects(b.ask('outline', { do: 'open' }), /no such page/);
  const stranger = createConnection(join(dir, 'outline.sock'));
  stranger.write('{"i":"player","key":"guess"}\n{"do":"put","n":1}\n');
  await new Promise((r) => stranger.once('close', r));
  writeFileSync(join(dir, 'odd.json'), '{"app":"../x","takes":[]}');
  assert.deepEqual(a.known().map((c) => c.app).sort(), ['outline', 'player']);
  a.close(); b.close();
});

test('an app that stopped without closing is no obstacle', async () => {
  const dir = folder(), a = app(dir, 'outline'); await a.start();
  (a as unknown as { server: { close(): void } }).server.close();   // the socket's file goes with it on some systems; put one back
  writeFileSync(join(dir, 'outline.sock'), '');
  const again = app(dir, 'outline');
  assert.equal(await again.start(), true);
  again.close();
});
