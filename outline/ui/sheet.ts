// The two windows with a page in them: the sheet, that slides out of the edge and goes back, and the desk, where there is
// room for several things at once. The page in both is the same page.
import type { Spot } from '../core/model.ts';
import { Desk } from './desk.ts';
import type { Errand } from './errand.ts';
import { keys } from './keys.ts';
import { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { Panel } from './panel.ts';
import { tabKey } from './tabplace.ts';
import { Tabs, type Viewed } from './tabs.ts';
import { Slot } from './slot.ts';
import { EdgeBar } from './edgetabs.ts';
import { heard, player } from './player.ts';
import { elsewhere } from './draw.ts';
import { edge, shell, type Box } from './shell.ts';
import { ALL, here, pressThrough, sides, takesKeys } from './window.ts';

export interface Held {
  desk: Desk;
  /** Whether that is what is on it now. */
  has(to: string): boolean;
  /** `on`: where in it someone wants to write. */
  go(to: string, keys: boolean, on?: Spot): void;
  /** Back from a look-up that began in it. */
  back(e: Errand): void;
  /** The viewers that are open: the main window has a tab for each. */
  viewers(all: Viewed[]): void;
  /** The tabs have changed: the page at the edge draws them over itself. */
  listed(): void;
  slide(out: boolean): void;
  /** Where the names begin at the side, for the sheet to begin beside them; and how tall it is to be has changed. */
  stand(top?: number): void;
  /** Whether something of it is at a place of the screen. */
  covers(x: number, y: number): boolean;
  /** The film that plays in it, how far along it is, and where in the window. */
  plays(): { id: string; t: number; box: { x: number; y: number } } | null;
  stop(): void;
  /** A film that plays stands still where it is. */
  pause(): void;
  /** What is on it that can float instead, where that stands on the screen, and how far down one has read. None, for what there is only one of: how it looks, everything there is, a page of the web. */
  loose(): { what: string; box: Box; down: number } | null;
}

export function begin(as: 'sheet' | 'desk'): void {
  // The main window begins with nothing in it: what is asked for is its first tab.
  const desk = new Desk(as === 'desk' ? '' : undefined), looks = new Looks(), root = document.documentElement, leave = (): void => edge()!.settled(window, true);
  const tabs = as === 'desk' ? new Tabs(desk, leave) : null;
  desk.tabs = tabs;
  // In the main window the Library and the settings open beside the page in front; at the edge the same tabs stand over the page.
  const slot = tabs ? new Slot(desk) : null, bar = tabs ? null : new EdgeBar(desk);
  desk.slot = slot; desk.edgebar = bar;
  // A panel shut with no tab beside it leaves nothing in the window: it is put away, as with its last tab.
  if (slot) slot.onTurn = () => { tabs!.draw(); if (!slot.which && !tabs!.all.length) leave(); };
  if (tabs) tabs.onList = () => edge()!.listed();
  if (bar) desk.main.el.prepend(bar.el);
  document.body.append(...(tabs ? [tabs.el] : []), slot?.row ?? desk.el, looks.el, player.dock);
  const panel = as === 'sheet' ? new Panel(desk, looks) : null;
  desk.onPlace = (places) => { panel?.turned(); edge()!.shows(window, places); bar?.shown(); };
  if (panel) {
    pressThrough(); takesKeys();
    panel.turned();
    panel.onTurn = () => desk.main.top();
    desk.tall = { get whole() { return panel.whole; }, turn: () => panel.turn() };
    // Taken by its top and pulled, the page comes loose of the edge and floats where it is let go.
    desk.el.addEventListener('pointerdown', (e) => {
      if (e.button || !held.loose() || !elsewhere(e.target, '.pane.main > .head') || elsewhere(e.target, 'button, a, input, [contenteditable], [draggable="true"], canvas')) return;
      const on = e.target as Element, x0 = e.screenX, y0 = e.screenY, end = (): void => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
      const move = (m: PointerEvent): void => { if (Math.hypot(m.screenX - x0, m.screenY - y0) < 5) return; end(); void edge()!.lift(m, on); };
      e.preventDefault();
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    });
  } else document.body.append(...sides(ALL, { least: { w: 420, h: 320 }, done: () => { const b = here(); void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); } }));
  keys(desk, looks, leave);
  shell!.on('blur', (v) => { edge()!.focused(window, false); if (as === 'desk') { const b = here(); if (v !== 'shut' && [b.x, b.y, b.w, b.h].join() !== mem.own.desk) void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); if (v === 'shut') edge()!.settled(window, true); } });
  shell!.on('focus', () => edge()!.focused(window, true));
  const held: Held = {
    desk,
    has: (to) => (tabs ? tabKey(desk.places[0] ?? '') === tabKey(to) : desk.places[0] === to),
    go(to, now, on) {
      // In the main window it is a tab: the one it has already, or a new one.
      if (tabs) { desk.go(to); desk.meet(to, on); return; }
      if (to === 'wall') { desk.find(); return; }
      // Where one was a moment ago, one still is.
      if (desk.places[0] === to) { if (on) desk.meet(to, on); else if (now) desk.main.view.page?.focus(); return; }
      desk.go(to, 'here', '', desk.main);
      desk.meet(to, on);
    },
    back(e) { desk.resume(e); },
    viewers(all) { tabs?.viewers(all); },
    listed() { bar?.listed(); },
    slide(to) { if (bar) { bar.out = to; if (to) bar.shown(); } if (to) panel?.shown(); requestAnimationFrame(() => root.toggleAttribute('data-out', to)); },
    stand: (top) => panel?.stand(top),
    covers: (x, y) => panel?.covers(x, y) ?? true,
    plays() { const t = player.thing; if (!t || t.kind !== 'film' || !player.playing || player.away) return null; const r = player.video.getBoundingClientRect(); return { id: t.id, t: player.time, box: { x: r.x, y: r.y } }; },
    stop: () => player.stop(),
    pause: () => player.still(),
    loose() {
      const v = desk.main.view, place = desk.places[0];
      if (!panel || !place || v.wall) return null;
      const b = panel.box;
      return { what: place, box: { x: screenX + b.x, y: screenY + b.y, w: b.w, h: b.h }, down: v.page?.el.scrollTop ?? 0 };
    },
  };
  heard();
  edge()!.here(window, as, held);
  edge()!.shows(window, desk.places);
  bar?.draw();
}
