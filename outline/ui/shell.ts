// What the app can do that a browser's tab cannot. Each is one small thing, asked by a window about itself: stand here,
// show, go away. What to do with them is decided by the page (edge.ts). In a browser there is none of it.
import type { Pencil } from '../core/place.ts';
import type { Carry } from './drag.ts';

export interface Box { x: number; y: number; w: number; h: number }
/** A screen, and the part of it the system's own bars leave free. */
export interface Area extends Box { id: number; main: boolean; /** All of the screen, with the system's bars. */ all: Box }

/** What a page of the web says of itself while one looks at it. */
export interface SiteSaid { name: string; url: string; title: string; back: boolean; on: boolean; busy: boolean; failed: string; /** Words are selected in it. */ picked: boolean }
/** What was asked for in it, by a key or its menu. */
export interface SiteDoes { name: string; does: 'now' | 'take' | 'page' | 'read' | 'thing' | 'beside' | 'up' | 'file' | 'key'; url?: string; words?: string; path?: string; key?: string; kind?: 'picture' | 'film' }
/** What was taken from it: the words that were selected, or all of it as it stood there, with a picture of that. */
export interface Taken { url: string; title: string; text: string; html: string; face?: string }

/** One row of a menu of the system's: `is` comes back when it is chosen. A name that is only a dash is a line between two; `on` puts a tick at it, or, of several of which one holds, a dot; `keys` are only shown; `of`: what it opens. */
export interface Choice { name: string; is: string; on?: boolean; one?: boolean; keys?: string; of?: Choice[] }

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
  menu(items: Choice[]): Promise<string>;
  /** Its sign in the menu bar, elsewhere in the tray where there is one, and what stands in its menu; `fresh`: something came that nobody has looked at. None, with nothing. */
  bar(v: { menu: Choice[]; fresh: boolean; says: string } | null): void;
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
  /** Pages of the web in this window, each by a name we give it. */
  site: {
    open(name: string, url: string): void;
    /** Where it stands in the window; nowhere, and it goes on unseen. */
    stand(name: string, at: Box | null): void;
    /** To an address; back, on, again, stop; larger, smaller, whole. */
    go(name: string, to: string): void;
    shut(name: string): void;
    take(name: string, all?: boolean): Promise<Taken | null>;
    /** As it looks now. */
    still(name: string): Promise<string>;
    /** The page something is being dragged out of. */
    pulled(): Promise<{ url: string; title: string } | null>;
  };
  /** In one's own browser, or mail. */
  open(url: string): void;
  /** In the system's own folders: a thing's file; for 'home', where Outline is kept; for 'pages', the pages as texts. */
  reveal(thing: string): void;
  /** A folder, chosen in the system's own window; '' when none was. */
  folder(from?: string): Promise<string>;
  /** Whether it is there when the computer starts. */
  starts(on?: boolean): Promise<boolean>;
  quit(): void;
  /** A pointer that passed over the edge was heard of there: it need not be told where it is. */
  heard(): void;
  /** Said by the app: a key pressed anywhere, something chosen at its sign in the bar, a screen added, the window losing the keyboard, the pointer over the edge, whether the window is seen or put away. */
  on(what: 'key' | 'bar' | 'areas' | 'blur' | 'focus' | 'pointer' | 'open' | 'put' | 'site' | 'seen' | 'through' | 'over', hear: (v: unknown) => void): void;
}
export const shell: Shell | null = (window as unknown as { shell?: Shell }).shell ?? null;

export type { Pencil };
/** The edge of the screen, as every window of ours knows it: it alone opens windows and says where they stand. */
export interface Edge {
  scale(value: number): void;
  /** Slide the sheet out with a place on it, the pencil ready, or without taking the keyboard from the app one is in. */
  sheet(to?: string, keys?: boolean): Promise<void>;
  tuck(): void;
  /** The main window, with a place as a tab of it (the one it has, or a new one), and another as a tab after that. With neither, and no tab, it shows the Library. */
  desk(to?: string, beside?: string): Promise<void>;
  /** One thing large, asked for where there is no room: as a tab of the main window. */
  light(id: string): Promise<void>;
  /** Over the other apps, where it was let go. What was out at the edge goes back there: a place is in one window. */
  float(c: Carry, x: number, y: number): Promise<void>;
  /** The page that is out at the edge is taken by its top: it comes loose and floats, under the hand, where it is let go. */
  lift(e: PointerEvent, on: Element): Promise<void>;
  /** What floats in a window goes back: a tab of the main window while that is open, else out at the edge. */
  redock(w: Window): void;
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
  /** Its own menu, under the pointer: where it stands, what the page does when one goes to another app, its sign in the bar. */
  asks(): void;
}
type Ours = Window & { outlineEdge?: Edge };
const opener_ = ((): Ours | null => { try { const o = window.opener as Ours | null; return o && 'outlineEdge' in o ? o : null; } catch { return null; } })();
export const edge = (): Edge | null => (window as Ours).outlineEdge ?? opener_?.outlineEdge ?? null;
