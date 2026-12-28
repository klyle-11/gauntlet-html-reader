// Pictures that move, made here: what the tests in moving.test.ts and hand.mjs show and look into.
import { crc32 } from 'node:zlib';

const two = (n: number): number[] => [n & 255, n >> 8];
/** A GIF of flat colours, one after the other. `times`: how often it goes round, as it says itself; it says nothing of that when this is left out, which means once. */
export function gif(colours: string[], { wide = 48, tall = 32, wait = 12, times }: { wide?: number; tall?: number; wait?: number; times?: number } = {}): Buffer {
  const map = [...colours, '#000000', '#000000', '#000000', '#000000'].slice(0, 4).flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const flat = (n: number): number[] => {
    // Said in the plainest way there is: after every two points all is forgotten, so a code never grows longer than three bits.
    const codes = Array.from({ length: wide * tall }, (_, i) => (i % 2 ? [n] : [4, n])).flat(), bytes: number[] = [], out: number[] = [];
    let bits = 0, held = 0;
    for (const c of [...codes, 5]) { bits |= c << held; held += 3; while (held >= 8) { bytes.push(bits & 255); bits >>= 8; held -= 8; } }
    if (held) bytes.push(bits);
    for (let i = 0; i < bytes.length; i += 255) { const some = bytes.slice(i, i + 255); out.push(some.length, ...some); }
    return [2, ...out, 0];
  };
  return Buffer.from([...Buffer.from('GIF89a'), ...two(wide), ...two(tall), 0x81, 0, 0, ...map, ...(times === undefined ? [] : [0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, ...two(times), 0]),
    ...colours.flatMap((_, i) => [0x21, 0xf9, 4, 0, ...two(wait), 0, 0, 0x2c, 0, 0, 0, 0, ...two(wide), ...two(tall), 0, ...flat(i)]), 0x3b]);
}
/** What a PNG is made of, one part after the other. */
export function png(...parts: [string, number[]][]): Buffer {
  const long = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), ...parts.flatMap(([name, says]) => { const said = Buffer.from([...Buffer.from(name), ...says]); return [long(says.length), said, long(crc32(said))]; })]);
}
/** The same of a WebP. */
export function webp(...parts: [string, number[]][]): Buffer {
  const long = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, all = Buffer.concat([Buffer.from('WEBP'), ...parts.flatMap(([name, says]) => [Buffer.from(name), long(says.length), Buffer.from(says.length % 2 ? [...says, 0] : says)])]);
  return Buffer.concat([Buffer.from('RIFF'), long(all.length), all]);
}
