// The small program a browser starts for an extension that was let in, and that stands between the two. What the extension
// says comes in here, each message with its length before it (browsers call that native messaging), and goes over the wire
// to Outline; the answer goes back the same way.
//
// An extension is open to every page one visits. So only what is on the lists below goes in, and only that comes out: it
// puts something here, sees where that can be and what was kept from a page, and has a page shown. What one wrote stays
// here, and so does where anything is kept. Outline's folder is never opened from here: the system would ask the person
// whether the browser may. While Outline is closed there is the menu it left, and what is sent waits for it on the wire.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { endianness } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { dayOf, LATER } from './bits.ts';
import { cutOf } from './given.ts';
import { extensionIn, LEFT, letIn, MENU, nameOnWire } from './extension.ts';
import { ownDir } from './home.ts';
import { Wire, wireDir, type Message, type Reply } from './wire.ts';

/** With Outline closed one writes nowhere: what goes “here” is saved for later, on the day it is sent. */
const today = (): Some => ({ at: `d:${dayOf(Date.now())}`, name: LATER, later: true });
/** The menu Outline left may be of another day: today is another page since then, and nothing is on it yet. */
const now = (p: Some): Some => { const day = today(); return !String(p.at).startsWith('d:') ? p : p.at === day.at ? { ...p, ...day } : day; };

/** A browser takes no longer answer than this, and closes the line at one. */
const LONGEST = 1_000_000;
/** More than this does not go over the wire in one piece: what is in a file goes as a file, and of words there are never so many. */
const LARGE = 8 << 20, MOST = 15 << 20;
const LITTLE = endianness() === 'LE', words = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** Each message, as it was put together: four bytes for its length, then that many of JSON. */
export async function *messages(from: Readable): AsyncGenerator<unknown> {
  let had: Buffer[] = [], size = 0, want = -1;
  for await (const part of from as AsyncIterable<Buffer>) {
    had.push(part); size += part.length;
    while (size >= (want < 0 ? 4 : want)) {
      const all = had.length === 1 ? had[0] : Buffer.concat(had), n = want < 0 ? 4 : want, own = all.subarray(0, n);
      had = [all.subarray(n)]; size -= n;
      if (want < 0) { want = LITTLE ? own.readUInt32LE() : own.readUInt32BE(); continue; }
      want = -1;
      let m: unknown;
      try { m = JSON.parse(own.toString('utf8')); } catch { m = null; }
      yield m;
    }
  }
}
export function framed(v: unknown): Buffer {
  const text = Buffer.from(JSON.stringify(v)), head = Buffer.alloc(4);
  if (LITTLE) head.writeUInt32LE(text.length); else head.writeUInt32BE(text.length);
  return Buffer.concat([head, text]);
}

type Some = Record<string, unknown>;
const list = (s: string): string[] => s.split(' '), only = (v: unknown, keys: string[]): Some => (v && typeof v === 'object' ? Object.fromEntries(keys.filter((k) => (v as Some)[k] !== undefined).map((k) => [k, (v as Some)[k]])) : {}), each = (v: unknown, keys: string[]): Some[] => (Array.isArray(v) ? v.map((x) => only(x, keys)) : []);
const THING = list('at kind title text by site url src mime w h secs spot made'), STANDS = list('at page name');
/** What can be asked, what can be said with it, and what is heard of the answer. */
const CAN: Record<string, { say: string[]; hear: (r: Reply) => Some }> = Object.assign(Object.create(null), {
  put: { say: list('to under here text md html url src data name kind quote quoteMd turns tint title by about lines t end from spot when id again as'), hear: (r) => only(r, list('at thing page name gone waiting cut')) },
  change: { say: list('id text done when'), hear: (r) => only(r, list('at waiting')) },
  'take back': { say: list('id when'), hear: (r) => only(r, list('waiting')) },
  // `id`: what the first line it becomes is to be called, should it land here: the name the same thing would have by “put”.
  carry: { say: list('text quote quoteMd turns url src title tint about by from spot id kind t end'), hear: () => ({}) },
  places: { say: list('most'), hear: (r) => ({ ...(r.here ? { here: only(r.here, list('at name hue under later')) } : {}), places: Array.isArray(r.places) ? (r.places as Some[]).map((p) => ({ ...only(p, list('at name hue used later')), ...(Array.isArray(p.heads) ? { heads: each(p.heads, list('at name depth')) } : {}) })) : [], ...(r.closed ? { closed: true } : {}) }) },
  read: { say: list('at ids'), hear: (r) => ({ ...(Array.isArray(r.mine) ? { mine: each(r.mine, list('id at page name')) } : {}), ...only(r, ['at']), ...(r.thing ? { thing: only(r.thing, THING) } : {}), pieces: Array.isArray(r.pieces) ? (r.pieces as Some[]).map((p) => ({ ...only(p, THING), in: each(p.in, STANDS) })) : [], in: each(r.in, STANDS) }) },
  open: { say: list('at as'), hear: (r) => only(r, list('at waiting')) },
} satisfies typeof CAN);

const web = (v: unknown): boolean => v === undefined || v === null || v === '' || (typeof v === 'string' && /^https?:\/\//i.test(v));
/** What it says, without what it may not say; or why it cannot be asked. */
export function asked(m: Some): Message {
  const can = CAN[String(m.do)], say = can && only(m, can.say), no = (why: string): never => { throw new Error(why); };
  if (!say) return no(`An extension cannot ask for “${words(m.do, 40)}”. It can: ${Object.keys(CAN).join(', ')}.`);
  if (m.do === 'put' || m.do === 'carry') {
    if (m.file !== undefined) no('An extension names no file on this computer. It sends what is in one as “data”.');
    if (![m.url, m.src, (m.from as Some | undefined)?.url].every(web)) no('An address has to be one on the web.');
    if (say.from !== undefined) say.from = only(say.from, list('url title by'));
  }
  if ((m.do === 'change' || m.do === 'take back') && (typeof m.id !== 'string' || !m.id)) no('An extension changes only what it put here, by the “id” it gave that.');
  if (m.do === 'read' && !(Array.isArray(m.ids) ? web(m.at) : m.at && web(m.at))) no('An extension reads what was kept from a page of the web, by the address of that, and nothing else.');
  return { ...say, do: String(m.do) };
}
/** As much of a long answer as a browser takes: of the outlines those worked on last with their headings, of the passages those taken last. */
export function fitted(r: Some): Some {
  const long = (x: unknown): number => Buffer.byteLength(JSON.stringify(x));
  if (long(r) <= LONGEST) return r;
  const key = Array.isArray(r.places) ? 'places' : 'pieces', all = r[key] as Some[], out: Some[] = [];
  if (!Array.isArray(all)) throw new Error('The answer is longer than a browser takes.');
  let left = LONGEST - 1000 - long({ ...r, [key]: [] });
  // The names first, of as many as there is room for; then the headings.
  for (const { heads: _, ...x } of key === 'places' ? all : all.toReversed()) { const n = long(x) + 1; if (n > left) break; left -= n; out.push(x); }
  if (key === 'pieces') out.reverse(); else for (const [i, x] of out.entries()) { const { heads } = all[i], n = heads ? long(heads) + 9 : 0; if (n > left) break; left -= n; if (heads) x.heads = heads; }
  return { ...r, [key]: out, more: true };
}

/** Until the browser closes it. `args`: who it was started for, as each browser says that. `own`: the folder of this computer's settings. */
export async function relay(args: string[], input: Readable = process.stdin, output: Writable = process.stdout, dir = wireDir(), own = ownDir()): Promise<void> {
  // What this one starts is a program with a window again, also where it runs on Outline's own.
  delete process.env.ELECTRON_RUN_AS_NODE;
  const id = args.map(extensionIn).find(Boolean) ?? '', app = nameOnWire(id), card = join(dir, `${app}.json`), running = new Set<Promise<void>>();
  let name = 'An extension of the browser', wire: Wire | null = null, ready: Promise<unknown> = Promise.resolve();
  try { name = words(JSON.parse(readFileSync(card, 'utf8')).name, 60) || name; } catch { /* it has not said yet */ }
  /** Its name, for Outline to say where things came from; also for what waits until Outline is open. */
  const called = (said: string): void => { if (!said || (said === name && existsSync(card))) return; name = said; mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(card, JSON.stringify({ app, name, takes: [] }), { mode: 0o600 }); ready = Promise.all(running).then(() => { wire?.close(); wire = null; }); };
  const ask = async (m: Message): Promise<Reply> => {
    const line = wire ??= new Wire({ app, name, takes: [] }, () => {}, dir);
    try { return await line.ask('outline', m, 60_000); } catch (e) {
      const why = e instanceof Error ? e.message : '';
      // What has a name of its own can be sent twice, and is there once.
      if (!/is not running$/.test(why) && !(/ closed$/.test(why) && (m.id || m.do === 'places' || m.do === 'open'))) throw e;
      if (m.do === 'places') { let all: Some = {}; try { all = JSON.parse(readFileSync(join(own, MENU), 'utf8')) as Some; } catch { /* nobody was let in when it was open last */ } return { here: today(), places: (Array.isArray(all.places) ? all.places as Some[] : []).map(now).slice(0, Number(m.most) || Infinity), closed: true }; }
      if (m.do === 'read') throw new Error('Outline is closed.');
      // With no window there is nothing it could land in.
      if (m.do === 'carry') return {};
      if (!line.known().some((c) => c.app === 'outline')) throw new Error('Outline was never open on this computer. Open it once: then it takes what is sent.');
      // What waits will be cut as it would be now: the sender hears it at once.
      const cut = m.do === 'put' ? cutOf(m) : [];
      return { ...await line.send('outline', m.do === 'put' && /^here$/i.test(String(m.to)) ? { ...m, to: today().at as string } : m, m.do === 'open'), ...(cut.length ? { cut } : {}) };
    }
  };
  const answer = async (said: unknown): Promise<void> => {
    const m = (said && typeof said === 'object' && !Array.isArray(said) ? said : {}) as Some, back = (r: Some): void => { output.write(framed({ ...r, ...(m.n === undefined ? {} : { n: m.n }) })); };
    try {
      if (!letIn(own).includes(id)) throw new Error('This extension was not let in. That is done in Outline’s settings, where it is kept.');
      if (typeof m.do !== 'string') { called(words(m.name, 60)); back({ name: 'Outline' }); return; }
      const now = asked(m);
      // Outline may be closed in the middle of it. With a name it can be sent once more, and is there once.
      if (now.do === 'put' && now.id === undefined && now.as === undefined) Object.assign(now, { id: randomUUID() }, now.url || now.data || now.quote ? {} : { lines: true });
      await ready;
      if (typeof now.data === 'string' && now.data.length > LARGE) {
        const at = join(own, LEFT, `${randomUUID()} ${words(now.name, 80).replace(/[\\/:]/g, ' ') || 'file'}`);
        mkdirSync(join(own, LEFT), { recursive: true, mode: 0o700 }); writeFileSync(at, Buffer.from(now.data, 'base64'), { mode: 0o600 });
        delete now.data; delete now.name; Object.assign(now, { file: at, move: true });
      }
      if (Object.values(now).reduce((n: number, v) => n + (typeof v === 'string' ? v.length : 0), 0) > MOST) throw new Error('That is more than fits in one message. Words can be 15 MB; a picture or a film goes as “data”.');
      back(fitted(CAN[now.do].hear(await ask(now))));
    } catch (e) { back({ error: e instanceof Error ? e.message : String(e) }); }
  };
  for await (const m of messages(input)) { const now = answer(m).finally(() => running.delete(now)); running.add(now); }
  await Promise.all(running);
  (wire as Wire | null)?.close();
}
