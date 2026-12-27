// What a line says, as one piece of text. Bold, italic, struck, marked, code and links are written in it, and so are the
// places it names: [[l:…]] a library, [[n:…]] another line, [[t:…]] a thing, [[d:…]] a day. Libraries are named by their
// id, so renaming one changes nothing that was written. Everything else in the text is as typed, its signs escaped.

export interface Run {
  /** The words, or nothing when this is a place. */
  text: string;
  /** l:…, n:…, t:… or d:…, when this names a place rather than being words. */
  to?: string;
  b?: boolean; i?: boolean; s?: boolean; m?: boolean; c?: boolean;
  /** How many times as large as the words round it: {1.4|these words}. */
  z?: number;
  href?: string;
}

const MARKS = [['b', '**'], ['i', '_'], ['s', '~~'], ['m', '==']] as const;
type Mark = 'b' | 'i' | 's' | 'm';
const PLACE = /^\[\[((?:[lnt]:[A-Za-z0-9_-]{1,40})|(?:d:\d{4}-\d{2}-\d{2}))\]\]/;
const SIZE = /^\{(\d(?:\.\d{1,2})?)\|/;
const escaped = (s: string): string => s.replace(/[\\*_~=`[\]{}]/g, '\\$&');
const same = (a: Run, b: Run): boolean => !a.to && !b.to && a.b === b.b && a.i === b.i && a.s === b.s && a.m === b.m && a.c === b.c && a.z === b.z && a.href === b.href;

/** One text from runs. `read` gives the same runs back (neighbours that look alike joined). */
export function write(runs: Run[]): string {
  let out = '', open: Mark[] = [], href: string | undefined, z: number | undefined;
  const close = (keep: number): void => { while (open.length > keep) out += MARKS.find(([k]) => k === open.at(-1))![1], open.pop(); };
  const unsize = (): void => { close(0); if (z !== undefined) { out += '}'; z = undefined; } };
  const unlink = (): void => { if (href !== undefined) { unsize(); out += `](${href.replace(/[\\()\s]/g, (c) => encodeURIComponent(c).replace('(', '%28').replace(')', '%29'))})`; href = undefined; } };
  for (const run of joined(runs)) {
    if (!run.to && !run.text) continue;
    if (run.href !== href) { unlink(); unsize(); if (run.href) { out += '['; href = run.href; } }
    const by = run.z && run.z !== 1 ? run.z : undefined;
    if (by !== z) { unsize(); if (by) { out += `{${by}|`; z = by; } }
    const want = MARKS.map(([k]) => k).filter((k) => run[k]);
    let keep = 0;
    while (keep < open.length && open[keep] === want[keep]) keep++;
    close(keep);
    for (const k of want.slice(keep)) { out += MARKS.find(([m]) => m === k)![1]; open.push(k); }
    if (run.to) out += `[[${run.to}]]`;
    else if (run.c) { const fence = '`'.repeat(longest(run.text) + 1), pad = PADDED.test(run.text) ? ' ' : ''; out += fence + pad + run.text + pad + fence; } else out += escaped(run.text);
  }
  unlink();
  unsize();
  return out;
}
const longest = (s: string): number => Math.max(0, ...(s.match(/`+/g) ?? []).map((t) => t.length));
/** Code that is given a space on both sides, which reading takes off again: not when it is nothing but spaces, of which none is taken off. */
const PADDED = /^`|`$|^ .*\S.* $/s;

function joined(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const last = out.at(-1);
    if (last && same(last, run)) out[out.length - 1] = { ...last, text: last.text + run.text };
    else out.push(run);
  }
  return out;
}

/** The runs of a text. A sign with nothing to close it is only a sign. */
export function read(words: string): Run[] {
  if (!/[\\*_~=`[{]/.test(words)) return words ? [{ text: words }] : [];
  const out: Run[] = [];
  walk(words, {}, out);
  return joined(out);
}

function walk(s: string, look: Omit<Run, 'text' | 'to'>, out: Run[]): void {
  let text = '', i = 0;
  const flush = (): void => { if (text) out.push({ text, ...look }); text = ''; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\*_~=`[\]{}]/.test(s[i + 1])) { text += s[i + 1]; i += 2; continue; }
    if (c === '`') {
      const fence = /^`+/.exec(s.slice(i))![0], end = codeEnd(s, i + fence.length, fence.length);
      if (end > 0) {
        let code = s.slice(i + fence.length, end);
        if (/^ .* $/s.test(code) && code.trim()) code = code.slice(1, -1);
        flush(); out.push({ text: code, ...look, c: true });
        i = end + fence.length; continue;
      }
      text += fence; i += fence.length; continue;
    }
    if (c === '[') {
      const place = PLACE.exec(s.slice(i, i + 64));
      if (place) { flush(); out.push({ text: '', to: place[1], ...look }); i += place[0].length; continue; }
      const link = look.href ? null : linkAt(s, i);
      if (link) { flush(); walk(link.words, { ...look, href: link.href }, out); i = link.end; continue; }
    }
    if (c === '{') {
      const by = SIZE.exec(s.slice(i, i + 9)), end = by ? closing(s, i + by[0].length, '}') : -1;
      if (by && end > 0) { flush(); walk(s.slice(i + by[0].length, end), { ...look, z: Number(by[1]) }, out); i = end + 1; continue; }
    }
    const mark = MARKS.find(([k, sign]) => !look[k] && s.startsWith(sign, i));
    if (mark) {
      const end = closing(s, i + mark[1].length, mark[1]);
      if (end > i + mark[1].length) { flush(); walk(s.slice(i + mark[1].length, end), { ...look, [mark[0]]: true }, out); i = end + mark[1].length; continue; }
      text += mark[1]; i += mark[1].length; continue;
    }
    text += c; i++;
  }
  flush();
}

function codeEnd(s: string, from: number, ticks: number): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] !== '`') continue;
    let n = 0;
    while (s[i + n] === '`') n++;
    if (n === ticks) return i;
    i += n - 1;
  }
  return -1;
}

/** Where a sign is closed: past what is escaped, in code, or inside another mark. */
function closing(s: string, from: number, sign: string): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '`') { const n = /^`+/.exec(s.slice(i))![0].length, end = codeEnd(s, i + n, n); i = end > 0 ? end + n - 1 : i + n - 1; continue; }
    if (s.startsWith('[[', i)) { const p = PLACE.exec(s.slice(i, i + 64)); if (p) { i += p[0].length - 1; continue; } }
    if (s.startsWith(sign, i)) return i;
  }
  return -1;
}

function linkAt(s: string, from: number): { words: string; href: string; end: number } | null {
  const mid = closing(s, from + 1, ']');
  if (mid < 0 || s[mid + 1] !== '(') return null;
  const end = s.indexOf(')', mid + 2);
  const href = end > 0 ? s.slice(mid + 2, end) : '';
  return href && !/\s/.test(href) ? { words: s.slice(from + 1, mid), href, end: end + 1 } : null;
}

/** Only the words: for searching, for titles, for a card. `name` says what a place is called. */
export function plain(words: string, name: (to: string) => string = () => ''): string {
  if (!/[\\*_~=`[{]/.test(words)) return words;
  return read(words).map((r) => (r.to ? name(r.to) : r.text)).join('');
}

/** The places a text names: l:…, n:…, t:…, d:…. */
export function places(words: string): string[] {
  return words.includes('[[') ? [...new Set(read(words).flatMap((r) => (r.to ? [r.to] : [])))] : [];
}

export const typed = (text: string): string => escaped(text);

/** Text with the usual markdown signs in it, as another app writes it, to what a line says. `tags`: #name leads to a place as [[name]] does. */
export function fromMarkdown(md: string, place: (name: string) => string | null = () => null, tags = false): string {
  // Only * and _ differ: *one* and _one_ are both italic there, __two__ is bold.
  const runs: Run[] = [];
  const go = (s: string, look: Omit<Run, 'text' | 'to'>): void => {
    let i = 0, text = '';
    const flush = (): void => { if (text) runs.push({ text, ...look }); text = ''; };
    while (i < s.length) {
      const rest = s.slice(i);
      let m: RegExpExecArray | null;
      if ((m = /^\\([!-/:-@[-`{-~])/.exec(rest))) { text += m[1]; i += 2; continue; }
      if ((m = /^(`+)(.+?)\1(?!`)/s.exec(rest))) { flush(); runs.push({ text: /^ .* $/s.test(m[2]) && m[2].trim() ? m[2].slice(1, -1) : m[2], ...look, c: true }); i += m[0].length; continue; }
      if ((m = /^\[\[([^\]\n]{1,200})\]\]/.exec(rest))) { const to = place(m[1]); if (to) { flush(); runs.push({ text: '', to, ...look }); i += m[0].length; continue; } }
      if (tags && !/[\w&/#]/.test(s[i - 1] ?? '') && (m = /^#([\p{L}\p{N}][\p{L}\p{N}_-]{0,80})/u.exec(rest))) { const to = place(m[1]); if (to) { flush(); runs.push({ text: '', to, ...look }); i += m[0].length; continue; } }
      if (!look.href && (m = /^\[((?:[^[\]\\]|\\.)*)\]\((?:<([^<>\n]+)>|((?:[^\s()<>]|\([^\s()<>]*\))+))(?:\s+"[^"]*")?\)/.exec(rest)) && !(i && s[i - 1] === '!')) { flush(); go(m[1], { ...look, href: m[2] ?? m[3] }); i += m[0].length; continue; }
      if (!look.b && (m = /^(\*\*|__)(?=\S)(.+?)(?<=\S)\1(?!\*)/s.exec(rest)) && inWord(s, i, m)) { flush(); go(m[2], { ...look, b: true }); i += m[0].length; continue; }
      if (!look.i && (m = /^([*_])(?=[^\s*_])((?:[^*_\\]|\\.|\*\*.+?\*\*|(?<=\w)_(?=\w))+?)(?<=\S)\1(?!\1)/s.exec(rest)) && inWord(s, i, m)) { flush(); go(m[2], { ...look, i: true }); i += m[0].length; continue; }
      if (!look.s && (m = /^~~(?=\S)(.+?)(?<=\S)~~/s.exec(rest))) { flush(); go(m[1], { ...look, s: true }); i += m[0].length; continue; }
      if (!look.m && (m = /^==(?=\S)(.+?)(?<=\S)==/s.exec(rest))) { flush(); go(m[1], { ...look, m: true }); i += m[0].length; continue; }
      text += s[i]; i++;
    }
    flush();
  };
  go(md, {});
  return write(runs);
}
// snake_case and 2*3*4 are words, not italics.
function inWord(s: string, i: number, m: RegExpExecArray): boolean {
  const before = /\w/.test(s[i - 1] ?? ''), after = /\w/.test(s[i + m[0].length] ?? '');
  return m[1][0] === '_' ? !before && !after : !(before && after);
}

/** Words as Markdown any other app reads. A mark is opened once over all the words that share it, and its signs touch the
 *  words: the spaces round them go outside. `after` is put behind a run as it is, past every mark (the number of a source).
 *  `esc` says what words with signs in them are written as. */
export function markdown(runs: (Omit<Run, 'to'> & { raw?: string; after?: string })[], esc: (s: string) => string = signed): string {
  const signs = { b: '**', i: '*', s: '~~', m: '==' };
  let out = '', gap = '', open: string[] = [];
  const close = (keep: number): void => { while (open.length > keep) { const k = open.pop()!; out += k in signs ? signs[k as Mark] : `](${address(k)})`; } };
  for (const r of runs) {
    const [, before, middle, after] = r.c ? ['', '', r.text, ''] : /^(\s*)(.*?)(\s*)$/s.exec(r.text)!, want = [...(r.href ? [r.href] : []), ...MARKS.map(([k]) => k).filter((k) => r[k])];
    if (!middle && !r.raw) { gap += r.text; if (r.after) { close(0); out += r.after; } continue; }
    let keep = 0;
    while (keep < open.length && open[keep] === want[keep]) keep++;
    close(keep);
    out += gap + before;
    for (const k of want.slice(keep)) { out += k in signs ? signs[k as Mark] : '['; open.push(k); }
    const fence = '`'.repeat(longest(middle) + 1), pad = PADDED.test(middle) ? ' ' : '';
    out += r.raw ?? (r.c ? fence + pad + middle + pad + fence : esc(middle)); gap = after;
    if (r.after) { close(0); out += r.after; }
  }
  close(0);
  return out + gap;
}
export const signed = (s: string): string => s.replace(/[\\`*_[\]]/g, '\\$&').replace(/~~/g, '\\~~').replace(/==/g, '\\==').replace(/<(?=[a-z/!])/gi, '\\<').replace(/\$(?=\S)/g, '\\$');
export const address = (u: string): string => (/[\s()<>]/.test(u) ? `<${u.replace(/[<>\n]/g, encodeURIComponent)}>` : u);

/** What a line says as Markdown. `link` gives the words and address of a place. */
export const toMarkdown = (words: string, link: (to: string) => { name: string; href?: string }): string => markdown(read(words).map((r) => { if (!r.to) return r; const { name, href } = link(r.to); return { ...r, text: name, href, ...(href ? {} : { raw: name }) }; }));
