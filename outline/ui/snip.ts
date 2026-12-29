// A part of the screen, to keep it: drawn out with the pointer over whatever is there.
import { h } from './draw.ts';
import type { Box } from './shell.ts';

export interface Snip { ask(): Promise<Box | null> }

/** The window over the whole screen that is drawn on. Escape, another button or a mere press: nothing is taken. */
export function snip(): Snip {
  const box = h('div.part', { hidden: true }), el = h('div.snip', null, box);
  document.body.append(el);
  let done: ((b: Box | null) => void) | null = null, from: { x: number; y: number } | null = null;
  const end = (b: Box | null): void => { const f = done; done = null; from = null; box.hidden = true; el.classList.remove('drawn'); f?.(b); };
  const now = (e: PointerEvent): Box => { const x = Math.max(0, Math.min(innerWidth, e.clientX)), y = Math.max(0, Math.min(innerHeight, e.clientY)); return { x: Math.min(x, from!.x), y: Math.min(y, from!.y), w: Math.abs(x - from!.x), h: Math.abs(y - from!.y) }; };
  el.addEventListener('pointerdown', (e) => { if (e.button) { end(null); return; } el.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointermove', (e) => { if (!from) return; const b = now(e); box.hidden = false; el.classList.add('drawn'); box.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`; });
  el.addEventListener('pointerup', (e) => { if (!from) return; const b = now(e); end(b.w > 5 && b.h > 5 ? b : null); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (e.key === 'Escape') end(null); });
  addEventListener('blur', () => end(null));
  return { ask: () => { end(null); return new Promise((r) => { done = r; }); } };
}
