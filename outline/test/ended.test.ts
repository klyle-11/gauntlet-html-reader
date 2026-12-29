// Whether a file is all there, by what it says itself: no beginning of one may pass for the whole, and none that is whole
// may be waited for in vain.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ended } from '../core/ended.ts';

const dir = mkdtempSync(join(tmpdir(), 'ended-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const u32 = (n: number, little = false): Buffer => { const b = Buffer.alloc(4); if (little) b.writeUInt32LE(n); else b.writeUInt32BE(n); return b; }, u16 = (n: number): Buffer => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const fill = (n: number): Buffer => Buffer.from(Array.from({ length: n }, (_, i) => (i * 73 + 11) % 251)), box = (kind: string, ...what: Buffer[]): Buffer => { const all = Buffer.concat(what); return Buffer.concat([u32(all.length + 8), Buffer.from(kind, 'latin1'), all]); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const part = (mark: number, what: Buffer): Buffer => Buffer.concat([Buffer.from([0xff, mark]), u16(what.length + 2), what]), small = Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xdb, fill(20)), part(0xda, fill(6)), fill(30), Buffer.from([0xff, 0xd9])]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), small])), part(0xdb, fill(64)), part(0xda, fill(10)), fill(200).map((x) => (x === 0xff ? 0 : x)), Buffer.from([0xff, 0xd9])]);
const zip = (note: string): Buffer => Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), fill(60), Buffer.from('PK\x01\x02', 'latin1'), fill(40), Buffer.from('PK\x05\x06', 'latin1'), Buffer.alloc(16), Buffer.from([note.length, 0]), Buffer.from(note)]);
const FILM = Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0isom')), box('free'), box('mdat', fill(120)), box('moov', fill(80))]), riff = (kind: string, n = 90): Buffer => Buffer.concat([Buffer.from('RIFF'), u32(n + 4, true), Buffer.from(kind), fill(n)]);
/** What is said of each of its beginnings, by how long that is; and of all of it, at the end. */
const of = async (name: string, all: Buffer): Promise<(boolean | null)[]> => { const at = join(dir, name), out: (boolean | null)[] = []; writeFileSync(at, all); out[all.length] = await ended(at, all.length); for (let n = all.length - 1; n > 0; n--) { truncateSync(at, n); out[n] = await ended(at, n); } return out; };

test('one that is whole says so, and no beginning of it does', async () => {
  for (const [name, all] of Object.entries({
    'a.png': PNG, 'a.jpg': JPEG, 'a.gif': Buffer.concat([Buffer.from('GIF89a'), fill(50).map((x) => x || 1), Buffer.from('\0;')]), 'a.webp': riff('WEBP'), 'a.mp4': FILM, 'a.heic': Buffer.concat([box('ftyp', Buffer.from('heic\0\0\0\0mif1')), box('meta', fill(40)), box('mdat', fill(70))]),
    'long.mov': Buffer.concat([box('ftyp', Buffer.from('qt  \0\0\0\0qt  ')), Buffer.concat([u32(1), Buffer.from('mdat'), u32(0), u32(16 + 50), fill(50)]), box('moov', fill(30))]),
    'a.pdf': Buffer.from(`%PDF-1.7\n${'1 0 obj\n'.repeat(12)}startxref\n9\n%%EOF\n`), 'a.docx': zip(''), 'a.zip': zip('a note at its end'), 'a.json': Buffer.from('{"do":"put","text":"{\\"a\\":1}"}\n'), 'a.html': Buffer.from('<!doctype html><html><p>some words</p></html>\n'), 'a.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9"/></svg>'), 'a.webloc': Buffer.from('<plist version="1.0"><dict><key>URL</key><string>https://example.org/</string></dict></plist>'),
  })) {
    const said = await of(name, all), space = /\.(json|html|pdf)$/.test(name) ? 1 : 0;
    assert.equal(said[all.length], true, name);
    // Only the last line break may be missing.
    assert.deepEqual(said.flatMap((x, n) => (x === true && n < all.length - space ? [n] : [])), [], name);
  }
});

test('one that says how long it is, or what comes last, is known not to be whole', async () => {
  for (const [name, all] of [['b.png', PNG], ['b.webp', riff('WEBP')], ['b.wav', riff('WAVE')], ['b.mp4', FILM], ['b.pdf', Buffer.from('%PDF-1.7\n1 0 obj\nstartxref\n9\n%%EOF')], ['b.zip', zip('')], ['b.json', Buffer.from('{"text":"some words"}')]] as [string, Buffer][]) {
    const said = await of(name, all);
    for (let n = 16; n < all.length - 1; n++) assert.equal(said[n], false, `${name}, ${n} of ${all.length}`);
  }
});

test('of the others nothing is said: not of a sound that is still recorded, nor of a film that comes in pieces', async () => {
  const last = async (name: string, all: Buffer): Promise<boolean | null> => (await of(name, all)).at(-1)!;
  assert.equal(await last('c.wav', riff('WAVE')), null);
  assert.equal(await last('c.mp4', Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0isom')), box('moov', fill(20)), box('moof', fill(20)), box('mdat', fill(20))])), null);
  assert.equal(await last('c.jpg', Buffer.concat([JPEG, Buffer.from('something of the camera’s')])), null);
  assert.equal(await last('c.txt', Buffer.from('words that may go on')), null);
  assert.equal(await last('c.json', Buffer.from('12345')), null, 'a number may have more digits');
  assert.equal(await ended(join(dir, 'nothing'), 10), null);
});
