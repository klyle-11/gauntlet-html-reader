// Where something goes: Outline's own list of the places there are to send to. “Saved for later” is always the first of
// them (what has no outline chosen), then every outline, the one written in last first, in its colour, then a new one.
// Typing narrows it; the arrows, Enter and Escape do what they do in the list of names in a line.
import { LATER } from '../core/bits.ts';
import { h, ink } from './draw.ts';
import { hueOf } from './look.ts';
import { mem } from './memory.ts';
import { lately } from './strip.ts';
import { placeName } from './things.ts';

/** `to`: 'later', l:<outline>, or 'new'. `off`: why it cannot be chosen now, said beside it. */
export interface Whither { to: string; name: string; hue?: number; off?: string }
/** Every place there is to send to, “Saved for later” first. */
export const whither = (): Whither[] => [{ to: 'later', name: LATER }, ...lately().map((l) => ({ to: `l:${l.id}`, name: placeName(`l:${l.id}`), hue: hueOf(l) })), { to: 'new', name: 'A new outline' }];

let shut: (() => void) | null = null;
/**
 * The list, under `at` (or over it, near the foot of the window), never taller than the room there. `says`: a line over
 * it. `off`: why a place cannot be chosen now. `none`: there is nothing to send, so only `says` is shown. `within`: what
 * `at` scrolls in; scrolled, the list is put away rather than left standing by itself. Chosen, `go` is called with its
 * `to` and the list is put away; what is given back puts it away unchosen.
 */
export function ask(at: HTMLElement, { says = '', off = () => '' as string, none = false, within }: { says?: string; off?: (to: string) => string; none?: boolean; within?: HTMLElement }, go: (to: string) => void): () => void {
  shut?.();
  const find = h('input.whitherfind', { type: 'text', spellcheck: false, autocomplete: 'off', 'aria-label': 'Find a place', placeholder: 'Find an outline' }), list = h('div.whitherlist', { role: 'menu' });
  const box = h('div.names.whither', { role: 'dialog', 'aria-label': 'Move to' }, h('h3', null, ink('Move to')), says ? h('p', null, ink(says)) : null, ...(none ? [h('button.whitherok', { onclick: () => close() }, ink('OK'))] : [find, list]));
  let all: Whither[] = [], i = 0, from = 0;
  const can = (): number[] => all.flatMap((x, k) => (x.off ? [] : [k]));
  const draw = (): void => {
    const want = find.value.trim().toLowerCase();
    all = whither().filter((x) => !want || x.name.toLowerCase().includes(want)).map((x) => ({ ...x, off: off(x.to) }));
    if (all[i]?.off || !all[i]) i = can()[0] ?? 0;
    list.replaceChildren(...(all.length ? all.map((x, k) => h('button', { role: 'menuitem', 'data-to': x.to, class: `${k === i && !x.off ? 'on' : ''}${x.hue === undefined ? '' : ' lib'}${x.to[0] === 'l' ? '' : ' own'}`, 'aria-disabled': x.off ? 'true' : undefined, style: x.hue === undefined ? undefined : { '--h': String(x.hue) }, onclick: () => choose(k) }, ink(x.name), x.off ? h('code', null, ink(x.off)) : null)) : [h('p', null, ink('No outline is called so.'))]));
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const close = (): void => { if (shut !== close) return; shut = null; removeEventListener('pointerdown', out, true); removeEventListener('resize', close); within?.removeEventListener('scroll', gone); box.remove(); if (at.isConnected) at.focus({ preventScroll: true }); };
  // Its button went from under it (or was drawn anew elsewhere): it does not stay behind by itself.
  const gone = (): void => { if (!at.isConnected || Math.abs(at.getBoundingClientRect().top - from) > 4) close(); };
  const choose = (k: number): void => { const x = all[k]; if (!x || x.off) return; close(); go(x.to); };
  const out = (e: Event): void => { if (!box.contains(e.target as Node) && e.target !== at && !at.contains(e.target as Node)) close(); };
  box.addEventListener('keydown', (e) => {
    const on = can();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (on.length) i = on[(on.indexOf(i) + (e.key === 'ArrowDown' ? 1 : -1) + on.length) % on.length]; draw(); } else if (e.key === 'Enter') choose(i); else if (e.key === 'Escape') close(); else if (e.key !== 'Tab') { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
  });
  find.addEventListener('input', () => { i = -1; draw(); });
  document.body.append(box);
  draw();
  const r = at.getBoundingClientRect(), low = r.bottom + box.offsetHeight + 12 > innerHeight && r.top > innerHeight - r.bottom;
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8))}px`;
  box.style.maxHeight = `${Math.max(120, Math.min(420, (low ? r.top : innerHeight - r.bottom) - 14))}px`;
  if (low) box.style.bottom = `${innerHeight - r.top + 6}px`; else box.style.top = `${r.bottom + 6}px`;
  shut = close; from = r.top;
  addEventListener('pointerdown', out, true); addEventListener('resize', close); within?.addEventListener('scroll', gone, { passive: true });
  (none ? box.querySelector<HTMLElement>('.whitherok')! : find).focus({ preventScroll: true });
  return close;
}
