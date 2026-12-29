// The other apps on this computer, as the window knows them. What they ask is answered by core/answers.ts. The window says
// which pages are in sight and where the pencil was put down, so that what they send can go where one writes; it goes where
// one of them wants a page shown; and it sends them what is on a page.
import type { Go } from '../core/answers.ts';
import type { Pencil } from '../core/place.ts';
import { mem } from './memory.ts';

const post = async <T>(path: string, what: object): Promise<T> => { const got = await (await fetch(path, { method: 'POST', body: JSON.stringify(what) })).json() as T & { error?: string }; if (got.error) throw new Error(got.error); return got; };
const tell = (what: { at?: string[]; pencil?: Pencil }): void => { void post<{ open?: Go }>('/api/open', { by: mem.window, ...what }).then(({ open }) => { if (open) goes(open); }, () => {}); };
let goes: (to: Go) => void = () => {}, sight: string | undefined, lies = '';

/** Where another app wants a page shown, `go` shows it. */
export function heeds(go: (to: Go) => void): void { goes = go; mem.onSaid((said) => { if (said.open) goes(said.open as Go); }); }
/** These are in sight now, the page that is written on first. `again`: one came back to them. */
export function inSight(at: string[], again = false): void { const now = at.join('\n'); if (now === sight && !again) return; sight = now; tell({ at }); }
/** The pencil was put down there; or with no page, nowhere any more. */
export function restsAt(at: Pencil): void { const now = JSON.stringify(at); if (now === lies) return; lies = now; tell({ pencil: at }); }
/** The window is being closed: nothing of it is in sight. */
export const outOfSight = (): void => { navigator.sendBeacon('/api/open', JSON.stringify({ by: mem.window, at: [] })); };

/** The apps something can be sent to. */
export const apps = async (): Promise<{ app: string; name: string }[]> => { try { const all = await (await fetch('/api/apps')).json() as { app: string; name: string }[]; return Array.isArray(all) ? all : []; } catch { return []; } };
/** A page or a thing, with all that is in it, for that app; it is started if it is closed. */
export const sendTo = (app: string, at: string): Promise<unknown> => post('/api/send', { to: app, at });
