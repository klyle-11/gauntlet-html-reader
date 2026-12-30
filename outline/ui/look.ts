// How it looks. Colours: a theme and day or night are two settings, and every area has its level by one formula
// (levels.mjs), with the paper the lightest, so what one came to read is what one sees first. Letters: one's own words in
// one face, others' in another. And the paper itself, which can be thinner, or not there at all.
import { complete, contrast, fromOklab, inMode, levels, oklab, toCss } from './levels.mjs';
import { clamp } from '../core/bits.ts';
import type { Own } from '../core/home.ts';
import type { Place } from '../core/model.ts';
import { family } from './faces.ts';
import { standing } from './live.ts';
import { apart } from './accent.ts';
import { mem } from './memory.ts';

type Theme = Record<string, string | boolean>;
export const THEMES: Record<string, { name: string; day: Theme; night: Theme }> = {
  paper: { name: 'Paper', day: complete({ background: '#f3efe6', ink: '#211e18', accent: '#c4481c' }), night: complete({ dark: true, background: '#10161e', ink: '#ebe6da', accent: '#ff9566' }) },
  plain: { name: 'Plain', day: complete({ background: '#f1f1f1', ink: '#191919', accent: '#1f5fbf' }), night: complete({ dark: true, background: '#141414', ink: '#e8e8e8', accent: '#8ab4ff' }) },
  sea: { name: 'Sea', day: complete({ background: '#e8f0f0', ink: '#14282c', accent: '#0f6c78' }), night: complete({ dark: true, background: '#0c1a1f', ink: '#dcebea', accent: '#5fd0cf' }) },
  moss: { name: 'Moss', day: complete({ background: '#edf0e4', ink: '#20261a', accent: '#4f6b1c' }), night: complete({ dark: true, background: '#141a10', ink: '#e6eadb', accent: '#b5d069' }) },
  rose: { name: 'Rose', day: complete({ background: '#f6ecea', ink: '#2b1c1c', accent: '#a83a4c' }), night: complete({ dark: true, background: '#1c1214', ink: '#f1e2e0', accent: '#ff93a0' }) },
};
/**
 * What a colour needs to have words on it: near-black letters or near-white ones, whichever are read best, with a little
 * of its own hue in them. Where neither could be read, the colour gives way, not the words.
 */
export function wordsOn(hex: string): { on: string; ink: string; other: string; muted: string } {
  let [l, a, b] = oklab(hex) as [number, number, number], on = hex;
  const strong = Math.hypot(a, b), some = strong ? Math.min(.016, strong * .16) / strong : 0, near = (light: number): string => fromOklab(light, a * some, b * some);
  const black = near(.205), white = near(.968), dark = contrast(white, hex) > contrast(black, hex), ink = dark ? white : black;
  for (let n = 0; contrast(ink, on) < 5.2 && n < 60; n++) { l += dark ? -.01 : .01; on = fromOklab(l, a, b); }
  const [il, ia, ib] = oklab(ink), [ol, oa, ob] = oklab(on);
  let muted = ink;
  for (let part = .34; part > 0; part -= .04) { muted = fromOklab(il + (ol - il) * part, ia + (oa - ia) * part, ib + (ob - ib) * part); if (contrast(muted, on) >= 4.5) break; muted = ink; }
  return { on, ink, other: dark ? black : white, muted };
}
/** A colour in a word or two, to call a look by. */
export function colourName(hex: string): string {
  const [l, a, b] = oklab(hex), strong = Math.hypot(a, b), hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  if (strong < .018) return l > .93 ? 'White' : l > .78 ? 'Pale grey' : l > .45 ? 'Grey' : l > .28 ? 'Dark grey' : 'Black';
  const name = ([[14, 'pink'], [38, 'red'], [58, 'orange'], [84, 'ochre'], [112, 'yellow'], [132, 'lime'], [158, 'green'], [190, 'mint'], [222, 'cyan'], [264, 'blue'], [298, 'violet'], [336, 'purple'], [361, 'pink']] as const).find(([to]) => hue < to)![1];
  const said = l > .87 && strong < .1 ? `pale ${name}` : l < .42 ? `deep ${name}` : name;
  return said[0].toUpperCase() + said.slice(1);
}

/** The theme's accent as it was meant, for what only marks: a tick, a caret, a line beside something. Words need it darker (`accent`); a mark is seen well enough at three to one. */
function seen(accent: string, paper: string, dark: boolean): string {
  let [l, a, b] = oklab(accent) as [number, number, number], mark = accent;
  for (let n = 0; contrast(mark, paper) < 3.4 && n < 60; n++) { l += dark ? .01 : -.01; mark = fromOklab(l, a, b); }
  return mark;
}

const night = matchMedia('(prefers-color-scheme: dark)');
export const isNight = (own: Own = mem.own): boolean => (own.dark === 'auto' ? night.matches : own.dark === 'dark');

/** Put a look on: the one that is kept, or, while one passes over the choices, that one. */
export function dress(own: Own = mem.own, doc: Document = document): void {
  const theme = THEMES[own.theme] ?? THEMES.paper, root = doc.documentElement;
  const custom = own.paperOn, dark = custom ? contrast(custom, '#ffffff') > contrast(custom, '#000000') : isNight(own);
  const base = dark ? theme.night : theme.day;
  const worn = (custom ? complete({ background: custom, ink: wordsOn(custom).ink, accent: apart(String(base.accent), custom, 4.5), dark }) : inMode(base, dark)) as unknown as Record<string, string>;
  const colours = levels(worn, dark) as unknown as Record<string, string>;
  if (custom) colours.paper = custom;
  root.style.cssText = `${toCss(colours)} --shade: ${dark ? '0 0 0' : '46 36 20'}; --own: ${family(own.mine, 'space-grotesk')}; --theirs: ${family(own.theirs, 'newsreader')}; --size: ${clamp(own.size, 12, 26)}px; --solid: ${clamp(own.solid, 0, 1) * 100}%; --flip: ${colours.ink}; --flip-ink: ${colours.paper}; --mark: ${custom ? apart(String(base.accent), custom) : seen(worn.accent, colours.paper, dark)};${band('mine', own.mineOn)}${band('read', own.theirsOn)}`;
  root.dataset.night = String(dark);
  // What a PDF is printed on: this paper, or the colour one reads on. On a dark one its letters are light.
  root.toggleAttribute('data-darkprint', own.theirsOn ? contrast('#ffffff', wordsOn(own.theirsOn).on) > 4.5 : dark);
  root.toggleAttribute('data-bare', own.solid < 1);
  root.toggleAttribute('data-mine', !!own.mineOn); root.toggleAttribute('data-read', !!own.theirsOn);
  // Where a finger was the words would stay turned.
  root.toggleAttribute('data-turns', own.turns && !matchMedia('(hover: none)').matches); root.toggleAttribute('data-calm', own.still);
  const behind = own.solid < 1 ? mem.things.get(own.behind) : undefined;
  root.toggleAttribute('data-behind', !!behind && !behind.gone);
  if (behind && !behind.gone) root.style.setProperty('--behind', `url("${standing(`/thing/${behind.id}?drawn`, own.still)}")`);
  root.style.colorScheme = dark ? 'dark' : 'light'; root.toggleAttribute('data-night', dark);
}
const band = (whose: string, hex: string): string => { if (!hex) return ''; const c = wordsOn(hex); return ` --${whose}: ${c.on}; --${whose}-ink: ${c.ink}; --${whose}-other: ${c.other}; --${whose}-muted: ${c.muted};`; };
night.addEventListener('change', () => dress());

export { hueOf } from '../core/bits.ts';

/** The room one thing is looked at in: its darkest colour, made dark enough for light words, or light enough by day. */
export function room(tint: string[]): Record<string, string> | null {
  if (!tint.length) return null;
  const [, a, b] = tint.map((t) => oklab(t)).reduce((x, y) => (Math.hypot(y[1], y[2]) > Math.hypot(x[1], x[2]) * 1.6 ? y : x));
  const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, strong = Math.min(.045, Math.hypot(a, b) * .5);
  const at = (l: number, c = strong): string => `oklch(${l} ${c.toFixed(3)} ${hue.toFixed(0)})`;
  return { '--paper': at(.2), '--desk': at(.17), '--rail': at(.15), '--raised': at(.27), '--ink': at(.95, .01), '--muted': at(.74, .02), '--line': at(.36), '--field': at(.15), '--hover': at(.27), '--accent': at(.82, Math.min(.12, strong * 3)), '--mark': at(.8, Math.min(.13, strong * 3.2)), '--flip': at(.95, .01), '--flip-ink': at(.2) };
}

/** With paper or without, the way one last had it: by ⌘⇧B (Ctrl+Shift+B) in any window of Outline. The others hear of it as of any setting. */
export function paper(): void {
  // How solid it was is kept with what every window shares: one may take the paper away in one and bring it back in another.
  const last = mem.lastSolid || 1;
  if (mem.own.solid > 0) mem.lastSolid = mem.own.solid;
  void mem.setOwn({ solid: mem.own.solid ? 0 : last }); dress();
}
