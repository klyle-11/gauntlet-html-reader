// What another app put on a page is marked until a window has that page in sight: also after Outline was closed, and not
// where somebody looks already.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { connect } from '../core/answers.ts';
import { api, type Handler } from '../core/api.ts';
import { dayOf } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';

const dirs: string[] = [], open: { close(): void }[] = [];
const place = (): string => { const d = mkdtempSync(join(tmpdir(), 'unseen-')); dirs.push(d); return d; };
after(() => { for (const x of open) x.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const until = async (is: () => boolean, what: string): Promise<void> => { const t = Date.now(); while (!is()) { if (Date.now() - t > 3000) throw new Error(`it did not happen: ${what}`); await new Promise((r) => setTimeout(r, 5)); } };
const TODAY = `d:${dayOf(Date.now())}`;

/** Outline with a window or two: what each was told, and what each has in sight. */
const opened = (home = place(), own = place()): { o: Outline; home: string; own: string; h: Handler; window(by: string): Promise<{ told: any[]; shows(...at: string[]): Promise<void>; shut(): void }>; first(): Promise<any> } => {
  const o = new Outline(home, new Settings(own)), dir = place(), h = api(o, dir, [connect(o, [], { dir })]);
  open.push(o);
  return { o, home, own, h, first: async () => JSON.parse((await (await h(new Request('http://x/api/all'))).text()).split('\n')[0]), window: async (by) => {
    const told: any[] = [], reader = (await h(new Request(`http://x/api/follow?by=${by}`))).body!.pipeThrough(new TextDecoderStream() as any).getReader();
    void (async () => { for (let rest = ''; ;) { const { done, value } = await reader.read(); if (done) return; const parts = (rest + value).split('\n'); rest = parts.pop()!; told.push(...parts.filter(Boolean).map((p) => JSON.parse(p))); } })().catch(() => {});
    const shut = (): void => void reader.cancel();
    open.push({ close: shut });
    return { told, shut, shows: async (...at) => { await h(new Request('http://x/api/open', { method: 'POST', body: JSON.stringify({ by, at }) })); } };
  } };
};
const comes = async (o: Outline, to: string, text: string): Promise<string> => { const { line, page } = await o.put({ to, text, via: 'PiP Player' }); o.came({ page, lines: [line], via: 'PiP Player' }); return line; };

test('it is marked until a window shows that page, and every window hears so', async () => {
  const { o, window, first } = opened(), a = await window('a'), b = await window('b');
  const one = await comes(o, 'Gears', 'one'), two = await comes(o, 'Gears', 'two'), three = await comes(o, 'today', 'three'), gears = `l:${o.library('Gears')!.id}`, all = { [gears]: [one, two], [TODAY]: [three] };
  assert.deepEqual([o.unseen.now, (await first()).unseen], [all, all]);
  await until(() => [a, b].every((w) => w.told.some((t) => t.came?.lines[0] === three && t.unseen[gears].length === 2)), 'both know');
  await a.shows(gears);
  await until(() => [a, b].every((w) => { const t = w.told.at(-1); return t.unseen && !t.unseen[gears] && t.unseen[TODAY].length === 1; }), 'both know that it was seen');
  await comes(o, 'Gears', 'seen as it comes');
  assert.deepEqual(o.unseen.now, { [TODAY]: [three] });
  await a.shows();
  const later = await comes(o, 'Gears', 'the page is put away again');
  assert.deepEqual(o.unseen.now[gears], [later]);
  // A window that is gone has nothing in sight, whatever it said last.
  await b.shows(gears); assert.ok(!(gears in o.unseen.now));
  b.shut(); await new Promise((r) => setTimeout(r, 20));
  await comes(o, 'Gears', 'nobody is there');
  assert.equal(Object.values(o.unseen.now[gears]).length, 1);
});

test('what was taken away, or put on another page, is not waited for there', async () => {
  const { o } = opened(), one = await comes(o, 'Gears', 'one'), two = await comes(o, 'Gears', 'two'), gears = `l:${o.library('Gears')!.id}`;
  o.store.change([['line', one, { gone: Date.now() }]]);
  assert.deepEqual(o.unseen.now, { [gears]: [two] });
  o.store.change([['line', two, { page: TODAY }]]);
  assert.deepEqual(o.unseen.now, {});
});

test('it is remembered on this computer; what is not a list of ours says nothing', async () => {
  const { o, home, own } = opened(), one = await comes(o, 'Gears', 'one'), gears = `l:${o.library('Gears')!.id}`;
  await o.store.flush(); o.close();
  const again = opened(home, own);
  assert.deepEqual(again.o.unseen.now, { [gears]: [one] });
  await (await again.window('a')).shows(gears);
  again.o.close();
  assert.deepEqual(opened(home, own).o.unseen.now, {});
  for (const wrong of ['{', '[1]', '{"x":["y"]}', `{"${gears}":[1]}`, 'null']) { writeFileSync(join(own, 'unseen.json'), wrong); assert.deepEqual(opened(home, own).o.unseen.now, {}, wrong); }
});

test('what was saved for later is seen wherever the Library is in sight', async () => {
  const { o, window } = opened(), a = await window('a');
  const one = await comes(o, 'Saved for later', 'one'), two = await comes(o, 'Gears', 'two'), gears = `l:${o.library('Gears')!.id}`;
  assert.deepEqual(o.unseen.now, { [TODAY]: [one], [gears]: [two] });
  await a.shows('wall');
  assert.deepEqual(o.unseen.now, { [gears]: [two] });
  await comes(o, 'today', 'seen as it comes');
  assert.deepEqual(o.unseen.now, { [gears]: [two] });
});
