// Someone writes in the other app and someone in Outline, in the same lines at the same time, with every kind of line and of
// mark there is. Every word that is put in is another one, so of each it can be said whether it is lost, there twice, or
// back again. The clock and all chance are the test's own: the same seed is the same history.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, mock, test } from 'node:test';
import { between } from '../core/bits.ts';
import { Settings } from '../core/home.ts';
import { madeOf, wrote, type Text } from '../core/met.ts';
import { Outline } from '../core/outline.ts';
import { changed } from '../core/place.ts';
import { asWords, cellsIn, codeIn, fenced, markdownOf, runsOf, tabled } from '../core/signs.ts';
import { cells, worded } from '../core/table.ts';
import { plain, read, typed, write, type Run } from '../core/words.ts';
import { dice, hears, looks, Other, type Dice } from './beside.ts';

const dirs: string[] = [];
const place = (): string => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'seam-'))); dirs.push(d); return d; };
after(() => { mock.reset(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

// words that can be told from each other ------------------------------------------------------------------------------------

/** What was put in, by the line it was put in, and what was taken out. */
interface Log { put: Map<string, string>; out: Set<string>; did: string[] }
const SIGNS = ['b', 'i', 's', 'm'] as const;
let word = 0;
const often = (text: string, w: string): number => text.match(new RegExp(`(?<![A-Za-z0-9])${w}(?![A-Za-z0-9])`, 'g'))?.length ?? 0;
const some = (log: Log, line: string): string => Array.from({ length: 2 + (word % 4) }, () => { const w = `k${++word}`; log.put.set(w, line); return w; }).join(' ');
/** Words changed as someone would: one put in, one taken out, one put in the place of another, or one marked. */
function mend(r: Dice, runs: Run[], line: string, log: Log, marks = true): Run[] {
  const fresh = `k${++word}`, act = r.int(10), all = runs.flatMap((x, i) => (x.to ? [] : [...x.text.matchAll(/k\d+/g)].map((m) => ({ i, at: m.index, w: m[0] }))));
  if (!all.length) { log.put.set(fresh, line); return [...runs, { text: runs.length ? ` ${fresh}` : fresh }]; }
  const { i, at, w } = r.of(all), x = runs[i], end = at + w.length, cut = (a: number, b: number, ...y: Run[]): Run[] => runs.toSpliced(i, 1, ...[{ ...x, text: x.text.slice(0, a) }, ...y, { ...x, text: x.text.slice(b) }].filter((z) => z.text)), sign = r.of(SIGNS as unknown as (typeof SIGNS)[number][]);
  if (act < 5) { log.put.set(fresh, line); log.did.push(`+${fresh} after ${w}`); return cut(end, end, { text: ' ' }, { text: fresh, ...(marks && r.is(.35) ? { [sign]: true } : {}) }); }
  if (act < 7) { log.out.add(w); log.did.push(`-${w}`); return cut(at, end + (x.text[end] === ' ' ? 1 : 0)); }
  if (act < 8 || !marks) { log.out.add(w); log.put.set(fresh, line); log.did.push(`${w} is ${fresh}`); return cut(at, end, { ...x, text: fresh }); }
  log.did.push(`${sign} ${w}`);
  return cut(at, end, { ...x, text: w, [sign]: !x[sign] });
}

// what a line is, in both ----------------------------------------------------------------------------------------------------

/** What a block of the other app is to whoever reads it, and what is written so that it is that. */
interface Face { is: string; text: string; lang?: string }
const BOX = /^\\\[([ x])\\\] ?/;
function faceOf(kind: string, look: string, text: string): Face {
  const code = kind === 'p' ? codeIn(text) : null, box = kind === 'li' ? BOX.exec(text) : null;
  return code ? { is: 'code', text: code.code, lang: code.lang } : kind === 'p' && cellsIn(text) ? { is: 'table', text } : kind === 'p' && text === '---' ? { is: 'hr', text } : box ? { is: box[1] === 'x' ? 'done' : 'todo', text: text.slice(box[0].length) } : { is: kind === 'li' && look === 'ol' ? 'ol' : kind, text };
}
const asFace = (is: string, text: string, lang = ''): Record<string, string> => ({ kind: /^(li|ol|todo|done)$/.test(is) ? 'li' : /^(h|q)$/.test(is) ? is : 'p', look: is === 'ol' ? 'ol' : '', text: is === 'code' ? fenced(text, lang) : is === 'hr' ? '---' : is === 'todo' ? `\\[ \\] ${text}` : is === 'done' ? `\\[x\\] ${text}` : is === 'p' ? asWords(text) : text });
interface Stands { id: string; up: string; says: string; or: string[] }
/** A line, in a form that both can be held against. Where one made code of a line that the other made a heading, one keeps the breaks in it. */
function stands(id: string, up: string, kind: string, look: string, text: string, or: string[]): Stands | null {
  const f = faceOf(kind, look, text), says = f.is === 'table' ? JSON.stringify(cellsIn(text)!.map((row) => row.map((c) => markdownOf(runsOf(c))))) : f.is === 'code' ? `${f.lang} ${f.text}` : markdownOf(runsOf(f.text)).replace(/\s+/g, ' ').trim();
  return says.trim() ? { id, up, says: `${f.is} ${says}`, or } : null;
}
function there(other: Other, piece: string): Stands[] {
  const all = other.tree(piece), by = new Map(all.map((x) => [x.b.id, x]));
  return all.flatMap(({ b, up }) => { let over = by.get(up); while (over && over.b.kind?.[0] === 'h') over = by.get(over.up); return stands(b.id, over?.b.id ?? '', b.kind?.[0] ?? 'p', b.look?.[0] ?? '', b.text?.[0] ?? '', madeOf(b as unknown as Text)?.or ?? []) ?? []; });
}
type Shows = Record<string, [value: string] | undefined>;
function here(o: Outline, page: string): Stands[] {
  const shared = o.sent.shared as unknown as { alias: Map<string, string>; view(l: object): Shows }, name = (id: string): string => shared.alias.get(id) ?? id, way: { id: string; head: boolean }[] = [];
  return o.store.page(page).flatMap(({ line: l, depth }) => {
    way.length = depth;
    const v = shared.view(l), over = way.filter((x) => !x.head).at(-1)?.id ?? '';
    way.push({ id: name(l.id), head: v.kind![0] === 'h' });
    return stands(name(l.id), over, v.kind![0], v.look?.[0] ?? '', v.text?.[0] ?? '', l.others.map((x) => x.words)) ?? [];
  });
}

// what someone does ----------------------------------------------------------------------------------------------------------

function actsThere(r: Dice, other: Other, piece: string, log: Log, tables: boolean): void {
  const all = other.tree(piece), id = `w${String(++word).padStart(4, '0')}other${r.int(1e6)}`, kids = (up: string) => all.filter((x) => x.up === up);
  if (!all.length) return other.set(piece, id, { parent: '', pos: 'i', ...asFace('p', some(log, id)) });
  const x = r.of(all), { b } = x, kin = kids(x.up), i = kin.indexOf(x), f = faceOf(b.kind?.[0] ?? 'p', b.look?.[0] ?? '', b.text?.[0] ?? ''), or = madeOf(b as unknown as Text)?.or, plainly = !/^(hr|code|table)$/.test(f.is);
  const as = (is: string, text: string, lang?: string): void => { for (const [k, v] of Object.entries(asFace(is, text, lang))) if ((b[k]?.[0] ?? '') !== v) other.set(piece, b.id, { [k]: v }); };
  log.did.push(`there ${b.id}:`);
  // Of versions to choose from, that one is kept which stands.
  if (or?.length && (or.length > 2 || r.is(.4))) { for (const y of or) for (const [w] of y.matchAll(/k\d+/g)) if (!b.text[0].includes(w)) log.out.add(w); Object.assign(b, wrote(b as unknown as Text, b.text[0], other.stamp(), [])); if (!madeOf(b as unknown as Text)) delete b.of; log.did.push('chosen'); return; }
  switch (r.int(13)) {
    case 5: { const is = r.of(['p', 'li', 'ol', 'todo', 'code', tables ? 'table' : 'p', 'q', 'hr']); other.put(piece, id, x.up, i + 1, asFace(is, is === 'hr' ? '' : is === 'table' ? tabled([[some(log, id), some(log, id)], ['', some(log, id)]]) : some(log, id), 'js')); log.did.push(`new ${is} ${id}`); return; }
    case 6: if (i) { const over = kin[i - 1].b.id; other.put(piece, b.id, over, kids(over).length); log.did.push('in'); } return;
    case 7: { const up = all.find((y) => y.b.id === x.up); if (up) { other.put(piece, b.id, up.up, kids(up.up).indexOf(up) + 1); log.did.push('out'); } return; }
    case 8: { if (r.is(.5)) return; const away = [b.id]; for (const y of all) if (away.includes(y.up)) away.push(y.b.id); for (const n of away) other.set(piece, n, { gone: true }); log.did.push(`gone ${away}`); return; }
    case 9: case 10: { if (!plainly) return; const is = r.of(['p', 'li', 'ol', 'todo', 'done', 'h', 'q', 'code']); log.did.push(`is ${is}`); return as(is, is === 'code' ? runsOf(f.text).map((y) => y.text).join('') : f.text, 'py'); }
    case 11: if (/^(todo|done)$/.test(f.is)) { log.did.push('ticked'); as(f.is === 'todo' ? 'done' : 'todo', f.text); } return;
    case 12: { const to = Object.keys(other.pieces).find((n) => n !== piece); if (plainly && to) { log.did.push('link'); as(f.is, markdownOf([...runsOf(f.text), { text: ' ' }, { text: other.pieces[to].f.title[0], href: `#writing=${to}` }])); } return; }
    default:
      if (f.is === 'code') as('code', mend(r, [{ text: f.text }], b.id, log, false).map((y) => y.text).join(''), f.lang);
      else if (f.is === 'table') { const c = cellsIn(f.text)!, m = r.int(c.length), n = r.int(c[0].length); c[m][n] = markdownOf(mend(r, runsOf(c[m][n]), b.id, log)); as('table', tabled(c)); }
      else if (plainly) as(f.is, markdownOf(mend(r, runsOf(f.text), b.id, log)));
  }
}
function actsHere(r: Dice, o: Outline, page: string, log: Log, tables: boolean): void {
  const s = o.store, all = s.page(page), id = `o${String(++word).padStart(4, '0')}${r.int(1e6)}`, at = (up: string) => [...s.pages.get(page) ?? []].map((n) => s.lines.get(n)!).filter((y) => y.up === up).sort((a, b) => (a.pos < b.pos ? -1 : 1));
  if (!all.length) { s.change([['line', id, { page, up: '', pos: 'n', look: '', words: some(log, id), made: Date.now() }]]); return; }
  const { line: l, depth } = r.of(all), x = s.seen(l), kin = all.filter((y) => y.line.up === l.up && y.depth === depth).map((y) => y.line), i = kin.indexOf(l), plainly = !l.things.length && !/^(hr|code)/.test(x.look), table = l.things.map((n) => s.things.get(n)!).find((t) => t.mime === 'table');
  log.did.push(`here ${l.id}:`);
  if (l.others.length && (l.others.length > 2 || r.is(.4))) { for (const y of l.others) for (const [w] of y.words.matchAll(/k\d+/g)) if (!x.words.includes(w)) log.out.add(w); s.change([['line', l.id, { others: [] }]]); log.did.push('chosen'); return; }
  switch (r.int(14)) {
    case 5: case 6: {
      const look = r.of(['', 'li', 'ol', 'todo', 'quote', 'h1', 'h2', 'code:ts', 'hr', tables ? 'table' : '']), k = at(l.up), things = look === 'table' ? [o.piece(worded([[some(log, id), some(log, id)], ['', some(log, id)]]), {}, '', {}, undefined, 'table')] : [];
      s.change([['line', id, { page, up: l.up, pos: between(l.pos, k[k.indexOf(l) + 1]?.pos ?? null), look: things.length ? '' : look, words: things.length || look === 'hr' ? '' : some(log, id), things, made: Date.now() }]]); log.did.push(`new ${look} ${id}`); return;
    }
    case 7: if (i) { s.change([['line', l.id, { up: kin[i - 1].id, pos: between(all.filter((y) => y.line.up === kin[i - 1].id).at(-1)?.line.pos ?? null, null) }]]); log.did.push('in'); } return;
    case 8: { const over = s.lines.get(l.up); if (over && !over.gone) { const k = at(over.up); s.change([['line', l.id, { up: over.up, pos: between(over.pos, k[k.indexOf(over) + 1]?.pos ?? null) }]]); log.did.push('out'); } return; }
    case 9: { if (r.is(.5)) return; const away = [l.id, ...s.under(l.id)]; s.change(away.map((n) => ['line', n, { gone: Date.now() }])); log.did.push(`gone ${away}`); return; }
    case 10: case 11: { if (!plainly) return; const look = r.of(['', 'li', 'ol', 'todo', 'quote', 'h1', 'h2', 'h3', 'code'].filter((k) => k !== x.look)); s.change(changed(s, l.id, { look, ...(look === 'code' ? { words: typed(plain(x.words, (to) => o.name(to))) } : {}) })); log.did.push(`is ${look}`); return; }
    case 12: if (x.look === 'todo') { s.change(changed(s, l.id, { done: !s.lines.get(s.root(l.id))!.done })); log.did.push('ticked'); } return;
    case 13: { const to = [...s.libraries.values()].find((y) => `l:${y.id}` !== page && !y.gone); if (plainly && to) { log.did.push('link'); s.change(changed(s, l.id, { words: `${x.words} [[l:${to.id}]]` })); } return; }
    default:
      if (table) { const c = cells(table.words), m = r.int(c.length), n = r.int(c[0].length); c[m][n] = write(mend(r, read(c[m][n]), l.id, log)); s.change([['thing', table.id, { words: worded(c) }]]); }
      else if (/^code/.test(x.look)) s.change(changed(s, l.id, { words: typed(mend(r, [{ text: plain(x.words) }], l.id, log, false).map((y) => y.text).join('')) }));
      else if (x.look !== 'hr') s.change(changed(s, l.id, { words: write(mend(r, read(x.words), l.id, log)) }));
  }
}

// both at work ---------------------------------------------------------------------------------------------------------------

/** One history: `computers` with Outline, the first of them beside the other app, which may be on a phone too; `closed`: Outline is closed and opened now and then. */
async function history(seed: number, { computers = 1, phone = false, closed = false, steps = 6, most = 5 }: { computers?: number; phone?: boolean; closed?: boolean; steps?: number; most?: number }): Promise<void> {
  const r = dice(seed), chance = dice(seed + 7e6), log: Log = { put: new Map(), out: new Set(), did: [] };
  let clash = false;
  word = 0;
  mock.method(crypto, 'getRandomValues', <T extends Uint8Array>(a: T): T => { for (let i = 0; i < a.length; i++) a[i] = chance.int(256); return a; });
  const homes = Array.from({ length: computers }, () => join(place(), 'Shared', 'Outline')), own = homes.map((_, i) => { const at = new Settings(place()); at.set({ who: `linux-${'abc'[i].repeat(6)}` }); return at.dir; });
  const opened = (i: number): Outline => { mkdirSync(homes[i], { recursive: true }); const o = hears(new Outline(homes[i], new Settings(own[i]))); if (computers > 1) { o.store.follow(); o.both.start(); } return o; };
  const other = new Other(homes[0]), far = phone ? new Other(place(), 'phone-cd34ef') : undefined, pcs = homes.map((_, i) => opened(i)), ids = ['Gears', 'Toys'].map((n) => pcs[0].newLibrary(n).id), [id] = ids, page = `l:${id}`;
  other.knows = true; if (far) far.knows = true;
  const carry = async (a: number): Promise<boolean> => {
    const b = 1 - a, mine = pcs[a].settings.now.who;
    let any = false;
    await pcs[a].store.flush();
    for (const f of [...readdirSync(join(homes[a], 'log')).filter((n) => n.startsWith(mine)).map((n) => join('log', n)), `outlines-2-${mine}.json`, ...(a ? [] : ['hub.json', 'hub-outlines.json'])]) { const x = join(homes[a], f), y = join(homes[b], f); if (existsSync(x) && !(existsSync(y) && readFileSync(x).equals(readFileSync(y)))) { mkdirSync(dirname(y), { recursive: true }); copyFileSync(x, y); any = true; } }
    if (any) { await pcs[b].store.look(); await pcs[b].both.look(); }
    return any;
  };
  const quiet = async (): Promise<number> => {
    for (let n = 0; n < 20; n++) {
      let any = false;
      mock.timers.setTime(Date.now() + 1500);
      if (computers > 1) { any = await carry(0); await looks(pcs[1]); any = await carry(1) || any; }
      for (const o of pcs) await looks(o);
      if (far) any = other.meets(far) || any;
      any = other.read() || any; any = other.write() || any;
      if (!any && n) return n;
    }
    return -1;
  };
  // The words of a table are one thing between two computers of ours: of two that change one at the same time the later stands.
  const tables = computers === 1;
  for (let i = 0; i < 5; i++) actsHere(r, pcs[0], page, log, tables);
  pcs[0].store.change([['line', 'toysline01', { page: `l:${ids[1]}`, up: '', pos: 'n', look: '', words: 'A first toy', made: Date.now() }]]);
  await quiet();
  for (let step = 0; step < steps; step++) {
    for (let k = 1 + r.int(most); k; k--) {
      const who = r.int(1 + computers + (far ? 1 : 0));
      if (who < computers) actsHere(r, pcs[who], page, log, tables); else actsThere(r, who === computers ? other : far!, id, log, tables);
      mock.timers.setTime(Date.now() + 1);
      if (r.is(.3)) { await looks(pcs[r.int(computers)]); log.did.push('(looks)'); }
      if (r.is(.18)) { other.read(); log.did.push('(there it is read)'); }
      if (r.is(.18)) { other.write(); log.did.push('(there it is written)'); }
      if (far && r.is(.15)) { other.meets(far); log.did.push('(the phone)'); }
      if (computers > 1 && r.is(.2)) { const a = r.int(2); await carry(a); log.did.push(`(from ${a})`); }
      if (closed && r.is(.1)) { await pcs[0].store.flush(); pcs[0].close(); pcs[0] = opened(0); log.did.push('(opened again)'); }
      clash ||= there(other, id).some((x) => x.or.length) || pcs.some((o) => here(o, page).some((x) => x.or.length));
    }
    const n = await quiet(), a = there(other, id), all = pcs.map((o) => here(o, page)), bare = (l: Stands[]): string[] => l.map(({ or: _, ...x }) => Object.values(x).join(' | '));
    const why = `seed ${seed}, step ${step}: ${log.did.join(' ')}`;
    clash ||= a.some((x) => x.or.length) || all.flat().some((x) => x.or.length);
    assert.ok(n > 0, `never quiet, ${why}`);
    for (const o of pcs) assert.equal(o.sent.shared.failed, '', why);
    for (const b of all) assert.deepEqual(bare(b), bare(a), why);
    const by = new Map(a.map((x) => [x.id, x]));
    for (const [w, line] of log.put) {
      const x = by.get(line), times = x ? often(x.says, w) : 0;
      if (!x) continue;
      assert.ok(times || log.out.has(w) || x.or.some((y) => often(y, w)), `${w} is lost, ${why}`);
      assert.ok(times < 2, `${w} is there twice, ${why}`);
      assert.ok(!times || !log.out.has(w) || clash, `${w} is back, ${why}`);
    }
    for (const x of a) if (!/^(code|table) /.test(x.says)) assert.ok(!/[*_~=`]/.test(runsOf(x.says).filter((y) => !y.c).map((y) => y.text).join('')), `half a sign: ${x.says}, ${why}`);
    log.did.push('--');
  }
  for (const o of pcs) o.close();
}

// Others than these: SEED=5000 MANY=400 node --test test/seam.test.ts
const FROM = Number(process.env.SEED ?? 1), MANY = Number(process.env.MANY ?? 40);
const each = async (first: number, many: number, how: Parameters<typeof history>[1]): Promise<void> => { for (let n = 0; n < many; n++) await history(FROM + first + n, how); };
mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
test('the other app and Outline in the same lines at once: nothing is lost, there twice or back, and no sign is half', () => each(0, MANY, {}));
test('the same with a phone, and with Outline closed and opened in between', () => each(1000, MANY, { phone: true, closed: true }));
test('the same with a second computer that a cloud carries files to and from', () => each(2000, Math.ceil(MANY * .6), { computers: 2, steps: 4, most: 3 }));
