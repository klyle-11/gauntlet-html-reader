// What other apps put on pages that nobody has looked at since. The edge marks those pages until someone does. So it is
// remembered on this computer, also while Outline is closed.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Came, Outline } from './outline.ts';

/** The last so many of a page, and the pages where something came last. */
const LINES = 200, PAGES = 100;
const isIt = (v: unknown): v is Record<string, string[]> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([page, all]) => /^[dlot]:[\w-]{8,40}$/.test(page) && Array.isArray(all) && all.every((id) => typeof id === 'string'));

export class Unseen {
  private o: Outline;
  private all = new Map<string, string[]>();
  /** The pages in sight in any window. */
  sight: () => string[] = () => [];
  onChange: () => void = () => {};

  constructor(o: Outline) { this.o = o; try { const had = JSON.parse(readFileSync(this.file, 'utf8')); if (isIt(had)) this.all = new Map(Object.entries(had)); } catch { /* nothing came yet */ } }
  private get file(): string { return join(this.o.settings.dir, 'unseen.json'); }
  /** By page, the lines that are still there. */
  get now(): Record<string, string[]> { return Object.fromEntries([...this.all].map(([page, all]) => [page, all.filter((id) => { const l = this.o.store.lines.get(id); return l && !l.gone && l.page === page; })] as const).filter(([, all]) => all.length)); }

  came({ page, lines }: Came): void {
    if (this.seen(page)) return;
    const had = this.all.get(page) ?? [];
    this.all.delete(page);
    this.all.set(page, [...had, ...lines.filter((id) => !had.includes(id))].slice(-LINES));
    for (const old of [...this.all.keys()].slice(0, -PAGES)) this.all.delete(old);
    this.keep();
  }
  /** A window shows something else than it did. */
  /** In sight in a window. What was saved for later stands on days, and is in sight wherever the Library is. */
  private seen(page: string): boolean { const at = this.sight(); return at.includes(page) || (page[0] === 'd' && at.includes('wall')); }
  looked(): void { let any = false; for (const page of [...this.all.keys()]) if (this.seen(page)) any = this.all.delete(page) || any; if (any) { this.keep(); this.onChange(); } }
  private keep(): void { try { writeFileSync(`${this.file}.part`, JSON.stringify(this.now), { mode: 0o600 }); renameSync(`${this.file}.part`, this.file); } catch { /* marked for as long as Outline is open */ } }
}
