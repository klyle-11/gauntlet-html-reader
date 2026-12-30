// Files: keeping one without moving its bytes, telling what it is, serving any part of it.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { copyFile, link, mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { forEver, START } from './moving.ts';
import { newId } from './bits.ts';
import type { ThingKind } from './model.ts';

/**
 * Our own copy of a file. The disk is asked for a clone, which takes no time and no room however big the file is. Where
 * disks can't, a big file gets a second name (it stays when the first is thrown away) and a small one is copied. It is made
 * beside its place and put there whole: what another program put there meanwhile stays, and then it is false. `move`: the
 * file was made for us, and only gets another name.
 */
export async function keep(from: string, to: string, move = false): Promise<boolean> {
  await mkdir(dirname(to), { recursive: true });
  const part = join(dirname(to), `.${newId()}.part`);
  try {
    if (move) try { return await seat(from, to); } catch { /* another disk */ }
    try { await copyFile(from, part, constants.COPYFILE_FICLONE_FORCE); } catch {
      await unlink(part).catch(() => {});
      if ((await stat(from)).size <= 8 << 20 || !await link(from, part).then(() => true, () => false)) await copyFile(from, part);
    }
    return await seat(part, to);
  } finally { await unlink(part).catch(() => {}); }
}
/** Given a name, unless something is called that already. */
async function seat(from: string, to: string): Promise<boolean> {
  try { await link(from, to); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST' || await stat(to).catch(() => null)) return false;
    await rename(from, to);      // a disk on which a file has one name only
    return true;
  }
  await unlink(from);
  return true;
}

// what a file is ---------------------------------------------------------------------------------------------------

const TYPES: Record<string, [ThingKind, string]> = {
  jpg: ['picture', 'image/jpeg'], jpeg: ['picture', 'image/jpeg'], png: ['picture', 'image/png'], gif: ['picture', 'image/gif'], webp: ['picture', 'image/webp'], avif: ['picture', 'image/avif'], svg: ['picture', 'image/svg+xml'],
  heic: ['picture', 'image/heic'], heif: ['picture', 'image/heic'], tif: ['picture', 'image/tiff'], tiff: ['picture', 'image/tiff'], bmp: ['picture', 'image/bmp'], ico: ['picture', 'image/x-icon'],
  mp4: ['film', 'video/mp4'], m4v: ['film', 'video/mp4'], mov: ['film', 'video/quicktime'], webm: ['film', 'video/webm'], mkv: ['film', 'video/x-matroska'], ogv: ['film', 'video/ogg'],
  mp3: ['sound', 'audio/mpeg'], m4a: ['sound', 'audio/mp4'], aac: ['sound', 'audio/aac'], wav: ['sound', 'audio/wav'], ogg: ['sound', 'audio/ogg'], oga: ['sound', 'audio/ogg'], opus: ['sound', 'audio/ogg'], flac: ['sound', 'audio/flac'], weba: ['sound', 'audio/webm'], aiff: ['sound', 'audio/aiff'], aif: ['sound', 'audio/aiff'],
  pdf: ['pdf', 'application/pdf'], md: ['doc', 'text/markdown'], markdown: ['doc', 'text/markdown'], txt: ['doc', 'text/plain'], html: ['doc', 'text/html'], htm: ['doc', 'text/html'], rtf: ['doc', 'text/rtf'],
};
const BY_MIME = new Map(Object.entries(TYPES).reverse().map(([ext, [, mime]]) => [mime, ext]));
export const extOf = (name: string): string => extname(name.replace(/[?#].*$/, '')).slice(1).toLowerCase();

/** What a file is, from its first bytes, then from what it was said to be, then from its name. */
export function sniff(head: Buffer, name = '', mime = ''): { kind: ThingKind; mime: string; ext: string } {
  const text = head.toString('latin1', 0, 64), brand = text.slice(4, 8) === 'ftyp' ? text.slice(8, 12) : '';
  let ext = '';
  if (text.startsWith('\xff\xd8\xff')) ext = 'jpg';
  else if (text.startsWith('\x89PNG')) ext = 'png';
  else if (/^GIF8[79]a/.test(text)) ext = 'gif';
  else if (/^RIFF....WEBP/s.test(text)) ext = 'webp';
  else if (/^RIFF....WAVE/s.test(text)) ext = 'wav';
  else if (/^FORM....AIF/s.test(text)) ext = 'aiff';
  else if (/^avi[fs]/.test(brand)) ext = 'avif';
  else if (/^(hei|hev|mif1)/.test(brand)) ext = 'heic';
  else if (/^M4[AB]/.test(brand)) ext = 'm4a';
  else if (/^qt/.test(brand)) ext = 'mov';
  else if (brand) ext = 'mp4';
  else if (text.startsWith('\x1a\x45\xdf\xa3')) ext = head.includes('matroska') ? 'mkv' : /^audio/.test(mime) ? 'weba' : 'webm';
  else if (text.startsWith('ID3') || /^\xff[\xfb\xf3\xf2]/.test(text)) ext = 'mp3';
  else if (text.startsWith('fLaC')) ext = 'flac';
  else if (text.startsWith('OggS')) ext = extOf(name) === 'ogv' ? 'ogv' : 'ogg';
  else if (text.startsWith('%PDF')) ext = 'pdf';
  else if (text.startsWith('{\\rtf')) ext = 'rtf';
  else if (/^(II\*\0|MM\0\*)/.test(text)) ext = 'tif';
  const bare = mime.split(';')[0].trim().toLowerCase(), named = extOf(name);
  if (!ext) {
    // Not one of those: its name or type may only say it is words, or a drawing in words.
    const lines = head.toString('utf8', 0, Math.min(head.length, 2000)), words = !head.subarray(0, 2000).includes(0);
    if (words && /^\s*(<\?xml[^>]*>\s*)?(<!--.*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/is.test(lines)) ext = 'svg';
    else if (words && TYPES[named]?.[0] === 'doc') ext = named;
    else if (words && (bare === 'text/html' || /^\s*(<!doctype html|<html)/i.test(lines))) ext = 'html';
    else if (words && bare === 'text/markdown') ext = 'md';
    else if (words && bare === 'text/plain') ext = 'txt';
    else return { kind: 'file', mime: bare || 'application/octet-stream', ext: named };
  }
  return { kind: TYPES[ext][0], mime: TYPES[ext][1], ext };
}

/** What a file is, going by its name alone; null for one that is none of these. */
export const byName = (name: string): { kind: ThingKind; mime: string } | null => { const t = TYPES[extname(name).slice(1).toLowerCase()]; return t ? { kind: t[0], mime: t[1] } : null; };
/** What an address leads to, judging by the address alone. */
export function kindOfUrl(url: string): ThingKind | null {
  try { const u = new URL(url), t = TYPES[extOf(u.pathname)]; return t && t[0] !== 'doc' ? t[0] : null; } catch { return null; }
}
export const extForMime = (mime: string): string => BY_MIME.get(mime.split(';')[0].trim().toLowerCase()) ?? '';

/** Width and height, from the first bytes of a picture: the page can leave room for it before it is there. */
export function sizeOf(b: Buffer): { w: number; h: number } | null {
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString('latin1', 0, 4) === 'GIF8') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const form = b.toString('latin1', 12, 16);
    if (form === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (form === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  if (b.readUInt16BE(0) === 0xffd8) {
    let turned = false;
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const mark = b[i + 1];
      if (mark === 0xff) { i++; continue; }
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) { const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); return turned ? { w: h, h: w } : { w, h }; }
      if (mark === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') turned = orientation(b.subarray(i + 10)) > 4;
      i += mark >= 0xd0 && mark <= 0xd9 ? 2 : 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
function orientation(b: Buffer): number {
  try {
    const little = b.toString('latin1', 0, 2) === 'II', u16 = (i: number): number => (little ? b.readUInt16LE(i) : b.readUInt16BE(i)), at = little ? b.readUInt32LE(4) : b.readUInt32BE(4);
    for (let i = 0; i < u16(at); i++) if (u16(at + 2 + i * 12) === 0x112) return u16(at + 10 + i * 12);
  } catch { /* cut short */ }
  return 1;
}

export async function headOf(path: string, n = 256 << 10): Promise<Buffer> {
  const f = await open(path, 'r');
  try { const b = Buffer.alloc(n), { bytesRead } = await f.read(b, 0, n, 0); return b.subarray(0, bytesRead); } finally { await f.close(); }
}

/** The same file under any name has the same mark. A long film is known by its length and three pieces of it. */
export async function markOf(path: string): Promise<{ hash: string; bytes: number }> {
  const f = await open(path, 'r');
  try {
    const { size } = await f.stat(), sum = createHash('sha256');
    if (size <= 16 << 20) { for await (const part of f.createReadStream({ autoClose: false })) sum.update(part as Buffer); return { hash: sum.digest('hex'), bytes: size }; }
    const part = Buffer.alloc(1 << 20);
    sum.update(String(size));
    for (const at of [0, Math.floor(size / 2), size - part.length]) { await f.read(part, 0, part.length, at); sum.update(part); }
    return { hash: `3-${sum.digest('hex')}`, bytes: size };
  } finally { await f.close(); }
}

/** Photographs as an iPhone takes them, and scans: no window can draw these. */
export const isOdd = (mime: string): boolean => /^image\/(hei[cf]|tiff)/.test(mime);
/**
 * One of those as a picture that every window can draw, as large as a screen, by what the system has for it: every Mac has
 * sips; on Linux there may be heif-convert for photographs, and ffmpeg for scans. False where nothing can.
 */
export async function redrawn(from: string, to: string, mime: string): Promise<boolean> {
  const { size } = await stat(from), heif = ['-q', '85', from, to], ways: [string, string[]][] = process.platform === 'darwin' ? [['/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', ...(size > 600 << 10 ? ['-Z', '2560'] : []), from, '--out', to]]]
    : process.platform === 'win32' ? [] : /tiff/.test(mime) ? [['ffmpeg', ['-v', 'error', '-y', '-i', from, '-frames:v', '1', '-vf', "scale='min(2560,iw)':-2", '-q:v', '3', to]]] : [['heif-dec', heif], ['heif-convert', heif]];
  for (const [name, args] of ways) if (await new Promise((done) => { execFile(name, args, { timeout: 30_000 }, (e) => done(!e)); }) && (await stat(to).catch(() => null))?.size) return true;
  return false;
}

/** A title as a file's name on any system. */
export function fileName(title: string, most = 80): string {
  let s = title.normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  while (Buffer.byteLength(s) > most) s = s.slice(0, -1);
  s = s.replace(/[. ]+$/, '').replace(/^\.+/, '');
  return !s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `${s || 'untitled'}_` : s;
}

/**
 * Which part of a film is given. A browser gets it piece by piece, and is to keep none of them: one that has enough of it for
 * now would hold its line to us until it wants the rest, and of these it has six for all it asks. A handful of long films,
 * and nothing else came through. The app itself has no such lines, and at an address of its own (`outline:`) it takes the end
 * of what it is given for the end of the film: there it is given all it asks for.
 */
export function partOf(req: Request): { range: string; piece: boolean } {
  const range = req.headers.get('range') ?? '', piece = !!range && req.url.startsWith('http');
  return { range: piece ? range.replace(/^bytes=(\d+)-$/, (_, from) => `bytes=${from}-${Number(from) + (1 << 20) - 1}`) : range, piece };
}
/** Fewer bytes came than there are, or more: what was fetched is not the film, and is not kept as if it were. With no number said, nothing is known. */
export const cutShort = (declared: number, received: number): boolean => declared > 0 && received !== declared;
/** The byte a request for a part begins at; 0 for all of it, and for one that asks for its end. */
export const startOf = (range: string): number => Number(/^bytes=(\d+)-/.exec(range)?.[1] ?? 0);
/** How long all of it is, as an answer to a request for a part says: 0 when it does not. */
export const totalOf = (contentRange: unknown): number => Number(/\/(\d+)\s*$/.exec(String(contentRange ?? ''))?.[1] ?? 0);
/** A file, or the part of it that was asked for: a film starts at any moment without the rest of it being read. */
export async function serveFile(path: string, mime: string, req: Request, more: Record<string, string> = {}): Promise<Response> {
  let size: number, at: number;
  try { const s = await stat(path); if (!s.isFile()) throw 0; size = s.size; at = s.mtimeMs; } catch { return new Response('gone', { status: 404 }); }
  // A picture that moves goes on for ever, also one that was made to stop.
  const begins = /^image\/(gif|webp|png)$/.test(mime) ? forEver(await headOf(path, START), mime) : null, tag = `"${size}-${Math.round(at)}${begins ? '-on' : ''}"`;
  // Shown as what it is and nothing else: a page or a drawing kept here can run nothing.
  const headers: Record<string, string> = { 'content-type': /^text\//.test(mime) && !mime.includes('charset') ? `${mime}; charset=utf-8` : mime, 'accept-ranges': 'bytes', etag: tag, 'cache-control': 'private, max-age=31536000', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", ...more };
  if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers });
  if (begins) {
    const rest = Math.min(START, size), body = req.method === 'HEAD' ? null : rest < size ? Readable.toWeb(Readable.from((async function* () { yield begins; yield* createReadStream(path, { start: rest }); })(), { objectMode: false })) as ReadableStream : new Uint8Array(begins);
    delete headers['accept-ranges'];
    return new Response(body, { headers: { ...headers, 'content-length': String(size - rest + begins.length) } });
  }
  const { range, piece } = /^(video|audio)\//.test(mime) ? partOf(req) : { range: req.headers.get('range') ?? '', piece: false }, asked = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (asked && (asked[1] || asked[2]) && size) {
    const from = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2])), to = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
    if (piece) headers['cache-control'] = 'no-store';
    if (from > to || from >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(req.method === 'HEAD' ? null : stream(path, from, to), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${size}`, 'content-length': String(to - from + 1) } });
  }
  return new Response(req.method === 'HEAD' || !size ? null : stream(path, 0, size - 1), { headers: { ...headers, 'content-length': String(size) } });
}
const stream = (path: string, start: number, end: number): ReadableStream => Readable.toWeb(createReadStream(path, { start, end, highWaterMark: 256 << 10 })) as ReadableStream;
