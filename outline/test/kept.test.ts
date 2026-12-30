// "Keep a copy" of what came from the web: whether Outline has its own, how much of it has come, and fetching it when asked.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { after, test } from 'node:test';
import type { Ask, Got } from '../core/get.ts';
import { Store } from '../core/store.ts';
import { Taker } from '../core/take.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const dirs: string[] = [], stores: Store[] = [];
after(() => { for (const s of stores) s.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const until = async (is: () => boolean, why: string): Promise<void> => { for (let i = 0; i < 300 && !is(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(is(), why); };
/** A site that sends a picture in two parts, the second when it is let go; and nothing at /gone. Asked as the app asks: no request leaves this computer. */
const fresh = (): { s: Store; t: Taker; web: { at: string; go: () => void; asked: string[] } } => {
  const dir = mkdtempSync(join(tmpdir(), 'outline-')), s = new Store(dir, 'test-1'), t = new Taker(s); dirs.push(dir); stores.push(s);
  let go = (): void => {}; const held = new Promise<void>((r) => { go = r; }), asked: string[] = [];
  t.pause = 1;
  t.get = async (address: string, a: Ask = {}): Promise<Got> => {
    asked.push(`${a.method ?? 'GET'} ${new URL(address).pathname}`);
    const body = new PassThrough(), gone = address.endsWith('/gone');
    if (gone || a.method === 'HEAD') body.end(); else { body.write(PNG.subarray(0, 30)); void held.then(() => body.end(PNG.subarray(30))); }
    return { url: address, status: gone ? 404 : 200, type: gone ? '' : 'image/png', size: gone ? 0 : PNG.length, headers: {}, body, stop: () => body.destroy() };
  };
  return { s, t, web: { at: 'https://pictures.example', go, asked } };
};

test('a picture that is only on the web is fetched when asked, says how much has come, and is then kept', async () => {
  const { s, t, web } = fresh();
  s.change([['thing', 'pic00001', { kind: 'picture', title: 'A picture', src: `${web.at}/a.png`, url: `${web.at}/page`, mime: 'image/png', made: 1 }]]);
  const now = (): ReturnType<Taker['kept']> => t.kept(s.things.get('pic00001')!);
  assert.deepEqual({ ...now() }, { kept: false, can: true, busy: false, got: 0, of: 0, why: '' });
  t.keep(s.things.get('pic00001')!);
  assert.equal(now().busy, true, 'at once');
  await until(() => now().got > 0, 'part of it has come');
  assert.deepEqual([now().kept, now().busy, now().of], [false, true, PNG.length]); assert.ok(now().got < PNG.length);
  // Asked again while it comes: nothing more is asked of the site.
  const n = web.asked.length; t.keep(s.things.get('pic00001')!); assert.equal(web.asked.length, n);
  web.go();
  await until(() => now().kept, 'it is here');
  const it = s.things.get('pic00001')!;
  assert.ok(it.file && existsSync(join(s.dir, it.file)), 'its file is in the folder'); assert.deepEqual({ ...now() }, { kept: true, can: false, busy: false, got: 0, of: 0, why: '' }); assert.equal(t.failed('pic00001'), false);
  // Kept already: asking is nothing.
  const m = web.asked.length; t.keep(it); await new Promise((r) => setTimeout(r, 60)); assert.equal(web.asked.length, m);
});

test('what the site no longer has is said to have failed, and can be asked for again; what has no address, a YouTube film and words are never fetched', async () => {
  const { s, t, web } = fresh();
  s.change([
    ['thing', 'lost0001', { kind: 'picture', title: 'Lost', src: `${web.at}/gone`, mime: 'image/png', made: 1 }],
    ['thing', 'tube0001', { kind: 'film', title: 'A film', url: 'https://www.youtube.com/watch?v=abcdefghijk', made: 1 }],
    ['thing', 'mine0001', { kind: 'picture', title: 'Mine', made: 1 }],
    ['thing', 'word0001', { kind: 'piece', title: 'Words', words: 'some words', url: `${web.at}/page`, made: 1 }],
  ]);
  const of = (id: string): ReturnType<Taker['kept']> => t.kept(s.things.get(id)!);
  t.keep(s.things.get('lost0001')!);
  await until(() => !of('lost0001').busy, 'it has been tried');
  assert.deepEqual([of('lost0001').kept, of('lost0001').can, t.failed('lost0001')], [false, true, true]);
  assert.deepEqual([of('tube0001').can, of('tube0001').why], [false, 'YouTube films are played in the browser and not kept.']);
  assert.deepEqual([of('mine0001').can, of('mine0001').why], [false, 'It has no address to fetch it from.']);
  assert.deepEqual([of('word0001').kept, of('word0001').can], [true, false], 'words that were taken are here as they are');
  const n = web.asked.length; for (const id of ['tube0001', 'mine0001', 'word0001']) t.keep(s.things.get(id)!); await new Promise((r) => setTimeout(r, 60)); assert.equal(web.asked.length, n, 'nothing is asked of any site for them');
});
