// The window's own copy of everything Outline knows. Nothing the page shows is ever waited for: it is here. A change is
// made here first, then written down by the app; what other windows and other apps change arrives as they do it.
//
// Undoing is one thing everywhere. Typing, dragging, throwing away, renaming: each is a change, each can be taken back,
// in the order it was done.
import { Clock, newId } from '../core/bits.ts';
import { together, type Told } from '../core/both.ts';
import type { Own } from '../core/home.ts';
import { Active } from '../core/active.ts';
import { clean, Model, type Kind, type Line, type Op, type Row } from '../core/model.ts';
import type { Carry } from './drag.ts';
import type { Asker } from './ask.ts';
import type { Errand } from './errand.ts';

/** Where the pencil was: a line, and how far along it. */
export interface Caret { line: string; at: number }
interface Step { do: Op[]; undo: Op[]; at: number; key: string; goes: boolean; before: Caret | null; after: Caret | null }
type Hear = (rows: Row[], from: string) => void;

export class Memory extends Model {
  readonly window = newId();
  own = {} as Own;
  lastSolid = 1; // Restore the same paper opacity from the sheet or the desk.
  home = '';
  /** Why something could not be written down, for the page to say. */
  trouble = '';
  /** Documents that are locked in the hub: they are not named here. */
  shut = new Set<string>();
  /** What other apps put on pages since someone last looked at those: lines, by page. */
  private late: Record<string, string[]> = {};
  /** Those of a page that are still there. */
  unseen(page: string): string[] { return (this.late[page] ?? []).filter((id) => { const l = this.lines.get(id); return l && !l.gone && l.page === page; }); }
  /** How many of what was saved for later (it stands on days) nobody has looked at. */
  unseenLater(): number { return Object.keys(this.late).reduce((n, page) => n + (page[0] === 'd' ? this.unseen(page).length : 0), 0); }
  /** On which days each outline was worked on: what the app knows of it, and what is changed here and heard of since. */
  readonly active = new Active();
  private worked(rows: Row[], was: string[]): void { rows.forEach(([stamp, kind, id, f], i) => this.active.saw(this, stamp, kind, id, f, was[i])); }
  /** How many pages show each sheet now, in all windows: what is written on one that is shown twice is told at once. */
  readonly shownBy = new Map<string, number>();
  showing(sheet: string, by: 1 | -1): void { const n = (this.shownBy.get(sheet) ?? 0) + by; if (n > 0) this.shownBy.set(sheet, n); else this.shownBy.delete(sheet); }
  /** What is being carried, from whichever window to whichever. */
  carry: Carry | null = null;
  /** One of our windows has taken it. */
  landed = false;
  /** The windows that can ask whether to keep a copy of a page (ask.ts): one of them does, for all. And the pages someone said "Not now" to, which are not asked about again while Outline runs. */
  readonly asking = { all: new Set<Asker>(), no: new Set<string>() };
  /** A word one went to look up, and where it was met. */
  errand: Errand | null = null;
  private clock = new Clock('window');
  private hears = new Set<Hear>();
  private others = new Set<(said: Record<string, unknown>) => void>();
  /** What the app has not heard of yet. */
  private out: Told[] = [];
  private sending = false;
  private done: Step[] = [];
  private undone: Step[] = [];

  async load(): Promise<void> {
    const text = await (await fetch('/api/all')).text(), first = text.indexOf('\n');
    const head = JSON.parse(first < 0 ? text : text.slice(0, first)) as { own: Own; home: string; shut?: string[]; unseen?: Record<string, string[]>; active?: unknown };
    this.active.join(head.active);
    this.own = head.own; this.home = head.home; this.shut = new Set(head.shut); this.late = head.unseen ?? {};
    for (const f of this.first) f();
    const rows: Row[] = [], told = this.hears.size > 0, mine = new Map<string, object>();
    // What was changed here and the app has not heard of yet stands as it is here.
    for (const [kind, id, fields] of this.out) mine.set(`${kind}/${id}`, { ...mine.get(`${kind}/${id}`), ...fields });
    if (first > 0) for (const [kind, id, fields] of JSON.parse(`[${text.slice(first + 1).replaceAll('\n', ',')}]`) as [Kind, string, Record<string, unknown>][]) { const won = this.whole(kind, id, mine.size && mine.has(`${kind}/${id}`) ? { ...fields, ...mine.get(`${kind}/${id}`) } : fields); if (won && told) rows.push(['', kind, id, won]); }
    if (rows.length) this.tell(rows, '');
  }

  /** What other windows and apps change, as they do it. */
  async follow(): Promise<void> {
    for (let first = true; ; first = false) {
      try {
        if (!first) await this.load();
        const reader = (await fetch(`/api/follow?by=${this.window}`)).body!.pipeThrough(new TextDecoderStream()).getReader();
        for (let rest = ''; ;) {
          const { done, value } = await reader.read();
          if (done) break;
          const parts = (rest + value).split('\n');
          rest = parts.pop()!;
          for (const p of parts) if (p) this.hear(JSON.parse(p) as { from?: string; rows?: Row[] });
        }
      } catch { /* the app is closing, or starting again */ }
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  private hear(said: { from?: string; rows?: Row[] } & Record<string, unknown>): void {
    if (typeof said.trouble === 'string') this.trouble = said.trouble;
    if (said.unseen) this.late = said.unseen as Record<string, string[]>;
    // Kept in another folder from now on: read again from there. (The app starts itself again.)
    if (said.again) { setTimeout(() => location.reload(), 250); return; }
    if (Array.isArray(said.shut)) { const all = new Set(said.shut as string[]), turned = [...all, ...this.shut].filter((id) => all.has(id) !== this.shut.has(id)); this.shut = all; if (turned.length) this.tell(turned.map((id): Row => ['', 'thing', id, {}]), ''); }
    if (!said.rows) { this.say(said); return; }
    if (said.from === this.window) return;
    for (const f of this.first) f();
    const rows: Row[] = [], was: string[] = [];
    for (const [stamp, kind, id, fields] of said.rows) {
      this.clock.saw(stamp);
      const from = kind === 'line' ? this.lines.get(id)?.page ?? '' : '';
      // What was written here just now and is still on its way to the app belongs in it as well: the app puts both together the same way.
      const mine = kind === 'line' && typeof fields.words === 'string' ? this.out.find((o) => o[0] === 'line' && o[1] === id && o[3] !== undefined) : undefined;
      const won = this.take(stamp, kind, id, mine ? { ...fields, words: together(mine[3]!, fields.words as string, this.lines.get(id)!.words).words } : fields, true);
      if (won) { rows.push(won); was.push(from); }
    }
    this.worked(rows, was);
    if (rows.length) this.tell(rows, said.from ?? '');
  }
  /** Asked before a change from elsewhere is taken in: a page puts what is half typed into memory first. */
  readonly first = new Set<() => void>();
  on(hear: Hear): () => void { this.hears.add(hear); return () => this.hears.delete(hear); }
  onSaid(hear: (said: Record<string, unknown>) => void): () => void { this.others.add(hear); return () => this.others.delete(hear); }
  /** Something that is not a change to what is kept, for every window of ours. */
  say(said: Record<string, unknown>): void { for (const f of [...this.others]) f(said); }
  private tell(rows: Row[], from: string): void { for (const f of [...this.hears]) f(rows, from); }
  /** A window that is closed is told nothing any more: its functions are known by whose they are. */
  forget(whose: object): void { for (const all of [this.hears, this.others, this.first] as Set<object>[]) for (const f of [...all]) if (Object.getPrototypeOf(f) === whose) all.delete(f); }

  private get(kind: Kind, id: string): Record<string, unknown> | undefined { return (kind === 'line' ? this.lines : kind === 'thing' ? this.things : this.libraries).get(id) as unknown as Record<string, unknown> | undefined; }

  /** Change something. `by` is the page that did it, which shows it already; `key` joins typing into one step to undo; one that `goes` with what is done next is taken back with it. */
  change(ops: Op[], { by = '', key = '', goes = false, before = null, after = null, keep = true }: { by?: string; key?: string; goes?: boolean; before?: Caret | null; after?: Caret | null; keep?: boolean } = {}): void {
    const rows: Row[] = [], undo: Op[] = [], real: Op[] = [], told: Told[] = [], from: string[] = [];
    for (const [kind, id, given] of ops) {
      const fields = clean(kind, given) as Record<string, unknown>, was = this.get(kind, id), old: Record<string, unknown> = {}, on = kind === 'line' ? String(was?.page ?? '') : '';
      if (was) for (const k in fields) old[k] = was[k]; else old.gone = Date.now();
      const row = this.take(this.clock.stamp(), kind, id, fields);
      if (!row) continue;
      from.push(on);
      rows.push(row); real.push([kind, id, row[3]] as Op); undo.unshift([kind, id, old] as Op);
      told.push((was && kind === 'line' && row[3].words !== undefined ? [kind, id, row[3], old.words] : [kind, id, row[3]]) as Told);
    }
    if (!rows.length) return;
    this.worked(rows, from);
    if (keep) {
      const last = this.done.at(-1), now = Date.now();
      if (last && now - last.at < 1200 && (last.goes || (key && last.key === key))) { last.do.push(...real); last.undo.unshift(...undo); Object.assign(last, { at: now, key, goes, after, before: last.before ?? before }); } else this.done.push({ do: real, undo, at: now, key, goes, before, after });
      if (this.done.length > 400) this.done.shift();
      this.undone = [];
    }
    this.send(told);
    this.tell(rows, by);
  }

  /** Take back the last thing done, or do it again. Where the pencil was comes back with it. */
  undo(again = false): Caret | null | undefined {
    for (const f of this.first) f();
    const step = (again ? this.undone : this.done).pop();
    if (!step) return undefined;
    (again ? this.done : this.undone).push(step);
    const all = again ? step.do.map(([k, id, f]) => [k, id, Object.hasOwn(f, 'made') && !Object.hasOwn(f, 'gone') ? { ...f, gone: 0 } : f] as Op) : step.undo, left = again ? step.undo : step.do, now = new Map<string, string>();
    // Only what was done here is taken back. What came into the same line from elsewhere since stays in it.
    const ops = all.map(([kind, id, fields], i): Op => {
      const { words } = fields as Partial<Line>, was = (left[left.length - 1 - i][2] as Partial<Line>).words, here = now.get(id) ?? this.lines.get(id)?.words;
      if (kind !== 'line' || words === undefined) return [kind, id, fields] as Op;
      const said = was === undefined || here === undefined || here === was ? words : together(was, here, words).words;
      now.set(id, said);
      return [kind, id, { ...fields, words: said }];
    });
    step.at = 0;
    this.change(ops, { keep: false });
    return again ? step.after : step.before;
  }
  get canUndo(): boolean { return this.done.length > 0; }

  private send(ops: Told[]): void { this.out.push(...ops); if (!this.sending) void this.post(); }
  private async post(): Promise<void> {
    this.sending = true;
    await Promise.resolve();
    while (this.out.length) {
      // They count as not sent until the app has answered.
      const ops = this.out.slice();
      try {
        const { failed = '' } = await (await fetch('/api/change', { method: 'POST', body: JSON.stringify({ from: this.window, ops }) })).json() as { failed?: string };
        this.out.splice(0, ops.length);
        if (this.trouble !== failed) { this.trouble = failed; this.say({ trouble: failed }); }
      } catch { if (!this.trouble) { this.trouble = 'Outline’s app is not answering. What you write is kept here until it does.'; this.say({ trouble: this.trouble }); } await new Promise((r) => setTimeout(r, 1000)); }
    }
    this.sending = false;
  }
  async setOwn(own: Partial<Own>): Promise<void> { Object.assign(this.own, own); await fetch('/api/own', { method: 'POST', body: JSON.stringify(own) }); }
}

/** One copy for every window of the app: a card that floats uses the memory of the edge that opened it. */
const shared = ((): Memory | null => { try { return (window.opener as { outlineMemory?: Memory } | null)?.outlineMemory ?? null; } catch { return null; } })();
export const mem: Memory = shared ?? new Memory();
export const owner = !shared;
if (shared) addEventListener('pagehide', () => shared.forget(Function.prototype));
(window as unknown as { outlineMemory: Memory }).outlineMemory = mem;
