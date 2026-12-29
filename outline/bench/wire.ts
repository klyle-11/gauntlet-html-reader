// How long it takes for something sent by one program to be in another, over the wire and the usual ways. Two real
// programs; run with: node bench/wire.ts
import { fork, spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdtempSync, openSync, readFileSync, statSync, writeSync, closeSync, rmSync, watch } from 'node:fs';
import { createServer, request, Agent } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Wire } from '../core/wire.ts';

const now = (): number => Number(process.hrtime.bigint()) / 1e6;     // the same clock in both programs
if (process.argv[2] === 'other') {
  const dir = process.argv[3], file = join(dir, 'shared.jsonl');
  const w = new Wire({ app: 'other', name: 'Other', takes: [] }, (m) => (m.do === 'one way' ? void process.send!({ at: now(), n: m.k }) : { at: now() }), dir);
  await w.start();
  const http = createServer((q, r) => { q.resume(); q.on('end', () => r.end(JSON.stringify({ at: now() }))); });
  http.listen(0, '127.0.0.1', () => {
    let size = 0;
    const look = (): void => { try { const s = statSync(file).size; if (s > size) { size = s; const last = JSON.parse(readFileSync(file, 'utf8').trimEnd().split('\n').at(-1) || '{}'); process.send!({ file: now(), k: last.k }); } } catch { /* not yet */ } };
    watch(dir, look);
    process.send!({ port: (http.address() as { port: number }).port });
  });
  process.on('message', () => process.exit(0));
} else {
  const dir = mkdtempSync(join(tmpdir(), 'wire-bench-')), file = join(dir, 'shared.jsonl');
  appendFileSync(file, '\n');
  const other = fork(new URL(import.meta.url), ['other', dir]);
  const next = <T>(key: string): Promise<T> => new Promise((r) => { const hear = (m: unknown): void => { if (key in (m as object)) { other.off('message', hear); r(m as T); } }; other.on('message', hear); });
  const { port } = await next<{ port: number }>('port');
  const w = new Wire({ app: 'outline', name: 'Outline', takes: [] }, () => {}, dir);
  await w.start();
  const picture = { do: 'put', to: 'd:2026-12-25', text: 'A leader is elected by a majority', from: { url: 'https://example.org/raft', title: 'Raft' }, quote: 'x'.repeat(300) };
  const middle = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1];
  const run = async (n: number, one: () => Promise<number>): Promise<number> => { const t: number[] = []; for (let i = 0; i < n; i++) t.push(await one()); return middle(t.slice(Math.min(50, n >> 2))); };
  const http = (agent: Agent | undefined) => (): Promise<number> => new Promise((done) => { const t = now(); const q = request({ port, host: '127.0.0.1', method: 'POST', agent }, (r) => { let s = ''; r.on('data', (c) => { s += c; }); r.on('end', () => done(JSON.parse(s).at - t)); }); q.end(JSON.stringify(picture)); });
  const rows: [string, number][] = [];
  let turn = 0;
  const wire = await run(3000, async () => { const t = now(); return ((await w.ask('other', picture)).at as number) - t; });
  rows.push(['the wire', wire]);
  rows.push(['HTTP to this computer, kept open', await run(1000, http(new Agent({ keepAlive: true, maxSockets: 1 })))]);
  rows.push(['HTTP to this computer, a new connection each time', await run(300, http(new Agent({ keepAlive: false })))]);
  rows.push(['a file in a shared folder that is watched', await run(60, async () => { const k = ++turn; await new Promise((r) => setTimeout(r, 3)); const heard = new Promise<number>((r) => { const hear = (m: unknown): void => { const got = m as { file?: number; k?: number }; if (got.k === k) { other.off('message', hear); r(got.file!); } }; other.on('message', hear); }); const t = now(); appendFileSync(file, `${JSON.stringify({ ...picture, k })}\n`); return (await heard) - t; })]);
  rows.push(['a program started to carry it (browser native messaging, a link like app://…)', await run(20, () => new Promise((done) => { const t = now(); spawn(process.execPath, ['-e', '0']).on('exit', () => done(now() - t)); }))]);
  rows.push(['a file in a shared folder looked at every 15 seconds', 7500]);
  const big = join(dir, 'film.mp4'), fd = openSync(big, 'w'), mb = Buffer.alloc(1 << 20, 7);
  for (let i = 0; i < 400; i++) writeSync(fd, mb);
  closeSync(fd);
  let t = now(); copyFileSync(big, join(dir, 'copied.mp4')); const copied = now() - t;
  const { keep } = await import('../core/files.ts').catch(() => ({ keep: null })) as { keep: null | ((from: string, to: string) => Promise<string>) };
  let kept = NaN, how = '';
  if (keep) { t = now(); how = await keep(big, join(dir, 'kept.mp4')); kept = now() - t; }
  console.log('From one program to the other, middle of many tries:\n');
  for (const [name, ms] of rows) console.log(`${(ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : `${ms.toFixed(1)} ms`).padStart(10)}  ${`${Math.round(ms / wire).toLocaleString('en')}×`.padStart(9)}  ${name}`);
  console.log(`\nA film of 400 MB: copied in ${copied.toFixed(0)} ms${keep ? `, taken over the wire in ${kept.toFixed(2)} ms (${how})` : ''}`);
  other.send('done'); w.close(); rmSync(dir, { recursive: true, force: true }); process.exit(0);
}
