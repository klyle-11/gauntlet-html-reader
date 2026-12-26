// Outline in a browser: the same page, served to this computer only. The app itself opens no port; this is for a browser
// tab, a phone's worth of testing, and anyone who prefers it.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { Readable } from 'node:stream';
import type { Handler } from './api.ts';

export async function serve(handle: Handler, port = 0): Promise<{ url: string; server: Server }> {
  const token = randomBytes(24).toString('base64url');
  const same = (given: string): boolean => given.length === token.length && timingSafeEqual(Buffer.from(given), Buffer.from(token));
  const server = createServer(async (req, res) => {
    const at = (server.address() as { port: number }).port, host = req.headers.host ?? '';
    const refuse = (n: number, why: string): void => { res.writeHead(n, { 'content-type': 'text/plain' }).end(why); };
    // Another site's page can make a browser send requests here. It cannot name this host, have the key, or be this page.
    if (host !== `127.0.0.1:${at}` && host !== `localhost:${at}`) return refuse(421, 'not this address');
    const from = req.headers['sec-fetch-site'], url = new URL(req.url ?? '/', `http://${host}`);
    if (from && from !== 'same-origin' && from !== 'none') return refuse(403, 'not from another page');
    if (req.headers.origin && req.headers.origin !== `http://${host}`) return refuse(403, 'not from another page');
    const key = url.searchParams.get('key');
    if (key && same(key)) return void res.writeHead(302, { location: '/', 'set-cookie': `outline_${at}=${token}; HttpOnly; SameSite=Strict; Path=/`, 'referrer-policy': 'no-referrer' }).end();
    const cookie = new RegExp(`(?:^|; )outline_${at}=([^;]+)`).exec(req.headers.cookie ?? '')?.[1] ?? '';
    if (!same(cookie)) return refuse(401, 'Open Outline with the address it printed when it started.');
    const stop = new AbortController();
    res.on('close', () => stop.abort());
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req) as ReadableStream;
    const out = await handle(new Request(url, { method: req.method, headers: Object.entries(req.headers).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as [string, string]] : [])), body, duplex: 'half', signal: stop.signal } as RequestInit));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    if (!out.body) return void res.end();
    res.flushHeaders();
    // A tab that is closed ends what was still being sent to it: it follows no more.
    const sent = Readable.fromWeb(out.body as import('node:stream/web').ReadableStream);
    res.on('close', () => sent.destroy());
    sent.on('error', () => res.destroy()).pipe(res);
  });
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done); });
  const at = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${at}/?key=${token}`, server };
}
