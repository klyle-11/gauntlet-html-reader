// A small look at anything that has a name, without going there: rest on the name, and what it leads to is beside it. One
// can go on into that, scroll in it, pull a line of it into what one is writing, or press one to go there.
import { cut, dayOf } from '../core/bits.ts';
import { rank, type Line, type Thing } from '../core/model.ts';
import { numbers, over, reach } from '../core/section.ts';
import { sums } from '../core/sums.ts';
import { told } from '../core/table.ts';
import { plain } from '../core/words.ts';
import { pickUp } from './drag.ts';
import { cmd, elsewhere, h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { draw, nameOf, placeName, smallOf, wordsOf } from './things.ts';

type Some = { line: Line; depth: number }[];
/** What lines come to, each by its id. */
function worth(all: Some): Map<string, string> {
  if (!all.some(({ line: l }) => l.words.includes('='))) return new Map();
  const found = sums(all.map(({ line: l, depth }) => ({ text: /^code/.test(l.look) ? '' : plain(l.words, () => '\uFFFC'), depth, ends: rank(l.look) > 0 || l.look === 'hr' || !(l.words || l.things.length) })));
  return new Map(all.flatMap(({ line: l }, i) => { const says = found[i]?.says; return says ? [[l.id, /=\s*$/.test(l.words) ? says : `= ${says}`]] : []; }));
}
/** The passage in a line, if it holds one that can be read. */
const passage = (l: Line): Thing | undefined => l.things.flatMap((x) => mem.things.get(x) ?? []).find((x) => x.kind === 'piece' && x.mime !== 'table' && x.words && !smallOf(x) && !mem.shut.has(x.id));
/** A table, small: its first rows and columns, with what is worked out in them. */
const grid = (t: Thing): HTMLElement => h('table.grid', null, told(t.words).slice(0, 5).map((r, i) => h('tr', null, r.slice(0, 5).map((c) => h(i ? 'td' : 'th', null, ink(cut(plain(c, placeName), 24)))))));
/** Some lines as they are, small: with their signs, and what is worked out in them. `of`: all the lines of their page, as a list may begin, and a number be given its name, where one does not see it. */
export function rows(some: Some, from = 0, of = some): HTMLElement[] {
  const n = numbers(of.map(({ line: l, depth }) => ({ id: l.id, depth, look: l.look }))), comes = worth(of);
  return some.map(({ line: l, depth }, i) => {
    // A passage is its words. Where it is from is said once for all from there that follow one another, under the last.
    const all = l.things.flatMap((x) => mem.things.get(x) ?? []), pics = all.filter((x) => smallOf(x)).slice(0, 4), tables = all.filter((x) => x.mime === 'table' && !mem.shut.has(x.id)), sum = comes.get(l.id), of = passage(l), next = some[i + 1]?.line;
    const own = wordsOf(l) || (pics.length ? '' : all.filter((x) => x !== of && !tables.includes(x)).map(nameOf).join(', ')), by = of && !l.words && !(next && !next.words && passage(next)?.title === of.title) ? of.title : '';
    return h('div', { style: { '--d': String(depth - from) }, class: `bit ${l.look.split(':')[0]}${l.done ? ' done' : ''}`, 'data-line': l.id, 'data-n': n.has(l.id) ? `${n.get(l.id)}.` : undefined }, pics.length ? h('span.pics', null, pics.map((x) => h('img', { src: smallOf(x), alt: '' }))) : null, own || sum || !(of || tables.length) ? [ink(own, sum ? [' ', h('span.sum', null, sum)] : null), ' '] : null, ...tables.map(grid), of ? ink(h('span.of', null, `“${cut(of.words, 110)}”`)) : null, by ? [' ', ink(h('span.by', null, by))] : null);
  });
}

/** What a name leads to: the thing itself, a line with what is under it, or the lines of a page. `most`: how many of them. */
export function lookAt(to: string, most = 9): HTMLElement | null {
  const id = to.slice(2);
  if (to[0] === 't') {
    const t = mem.things.get(id);
    if (!t || t.gone) return null;
    const said = [...mem.pages.get(to) ?? []].map((n) => mem.lines.get(n)!).filter((l) => l.words && l.at?.x === undefined);
    return h('div.look', null, draw(t, { large: true }), said.length ? h('p', null, ink(wordsOf(said[0]))) : null);
  }
  if (to[0] === 'n') {
    const l = mem.line(id);
    if (!l || l.gone) return null;
    const all = mem.page(l.page), i = all.findIndex(({ line }) => line.id === id), own = i < 0 ? [{ line: l, depth: 0 }] : all.slice(i, reach(all.map(({ line, depth }) => ({ id: line.id, depth, look: line.look })), i)).slice(0, most), d = own[0].depth;
    return h('div.look.some', null, h('small', null, ink(placeName(l.page))), rows(own.map(({ line, depth }) => ({ line, depth: Math.max(0, depth - d) })), 0, all));
  }
  const lib = to[0] === 'l' ? mem.libraries.get(id) : undefined;
  if (to[0] === 'l' && (!lib || lib.gone)) return null;
  const page = mem.page(to), all = page.filter(({ line: l }) => l.at?.x === undefined && (l.words || l.things.length || l.look === 'hr')), some = to === `d:${dayOf(Date.now())}` ? all.slice(-most) : all.slice(0, most), about = lib ? mem.page(`o:${id}`).filter(({ line: l }) => l.words).slice(0, 2) : [];
  return h('div.look.some', { style: lib ? { '--h': String(hueOf(lib)) } : undefined }, h('h3', null, ink(to === `d:${dayOf(Date.now())}` ? 'Today' : placeName(to))), about.map(({ line }) => h('p.about', null, ink(wordsOf(line)))), rows(some, 0, page), some.length ? null : h('p', null, ink('Nothing here yet.')), all.length > some.length ? h('p.rest', null, ink(`and ${all.length - some.length} more`)) : null);
}

/** What another app put on a page: where it stands there, and one as it is. Of more, what came last from its first line on, with what came before as far as there is room. `count`: how many there are is said. */
export function arrival(page: string, lines: string[], count = false, most = 7): HTMLElement | null {
  const all = mem.page(page), want = new Set(lines), came = all.filter(({ line }) => want.has(line.id)), last = came.at(-1);
  if (!last) return null;
  const rowsOf = all.map(({ line, depth }) => ({ id: line.id, depth, look: line.look })), at = new Map(all.map(({ line }, i) => [line.id, i])), heads = new Set(came.map(({ line }) => over(rowsOf, at.get(line.id)!))), [up] = heads.size === 1 ? heads : [-1], lib = page[0] === 'l' ? mem.libraries.get(page.slice(2)) : undefined;
  const { line } = last, one = came.length === 1 && line.things.length === 1 ? mem.things.get(line.things[0]) : undefined, name = page === `d:${dayOf(Date.now())}` ? 'Today' : placeName(page), some = new Set<string>();
  // What came in one go was made at one time.
  for (const [, group] of [...Map.groupBy(came, (r) => r.line.made)].sort(([a], [b]) => b - a)) { if (some.size && some.size + group.length > most) break; for (const r of group.slice(0, most)) some.add(r.line.id); }
  return h('div.look.some.came', { style: lib ? { '--h': String(hueOf(lib)) } : undefined }, h('h3', null, ink(name), up < 0 ? null : ink(cut(wordsOf(all[up].line), 70)), count && came.length > 1 ? ink(`${came.length} new`) : null),
    one ? draw(one, { large: true }) : rows(came.filter((r) => some.has(r.line.id)), 0, all), one && line.words ? h('p.own', null, ink(wordsOf(line))) : null, came.length > some.size ? h('p.rest', null, ink(`and ${came.length - some.size} more`)) : null);
}

/** Names in what one writes, and wherever something is said to be: rested on, they show what they lead to. */
export function peeking(go: (to: string, beside: boolean) => void): void {
  const box = h('div.peek.at', { hidden: true });
  let over: HTMLElement | null = null, soon = 0, late = 0;
  const shut = (): void => { clearTimeout(soon); clearTimeout(late); over = null; if (!box.hidden) { box.hidden = true; box.replaceChildren(); } }, leave = (): void => { clearTimeout(soon); clearTimeout(late); late = window.setTimeout(shut, 220); };
  const show = (el: HTMLElement): void => {
    const to = el.dataset.to!, what = el.isConnected ? lookAt(to, 40) : null;
    if (!what) { shut(); return; }
    box.replaceChildren(what); box.dataset.to = to; box.hidden = false;
    if (!box.isConnected) document.body.append(box);
    // Under the name, or over it where there is more room.
    const r = [...el.getClientRects()].find((x) => x.width) ?? el.getBoundingClientRect(), below = innerHeight - r.bottom, up = below < 240 && r.top > below, room = (up ? r.top : below) - 18;
    box.style.maxHeight = `${Math.min(420, room)}px`;
    box.style.left = `${Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.left - 8))}px`; box.style.top = up ? 'auto' : `${r.bottom + 5}px`; box.style.bottom = up ? `${innerHeight - r.top + 5}px` : 'auto';
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || e.buttons) return;
    if (box.contains(e.target as Node)) { clearTimeout(late); return; }
    const el = elsewhere(e.target, '.paper a.place[data-to], .foot a.place[data-to]');
    if (el === over) { if (el) clearTimeout(late); return; }
    if (!el) { if (over) leave(); return; }
    clearTimeout(soon); clearTimeout(late);
    over = el;
    // With one open already, the next is there at once: one is looking round.
    soon = window.setTimeout(() => { if (over === el && !document.documentElement.hasAttribute('data-still')) show(el); }, box.hidden ? 380 : 90);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  for (const k of ['keydown', 'pointerdown', 'dragstart'] as const) document.addEventListener(k, (e) => { if (!box.contains(e.target as Node)) shut(); }, { capture: true, passive: true });
  document.addEventListener('scroll', (e) => { if (!box.contains(e.target as Node)) shut(); }, { capture: true, passive: true });
  box.addEventListener('click', (e) => { const line = elsewhere(e.target, '[data-line]')?.dataset.line, to = line ? `n:${line}` : box.dataset.to!; if (String(getSelection()).trim()) return; shut(); go(to, cmd(e)); });
  box.addEventListener('pointerdown', (e) => { const el = elsewhere(e.target, '[data-line]'); if (el) el.draggable = true; });
  box.addEventListener('dragstart', (e) => { const line = elsewhere(e.target, '[data-line]')?.dataset.line; if (line) { pickUp(e, { lines: [line], things: [] }); setTimeout(shut, 0); } });
}
