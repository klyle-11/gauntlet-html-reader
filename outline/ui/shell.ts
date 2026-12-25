// What the app can do that a browser's tab cannot. Each is one small thing, asked by a window about itself: stand here,
// show, go away. What to do with them is decided by the page (edge.ts). In a browser there is none of it.
import type { Carry } from './drag.ts';

export interface Box { x: number; y: number; w: number; h: number }
/** A screen, and the part of it the system's own bars leave free. */
export interface Area extends Box { id: number; main: boolean; /** All of the screen, with the system's bars. */ all: Box }

export interface Shell {
  platform: string;
  /** This window: seen, with the keyboard or without; gone; somewhere; with the pointer going through it. */
  show(keys?: boolean): void;
  hide(): void;
  shut(): void;
  place(at: Partial<Box>): void;
  through(on: boolean): void;
  /** The parts of it that are there for the pointer; between them, what is beneath gets the press. Not on a Mac. */
  shape(parts: Box[]): void;
  areas(): Promise<Area[]>;
  pointer(): Promise<{ x: number; y: number }>;
  /** Its own small menu, by the system. */
  menu(items: { name: string; on?: boolean; is: string }[]): Promise<string>;
  /** On the clipboard, as rich text too. */
  copy(c: { html: string; text: string; rtf: string }): void;
  /** What is on the clipboard, as anything can be: a picture as a data: address. */
  copied(): Promise<{ html: string; rtf: string; text: string; url: string; image: string; files: string[] }>;
  /** A part of the screen as a picture, and the name of the window it shows. Without one, the system's own tool draws it out. */
  snip(part?: Box): Promise<{ image: string; title: string } | null>;
  /** The page the words on the clipboard were copied from, when the browser said. */
  copiedFrom(): Promise<{ url: string; title: string } | null>;
  /** Where on this computer a file is that was let go here. */
  pathOf(f: File): string;
  /** Take things into another app, as their files. */
  drag(things: string[]): void;
  /** Print a page of ours to a file. */
  pdf(url: string, name: string): Promise<string>;
  /** In one's own browser, or mail. */
  open(url: string): void;
  reveal(thing: string): void;
  /** Whether it is there when the computer starts. */
  starts(on?: boolean): Promise<boolean>;
  quit(): void;
  /** A pointer that passed over the edge was heard of there: it need not be told where it is. */
  heard(): void;
  /** Said by the app: a key pressed anywhere, a screen added, the window losing the keyboard, the pointer over the edge. */
  on(what: 'key' | 'areas' | 'blur' | 'focus' | 'pointer' | 'open' | 'put', hear: (v: unknown) => void): void;
}
export const shell: Shell | null = (window as unknown as { shell?: Shell }).shell ?? null;

/** Where the pencil was put down: after a line, or before it, or after it at another depth; with no line, at the end of the page. */
export interface Pencil { page: string; line: string; before?: boolean; depth?: number }
/** The edge of the screen, as every window of ours knows it: it alone opens windows and says where they stand. */
export interface Edge {
  /** Slide the sheet out with a place on it, the pencil ready, or without taking the keyboard from the app one is in. */
  sheet(to?: string, keys?: boolean): Promise<void>;
  tuck(): void;
  /** The whole desk, with a place on it, and another beside. */
  desk(to?: string, beside?: string): Promise<void>;
  /** Over the other apps, where it was let go. */
  float(c: Carry, x: number, y: number): Promise<void>;
  /** A window of ours is there: what it can be asked, by which name. */
  here(w: Window, as: string, part: unknown): void;
  /** What a window shows now, for the edge to mark. */
  shows(w: Window, places: string[]): void;
  /** The pencil was put down on a line: what is caught in another app goes there. */
  rests(at: Pencil): void;
  /** Something was taken from another app, or from the web beside: it goes where the pencil lies. */
  caught(c: Carry): Promise<void>;
  /** A window has the keyboard, or lost it. */
  focused(w: Window, on: boolean): void;
  /** Something is in the hand, taken hold of at a point of it: it goes with the pointer until it is let go. */
  hold(w: Window, c: Carry, e: PointerEvent, at?: { x: number; y: number }): Promise<void>;
  /** A card was moved, changed its size, or a window is to be put away. */
  settled(w: Window, away?: boolean): void;
  /** What a card shows is to stand at the edge instead. */
  keep(w: Window): void;
}
type Ours = Window & { outlineEdge?: Edge };
const opener_ = ((): Ours | null => { try { const o = window.opener as Ours | null; return o && 'outlineEdge' in o ? o : null; } catch { return null; } })();
export const edge = (): Edge | null => (window as Ours).outlineEdge ?? opener_?.outlineEdge ?? null;
