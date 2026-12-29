// What a window of ours does by itself on the screen: it is pulled larger or smaller at its sides, and while ⌘ (Ctrl) is
// held over it as one works in another app, it is pressed through.
import { cmd, h } from './draw.ts';
import { shell, type Box } from './shell.ts';

type Way = -1 | 0 | 1;
export const here = (): Box => ({ x: screenX, y: screenY, w: innerWidth, h: innerHeight });

/** Its sides and corners, to pull it by. `ratio`: it keeps its shape. `from`: what is pulled, when that is only a part of the window. */
export function sides(which: [Way, Way][], { least, ratio = () => 0, from = here, pulled = (to) => shell!.place(to), done }: { least: { w: number; h: number }; ratio?: () => number; from?: () => Box; pulled?: (to: Box, x: Way, y: Way) => void; done: () => void }): HTMLElement[] {
  return which.map(([x, y]) => {
    const el = h('div.side', { 'data-x': String(x), 'data-y': String(y) });
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault(); e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const was = from(), x0 = e.screenX, y0 = e.screenY, r = ratio();
      el.onpointermove = (m) => {
        let w = Math.max(least.w, was.w + x * (m.screenX - x0)), tall = Math.max(least.h, was.h + y * (m.screenY - y0));
        if (r) { if (x) tall = w / r; else w = tall * r; }
        pulled({ x: x < 0 ? was.x + was.w - w : was.x, y: y < 0 ? was.y + was.h - tall : was.y, w, h: tall }, x, y);
      };
      el.onpointerup = () => { el.onpointermove = null; el.onpointerup = null; done(); };
    });
    return el;
  });
}
export const ALL: [Way, Way][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Held over it, ⌘ (Ctrl) lets one press what is beneath, until it is let go of or the pointer has gone. */
export function pressThrough(): void {
  // On Linux a window that is pressed through hears nothing of the pointer: there it is back by itself after a moment, and gone again with the next move.
  const deaf = /Linux/.test(navigator.platform);
  let on = false, back = 0;
  const through = (to: boolean): void => {
    clearTimeout(back);
    if (to && deaf) back = window.setTimeout(() => through(false), 700);
    if (to === on) return;
    on = to; shell!.through(to); document.documentElement.toggleAttribute('data-through', to);
  };
  addEventListener('pointermove', (e) => through(cmd(e) && !e.buttons && !document.hasFocus()), { passive: true });
  addEventListener('blur', () => through(false));
  if (!deaf) document.documentElement.addEventListener('pointerleave', () => through(false));
}
