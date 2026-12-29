// Where something is named, and where its name is said without being meant: “the gears in the old mill”, when there is an
// outline called Gears. One press makes the words its name; nothing is joined by itself.
import type { Line, Model } from './model.ts';
import { read, write, type Run } from './words.ts';

/** The lines that name it, the latest first. One that stands in several places is one; where an outline only stands as an item in another, its own page says so already. */
export function names(m: Model, key: string): Line[] {
  const out = new Map<string, Line>();
  for (const n of m.uses.get(key) ?? []) {
    const l = m.line(n)!, runs = l.words.includes('[[') ? read(l.words) : [];
    if (l.page === 'edge' || l.page === key || (l.page[0] === 'l' && runs.length === 1 && runs[0].to === key && !l.things.length)) continue;
    const says = m.says(n);
    if (!out.has(says) || says === n) out.set(says, l);
  }
  return [...out.values()].sort((a, b) => b.made - a.made || (a.id < b.id ? -1 : 1));
}

/** A name that means something when it is met in a sentence: not a number, not a letter or two. */
export const sayable = (name: string): boolean => /\p{L}/u.test(name) && ([...name].length > 2 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name));
const LETTER = String.raw`[\p{L}\p{N}_]`, SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const whole = (name: string): RegExp => { const words = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, String.raw`\s+`); return SCRIPT.test(name) ? new RegExp(words, 'iu') : new RegExp(`(?<!${LETTER})${words}(?!${LETTER})`, 'iu'); };
/** Words that are only words: not a place, a link's, or code. */
const free = (r: Run): boolean => !r.to && !r.c && !r.href;

/** Whether a line says a name, as whole words. */
export function says(words: string, name: string): boolean { const re = whole(name); return read(words).some((r) => free(r) && re.test(r.text)); }
/** What a line says, with the places where it says the name apart from the rest: the first of them, or all. */
export function saying(words: string, name: string, every = false): (Run & { said?: true })[] {
  const re = whole(name);
  let done = false;
  const go = (r: Run): (Run & { said?: true })[] => {
    const m = free(r) && (every || !done) ? re.exec(r.text) : null;
    if (!m) return r.text || r.to ? [r] : [];
    done = true;
    return [...(m.index ? [{ ...r, text: r.text.slice(0, m.index) }] : []), { ...r, text: m[0], said: true as const }, ...go({ ...r, text: r.text.slice(m.index + m[0].length) })];
  };
  return read(words).flatMap(go);
}
/** The same line, with the name meant where it was said. */
export const meant = (words: string, name: string, to: string, every = false): string => write(saying(words, name, every).map(({ said, ...r }) => (said ? { ...r, text: '', to } : r)));
