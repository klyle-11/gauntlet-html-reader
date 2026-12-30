// What the tabs of the main window go by, with nothing of a page in it, so that it can be tried without one.

/** The leaves of the settings: one tab holds them all. */
export const SETTINGS = /^(looks|where|can)$/;
/** One tab for each of these: opening what has a tab already goes to that tab. The Library is one whatever is looked for in it, and so are the settings, and what was kept with no outline chosen, whichever day it stands on. */
export const tabKey = (place: string): string => (SETTINGS.test(place) ? 'looks' : place === 'wall' || place.startsWith('wall:') ? 'wall' : place.startsWith('d:') ? 'days' : place);
/** Only a page or an item can float by itself: the Library and the settings stay in the main window. */
export const canFloat = (place: string): boolean => /^[lt]:/.test(place);
/** Which tab is in front once the one at `shut` is closed, of `n` that there were with `at` in front: its neighbour on the right, else the one on the left; -1 when none is left. */
export const afterShut = (at: number, shut: number, n: number): number => (n < 2 ? -1 : shut < at ? at - 1 : shut > at ? at : Math.min(at, n - 2));
