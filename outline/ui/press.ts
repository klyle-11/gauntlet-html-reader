// What a press on an item means. Three things that are not taken for one another, wherever an item stands (a page, the
// Library, a viewer, an item's own page, a floating picture):
//   one press on an item that is not selected selects it, and nothing opens (a film also plays where it stands);
//   two rapid presses open a viewer for it, and begin no note;
//   one press on a picture or a film that is selected already begins a note at the very spot that was pressed.
// "Rapid" is what the system takes for a double press (the browser counts it: `detail`). The note waits a moment for a
// second press, so that two rapid presses on what is selected leave nothing behind.
import type { Thing } from '../core/model.ts';
import { elsewhere } from './draw.ts';
import { noteAt, type At } from './marks.ts';
import { player, youtubeOf } from './player.ts';

/** How long a press on what is selected waits for a second one, before it begins a note. */
export const TWICE = 230;
/** What can be written on at a spot: a picture, a part cut from one, a film. */
export const spotted = (t: Thing): boolean => t.kind === 'picture' || t.kind === 'film' || (t.kind === 'piece' && !t.words);

const heard = new WeakSet<Event>();

export class Presses {
  /** The one that is selected, by what it is and where it stands: its element is drawn anew now and then. */
  key = '';
  private soon = 0;
  private readonly told: () => void;
  /** `told`: another one is selected, or none. */
  constructor(told: () => void) { this.told = told; }
  /** A press. 'chose': it was not selected, and is now. 'twice': the second of two rapid presses. 'again': one press on what was selected already; `note` is then done, unless a second press follows at once. */
  press(e: MouseEvent, key: string, note?: () => void): 'chose' | 'again' | 'twice' {
    clearTimeout(this.soon);
    if (e.detail > 1) return 'twice';
    if (key !== this.key) { this.choose(key); return 'chose'; }
    if (note) this.soon = window.setTimeout(note, TWICE);
    return 'again';
  }
  /** Two rapid presses: what the first of them would have begun is not begun. False when these two were heard of already (an item's own listener, and its page's). */
  twice(e: Event): boolean {
    clearTimeout(this.soon);
    if (heard.has(e)) return false;
    heard.add(e);
    return true;
  }
  choose(key: string): void { clearTimeout(this.soon); if (key === this.key) return; this.key = key; this.told(); }
}
/** A note that was begun by the first of two rapid presses, with nothing in it yet, is not there. */
export function unbegun(fig: HTMLElement): void { const a = document.activeElement; if (a instanceof HTMLElement && fig.contains(a) && a.closest('.note') && !a.innerText.trim()) a.blur(); }

/**
 * One item that stands by itself (in a viewer, on its own page, floating): the three presses on it.
 * `open`: what two rapid presses do. Gives back what ends it.
 */
export function alone(fig: HTMLElement, t: Thing, { at = {}, page, open }: { at?: At; page: string; open?: () => void }): () => void {
  const plays = t.kind === 'film' || t.kind === 'sound' || (t.kind === 'piece' && t.spot?.t !== undefined), chose = new Presses(() => fig.classList.toggle('chosen', !!chose.key));
  const play = (): void => player.play(t.id, { page, frame: t.kind !== 'film' || youtubeOf(t) ? null : fig });
  const press = (e: MouseEvent): void => {
    if (e.defaultPrevented || e.button || elsewhere(e.target, '.note, .knows, a, button:not(.play)')) return;
    // Words of a passage that are being selected are that.
    if (t.kind === 'piece' && t.words && String(getSelection()).trim()) return;
    // Its own button to play is that, whatever is selected.
    if (elsewhere(e.target, '.play')) { chose.choose(t.id); if (e.detail < 2) play(); return; }
    const was = chose.press(e, t.id, spotted(t) ? () => noteAt(fig, t, at, e.clientX, e.clientY) : undefined);
    if (was === 'chose' && plays) play();
  };
  const twice = (e: MouseEvent): void => {
    if (!open || elsewhere(e.target, '.note, .knows, a, button')) return;
    e.preventDefault(); getSelection()?.removeAllRanges(); unbegun(fig);
    if (chose.twice(e)) open();
  };
  // A press elsewhere takes the selection away.
  const away = (e: Event): void => { if (chose.key && !fig.contains(e.target as Node)) chose.choose(''); };
  fig.addEventListener('click', press); fig.addEventListener('dblclick', twice);
  document.addEventListener('pointerdown', away, true);
  return () => { chose.choose(''); fig.removeEventListener('click', press); fig.removeEventListener('dblclick', twice); document.removeEventListener('pointerdown', away, true); };
}
