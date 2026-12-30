// Outline from a terminal and by an assistant: with it open, with it closed, and before it was ever opened.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { connect } from '../core/answers.ts';
import { dayOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dirs: string[] = [], open: Outline[] = [], START = resolve(import.meta.dirname, '..', 'start.mjs'), TODAY = `d:${dayOf(Date.now())}`;
after(() => { for (const o of open) o.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** A computer of its own: a folder for Outline, one for its settings, one for the wire. */
function computer(): { dir: string; opens(): Outline; types(args: string[], comes?: string): Promise<{ out: string; wrong: string; code: number }> } {
  const dir = mkdtempSync(join(tmpdir(), 'terminal-')), env = { ...process.env, OUTLINE_HOME: join(dir, 'home'), OUTLINE_OWN: join(dir, 'own'), WIRE_DIR: join(dir, 'wire') };
  dirs.push(dir);
  return {
    dir,
    opens() { const o = new Outline(env.OUTLINE_HOME, new Settings(env.OUTLINE_OWN)); open.push(o); connect(o, [], { dir: env.WIRE_DIR }); return o; },
    types: (args, comes = '') => new Promise((done) => {
      const p = spawn(process.execPath, [START, ...args], { env, cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', wrong = '';
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { wrong += d; });
      p.on('close', (code) => done({ out: out.trimEnd(), wrong: wrong.trimEnd(), code: code ?? -1 }));
      p.stdin.end(comes);
    }),
  };
}
const words = (o: Outline, page = TODAY): string[] => o.store.page(page).map(({ line, depth }) => '>'.repeat(depth) + (line.look ? `${line.look}:` : '') + line.words);
const there = async (dir: string): Promise<void> => { for (let n = 0; !existsSync(join(dir, 'wire', 'outline.json')) && n < 400; n++) await new Promise((r) => setTimeout(r, 5)); };

test('what is typed is put, found, read, changed and taken back in the Outline that is open', async () => {
  const c = computer(), o = c.opens();
  await there(c.dir);
  const put = await c.types(['put', 'buy', 'milk']), [at, where] = put.out.split('\t');
  assert.deepEqual([put.code, put.wrong, where, words(o)], [0, '', 'Saved for later', ['buy milk']]);
  await c.types(['put', '--to', 'Gears', '--title', 'How it turns', '--file', 'wheel.txt', 'the big one'], '');
  assert.equal(o.library('Gears'), null, 'a file that is not there is not put');
  writeFileSync(join(c.dir, 'wheel.txt'), 'x'.repeat(9000));
  const [found, piped, many] = await Promise.all([c.types(['find', 'milk']), c.types(['put', '--to', 'Gears'], '# To think with\n\n- one\n- two\n'), c.types(['put', '--to', 'Things', '--title', 'How it turns', '--file', 'wheel.txt', 'the big one'])]);
  assert.deepEqual(found.out.split('\t'), [at, TODAY.slice(2), 'buy milk']);
  assert.deepEqual([piped.code, words(o, `l:${o.library('Gears')!.id}`)], [0, ['h1:To think with', 'li:one', 'li:two']]);
  assert.deepEqual([many.wrong, o.store.things.get(o.store.page(`l:${o.library('Things')!.id}`)[0].line.things[0])!.title], ['', 'How it turns'], 'a file is meant from where one is');
  const [read, places, lines, wrong] = await Promise.all([c.types(['read', 'gears']), c.types(['places']), c.types(['read', 'Gears', '--json']), c.types(['read', 'Wheels'])]);
  assert.equal(read.out, '# To think with\n\n- one\n- two');
  assert.deepEqual(places.out.split('\n').map((l) => l.split('\t')[1]).sort(), ['Gears', 'Saved for later', 'Things']);
  assert.deepEqual(JSON.parse(lines.out).lines.map((l: { text: string }) => l.text), ['To think with', 'one', 'two']);
  assert.deepEqual([wrong.code, wrong.out, wrong.wrong], [1, '', 'Nothing here is called “Wheels”.']);
  await c.types(['change', at, 'buy', 'oat', 'milk']); await c.types(['change', at, '--done']);
  assert.deepEqual([o.store.line(at.slice(2))!.words, o.store.line(at.slice(2))!.done], ['buy oat milk', true]);
});

test('with Outline closed it is read all the same, and what is put waits for it', async () => {
  const c = computer(), o = c.opens();
  await there(c.dir);
  await o.put({ to: 'Gears', text: 'what the hand has turned' });
  await o.store.flush(); o.close();
  const before = readFileSync(join(c.dir, 'home', 'log', `${o.store.clock.who}.jsonl`), 'utf8');
  const [found, read, put] = await Promise.all([c.types(['find', 'turned']), c.types(['read', 'Gears']), c.types(['put', '--to', 'Gears', 'the head can use'])]);
  assert.match(found.out, /^n:\S+\tGears\twhat the hand has turned$/);
  assert.equal(read.out, 'what the hand has turned');
  assert.deepEqual([put.code, put.out, put.wrong], [0, '', 'Outline is closed. It has this as soon as it opens.']);
  assert.equal(readFileSync(join(c.dir, 'home', 'log', `${o.store.clock.who}.jsonl`), 'utf8'), before, 'reading writes nothing');
  const again = c.opens();
  for (let n = 0; words(again, `l:${again.library('Gears')!.id}`).length < 2 && n < 400; n++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(words(again, `l:${again.library('Gears')!.id}`), ['what the hand has turned', 'the head can use']);
});

test('before it was ever opened, and with words it does not know, it says so', async () => {
  const c = computer(), [put, odd, help, option] = await Promise.all([c.types(['put', 'x']), c.types(['dance']), c.types(['--help']), c.types(['put', '--colour', 'x'])]);
  assert.deepEqual([put.code, put.wrong], [1, 'Outline was never open on this computer. Open it once: then it takes what is sent.']);
  assert.match(odd.wrong, /^Outline does not know how to “dance”/);
  assert.match(help.out, /outline put buy milk/);
  assert.deepEqual([odd.code, help.code, option.code], [1, 0, 1]);
});

test('an assistant is told what it can do, does it, and hears what went wrong', async () => {
  const c = computer(), o = c.opens();
  await there(c.dir);
  const ask = (id: number, method: string, params: object = {}): string => JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const { out, code } = await c.types(['mcp'], [
    ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Some Assistant', version: '1' } }), JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    ask(2, 'tools/list'), ask(3, 'tools/call', { name: 'put', arguments: { to: 'Gears', text: '- [ ] turn it\n- then say why', url: 'https://essays.localhost/wheels' } }), ask(4, 'tools/call', { name: 'read', arguments: { at: 'nowhere' } }), ask(5, 'resources/list'), ask(6, 'ping'), 'not json', '',
  ].join('\n')), said = new Map(out.split('\n').map((l) => { const m = JSON.parse(l); return [m.id, m]; }));
  assert.equal(code, 0);
  assert.deepEqual([said.get(1).result.protocolVersion, said.get(1).result.serverInfo.name], ['2025-06-18', 'outline']);
  assert.deepEqual(said.get(2).result.tools.map((t: { name: string }) => t.name), ['find', 'read', 'places', 'put', 'change', 'open']);
  assert.equal(said.get(3).result.isError, undefined);
  assert.deepEqual(words(o, `l:${o.library('Gears')!.id}`), ['', '>todo:turn it', '>li:then say why']);
  assert.equal([...o.store.things.values()][0].via, 'Some Assistant', 'who brought it is said');
  assert.deepEqual([said.get(4).result.isError, said.get(4).result.content[0].text], [true, 'Nothing here is called “nowhere”.']);
  assert.deepEqual([said.get(5).error.code, said.get(6).result, said.get(null).error.code], [-32601, {}, -32700]);
});
