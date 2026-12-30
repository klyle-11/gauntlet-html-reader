// Everything one can do here, once: its name, its keys, the words one might look for it by, and what does it. What ⌘K finds
// besides what was kept, what “/” offers in a line, and the list of all of it, are this list.
import type { Own } from '../core/home.ts';
import type { Desk } from './desk.ts';
import { MAC } from './draw.ts';
import type { Looks } from './looks.ts';
import { mem } from './memory.ts';
import type { Page } from './page.ts';
import { edge, shell } from './shell.ts';

export interface Can {
  name: string;
  /** Its keys, as they are written on the keys of this computer. */
  keys?: string;
  /** Typed at the beginning of a line, it does the same. */
  sign?: string;
  /** Other words for it. */
  also?: string;
  go(): void;
}
/** 'Mod-Shift-b' as people see it: ⇧⌘B on a Mac, Ctrl+Shift+B elsewhere. */
export function keyed(keys: string): string {
  const all = keys.split('-'), key = all.pop() || '-', said = { ArrowUp: '↑', ArrowDown: '↓', Enter: MAC ? '↩' : 'Enter', Tab: MAC ? '⇥' : 'Tab' }[key] ?? key.toUpperCase();
  return MAC ? `${['Ctrl', 'Alt', 'Shift', 'Mod'].filter((m) => all.includes(m)).map((m) => ({ Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' })[m]).join('')}${said}` : [...['Mod', 'Alt', 'Shift'].filter((m) => all.includes(m)).map((m) => ({ Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' })[m]), said].join('+');
}
/** A browser keeps some keys for itself: these do it only in the app. */
const ours = (keys: string): string | undefined => (shell ? keyed(keys) : undefined);

/** What a line can become, and what can be put in it: by the name the page knows it by. */
export const IN_A_LINE: { act: string; name: string; sign?: string; keys?: string; also?: string }[] = [
  { act: 'h1', name: 'Heading', sign: '#', keys: 'Mod-Alt-1', also: 'title large section h1' }, { act: 'h2', name: 'Smaller heading', sign: '##', keys: 'Mod-Alt-2', also: 'h2 subheading title' }, { act: 'h3', name: 'Smallest heading', sign: '###', keys: 'Mod-Alt-3', also: 'h3 subheading title' },
  { act: 'li', name: 'Point', sign: '-', also: 'bullet list item dot' }, { act: 'ol', name: 'Numbered', sign: '1.', also: 'number list ordered steps' }, { act: 'todo', name: 'To do', sign: '[]', also: 'task checkbox check box tick done' },
  { act: 'quote', name: 'Quotation', sign: '>', also: 'quote blockquote citation' }, { act: 'code', name: 'Code', sign: '```', also: 'program monospace snippet block' }, { act: 'maths', name: 'Maths', sign: '```math', also: 'formula equation latex tex' },
  { act: 'turtle', name: 'Turtle', sign: '```turtle', also: 'logo papert draw drawing picture program geometry' }, { act: 'plain', name: 'Only words', also: 'paragraph text normal plain nothing' }, { act: 'hr', name: 'A rule across', sign: '---', also: 'line divider separator horizontal' },
  { act: 'name', name: 'Name an outline', sign: '[[', also: 'link page mention tag connect hash' }, { act: 'file', name: 'A picture or a file…', also: 'image photo upload attach insert film video pdf' }, { act: 'table', name: 'A table', also: 'grid cells rows columns' },
  { act: 'today', name: 'Today’s date', also: 'day now date' }, { act: 'now', name: 'What time it is', also: 'clock hour now time' }, { act: 'again', name: 'Bring it back later', keys: 'Mod-Alt-r', also: 'remember spaced repetition review remind learn return resurface inkling' },
];
export const ON_WORDS: { act: string; name: string; sign?: string; keys?: string; also?: string }[] = [
  { act: 'b', name: 'Bold', sign: '**so**', keys: 'Mod-b', also: 'strong heavy' }, { act: 'i', name: 'Slanted (Italic)', sign: '_so_', keys: 'Mod-i', also: 'italic emphasis' }, { act: 'm', name: 'Marked (Highlight)', sign: '==so==', keys: 'Mod-Shift-h', also: 'highlight marker yellow' },
  { act: 's', name: 'Struck out (Strikethrough)', sign: '~~so~~', keys: 'Mod-Shift-x', also: 'strike strikethrough cross' }, { act: 'c', name: 'As code', sign: '`so`', keys: 'Mod-e', also: 'monospace' },
  { act: 'own', name: 'An outline of its own', keys: 'Mod-Shift-Enter', also: 'extract split off separate note page link zettel evergreen new' }, { act: 'seek', name: 'Look it up on the web', keys: 'Mod-l', also: 'search google browser' },
];
const ON_THE_PAGE: { act: string; name: string; keys?: string; also?: string }[] = [
  { act: 'in', name: 'A step in, under what is above (Indent)', keys: 'Tab', also: 'indent deeper nest' }, { act: 'out', name: 'A step out (Outdent)', keys: 'Shift-Tab', also: 'outdent higher' }, { act: 'up', name: 'Up, with what is under it', keys: 'Alt-ArrowUp', also: 'move line' }, { act: 'down', name: 'Down, with what is under it', keys: 'Alt-ArrowDown', also: 'move line' },
  { act: 'fold', name: 'Fold away what is under it, or open it', keys: 'Mod-.', also: 'collapse expand toggle hide' }, { act: 'heads', name: 'Only the headings', keys: 'Mod-Shift-.', also: 'collapse all contents overview structure' }, { act: 'next', name: 'The next heading; of a to-do, that it is done', keys: 'Mod-Enter', also: 'section tick' }, { act: 'note', name: 'A note about this outline', keys: 'Mod-Alt-m', also: 'comment annotate' },
];

/** All of it, for a window with these in it. */
export function cans(desk: Desk, looks: Looks): Record<string, Can[]> {
  const page = (): Page | undefined => (desk.now.view.page && !desk.now.view.page.reads.length ? desk.now.view.page : desk.main.view.page), of = (all: { act: string; name: string; sign?: string; keys?: string; also?: string }[]): Can[] => all.map(({ act, ...x }) => ({ ...x, ...(x.keys ? { keys: keyed(x.keys) } : {}), go: () => page()?.act(act) })), own = (v: Partial<Own>) => (): void => looks.keep(v);
  return {
    'Go': [
      { name: 'Library by date: what was done each day', keys: ours('Mod-t'), also: 'today now day time recent history activity created edited', go: () => desk.go('when') }, { name: 'Saved for later: what was kept with no outline chosen', also: 'later unfiled inbox loose not in any outline keep read save', go: () => desk.go('later') }, { name: 'Library: find anything kept', keys: keyed('Mod-k'), also: 'search wall all look find', go: () => desk.find() }, { name: 'New outline', keys: ours('Mod-n'), also: 'create page note document library begin', go: () => desk.begin() },
      { name: 'Back', keys: keyed('Mod-['), go: () => desk.now.step() }, ...(desk.tabs ? [{ name: 'Close tab', keys: keyed('Mod-w'), also: 'shut put away', go: () => desk.tabs!.close() }, { name: 'Next tab', keys: keyed('Mod-Shift-]'), also: 'switch', go: () => desk.tabs!.step(1) }, { name: 'Previous tab', keys: keyed('Mod-Shift-['), also: 'switch', go: () => desk.tabs!.step(-1) }, { name: 'Pop out: this tab as a window over other apps', also: 'float window detach card', go: () => desk.tabs!.float(desk.now, screenX + 120, screenY + 120) }] : [{ name: 'Close what is beside', keys: keyed('Mod-\\'), also: 'close pane put away', go: () => { const p = desk.panes.at(-1)!; if (!p.main) desk.shut(p); } }]),
      { name: 'Undo', keys: keyed('Mod-z'), also: 'undo', go: () => desk.undo() }, { name: 'Redo', keys: keyed('Mod-Shift-z'), also: 'redo', go: () => desk.undo(true) }, { name: 'This page as it was before (History)', also: 'history versions time earlier restore changes past', go: () => page()?.versions() },
      { name: 'Share or export', also: 'export copy print share send save docx word pdf markdown web take elsewhere', go: () => desk.now.ways() },
    ],
    'In a line': of(IN_A_LINE), 'On words': of(ON_WORDS), 'With lines': of(ON_THE_PAGE),
    'Appearance': [
      { name: 'Settings: Appearance', also: 'colours typefaces paper look theme font settings appearance style preferences how looks', go: () => desk.go('looks') }, { name: 'Toggle paper (0%)', keys: keyed('Mod-Shift-b'), also: 'transparent background bare opacity toggle with without', go: () => looks.paper() }, { name: 'Next look', keys: keyed('Mod-Shift-l'), also: 'theme switch', go: () => looks.next() },
      { name: 'Day', also: 'light mode bright white', go: own({ dark: 'light' }) }, { name: 'Night', also: 'dark mode black', go: own({ dark: 'dark' }) }, { name: 'Day and night as the computer has them', also: 'auto system light dark', go: own({ dark: 'auto' }) },
      { name: 'Larger', keys: keyed('Mod-+'), also: 'zoom in bigger size', go: () => looks.size(1) }, { name: 'Smaller', keys: keyed('Mod--'), also: 'zoom out size', go: () => looks.size(-1) }, { name: 'As large as it was at first', keys: keyed('Mod-0'), also: 'zoom reset size', go: () => looks.size(0) },
      { name: 'Films and GIFs move, or stand still', also: 'video autoplay play motion animation stop pause movies moving pictures webm', go: () => looks.keep({ still: !mem.own.still }) },
    ],
    'All of it': [
      { name: 'Settings: Storage & sync', also: 'where it is kept who writes here sync synchronise cloud icloud drive dropbox onedrive google folder files phone iphone other computer move backup save settings', go: () => desk.go('where') }, { name: 'Settings: Commands', also: 'everything it can do help keys shortcuts commands keyboard list how', go: () => desk.go('can') },
      ...(edge() ? [{ name: 'Strip options', also: 'edge names tabs left right hide sight menu bar tray icon sign login startup start computer page stays stay goes away faint fade transparent another app blur tall quit', go: () => edge()!.asks() }] : []),
      { name: 'An outline that shows how it works', also: 'help guide tutorial example learn start begin manual try', go: () => void guide(desk) },
    ],
  };
}
/** Those that go by these words, the nearest first. */
export function named(all: Record<string, Can[]>, q: string, most = 40): Can[] {
  const words = q.toLowerCase().replace(/^[/>?]\s*/, '').match(/[\p{L}\p{N}+[\]#-]+/gu) ?? [];
  if (!words.length) return q === '>' ? Object.values(all).flat() : [];
  const score = (c: Can): number => { const name = c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u), also = (c.also ?? '').split(' '); let n = 0; for (const w of words) { const s = name[0] === w ? 5 : name.some((x) => x === w) ? 4 : name.some((x) => x.startsWith(w)) ? 3 : also.includes(w) ? 2.5 : w.length > 2 && also.some((x) => x.startsWith(w)) ? 2 : 0; if (!s) return 0; n += s; } return n / words.length; };
  return Object.values(all).flat().map((c) => ({ c, n: score(c) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, most).map((x) => x.c);
}

export async function guide(desk: Desk): Promise<void> {
  const { GUIDE } = await import('./guide.ts'), had = [...mem.libraries.values()].find((l) => !l.gone && l.name === GUIDE.name);
  if (had) { desk.go(`l:${had.id}`, 'here', '', desk.main); return; }
  const { page } = await (await fetch('/api/put', { method: 'POST', body: JSON.stringify({ as: 'outline', to: GUIDE.name, md: GUIDE.md }) })).json() as { page: string };
  for (let n = 0; n < 40 && !mem.libraries.has(page.slice(2)); n++) await new Promise((r) => setTimeout(r, 25));
  desk.go(page, 'here', '', desk.main);
}
