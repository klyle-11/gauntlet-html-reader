// What a small sign does, said in a word under it when the pointer rests on it, or the keys come to it. The system's own
// (a `title`) is shown only in the window that is in front, which Outline's windows over another app never are.
import { elsewhere, h, ink } from './draw.ts';

// And the address of a link in a passage (ui/passage.ts), which is no sign: said the same way.
const FOR = '.act[aria-label], a[data-tip]';
let tip: HTMLElement | null = null, of: HTMLElement | null = null, wait = 0, last = 0;

function away(): void { clearTimeout(wait); of = null; if (tip) { tip.remove(); tip = null; last = Date.now(); } }
function show(): void {
  if (!of?.isConnected) return;
  tip = h('div.tip', { role: 'tooltip' }, ink(of.dataset.tip ?? of.getAttribute('aria-label')!));
  document.body.append(tip);
  // Under the sign, or over it where there is no room under it, and never over the window's edge.
  const r = of.getBoundingClientRect(), w = tip.offsetWidth, tall = tip.offsetHeight, under = r.bottom + 5 + tall <= innerHeight;
  tip.style.left = `${Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${under ? r.bottom + 5 : Math.max(4, r.top - 5 - tall)}px`;
}
function rest(on: HTMLElement | null, soon = false): void {
  if (on === of) return;
  // From one sign to the next the word is there at once; the first waits a moment, so that a pointer passing by shows none.
  const at = soon || !!tip || Date.now() - last < 300;
  away(); of = on;
  if (on) wait = window.setTimeout(show, at ? 0 : 350);
}

export function tips(): void {
  addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') rest(elsewhere(e.target, FOR)); });
  document.documentElement.addEventListener('pointerleave', away);
  addEventListener('focusin', (e) => { const on = elsewhere(e.target, FOR); if (on?.matches(':focus-visible')) rest(on, true); });
  for (const gone of ['pointerdown', 'keydown', 'focusout', 'blur', 'wheel']) addEventListener(gone, away, { capture: true, passive: true });
}
