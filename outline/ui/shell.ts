// What the app can do that a browser tab cannot: float a card over other apps, know where a file is, open a window.
// In a browser there is none of it, and the page does without.
import type { Carry } from './drag.ts';

export interface Shell {
  float(c: Carry, x: number, y: number): void;
  pathOf(f: File): string;
  /** Show a place: slid out from the edge, as the whole desk, or as a card. */
  show(how: 'sheet' | 'desk' | 'away', to?: string): void;
  /** Large, beside the edge, while the pointer rests on a tab. */
  peek(at: { y: number; w: number; h: number } | null): void;
  /** How much of the screen the edge needs, and where it is. */
  edge(size: { h: number }): void;
  move(e: 'start' | 'end'): void;
  /** Put it on the clipboard as rich text too. */
  copy(c: { html: string; text: string; rtf: string }): void;
  /** Print a page of ours to a file. */
  pdf(url: string, name: string): void;
  /** The page the words on the clipboard were copied from, when the browser said. */
  copiedFrom(): Promise<{ url: string; title: string } | null>;
  open(url: string): void;
  reveal(thing: string): void;
  /** The web, beside the page. */
  web(url: string, at: { x: number; y: number; w: number; h: number } | null): void;
  size(w: number, h: number): void;
  on(what: string, hear: (v: unknown) => void): void;
  platform: string;
}
export const shell: Shell | null = (window as unknown as { shell?: Shell }).shell ?? null;
