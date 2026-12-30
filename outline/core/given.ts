// What another program may have put here, whether it comes over the wire or lies as a file in the folder In: nothing but
// what is on this list, and each of it what it has to be.
import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { idOf } from './bits.ts';
import { clean, mdOf, MOST_MD, MOST_WORDS, turnsOf, type ThingKind } from './model.ts';
import type { Put } from './outline.ts';
import type { Message } from './wire.ts';

/** Who asks: the name it goes by on the wire, and what people call it. */
export interface Asker { app: string; name: string }

export const no = (why: string): never => { throw new Error(why); };
export const says = (m: Record<string, unknown>, k: string): string | undefined => { const v = m[k]; return v === undefined || v === null || v === '' ? undefined : typeof v === 'string' ? v : no(`“${k}” has to be words.`); };
export const time = (v: unknown): number | undefined => { const at = v === undefined || v === null ? undefined : typeof v === 'number' ? v : Date.parse(String(v)); return at === undefined || Number.isFinite(at) ? at : no('“when” has to be a time: 2026-12-26T09:30:00Z, or in thousandths of a second.'); };
/**
 * What an app calls something of its own, as a name for a line here: no two apps ever mean the same line. What an extension
 * of a browser sends has the name it has in the list such a one writes in a folder (sent.ts): sent both ways, it is there once.
 */
export const own = (from: Asker, id: unknown): string => (typeof id !== 'string' || !id || id.length >= 1000 ? no('“id” has to be words, whatever you call it by.') : from.app.startsWith('ext-') && /^[A-Za-z0-9_-]{8,36}$/.test(id) ? `s${id}` : idOf(`${from.app} ${id}`));
/** What an address leads to, when who sends it knows: else that is found out. */
const KINDS: ThingKind[] = ['picture', 'film', 'sound', 'page', 'pdf'];

/**
 * What of a passage that was sent is not kept as it came, for the sender to know: `quote` when its plain words were cut
 * (at 100,000 characters), `quoteMd` and `turns` when they were left out whole as too long (WIRE.md, “put”).
 */
export function cutOf(m: Record<string, unknown>): string[] {
  if (typeof m.quote !== 'string' || !m.quote) return [];
  const turns = Array.isArray(m.turns) && m.turns.some((x) => x && typeof x === 'object' && typeof (x as { md?: unknown }).md === 'string' && (x as { md: string }).md.trim());
  return [...(m.quote.length > MOST_WORDS ? ['quote'] : []), ...(typeof m.quoteMd === 'string' && m.quoteMd.length > MOST_MD ? ['quoteMd'] : []), ...(turns && !turnsOf(m.turns)?.length ? ['turns'] : [])];
}

export function given(m: Message, from: Asker): Put {
  const p: Record<string, unknown> = {}, file = says(m, 'file'), of = m.from && typeof m.from === 'object' ? m.from as Record<string, unknown> : null, spot = m.spot === undefined ? undefined : clean('line', { at: m.spot }).at;
  for (const k of ['to', 'under', 'text', 'md', 'html', 'rtf', 'url', 'src', 'file', 'data', 'name', 'kind', 'quote', 'title', 'by', 'about']) p[k] = says(m, k);
  if (KINDS.includes(p.kind as ThingKind)) { p.what = p.kind; p.kind = undefined; }
  for (const k of ['t', 'end']) if (m[k] !== undefined && m[k] !== null) p[k] = Number.isFinite(m[k]) ? m[k] : no(`“${k}” has to be a number of seconds.`);
  if (file && !(isAbsolute(file) && existsSync(file))) no(`There is no such file: ${file}`);
  // How a passage was formatted where it was taken, and whose words they are in a chat: only beside its plain words.
  if (p.quote) { const md = mdOf(m.quoteMd), turns = turnsOf(m.turns); if (md?.trim()) p.quoteMd = md; if (turns?.length) p.turns = turns; }
  if (of) p.from = { url: says(of, 'url'), title: says(of, 'title'), by: says(of, 'by') };
  if (m.as !== undefined) p.as = m.as === 'outline' ? 'outline' : no('“as” can only be “outline”.');
  if (m.id !== undefined) Object.assign(p, { id: own(from, m.id), one: true, then: true });
  if (m.spot !== undefined) p.spot = spot ?? no('“spot” has to say where: { exact, before, after }, { x, y } or { t }.');
  if (m.tint !== undefined) p.tint = clean('thing', { tint: [says(m, 'tint')?.toLowerCase()] }).tint?.[0] ?? no('“tint” has to be a colour: #cfe0f5.');
  if (m.move === true) p.move = true;
  if (m.again === true) p.again = true;
  if (m.lines === true) p.lines = true;
  return { ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)), at: time(m.when), ...(from.name ? { via: from.name } : {}) };
}

const web = (v: unknown): string => (typeof v === 'string' && v.length < 8000 && /^https?:\/\/[^\s/]/i.test(v) && URL.canParse(v) ? v : '');
/** What Outline 2 calls a thing, and what it is here. */
const THEIRS: Record<string, Put['what'] | ''> = Object.assign(Object.create(null), { text: '', quote: '', code: '', link: '', image: 'picture', video: 'film', audio: 'sound', pdf: 'pdf' });

/**
 * A clip: one file that says what it brings, where that is from and where it belongs, in the words one uses on the wire;
 * or as Outline 2 and its extension write one. Null when it is some other file. The folder it lies in may be one that
 * others can write in, so no file of this computer is named in it: `asset` is only the name of one that lies where Outline 2
 * puts its pictures. `name`: what the outline it goes to is called, for one who does not know it by its other name.
 */
export function clipIn(v: unknown): { put: Put; asset: string; name: string } | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const m = v as Record<string, unknown>, word = (k: string): string => (typeof m[k] === 'string' ? (m[k] as string).trim() : '');
  if (m.do === 'put') {
    const app = word('app').replace(/\s+/g, ' ').slice(0, 60), of = (m.from && typeof m.from === 'object' ? m.from : {}) as Record<string, unknown>;
    if (m.file !== undefined) no('A clip brings what is in a file as “data”. It cannot name one on this computer.');
    for (const a of [m.url, m.src, of.url]) if (a && !web(a)) no(`This is not an address on the web: ${String(a).slice(0, 80)}`);
    const { as: _, ...p } = given({ ...m, move: undefined, as: undefined } as unknown as Message, { app, name: app });
    return { put: p, asset: '', name: '' };
  }
  const kind = word('kind'), what = THEIRS[kind], text = word('text'), url = web(m.url), asset = /^[\w-][\w.-]{0,200}$/.test(word('asset')) ? word('asset') : '';
  if (what === undefined || !(text || url || asset) || !['created', 'source', 'outline', 'note'].some((k) => k in m)) return null;
  const title = word('title'), note = word('note'), page = web(m.source), from = page ? { url: page, ...(title ? { title } : {}) } : undefined, own = { ...(title ? { title } : {}), ...(note ? { text: note, lines: true } : {}) };
  const put: Put = asset ? { ...own, ...(from ? { from } : {}), ...(text ? { about: text } : {}), ...(what ? { what } : {}) }
    : from && text && /^(quote|text)$/.test(kind) ? { quote: text, from, ...(note ? { text: note, lines: true } : {}) }
      : url ? { ...own, ...(what && page ? { url: page, src: url } : { url }), ...(text ? { about: text } : {}), ...(what ? { what } : {}) }
        : kind === 'code' ? { md: `${'```'}\n${text}\n${'```'}${note ? `\n\n${note}` : ''}` } : { text: note ? `${text}\n\n${note}` : text };
  const to = word('outline') ? `l:${word('outline')}` : word('outlineTitle'), under = word('under'), { created } = m;
  return { put: { ...put, ...(to ? { to } : {}), ...(under ? { under } : {}), ...(typeof created === 'number' && Number.isFinite(created) ? { at: created } : {}) }, asset, name: word('outlineTitle') };
}
/** It is only words: nothing is made of it but lines, and nobody is asked for anything. */
export const isWords = (p: Put): boolean => !(p.url || p.src || p.file || p.data || p.quote || p.html || p.rtf || (p.md && /!\[|<img/i.test(p.md)));
