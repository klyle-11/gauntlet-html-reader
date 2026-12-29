// The lines of a sheet as they stand in the editor, one after another, when outlines stand open among them. Each line says
// which outline it is in (`on`; nothing for the sheet's own) and how deep it is there. This works out the rest: how far in
// it stands to the eye, which item it is under, and where what is under a line ends.
import type { Node as PMNode } from 'prosemirror-model';
import { reach, type Row } from '../core/section.ts';
import { mem } from './memory.ts';

export interface Stood {
  node: PMNode; pos: number; id: string; on: string;
  /** How far in the outline it is in begins, and the item that outline stands open under. */
  base: number; host: Stood | null;
  /** Which stretch of lines, when there is something one reads between them. */
  part: number;
  /** The item it stood under is gone, or closed. */
  lost: boolean;
}

/** The outline a line is the item of: the one whose name it begins with. */
export const itemOn = (n: PMNode): string => { const a = n.firstChild, to = a?.type.name === 'place' ? a.attrs.to as string : ''; return to[0] === 'l' && mem.libraries.get(to.slice(2))?.gone === 0 ? to : ''; };
/** The same, when it stands open under it. */
export const openOn = (n: PMNode): string => (n.attrs.open ? itemOn(n) : '');

export function stood(sheet: PMNode, at: number): Stood[] {
  const out: Stood[] = [], over: { on: string; base: number; host: Stood | null }[] = [{ on: '', base: 0, host: null }];
  let part = 0;
  sheet.forEach((node, off) => {
    if (node.type.name !== 'line') { part++; over.length = 1; return; }
    const on = node.attrs.on as string, k = over.findLastIndex((x) => x.on === on);
    if (k >= 0) over.length = k + 1;
    const { base, host } = over[Math.max(0, k)], own: Stood = { node, pos: at + 1 + off, id: node.attrs.id, on, base, host, part, lost: k < 0 }, open = own.lost ? '' : openOn(node);
    out.push(own);
    if (open) over.push({ on: open, base: base + node.attrs.depth + 1, host: own });
  });
  return out;
}

const rowOf = (x: Stood): Row => ({ id: x.id, depth: x.node.attrs.depth, look: x.node.attrs.look });
/** Where a line ends. */
export const endOf = (x: Stood): number => x.pos + x.node.nodeSize;
/** How deep a line is to the eye, wherever it is from. */
export const deep = (x: Stood): number => x.base + (x.node.attrs.depth as number);
/** A note beside the lines, not among them. */
export const loose = (x: Stood): boolean => x.node.attrs.at?.x !== undefined;
/** It is in this outline, or in one that stands open in it. */
export function inside(x: Stood, on: string): boolean { for (let up: Stood | null = x; up; up = up.host) if (up.on === on) return true; return false; }

/** The lines of the outline a line is in, where it stands: their places in the list, and the shape they have there. */
export function kin(all: Stood[], k: number): { own: number[]; rows: Row[]; i: number } {
  const { on, host, part } = all[k], own = all.flatMap((x, j) => (x.on === on && x.host === host && x.part === part ? [j] : []));
  return { own, rows: own.map((j) => rowOf(all[j])), i: own.indexOf(k) };
}
/** The place in the list after a line and what stands open in it. */
export function past(all: Stood[], k: number): number { let j = k + 1; while (j < all.length && all[j].part === all[k].part && all[j].base > all[k].base) j++; return j; }
/** After a line and everything that is under it by its depth. */
export function below(all: Stood[], k: number): number { let j = k + 1; while (j < all.length && all[j].part === all[k].part && deep(all[j]) > deep(all[k])) j++; return j; }
/** After a line and everything that stands under it: of a heading, its section. */
export function reached(all: Stood[], k: number): number { const { own, rows, i } = kin(all, k), stop = reach(rows, i); return stop < own.length ? own[stop] : past(all, own.at(-1)!); }
