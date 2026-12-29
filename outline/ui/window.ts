// What a window of ours does by itself on the screen: it is pulled larger or smaller at its sides, and once ⌘ (Ctrl) was
// held over it as one works in another app, it is pressed through.
import { cmd, h } from './draw.ts';
import { shell, type Box } from './shell.ts';

type Way = -1 | 0 | 1;
/** Whether one writes in this window, as the app says it: the page itself is not always told that the keys have gone. */
let keys = shell ? false : document.hasFocus();
shell?.on('focus', () => { keys = true; }); shell?.on('blur', () => { keys = false; });
export const hasKeys = (): boolean => (shell ? keys : document.hasFocus());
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

/**
 * With ⌘ (Ctrl) held as the pointer moves over it, a window one is not writing in lets presses through to what is beneath;
 * and goes on doing so once the key is let go, so that the press there is a plain one, not one with the key in it (a link
 * in a new tab, a menu). Until the pointer has left the window, or the key is pressed once more over it.
 */
export function pressThrough(): void {
  // On Linux a window that is pressed through hears nothing of the pointer.
  const deaf = /Linux/.test(navigator.platform), root = document.documentElement;
  // `up`: the key was seen let go since it last did something. Held on, it does nothing more.
  let on = false, up = true;
  const through = (to: boolean): void => { if (to === on) return; on = to; shell!.through(to); root.toggleAttribute('data-through', to); };
  shell!.on('focus', () => through(false));
  addEventListener('pointermove', (e) => {
    if (!cmd(e)) { up = true; return; }
    if (!up) return;
    if (on) { up = false; through(false); } else if (!e.buttons && !hasKeys()) { up = false; through(true); }
  }, { passive: true });
  for (const k of ['blur', 'focus']) addEventListener(k, () => through(false));
  // The app says when the pointer has left it, on every system: a window that is pressed through is not always told.
  shell!.on('through', () => { through(false); up = true; });
  if (!deaf) root.addEventListener('pointerleave', () => { through(false); up = true; });
  // Where a window one is not writing in hears nothing of a pointer that rests on it, the app says that too.
  shell!.on('over', (is) => root.toggleAttribute('data-over', !!is));
}

/**
 * A press in something one writes in, in a window that has not the keys, takes them: so the first press there is to write
 * already, and what is typed does not go to the window that had them (another page of ours that floats).
 */
export function takesKeys(): void {
  addEventListener('pointerdown', (e) => {
    const into = e.button ? null : (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    if (into && !(hasKeys() && document.hasFocus())) shell!.show(true);
  }, true);
}
