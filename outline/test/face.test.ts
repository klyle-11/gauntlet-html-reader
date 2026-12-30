// A site's own picture is no picture of an item: its mark, or the one it gives for every address.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashOf, isMark, shared } from '../core/face.ts';
import { heeded } from '../core/sent.ts';

test('a small square picture and an icon file are a site’s mark; a photograph is not', () => {
  const some = Buffer.alloc(64, 7);
  assert.equal(isMark(some, { w: 180, h: 180 }), true);
  assert.equal(isMark(some, { w: 192, h: 160 }), true, 'nearly square');
  assert.equal(isMark(some, { w: 256, h: 120 }), false, 'a strip is no mark');
  assert.equal(isMark(some, { w: 1080, h: 1080 }), false, 'a square photograph');
  assert.equal(isMark(some, null), false, 'of unknown size: it stays');
  assert.equal(isMark(Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]), null), true, 'an .ico');
});
test('the same picture for two addresses is the site’s; for one address, or of different bytes, it is the item’s', () => {
  const splash = hashOf(Buffer.from('instagram from meta')), own = hashOf(Buffer.from('a post’s own picture'));
  assert.deepEqual(shared([{ id: 'a', url: 'https://instagram.com/p/1', hash: splash }, { id: 'b', url: 'https://instagram.com/p/2', hash: splash }, { id: 'c', url: 'https://instagram.com/p/3', hash: own }]).sort(), ['a', 'b']);
  assert.deepEqual(shared([{ id: 'a', url: 'https://instagram.com/p/1', hash: splash }, { id: 'b', url: 'https://instagram.com/p/1', hash: splash }]), [], 'one address kept twice');
  assert.deepEqual(shared([{ id: 'a', url: 'https://x.example/1', hash: own }]), []);
  assert.deepEqual(shared([{ id: 'a', url: 'https://x.com/a/status/1', hash: own }, { id: 'b', url: 'https://www.instagram.com/p/1/', hash: own }]), [], 'one picture posted on two sites is each post’s own');
});
test('a list that a browser is still writing under its own name is looked at as the list it will be', () => {
  for (const name of [null, 'sent-marginalia-1.json', 'sent-marginalia-1.json.crswap', '.sent-clip-1.json', 'outlines-2-mac.json', 'Outline', 'hub.json']) assert.equal(heeded(name), true, String(name));
  for (const name of ['notes.txt', 'log-2026.jsonl', 'pictures', 'sent.json.bak']) assert.equal(heeded(name), false, name);
});
test('what is in the files already: once, a site’s own picture is taken from the items that show it, and the others keep theirs', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const { Settings } = await import('../core/home.ts'), { Outline } = await import('../core/outline.ts');
  const dir = mkdtempSync(join(tmpdir(), 'face-')), o = new Outline(join(dir, 'home'), new Settings(join(dir, 'own')));
  try {
    const splash = Buffer.from('the splash a site gives for every address'), own = Buffer.from('a post’s own picture'), ico = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]);
    const at = (id: string, url: string): [string, string, object] => ['thing', id, { kind: 'page', url, title: id, thumb: 5, made: 1 }];
    o.store.change([at('posta', 'https://insta.example/p/A/'), at('postb', 'https://insta.example/p/B/'), at('postc', 'https://insta.example/p/C/'), at('chat', 'https://chat.example/c/1')] as never);
    mkdirSync(o.taker.small, { recursive: true });
    for (const [id, b] of [['posta', splash], ['postb', splash], ['postc', own], ['chat', ico]] as const) writeFileSync(o.taker.face(id), b);
    await o.taker.sweep();
    const thumb = (id: string): number => o.store.things.get(id)!.thumb;
    assert.deepEqual(['posta', 'postb', 'postc', 'chat'].map(thumb), [1, 1, 5, 1]);
    assert.ok(existsSync(join(o.taker.small, 'swept')), 'it says that it was done');
    // Done once for a folder: what one has given a picture since is not gone through again.
    o.store.change([['thing', 'posta', { thumb: 7 }]] as never);
    await o.taker.sweep();
    assert.equal(thumb('posta'), 7);
  } finally { o.close(); rmSync(dir, { recursive: true, force: true }); }
});
