// The wire: how the programs on one computer talk to each other, with nothing in between. No network, no port, no
// browser, no window that has to be in front, no file that has to be noticed.
//
// Each app opens a socket of its own in one private folder (~/.wire) and keeps a line open to every other app that is
// there. So when there is something to send, the line is open and the other app is listening already: sending is one write
// from memory to memory. A file is never sent. Its place on the disk is, and whoever takes it makes a clone, which moves
// no bytes however long the film is.
//
// This file stands on its own: another app takes a copy of it. WIRE.md says what goes over the wire.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer, type Server, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** What an app says of itself: its name for people, how to start it, and what it can be asked to do. */
export interface Card { app: string; name: string; start?: string[]; takes: string[] }
export type Message = { do: string } & Record<string, unknown>;
export type Reply = Record<string, unknown>;
/** `from` is the app that asks, and `name` what people call it. */
export type Answer = (message: Message, from: string, name: string) => Reply | void | Promise<Reply | void>;

export const wireDir = (env = process.env): string => env.WIRE_DIR || join(homedir(), '.wire');
const MOST = 16 * 1024 * 1024;
const NAME = /^[a-z][a-z0-9-]{0,30}$/;

interface Line { app: string; name: string; socket: Socket; asked: Map<number, { done: (r: Reply) => void; fail: (e: Error) => void; timer: NodeJS.Timeout }>; follows: Set<string> }

export class Wire {
  readonly dir: string;
  private card: Card;
  private answer: Answer;
  private key = randomBytes(18).toString('base64url');
  private server: Server | null = null;
  private lines = new Map<string, Line>();
  private opening = new Map<string, Promise<Line | null>>();
  private open = new Set<Socket>();
  private hears = new Map<string, Set<(value: unknown) => void>>();   // "<app> <what>" → who wants it here
  private last = new Map<string, unknown>();                          // what was said last, for one that begins to follow
  private count = 0;
  private closed = false;
  /** An app came or went. */
  onChange: (app: string, here: boolean) => void = () => {};

  constructor(card: Card, answer: Answer, dir = wireDir()) {
    if (!NAME.test(card.app)) throw new Error(`not a name for the wire: ${card.app}`);
    this.card = card; this.answer = answer; this.dir = dir;
  }

  private at(app: string): string {
    // Windows has no sockets in folders; its pipes are named in one place for everybody, so the name says whose it is.
    return process.platform === 'win32' ? `\\\\.\\pipe\\wire-${createHash('sha256').update(`${this.dir}\n${app}`).digest('hex').slice(0, 24)}` : join(this.dir, `${app}.sock`);
  }

  /** Listen, say who we are, and open a line to everyone who is there. False when this app is already running. */
  async start(): Promise<boolean> {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32') {
      chmodSync(this.dir, 0o700);
      if (await this.line(this.card.app, true)) return false;
      rmSync(this.at(this.card.app), { force: true });      // left by one that stopped without closing
    }
    const server = createServer((s) => this.hear(s, null));
    const listening = await new Promise<boolean>((done) => { server.once('error', () => done(false)); server.listen(this.at(this.card.app), () => done(true)); });
    if (!listening) return false;
    server.on('error', () => {});
    this.server = server;
    if (process.platform !== 'win32') chmodSync(this.at(this.card.app), 0o600);
    // The card is written after the socket is there and before the others are looked for: of two apps that start at the
    // same moment, at least one finds the other.
    this.write(`${this.card.app}.json`, JSON.stringify({ ...this.card, key: this.key }));
    await Promise.all(this.known().filter((c) => c.app !== this.card.app).map((c) => this.line(c.app).catch(() => null)));
    this.collect();
    return true;
  }

  close(): void {
    this.closed = true;
    this.server?.close();
    for (const s of this.open) s.destroy();
    if (this.server && process.platform !== 'win32') rmSync(this.at(this.card.app), { force: true });
  }

  /** Every app that has ever said who it is, running or not. */
  known(): (Card & { key?: string })[] {
    let names: string[] = [];
    try { names = readdirSync(this.dir); } catch { return []; }
    return names.filter((n) => n.endsWith('.json')).flatMap((n) => { const c = this.cardOf(n.slice(0, -5)); return c ? [c] : []; });
  }
  private cardOf(app: string): (Card & { key?: string }) | null {
    if (!NAME.test(app)) return null;
    try {
      const c = JSON.parse(readFileSync(join(this.dir, `${app}.json`), 'utf8'));
      return c?.app === app && Array.isArray(c.takes) ? { ...c, name: String(c.name ?? app) } : null;
    } catch { return null; }
  }
  /** Apps with a line open now. */
  here(): string[] { return [...this.lines.keys()]; }

  // sending ------------------------------------------------------------------------------------------------------------

  /** One question, one answer. */
  async ask(app: string, message: Message, wait = 5000): Promise<Reply> {
    const line = this.lines.get(app) ?? await this.line(app);
    if (!line) throw new Error(`${app} is not running`);
    return new Promise<Reply>((done, fail) => {
      const n = ++this.count, timer = setTimeout(() => { line.asked.delete(n); fail(new Error(`${app} did not answer`)); }, wait);
      line.asked.set(n, { done, fail, timer });
      line.socket.write(`${JSON.stringify({ ...message, n })}\n`);
    });
  }

  /** Open a line to an app that may have come since, for what is followed. Whether it is there. */
  async call(app: string): Promise<boolean> { return !!await this.line(app); }

  /** Something the other app should know, with no answer wanted. False when it isn't there. */
  tell(app: string, message: Message): boolean {
    const line = this.lines.get(app);
    if (!line) return false;
    line.socket.write(`${JSON.stringify(message)}\n`);
    return true;
  }

  /** Ask an app that may not be running: it is started, unless that can wait, and finds the message there. */
  async send(app: string, message: Message, start = true): Promise<Reply> {
    if (this.lines.has(app) || await this.line(app)) return this.ask(app, message);
    const card = this.cardOf(app);
    if (!card) throw new Error(`${app} is not on this computer`);
    appendFileSync(join(this.dir, `${app}.jsonl`), `${JSON.stringify({ ...message, i: this.card.app })}\n`, { mode: 0o600 });
    if (start && card.start?.length) spawn(card.start[0], card.start.slice(1), { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
    return { waiting: true };
  }

  /** Something others may be following: what is playing, what is open. Each hears it as it is said. */
  say(what: string, value: unknown): void {
    this.last.set(what, value);
    const text = `${JSON.stringify({ on: what, value })}\n`;
    for (const line of this.lines.values()) if (line.follows.has(what) && line.socket.writableLength < MOST) line.socket.write(text);
  }

  /** Hear what an app says, from now on, through its being closed and opened again. */
  follow(app: string, what: string, hear: (value: unknown) => void): () => void {
    const key = `${app} ${what}`, all = this.hears.get(key) ?? new Set();
    this.hears.set(key, all.add(hear));
    this.tell(app, { do: 'follow', what });
    return () => { all.delete(hear); if (!all.size) { this.hears.delete(key); this.tell(app, { do: 'let go', what }); } };
  }

  // lines --------------------------------------------------------------------------------------------------------------

  /** Open a line to an app, if it is running. Asked for twice at once, it is one line. */
  private line(app: string, only = false): Promise<Line | null> {
    const had = this.lines.get(app), now = only ? undefined : this.opening.get(app);
    if (had || now) return now ?? Promise.resolve(had!);
    const opens = this.dial(app, only).finally(() => { if (this.opening.get(app) === opens) this.opening.delete(app); });
    if (!only) this.opening.set(app, opens);
    return opens;
  }
  private async dial(app: string, only: boolean): Promise<Line | null> {
    const card = this.cardOf(app);
    if (!card) return null;
    const socket = createConnection(this.at(app));
    const there = await new Promise<boolean>((done) => { socket.once('connect', () => done(true)); socket.once('error', () => done(false)); });
    if (!there || only) { socket.destroy(); return there ? { app, name: card.name, socket, asked: new Map(), follows: new Set() } : null; }
    socket.write(`${JSON.stringify({ i: this.card.app, name: this.card.name, key: card.key })}\n`);
    return this.hear(socket, app, card.name);
  }

  /** Listen on a socket. `app` is who is at the other end when we opened it; one who opened it to us says so first. */
  private hear(socket: Socket, app: string | null, name = ''): Line | null {
    let line: Line | null = app ? this.join(app, name, socket) : null;
    const parts: Buffer[] = [];
    let size = 0;
    this.open.add(socket);
    socket.setNoDelay(true);
    socket.on('data', (chunk: Buffer) => {
      let from = 0, end: number;
      while ((end = chunk.indexOf(10, from)) >= 0) {
        const piece = chunk.subarray(from, end), text = parts.length ? Buffer.concat([...parts, piece]).toString() : piece.toString();
        parts.length = 0; size = 0; from = end + 1;
        let m: Record<string, unknown>;
        try { m = JSON.parse(text); } catch { continue; }
        if (!m || typeof m !== 'object') continue;
        if (line) this.got(line, m);
        else if (typeof m.i === 'string' && NAME.test(m.i) && m.key === this.key) line = this.join(m.i, String(m.name ?? m.i).slice(0, 80), socket);
        else { socket.destroy(); return; }
      }
      if (from < chunk.length) { parts.push(chunk.subarray(from)); size += chunk.length - from; if (size > MOST) socket.destroy(); }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      this.open.delete(socket);
      if (!line) return;
      for (const { fail, timer } of line.asked.values()) { clearTimeout(timer); fail(new Error(`${line.app} closed`)); }
      if (this.lines.get(line.app) === line) { this.lines.delete(line.app); if (!this.closed) this.onChange(line.app, false); }
    });
    return line;
  }

  private join(app: string, name: string, socket: Socket): Line {
    const line: Line = { app, name, socket, asked: new Map(), follows: new Set() };
    this.lines.set(app, line);
    for (const key of this.hears.keys()) if (key.startsWith(`${app} `)) socket.write(`${JSON.stringify({ do: 'follow', what: key.slice(app.length + 1) })}\n`);
    this.onChange(app, true);
    return line;
  }

  private got(line: Line, m: Record<string, unknown>): void {
    // An answer has the number of its question. Whatever else is in it is its own, also when it is called `on`.
    if (typeof m.do !== 'string' && m.n !== undefined) {
      const asked = line.asked.get(m.n as number);
      if (!asked) return;
      line.asked.delete(m.n as number);
      clearTimeout(asked.timer);
      if (m.error) asked.fail(new Error(String(m.error))); else asked.done(m);
      return;
    }
    if (typeof m.on === 'string') { for (const hear of this.hears.get(`${line.app} ${m.on}`) ?? []) hear(m.value); return; }
    if (typeof m.do !== 'string') return;
    if (m.do === 'follow' && typeof m.what === 'string') { line.follows.add(m.what); if (this.last.has(m.what)) line.socket.write(`${JSON.stringify({ on: m.what, value: this.last.get(m.what) })}\n`); return; }
    if (m.do === 'let go' && typeof m.what === 'string') { line.follows.delete(m.what); return; }
    const reply = (r: Reply): void => { if (m.n !== undefined && !line.socket.destroyed) line.socket.write(`${JSON.stringify({ ...r, do: undefined, n: m.n })}\n`); };
    let out: Reply | void | Promise<Reply | void>;
    try { out = this.answer(m as Message, line.app, line.name); } catch (e) { return reply({ error: words(e) }); }
    if (out instanceof Promise) out.then((r) => reply(r ?? {}), (e) => reply({ error: words(e) })); else reply(out ?? {});
  }

  /** What was left for this app while it was closed. */
  private collect(): void {
    const left = join(this.dir, `${this.card.app}.jsonl`), mine = `${left}.${process.pid}`;
    let text: string;
    try { renameSync(left, mine); text = readFileSync(mine, 'utf8'); rmSync(mine); } catch { return; }
    for (const row of text.split('\n')) {
      if (!row) continue;
      try { const { i, ...m } = JSON.parse(row), from = typeof i === 'string' && NAME.test(i) ? i : '', r = this.answer(m, from, this.cardOf(from)?.name ?? from); if (r instanceof Promise) r.catch(() => {}); } catch { /* not a message */ }
    }
  }

  private write(name: string, text: string): void {
    const at = join(this.dir, name);
    writeFileSync(`${at}.${process.pid}`, text, { mode: 0o600 });
    renameSync(`${at}.${process.pid}`, at);
  }
}
const words = (e: unknown): string => (e instanceof Error ? e.message : String(e));
