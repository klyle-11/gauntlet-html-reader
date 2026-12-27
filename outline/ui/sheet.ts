// The two windows with a page in them: the sheet, that slides out of the edge and goes back, and the desk, where there is
// room for several things at once. The page in both is the same page.
import type { Spot } from '../core/model.ts';
import { Desk } from './desk.ts';
import type { Errand } from './errand.ts';
import { keys } from './keys.ts';
import { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { Panel, today } from './panel.ts';
import { player } from './player.ts';
import { edge, shell } from './shell.ts';
import { ALL, here, pressThrough, sides } from './window.ts';

export interface Held {
  desk: Desk;
  /** Whether that is what is on it now. */
  has(to: string): boolean;
  /** `on`: where in it someone wants to write. */
  go(to: string, keys: boolean, on?: Spot): void;
  /** Back from a look-up that began in it. */
  back(e: Errand): void;
  slide(out: boolean): void;
  /** Where the names begin at the side, for the sheet to begin beside them; and how tall it is to be has changed. */
  stand(top?: number): void;
  /** Whether something of it is at a place of the screen. */
  covers(x: number, y: number): boolean;
  /** The film that plays in it, how far along it is, and where in the window. */
  plays(): { id: string; t: number; box: { x: number; y: number } } | null;
  stop(): void;
}

export function begin(as: 'sheet' | 'desk'): void {
  const desk = new Desk(), looks = new Looks(), root = document.documentElement;
  document.body.append(desk.el, looks.el, player.dock);
  const panel = as === 'sheet' ? new Panel(desk, looks) : null;
  desk.onPlace = (places) => { panel?.turned(); edge()!.shows(window, places); };
  let wrote = 0;
  desk.el.addEventListener('keydown', () => { wrote = Date.now(); }, { passive: true });
  if (panel) {
    pressThrough();
    panel.turned();
    panel.onTurn = () => desk.main.top();
    desk.tall = { get whole() { return panel.whole; }, turn: () => panel.turn() };
  } else document.body.append(...sides(ALL, { least: { w: 420, h: 320 }, done: () => { const b = here(); void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); } }));
  keys(desk, looks, () => edge()!.settled(window, true));
  shell!.on('blur', (v) => { edge()!.focused(window, false); if (as === 'desk') { const b = here(); if (v !== 'shut' && [b.x, b.y, b.w, b.h].join() !== mem.own.desk) void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); if (v === 'shut') edge()!.settled(window, true); } });
  shell!.on('focus', () => edge()!.focused(window, true));
  const held: Held = {
    desk,
    has: (to) => (to === 'looks' || to === 'where' ? !looks.el.hidden && looks.leaf === to : looks.el.hidden && desk.places[0] === to),
    go(to, now, on) {
      if (to === 'looks' || to === 'where') { looks.show(true, to); return; }
      looks.show(false);
      if (to === 'wall') { desk.find(); return; }
      const day = to === today();
      // Where one was a moment ago, one still is. Today is opened to write something down: at its end.
      if (desk.places[0] === to && (!day || Date.now() - wrote < 120_000)) { if (on) desk.meet(to, on); else if (now) desk.main.view.page?.focus(); return; }
      desk.go(to, 'here', '', desk.main);
      desk.meet(to, on);
      if (day) panel?.roll();
    },
    back(e) { looks.show(false); desk.resume(e); },
    slide(out) { if (out) panel?.shown(); requestAnimationFrame(() => root.toggleAttribute('data-out', out)); },
    stand: (top) => panel?.stand(top),
    covers: (x, y) => panel?.covers(x, y) ?? true,
    plays() { const t = player.thing; if (!t || t.kind !== 'film' || !player.playing || player.away) return null; const r = player.video.getBoundingClientRect(); return { id: t.id, t: player.time, box: { x: r.x, y: r.y } }; },
    stop: () => player.stop(),
  };
  edge()!.here(window, as, held);
  edge()!.shows(window, desk.places);
}
