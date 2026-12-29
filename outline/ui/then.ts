// A page through time. Pulled back, it is the page as it was at that moment; what is not on it any more, or not in those
// words, says so, and is put back with one press. Nothing is changed by looking.
import { ago, dayName, dayOf } from '../core/bits.ts';
import type { Row } from '../core/model.ts';
import { changed, restored, stops, Then, type Stop } from '../core/past.ts';
import { h, ink, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { layRow, marked, placeName, widthOf } from './things.ts';

const two = (n: number): string => String(n).padStart(2, '0');
const when = (at: number): string => { const d = new Date(at), day = dayOf(at); return `${day === dayOf(Date.now()) ? 'Today' : dayName(day)}, ${d.getHours()}:${two(d.getMinutes())}`; };

/** Over the page it is of, until it is put away: by what is given back, too, for when one goes on from that page. `wanted`: whether it still is, once all that was written has come. */
export async function past(page: string, over: HTMLElement, wanted: () => boolean, gone: () => void): Promise<(() => void) | null> {
  const text = await (await fetch(`/api/past?page=${encodeURIComponent(page)}`)).text(), then = new Then(text ? text.split('\n').map((r) => JSON.parse(r) as Row) : []), all: Stop[] = stops(then.rows);
  if (!all.length || !over.isConnected || !wanted()) return null;
  const paper = h('div.paper'), body = h('div.page.was', null, paper), told = h('div.told'), pull = h('input', { type: 'range', min: '0', max: String(all.length - 1), step: '1', value: String(all.length - 1), 'aria-label': 'Go back and forth in time' });
  const most = Math.max(...all.map((s) => s.n)), marks = h('div.marks', null, all.map((s) => h('i', { style: { height: `${Math.round(16 + 84 * Math.log1p(s.n) / Math.log1p(most))}%` } }))), el = h('div.then', { role: 'dialog', 'aria-label': `${placeName(page)} as it was` }, body, h('div.time', null, told, h('div.pulls', { style: { '--stops': String(all.length) } }, marks, pull)));
  let at = all.length - 1, playing = 0;
  const still = (): void => { clearInterval(playing); playing = 0; }, off = mem.on(() => { if (at < all.length - 1) show(); });
  const shut = (): void => { still(); off(); removeEventListener('keydown', keys, true); el.remove(); over.style.visibility = ''; gone(); };
  const keys = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); } };
  const go = (to: number): void => { at = Math.max(0, Math.min(all.length - 1, to)); pull.value = String(at); show(); };
  const play = (): void => { if (playing) { still(); show(); return; } playing = window.setInterval(() => { go(at + 1); if (at === all.length - 1) { still(); show(); } }, Math.max(60, Math.min(420, 12_000 / all.length))); go(at === all.length - 1 ? 0 : at); };
  const show = (): void => {
    const { upto, n, at: time } = all[at], was = then.at(upto), fresh = new Set(then.rows.slice(upto - n, upto).map((r) => r[2])), last = at === all.length - 1, top = body.scrollTop, count = new Map<string, number>();
    const lines = was.page(page).filter(({ line: l }) => l.at?.x === undefined).map(({ line: l, depth }) => {
      const look = l.look.split(':')[0], now = last ? '' : changed(mem, page, l), over = `${depth}/${l.up}`, nth = look === 'ol' ? (count.get(over) ?? 0) + 1 : 0, row = h('div.row');
      if (look !== 'li' || !count.has(over)) count.set(over, nth);
      return { l, depth, row, el: h('div', { class: ['line', look, l.done && 'done', l.things.length && 'has', !l.words && 'empty', now, fresh.has(l.id) && !last && 'fresh'].filter(Boolean).join(' '), style: { '--d': String(depth), ...(l.size === 1 ? {} : { '--z': String(l.size) }), ...(nth ? { '--n': `"${nth}."` } : {}) } }, h('span.grip'), row, h('div.words', null, marked(l.words)),
        now ? h('button.regain', { onclick: () => { mem.change(restored(mem, was, page, l.id)); show(); } }, ink(now === 'gone' ? 'put it back' : 'as it was here')) : null) };
    });
    paper.replaceChildren(h('section.sheet', null, page[0] === 'l' ? h('header.library', { style: { '--h': over.querySelector<HTMLElement>('header.library')?.style.getPropertyValue('--h') || '80' } }, h('h1', null, placeName(page))) : h('header', null, h('span.date', null, ink(page[0] === 'd' ? dayName(page.slice(2)) : placeName(page)))), h('div.lines', null, lines.map((x) => x.el))));
    for (const { l, depth, row } of lines) if (l.things.length) layRow(row, l.things, widthOf(row), l.wide, 1, depth ? 'under' : 'whole');
    body.scrollTop = top;
    // What was written at this moment is in sight.
    const here = playing || at < all.length - 1 ? lines.find((x) => fresh.has(x.l.id))?.el : undefined;
    if (here) { const r = here.getBoundingClientRect(), b = body.getBoundingClientRect(); if (r.top < b.top + 40 || r.bottom > b.bottom - 40) body.scrollTop += r.top - b.top - b.height / 3; }
    [...marks.children].forEach((m, i) => m.classList.toggle('on', i === at));
    told.replaceChildren(...[
      h('button', { 'aria-label': playing ? 'Stop' : 'Watch it being written', title: playing ? 'Stop' : 'Watch it being written', onclick: play }, sign(playing ? SIGNS.pause : SIGNS.play)),
      h('strong', null, ink(last ? 'Now' : when(time))), h('span', null, ink(last ? 'Pull back to see it as it was' : `${ago(time)}, ${n} change${n === 1 ? '' : 's'}`)),
      last ? null : h('button.yes', { onclick: () => { mem.change(restored(mem, was, page)); shut(); } }, ink('Have it like this again')), h('button', { onclick: shut }, ink('Done')),
    ].filter((x): x is HTMLElement => !!x));
  };
  pull.addEventListener('input', () => { still(); go(Number(pull.value)); });
  addEventListener('keydown', keys, true);
  over.after(el); over.style.visibility = 'hidden';
  show(); pull.focus();
  return shut;
}
