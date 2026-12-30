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
