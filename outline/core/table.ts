// A table is a piece like any other: its words are its cells, with a tab between two of them and a line for each row, the
// way a spreadsheet puts them on the clipboard. Its first row names the columns. Every change to it is made to what it
// says at that moment, so that two people in two of its cells do not write over each other.
import { worked } from './sums.ts';
import { plain } from './words.ts';

/** Its cells, every row as long as the longest. */
export function cells(words: string): string[][] {
  const rows = words.split('\n').map((r) => r.split('\t')), wide = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array.from({ length: wide - r.length }, () => '')]);
}
export const worded = (rows: string[][]): string => rows.map((r) => r.map((c) => c.replace(/\s*[\t\n]+\s*/g, ' ')).join('\t')).join('\n');
/** What its cells come to: those that are worked out, and '' for every other. */
export const sumsOf = (rows: string[][]): string[][] => worked(rows.map((r) => r.map((c) => plain(c))));
/** As one reads it: with what is worked out in the place of how. */
export function told(words: string): string[][] { const rows = cells(words), sums = sumsOf(rows); return rows.map((r, i) => r.map((c, j) => sums[i][j] || c)); }

export const put = (words: string, r: number, c: number, to: string): string => worded(cells(words).map((row, i) => (i === r ? row.map((x, j) => (j === c ? to : x)) : row)));
/** An empty row, or an empty column, before the one that is there now. */
export const row = (words: string, at: number): string => { const all = cells(words); return worded(all.toSpliced(at, 0, all[0].map(() => ''))); };
export const column = (words: string, at: number): string => worded(cells(words).map((r) => r.toSpliced(at, 0, '')));
/** One row less, or one column. The last of either stays. */
export const lessRow = (words: string, at: number): string => { const all = cells(words); return all.length > 1 ? worded(all.toSpliced(at, 1)) : words; };
export const lessColumn = (words: string, at: number): string => { const all = cells(words); return all[0].length > 1 ? worded(all.map((r) => r.toSpliced(at, 1))) : words; };
/** Cells that came from elsewhere, from this one on: the table grows to hold them. */
export function filled(words: string, r: number, c: number, given: string[][]): string {
  const all = cells(words), wide = Math.max(all[0].length, c + Math.max(...given.map((g) => g.length))), out = Array.from({ length: Math.max(all.length, r + given.length) }, (_, i) => Array.from({ length: wide }, (_x, j) => all[i]?.[j] ?? ''));
  given.forEach((g, i) => g.forEach((x, j) => { out[r + i][c + j] = x; }));
  return worded(out);
}
export const EMPTY_TABLE = '\t\n\t';
