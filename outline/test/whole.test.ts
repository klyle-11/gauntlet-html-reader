// A film from the web: one that broke off on its way is not kept as if it were all of it, one that could not be had is asked
// for again, and what is passed on from its site is the part that was asked for or nothing.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import { api, remote } from '../core/api.ts';
import { cutShort, startOf, totalOf } from '../core/files.ts';
import type { Ask, Got } from '../core/get.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dir = mkdtempSync(join(tmpdir(), 'whole-')), o = new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own'))), ask = api(o, dir, []);
after(() => { o.close(); rmSync(dir, { recursive: true, force: true }); });

/** A site that has one film of so many bytes, and gives so many of them; `says`: whether it says how long what it gives is. */
const film = (all: number): Buffer => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42\0\0\0\0mp42isom'), Buffer.from(Array.from({ length: all - 24 }, (_, i) => i % 251))]);
let site = { all: 1000, gives: 1000, says: true, parts: true, asked: [] as string[] };
const web = async (address: string, a: Ask = {}): Promise<Got> => {
  site.asked.push(a.range ?? 'all');
  const data = film(site.all), from = startOf(a.range ?? ''), to = /^bytes=\d+-(\d+)$/.exec(a.range ?? '')?.[1], part = a.range && site.parts;
  const body = part ? data.subarray(from, to ? Number(to) + 1 : undefined) : data.subarray(0, site.gives);
  return { url: address, status: part ? 206 : 200, type: 'video/mp4', size: part ? body.length : site.says ? site.all : 0, headers: part ? { 'content-range': `bytes ${from}-${from + body.length - 1}/${site.all}` } : {}, body: Readable.from([body], { objectMode: false }), stop: () => {} };
};
o.taker.get = web; o.taker.pause = 1;
const failed: string[] = [];
o.taker.onFail = (_, why) => failed.push(why);
const until = async (is: () => boolean, what: string): Promise<void> => { for (let n = 0; n < 400; n++) { if (is()) return; await new Promise((r) => { setTimeout(r, 10); }); } assert.fail(`never: ${what}`); };
const thing = (id: string) => o.store.things.get(id)!;
const again = (id: string): void => { (o.taker as unknown as { tried: Map<string, number> }).tried.delete(id); };

test('how many bytes came is measured against how many there are', () => {
  assert.deepEqual([cutShort(1000, 100), cutShort(1000, 1000), cutShort(0, 100), cutShort(100, 1000)], [true, false, false, true]);
  assert.deepEqual([startOf('bytes=300-'), startOf('bytes=300-400'), startOf('bytes=-500'), startOf('')], [300, 300, 0, 0]);
  assert.deepEqual([totalOf('bytes 0-0/1000'), totalOf('bytes 0-0/*'), totalOf(undefined)], [1000, 0, 0]);
});

test('a film that broke off is not kept; asked for later it is fetched again, and kept when all of it came', async () => {
  site = { all: 1000, gives: 100, says: true, parts: true, asked: [] };
  const id = o.taker.url('https://films.example/broke.mp4');
  await until(() => failed.length === 1, 'it was given up for now');
  assert.deepEqual([failed[0], thing(id).file, site.asked], ['short', '', ['all', 'all', 'all']]);
  assert.equal(existsSync(join(o.taker.small, `${id}.part`)), false);
  // Within the minute it is not asked for at every press.
  o.taker.want(thing(id)); await new Promise((r) => { setTimeout(r, 30); });
  assert.equal(site.asked.length, 3);
  site.gives = 1000; again(id);
  o.taker.want(thing(id)); o.taker.want(thing(id));
  await until(() => !!thing(id).file, 'it is kept');
  assert.deepEqual([site.asked.length, statSync(join(o.taker.dir, thing(id).file)).size, thing(id).bytes], [4, 1000, 1000]);
});

test('one whose site did not say how long it is, is measured by asking for one byte of it', async () => {
  site = { all: 1000, gives: 100, says: false, parts: true, asked: [] }; failed.length = 0;
  const id = o.taker.url('https://films.example/unsaid.mp4');
  await until(() => failed.length === 1, 'it was given up for now');
  assert.deepEqual([failed[0], thing(id).file, site.asked.slice(0, 2)], ['short', '', ['all', 'bytes=0-0']]);
  // Where that is not answered either, nothing is known, and what came is kept.
  site = { all: 100, gives: 100, says: false, parts: false, asked: [] };
  const other = o.taker.url('https://films.example/unknown.mp4');
  await until(() => !!thing(other).file, 'it is kept');
});

test('a copy that is shorter than the film where it is from is fetched again, and the short one goes', async () => {
  site = { all: 400, gives: 400, says: true, parts: true, asked: [] }; failed.length = 0;
  const id = o.taker.url('https://films.example/short.mp4');
  await until(() => !!thing(id).file, 'it is kept');
  const was = join(o.taker.dir, thing(id).file);
  await new Promise((r) => { setTimeout(r, 40); });
  // It was only the beginning: its site has more.
  site = { all: 1000, gives: 1000, says: true, parts: true, asked: [] };
  assert.equal(await o.taker.recheck(thing(id)), true);
  await until(() => thing(id).bytes === 1000, 'all of it is kept');
  await until(() => !existsSync(was), 'the short one is gone');
  assert.deepEqual([failed, statSync(join(o.taker.dir, thing(id).file)).size], [['short'], 1000]);
  again(id);
  assert.equal(await o.taker.recheck(thing(id)), false, 'what is all of it stays');
});

test('a film is passed on from its site also when it is kept here, when that is asked for', async () => {
  site = { all: 300, gives: 300, says: true, parts: true, asked: [] };
  const id = o.taker.url('https://films.example/both.mp4');
  await until(() => !!thing(id).file, 'it is kept');
  site = { all: 500, gives: 500, says: true, parts: true, asked: [] };
  const own = await ask(new Request(`http://outline/thing/${id}`)), far = await ask(new Request(`http://outline/thing/${id}?src`));
  assert.deepEqual([(await own.arrayBuffer()).byteLength, (await far.arrayBuffer()).byteLength, site.asked], [300, 500, ['all']]);
});

test('what is passed on is the part that was asked for, or nothing', async () => {
  const part = (range: string): Request => new Request('outline://app/thing/x', { headers: { range } });
  site = { all: 1000, gives: 1000, says: true, parts: true, asked: [] };
  const right = await remote('https://films.example/a.mp4', part('bytes=300-'), web);
  assert.deepEqual([right.status, right.headers.get('content-range'), Buffer.from(await right.arrayBuffer()).equals(film(1000).subarray(300))], [206, 'bytes 300-999/1000', true]);
  // A site that gives all of it whatever is asked: the beginning is let pass.
  site.parts = false;
  const all = await remote('https://films.example/a.mp4', part('bytes=300-'), web);
  assert.deepEqual([all.status, all.headers.get('content-range'), all.headers.get('content-length'), Buffer.from(await all.arrayBuffer()).equals(film(1000).subarray(300))], [206, 'bytes 300-999/1000', '700', true]);
  site.says = false;
  assert.equal((await remote('https://films.example/a.mp4', part('bytes=300-'), web)).status, 502);
  // Or another part than was asked for.
  const other: typeof web = async (address, a) => ({ ...await web(address, { ...a, range: 'bytes=0-' }), status: 206, headers: { 'content-range': 'bytes 0-999/1000' } });
  assert.equal((await remote('https://films.example/a.mp4', part('bytes=300-'), other)).status, 502);
  const first = await remote('https://films.example/a.mp4', part('bytes=0-'), other);
  assert.equal(first.status, 206); await first.arrayBuffer();
});
