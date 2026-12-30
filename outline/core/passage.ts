// Words taken from a page, as they were formatted there. An extension sends them as Markdown beside the plain words
// (`quoteMd`, and of a chat its `turns`: WIRE.md), and they are kept with the quote (`md`, `turns` of a thing). Here they
// are read, by the one reader Outline has for Markdown (md.ts, then in.ts), into the same few kinds of line a page is made
// of: a paragraph, a heading, a point, a table, code. So nothing a page wrote is ever HTML here. A tag in it is the letters
// of a tag; a link leads to the web or to a letter, or is only its words; and a picture is its words and its address, which
// nobody is asked for until someone presses "Show picture".
import { fromHtml, type Piece } from './in.ts';
import { mdToHtml } from './md.ts';
import type { Thing } from './model.ts';

/** What one of them said: the whole passage when it is no chat, and then nobody is named. */
export interface Said { by: string; role: '' | 'user' | 'assistant'; bits: Piece[] }
/** `pictures`: the addresses in it that are pictures. In a line's words each is a link, by its words. */
export interface Passage { said: Said[]; pictures: Set<string> }

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const read = new Map<string, { bits: Piece[]; pictures: string[] }>();
function bitsOf(md: string): { bits: Piece[]; pictures: string[] } {
  let had = read.get(md);
  if (!had) {
    const pictures: string[] = [];
    // Words that cannot be read as formatted (they are a stranger's, and may be made to be so) are only words.
    try {
      const html = mdToHtml(md, { picture: (alt, src) => { if (!/^https?:\/\/[^\s/]/i.test(src)) return esc(alt); pictures.push(src); return `<a href="${esc(src)}">${esc(alt.trim() || 'picture')}</a>`; } });
      had = { bits: fromHtml(html).map(({ pictures: _, ...p }) => p), pictures };
    } catch { had = { bits: [], pictures: [] }; }
    read.set(md, had);
    if (read.size > 60) read.delete(read.keys().next().value!);
  }
  return had;
}

/** How a thing's words were formatted; null when it is only its words: one that came before this, or from an app that says no more. */
export function passage(t: Pick<Thing, 'md' | 'turns'>): Passage | null {
  const all = t.turns.length > 1 ? t.turns.map((x) => ({ by: x.by || (x.role === 'user' ? 'You' : 'Assistant'), role: x.role, ...bitsOf(x.md) })) : t.md.trim() ? [{ by: '', role: '' as const, ...bitsOf(t.md) }] : [];
  const said = all.map(({ by, role, bits }) => ({ by, role, bits })).filter((s) => s.bits.length);
  return said.length ? { said, pictures: new Set(all.flatMap((x) => x.pictures)) } : null;
}
/** As Markdown, for the clipboard: a chat with each turn under who said it. */
export const markdownOf = (t: Pick<Thing, 'md' | 'turns' | 'words'>): string => (t.turns.length > 1 ? t.turns.map((x) => `**${(x.by || (x.role === 'user' ? 'You' : 'Assistant')).replace(/[\\*_`[\]<]/g, '\\$&')}:**\n\n${x.md.trim()}`).join('\n\n') : t.md.trim() || t.words);
