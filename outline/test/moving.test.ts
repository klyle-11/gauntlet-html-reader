// What moves: which pictures do, that they go on for ever, and how a film is given to a browser and to the app.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { crc32 } from 'node:zlib';
import { api } from '../core/api.ts';
import { serveFile } from '../core/files.ts';
import { Settings } from '../core/home.ts';
import { forEver, moves, onAndOn, START } from '../core/moving.ts';
import { Outline } from '../core/outline.ts';
import { gif, png, webp } from './moves.ts';

const dir = mkdtempSync(join(tmpdir(), 'moving-')), o = new Outline(join(dir, 'home'), new Settings(join(dir, 'own')), 'test'), handle = api(o, dir);
after(() => { o.close(); rmSync(dir, { recursive: true, force: true }); });
const RED = '#ff0000', BLUE = '#0000ff', at = (name: string, b: Buffer): string => { const path = join(dir, name); writeFileSync(path, b); return path; };
const bytes = async (r: Response): Promise<Buffer> => Buffer.from(await r.arrayBuffer());
/** Where a GIF says how often it goes round. */
const rounds = (b: Buffer): number | undefined => { const i = b.indexOf('NETSCAPE2.0'); return i < 0 ? undefined : b.readUInt16LE(i + 13); };

test('a GIF moves; a WebP, a PNG and an AVIF only when there is more than one picture in them', () => {
  assert.ok(moves(gif([RED, BLUE]), 'image/gif'));
  assert.ok(moves(webp(['VP8X', [2, 0, 0, 0, 1, 0, 0, 1, 0, 0]], ['ANIM', [0, 0, 0, 0, 1, 0]]), 'image/webp'));
  assert.ok(!moves(webp(['VP8X', [0x10, 0, 0, 0, 1, 0, 0, 1, 0, 0]], ['VP8 ', [1, 2, 3]]), 'image/webp'));
  assert.ok(!moves(webp(['VP8 ', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]]), 'image/webp'));
  assert.ok(moves(png(['IHDR', Array(13).fill(0)], ['acTL', [0, 0, 0, 2, 0, 0, 0, 1]], ['IDAT', [1]]), 'image/png'));
  assert.ok(!moves(png(['IHDR', Array(13).fill(0)], ['IDAT', [1]], ['acTL', [0, 0, 0, 2, 0, 0, 0, 1]]), 'image/png'));
  const avif = (kind: string): Buffer => Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from(`ftyp${kind}\0\0\0\0mif1`), Buffer.from('avis elsewhere')]);
  assert.ok(moves(avif('avis'), 'image/avif'));
  assert.ok(!moves(avif('avif'), 'image/avif'));
  assert.ok(!moves(Buffer.from('\xff\xd8\xff', 'latin1'), 'image/jpeg'));
});

test('one that was made to stop goes round for ever, and all else in it is as it was', () => {
  const once = gif([RED, BLUE]), thrice = gif([RED, BLUE], { times: 3 }), always = gif([RED, BLUE], { times: 0 });
  const on = forEver(once, 'image/gif')!;
  assert.equal(rounds(on), 0);
  assert.equal(on.length, once.length + 19);
  assert.deepEqual(Buffer.concat([on.subarray(0, 25), on.subarray(25 + 19)]), once);
  const more = forEver(thrice, 'image/gif')!;
  assert.deepEqual(more, always);
  assert.equal(forEver(always, 'image/gif'), null);
  const web = (n: number): Buffer => webp(['VP8X', [2, 0, 0, 0, 1, 0, 0, 1, 0, 0]], ['ANIM', [0, 0, 0, 0, n, 0]], ['ANMF', [1, 2, 3]]);
  assert.deepEqual(forEver(web(1), 'image/webp'), web(0));
  assert.equal(forEver(web(0), 'image/webp'), null);
  const moving = (n: number): Buffer => png(['IHDR', Array(13).fill(0)], ['acTL', [0, 0, 0, 2, 0, 0, 0, n]], ['IDAT', [1, 2]]);
  assert.deepEqual(forEver(moving(4), 'image/png'), moving(0));   // with the sum that goes with it
  assert.equal(forEver(png(['IHDR', Array(13).fill(0)], ['IDAT', [1]]), 'image/png'), null);
  assert.equal(crc32('acTL\0\0\0\x02\0\0\0\0'), forEver(moving(4), 'image/png')!.readUInt32BE(8 + 25 + 8 + 8));
  // What is cut short, or is something else than it says, is left alone.
  for (const mime of ['image/gif', 'image/webp', 'image/png', 'image/avif']) for (let n = 0; n < 60; n++) for (const b of [once, web(1), moving(4)]) forEver(b.subarray(0, n), mime);
});

test('a picture is given as one that goes on, whole and in pieces, also a long one; the file is not touched', async () => {
  const long = gif(Array.from({ length: 60 }, (_, i) => (i % 2 ? RED : BLUE)).slice(0, 4), { wide: 300, tall: 260 });
  assert.ok(long.length > START * 2, String(long.length));
  for (const [name, b] of [['short.gif', gif([RED, BLUE])], ['long.gif', long], ['three.gif', gif([RED, BLUE], { times: 3 })]] as const) {
    const path = at(name, b), r = await serveFile(path, 'image/gif', new Request('http://localhost/x')), got = await bytes(r);
    assert.equal(rounds(got), 0, name);
    assert.equal(Number(r.headers.get('content-length')), got.length);
    assert.deepEqual(got.subarray(-1000), b.subarray(-1000));
    assert.deepEqual(readFileSync(path), b);
    assert.equal((await serveFile(path, 'image/gif', new Request('http://localhost/x', { headers: { 'if-none-match': r.headers.get('etag')! } }))).status, 304);
    // From the web it comes in pieces of any size.
    for (const size of b.length > START ? [700, 1 << 20] : [1, 700]) { const { all, more } = await onAndOn((async function* () { for (let i = 0; i < b.length; i += size) yield b.subarray(i, i + size); })(), 'image/gif'), out: Buffer[] = []; for await (const x of all) out.push(x); assert.deepEqual(Buffer.concat(out), got); assert.equal(more, got.length - b.length); }
  }
});

test('a film is given to a browser piece by piece, none of which it keeps; to the app itself all it asks for', async () => {
  const film = Buffer.from(Array.from({ length: 2_500_000 }, (_, i) => i % 251)), path = at('film.mp4', film), ask = (address: string, range: string): Promise<Response> => serveFile(path, 'video/mp4', new Request(address, { headers: { range } }));
  let r = await ask('http://127.0.0.1:1/thing/x', 'bytes=0-');
  assert.deepEqual([r.status, r.headers.get('content-range'), r.headers.get('cache-control')], [206, 'bytes 0-1048575/2500000', 'no-store']);
  assert.deepEqual(await bytes(r), film.subarray(0, 1 << 20));
  r = await ask('http://127.0.0.1:1/thing/x', 'bytes=2097152-');
  assert.deepEqual([r.headers.get('content-range'), await bytes(r)], ['bytes 2097152-2499999/2500000', film.subarray(2 << 20)]);
  r = await ask('http://127.0.0.1:1/thing/x', 'bytes=10-2000000');
  assert.equal((await bytes(r)).length, 1_999_991);
  // A window that reads it at an address of the app's own takes the end of what it is given for the end of the film.
  r = await ask('outline://app/thing/x', 'bytes=1048576-');
  assert.deepEqual([r.headers.get('content-range'), await bytes(r)], ['bytes 1048576-2499999/2500000', film.subarray(1 << 20)]);
});

test('small, one that moves is given as it is, and as its small copy when all is to stand still', async () => {
  const moving = gif([RED, BLUE], { times: 0 }), still = png(['IHDR', Array(13).fill(0)], ['IDAT', [1, 2, 3]]), copy = Buffer.from('a small copy');
  const id = async (name: string, b: Buffer): Promise<string> => (await o.put({ to: 'Moving', file: at(name, b) })).thing!, ask = async (path: string, body?: Buffer): Promise<Buffer> => bytes(await handle(new Request(`http://localhost${path}`, body ? { method: 'POST', body: new Uint8Array(body) } : {})));
  const [a, b] = [await id('moving.gif', moving), await id('still.png', still)];
  for (const x of [a, b]) await ask(`/small/${x}`, copy);
  assert.deepEqual(await ask(`/small/${a}?1`), moving);
  assert.deepEqual(await ask(`/small/${a}?1&still`), copy);
  assert.deepEqual(await ask(`/thing/${a}`), moving);
  assert.deepEqual(await ask(`/thing/${a}?still`), copy);
  assert.deepEqual(await ask(`/small/${b}?1`), copy);
  assert.deepEqual(await ask(`/thing/${b}?still`), still);
});

test('a page that leaves as one file takes along what moves, and is still when it is to be printed', async () => {
  const film = at('small.webm', Buffer.from('\x1a\x45\xdf\xa3 not much of a film, but one', 'latin1')), { page } = await o.put({ to: 'Leaves', file: film });
  await o.put({ to: page, file: at('once.gif', gif([RED, BLUE])) });
  const leaves = async (print: boolean): Promise<string> => { const { url } = await (await handle(new Request('http://localhost/api/out', { method: 'POST', body: JSON.stringify({ as: 'html', page, print }) }))).json() as { url: string }, r = await handle(new Request(`http://localhost${url}`)); assert.match(r.headers.get('content-security-policy')!, /default-src 'none'.*media-src data:/); return r.text(); };
  const out = await leaves(false), on = /src="data:image\/gif;base64,([^"]+)"/.exec(out)!;
  assert.match(out, /<video autoplay muted loop playsinline controls src="data:video\/webm;base64,/);
  assert.equal(rounds(Buffer.from(on[1], 'base64')), 0);
  assert.doesNotMatch(await leaves(true), /<video/);
});
