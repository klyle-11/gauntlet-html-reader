// The picture something was sent with stays its picture: a link that had none before takes it, and what its page says of
// itself later does not take its place.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import type { Got } from '../core/get.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dir = mkdtempSync(join(tmpdir(), 'worn-')), opened = (): Outline => new Outline(join(dir, 'Outline'), new Settings(join(dir, 'own')));
const all: Outline[] = [];
after(() => { for (const o of all) o.close(); rmSync(dir, { recursive: true, force: true }); });
/** A PNG of one dot, in the colour named by its last byte but four: two that are not the same picture. */
const png = (n: number): Buffer => Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), Buffer.from([n])]);
const until = async (is: () => boolean, what: string): Promise<void> => { for (let n = 0; n < 400; n++) { if (is()) return; await new Promise((r) => { setTimeout(r, 10); }); } assert.fail(`never: ${what}`); };
const got = (url: string, type: string, body: Buffer): Got => ({ url, status: 200, type, size: body.length, headers: {}, body: Readable.from([body], { objectMode: false }), stop: () => {} });
/** A site whose pages say a picture of themselves, its own sign, or none. */
const site = (sign: boolean) => async (address: string): Promise<Got> => (/sign\.png$/.test(address) ? got(address, 'image/png', png(1))
  : got(address, 'text/html', Buffer.from(`<html><head><title>Posts</title>${sign ? '<meta property="og:image" content="https://posts.example/sign.png">' : ''}</head><body>Log in to see more.</body></html>`)));

test('a link that had no picture takes the one it is sent with later', async () => {
  const o = opened(); all.push(o); o.taker.get = site(false);
  const { thing } = await o.put({ url: 'https://posts.example/one/status/1', title: '@one' });
  // A page is read when someone says "Keep a copy", not because it was put.
  o.taker.keep(o.store.things.get(thing)!);
  await until(() => existsSync(join(o.taker.small, `${thing}.html`)), 'its page was read');
  // A window found nothing to draw of it, and said so.
  o.store.change([['thing', thing, { thumb: 1 }]]); o.taker.toMake.clear();
  const again = await o.put({ url: 'https://posts.example/one/status/1', title: '@one', by: '@one', data: png(2).toString('base64') });
  assert.equal(again.thing, thing);
  assert.ok(existsSync(o.taker.face(thing)) && readFileSync(o.taker.face(thing)).equals(png(2)), 'it has the picture it was sent with');
  assert.ok(o.taker.toMake.has(thing), 'and a small one is made of it');
});

test('what a page says of itself later does not take the place of the picture it was sent with', async () => {
  const o = opened(); all.push(o); o.taker.get = async () => { throw new Error('no web'); };
  const { thing } = await o.put({ url: 'https://posts.example/two/status/2', title: '@two', by: '@two', data: png(2).toString('base64') });
  assert.ok(readFileSync(o.taker.face(thing)).equals(png(2)));
  o.close(); all.pop();
  // Opened again, with the web there: its page is read when someone keeps a copy of it.
  const next = opened(); all.push(next); next.taker.get = site(true);
  next.taker.keep(next.store.things.get(thing)!);
  await until(() => existsSync(join(next.taker.small, `${thing}.html`)) && !next.taker.kept(next.store.things.get(thing)!).busy, 'its page was read');
  assert.ok(readFileSync(next.taker.face(thing)).equals(png(2)), 'the picture is still the one it was sent with');
});

test('a site\'s own sign is not taken for the picture of a page', async () => {
  const { isSiteArt } = await import('../core/get.ts');
  for (const art of ['https://static.cdninstagram.com/rsrc.php/v4/yI/r/VsNE-OHk_8a.png', 'https://abs.twimg.com/responsive-web/client-web/icon-ios.77d25eba.png', 'https://www.instagram.com/static/images/ico/favicon-200.png/ab6eff595bb1.png', 'https://www.tiktok.com/favicon.ico']) assert.ok(isSiteArt(art), art);
  for (const own of ['https://scontent-lhr8-1.cdninstagram.com/v/t51.2885-15/123_n.jpg?stp=dst-jpg', 'https://pbs.twimg.com/media/Gabc.jpg', 'https://posts.example/static/images/sign.png', 'not an address']) assert.ok(!isSiteArt(own), own);
  const o = opened(); all.push(o);
  const asked: string[] = [];
  o.taker.get = async (address: string): Promise<Got> => { asked.push(address); return got(address, 'text/html', Buffer.from('<html><head><title>Log in</title><meta property="og:image" content="https://static.cdninstagram.com/rsrc.php/v4/yI/r/sign.png"></head><body>Log in to see more.</body></html>')); };
  const { thing } = await o.put({ url: 'https://www.instagram.com/p/DSxAmPlE123/', title: '@three' });
  o.taker.keep(o.store.things.get(thing)!);
  await until(() => existsSync(join(o.taker.small, `${thing}.html`)) && !o.taker.kept(o.store.things.get(thing)!).busy, 'its page was read');
  assert.deepEqual(asked.filter((a) => /sign\.png/.test(a)), [], 'the sign is not asked for');
  assert.ok(!existsSync(o.taker.face(thing)), 'and it has no picture: it stays a line');
});

test('a page that came with a picture before its size was kept is measured when the app is opened again', async () => {
  const o = opened(); all.push(o); o.taker.get = async () => { throw new Error('no web'); };
  const { thing } = await o.put({ url: 'https://posts.example/four/status/4', title: '@four', data: png(2).toString('base64') });
  // As a window made its small picture before: that there is one, and not how large the picture is.
  o.store.change([['thing', thing, { thumb: 5 }]]);
  o.close(); all.pop();
  const next = opened(); all.push(next);
  assert.ok(next.taker.toMake.has(thing), 'it is looked at once more');
  next.store.change([['thing', thing, { thumb: 6, w: 900, h: 600 }]]);
  next.close(); all.pop();
  const last = opened(); all.push(last);
  assert.ok(!last.taker.toMake.has(thing), 'and not again once that is known');
});
