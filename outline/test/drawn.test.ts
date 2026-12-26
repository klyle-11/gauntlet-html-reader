// Pictures that no window can draw: what the system has for them makes a copy that any can, once, and the file stays as it is.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import { api } from '../core/api.ts';
import { sizeOf } from '../core/files.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dir = mkdtempSync(join(tmpdir(), 'drawn-')), o = new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own'))), ask = api(o, dir, []), path = process.env.PATH;
after(() => { process.env.PATH = path; o.close(); rmSync(dir, { recursive: true, force: true }); });
const get = async (what: string): Promise<{ status: number; type: string; body: Buffer }> => { const r = await ask(new Request(`http://outline${what}`)); return { status: r.status, type: r.headers.get('content-type') ?? '', body: Buffer.from(await r.arrayBuffer()) }; };
const has = (name: string): boolean => { try { execFileSync(name, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };

/** A scan: so many dots of one colour, written out one after another. */
function tiff(w: number, h: number): Buffer {
  const tags: [number, number, number, number][] = [[256, 3, 1, w], [257, 3, 1, h], [258, 3, 3, 122], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 128], [277, 3, 1, 3], [278, 3, 1, h], [279, 4, 1, w * h * 3]], b = Buffer.alloc(128 + w * h * 3, 200);
  b.write('II*\0', 0, 'latin1'); b.writeUInt32LE(8, 4); b.writeUInt16LE(tags.length, 8);
  tags.forEach(([tag, type, n, v], i) => { const at = 10 + i * 12; b.writeUInt16LE(tag, at); b.writeUInt16LE(type, at + 2); b.writeUInt32LE(n, at + 4); b.writeUInt32LE(v, at + 8); });
  b.writeUInt32LE(0, 118); for (const k of [122, 124, 126]) b.writeUInt16LE(8, k);
  return b;
}

test('a scan is drawn by what the system has', { skip: process.platform === 'win32' || (process.platform !== 'darwin' && !has('ffmpeg')) }, async () => {
  const file = join(dir, 'scan.tiff'), data = tiff(60, 40);
  writeFileSync(file, data);
  const { thing } = await o.put({ file }), was = await get(`/thing/${thing}`), as = await get(`/thing/${thing}?drawn`);
  assert.deepEqual([was.type, was.body.equals(data)], ['image/tiff', true]);
  assert.equal(as.type, 'image/jpeg');
  assert.deepEqual(sizeOf(as.body), { w: 60, h: 40 });
});

test('a photograph from a phone is drawn once, whoever asks and however often; where nothing can, that is said', { skip: process.platform !== 'linux' }, async () => {
  const file = join(dir, 'IMG_2041.HEIC'), bin = join(dir, 'bin'), data = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(200, 7)]);
  writeFileSync(file, data); mkdirSync(bin); process.env.PATH = bin;
  const { thing } = await o.put({ file });
  assert.equal(o.store.things.get(thing)!.mime, 'image/heic');
  assert.equal((await get(`/thing/${thing}?drawn`)).status, 415);
  // Something that takes a while, and writes down that it was asked.
  writeFileSync(join(bin, 'heif-convert'), `#!${process.execPath}\nconst fs = require('node:fs'); fs.appendFileSync(${JSON.stringify(join(dir, 'asked'))}, 'x'); setTimeout(() => fs.writeFileSync(process.argv.at(-1), 'drawn from ' + fs.statSync(process.argv.at(-2)).size), 60);\n`);
  chmodSync(join(bin, 'heif-convert'), 0o755); process.env.PATH = [bin, path].join(delimiter);
  (o.taker as unknown as { drawing: Map<string, unknown> }).drawing.clear();
  const all = await Promise.all([1, 2, 3, 4].map(() => get(`/thing/${thing}?drawn`)));
  assert.deepEqual(all.map((x) => `${x.type}: ${x.body}`), Array(4).fill(`image/jpeg: drawn from ${data.length}`));
  assert.equal((await get(`/thing/${thing}?drawn`)).body.toString(), `drawn from ${data.length}`);
  assert.equal(readFileSync(join(dir, 'asked'), 'utf8'), 'x');
  assert.ok((await get(`/thing/${thing}`)).body.equals(data), 'the photograph itself is as it came');
  assert.deepEqual(readdirSync(o.taker.small).filter((n) => n.includes('.part')), []);
  assert.ok(existsSync(join(o.taker.small, `${thing}.jpg`)));
});
