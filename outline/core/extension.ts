// An extension of a browser that the person at this computer let in: how it is called, by the browser and on the wire, and
// whether it still is. The small program that stands between the two (relay.ts) needs no more of Outline than this.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What an extension calls Outline, to have the line to it opened. */
export const HOST = 'outline.wire';
/** What there is to choose from while Outline is closed: it leaves that beside its settings, for those that were let in. */
export const MENU = 'places.json';
/** What was too large to go over the wire lies there, beside the settings, until Outline takes it. */
export const LEFT = 'left';

/** Firefox calls an extension by a name with an @ in it, or by a number in braces; the others by 32 letters. */
export const isFox = (id: string): boolean => /[@{]/.test(id);
/** The extension someone means: what the browser calls it, or an address with that in it; '' when it is neither. */
export function extensionIn(said: unknown): string {
  const s = typeof said === 'string' ? said.trim() : '';
  return /(?:^|[^a-z0-9])([a-p]{32})(?![a-z0-9])/.exec(s)?.[1] ?? (/^(?:\{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\}|[\w.+-]{0,64}@[\w.-]{1,64})$/i.test(s) ? s : '');
}
export const extensionsIn = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map(extensionIn).filter(Boolean))].slice(0, 40) : []);
/** What it goes by on the wire: always the same, whatever it says of itself. No other app has a name that begins so. */
export const nameOnWire = (id: string): string => `ext-${id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 26).replace(/-+$/, '')}`;
/** Whether one that asks on the wire may: any app of this computer, and of the extensions those that are let in. */
export const mayAsk = (app: string, ids: string[]): boolean => !app.startsWith('ext-') || ids.some((id) => nameOnWire(id) === app);
/** Those that are let in, as that is written down at this moment. `own`: the folder of this computer's settings. */
export function letIn(own: string): string[] { try { return extensionsIn((JSON.parse(readFileSync(join(own, 'own.json'), 'utf8')) as { extensions?: unknown }).extensions); } catch { return []; } }
