// What the tabs of the main window go by, with nothing of a page in it, so that it can be tried without one.

/** The leaves of the settings: one tab holds them all. */
export const SETTINGS = /^(looks|where|can)$/;
/** One tab for each of these: opening what has a tab already goes to that tab. The Library is one whatever is looked for in it, and so are the settings, and what was kept with no outline chosen, whichever day it stands on. */
export const tabKey = (place: string): string => (SETTINGS.test(place) ? 'looks' : place === 'wall' || place.startsWith('wall:') ? 'wall' : place.startsWith('d:') ? 'days' : place);
/** Only a page or an item can float by itself: the Library and the settings stay in the main window. */
export const canFloat = (place: string): boolean => /^[lt]:/.test(place);
/** Which tab is in front once the one at `shut` is closed, of `n` that there were with `at` in front: its neighbour on the right, else the one on the left; -1 when none is left. */
export const afterShut = (at: number, shut: number, n: number): number => (n < 2 ? -1 : shut < at ? at - 1 : shut > at ? at : Math.min(at, n - 2));

/** The two that are always in the bar, and open as a panel beside the page in front: the Library and the settings. '' for anything else, which is a tab of its own. */
export type Fixed = 'wall' | 'looks';
export const fixedOf = (place: string): Fixed | '' => { const k = tabKey(place); return k === 'wall' || k === 'looks' ? k : ''; };
/** The panel beside the page: never narrower than this, and the page beside it keeps that much where the window has it. */
export const SLOT = { least: 352, page: 360 };
/** How wide the panel is in a window `win` wide: a third of it until one has pulled the divider (`want`), and then that, as far as the window lets it. */
export const slotWide = (win: number, want = 0): number => { const lo = Math.min(SLOT.least, win - 120), hi = Math.max(lo, win - SLOT.page); return Math.round(Math.max(lo, Math.min(want || win / 3, hi))); };
/** Which place the page at the edge shows once the one it showed has no tab any more: the tab in front in the main window, else the first there is; '' when none is left. */
export const afterGone = (list: string[], front: string): string => (list.includes(front) ? front : list[0] ?? '');
