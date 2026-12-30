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
