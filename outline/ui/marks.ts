// What one has written on things: kept as lines that belong to the thing. Where it was written it is seen; where the thing
// stands in another place it waits, behind a number, and comes up among what is new there when it is asked for.
import { between, newId } from '../core/bits.ts';
import { notesOn, waiting } from '../core/life.ts';
import type { Thing } from '../core/model.ts';
import { stepped } from '../core/size.ts';
import { typed } from '../core/words.ts';
import { h } from './draw.ts';
import { said } from './life.ts';
import { mem } from './memory.ts';
import { wordsOf } from './things.ts';
import { Writing, type Written } from './write.ts';

/** Where a thing is being looked at: the line it stands in, or by itself; and which page of it. */
export interface At { line?: string; page?: number }
interface Layer extends At { on: Writing; thing: string }
const layers = new WeakMap<HTMLElement, Layer>(), all = new Set<WeakRef<HTMLElement>>();
const written = (t: string, { line = '', page }: At): Written[] => notesOn(mem, t, line, page).shown.map(({ line: l, old }) => ({ id: l.id, text: wordsOf(l), x: l.at!.x!, y: l.at!.y ?? 0, size: l.size, ...(old ? { old: said(l) } : {}) }));

/** The layer that is written on, over a thing. `make` false: only when something is seen there already. */
export function writeOn(el: HTMLElement, t: Thing, at: At = {}, make = true): Writing | null {
  const had = layers.get(el), notes = written(t.id, at);
  if (had) { had.on.show(notes); return had.on; }
  if (!make && !notes.length) return null;
  const place = `t:${t.id}`, on = new Writing(el, {
    name: newId,
    size: (id, by) => mem.change([['line', id, { size: by ? stepped(mem.lines.get(id)?.size ?? 1, by) : 1 }]], { key: `size ${id}` }),
    keep: ({ id, text, x, y }, first) => {
      const spot = { x, y, ...(at.page === undefined ? {} : { page: at.page }) };
      if (first) mem.change([['line', id, { page: place, pos: between(mem.lastPos(place), null), words: typed(text), at: spot, in: at.line ?? '', made: Date.now() }]]);
      else if (text) mem.change([['line', id, { words: typed(text), at: spot, gone: 0 }]], { key: `on ${id}` });
      else mem.change([['line', id, { gone: Date.now() }]]);
    },
  });
  layers.set(el, { on, thing: t.id, ...at });
  all.add(new WeakRef(el));
  on.show(notes);
  return on;
}
/** Notes on things changed, or what is asked for of them: every place where they are seen shows it. */
mem.on((rows) => {
  if (!rows.some(([, kind, id, f]) => (kind === 'line' && (mem.lines.get(id)!.page[0] === 't' || f.show !== undefined)) || (kind === 'thing' && f.show !== undefined))) return;
  for (const ref of all) { const el = ref.deref(), l = el && layers.get(el); if (!l || !el.isConnected) { if (!el) all.delete(ref); continue; } l.on.show(written(l.thing, l)); }
});

/** The number at a thing: how much was said of it elsewhere or before, and whether that is shown here. */
export function count(key: string, here: string): HTMLButtonElement | null {
  const { rest, said: n } = waiting(mem, key, here);
  if (!rest.length) return null;
  const id = key.slice(2), on = here ? !!mem.lines.get(here)?.show.includes(id) : !!mem.things.get(id)?.show, where = [...new Set(rest.flatMap((s) => [s, ...s.also]).map((s) => said(s)))];
  return h('button.knows', { class: `knows${on ? ' on' : ''}${n ? '' : ' bare'}`, contenteditable: 'false', 'data-knows': key, 'aria-pressed': String(on), title: `${on ? 'Put away' : 'Show'} what was said ${n ? 'elsewhere' : 'where it also stands'}: ${where.slice(0, 5).join(', ')}` }, String(n || rest.length));
}
/** Show, where it stands, everything a thing or a line remembers; or put it away again. */
export function recall(key: string, here: string): void {
  const id = key.slice(2);
  if (!here) { mem.change([['thing', id, { show: !mem.things.get(id)?.show }]], { keep: false }); return; }
  const show = mem.lines.get(here)?.show ?? [];
  mem.change([['line', here, { show: show.includes(id) ? show.filter((x) => x !== id) : [...show, id] }]], { keep: false });
}
