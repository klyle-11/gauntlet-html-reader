// The tabs of the main window: which tab a place has, and which one is in front when one is closed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterGone, afterShut, canFloat, fixedOf, SLOT, slotWide, tabKey } from '../ui/tabplace.ts';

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

test('the Library and the settings are the two fixed tabs: a panel, never a tab among the others', () => {
  assert.equal(fixedOf('wall'), 'wall'); assert.equal(fixedOf('wall:#Gears'), 'wall');
  for (const leaf of ['looks', 'where', 'can']) assert.equal(fixedOf(leaf), 'looks');
  for (const place of ['l:abc', 't:abc', 'd:2026-12-29', 'n:abc', '']) assert.equal(fixedOf(place), '', place);
});

test('the panel is a third of the window until it is pulled, then as wide as it was left, within what the window has room for', () => {
  assert.equal(slotWide(1200), 400); assert.equal(slotWide(1500), 500);
  assert.equal(slotWide(1200, 620), 620, 'as it was pulled');
  assert.equal(slotWide(1200, 100), SLOT.least, 'never narrower than can be read');
  assert.equal(slotWide(1200, 2000), 1200 - SLOT.page, 'the page beside it keeps its room');
  assert.equal(slotWide(700), SLOT.least, 'a third would be too narrow');
  assert.equal(slotWide(420, 900), 300, 'in the smallest window something of the page is left');
});

test('the page at the edge, when what it showed has no tab any more: the tab in front, else the first, else none', () => {
  assert.equal(afterGone(['l:a', 'l:b'], 'l:b'), 'l:b'); assert.equal(afterGone(['l:a', 'l:b'], 'l:gone'), 'l:a'); assert.equal(afterGone([], 'l:a'), '');
});
