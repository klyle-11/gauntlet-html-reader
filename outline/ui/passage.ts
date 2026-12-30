// A passage as it was formatted where it was taken (core/passage.ts): its links, tables, headings, points and code, and of a
// chat each turn under who said it. Every part is made here, as an element of ours with the words as text: nothing a page
// wrote is ever read as HTML. A link opens in one's own browser; where the pointer rests on it, its address is said. A
// picture is its words until "Show picture" is pressed: only then is it asked for, by the app, never by this page.
import { passage, markdownOf, type Passage } from '../core/passage.ts';
import type { Piece } from '../core/in.ts';
import type { Thing } from '../core/model.ts';
import { read, type Run } from '../core/words.ts';
import { elsewhere, h, ink } from './draw.ts';
import { mem } from './memory.ts';
import { outside, shell } from './shell.ts';

const LEADS = /^(https?:\/\/|mailto:)/i;
/** On a tile: so many parts of it, and of a table so many rows. */
const SHORT = 7, ROWS = 4;

/** A picture that stood among the words: what it says, and a way to see it. */
function picture(alt: string, src: string): HTMLElement {
  const el = h('span.pic', null, h('em', null, alt || 'picture'), ' ');
  const show = h('button.showpic', { type: 'button', title: `Fetch this picture from ${(/^https?:\/\/([^/]+)/i.exec(src)?.[1] ?? 'its site')}`, onclick: (e: Event) => {
    e.preventDefault(); e.stopPropagation();
    const img = h('img', { alt, draggable: 'false', src: `/web?u=${encodeURIComponent(src)}` });
    img.addEventListener('error', () => { el.replaceChildren(h('em', null, alt || 'picture'), ' ', h('small', null, 'could not be had')); el.classList.remove('seen'); });
    el.replaceChildren(img); el.classList.add('seen');
  } }, 'Show picture');
  el.append(show);
  return el;
}

function words(text: string, of: Passage, short: boolean): Node[] {
  const out: Node[] = [];
  let at = '', el: HTMLElement | null = null;
  for (const r of read(text) as Run[]) {
    let n: Node = document.createTextNode(r.text);
    for (const [k, tag] of [['c', 'code'], ['m', 'mark'], ['s', 's'], ['i', 'em'], ['b', 'strong']] as const) if (r[k]) n = h(tag, null, n);
    if (!r.href || !LEADS.test(r.href)) { el = null; out.push(n); continue; }
    if (of.pictures.has(r.href)) { el = null; out.push(short ? h('em', null, r.text) : picture(r.text, r.href)); continue; }
    // A link whose words are not all of one look (some of them slanted) is one link all the same.
    if (el && at === r.href) { el.append(n); continue; }
    // On a tile the whole tile is pressed: its links are only how they look.
    at = r.href; el = short ? h('span.a', null, n) : h('a', { href: r.href, rel: 'noreferrer', 'data-tip': r.href, draggable: 'false' }, n);
    out.push(el);
  }
  return out;
}

function blocks(bits: Piece[], of: Passage, short: boolean): Node[] {
  const out: Node[] = [], say = (t: string): Node => ink(words(t, of, short));
  // The lists that are open, the innermost last, each with the point that was put in it last.
  let lists: { el: HTMLElement; last: HTMLElement | null }[] = [];
  for (const p of short ? bits.slice(0, SHORT) : bits) {
    const kind = p.look.split(':')[0];
    if (kind === 'li' || kind === 'ol' || kind === 'todo') {
      const tag = kind === 'ol' ? 'ol' : 'ul';
      lists.length = Math.min(lists.length, p.depth + 1);
      if (lists.length === p.depth + 1 && lists[p.depth].el.localName !== tag) lists.length = p.depth;
      while (lists.length < p.depth + 1) { const el = h(tag), on = lists.at(-1)?.last; if (on) on.append(el); else if (lists.length) lists.at(-1)!.el.append(el); else out.push(el); lists.push({ el, last: null }); }
      const li = h('li', kind === 'todo' ? { class: p.done ? 'box done' : 'box' } : p.n !== undefined ? { value: String(p.n) } : null, kind === 'todo' ? h('span.tick', { 'aria-hidden': 'true' }, p.done ? '☑' : '☐') : null, say(p.words));
      lists.at(-1)!.el.append(li); lists.at(-1)!.last = li;
      continue;
    }
    // Words set in under a point belong to it.
    const under = p.depth > 0 && lists.length ? lists[Math.min(p.depth, lists.length) - 1].last : null, put = (n: Node): void => { if (under) under.append(n); else { lists = []; out.push(n); } };
    if (p.table) { const rows = short ? p.table.slice(0, ROWS) : p.table; put(h('div.pt', null, h('table', null, rows.map((r, i) => h('tr', null, r.map((c) => h(i ? 'td' : 'th', null, say(c)))))))); }
    else if (kind === 'hr') put(h('hr'));
    else if (kind === 'code') put(h('pre', null, read(p.words).map((r) => r.text).join('')));
    else if (!p.words) continue;
    else if (/^h[1-6]$/.test(kind)) put(h('div', { class: `ph ${kind}`, role: 'heading', 'aria-level': kind[1] }, say(p.words)));
    else if (kind === 'quote') put(h('div.pq', null, say(p.words)));
    else put(h('p', null, say(p.words)));
  }
  return out;
}

/** The passage, drawn; null where there is only its plain words to show. `short`: its beginning, with nothing in it to press. */
export function passageOf(t: Thing, { short = false }: { short?: boolean } = {}): HTMLElement | null {
  const of = t.kind === 'piece' && !t.mime ? passage(t) : null;
  if (!of) return null;
  const chat = of.said.some((s) => s.by);
  return h('div', { class: `passage${chat ? ' chat' : ''}${short ? ' short' : ''}` }, (short ? of.said.slice(0, 3) : of.said).map((s) => (chat ? h('div', { class: `turn ${s.role}` }, h('div.who', null, s.by), blocks(s.bits, of, short)) : blocks(s.bits, of, short))).flat());
}
/** Whether there is more to it than its plain words. */
export const formatted = (t: Thing | undefined): boolean => !!t && t.kind === 'piece' && !t.mime && !!passage(t);
/** The passage on the clipboard as Markdown, as it came. */
export const copyMarkdown = (t: Thing): Promise<void> => navigator.clipboard.writeText(markdownOf(t));

/** A link in a passage, wherever one is drawn: pressed, it opens in one's own browser and nothing else happens; a right press offers its address. */
export function passages(): void {
  addEventListener('click', (e) => {
    const a = elsewhere(e.target, '.passage a[href]');
    if (!a || e.button) return;
    e.preventDefault(); e.stopPropagation();
    outside(a.getAttribute('href')!);
  }, true);
  // The middle button on a link: the same, and no window of ours is opened for it.
  addEventListener('auxclick', (e) => { const a = elsewhere(e.target, '.passage a[href]'); if (!a || e.button !== 1) return; e.preventDefault(); e.stopPropagation(); outside(a.getAttribute('href')!); }, true);
  // A pointer that goes down on a link is neither the beginning of a drag of the whole passage nor a press on it.
  addEventListener('dragstart', (e) => { if (elsewhere(e.target, '.passage a[href]')) e.preventDefault(); }, true);
  addEventListener('contextmenu', (e) => {
    const a = elsewhere(e.target, '.passage a[href]'), id = a && elsewhere(a, '[data-thing]')?.dataset.thing;
    if (!a) return;
    // In a browser its own menu has "Copy link address": the link is a real one.
    e.stopPropagation();
    if (!shell) return;
    e.preventDefault();
    const href = a.getAttribute('href')!;
    void shell.menu([{ name: 'Open link', is: 'open' }, { name: 'Copy link', is: 'link' }, ...(id ? [{ name: '-', is: '' }, { name: 'Copy passage as Markdown', is: 'md' }] : [])]).then((does) => {
      if (does === 'open') outside(href);
      if (does === 'link') void navigator.clipboard.writeText(href);
      const t = does === 'md' && id ? mem.things.get(id) : undefined;
      if (t) void copyMarkdown(t);
    });
  }, true);
}
