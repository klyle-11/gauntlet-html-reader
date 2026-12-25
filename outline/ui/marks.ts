// What one has written on things: kept as lines that belong to the thing, so it is there wherever the thing is shown.
import { between, newId } from '../core/bits.ts';
import type { Thing } from '../core/model.ts';
import { typed } from '../core/words.ts';
import { mem } from './memory.ts';
import { wordsOf } from './things.ts';
import { Writing, type Written } from './write.ts';

const layers = new WeakMap<HTMLElement, Writing>();
const written = (t: string, page?: number): Written[] => mem.page(`t:${t}`).filter(({ line }) => line.at?.x !== undefined && (page === undefined || line.at.page === page)).map(({ line }) => ({ id: line.id, text: wordsOf(line), x: line.at!.x!, y: line.at!.y ?? 0 }));

/** The layer that is written on, over a thing. `make` false: only when something is written there already. */
export function writeOn(el: HTMLElement, t: Thing, make = true, page?: number): Writing | null {
  const had = layers.get(el), all = written(t.id, page);
  if (had) { had.show(all); return had; }
  if (!make && !all.length) return null;
  const place = `t:${t.id}`, w = new Writing(el, {
    keep: ({ id, text, x, y }) => {
      const at = { x, y, ...(page === undefined ? {} : { page }) };
      if (!text) { mem.change([['line', id, { gone: Date.now() }]]); return id; }
      if (id) { mem.change([['line', id, { words: typed(text), at }]], { key: `on ${id}` }); return id; }
      const made = newId();
      mem.change([['line', made, { page: place, pos: between(mem.lastPos(place), null), words: typed(text), at, made: Date.now() }]]);
      return made;
    },
  });
  el.dataset.written = page === undefined ? t.id : `${t.id} ${page}`;
  layers.set(el, w);
  w.show(all);
  return w;
}

mem.on((rows) => {
  const pages = new Set<string>();
  for (const [, kind, id] of rows) if (kind === 'line') { const p = mem.lines.get(id)!.page; if (p.startsWith('t:')) pages.add(p.slice(2)); }
  for (const t of pages) for (const el of document.querySelectorAll<HTMLElement>(`[data-thing="${CSS.escape(t)}"], [data-written^="${CSS.escape(t)} "]`)) {
    const page = el.dataset.written?.split(' ')[1], w = layers.get(el);
    if (w) w.show(written(t, page === undefined ? undefined : Number(page))); else if (el.matches('.picture') && el.clientWidth > 220) writeOn(el, mem.things.get(t)!, false);
  }
});
