// Pictures that move: a GIF, and a WebP, PNG or AVIF with more than one picture in it. A small copy of one would stand still,
// so wherever it is shown it is shown as it is. And one that was made to stop after a round goes on, round and round.
import { crc32 } from 'node:zlib';

/** So much of a file says all of this. */
export const START = 64 << 10;
const FOR_EVER = Buffer.from('\x21\xff\x0bNETSCAPE2.0\x03\x01\0\0\0', 'latin1');

/** The parts a WebP or a PNG is made of, one after the other: what each is called, and where what it says begins and ends. */
function* parts(b: Buffer): Generator<[string, number, number]> {
  const web = b.toString('latin1', 0, 4) === 'RIFF';
  for (let i = web ? 12 : 8; i + 8 <= b.length;) {
    const name = b.toString('latin1', web ? i : i + 4, web ? i + 4 : i + 8), long = web ? b.readUInt32LE(i + 4) : b.readUInt32BE(i), from = i + 8;
    yield [name, from, from + long];
    i = from + long + (web ? long % 2 : 4);
  }
}
/** Whether a picture that begins like this moves. */
export function moves(b: Buffer, mime: string): boolean {
  if (mime === 'image/gif') return true;
  if (mime === 'image/webp') return b.toString('latin1', 12, 16) === 'VP8X' && !!(b[20] & 2);
  if (mime === 'image/avif') return b.length > 16 && b.toString('latin1', 8, Math.min(b.length, b.readUInt32BE(0))).includes('avis');
  if (mime === 'image/png') for (const [name] of parts(b)) { if (name === 'acTL') return true; if (name === 'IDAT') break; }
  return false;
}
/** What comes in pieces, for ever: so much of it is waited for as says how often it goes round. `more`: how much longer it is than it was. */
export async function onAndOn(from: AsyncIterable<Buffer>, mime: string): Promise<{ all: AsyncGenerator<Buffer>; more: number }> {
  const it = from[Symbol.asyncIterator](), had: Buffer[] = [];
  for (let n = 0, next; n < START && !(next = await it.next()).done; n += next.value.length) had.push(next.value);
  const begins = Buffer.concat(had), on = forEver(begins, mime) ?? begins;
  return { more: on.length - begins.length, all: (async function* () { yield on; for (let next; !(next = await it.next()).done;) yield next.value; })() };
}
/** The beginning of a picture that would stop, for it to go on for ever; null when there is nothing to change in it. */
export function forEver(b: Buffer, mime: string): Buffer | null {
  if (mime === 'image/gif') {
    if (b.length < 13) return null;
    const first = 13 + (b[10] & 0x80 ? 3 << ((b[10] & 7) + 1) : 0);
    // How often it goes round is said before its first picture, or is not said at all: then it is once.
    for (let i = first; b[i] === 0x21 && i + 19 <= b.length;) {
      if (b[i + 1] === 0xff && /^(NETSCAPE2|ANIMEXTS1)\.0$/.test(b.toString('latin1', i + 3, i + 14)) && b[i + 15] === 1) return b.readUInt16LE(i + 16) ? Buffer.concat([b.subarray(0, i + 16), Buffer.alloc(2), b.subarray(i + 18)]) : null;
      i += 2;
      while (b[i]) i += b[i] + 1;
      i++;
    }
    return first <= b.length ? Buffer.concat([b.subarray(0, first), FOR_EVER, b.subarray(first)]) : null;
  }
  if (!moves(b, mime)) return null;
  for (const [name, at, end] of mime === 'image/avif' ? [] : parts(b)) {
    if (name !== (mime === 'image/webp' ? 'ANIM' : 'acTL') || end + 4 > b.length) continue;
    const often = at + 4, size = mime === 'image/webp' ? 2 : 4;
    if (!b.readUIntLE(often, size)) return null;
    const out = Buffer.from(b);
    out.fill(0, often, often + size);
    if (size === 4) out.writeUInt32BE(crc32(out.subarray(at - 4, end)), end);
    return out;
  }
  return null;
}
