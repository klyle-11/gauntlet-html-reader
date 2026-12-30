// Whether the picture a page came with is the page's own, or only its site's: its mark, its splash, the picture the site
// gives for every address. Such a one says nothing of the item, and is not shown as its picture.
//
// The rule, both halves by what is in the Outline folder, nothing asked of any site:
//   1. it is the site's mark: an icon file, or small and square (no side over 256, the sides within a fifth of each other);
//   2. the very same picture (the same bytes) came for two or more items of one site with different addresses.
import { createHash } from 'node:crypto';

export const hashOf = (b: Buffer): string => createHash('sha1').update(b).digest('hex');
/** The site's mark, by what the file is and how large. */
export function isMark(b: Buffer, size: { w: number; h: number } | null): boolean {
  if (b.length > 3 && b.readUInt32LE(0) === 0x00010000) return true;
  if (/^\s*(<\?xml[^>]*>\s*)?<svg/i.test(b.toString('latin1', 0, 200))) return false;
  return !!size && size.w > 0 && size.h > 0 && size.w <= 256 && size.h <= 256 && Math.abs(size.w - size.h) <= Math.max(size.w, size.h) * .2;
}
/** Of pictures each with the address of its item, by their bytes: the items whose picture others of the same site, with another address, have too. */
export function shared(all: { id: string; url: string; hash: string }[]): string[] {
  const host = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const by = new Map<string, { id: string; url: string }[]>();
  for (const x of all) { const k = `${x.hash} ${host(x.url)}`; by.set(k, [...by.get(k) ?? [], x]); }
  return [...by.values()].filter((g) => new Set(g.map((x) => x.url)).size > 1).flatMap((g) => g.map((x) => x.id));
}
