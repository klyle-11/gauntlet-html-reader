// The files Outline is kept in. Every change to a line, a thing or a library is a line of text added at the end of a log:
// when, what, and the fields' new values. Nothing is ever written over, so nothing is lost, and every version of every
// line can be read back.
//
// Each app on each computer adds to a log of its own (log/<who>.jsonl) and reads the others'.
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, watch, type FSWatcher } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Clock, isStamp, stampTime } from './bits.ts';
import { clean, Model, type Kind, type Op, type Row } from './model.ts';
export * from './model.ts';

/** What changed, for whoever is showing it. `from` is the window that did it, or '' for a file or the app itself. */
export interface Change { from: string; rows: Row[] }

export class Store extends Model {
  readonly dir: string;
  readonly clock: Clock;
  private listeners = new Set<(c: Change) => void>();
  private read = new Map<string, number>();          // how much of each log has been read
  private waiting = new Map<string, { stamp: string; kind: Kind; id: string; fields: Record<string, unknown> }>();
  private timer: NodeJS.Timeout | null = null;
  private writing: Promise<unknown> = Promise.resolve();
  private watcher: FSWatcher | null = null;

  constructor(dir: string, who: string) {
    super();
    this.dir = dir;
    this.clock = new Clock(who);
    mkdirSync(this.logs, { recursive: true });
    this.catchUp();
  }
  get logs(): string { return join(this.dir, 'log'); }
  get own(): string { return join(this.logs, `${this.clock.who}.jsonl`); }

  /** Follow the other apps' logs: what they add is on the page a moment later. */
  follow(): void {
    let soon: NodeJS.Timeout | null = null;
    const look = (): void => { soon ??= setTimeout(() => { soon = null; const rows = this.catchUp(); if (rows.length) this.tell({ from: '', rows }); }, 4); };
    try { this.watcher = watch(this.logs, (_, name) => { if (name !== `${this.clock.who}.jsonl`) look(); }); this.watcher.on('error', () => {}); } catch { /* looked at every few seconds all the same */ }
    setInterval(look, 5000).unref();
  }

  on(hear: (c: Change) => void): () => void { this.listeners.add(hear); return () => this.listeners.delete(hear); }
  private tell(c: Change): void { for (const hear of this.listeners) hear(c); }

  /** Read what has been added to every log since the last look. */
  catchUp(): Row[] {
    const rows: Row[] = [];
    let names: string[];
    try { names = readdirSync(this.logs); } catch { return rows; }
    for (const name of names) {
      if (!name.endsWith('.jsonl') || (name === `${this.clock.who}.jsonl` && this.read.has(name))) continue;
      const from = this.read.get(name) ?? 0;
      let text: string, size: number;
      try {
        const fd = openSync(join(this.logs, name), 'r');
        try {
          size = fstatSync(fd).size;
          if (size === from) continue;
          const start = size < from ? 0 : from;      // shorter than it was: another file in its place, read from the top
          const bytes = Buffer.allocUnsafe(size - start);
          let got = 0;
          while (got < bytes.length) { const n = readSync(fd, bytes, got, bytes.length - got, start + got); if (!n) break; got += n; }
          const whole = bytes.lastIndexOf(10, got - 1) + 1;   // a line still being written is left for the next look
          text = bytes.toString('utf8', 0, whole);
          this.read.set(name, start + whole);
        } finally { closeSync(fd); }
      } catch { continue; }
      const now = Date.now();
      for (const row of text.split('\n')) {
        if (!row) continue;
        let given: unknown;
        try { given = JSON.parse(row); } catch { continue; }
        if (!Array.isArray(given)) continue;
        const [stamp, kind, name, fields] = given;
        if (!isStamp(stamp, now)) continue;
        this.clock.saw(stamp);
        const won = this.take(stamp, kind, name, fields);
        if (won) rows.push(won);
      }
    }
    return rows;
  }

  /** Changes made here: kept, written down within a moment, and told to every window. */
  change(ops: Op[], from = ''): Row[] {
    const rows: Row[] = [];
    for (const [kind, name, fields] of ops) {
      const row = this.take(this.clock.stamp(), kind, name, fields);
      if (!row) continue;
      rows.push(row);
      const key = `${kind}/${name}`, before = this.waiting.get(key);
      if (before) { before.stamp = row[0]; Object.assign(before.fields, row[3]); } else this.waiting.set(key, { stamp: row[0], kind, id: name, fields: { ...row[3] } });
    }
    if (this.waiting.size) this.timer ??= setTimeout(() => this.flush(), 250);
    if (rows.length) this.tell({ from, rows });
    return rows;
  }

  /** Everything as it is now, for a window that is opening: each record with the stamp of its latest field. */
  *all(): Generator<Row> {
    for (const [kind, map] of [['place', this.libraries], ['thing', this.things], ['line', this.lines]] as const) for (const r of map.values()) {
      const { id, ...fields } = r, stamps = this.stamps.get(`${kind}/${id}`) ?? {};
      let last = '';
      for (const k in stamps) if (stamps[k] > last) last = stamps[k];
      yield [last || this.clock.stamp(), kind, id, fields];
    }
  }

  private rows(): string {
    const text = [...this.waiting.values()].map((w) => JSON.stringify([w.stamp, w.kind, w.id, w.fields])).join('\n');
    this.waiting.clear();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    return text ? `${text}\n` : '';
  }
  flush(): Promise<unknown> {
    const text = this.rows();
    if (text) { this.read.set(`${this.clock.who}.jsonl`, 0); this.writing = this.writing.then(() => appendFile(this.own, text)).catch((e) => { this.failed = String(e?.message ?? e); }); }
    return this.writing;
  }
  /** Why the last write failed, for the page to say. */
  failed = '';
  close(): void {
    this.watcher?.close();
    const text = this.rows();
    if (text) appendFileSync(this.own, text);
  }

  /** Every version of a record, oldest first, from the logs. */
  history(kind: Kind, name: string): { at: number; fields: Record<string, unknown> }[] {
    const out: { stamp: string; fields: Record<string, unknown> }[] = [], mark = `"${kind}","${name}"`;
    for (const file of existsSync(this.logs) ? readdirSync(this.logs) : []) {
      if (!file.endsWith('.jsonl')) continue;
      for (const row of readFileSync(join(this.logs, file), 'utf8').split('\n')) {
        if (!row.includes(mark)) continue;
        try { const [stamp, k, n, fields] = JSON.parse(row); if (k === kind && n === name && isStamp(stamp)) out.push({ stamp, fields: clean(kind, fields) }); } catch { /* half a line */ }
      }
    }
    return out.sort((a, b) => (a.stamp < b.stamp ? -1 : 1)).map(({ stamp, fields }) => ({ at: stampTime(stamp), fields }));
  }
}
