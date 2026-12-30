// Fetching something from the web, and only what was asked for: no cookies, nothing that says where it was found, and
// never an address inside the house on the word of a page outside it.
import { lookup as resolve, type LookupAddress } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';

const inner = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) inner.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inner.addSubnet(net, bits, 'ipv6');
export function isInner(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped) return isInner(mapped);
  const v = isIP(ip);
  return !v || inner.check(ip, v === 6 ? 'ipv6' : 'ipv4');
}

/** What a computer at home is called: this one, or one beside it. */
export function isNear(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '');
  return isIP(h) ? isInner(h) : !h.includes('.') || /\.(localhost|local|lan|internal|home\.arpa|ts\.net)$/i.test(h);
}

// The address that was checked is the one that is connected to, so a name cannot change between the two.
const outside: LookupFunction = (host, options, done) => {
  resolve(host, { ...options, all: true }, (e, found) => {
    const all = (found as LookupAddress[] | undefined)?.filter((a) => !isInner(a.address)) ?? [];
    if (e || !all.length) return done(e ?? Object.assign(new Error(`${host} is not on the open web`), { code: 'EINNER' }), '', 4);
    if (options.all) done(null, all as never); else done(null, all[0].address, all[0].family);
  });
};

export interface Got { url: string; status: number; type: string; size: number; headers: IncomingMessage['headers']; body: Readable; stop: () => void }
export interface Ask { accept?: string; range?: string; wait?: number; method?: string }
const proxied = Boolean(process.env.HTTPS_PROXY || process.env.https_proxy);
const agents = { 'http:': new http.Agent({ keepAlive: true, proxyEnv: proxied ? process.env : undefined } as http.AgentOptions), 'https:': new https.Agent({ keepAlive: true, proxyEnv: proxied ? process.env : undefined } as https.AgentOptions) };

export async function get(address: string, ask: Ask = {}): Promise<Got> {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('not a web address');
    if (isNear(url.hostname)) throw new Error(`${url.hostname} is not on the open web`);
    const res = await once(url, ask), to = res.headers.location;
    if (res.statusCode! >= 300 && res.statusCode! < 400 && to) { res.resume(); url = new URL(to, url); continue; }
    const coding = String(res.headers['content-encoding'] ?? '').toLowerCase(), open = { gzip: createGunzip, 'x-gzip': createGunzip, br: createBrotliDecompress, deflate: createInflate }[coding];
    const body = open ? res.pipe(open()) : res;
    if (open) res.on('error', (e) => body.destroy(e));
    return { url: url.href, status: res.statusCode!, type: String(res.headers['content-type'] ?? '').toLowerCase(), size: open ? 0 : Number(res.headers['content-length'] ?? 0), headers: res.headers, body, stop: () => res.destroy() };
  }
  throw new Error('sent from one address to another too many times');
}

function once(url: URL, { accept = '*/*', range, wait = 20_000, method = 'GET' }: Ask): Promise<IncomingMessage> {
  return new Promise((done, fail) => {
    const secure = url.protocol === 'https:';
    const req = (secure ? https : http).request(url, {
      method, agent: agents[secure ? 'https:' : 'http:'], ...(proxied ? {} : { lookup: outside }),
      headers: { accept, 'accept-language': 'en', 'accept-encoding': range ? 'identity' : 'gzip, br', 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36', ...(range ? { range } : {}) },
    }, done);
    req.setTimeout(wait, () => req.destroy(new Error('no answer')));
    req.on('error', fail);
    req.end();
  });
}

/** All of it, or an error when it is more than was expected. */
export async function whole(got: Got, most: number): Promise<Buffer> {
  if (got.size > most) { got.stop(); throw new Error('too large'); }
  const parts: Buffer[] = [];
  let n = 0;
  for await (const part of got.body) { n += (part as Buffer).length; if (n > most) { got.stop(); throw new Error('too large'); } parts.push(part as Buffer); }
  return Buffer.concat(parts);
}

// what a page says of itself -----------------------------------------------------------------------------------------

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š' };
// Those that were given names in the order of their numbers.
for (const [from, names] of [[160, 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'],
  [0x391, 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho . Sigma Tau Upsilon Phi Chi Psi Omega'], [0x3b1, 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega'], [0x2190, 'larr uarr rarr darr harr'], [0x21d0, 'lArr uArr rArr dArr hArr'],
  [0x2013, 'ndash mdash . . . lsquo rsquo sbquo . ldquo rdquo bdquo . dagger Dagger bull . . . hellip'], [0x2032, 'prime Prime'], [0x2264, 'le ge']] as const) names.split(' ').forEach((n, i) => { if (n !== '.') NAMED[n] = String.fromCodePoint(from + i); });
Object.assign(NAMED, { euro: '€', trade: '™', ne: '≠', asymp: '≈', infin: '∞', minus: '−', radic: '√', sum: '∑', isin: '∈', check: '✓', nbsp: ' ' });
export const unescape = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (all, e: string) => {
  if (e[0] !== '#') return NAMED[e] ?? NAMED[e.toLowerCase()] ?? all;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});

export interface Said { title: string; by: string; about: string; site: string; picture: string; film: string; at: string }
export function headerOf(html: string, base: string): Said {
  const head = html.slice(0, 600_000), found = new Map<string, string>();
  for (const [tag] of head.matchAll(/<meta\s[^>]*>/gi)) {
    const attr = (n: string): string => { const m = new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? unescape(m[2] ?? m[3] ?? m[4] ?? '').trim() : ''; };
    const name = (attr('property') || attr('name') || attr('itemprop')).toLowerCase(), value = attr('content');
    if (name && value && !found.has(name)) found.set(name, value);
  }
  const first = (...names: string[]): string => names.map((n) => found.get(n)).find(Boolean) ?? '';
  // With no address there is none: an empty one would be the page's own, and the page asked for a second time as its picture.
  const full = (u: string): string => { if (!u) return ''; try { const at = new URL(u, base); return /^https?:$/.test(at.protocol) ? at.href : ''; } catch { return ''; } };
  const film = first('og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream'), type = first('og:video:type');
  const by = first('author', 'article:author', 'twitter:creator', 'parsely-author', 'dc.creator');
  return {
    title: (first('og:title', 'twitter:title') || unescape(/<title[^>]*>([^<]*)<\/title>/i.exec(head)?.[1] ?? '')).replace(/\s+/g, ' ').trim(),
    by: /^https?:/.test(by) ? '' : by, about: first('og:description', 'description', 'twitter:description'), site: first('og:site_name', 'application-name'),
    picture: full(first('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src')),
    film: film && (/^video\/(mp4|webm)/.test(type) || /\.(mp4|webm|m4v)(\?|$)/i.test(film)) ? full(film) : '',
    at: first('article:published_time', 'date', 'datepublished'),
  };
}

// Where Instagram, X and TikTok keep their own art, and what it is called there (the same rule as ig-rb-ext's, its source.ts).
const ART_HOSTS = ['instagram.com', 'cdninstagram.com', 'facebook.com', 'fbcdn.net', 'x.com', 'twitter.com', 'twimg.com', 'tiktok.com'];
const ART = /\/rsrc\.php\/|\/static\/images\/|\/images\/ico\/|\/favicon[\w.-]*$|apple-touch-icon/i;
/**
 * A site's own art, which is no picture of what a page is about: the sign, splash and icons these sites show on the wall
 * one logs in at, by where they keep them. A picture of any other site is never taken for one, whatever its address says.
 */
export function isSiteArt(address: string): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  const host = url.hostname.toLowerCase();
  return /^(?:static\.cdninstagram\.com|abs(?:-\d)?\.twimg\.com)$/.test(host) || (ART_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) && ART.test(url.pathname));
}
