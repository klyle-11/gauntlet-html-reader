// The keys and the pointer, for a window that has a page in it: typing goes where one is looking, everything can be made
// larger, copied and taken back from anywhere in it.
import type { Desk } from './desk.ts';
import { cans, guide, named } from './does.ts';
import { cmd, elsewhere } from './draw.ts';
import { finds } from './finds.ts';
import { copyThing } from './leave.ts';
import type { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { peeking } from './peek.ts';
import { player } from './player.ts';

/** Words turn under the pointer only while it is what one is moving: not while one writes, presses or draws a selection. */
export function stillness(): (on: boolean) => void {
  let still = false;
  const hold = (on: boolean): void => { if (on !== still) { still = on; document.documentElement.toggleAttribute('data-still', on); } };
  document.addEventListener('pointermove', (e) => { if (!e.buttons) hold(false); }, { passive: true });
  document.addEventListener('pointerdown', () => hold(true), { passive: true, capture: true });
  return hold;
}
export const writing = (): boolean => { const a = document.activeElement as HTMLElement | null; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };

/** `leave`: what Escape does when there is nothing left to put away. */
export function keys(desk: Desk, looks: Looks, leave?: () => void): void {
  const hold = stillness();
  desk.looks = looks;
  looks.cans = () => cans(desk, looks);
  desk.can = (q) => named(looks.cans(), q);
  desk.guide = () => void guide(desk);
  peeking((to, beside) => { if (beside) desk.go(to, 'beside'); else desk.now.host.go(to, 'here'); });
  // The pointer's place, for typing that has no caret: it goes where one is looking.
  const over = { x: innerWidth / 2, y: innerHeight / 2 };
  document.addEventListener('pointermove', (e) => { over.x = e.clientX; over.y = e.clientY; }, { passive: true });

  document.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (writing()) hold(true);
    if (cmd(e) && e.shiftKey && k === 'b') { e.preventDefault(); if (!e.repeat) looks.paper(); return; }
    // Find in the page in front: also while one writes in it.
    if (cmd(e) && !e.shiftKey && !e.altKey && k === 'f') { e.preventDefault(); e.stopPropagation(); const fly = desk.fly ?? desk.flies.at(-1), p = desk.now; if (fly && fly.el.contains(document.activeElement)) finds.show(fly.el, fly.el, null, 44); else finds.show(p.el, p.view.el, p.view.page ?? null, p.body.offsetTop + 8); return; }
    if (cmd(e) && e.shiftKey && k === 'p') { e.preventDefault(); desk.find('>'); return; }
    if (cmd(e) && e.shiftKey && k === 'l') { e.preventDefault(); looks.next(); return; }
    // Larger and smaller: what is being written, or the picture under the pointer; with neither, everything.
    if (cmd(e) && !e.altKey && /^[-=+_0]$/.test(e.key)) {
      if (writing() && elsewhere(document.activeElement, '.paper, .note')) return;
      const by = e.key === '0' ? 0 : /[=+]/.test(e.key) ? 1 : -1;
      e.preventDefault();
      if (!desk.now.size(by, document.elementFromPoint(over.x, over.y))) looks.size(by);
      return;
    }
    // The viewer that has the keys: Escape closes that one only, the arrows step in it.
    if (desk.fly?.key(e)) { e.preventDefault(); e.stopPropagation(); return; }
    // An item of a page is selected: Space opens a viewer for it, Escape lets it go.
    if (desk.panes.some((p) => p.view.page?.keyed(e))) { e.preventDefault(); e.stopPropagation(); return; }
    // The next tab, and the one before. By where the key is: with Shift it writes another sign.
    if (desk.tabs && cmd(e) && e.shiftKey && /^Bracket(Left|Right)$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); desk.tabs.step(e.code === 'BracketRight' ? 1 : -1); return; }
    // The words selected in what one reads go to the page one writes on.
    if (cmd(e) && k === 'enter' && !writing() && desk.panes.some((p) => p.view.page?.aim(e))) return;
    if (cmd(e) && !e.altKey) {
      const does = ({
        k: () => desk.find(), n: () => desk.begin(), t: () => desk.go('when'), '[': () => desk.now.step(), w: () => { const p = desk.panes.at(-1)!; if (desk.fly) desk.fly.close(); else if (desk.slot?.holds(desk.now)) desk.slot.shut(); else if (desk.tabs) desk.tabs.close(); else if (p.main) leave!(); else desk.shut(p); },
        l: () => desk.seek(over), z: () => desk.undo(e.shiftKey), y: () => desk.undo(true), '\\': () => { const p = desk.panes.at(-1)!; if (p.main || desk.tabs) desk.find(); else desk.shut(p); },
      } as Record<string, () => void>)[k];
      if (does && (k !== 'w' || leave || desk.panes.length > 1)) { e.preventDefault(); e.stopPropagation(); does(); }
      return;
    }
    if (e.key === 'Escape' && !looks.el.hidden && !looks.hosted) { looks.show(false); return; }
    // In the panel beside the page: it shuts, unless something is being written in it.
    if (e.key === 'Escape' && desk.slot?.which && desk.slot.el.contains(document.activeElement)) { const s = desk.slot; setTimeout(() => { if (!e.defaultPrevented) s.escape(); }, 0); return; }
    if (e.key === 'Escape') {
      // What came up last is put away first: a note that is being written, what was only looked at, the page beside, and
      // then, in the app, all of it goes back to the edge. Not the main window: its tabs are closed one by one (⌘W, the ×),
      // and a key that only puts small things away does not take all of them out of sight.
      setTimeout(() => { const p = desk.now; if (e.defaultPrevented || desk.panes.some((x) => x.view.page?.done()) || (p.looked && p.goBack()) || desk.tabs) return; if (!p.main) desk.shut(p); else leave?.(); }, 0);
      return;
    }
    if (writing() || e.metaKey || e.ctrlKey || e.altKey || elsewhere(document.activeElement, '.wall')) return;
    if (e.key === '?') { e.preventDefault(); desk.go('can'); return; }
    // Something in what one reads is selected, or was pressed on.
    if (desk.panes.some((p) => p.view.page?.aim(e))) return;
    if (e.key === ' ' && player.id) { e.preventDefault(); player.toggle(); return; }
    // Enter on selected words marks them; any other key begins to write.
    if (e.key.length === 1 && e.key !== ' ') { e.preventDefault(); desk.type(e.key, over); }
  }, true);

  document.addEventListener('paste', (e) => { if (!e.defaultPrevented && !writing()) desk.paste(e, over); });

  // Two fingers spread where there is nothing of its own to make larger: everything is.
  let spread = 0, spreading = 0;
  addEventListener('wheel', (e) => {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    spread -= Math.max(-12, Math.min(12, e.deltaY));
    clearTimeout(spreading); spreading = window.setTimeout(() => { spread = 0; }, 400);
    if (Math.abs(spread) > 14) { looks.size(spread > 0 ? 1 : -1); spread = 0; }
  }, { passive: false });
  copies(over);
}

/** Copied with nothing selected and nothing being written: the thing under the pointer. */
export function copies(over: { x: number; y: number }): void {
  document.addEventListener('copy', (e) => {
    if (e.defaultPrevented || !getSelection()!.isCollapsed || writing()) return;
    const el = elsewhere(document.elementFromPoint(over.x, over.y), '[data-thing],[data-key]'), key = el?.dataset.key ?? `t:${el?.dataset.thing}`, t = key[0] === 't' ? mem.things.get(key.slice(2)) : undefined;
    if (t) { e.preventDefault(); void copyThing(t, elsewhere(el, '[data-line]')?.dataset.line); }
  });
}
