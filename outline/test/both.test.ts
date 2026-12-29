// Two change the same line without knowing of each other: what both did is there, and where only one of the two can be, the other can be chosen.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { along, Both, meeting, merged, told } from '../core/both.ts';
import { Store } from '../core/store.ts';

const top = mkdtempSync(join(tmpdir(), 'outline-both-')), open: Pc[] = [];
after(() => { for (const p of open) p.shut(); rmSync(top, { recursive: true, force: true }); });

/** A computer with a folder of its own, that a cloud keeps the same as the others': here only when it is told to. */
class Pc {
  store!: Store; both!: Both; dir: string; own: string; who: string;
  constructor(where: string, who: string) { this.who = who; this.dir = join(top, where, who); this.own = join(top, where, `${who}-own`); mkdirSync(this.own, { recursive: true }); open.push(this); this.start(); }
  start(): void { this.store = new Store(this.dir, this.who, { own: this.own }); this.both = new Both(this.store); this.both.start(); }
  shut(): void { this.both.stop(); this.store.close(); }
  says(id = LINE): string { return this.store.lines.get(id)?.words ?? ''; }
  write(words: string, id = LINE): void { this.store.change([['line', id, { words }]]); }
  /** What this one wrote comes to another. */
  async to(...others: Pc[]): Promise<void> { await this.store.flush(); for (const p of others) { for (const f of this.logs) copyFileSync(join(this.dir, 'log', f), join(p.dir, 'log', f)); if (p.store) await p.store.look(); } }
  get logs(): string[] { return readdirSync(join(this.dir, 'log')).filter((f) => f.startsWith(this.who) && f.endsWith('.jsonl')); }
  async meet(): Promise<void> { for (let n = 0; n < 5 && this.store.apart.size; n++) await this.both.look(); }
}
const LINE = 'aline0001';
let n = 0;
async function two(words: string): Promise<[Pc, Pc]> { const where = `t${++n}`, a = new Pc(where, 'mac001'), b = new Pc(where, 'pc0002'); a.store.change([['line', LINE, { page: 'd:2026-01-01', words }]]); await a.to(b); for (const p of [a, b]) { writeFileSync(join(p.dir, 'log', 'pc0002.json'), '{"name":"Study"}'); writeFileSync(join(p.dir, 'log', 'mac001.json'), '{"name":"Laptop"}'); } return [a, b]; }
const exchange = async (...all: Pc[]): Promise<void> => { for (let k = 0; k < 3; k++) { for (const p of all) await p.to(...all.filter((x) => x !== p)); for (const p of all) await p.meet(); } };

test('what two wrote in other parts of a line is there from both, and the same on both', async () => {
  for (const first of [0, 1]) {
    const pair = await two('The mill has two wheels'), [x, y] = first ? [...pair].reverse() : pair;
    x.write('The old mill has two wheels');
    y.write('The mill has two wheels of oak');
    await exchange(...pair);
    for (const p of pair) { assert.equal(p.says(), 'The old mill has two wheels of oak'); assert.deepEqual(p.store.lines.get(LINE)!.others, []); }
  }
});

test('where both put something else for the same words the later one stands, and the other can be chosen', async () => {
  const [a, b] = await two('Water turns the large wheel');
  b.write('Water turns the upper wheel'); await new Promise((r) => setTimeout(r, 3)); a.write('Water turns the great wheel at the front');
  await exchange(a, b);
  for (const p of [a, b]) { assert.equal(p.says(), 'Water turns the great wheel at the front'); assert.deepEqual(p.store.lines.get(LINE)!.others.map(({ words, by }) => [words, by]), [['Water turns the upper wheel', 'Study']]); }
  a.store.change([['line', LINE, { others: [] }]]);
  await exchange(a, b);
  assert.deepEqual([b.says(), b.store.lines.get(LINE)!.others], ['Water turns the great wheel at the front', []]);
});

test('who knew of a change may take it back', async () => {
  const [a, b] = await two('one two three');
  b.write('one two and a half three'); await b.to(a); await a.meet();
  assert.equal(a.says(), 'one two and a half three');
  a.write('one three'); await exchange(a, b);
  assert.deepEqual([a.says(), b.says()], ['one three', 'one three']);
  // And who goes on after that is not told of it again.
  b.write('one three four'); a.write('zero one three'); await exchange(a, b);
  assert.deepEqual([a.says(), b.says()], ['zero one three four', 'zero one three four']);
});

test('what was written on one while the other was shut is found when that one opens', async () => {
  const [a, b] = await two('buy milk and eggs');
  b.write('buy milk and six eggs'); b.shut();
  a.write('buy oat milk and eggs'); await a.to(b); a.shut();
  // Neither has seen what the other wrote; each reads it as it opens.
  b.start(); await b.meet();
  assert.equal(b.says(), 'buy oat milk and six eggs');
  await b.store.flush(); for (const f of b.logs) copyFileSync(join(b.dir, 'log', f), join(a.dir, 'log', f));
  a.start(); await a.meet();
  assert.equal(a.says(), 'buy oat milk and six eggs');
  // Opened again nothing is left to do.
  const before = a.logs.map((f) => readFileSync(join(a.dir, 'log', f), 'utf8')).join('');
  a.shut(); a.start(); await a.meet(); await a.store.flush();
  assert.equal(a.logs.map((f) => readFileSync(join(a.dir, 'log', f), 'utf8')).join(''), before);
});

test('of an older Outline, that does not say what its words were made of, the later stands as it did before', async () => {
  const [a, b] = await two('one two three'), old = (): void => { for (const f of b.logs) writeFileSync(join(a.dir, 'log', f), readFileSync(join(b.dir, 'log', f), 'utf8').split('\n').map((l) => { if (!l) return l; const r = JSON.parse(l); return JSON.stringify(r.slice(0, 4)); }).join('\n')); };
  a.write('zero one two three');
  b.write('one two'); await b.store.flush(); old();
  await a.store.look(); await a.meet();
  assert.equal(a.says(), 'one two');
});

test('what comes into a line while a window still says the old is not lost, and neither is what is typed', async () => {
  const [a, b] = await two('The mill');
  b.write('The old mill'); await b.to(a); 
  assert.equal(a.says(), 'The old mill');
  told(a.store, [['line', LINE, { words: 'The mill turns' }, 'The mill']], 'window'); await a.meet();
  assert.equal(a.says(), 'The old mill turns');
  // It goes on typing, with what it had: the app has put both together meanwhile.
  told(a.store, [['line', LINE, { words: 'The mill turns fast' }, 'The mill turns']], 'window'); await a.meet();
  assert.equal(a.says(), 'The old mill turns fast');
  await exchange(a, b);
  assert.equal(b.says(), 'The old mill turns fast');
  // One that says what the line says is only that.
  told(a.store, [['line', LINE, { words: 'The mill' }, 'The old mill turns fast']], 'window'); await a.meet(); await exchange(a, b);
  assert.deepEqual([a.says(), b.says()], ['The mill', 'The mill']);
});

test('as long as something they were made of has not come, two versions are left alone', () => {
  const at = (k: number, who = 'mac001'): string => `${String(1000 + k).padStart(16, '0')}-0000-${who}`, base = { stamp: at(1), words: 'one two', of: 0 as const };
  assert.equal(meeting([base, { stamp: at(2, 'pc0002'), words: 'one two three', of: at(1) }, { stamp: at(3), words: 'zero one two', of: 0 }])!.words, 'zero one two three');
  // Whoever wrote the last may have known of it: what lies between has not come.
  assert.equal(meeting([base, { stamp: at(2, 'pc0002'), words: 'one two three', of: at(1) }, { stamp: at(4), words: 'zero one two', of: at(3, 'web003') }]), null);
  assert.equal(meeting([base]), null); assert.equal(meeting([]), null);
  // One that only puts together what is all known says nothing new, in whatever order it did so.
  const pc = { stamp: at(2, 'pc0002'), words: 'one two three', of: at(1) }, mac = { stamp: at(3), words: 'one two four', of: 0 as const }, all = [base, pc, mac, { stamp: at(4, 'pc0002'), words: 'one two three four', of: [at(2, 'pc0002'), at(3)] }];
  assert.equal(meeting([...all, { stamp: at(5), words: 'one two four three', of: [at(3), at(2, 'pc0002')] }, { stamp: at(6), words: 'one two four three five', of: at(5) }]), null);
});

test('one after the other, whatever each does: nothing to put together, and nothing is written for it', async () => {
  const [a, b] = await two('one two three four');
  for (const words of ['one two', 'one two five', 'six', '', 'seven eight']) { a.write(words); await a.to(b); await b.meet(); b.write(`${words} nine`); await b.to(a); await a.meet(); }
  for (const p of [a, b]) { await p.store.flush(); assert.equal(p.logs.map((f) => readFileSync(join(p.dir, 'log', f), 'utf8')).join('').split('\n').filter((l) => l && Array.isArray(JSON.parse(l)[4])).length, 0); }
});

test('three write in the same lines, with a slow cloud between them: they come to the same, and no word goes unsaid', async () => {
  const rng = (seed: number) => (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let seed = 1; seed <= 24; seed++) {
    const r = rng(seed), int = (k: number): number => Math.floor(r() * k), pcs = ['mac001', 'pc0002', 'web003'].map((who) => new Pc(`r${seed}`, who)), put = new Set<string>(), out = new Set<string>();
    pcs[0].store.change([['line', LINE, { page: 'd:2026-01-01', words: 'one two three four five' }]]);
    await pcs[0].to(pcs[1], pcs[2]);
    for (let k = 0; k < 24; k++) {
      const p = pcs[int(3)], what = r();
      if (what < .55) {
        const words = p.says().split(' ').filter(Boolean), at = int(words.length + 1), w = `w${String(k).padStart(3, '0')}`, does = seed % 2 ? 0 : int(4);
        if (does < 2 || at >= words.length) { words.splice(at, 0, w); put.add(w); } else if (does === 2) out.add(words.splice(at, 1)[0]); else { out.add(words.splice(at, 1, w)[0]); put.add(w); }
        p.write(words.join(' '));
      } else if (what < .9) { await p.to(pcs[int(3)]); if (r() < .5) for (const x of pcs) await x.meet(); } else { p.shut(); p.start(); }
    }
    await exchange(...pcs); await exchange(...pcs);
    const says = pcs.map((p) => p.says()), words = says[0].split(' '), rows = pcs.flatMap((p) => p.logs.flatMap((f) => readFileSync(join(p.dir, 'log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)[3]))), others = rows.flatMap((f) => (f.others ?? []).map((o: { words: string }) => o.words)).join(' ');
    assert.equal(new Set(says).size, 1, `${seed}: ${says.join(' | ')}`);
    assert.equal(new Set(words).size, words.length, `${seed}: twice in ${says[0]}`);
    for (const w of put) assert.ok(out.has(w) || words.includes(w) || others.includes(w), `${seed}: ${w} is lost from ${says[0]}`);
    if (!others) for (const w of out) assert.ok(!words.includes(w), `${seed}: ${w} was taken out of ${says[0]}`);
    for (const p of pcs) p.shut();
  }
});

test('the pencil stays at its word when something else in the line changes', () => {
  const at = (was: string, now: string): string => { const i = was.indexOf('|'), to = along(was.replace('|', ''), now, i); return `${now.slice(0, to)}|${now.slice(to)}`; };
  assert.equal(at('The mill tur|', 'The old mill tur'), 'The old mill tur|'); assert.equal(at('The m|ill turns', 'The old mill turns fast'), 'The old m|ill turns fast');
  assert.equal(at('|The mill', 'Now The mill'), '|Now The mill'); assert.equal(at('The mill| turns', 'The mill turns fast'), 'The mill| turns fast');
  assert.equal(at('a wheel| here', 'a gear here'), 'a gear| here'); assert.equal(at('one two|', ''), '|');
});

test('what two put in at one place stands in the same order, whoever puts it together', () => {
  assert.equal(merged('one', 'one two', 'one three'), merged('one', 'one three', 'one two')); assert.equal(merged('a z', 'a c z', 'a b z'), 'a b c z');
});

test('a word that both moved stands where the later one put it, and once', () => {
  assert.equal(merged('a b c', 'b c a', 'b a c'), 'b a c'); assert.equal(merged('a b c d', 'b c d a', 'b a c d e'), 'b a c d e'); assert.equal(merged('one two three', 'two three one', 'two three one'), 'two three one');
});

test('two who each only took words out have both taken them out', () => {
  assert.equal(merged('one two three four five', 'one three four five', 'one two four five'), 'one four five'); assert.equal(merged('a b c', 'c', 'a'), ''); assert.equal(merged('a b c d', 'a c d', 'a b d'), 'a d');
  // One took a word out that the other put another in place of: that is for someone to say.
  assert.equal(merged('the red gear', 'the gear', 'the blue gear'), null);
  // It is the words that are found again, not the spaces between them.
  assert.equal(merged('one two three four five', 'one two x y three five z', 'one two three four w five'), 'one two x y three w five z');
});

test('what came by way of another app is in the words of whoever took it from there, and is not put in once more', async () => {
  // Both computers beside the same other app: one took its second version over, the other had written on in its first.
  const [a, b] = await two('The mill has two wheels'), at = (ms: number): string => `${String(ms).padStart(16, '0')}-0000-other-ab12cd`;
  for (const p of [a, b]) await p.store.look();
  await new Promise((r) => setTimeout(r, 30));
  const now = Date.now(), first = at(now - 20), second = at(now - 10);
  const as = (p: Pc, stamp: string): string => `${stamp.slice(0, 22)}${p.who}`;
  // Taken over with the mark of the very version it is.
  b.store.settle([[as(b, first), 'line', LINE, { words: 'The mill has two wheels of oak' }]], new Map([[LINE, [`=${first}`]]]));
  a.store.settle([[as(a, first), 'line', LINE, { words: 'The mill has two wheels of oak' }]], new Map([[LINE, [`=${first}`]]]));
  a.store.settle([[as(a, second), 'line', LINE, { words: 'The mill has two wheels of old oak' }]], new Map([[LINE, [`=${second}`]]]));
  b.write('The big mill has two wheels of oak');
  await exchange(a, b);
  for (const p of [a, b]) { assert.equal(p.says(), 'The big mill has two wheels of old oak'); assert.deepEqual(p.store.lines.get(LINE)!.others, []); }
  const rows = readFileSync(join(a.dir, 'log', a.logs[0]), 'utf8').trim().split('\n').map((r) => JSON.parse(r)).filter((r) => r[4] !== undefined);
  assert.ok(rows.some((r) => [r[4]].flat().includes(`=${second}`)), 'the log says which version that was');
  // Whoever puts both together says until when that app's changes are in it.
  const put = [a, b].flatMap((p) => p.logs.flatMap((f) => readFileSync(join(p.dir, 'log', f), 'utf8').trim().split('\n'))).map((r) => JSON.parse(r)).filter((r) => r[3].words === 'The big mill has two wheels of old oak');
  assert.ok(put.length > 0 && put.every((r) => r[4].includes(`~${second}`)));
});
