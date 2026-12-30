// Of something that came from the web: where it is on the web, and whether Outline has its own copy. A globe opens it in
// one's own browser. Beside it, a button fetches the copy (the app asks for it, as it does when a thing is taken: the page
// never goes to the site), says how much has come, and is a tick once it is here.
import type { Thing } from '../core/model.ts';
import { atMoment, toWords } from '../core/out.ts';
import { h, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import { outside } from './shell.ts';

/** `said`: why the last try came to nothing, in words. */
export interface Kept { kept: boolean; can: boolean; busy: boolean; got: number; of: number; why: string; failed?: boolean; said?: string }

/** Whether Outline has its own copy, asked of the app; `keep`: it is fetched now. Null when the app does not answer. */
export async function copyOf(id: string, keep = false): Promise<Kept | null> {
  try { return await (await fetch(`/api/${keep ? 'keep' : 'kept'}?id=${encodeURIComponent(id)}`, keep ? { method: 'POST' } : {})).json() as Kept; } catch { return null; }
}
/**
 * "Keep a copy", wherever it is pressed: the copy is fetched and followed until it is here or could not be had, `on` hearing
 * of each step. Every button for the same thing, in any window, shows what came of it.
 */
export async function fetchCopy(id: string, on: (now: Kept) => void = () => {}): Promise<Kept | null> {
  let now = await copyOf(id, true);
  while (now?.busy) { on(now); await new Promise((r) => setTimeout(r, 400)); now = await copyOf(id); }
  if (now) on(now);
  mem.say({ kept: id });
  return now;
}
/** The buttons that stand in this window, to be asked again when a copy came by another of them. */
const again = new WeakMap<Element, () => void>();
mem.onSaid((said) => { if (typeof said.kept === 'string') for (const el of document.querySelectorAll(`.keeps[data-of="${CSS.escape(said.kept)}"]`)) again.get(el)?.(); });

/** Its address on the web, at the words or the moment that were taken; '' for what never was there. */
export function webOf(t: Thing): string {
  const url = [t.url, t.src].find((u) => /^https?:/.test(u)) ?? '';
  return !url ? '' : t.spot?.t !== undefined ? atMoment(url, t.spot.t) : t.kind === 'piece' && t.words && t.mime !== 'table' ? toWords(url, t.words) : url;
}
/** "Open in browser". */
export const globe = (t: Thing, cls = ''): HTMLElement => h('button', { class: `webs ${cls}`.trim(), 'aria-label': 'Open in browser', title: `Open in browser: ${webOf(t)}`, onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); outside(webOf(t)); } }, sign(SIGNS.web));

/** What "kept" is, for each kind, said where the pointer rests. */
const MEANS: Record<string, string> = { picture: 'the picture’s file is in the Outline folder', film: 'the film’s file is in the Outline folder and plays without its site', sound: 'the sound’s file is in the Outline folder', pdf: 'the PDF is in the Outline folder', file: 'the file is in the Outline folder', page: 'the page’s text is saved here, as it was read', doc: 'the document’s text is saved here', piece: 'its words are saved here' };

/** What "Keep a copy" on an item keeps: of words taken from a page of the web, that page, whose words they are; else the item itself. */
const copied = (t: Thing): Thing => { const of = t.kind === 'piece' && t.of ? mem.things.get(t.of) : undefined; return of && !of.gone && /^https?:/.test(of.url) && !['picture', 'film', 'sound', 'piece'].includes(of.kind) ? of : t; };

/** "Keep a copy": fetches it, shows how much has come, then "Kept on this computer". */
export function keeper(it: Thing, cls = ''): HTMLElement {
  const t = copied(it), from = t !== it;
  const pct = h('span.pct'), el = h('button', { class: `keeps ${cls}`.trim(), 'data-of': t.id });
  let now: Kept = { kept: !from && (!!t.file || t.kind === 'piece'), can: true, busy: false, got: 0, of: 0, why: '' }, timer = 0;
  const draw = (): void => {
    const state = now.kept ? 'kept' : now.busy ? 'busy' : now.can ? 'web' : 'never', part = now.of ? `${Math.min(99, Math.floor(now.got / now.of * 100))}%` : now.got ? `${(now.got / 1048576).toFixed(1)} MB` : '';
    const name = state === 'kept' ? (from ? 'Its page is kept on this computer' : 'Kept on this computer') : state === 'busy' ? `Fetching a copy${part ? `: ${part}` : '…'}` : state === 'web' ? (now.failed ? 'It could not be fetched. Try again' : from ? 'Keep a copy of its page' : 'Keep a copy') : 'Only on the web';
    el.dataset.state = state; el.setAttribute('aria-label', name); el.toggleAttribute('aria-disabled', state !== 'web');
    el.title = state === 'kept' ? `${name}: ${MEANS[t.kind] ?? 'it is saved here'}.` : state === 'never' ? `Only on the web. ${now.why}` : state === 'web' ? (now.failed ? `${now.said || 'It could not be fetched.'} Press to try again.` : `${name}: Outline fetches its own, so that ${MEANS[t.kind] ?? 'it is saved here'}.`) : name;
    pct.textContent = state === 'busy' ? part : '';
    el.replaceChildren(sign(state === 'kept' ? SIGNS.check : state === 'busy' ? SIGNS.busy : SIGNS.fetch), ...(state === 'busy' && part ? [pct] : []));
  };
  const ask = async (keep = false): Promise<void> => {
    clearTimeout(timer);
    const got = await copyOf(t.id, keep);
    if (!got) return;
    const was = now.busy; now = got;
    draw();
    if (now.busy) timer = window.setTimeout(() => { if (el.isConnected) void ask(); }, 400);
    // It came, or did not: the other buttons for it, here and in the other windows, say so too.
    else if (was) { again.delete(el); mem.say({ kept: t.id }); again.set(el, () => void ask()); }
  };
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (el.dataset.state === 'web') { now = { ...now, busy: true, failed: false }; draw(); void ask(true); } });
  again.set(el, () => void ask());
  draw();
  void ask();
  return el;
}
/** Both, for what is from the web; nothing for what is not. */
export const webActs = (t: Thing, cls = ''): HTMLElement[] => (webOf(t) ? [globe(t, cls), keeper(t, cls)] : []);
