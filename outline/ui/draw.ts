// Making parts of a page. h('div.card', { onclick }, 'words', other) is that element with those inside.
type Kid = Node | string | number | null | false | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(spec: K | `${K}.${string}`, props: Record<string, unknown> | null = null, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const [tag, ...names] = spec.split('.'), el = document.createElement(tag) as HTMLElementTagNameMap[K];
  if (names.length) el.className = names.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v as Record<string, string>)) { if (p.startsWith('--')) el.style.setProperty(p, x); else (el.style as unknown as Record<string, string>)[p] = x; }
    else if (k in el && k !== 'list' && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.flat().filter((x): x is Node | string => x !== null && x !== false && x !== undefined).map((x) => (typeof x === 'number' ? String(x) : x)));
  return el;
}

/** Words with their own colour behind them, as wide as the words are: what there is when there is no paper. */
export const ink = (...kids: (Kid | Kid[])[]): HTMLSpanElement => h('span.ink', null, ...kids);

/** A small sign, drawn as lines on a 16 by 16 square. */
export function sign(d: string, name = ''): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('class', 'sign');
  if (name) svg.setAttribute('aria-label', name); else svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
export const SIGNS = {
  wall: 'M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z',
  gear: 'M6.9 3.4L7.1 1.7L8.9 1.7L9.1 3.4L10.4 4L11.9 2.9L13.1 4.1L12 5.6L12.6 6.9L14.3 7.1L14.3 8.9L12.6 9.1L12 10.4L13.1 11.9L11.9 13.1L10.4 12L9.1 12.6L8.9 14.3L7.1 14.3L6.9 12.6L5.6 12L4.1 13.1L2.9 11.9L4 10.4L3.4 9.1L1.7 8.9L1.7 7.1L3.4 6.9L4 5.6L2.9 4.1L4.1 2.9L5.6 4zM8 6a2 2 0 1 1 0 4a2 2 0 0 1 0-4z',
  find: 'M7 2.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 0 1 0-9zM10.4 10.4L13.8 13.8',
  play: 'M5 3l8 5-8 5z', pause: 'M5 3v10M11 3v10', sound: 'M2.5 6h2.3L8.5 3v10L4.8 10H2.5zM10.7 5.8a3 3 0 0 1 0 4.4M12.6 4a5.7 5.7 0 0 1 0 8', quiet: 'M2.5 6h2.3L8.5 3v10L4.8 10H2.5zM10.8 6.2l3.6 3.6M14.4 6.2l-3.6 3.6', close: 'M4 4l8 8M12 4l-8 8', back: 'M10 3L5 8l5 5', next: 'M6 3l5 5-5 5',
  look: 'M1.500 12.500L5 3.500l3.500 9M2.700 9.500h4.600M14.500 7v5.500M14.500 9.800a2.300 2.700 0 1 1-4.600 0a2.300 2.700 0 1 1 4.600 0',
  dropper: 'M9.500 3.500l3 3M8 5l3 3M9 6L4 11v1.500h1.500l5-5M10.500 4.500l1-1a1.400 1.400 0 0 1 2 2l-1 1',
  web: 'M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zM2 8h12M8 2c2 2 2.6 4 2.6 6S10 12 8 14M8 2C6 4 5.4 6 5.4 8S6 12 8 14',
  to: 'M4.500 11.500l7-7M6 4.500h5.500v5.500',
  tall: 'M3 2.500h10M3 13.500h10M8 5v6M6 6.800l2-2l2 2M6 9.200l2 2l2-2', fits: 'M3 6h10M3 10h10M8 1v2.500M6.300 2.200L8 3.900l1.700-1.700M8 15v-2.500M6.300 13.800L8 12.100l1.700 1.700',
  large: 'M9.5 2.500h4v4M13.500 2.500L9 7M6.500 13.500h-4v-4M2.500 13.500L7 9', small: 'M13.500 2.500L9 7M9 3.500V7h3.500M2.500 13.500L7 9M7 12.500V9H3.500', sheet: 'M4 2.500h5.500l3 3v8H4zM9.500 2.500v3h3', trash: 'M2.5 4.500h11M6 4.500V2.500h4v2M4 4.500l.6 9h6.800l.6-9M6.700 7v4M9.300 7v4', folder: 'M2 4h4l1.500 1.500H14V13H2z',
  seen: 'M1.500 8c3-5 10-5 13 0c-3 5-10 5-13 0zM8 6.200a1.800 1.800 0 1 1 0 3.600a1.800 1.800 0 0 1 0-3.600', unseen: 'M1.500 8c3-5 10-5 13 0c-3 5-10 5-13 0zM3 13L13 3',
  leave: 'M8 10V2.5M5 5.500l3-3l3 3M3 8.500V13h10V8.500',
  own: 'M2.500 3.500h6M2.500 7h3.500M8 8.500h5.500v5H8zM6 11H3.500V9',
  past: 'M2.500 3v3.200h3.200M2.700 6.200a5.700 5.700 0 1 1-.3 3M8 5v3.200l2.200 1.400',
  keep: 'M11.5 2.5v11M8 5l3.5 3L8 11M2.5 8h9', dock: 'M2.5 3.5h11v9h-11zM10 3.5v9M4.8 8h2.900M6.200 6.500l1.500 1.500l-1.500 1.500', fold: 'M3 4h10M3 8h6M3 12h4', plus: 'M8 3v10M3 8h10', more: 'M3.5 8h.01M8 8h.01M12.5 8h.01', float: 'M3 6.5h7V13H3zM6 6.500V3h7v7h-3', out: 'M6 3h7v7M13 3L6 10M10 9v4H3V6h4',
  fetch: 'M8 2.5v8M4.800 7.300L8 10.500l3.200-3.200M3 13.500h10', copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3', check: 'M3 8.500l3.200 3.200L13 4.800', busy: 'M8 2.500a5.500 5.500 0 1 0 5.500 5.500', pencil: 'M3 13l.600-2.800l7.300-7.300l2.200 2.200l-7.300 7.300zM9.500 4.300l2.200 2.200', enter: 'M4 2.500v6.500h8.500M9.500 6l3 3l-3 3', onward: 'M3 8h9.500M9 4.500L12.500 8L9 11.500',
};

export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
/** ⌘ on a Mac, Ctrl elsewhere. */
export const cmd = (e: KeyboardEvent | MouseEvent): boolean => (MAC ? e.metaKey : e.ctrlKey);
export const clock = (s: number): string => { const t = Math.max(0, Math.floor(s)), m = Math.floor(t / 60) % 60, hrs = Math.floor(t / 3600), two = (n: number): string => String(n).padStart(2, '0'); return hrs ? `${hrs}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`; };
export const elsewhere = (e: Element | EventTarget | null, sel: string): HTMLElement | null => (e instanceof Element ? e.closest<HTMLElement>(sel) : null);
/** How much larger two fingers that spread, or ⌘ and the wheel, make something: one notch of a wheel is a small step. */
export const spread = (e: WheelEvent): number => Math.exp(-Math.max(-12, Math.min(12, e.deltaY)) * .01);
