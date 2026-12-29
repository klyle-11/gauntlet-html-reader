// The typefaces that come with Outline. Each is drawn to nearly the same height of its small letters, and on the same
// band of colour, so that choosing another changes the voice and not the page.
export interface Face {
  id: string; name: string; sort: 'sans' | 'serif' | 'type';
  /** How much larger than it was cut. */
  by: number;
  /** What its files hold: weights and sizes (a small letter is cut wider than a large one), weights only, or one each. */
  files: 'opsz' | 'wght' | 'each';
  upright?: true;
}
export const FACES: Face[] = [
  { id: 'space-grotesk', name: 'Space Grotesk', sort: 'sans', by: 1, files: 'wght', upright: true },
  { id: 'inter', name: 'Inter', sort: 'sans', by: .92, files: 'opsz' },
  { id: 'instrument-sans', name: 'Instrument Sans', sort: 'sans', by: .97, files: 'wght' },
  { id: 'figtree', name: 'Figtree', sort: 'sans', by: .985, files: 'wght' },
  { id: 'atkinson-hyperlegible-next', name: 'Atkinson', sort: 'sans', by: .99, files: 'wght' },
  { id: 'schibsted-grotesk', name: 'Schibsted', sort: 'sans', by: .95, files: 'wght' },
  { id: 'bricolage-grotesque', name: 'Bricolage', sort: 'sans', by: .945, files: 'opsz', upright: true },
  { id: 'newsreader', name: 'Newsreader', sort: 'serif', by: 1.08, files: 'opsz' },
  { id: 'literata', name: 'Literata', sort: 'serif', by: .975, files: 'opsz' },
  { id: 'source-serif-4', name: 'Source Serif', sort: 'serif', by: 1.02, files: 'opsz' },
  { id: 'eb-garamond', name: 'Garamond', sort: 'serif', by: 1.15, files: 'wght' },
  { id: 'crimson-pro', name: 'Crimson', sort: 'serif', by: 1.12, files: 'wght' },
  { id: 'lora', name: 'Lora', sort: 'serif', by: .985, files: 'wght' },
  { id: 'fraunces', name: 'Fraunces', sort: 'serif', by: 1.01, files: 'opsz' },
  { id: 'courier-prime', name: 'Courier', sort: 'type', by: 1.06, files: 'each' },
];
/** A face by its name here, or any other that is on the computer, by the name it has there. */
export function family(id: string, otherwise: string): string {
  const f = FACES.find((x) => x.id === id), last = f?.sort === 'serif' ? 'Georgia, serif' : f?.sort === 'type' ? 'monospace' : 'system-ui, sans-serif';
  return f ? `"o-${f.id}", ${last}` : `"${id.replace(/["\\\n;{}]/g, '')}", "o-${otherwise}"`;
}
