// How it looks. Colours: a theme and day or night are two settings, and every area has its level by one formula
// (levels.mjs), with the paper the lightest, so what one came to read is what one sees first. Letters: one's own words in
// one face, others' in another. And the paper itself, which can be thinner, or not there at all.
import { complete, inMode, levels, oklab, toCss } from './levels.mjs';
import { clamp } from '../core/bits.ts';
import type { Own } from '../core/home.ts';
import type { Place } from '../core/model.ts';
import { family } from './faces.ts';
import { mem } from './memory.ts';

type Theme = Record<string, string | boolean>;
export const THEMES: Record<string, { name: string; day: Theme; night: Theme }> = {
  paper: { name: 'Paper', day: complete({ background: '#f3efe6', ink: '#211e18', accent: '#c4481c' }), night: complete({ dark: true, background: '#10161e', ink: '#ebe6da', accent: '#ff9566' }) },
  plain: { name: 'Plain', day: complete({ background: '#f1f1f1', ink: '#191919', accent: '#1f5fbf' }), night: complete({ dark: true, background: '#141414', ink: '#e8e8e8', accent: '#8ab4ff' }) },
  sea: { name: 'Sea', day: complete({ background: '#e8f0f0', ink: '#14282c', accent: '#0f6c78' }), night: complete({ dark: true, background: '#0c1a1f', ink: '#dcebea', accent: '#5fd0cf' }) },
  moss: { name: 'Moss', day: complete({ background: '#edf0e4', ink: '#20261a', accent: '#4f6b1c' }), night: complete({ dark: true, background: '#141a10', ink: '#e6eadb', accent: '#b5d069' }) },
  rose: { name: 'Rose', day: complete({ background: '#f6ecea', ink: '#2b1c1c', accent: '#a83a4c' }), night: complete({ dark: true, background: '#1c1214', ink: '#f1e2e0', accent: '#ff93a0' }) },
};
const night = matchMedia('(prefers-color-scheme: dark)');
export const isNight = (own: Own = mem.own): boolean => (own.dark === 'auto' ? night.matches : own.dark === 'dark');

/** Put a look on: the one that is kept, or, while one passes over the choices, that one. */
export function dress(own: Own = mem.own, doc: Document = document): void {
  const theme = THEMES[own.theme] ?? THEMES.paper, dark = isNight(own), root = doc.documentElement;
  const colours = levels(inMode(dark ? theme.night : theme.day, dark), dark);
  root.style.cssText = `${toCss(colours)} --shade: ${dark ? '0 0 0' : '46 36 20'}; --own: ${family(own.mine, 'space-grotesk')}; --theirs: ${family(own.theirs, 'newsreader')}; --size: ${clamp(own.size, 12, 26)}px; --solid: ${clamp(own.solid, 0, 1) * 100}%;`;
  root.dataset.night = String(dark);
  root.toggleAttribute('data-bare', own.solid < 1);
  const behind = own.solid < 1 ? mem.things.get(own.behind) : undefined;
  root.toggleAttribute('data-behind', !!behind && !behind.gone);
  if (behind && !behind.gone) root.style.setProperty('--behind', `url("/thing/${behind.id}")`);
  root.style.colorScheme = dark ? 'dark' : 'light';
}
night.addEventListener('change', () => dress());

/** A library's own hue, from its name's letters unless one was chosen. The same on every device. */
export function hueOf(l: Pick<Place, 'id' | 'tint'>): number {
  if (l.tint) { const [, a, b] = oklab(l.tint); return Math.round((Math.atan2(b, a) * 180 / Math.PI + 360) % 360); }
  let n = 7;
  for (const c of l.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return (n * 47) % 360;
}

/** The room one thing is looked at in: its darkest colour, made dark enough for light words, or light enough by day. */
export function room(tint: string[]): Record<string, string> | null {
  if (!tint.length) return null;
  const [, a, b] = tint.map((t) => oklab(t)).reduce((x, y) => (Math.hypot(y[1], y[2]) > Math.hypot(x[1], x[2]) * 1.6 ? y : x));
  const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, strong = Math.min(.045, Math.hypot(a, b) * .5);
  const at = (l: number, c = strong): string => `oklch(${l} ${c.toFixed(3)} ${hue.toFixed(0)})`;
  return { '--paper': at(.2), '--desk': at(.17), '--rail': at(.15), '--raised': at(.27), '--ink': at(.95, .01), '--muted': at(.74, .02), '--line': at(.36), '--field': at(.15), '--hover': at(.27), '--accent': at(.82, Math.min(.12, strong * 3)) };
}
