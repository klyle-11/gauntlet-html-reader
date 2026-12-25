// The two windows with a page in them: the sheet, that slides out of the edge and goes back, and the desk, where there is
// room for several things at once. The page in both is the same page.
import { dayOf } from '../core/bits.ts';
import { Desk } from './desk.ts';
import type { Errand } from './errand.ts';
import { keys } from './keys.ts';
import { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { player } from './player.ts';
import { edge, shell } from './shell.ts';
import { ALL, here, pressThrough, sides } from './window.ts';

export interface Held {
  desk: Desk;
  /** Whether that is what is on it now. */
  has(to: string): boolean;
  go(to: string, keys: boolean): void;
  /** Back from a look-up that began in it. */
  back(e: Errand): void;
  slide(out: boolean): void;
  /** The film that plays in it, how far along it is, and where in the window. */
  plays(): { id: string; t: number; box: { x: number; y: number } } | null;
  stop(): void;
}

export function begin(as: 'sheet' | 'desk'): void {
  const desk = new Desk(), looks = new Looks(), root = document.documentElement;
  desk.onPlace = (places) => edge()!.shows(window, places);
  document.body.append(desk.el, looks.el, player.dock);
  let wrote = 0;
  desk.el.addEventListener('keydown', () => { wrote = Date.now(); }, { passive: true });
  if (as === 'sheet') {
    pressThrough();
    // Pulled at its inner side, it is as wide as one wants it from then on.
    const width = (to: { w: number }): void => { mem.own.width = Math.round(to.w - 28); }, done = (): void => void mem.setOwn({ width: mem.own.width });
    for (const x of [-1, 1] as const) document.body.append(...sides([[x, 0]], { least: { w: 348, h: 0 }, pulled: (to) => { width(to); shell!.place({ x: to.x, w: to.w }); }, done }));
  } else document.body.append(...sides(ALL, { least: { w: 420, h: 320 }, done: () => { const b = here(); void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); } }));
  keys(desk, looks, () => edge()!.settled(window, true));
  shell!.on('blur', (v) => { edge()!.focused(window, false); if (as === 'desk') { const b = here(); if (v !== 'shut' && [b.x, b.y, b.w, b.h].join() !== mem.own.desk) void mem.setOwn({ desk: [b.x, b.y, b.w, b.h].join() }); if (v === 'shut') edge()!.settled(window, true); } });
  shell!.on('focus', () => edge()!.focused(window, true));
  const held: Held = {
    desk,
    has: (to) => (to === 'looks' ? !looks.el.hidden : looks.el.hidden && desk.places[0] === to),
    go(to, now) {
      if (to === 'looks') { looks.show(true); return; }
      looks.show(false);
      if (to === 'wall') { desk.find(); return; }
      const day = to === `d:${dayOf(Date.now())}`;
      // Where one was a moment ago, one still is. Today is opened to write something down: at its end.
      if (desk.places[0] === to && (!day || Date.now() - wrote < 120_000)) { if (now) desk.main.view.page?.focus(); return; }
      desk.go(to, 'here', '', desk.main);
    },
    back(e) { looks.show(false); desk.resume(e); },
    slide(out) { requestAnimationFrame(() => root.toggleAttribute('data-out', out)); },
    plays() { const t = player.thing; if (!t || t.kind !== 'film' || !player.playing || player.away) return null; const r = player.video.getBoundingClientRect(); return { id: t.id, t: player.time, box: { x: r.x, y: r.y } }; },
    stop: () => player.stop(),
  };
  edge()!.here(window, as, held);
  edge()!.shows(window, desk.places);
}
