// What Outline's window asks of it, as requests and answers. The app's window and a browser use the same ones.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { hubAt, hubTo } from './bits.ts';
import { partOf, serveFile, sniff, startOf } from './files.ts';
import { onAndOn } from './moving.ts';
import { theirs } from './take.ts';
import { get } from './get.ts';
import type { Own } from './home.ts';
import type { Outline, Put } from './outline.ts';
import { Sender } from './send.ts';
import { Transform } from 'node:stream';
import { mdOf, turnsOf, type Op, type Turn } from './store.ts';
import { told, type Told } from './both.ts';

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', mjs: 'text/javascript', wasm: 'application/wasm', map: 'application/json' };
/** The page may show and play what is kept here and nothing else; it can run only its own code and send nothing out. */
const PAGE = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; base-uri 'none'; form-action 'none'";

export type Handler = (req: Request) => Promise<Response>;
/** Requests other parts of the app add: the hub's documents, the shell's windows. */
export type More = (path: string, req: Request, url: URL) => Promise<Response | null> | Response | null;

export function api(o: Outline, dist: string, more: More[] = []): Handler {
  const sender = new Sender(o, dist);
  o.store.onTrouble = (trouble) => tellWindows(o, { trouble });
  o.taker.onMake = () => tellWindows(o, { make: o.taker.toMake.size });
  // Something was added whose page is not kept: a window that is in sight asks whether to keep a copy. With none, nothing is asked.
  o.taker.onAsk = (id) => tellWindows(o, { ask: id });
  o.onShut = (shut) => tellWindows(o, { shut }); o.onFound = () => tellWindows(o, { found: true }); o.onCame = (came) => tellWindows(o, { came, unseen: o.unseen.now });
  o.unseen.onChange = () => tellWindows(o, { unseen: o.unseen.now });
  const follow = (by: string): Response => {
    let off = (): void => {};
    const body = new ReadableStream<Uint8Array>({
      start(to) {
        const text = new TextEncoder(), say = (v: unknown): void => { try { to.enqueue(text.encode(`${JSON.stringify(v)}\n`)); } catch { off(); } };
        const stop = [o.store.on((c) => say({ from: c.from, rows: c.rows })), hear(o, say, by)], beat = setInterval(() => say({}), 25_000);
        off = () => { clearInterval(beat); for (const s of stop) s(); off = () => {}; };
        say({ make: o.taker.toMake.size, trouble: o.store.failed });
      },
      cancel() { off(); },
    });
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
  };

  return async (req) => {
    const url = new URL(req.url), path = decodeURIComponent(url.pathname), q = url.searchParams, post = req.method === 'POST';
    try {
      if (path === '/api/all') {
        const rows: string[] = [JSON.stringify({ own: o.settings.now, home: o.home, shut: [...o.shut], unseen: o.unseen.now, today: Date.now(), active: o.store.active.all })];
        for (const r of o.store.all()) rows.push(JSON.stringify(r));
        return new Response(rows.join('\n'), { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
      }
      if (path === '/api/follow') return follow(q.get('by') ?? '');
      if (path === '/api/change' && post) { const { from, ops } = await req.json() as { from: string; ops: Told[] }; told(o.store, ops, from); return json({ ok: true, failed: o.store.failed }); }
      if (path === '/api/put' && post) { const p = await req.json() as Put; return json(p.as === 'outline' ? await o.outline(p) : await o.put(p)); }
      if (path === '/api/take' && post) return json({ id: await take(o, req, q) });
      if (path === '/api/piece' && post) { const p = await req.json() as { words: string; from: object; spot?: object; code?: string; table?: boolean; tint?: string; about?: string; md?: string; turns?: Turn[] }, id = p.md || p.turns ? o.piece(p.words, p.from, '', p.spot, undefined, undefined, undefined, false, { md: mdOf(p.md), turns: turnsOf(p.turns) }) : o.piece(p.words, p.from, '', p.spot, p.code, ...(p.table ? ['table'] : [])); o.marks(id, p); return json({ id }); }
      if (path === '/api/find') return json(await o.find(q.get('q') ?? '', Number(q.get('n')) || 60));
      if (path === '/api/near' && post) { const { text, not } = await req.json() as { text: string; not: string[] }; await o.ready(); return json([...o.near(text, not), ...await o.hub.near(text, not.flatMap((k) => hubAt(k[0] === 't' ? o.store.things.get(k.slice(2))?.url ?? '' : '')?.path ?? []))]); }
      if (path === '/api/unsaid') { await o.ready(); return json(o.unsaid(q.get('page') ?? '')); }
      if (path === '/api/alike') return json(o.finder.alike(`t:${q.get('id')}`));
      if (path === '/api/history') return json(await o.store.history('line', q.get('line') ?? ''));
      if (path === '/api/past') return new Response((await o.store.past(q.get('page') ?? '')).map((r) => JSON.stringify(r)).join('\n'), { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
      if (path === '/api/own' && post) { const said = await req.json() as Partial<Own>; o.settings.set(said); if (said.shares !== undefined || said.paused !== undefined) o.sent.again(); tellWindows(o, { own: o.settings.now }); return json(o.settings.now); }
      if (path === '/api/make') { const id = [...o.taker.toMake][0]; if (id) o.taker.toMake.delete(id); const t = o.store.things.get(id ?? ''); return json(t ? { id, face: existsSync(o.taker.face(t.id)), kind: t.kind } : {}); }
      // A film would not play in a window. Why goes to the app's own notes; one that is kept here is measured against where it is from.
      if (path === '/api/short' && post) { const t = o.store.things.get(q.get('id') ?? ''); if (t && !o.isShut(t.id)) { o.taker.onFail(t.id, `would not play: ${(q.get('why') ?? '').replace(/[^\w ]/g, '').slice(0, 70)}`); void o.taker.recheck(t).catch(() => {}); } return json({}); }
      // Whether Outline has its own copy of something from the web; asked to, it fetches one, as it does when a thing is taken.
      if (path === '/api/kept' || (path === '/api/keep' && post)) { const t = o.store.things.get(q.get('id') ?? ''); if (!t || o.isShut(t.id)) return json({ kept: false, can: false, busy: false, got: 0, of: 0, why: '' }); if (post) o.taker.keep(t); return json({ ...o.taker.kept(t), failed: o.taker.failed(t.id), said: o.taker.whyNot(t.id) }); }
      if (path === '/api/says' && post) { o.says(q.get('id') ?? '', await req.text()); return json({}); }

      const [, part, id] = path.split('/'), t = o.store.things.get(id);
      // Of what is locked in the hub, and of what was taken out of it, nothing is given out.
      if (t && !post && /^(thing|face|small|read)$/.test(part) && o.isShut(id)) return part === 'read' ? json({ text: '', type: 'html', base: '' }) : json({ error: 'not here' }, 404);
      if (part === 'thing' && t) {
        // Only a picture, a film or a sound is passed on from its site. A page, a PDF or a file known by its address waits for "Keep a copy": it is not asked of its site for being shown.
        const src = t.kind === 'picture' || t.kind === 'film' || t.kind === 'sound' ? t.src || t.url : '';
        // Asked for from where it is, also when it is kept here: a film that began so goes on so, and one whose copy will not play has this to fall back on.
        if (q.has('src') && /^https?:/.test(src)) { o.taker.want(t); return await remote(src, req, o.taker.get, (why) => o.taker.onFail(t.id, why)); }
        const own = await o.taker.sought(t);
        // Asked to stand still, one that moves is its small copy.
        if (own && q.has('still') && await o.taker.moves(t, own) && existsSync(join(o.taker.small, t.id))) return serveFile(join(o.taker.small, t.id), 'image/webp', req);
        if (own && existsSync(own)) { const as = q.has('drawn') ? await o.taker.drawn(t, own) : own; return as ? serveFile(as, as === own ? t.mime : 'image/jpeg', req) : json({ error: 'nothing here can draw it' }, 415); }
        if (!/^https?:/.test(src)) return json({ error: 'not here' }, 404);
        o.taker.want(t);
        return await remote(src, req, o.taker.get, (why) => o.taker.onFail(t.id, why));
      }
      if (part === 'face' && t) return serveFile(o.taker.face(t.id), sniff(await readFile(o.taker.face(t.id))).mime, req);
      if (part === 'small' && t) {
        const at = join(o.taker.small, t.id);
        // Of a document of the hub's that is gone there is no picture either.
        if (!post) {
          const own = theirs(t) || (t.kind === 'picture' && !q.has('still')) ? await o.taker.sought(t) : null;
          if (theirs(t) && o.hub.on && !own) return json({ error: 'not here' }, 404);
          if (!existsSync(at)) o.taker.again(t);
          // One that moves is given as it is: its small copy stands still.
          return own && !q.has('still') && await o.taker.moves(t, own) ? serveFile(own, t.mime, req) : serveFile(at, 'image/webp', req);
        }
        await mkdir(o.taker.small, { recursive: true });
        const data = Buffer.from(await req.arrayBuffer());
        if (data.length) await writeFile(at, data);
        const said = JSON.parse(req.headers.get('x-said') ?? '{}') as Record<string, unknown>;
        // A site's own picture (its mark, or the one it gives for every address) is no picture of the item: face.ts.
        const sites = data.length ? await o.taker.sitesOwn(t.id).catch(() => []) : [];
        o.store.change([['thing', t.id, { ...said, thumb: data.length && !sites.includes(t.id) ? Date.now() : 1 }], ...sites.filter((id) => id !== t.id && (o.store.things.get(id)?.thumb ?? 0) > 1).map((id) => ['thing', id, { thumb: 1 }] as ['thing', string, { thumb: number }])]);
        return json({});
      }
      if (part === 'read' && t) return json(await o.taker.text(t));
      // A picture that stands in a document of the hub's, or is one.
      if (part === 'hub') { const f = await o.hub.shows(path.slice(5)); return f ? serveFile(f.real, f.mime, req, { 'cache-control': 'no-cache' }) : json({ error: 'not here' }, 404); }
      // A picture of a page or a document that is being read: fetched by us, so its site learns nothing of where it is seen.
      if (path === '/web' && /^https?:/i.test(q.get('u') ?? '')) { const got = await remote(q.get('u')!, req); if (got.status === 200) got.headers.set('cache-control', 'private, max-age=604800'); return got; }
      const sent = await sender.answer(path, req, url);
      if (sent) return sent;
      for (const m of more) { const r = await m(path, req, url); if (r) return r; }

      // The page itself.
      const file = resolve(dist, path === '/' ? 'index.html' : `.${path}`);
      if (!file.startsWith(resolve(dist) + sep) || !existsSync(file)) return json({ error: 'nothing here' }, 404);
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': `${TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-cache', 'content-security-policy': PAGE, 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' } });
    } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); }
  };
}

/** Parts of the app that have something to say to the windows besides changes: that the folder is being moved, that a page is asked for by another app. */
const speakers = new WeakMap<Outline, Map<(v: unknown) => void, string>>();
function hear(o: Outline, say: (v: unknown) => void, by: string): () => void { const all = speakers.get(o) ?? new Map(); speakers.set(o, all.set(say, by)); return () => all.delete(say); }
export const isOpen = (o: Outline, one: string): boolean => [...speakers.get(o)?.values() ?? []].includes(one);
/** Said to all of them, or to that `one`. Whether any heard it. */
export function tellWindows(o: Outline, v: unknown, one?: string): boolean {
  let heard = false;
  for (const [say, by] of speakers.get(o) ?? []) if (one === undefined || by === one) { say(v); heard = true; }
  return heard;
}

/** A file dropped on the page, or an address, a path, a picture on the clipboard. */
async function take(o: Outline, req: Request, q: URLSearchParams): Promise<string> {
  if (/json/.test(req.headers.get('content-type') ?? '')) {
    const { url, path, hint, ours, html, face, until } = await req.json() as { url?: string; path?: string; hint?: object; ours?: boolean; html?: string; face?: string; until?: string };
    if (path) return o.taker.file(path, hint, ours === true && resolve(path).startsWith(join(o.settings.dir, 'from-the-web') + sep));
    // A document of the hub's is looked at first, for what it is called.
    const beside = hubAt(url ?? '');
    if (beside && !await o.hub.get(beside.path)) { const moved = await o.hub.moved(beside.path); if (!moved) throw new Error(o.hub.on ? 'That is not in the hub’s folder.' : 'The hub’s folder is not on this computer.'); return o.taker.url(hubTo(moved.path), hint); }
    return o.taker.url(url ?? '', hint, html ? { html, face: face ? Buffer.from(face.slice(face.indexOf(',') + 1), 'base64') : undefined } : undefined, undefined, false, until);
  }
  return o.taker.bytes(Buffer.from(await req.arrayBuffer()), q.get('name') ?? '', req.headers.get('content-type') ?? '', Object.fromEntries(['url', 'src', 'title', 'about', 'by', 'via'].flatMap((k) => (q.get(k) ? [[k, q.get(k)!]] : []))));
}

/**
 * A film or picture that is not kept here, passed on from where it is: the page itself never goes there. A part that was
 * asked for is given as that part or not at all: the app's window takes what comes for what it asked, and would play the
 * beginning of a film in the middle of it. `ask`: how the web is asked, where this is tried out.
 */
export async function remote(src: string, req: Request, ask: typeof get = get, fail: (why: string) => void = () => {}): Promise<Response> {
  // A film that stands still reads nothing: its line is held for two minutes, not twenty seconds, and let go when the window does.
  const { range, piece } = partOf(req), from = startOf(range), got = await ask(src, { range: range || undefined, wait: range ? 120_000 : 20_000 }), headers: Record<string, string> = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" };
  // Let go of while the site was still to answer: its line is not left open for nobody.
  if (req.signal.aborted) { got.stop(); return json({ error: 'gone' }, 499); }
  // What the site said, for the log: a number or a word, never the address.
  if (!/^(image|video|audio)\/|pdf|octet-stream/.test(got.type)) { got.stop(); fail(got.status >= 400 ? `site ${got.status}` : 'site sent text'); return json({ error: `this is ${got.type}` }, 415); }
  const { Readable } = await import('node:stream');
  let body = got.body as import('node:stream').Readable, status = got.status;
  for (const k of ['content-type', 'content-range', 'accept-ranges'] as const) if (got.headers[k]) headers[k] = String(got.headers[k]);
  if (got.size) headers['content-length'] = String(got.size);
  if (from && status === 206 && Number(/^bytes (\d+)-/.exec(headers['content-range'] ?? '')?.[1] ?? -1) !== from) { got.stop(); return json({ error: 'another part than was asked for' }, 502); }
  if (from && status === 200) {
    // All of it came, where a part was asked for: what stands before that part is let pass.
    if (!got.size || from >= got.size) { got.stop(); return json({ error: 'no part of it is given' }, 502); }
    let skip = from;
    body = body.pipe(new Transform({ transform(b: Buffer, _, done) { if (skip >= b.length) { skip -= b.length; done(); } else { const rest = b.subarray(skip); skip = 0; done(null, rest); } } }));
    got.body.on('error', (e) => body.destroy(e));
    status = 206; headers['content-range'] = `bytes ${from}-${got.size - 1}/${got.size}`; headers['content-length'] = String(got.size - from);
  }
  if (piece && status === 206) headers['cache-control'] = 'no-store';
  req.signal.addEventListener('abort', () => got.stop());
  const picture = /^image\/(gif|webp|png)\b/.exec(got.type)?.[0];
  if (status === 200 && picture) { const { all, more } = await onAndOn(body, picture); if (got.size) headers['content-length'] = String(got.size + more); delete headers['accept-ranges']; body = Readable.from(all, { objectMode: false }); }
  return new Response(Readable.toWeb(body) as ReadableStream, { status, headers });
}
