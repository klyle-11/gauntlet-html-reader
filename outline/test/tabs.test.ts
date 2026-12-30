// The tabs of the main window: which tab a place has, and which one is in front when one is closed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterShut, canFloat, tabKey } from '../ui/tabplace.ts';

test('one tab for the Library, one for the settings, one for each outline and item', () => {
  assert.equal(tabKey('wall'), 'wall'); assert.equal(tabKey('wall:#Gears'), 'wall');
  for (const leaf of ['looks', 'where', 'can']) assert.equal(tabKey(leaf), 'looks');
  assert.equal(tabKey('l:abc'), 'l:abc'); assert.notEqual(tabKey('l:abc'), tabKey('l:abd')); assert.equal(tabKey('t:abc'), 't:abc');
  assert.equal(tabKey('d:2026-12-30'), tabKey('days'));
});

test('closed, the tab at its right is in front, else the one at its left; one behind leaves the one in front where it is', () => {
  assert.equal(afterShut(1, 1, 3), 1); assert.equal(afterShut(2, 2, 3), 1); assert.equal(afterShut(0, 0, 2), 0);
  assert.equal(afterShut(2, 0, 3), 1); assert.equal(afterShut(0, 2, 3), 0);
  assert.equal(afterShut(0, 0, 1), -1, 'the last one: none is left');
});

test('a page or an item can float by itself; the Library and the settings stay in the main window', () => {
  assert.ok(canFloat('l:abc')); assert.ok(canFloat('t:abc'));
  for (const place of ['wall', 'wall:x', 'looks', 'where', '']) assert.ok(!canFloat(place), place);
});
