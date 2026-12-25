// The window. In the app it is one of several: the edge, the sheet that slides out of it, the desk, a card. In a browser
// it is all of them on one page.
import { dayOf } from '../core/bits.ts';
import { cmd, elsewhere, h, MAC } from './draw.ts';
import { Desk } from './desk.ts';
import { copyThing } from './leave.ts';
import { dress } from './look.ts';
import { Looks } from './looks.ts';
import { mem, owner } from './memory.ts';
import { player } from './player.ts';
import { Strip } from './strip.ts';
import { work } from './workshop.ts';

const as = new URLSearchParams(location.search).get('as') ?? 'all';
document.documentElement.dataset.as = as;

if (owner) { await mem.load(); void mem.follow(); mem.onSaid((said) => { if (said.make) void work(); if (said.own) { Object.assign(mem.own, said.own); dress(); } }); }
dress();

const desk = new Desk(new URLSearchParams(location.search).get('to') ?? undefined), peek = h('div.peek', { hidden: true }), looks = new Looks(), strip = new Strip({ go: (to, how) => { if (to === 'wall') desk.find(); else if (to === 'looks') looks.show(); else desk.go(to, how, '', desk.main); } });
desk.onPlace = (to) => strip.mark([to]);
strip.onPeek = (what, tab, takes = false) => {
  peek.hidden = !what;
  peek.classList.toggle('takes', takes);
  if (!what || !tab) return;
  peek.replaceChildren(what);
  const r = tab.getBoundingClientRect(), tall = peek.offsetHeight;
  peek.style.top = `${Math.max(10, Math.min(innerHeight - tall - 10, r.top + r.height / 2 - Math.min(tall / 2, 80)))}px`;
};
document.body.append(desk.el, strip.el, peek, looks.el, player.dock);
strip.mark([`d:${dayOf(Date.now())}`]);
if (owner) {
  void work();
  // An outline begun once and never written in was not kept.
  const old = [...mem.libraries.values()].filter((l) => !l.gone && !l.name && Date.now() - l.made > 3600e3 && !mem.page(`l:${l.id}`).length);
  if (old.length) mem.change(old.map((l) => ['place', l.id, { gone: Date.now() }]), { keep: false });
}

// The pointer's place, for typing that has no caret: it goes where one is looking.
const over = { x: innerWidth / 2, y: innerHeight / 2 };
// Words turn under the pointer only while it is what one is moving: not while one writes, presses or draws a selection.
let still = false;
const hold = (on: boolean): void => { if (on !== still) { still = on; document.documentElement.toggleAttribute('data-still', on); } };
document.addEventListener('pointermove', (e) => { over.x = e.clientX; over.y = e.clientY; if (!e.buttons) hold(false); }, { passive: true });
document.addEventListener('pointerdown', () => hold(true), { passive: true, capture: true });
const writing = (): boolean => { const a = document.activeElement as HTMLElement | null; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };

document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (writing()) hold(true);
  if (cmd(e) && e.shiftKey && k === 'b') { e.preventDefault(); looks.paper(); return; }
  if (cmd(e) && e.shiftKey && k === 'l') { e.preventDefault(); looks.next(); return; }
  // Larger and smaller: what is being written, or the picture under the pointer; with neither, everything.
  if (cmd(e) && !e.altKey && /^[-=+_0]$/.test(e.key)) {
    if (writing() && elsewhere(document.activeElement, '.paper, .note')) return;
    const by = e.key === '0' ? 0 : /[=+]/.test(e.key) ? 1 : -1;
    e.preventDefault();
    if (!desk.now.size(by, document.elementFromPoint(over.x, over.y))) looks.size(by);
    return;
  }
  if (cmd(e) && !e.altKey) {
    const does = ({
      k: () => desk.find(), n: () => desk.begin(), t: () => desk.go(`d:${dayOf(Date.now())}`, 'here', '', desk.main), '[': () => desk.now.goBack(), w: () => { const p = desk.panes.at(-1)!; if (!p.main) desk.shut(p); },
      z: () => desk.undo(e.shiftKey), y: () => desk.undo(true), '\\': () => { const p = desk.panes.at(-1)!; if (p.main) desk.find(); else desk.shut(p); },
    } as Record<string, () => void>)[k];
    if (does && !(k === 'w' && desk.panes.length < 2)) { e.preventDefault(); e.stopPropagation(); does(); }
    return;
  }
  if (e.key === 'Escape' && !looks.el.hidden) { looks.show(false); return; }
  if (e.key === 'Escape') { if (!writing() || elsewhere(document.activeElement, '.wall')) { if (!desk.now.goBack() && !desk.now.main) desk.shut(desk.now); } return; }
  if (writing() || e.metaKey || e.ctrlKey || e.altKey || elsewhere(document.activeElement, '.wall')) return;
  if (e.key === ' ' && player.id) { e.preventDefault(); player.toggle(); return; }
  // Enter on selected words marks them; any other key begins to write.
  if (e.key.length === 1 && e.key !== ' ') { e.preventDefault(); desk.type(e.key, over); }
}, true);

// Two fingers spread where there is nothing of its own to make larger: everything is.
let spread = 0, spreading = 0;
addEventListener('wheel', (e) => {
  if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  spread -= Math.max(-12, Math.min(12, e.deltaY));
  clearTimeout(spreading); spreading = window.setTimeout(() => { spread = 0; }, 400);
  if (Math.abs(spread) > 14) { looks.size(spread > 0 ? 1 : -1); spread = 0; }
}, { passive: false });

// Copied with nothing selected and nothing being written: the thing under the pointer.
document.addEventListener('copy', (e) => {
  if (e.defaultPrevented || !getSelection()!.isCollapsed || writing()) return;
  const el = elsewhere(document.elementFromPoint(over.x, over.y), '[data-thing],[data-key]'), key = el?.dataset.key ?? `t:${el?.dataset.thing}`, t = key[0] === 't' ? mem.things.get(key.slice(2)) : undefined;
  if (t) { e.preventDefault(); void copyThing(t, elsewhere(el, '[data-line]')?.dataset.line); }
});

if (MAC) document.documentElement.classList.add('mac');
(window as unknown as { outline: unknown }).outline = { desk, strip, mem, player, looks };
