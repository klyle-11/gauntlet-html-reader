// A table is a piece whose words are its cells: they are changed one at a time, and leave worked out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells, column, filled, lessColumn, lessRow, put, row, told, worded } from '../core/table.ts';

const T = 'What\tPrice\nOak\t£32\nScrews\t£7.50\nAll of it\t\\=';

test('cells go to words and back, and a short row is as long as the others', () => {
  assert.deepEqual(cells(T)[1], ['Oak', '£32']);
  assert.equal(worded(cells(T)), T);
  assert.deepEqual(cells('a\tb\nc'), [['a', 'b'], ['c', '']]);
  assert.equal(worded([['a\nb', 'c\td']]), 'a b\tc d');
});

test('each change is made to what the table says at that moment', () => {
  // Two windows, two cells: neither is written over.
  assert.equal(put(put(T, 1, 1, '£40'), 2, 0, 'Brass screws'), 'What\tPrice\nOak\t£40\nBrass screws\t£7.50\nAll of it\t\\=');
  assert.deepEqual(cells(row(T, 1))[1], ['', '']); assert.deepEqual(cells(column(T, 2)).map((r) => r.length), [3, 3, 3, 3]);
  assert.equal(lessRow(row(T, 4), 4), T); assert.equal(lessColumn(column(T, 0), 0), T);
  assert.equal(lessRow('a\tb', 0), 'a\tb'); assert.equal(lessColumn('a\nb', 0), 'a\nb');
});

test('cells from a spreadsheet are put in from one cell on, and the table grows to hold them', () => {
  assert.deepEqual(cells(filled('a\tb\nc\td', 1, 1, [['1', '2'], ['3']])), [['a', 'b', ''], ['c', '1', '2'], ['', '3', '']]);
});

test('it is read, and leaves, with what it comes to', () => {
  assert.deepEqual(told(T).at(-1), ['All of it', '£39.50']);
  assert.deepEqual(told('a\t**b**\n1\t= nothing known'), [['a', '**b**'], ['1', '= nothing known']]);
});
