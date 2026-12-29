// The shape of a page for the editor: sheets (a day, a library, what is written on a thing) of lines, one after another,
// each with how deep it is. Another person's paragraphs stand between the lines of a page one is reading.
import { Fragment, Schema, type Node as PMNode } from 'prosemirror-model';
import { read, write, type Run } from '../core/words.ts';
import { h } from './draw.ts';
import { placeName } from './things.ts';

export const schema = new Schema({
  nodes: {
    doc: { content: 'sheet+' },
    sheet: { content: '(line | theirs)+', isolating: true, attrs: { page: { default: '' } }, toDOM: () => ['section', 0] },
    line: {
      content: 'inline*', defining: true, whitespace: 'pre',
      attrs: { id: { default: '' }, depth: { default: 0 }, look: { default: '' }, done: { default: false }, fold: { default: false }, size: { default: 1 }, wide: { default: {} }, things: { default: [] }, at: { default: null }, made: { default: 0 },
        // In which outline, when that stands open in another; and whether the one it is the item of stands open under it.
        on: { default: '' }, open: { default: false } },
      toDOM: (n) => [/^h/.test(n.attrs.look) ? n.attrs.look : 'p', 0],
      parseDOM: [{ tag: 'p' }, { tag: 'div' }, { tag: 'li', attrs: { look: 'li' } }, { tag: 'h1', attrs: { look: 'h1' } }, { tag: 'h2', attrs: { look: 'h2' } }, { tag: 'h3', attrs: { look: 'h3' } }],
    },
    theirs: { atom: true, selectable: false, attrs: { key: {} }, toDOM: () => ['div', 0] },
    text: { group: 'inline' },
    place: { group: 'inline', inline: true, atom: true, attrs: { to: {} }, toDOM: (n) => h('a.place', { 'data-to': n.attrs.to }, placeName(n.attrs.to) || '…') },
  },
  marks: {
    link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (a) => { const href = (a as HTMLAnchorElement).getAttribute('href') ?? ''; return /^(https?|mailto):/.test(href) ? { href } : false; } }], toDOM: (m) => ['a', { href: m.attrs.href, title: m.attrs.href }, 0] },
    z: { attrs: { by: {} }, parseDOM: [{ tag: 'span[data-z]', getAttrs: (z) => ({ by: Number((z as HTMLElement).dataset.z) || 1 }) }], toDOM: (m) => ['span', { 'data-z': String(m.attrs.by), style: `font-size: ${m.attrs.by}em` }, 0] },
    b: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (b) => ((b as HTMLElement).style.fontWeight === 'normal' ? false : null) }], toDOM: () => ['strong', 0] },
    i: { parseDOM: [{ tag: 'em' }, { tag: 'i' }], toDOM: () => ['em', 0] },
    s: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    m: { parseDOM: [{ tag: 'mark' }], toDOM: () => ['mark', 0] },
    c: { parseDOM: [{ tag: 'code' }], excludes: 'b i s m', toDOM: () => ['code', { spellcheck: 'false' }, 0] },
  },
});

/** What a line says, as the editor holds it, and back. */
export function inlineOf(words: string): Fragment {
  return Fragment.from(read(words).map((r) => {
    const marks = [...(r.href ? [schema.marks.link.create({ href: r.href })] : []), ...(r.z ? [schema.marks.z.create({ by: r.z })] : []), ...(['b', 'i', 's', 'm', 'c'] as const).filter((k) => r[k]).map((k) => schema.marks[k].create())];
    return r.to ? schema.nodes.place.create({ to: r.to }, null, marks) : schema.text(r.text, marks);
  }));
}
export function wordsIn(node: PMNode): string {
  const runs: Run[] = [];
  node.forEach((n) => {
    const look = Object.fromEntries(n.marks.map((m) => (m.type.name === 'link' ? ['href', m.attrs.href] : m.type.name === 'z' ? ['z', m.attrs.by] : [m.type.name, true])));
    runs.push(n.isText ? { text: n.text!, ...look } : { text: '', to: n.attrs.to as string, ...look });
  });
  return write(runs);
}
