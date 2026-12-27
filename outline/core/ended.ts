// Whether a file is all there, by what it says itself. Most kinds have something that is written last, or say at their
// beginning how long they are. So one that is whole can be taken the moment it is seen, and one of which a part is still
// on its way is waited for, however long the pauses are. What says neither has to be left alone for a while.
import { open } from 'node:fs/promises';
import { extOf } from './files.ts';

type Part = (at: number, n: number) => Promise<Buffer>;
/** Longer than this, nobody writes a list or a note as JSON. */
const JSONS = 20 << 20;

/** True: its end is there. False: there is more of it to come. Null: its kind does not say. */
export async function ended(path: string, size: number): Promise<boolean | null> {
  const f = await open(path, 'r').catch(() => null);
  if (!f) return null;
  try {
    const part: Part = async (at, n) => { const b = Buffer.alloc(Math.max(0, Math.min(n, size - at))), { bytesRead } = await f.read(b, 0, b.length, at); return b.subarray(0, bytesRead); };
    const head = await part(0, 16), says = head.toString('latin1'), ends = (await part(Math.max(0, size - 1024), 1024)).toString('latin1'), ext = extOf(path);
    if (ext === 'json') { if (size > JSONS) return null; try { return typeof JSON.parse((await part(0, size)).toString('utf8').replace(/^\ufeff/, '')) === 'object' || null; } catch { return false; } }
    if (head.length < 16) return null;
    if (says.startsWith('\x89PNG')) return ends.endsWith('IEND\xaeB`\x82');
    // A photograph has a smaller one in it, with an end of its own; and some have something after their end.
    if (says.startsWith('\xff\xd8\xff')) return (ends.endsWith('\xff\xd9') && size - 2 > await drawnFrom(part)) || null;
    if (says.startsWith('GIF8')) return ends.endsWith('\0;') || null;
    // Of a sound that is being recorded the length is not known yet, or is said anew as it goes on.
    if (says.startsWith('RIFF')) { const all = head.readUInt32LE(4); return all && all < 0xffffffff && all + 8 > size ? false : says.slice(8, 12) === 'WEBP' || null; }
    if (says.slice(4, 8) === 'ftyp') return await boxed(part, size);
    if (says.startsWith('%PDF')) return /%%EOF\s*$/.test(ends) || (ends.includes('%%EOF') ? null : false);
    // Documents of an office and books are archives: the list of what is in one stands at its end.
    if (says.startsWith('PK\x03\x04')) { const b = await part(Math.max(0, size - 65_557), 65_557), i = b.lastIndexOf('PK\x05\x06', undefined, 'latin1'); return i >= 0 && b.length >= i + 22 && i + 22 + b.readUInt16LE(i + 20) === b.length; }
    if (/^(html?|xhtml|svg|webloc)$/.test(ext)) return /<\/(?:html|svg|plist)>\s*$/i.test(ends) || null;
    return null;
  } catch { return null; } finally { await f.close(); }
}

/** Where in a photograph the picture itself begins, after all that is said about it. */
async function drawnFrom(part: Part): Promise<number> {
  for (let at = 2; ;) {
    const b = await part(at, 4);
    if (b.length < 4 || b[0] !== 0xff) return Infinity;
    if (b[1] === 0xda) return at;
    at += b[1] === 0xff ? 1 : 2 + b.readUInt16BE(2);
  }
}
/** Films, and photographs as a phone takes them, are boxes one after the other, each with its length before it: one holds the pictures, another says what they are. */
async function boxed(part: Part, size: number): Promise<boolean | null> {
  let told = false, has = false;
  for (let at = 0, n = 0; at < size; n++) {
    const b = await part(at, 16);
    if (b.length < 8) return false;
    const kind = b.toString('latin1', 4, 8), said = b.readUInt32BE(0), long = said === 1 && b.length === 16 ? Number(b.readBigUInt64BE(8)) : said;
    // One that is written in pieces, as it comes, may have more of them; so may one whose last box goes on to the end.
    if (long < 8 || kind === 'moof' || n > 4000) return null;
    if (kind === 'moov' || kind === 'meta') told = true; else if (kind === 'mdat') has = true;
    at += long;
    if (at > size) return false;
  }
  return told && has;
}
