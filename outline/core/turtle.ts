// The turtle, from Papert's Logo: a creature that knows two things, how to go on and how to turn, and draws where it
// goes. One tells it what one would do in its place. "repeat 4 [ forward 100 right 90 ]" is a square; "to square :size …
// end" teaches it the word. What is told here can do nothing but draw, and only for so long.
import { cut } from './bits.ts';

/** Where the turtle was after each step, whether it drew on the way there, and with what. */
export interface Step { x: number; y: number; heading: number; draws: boolean; colour: string; width: number }
export interface Drawing {
  steps: Step[];
  says: { x: number; y: number; text: string; colour: string }[];
  fills: { colour: string; points: [number, number][] }[];
  /** All of it is within these. */
  box: { x: number; y: number; w: number; h: number };
  /** What was not understood, in a few words; none when all was. */
  wrong: string;
}

type Token = string;
type Expr = (s: Scope) => number | string;
type Does = (s: Scope) => void;
interface Scope { vars: Map<string, number | string>; up: Scope | null; count: number; deep: number }
interface Word { args: string[]; body: Does[] }

class Wrong extends Error {}
/** Thrown to leave a word that was taught. No error: those take the time to write down where they come from. */
class Stop { value: number | string | undefined; constructor(value?: number | string) { this.value = value; } }
/** So many steps, and no more: a loop without an end is a mistake one can look at. What is worked out between them is counted too, part by part. */
const MOST = 60_000, WORK = 3_000_000, DEEP = 400, FAR = 1e7, LONG = 300;
const SHORT: Record<string, string> = { fd: 'forward', bk: 'back', backward: 'back', rt: 'right', lt: 'left', pu: 'penup', pd: 'pendown', seth: 'setheading', color: 'colour', setcolor: 'colour', setpencolor: 'colour', pencolor: 'colour', pen: 'colour', pensize: 'width', setwidth: 'width', setpensize: 'width', setpos: 'setxy', print: 'label', say: 'label', square: 'square', output: 'output', op: 'output' };
const TAKES: Record<string, number> = { forward: 1, back: 1, right: 1, left: 1, penup: 0, pendown: 0, home: 0, setheading: 1, setxy: 2, setx: 1, sety: 1, colour: 1, width: 1, circle: 1, arc: 2, dot: 1, label: 1, fill: 1, stop: 0, output: 1 };
const GIVES: Record<string, number> = { random: 1, sin: 1, cos: 1, tan: 1, sqrt: 1, abs: 1, round: 1, int: 1, min: 2, max: 2, mod: 2, pick: 1, heading: 0, xcor: 0, ycor: 0, repcount: 0, distance: 0 };

export function draw(text: string, seed = 7): Drawing {
  const steps: Step[] = [{ x: 0, y: 0, heading: 0, draws: false, colour: '', width: 2 }], says: Drawing['says'] = [], fills: Drawing['fills'] = [], words = new Map<string, Word>();
  let x = 0, y = 0, heading = 0, down = true, colour = '', width = 2, n = 0, work = 0, chance = seed, filling: [number, number][] | null = null, wrong = '';
  // The same chances each time, so that the drawing one looks at stays as it is.
  const random = (): number => { chance = (chance * 1103515245 + 12345) % 2147483648; return chance / 2147483648; };
  const tick = (): void => { if (++n > MOST * 4) throw new Wrong('It would go on without an end.'); }, spend = (): void => { if (++work > WORK) throw new Wrong('It would go on without an end.'); };
  const put = (draws: boolean): void => { if (steps.length > MOST) throw new Wrong('That is as far as it goes.'); if (!(Math.abs(x) < FAR && Math.abs(y) < FAR)) throw new Wrong('That is too far away to be seen.'); steps.push({ x, y, heading, draws, colour, width }); filling?.push([x, y]); };
  const go = (by: number): void => { const a = heading * Math.PI / 180; x += Math.sin(a) * by; y -= Math.cos(a) * by; put(down); };
  const arc = (angle: number, r: number): void => { const parts = Math.max(1, Math.min(180, Math.ceil(Math.abs(angle) / 6))), turn = angle / parts, by = 2 * r * Math.sin(Math.abs(turn) * Math.PI / 360); for (let i = 0; i < parts; i++) { heading += turn / 2; go(by); heading += turn / 2; } };
  const own: Record<string, (a: (number | string)[]) => void> = {
    forward: ([a]) => go(num(a)), back: ([a]) => go(-num(a)), right: ([a]) => { heading += num(a); put(false); }, left: ([a]) => { heading -= num(a); put(false); }, penup: () => { down = false; }, pendown: () => { down = true; },
    home: () => { x = 0; y = 0; heading = 0; put(down); }, setheading: ([a]) => { heading = num(a); put(false); }, setxy: ([a, b]) => { x = num(a); y = -num(b); put(down); }, setx: ([a]) => { x = num(a); put(down); }, sety: ([a]) => { y = -num(a); put(down); },
    colour: ([a]) => { colour = typeof a === 'number' ? `hsl(${Math.round(a) % 360} 70% 50%)` : a; }, width: ([a]) => { width = Math.max(.1, Math.min(200, num(a))); }, circle: ([a]) => arc(360, num(a)), arc: ([a, r]) => arc(num(a), num(r)),
    dot: ([a]) => { const had = width; width = Math.max(.1, num(a)); steps.push({ x, y, heading, draws: true, colour, width }); width = had; }, label: ([a]) => { if (says.length < 2000) says.push({ x, y, text: String(a).slice(0, 200), colour }); }, fill: () => {}, stop: () => { throw new Stop(); }, output: ([a]) => { throw new Stop(a); },
  };
  const gives: Record<string, (a: (number | string)[], s: Scope) => number> = {
    random: ([a]) => Math.floor(random() * num(a)), sin: ([a]) => Math.sin(num(a) * Math.PI / 180), cos: ([a]) => Math.cos(num(a) * Math.PI / 180), tan: ([a]) => Math.tan(num(a) * Math.PI / 180), sqrt: ([a]) => Math.sqrt(Math.max(0, num(a))), abs: ([a]) => Math.abs(num(a)), round: ([a]) => Math.round(num(a)), int: ([a]) => Math.trunc(num(a)),
    min: ([a, b]) => Math.min(num(a), num(b)), max: ([a, b]) => Math.max(num(a), num(b)), mod: ([a, b]) => ((num(a) % num(b)) + num(b)) % num(b), pick: ([a]) => Math.floor(random() * num(a)) + 1, heading: () => ((heading % 360) + 360) % 360, xcor: () => x, ycor: () => -y, distance: () => Math.hypot(x, y), repcount: (_, s) => { for (let at: Scope | null = s; at; at = at.up) { spend(); if (at.count) return at.count; } return 0; },
  };

  // reading ---------------------------------------------------------------------------------------------------------

  const t: Token[] = text.replace(/[;#](?![0-9a-f]{3,6}\b).*$/gim, '').replace(/[−–]/g, '-').match(/"[^\s[\]()]*|'[^']*'|:[\p{L}_][\p{L}\p{N}_]*|#[0-9a-f]{3,6}|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[\p{L}_][\p{L}\p{N}_.]*|<=|>=|<>|[-+*/^()[\]<>=]|[^\s]/giu)?.map((w) => w.slice(0, LONG)) ?? [];
  let i = 0;
  const name = (w: string): string => { const l = w.toLowerCase(); return Object.hasOwn(SHORT, l) ? SHORT[l] : l; }, expect = (w: string, why: string): void => { if (t[i] !== w) throw new Wrong(why); i++; };
  // What it is taught is known before anything is done, in whatever order it was written.
  for (let k = 0; k < t.length; k++) if (/^to$/i.test(t[k]) && t[k + 1] && /^[\p{L}_]/u.test(t[k + 1])) { const args: string[] = []; for (let j = k + 2; t[j]?.startsWith(':'); j++) args.push(t[j].slice(1).toLowerCase()); words.set(t[k + 1].toLowerCase(), { args, body: [] }); }
  const known = (w: string): Word | undefined => words.get(w.toLowerCase());
  const call = (w: string, word: Word, args: Expr[]): ((s: Scope) => number | string | undefined) => (s) => {
    tick();
    if (s.deep >= DEEP) throw new Wrong(`“${short(w)}” goes on into itself without an end.`);
    const inner = under(s, new Map(word.args.map((a, k) => [a, args[k](s)])));
    try { for (const f of word.body) f(inner); } catch (e) { if (!(e instanceof Stop)) throw e; return e.value; }
    return undefined;
  };
  const looked = (v: string): Expr => (s) => { for (let at: Scope | null = s; at; at = at.up) { spend(); const had = at.vars.get(v); if (had !== undefined) return had; } throw new Wrong(`It has not been told what :${short(v)} is.`); };
  const atom = (): Expr => { const v = part(); return (s) => { spend(); return v(s); }; };
  const part = (): Expr => {
    const w = t[i++];
    if (w === undefined) throw new Wrong('Something is missing at the end.');
    if (/^[\d.]/.test(w)) { const v = Number(w); return () => v; }
    if (w === '-') { const v = atom(); return (s) => -num(v(s)); }
    if (w === '(') { const v = expr(); expect(')', 'A bracket ( is not closed.'); return v; }
    if (w[0] === ':') return looked(w.slice(1).toLowerCase());
    if (w[0] === '"') { const v = w.slice(1); return () => v; }
    if (w[0] === "'") { const v = w.slice(1, -1); return () => v; }
    if (w[0] === '#' && w.length > 3) return () => w;
    const g = w.toLowerCase();
    if (Object.hasOwn(GIVES, g)) { const args = Array.from({ length: GIVES[g] }, () => atom()); return (s) => gives[g](args.map((a) => a(s)), s); }
    const own = known(w);
    if (own) { const args = own.args.map(() => expr()), f = call(w, own, args); return (s) => { const v = f(s); if (v === undefined) throw new Wrong(`“${short(w)}” gives nothing back.`); return v; }; }
    throw new Wrong(`It does not know “${short(w)}”.`);
  };
  const power = (): Expr => { const a = atom(); if (t[i] !== '^') return a; i++; const b = power(); return (s) => num(a(s)) ** num(b(s)); };
  const product = (): Expr => { let a = power(); while (t[i] === '*' || t[i] === '/') { const o = t[i++], l = a, b = power(); a = o === '*' ? (s) => num(l(s)) * num(b(s)) : (s) => { const d = num(b(s)); if (!d) throw new Wrong('Nothing can be shared by none.'); return num(l(s)) / d; }; } return a; };
  const sum = (): Expr => { let a = product(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], l = a, b = product(); a = o === '+' ? (s) => num(l(s)) + num(b(s)) : (s) => num(l(s)) - num(b(s)); } return a; };
  const expr = (): Expr => { const a = sum(), o = t[i]; if (!/^(<|>|=|<=|>=|<>)$/.test(o ?? '')) return a; i++; const b = sum(), is: Record<string, (a: number | string, b: number | string) => boolean> = { '<': (p, q) => num(p) < num(q), '>': (p, q) => num(p) > num(q), '=': (p, q) => p === q, '<=': (p, q) => num(p) <= num(q), '>=': (p, q) => num(p) >= num(q), '<>': (p, q) => p !== q }; return (s) => (is[o](a(s), b(s)) ? 1 : 0); };
  const block = (): Does[] => { expect('[', 'A list of things to do begins with [.'); const out: Does[] = []; while (t[i] !== ']') { if (t[i] === undefined) throw new Wrong('A bracket [ is not closed.'); out.push(does()); } i++; return out; };
  const all = (some: Does[], s: Scope): void => { for (const f of some) f(s); };
  const does = (): Does => {
    const w = t[i++], what = name(w);
    if (what === 'repeat') { const times = expr(), body = block(); return (s) => { const k = Math.min(1e6, num(times(s))), inner = under(s); for (let r = 1; r <= k; r++) { tick(); inner.count = r; all(body, inner); } }; }
    if (what === 'if' || what === 'ifelse') { const is = expr(), yes = block(), no = t[i] === '[' || what === 'ifelse' ? block() : []; return (s) => { tick(); all(num(is(s)) ? yes : no, s); }; }
    if (what === 'while') { const inside = t[i] === '[', is = (inside && i++, expr()); if (inside) expect(']', 'A bracket [ is not closed.'); const body = block(); return (s) => { while (num(is(s))) { tick(); all(body, s); } }; }
    if (what === 'for') { const v = (t[i]?.[0] === ':' ? t[i++].slice(1) : t[i++] ?? '').toLowerCase(); expect('=', 'It is “for :i = 1 to 10 [ … ]”.'); const from = expr(); if (!/^to$/i.test(t[i] ?? '')) throw new Wrong('It is “for :i = 1 to 10 [ … ]”.'); i++; const to = expr(), body = block(); return (s) => { const a = num(from(s)), b = num(to(s)), by = a <= b ? 1 : -1, inner = under(s); for (let k = a; by > 0 ? k <= b : k >= b; k += by) { tick(); inner.vars.set(v, k); all(body, inner); } }; }
    if (what === 'fill' && t[i] === '[') { const body = block(); return (s) => { const had = filling, points: [number, number][] = [[x, y]]; filling = points; try { all(body, s); } finally { filling = had; } if (fills.length < 5000) fills.push({ colour, points }); }; }
    if (what === 'make' || what === 'let' || what === 'set') { const v = (t[i++] ?? '').replace(/^["':]/, '').toLowerCase(); if (t[i] === '=') i++; const to = expr(); return (s) => { tick(); const got = to(s); for (let at: Scope | null = s; at; at = at.up) { spend(); if (at.vars.has(v)) { at.vars.set(v, got); return; } } (what === 'let' ? s : root).vars.set(v, got); }; }
    // Taught inside something else, or here: its body was not read yet.
    if (what === 'to') { const n = (t[i++] ?? '').toLowerCase(), word = words.get(n); if (!word) throw new Wrong('After “to” comes the new word.'); while (t[i]?.startsWith(':')) i++; while (!/^end$/i.test(t[i] ?? '')) { if (t[i] === undefined) throw new Wrong(`“to ${short(n)}” has no “end”.`); word.body.push(does()); } i++; return () => {}; }
    const own2 = known(w);
    if (own2) { const f = call(w, own2, own2.args.map(() => expr())); return (s) => { f(s); }; }
    if (Object.hasOwn(TAKES, what)) { const args = Array.from({ length: TAKES[what] }, () => (what === 'colour' && /^\p{L}+$/u.test(t[i] ?? '') && !known(t[i]) && !Object.hasOwn(GIVES, t[i].toLowerCase()) ? ((v) => () => v)(t[i++].toLowerCase()) : t[i] === undefined || t[i] === ']' ? ((): Expr => { throw new Wrong(`“${short(w)}” wants to know how much.`); })() : expr())); return (s) => { tick(); own[what](args.map((a) => a(s))); }; }
    throw new Wrong(/^[\d.]/.test(w) ? `It does not know what to do with ${short(w)}.` : `It does not know “${short(w)}”.`);
  };
  const root: Scope = { vars: new Map(), up: null, count: 0, deep: 1 };
  // What is right is done, up to what is not: one sees how far it came while one is still writing.
  try { while (i < t.length) does()(root); } catch (e) { wrong = e instanceof Wrong ? e.message : e instanceof Stop ? '' : e instanceof RangeError ? 'It goes on into itself without an end.' : (() => { throw e; })(); }
  let [a, b, c, d] = [0, 0, 0, 0];
  for (const s of steps) { const w = s.draws ? s.width / 2 : 0; a = Math.min(a, s.x - w); b = Math.min(b, s.y - w); c = Math.max(c, s.x + w); d = Math.max(d, s.y + w); }
  for (const s of says) { a = Math.min(a, s.x); b = Math.min(b, s.y - 12); c = Math.max(c, s.x + s.text.length * 7.5); d = Math.max(d, s.y + 4); }
  return { steps, says, fills, box: { x: a, y: b, w: c - a, h: d - b }, wrong };
}
const under = (up: Scope, vars: Scope['vars'] = new Map()): Scope => ({ vars, up, count: 0, deep: up.deep + 1 }), short = (w: string): string => cut(w, 40);
const num = (v: number | string): number => { const n = typeof v === 'number' ? v : Number(v); if (!Number.isFinite(n)) throw new Wrong(`“${short(String(v))}” is not a number.`); return n; };
