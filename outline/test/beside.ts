// Another app that keeps its outlines in a file beside ours, as the hub does, and the two of them at work. The other one is
// written from what WIRE.md says and shares nothing with Outline but the way a place between two is made, and, when it
// `knows` what words were made of, the way two versions of them are put together: both can only come to the same when that
// is right.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { between, squash } from '../core/bits.ts';
import { heard, told } from '../core/blocks.ts';
import { meet, wrote, type Text } from '../core/met.ts';
import { changed, moved, section } from '../core/place.ts';
import type { Outline } from '../core/outline.ts';
import { rank, type Line } from '../core/store.ts';
import { plain } from '../core/words.ts';

type Reg = [value: any, stamp: string];
export interface Block { id: string; [field: string]: any }
interface Piece { id: string; made: number; f: Record<string, Reg>; b: Record<string, Block>; vers: object }
interface Stood { b: Block; up: string; depth: number }

export class Other {
  readonly dir: string;
  pieces: Record<string, Piece> = {};
  /** Blocks of which it only says where they stand. */
  held: string[] = [];
  /** It says that it knows numbers, marks and code, and what words were made of. An older one does not. */
  knows = false;
  /** How far its clock is off. */
  off = 0;
  private last = 0;
  private n = 0;
  private was = '';
  private who: string;
  constructor(dir: string, who = 'other-ab12cd') { this.who = who; this.dir = dir; mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'hub.json'), '{}'); }

  stamp(): string {
    const now = Math.max(Date.now() + this.off, this.last);
    if (now === this.last) this.n++; else { this.last = now; this.n = 0; }
    return `${String(this.last).padStart(16, '0')}-${String(this.n).padStart(4, '0')}-${this.who}`;
  }
  private saw(s: string): void { const ms = Number(s.slice(0, 16)), n = Number(s.slice(17, 21)); if (ms > this.last || (ms === this.last && n > this.n)) { this.last = ms; this.n = n; } }

  /** What the others have written. Whether any of it was new. */
  read(): boolean {
    let any = false;
    for (const name of readdirSync(this.dir).filter((f) => /^outlines-[^/]+\.json$/.test(f))) any = this.hear((JSON.parse(readFileSync(join(this.dir, name), 'utf8')) as { pieces?: Record<string, Piece> }).pieces ?? {}) || any;
    return any;
  }
  private hear(pieces: Record<string, Piece>): boolean {
    let any = false;
    const into = (to: Record<string, any>, from: Record<string, any>): void => { for (const [k, r] of Object.entries(from)) if (Array.isArray(r) && (!to[k] || r[1] > to[k][1])) { to[k] = r; this.saw(r[1]); any = true; } };
    for (const p of Object.values(pieces)) {
      const own = this.pieces[p.id] ??= { id: p.id, made: p.made, f: {}, b: {}, vers: {} };
      into(own.f, p.f);
      for (const b of Object.values(p.b)) {
        const had = own.b[b.id] ??= { id: b.id }, { text, of, ...rest } = b;
        into(had, this.knows ? rest : b);
        if (!this.knows || !text) continue;
        const now = meet(had as unknown as Text, b as unknown as Text), was = JSON.stringify([had.text, had.of]);
        this.saw(text[1]);
        had.text = now.text; if (now.of) had.of = now.of; else delete had.of;
        any = JSON.stringify([had.text, had.of]) !== was || any;
      }
    }
    return any;
  }
  /** Another device of the same app: each has then what the other has. */
  meets(other: Other): boolean { const a = other.hear(structuredClone(this.pieces)); return this.hear(structuredClone(other.pieces)) || a; }
  /** Its own file, whole, when that says something else than it did. */
  write(): boolean {
    const says = JSON.stringify([this.pieces, this.held, this.knows]);
    if (says === this.was) return false;
    this.was = says;
    const part = join(this.dir, '.other.part');
    writeFileSync(part, JSON.stringify({ format: 'outlines/1', app: 'the hub', name: 'The hub', at: new Date().toISOString(), menu: [], ...(this.knows ? { knows: ['look', 'of', 'signs'] } : {}), pieces: this.pieces, withheld: this.held }));
    renameSync(part, join(this.dir, 'hub-outlines.json'));
    return true;
  }

  begin(id: string, title: string): string { const at = this.stamp(); this.pieces[id] = { id, made: Date.now(), f: { title: [title, at], state: ['draft', at], outline: [true, at] }, b: {}, vers: {} }; return id; }
  say(piece: string, fields: Record<string, unknown>): void { const at = this.stamp(); for (const k in fields) this.pieces[piece].f[k] = [fields[k], at]; }
  set(piece: string, block: string, fields: Record<string, unknown>): void { const at = this.stamp(), b = this.pieces[piece].b[block] ??= { id: block }; for (const k in fields) if (k === 'text' && this.knows) Object.assign(b, wrote(b as unknown as Text, String(fields.text), at)); else b[k] = [fields[k], at]; }
  /** What stands there, as it is read. */
  tree(piece: string): Stood[] {
    const live = Object.values(this.pieces[piece]?.b ?? {}).filter((b) => !b.gone?.[0]), by = new Map(live.map((b) => [b.id, b])), up = (b: Block): string => (by.has(b.parent?.[0]) ? b.parent[0] : ''), out: Stood[] = [];
    const round = (b: Block): boolean => { const way = new Set<string>(); for (let at = b.id; at; at = up(by.get(at)!)) { if (way.has(at)) return true; way.add(at); } return false; };
    const over = new Map(live.map((b) => [b.id, round(b) ? '' : up(b)])), pos = (b: Block): string => b.pos?.[0] ?? 'i';
    const go = (to: string, depth: number): void => { for (const b of live.filter((x) => over.get(x.id) === to).sort((x, y) => (pos(x) < pos(y) ? -1 : pos(x) > pos(y) ? 1 : x.id < y.id ? -1 : 1))) { out.push({ b, up: to, depth }); go(b.id, depth + 1); } };
    go('', 0);
    return out;
  }
  /** A block put under another, before the `i`th of those that are there. Whatever does not stand in order then is given a place that does. */
  put(piece: string, block: string, up: string, i: number, fields: Record<string, unknown> = {}): void {
    const kin = this.tree(piece).filter((x) => x.up === up && x.b.id !== block).map((x) => x.b), all = [...kin.slice(0, i), null, ...kin.slice(i)], has = all.map((b) => (b ? (b.pos?.[0] as string) ?? 'i' : null)), pos: string[] = [];
    all.forEach((b, j) => {
      const before = pos[j - 1] ?? null, next = has.slice(j + 1).find((p) => p !== null && (before === null || p > before)) ?? null;
      pos[j] = b && (before === null || has[j]! > before) ? has[j]! : between(before, next);
      if (b && pos[j] !== has[j]) this.set(piece, b.id, { pos: pos[j] });
    });
    this.set(piece, block, { parent: up, pos: pos[i], ...fields });
  }
}

/** Both look at each other's files, one after the other, until nobody has anything new to say. How often that was; -1 for never. */
export async function settled(o: Outline, other: Other, most = 12, phone?: Other): Promise<number> {
  for (let n = 0; n < most; n++) {
    await looks(o);
    const a = other.read(), c = phone ? other.meets(phone) : false, b = other.write();
    if (!a && !b && !c && n) return n;
  }
  return -1;
}
/** Outline looks what there is, and writes what it has to say, now. */
export async function looks(o: Outline): Promise<void> {
  const s = o.sent as unknown as { last: Promise<void>; look(): Promise<void>; offer(): Promise<void> };
  await (s.last = s.last.then(() => s.look()).then(() => s.offer()));
}
/** Heard without anything being watched: whoever tests says when it is looked. */
export const hears = (o: Outline): Outline => { const off = o.store.on((c) => { o.sent.shared.heard(c); o.sent.notes.heard(c); }), { close } = o; o.close = () => { off(); close.call(o); }; return o; };

// both, in one form -------------------------------------------------------------------------------------------------------

const says = (text: string): boolean => !!squash(plain(heard(text))).replace(/^\[[ x]?\]$/, '');
/** Each line that says something: what it is called, under which that is no heading, what it is, and its words. */
export function there(other: Other, piece: string): string[] {
  const all = other.tree(piece), by = new Map(all.map((x) => [x.b.id, x]));
  return all.filter(({ b }) => says(b.text?.[0] ?? '')).map((x) => { let up = by.get(x.up); while (up && up.b.kind?.[0] === 'h') up = by.get(up.up); return `${x.b.id} <${up?.b.id ?? ''}> ${x.b.kind?.[0] ?? 'p'} ${told(heard(x.b.text[0]))}`; });
}
export function here(o: Outline, page: string): string[] {
  const way: Line[] = [], out: string[] = [], alias = (o.sent.shared as unknown as { alias: Map<string, string> }).alias, name = (l?: Line): string => (l ? alias.get(l.id) ?? l.id : '');
  for (const { line: l, depth } of o.store.page(page)) {
    way.length = depth;
    const over = way.filter((x) => !rank(x.look)).at(-1), x = o.store.seen(l);
    way.push(l);
    if (squash(plain(x.words))) out.push(`${name(l)} <${name(over)}> ${rank(l.look) ? 'h' : /^(li|ol|todo)$/.test(l.look) ? 'li' : l.look === 'quote' ? 'q' : 'p'} ${l.look === 'todo' ? `\\[${x.done ? 'x' : ' '}\\] ` : ''}${told(x.words)}`);
  }
  return out;
}

// anything one could do ---------------------------------------------------------------------------------------------------

export interface Dice { int(n: number): number; of<T>(l: T[]): T; is(p: number): boolean }
/** The same row of numbers for the same seed. */
export function dice(seed: number): Dice {
  let a = seed >>> 0;
  const f = (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { int: (n) => Math.floor(f() * n), of: (l) => l[Math.floor(f() * l.length)], is: (p) => f() < p };
}
const WORDS = 'gear wheel tooth clutch axle spin turn slow fast pond stone water model think child play engine belt lift drop'.split(' ');
const some = (r: Dice): string => Array.from({ length: 1 + r.int(5) }, () => r.of(WORDS)).join(' ');
const mended = (r: Dice, was: string): string => { const at = r.int(was.length + 1); return r.is(.3) ? some(r) : `${was.slice(0, at)}${r.of(WORDS)} ${was.slice(at)}`; };
let nth = 0;

/** Someone does something in the other app. What it was. */
export function doesThere(r: Dice, other: Other, piece: string): string {
  const all = other.tree(piece), id = `w${String(++nth).padStart(4, '0')}o${r.int(1e6)}`, kids = (up: string): Stood[] => all.filter((x) => x.up === up);
  if (!all.length) { other.set(piece, id, { parent: '', pos: 'i', kind: r.of(['h', 'p']), text: some(r) }); return `first ${id}`; }
  const x = r.of(all), kin = kids(x.up), i = kin.indexOf(x), text: string = x.b.text?.[0] ?? '', kind: string = x.b.kind?.[0] ?? 'p';
  switch (r.int(9)) {
    case 0: case 1: other.set(piece, x.b.id, { text: mended(r, text) }); return `words ${x.b.id}`;
    case 2: { const within = kind === 'h' && r.is(.8); other.put(piece, id, within ? x.b.id : x.up, within ? 0 : i + 1, { kind: within ? 'p' : kind, text: some(r) }); return `new ${id} after ${x.b.id}`; }
    case 3: if (!i) return 'nothing'; other.put(piece, x.b.id, kin[i - 1].b.id, kids(kin[i - 1].b.id).length); return `in ${x.b.id}`;
    case 4: { const up = all.find((y) => y.b.id === x.up); if (!up) return 'nothing'; other.put(piece, x.b.id, up.up, kids(up.up).indexOf(up) + 1); return `out ${x.b.id}`; }
    case 5: { const away = [x.b.id]; for (const y of all) if (away.includes(y.up)) away.push(y.b.id); for (const n of away) other.set(piece, n, { gone: true }); return `gone ${away}`; }
    case 6: { const to = r.of(['p', 'li', 'h', 'q']); other.set(piece, x.b.id, { kind: to }); return `${to} ${x.b.id}`; }
    case 7: { const free = all.filter((y) => { for (let u: Stood | undefined = y; u; u = all.find((z) => z.b.id === u!.up)) if (u.b.id === x.b.id) return false; return true; }), up = r.of([null, ...free])?.b.id ?? ''; other.put(piece, x.b.id, up, r.int(kids(up).filter((z) => z !== x).length + 1)); return `move ${x.b.id} to ${up || 'the top'}`; }
    default: if (kind === 'li' && /^\\\[[ x]\\\]/.test(text)) { other.set(piece, x.b.id, { text: text.replace(/^\\\[([ x])\\\]/, (_, c) => (c === ' ' ? '\\[x\\]' : '\\[ \\]')) }); return `tick ${x.b.id}`; } other.set(piece, x.b.id, { text: `${text} **${r.of(WORDS)}**` }); return `bold ${x.b.id}`;
  }
}
/** And here. */
export function doesHere(r: Dice, o: Outline, page: string, pages = [page]): string {
  const s = o.store, all = s.page(page), id = `o${String(++nth).padStart(4, '0')}${r.int(1e6)}`, at = (up: string): Line[] => [...s.pages.get(page) ?? []].map((n) => s.lines.get(n)!).filter((y) => y.up === up).sort((a, b) => (a.pos < b.pos ? -1 : 1));
  if (!all.length) { s.change([['line', id, { page, up: '', pos: 'n', look: r.of(['h1', '']), words: some(r), made: Date.now() }]]); return `first ${id}`; }
  const { line: l, depth } = r.of(all), kin = all.filter((y) => y.line.up === l.up && y.depth === depth).map((y) => y.line), i = kin.indexOf(l);
  switch (r.int(11)) {
    case 0: case 1: s.change(changed(s, l.id, { words: mended(r, s.seen(l).words) })); return `words ${l.id}`;
    case 2: case 3: { const k = at(l.up); s.change([['line', id, { page, up: l.up, pos: between(l.pos, k[k.indexOf(l) + 1]?.pos ?? null), look: rank(l.look) ? r.of(['', l.look]) : l.look, words: r.is(.15) ? '' : some(r), made: Date.now() }]]); return `new ${id} after ${l.id}`; }
    case 4: if (!i) return 'nothing'; s.change([['line', l.id, { up: kin[i - 1].id, pos: between(all.filter((y) => y.line.up === kin[i - 1].id).at(-1)?.line.pos ?? null, null) }]]); return `in ${l.id}`;
    case 5: { const over = s.lines.get(l.up); if (!over || over.gone) return 'nothing'; const k = at(over.up); s.change([['line', l.id, { up: over.up, pos: between(over.pos, k[k.indexOf(over) + 1]?.pos ?? null) }]]); return `out ${l.id}`; }
    case 6: { const away = r.is(.5) ? [l.id, ...s.under(l.id)] : [l.id]; s.change(away.map((n) => ['line', n, { gone: Date.now() }])); return `gone ${away}`; }
    case 7: { const look = r.of(['', 'li', 'h1', 'h2', 'h3', 'quote', 'todo', 'ol'].filter((k) => k !== l.look)); s.change(changed(s, l.id, { look })); return `${look} ${l.id}`; }
    case 8: { const ids = section(s, l.id), own = new Set(ids.flatMap((n) => [n, ...s.under(n)])), free = all.filter((y) => !own.has(y.line.id)), y = r.of([null, ...free]), up = y?.line.up ?? '', k = free.filter((z) => z.line.up === up).map((z) => z.line), j = y ? k.indexOf(y.line) : -1; s.change(moved(s, ids, { page, up, after: k[j]?.pos ?? null, before: k[j + 1]?.pos ?? null }).filter(([, n, f]) => Object.entries(f).some(([key, v]) => (s.lines.get(n) as unknown as Record<string, unknown>)[key] !== v))); return `move ${ids} after ${y?.line.id ?? 'the top'}`; }
    case 9: if (l.look === 'todo') { s.change(changed(s, l.id, { done: !s.lines.get(s.root(l.id))!.done })); return `tick ${l.id}`; } s.change(changed(s, l.id, { words: `${s.seen(l).words} **${r.of(WORDS)}**` })); return `bold ${l.id}`;
    default: { const to = r.of(pages); if (to === page) return 'nothing'; s.change(moved(s, section(s, l.id), { page: to })); return `to ${to} ${l.id}`; }
  }
}
