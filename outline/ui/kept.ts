// Of something that came from the web: where it is on the web, and whether Outline has its own copy. A globe opens it in
// one's own browser. Beside it, a button fetches the copy (the app asks for it, as it does when a thing is taken: the page
// never goes to the site), says how much has come, and is a tick once it is here.
import type { Thing } from '../core/model.ts';
import { atMoment, toWords } from '../core/out.ts';
import { h, sign, SIGNS } from './draw.ts';
import { outside } from './shell.ts';

interface Kept { kept: boolean; can: boolean; busy: boolean; got: number; of: number; why: string; failed?: boolean }

/** Its address on the web, at the words or the moment that were taken; '' for what never was there. */
export function webOf(t: Thing): string {
  const url = [t.url, t.src].find((u) => /^https?:/.test(u)) ?? '';
  return !url ? '' : t.spot?.t !== undefined ? atMoment(url, t.spot.t) : t.kind === 'piece' && t.words && t.mime !== 'table' ? toWords(url, t.words) : url;
}
/** "Open in browser". */
export const globe = (t: Thing, cls = ''): HTMLElement => h('button', { class: `webs ${cls}`.trim(), 'aria-label': 'Open in browser', title: `Open in browser: ${webOf(t)}`, onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); outside(webOf(t)); } }, sign(SIGNS.web));

/** What "kept" is, for each kind, said where the pointer rests. */
const MEANS: Record<string, string> = { picture: 'the picture’s file is in the Outline folder', film: 'the film’s file is in the Outline folder and plays without its site', sound: 'the sound’s file is in the Outline folder', pdf: 'the PDF is in the Outline folder', file: 'the file is in the Outline folder', page: 'the page’s text is saved here, as it was read', doc: 'the document’s text is saved here', piece: 'its words are saved here' };

/** "Keep a copy": fetches it, shows how much has come, then "Kept on this computer". */
export function keeper(t: Thing, cls = ''): HTMLElement {
  const pct = h('span.pct'), el = h('button', { class: `keeps ${cls}`.trim() });
  let now: Kept = { kept: !!t.file || t.kind === 'piece', can: true, busy: false, got: 0, of: 0, why: '' }, timer = 0;
  const draw = (): void => {
    const state = now.kept ? 'kept' : now.busy ? 'busy' : now.can ? 'web' : 'never', part = now.of ? `${Math.min(99, Math.floor(now.got / now.of * 100))}%` : now.got ? `${(now.got / 1048576).toFixed(1)} MB` : '';
    const name = state === 'kept' ? 'Kept on this computer' : state === 'busy' ? `Fetching a copy${part ? `: ${part}` : '…'}` : state === 'web' ? (now.failed ? 'It could not be fetched. Try again' : 'Keep a copy') : 'Only on the web';
    el.dataset.state = state; el.setAttribute('aria-label', name); el.toggleAttribute('aria-disabled', state !== 'web');
    el.title = state === 'kept' ? `Kept on this computer: ${MEANS[t.kind] ?? 'it is saved here'}.` : state === 'never' ? `Only on the web. ${now.why}` : state === 'web' ? `${name}: Outline fetches its own, so that ${MEANS[t.kind] ?? 'it is saved here'}.` : name;
    pct.textContent = state === 'busy' ? part : '';
    el.replaceChildren(sign(state === 'kept' ? SIGNS.check : state === 'busy' ? SIGNS.busy : SIGNS.fetch), ...(state === 'busy' && part ? [pct] : []));
  };
  const ask = async (keep = false): Promise<void> => {
    clearTimeout(timer);
    try { now = await (await fetch(`/api/${keep ? 'keep' : 'kept'}?id=${encodeURIComponent(t.id)}`, keep ? { method: 'POST' } : {})).json() as Kept; } catch { return; }
    draw();
    if (now.busy) timer = window.setTimeout(() => { if (el.isConnected) void ask(); }, 400);
  };
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (el.dataset.state === 'web') { now = { ...now, busy: true, failed: false }; draw(); void ask(true); } });
  draw();
  void ask();
  return el;
}
/** Both, for what is from the web; nothing for what is not. */
export const webActs = (t: Thing, cls = ''): HTMLElement[] => (webOf(t) ? [globe(t, cls), keeper(t, cls)] : []);
