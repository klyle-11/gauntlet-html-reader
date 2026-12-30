// How things leave. A page, some lines, a passage, a row of pictures: it goes into another app as what it is, with its
// headings, lists and marks, its pictures as pictures, its code as code, and with who said what: each passage and
// picture keeps where it is from, numbered in the order it is met, and the sources stand at the end.
//
// Here it is only worked out what leaves. How it is written (for the clipboard, a web page, Markdown, Word) comes after.
import { placed, type Part } from './bars.ts';
import { cut, dateOf, dayOf, MONTHS, squash } from './bits.ts';
import { canonical, rank, type Spot, type Thing } from './model.ts';
import { passage } from './passage.ts';
import { GAP, justify, lanes, part, px, times } from './size.ts';
import { told } from './table.ts';
import { address, markdown, read, signed, type Run } from './words.ts';

/** A line, as it stands on the page at the moment it leaves. */
export interface Leaf { id?: string; words: string; look: string; depth: number; done?: boolean; things: string[]; at?: Spot | null; /** How large its words are there, and how wide its things. */ size?: number; wide?: Record<string, number>; /** It is the item of an outline that stands open under it; or a line of that, by that item's name. */ open?: boolean; in?: string }
export interface Note { x: number; y: number; words: string; size?: number }
export interface Picture { mime: string; data: Uint8Array; w: number; h: number; /** The part of the whole frame it shows, where a film's black bars were cut off: what is written on it stands by this. */ part?: Part }
export interface Knows {
  thing(id: string): Thing | undefined;
  /** What a place is called: a library, a day, a line, a thing. */
  name(to: string): string;
  /** The picture itself, or what is seen of a film or a PDF. `line`: the line it stands in. */
  picture(t: Thing, line: string): Picture | null;
  /** What is written on it and shown there: parts of its width and height. */
  notes?(t: Thing, line: string): Note[];
}

export interface Source { n: number; by: string; title: string; site: string; url: string; seen: string }
export interface Ref { source: Source; at: string; url: string }
/** Words with the places they name put into words, and the sources of the things they name. */
export interface Said extends Omit<Run, 'to'> { ref?: Ref }
/** `depth` of a thing: how far in its line stands, as that of words and points. */
export type Block =
  | { is: 'head'; level: number; says: Said[] }
  | { is: 'words'; depth: number; says: Said[]; moment?: { text: string; url: string } }
  | { is: 'point'; depth: number; says: Said[]; box?: boolean; /** Its number, in a numbered list. */ n?: number }
  | { is: 'code'; text: string; lang: string; ref?: Ref; depth?: number }
  | { is: 'quote'; words: Said[]; ref?: Ref; says: Said[]; /** As it was formatted where it is from: what stands in the quotation, in the place of its plain words. */ inner?: Block[]; depth?: number }
  | { is: 'table'; rows: Said[][][]; ref?: Ref; depth?: number }
  | { is: 'pictures'; all: { thing: Thing; pic: Picture | null; ref?: Ref; notes: Note[]; /** The part of the page it is to take, where one said so. */ wide?: number }[]; says: Said[]; depth?: number }
  | { is: 'card'; thing: Thing; title: string; url: string; about: string; ref?: Ref; says: Said[]; /** The picture it came with, or its first page; and where it is from, in a few words. */ pic?: Picture | null; from?: string; depth?: number }
  | { is: 'rule' }
  | { is: 'beside'; says: Said[] };

export interface Leaving { title: string; blocks: Block[]; sources: Source[]; /** The source of each thing in it. */ of: Map<string, Ref> }

/**
 * An outline that stands open in another leaves as a part of it: a section under its name, one below the section it stands
 * in, with its own headings below that. When something follows that would be read as a part of it and is not, or it is one
 * of a list, it stays a line, and its lines stand set in under it.
 */
export function sectioned(lines: Leaf[]): Leaf[] {
  const parts: { l: Leaf; inner: Leaf[]; size: number; whole: boolean }[] = [];
  let size = 0;
  for (let i = 0; i < lines.length;) {
    const l = lines[i], inside = new Set([l.id]);
    let j = i + 1;
    if (l.open) for (; j < lines.length && lines[j].in && inside.has(lines[j].in); j++) if (lines[j].open) inside.add(lines[j].id);
    if (rank(l.look) && !l.depth) size = rank(l.look);
    parts.push({ l, inner: lines.slice(i + 1, j), size: rank(l.look) || Math.min(6, size + 1), whole: false });
    i = j;
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const { l } = parts[i], next = parts[i + 1];
    parts[i].whole = !!l.open && !l.depth && !l.things.length && (rank(l.look) > 0 || (!l.look && /^\[\[[^\]]+\]\]\s*$/.test(l.words) && (!next || next.whole || (!next.l.depth && (rank(next.l.look) > 0 || next.l.look === 'hr')))));
  }
  return parts.flatMap(({ l, inner, size: own, whole }) => {
    if (!inner.length && !whole) return [l];
    const all = sectioned(inner.map((x) => ({ ...x, depth: x.depth - l.depth - 1 })));
    return whole ? [{ ...l, look: `h${own}` }, ...all.map((x) => (rank(x.look) && !x.depth ? { ...x, look: `h${Math.min(6, rank(x.look) + own)}` } : x))] : [l, ...all.map((x) => ({ ...x, depth: x.depth + l.depth + 1 }))];
  });
}

/** What leaves. `beside`: the notes in the margin too. */
export function leaving(k: Knows, lines: Leaf[], { title = '', beside = false, of = '' }: { title?: string; beside?: boolean; /** What was being read, when these lines were written in it. */ of?: string } = {}): Leaving {
  const counts: number[] = [], sources: Source[] = [], known = new Map<string, Source>(), blocks: Block[] = [], refs = new Map<string, Ref>();
  const refOf = (t: Thing): Ref | undefined => { const r = refs.get(t.id) ?? find(t); if (r) refs.set(t.id, r); return r; };
  const find = (t: Thing): Ref | undefined => {
    const of = t.of ? k.thing(t.of) : undefined, from = of ?? t, url = webOf(from.url || t.url || from.src), by = from.by || t.by, name = from.title || t.title, site = from.site || t.site;
    // What one made oneself, a photograph, a screenshot, has no other source than oneself.
    if (!url && !by && !(name && site)) return undefined;
    const key = url ? canonical(url) : `${by}|${name}`;
    let source = known.get(key);
    if (!source) { source = { n: sources.length + 1, by, title: name || site || url, site: /^https?:/.test(url) ? site : '', url, seen: url ? dayOf(from.made || t.made) : '' }; known.set(key, source); sources.push(source); }
    const spot = t.spot, at = spot?.page ? `p. ${spot.page}` : spot?.t !== undefined ? clock(spot.t) : '';
    return { source, at, url: spot?.t !== undefined ? atMoment(url, spot.t) : t.kind === 'piece' && t.words ? toWords(url, t.words) : url };
  };
  const say = (words: string, size = 1): Said[] => read(words).map(({ to, z, ...rest }) => {
    const by = times(z, size), run = by === 1 ? rest : { ...rest, z: by };
    if (!to) return run;
    const t = to[0] === 't' ? k.thing(to.slice(2)) : undefined, ref = t && refOf(t);
    return { ...run, text: k.name(to) || '…', ...(ref ? { ref } : {}) };
  });
  for (const l of sectioned(lines)) {
    if (l.at?.x !== undefined) { if (beside && l.words) blocks.push({ is: 'beside', says: say(l.words) }); continue; }
    if (l.look === 'hr') { blocks.push({ is: 'rule' }); continue; }
    const text = of && l.at?.w === 1 && l.at.exact ? k.thing(of) : undefined;
    if (text) { const r = refOf(text); blocks.push({ is: 'quote', words: [{ text: l.at!.exact! }], ref: r && { ...r, url: toWords(r.source.url, l.at!.exact!), at: l.at!.page ? `p. ${l.at!.page}` : '' }, says: [] }); }
    const timed = l.at?.t !== undefined, all = (timed && l.words ? [] : l.things).flatMap((id) => k.thing(id) ?? []).filter((t) => !t.gone);
    let says = say(l.words, l.size);
    // The words of a line with things are what is said of them.
    const seen = all.filter(isPicture), rest = all.filter((t) => !isPicture(t)), last = rest.at(-1);
    const deep = l.depth ? { depth: l.depth } : {};
    if (seen.length) { blocks.push({ is: 'pictures', all: seen.map((thing) => ({ thing, pic: k.picture(thing, l.id ?? ''), ref: refOf(thing), notes: k.notes?.(thing, l.id ?? '') ?? [], ...(l.wide?.[thing.id] ? { wide: l.wide[thing.id] } : {}) })), says: last ? [] : says, ...deep }); if (!last) says = []; }
    for (const t of rest) {
      const own = t === last ? says : [];
      if (t.kind === 'piece' && /^code\//.test(t.mime)) { blocks.push({ is: 'code', text: t.words, lang: t.mime.slice(5), ref: refOf(t), ...deep }); if (own.length) blocks.push({ is: 'words', depth: l.depth, says: own }); }
      else if (t.kind === 'piece' && t.mime === 'table') { blocks.push({ is: 'table', rows: told(t.words).map((r) => r.map((c) => say(c))), ref: refOf(t), ...deep }); if (own.length) blocks.push({ is: 'words', depth: l.depth, says: own }); }
      else if (t.kind === 'piece' && t.words) { const inner = formatted(t); blocks.push({ is: 'quote', words: [{ text: t.words, ...(l.size && l.size !== 1 ? { z: l.size } : {}) }], ref: refOf(t), says: own, ...(inner ? { inner } : {}), ...deep }); }
      else { const pic = t.kind === 'sound' ? null : k.picture(t, l.id ?? ''), from = [t.kind === 'sound' && t.secs ? clock(t.secs) : '', placeOf(t.url, t.site)].filter(Boolean).join(' · '); blocks.push({ is: 'card', thing: t, title: t.title || t.site || t.url || 'a file', url: webOf(t.url || t.src), about: cut(squash(t.about), 280), ref: refOf(t), says: own, ...(pic ? { pic } : {}), ...(from ? { from } : {}), ...deep }); }
    }
    if (last) says = [];
    // Numbers go on through a list, begin again under each point, and end where the list does.
    counts.length = Math.min(counts.length, l.depth + (l.look === 'ol' ? 1 : 0));
    if (l.look === 'ol') counts[l.depth] = (counts[l.depth] ?? 0) + 1;
    if (!says.length) continue;
    // A heading that stands under a point is one of the points, in bold.
    if (rank(l.look) && l.depth) blocks.push({ is: 'point', depth: l.depth, says: says.map((r) => ({ ...r, b: true })) });
    else if (rank(l.look)) blocks.push({ is: 'head', level: rank(l.look), says });
    // A plain line set in under another is one of its points: it stands so in the page, with its dot.
    else if (/^(li|ol|todo)$/.test(l.look) || (!l.look && l.depth && !timed)) blocks.push({ is: 'point', depth: l.depth, says, ...(l.look === 'todo' ? { box: !!l.done } : l.look === 'ol' ? { n: counts[l.depth] } : {}) });
    else if (/^code/.test(l.look)) blocks.push({ is: 'code', text: says.map((r) => r.text).join(''), lang: l.look.slice(5) });
    else if (l.look === 'quote') blocks.push({ is: 'quote', words: says, says: [] });
    else { const film = timed ? k.thing(l.at!.slug ?? '') : undefined; blocks.push({ is: 'words', depth: l.depth, says, ...(timed ? { moment: { text: clock(l.at!.t!), url: film ? atMoment(webOf(film.url), l.at!.t!) : '' } } : {}) }); }
  }
  return { title, blocks, sources, of: refs };
}

/**
 * A passage with its formatting, as blocks: its links with their addresses, its tables, points and code. A heading in it is
 * bold words, so that it does not stand among the headings of the outline; a picture is its words, leading to its address.
 */
function formatted(t: Thing): Block[] | null {
  const all = passage(t);
  if (!all) return null;
  const out: Block[] = [], says = (words: string, more: Partial<Run> = {}): Said[] => read(words).map(({ to: _, z: _z, ...r }) => ({ ...r, ...more }));
  for (const { by, bits } of all.said) {
    if (by) out.push({ is: 'words', depth: 0, says: [{ text: by, b: true }] });
    const counts: number[] = [];
    for (const p of bits) {
      counts.length = Math.min(counts.length, p.depth + (p.look === 'ol' ? 1 : 0));
      if (p.look === 'ol') counts[p.depth] = p.n ?? (counts[p.depth] ?? 0) + 1;
      if (p.table) out.push({ is: 'table', rows: p.table.map((r) => r.map((c) => says(c))) });
      else if (p.look === 'hr') out.push({ is: 'rule' });
      else if (/^code/.test(p.look)) out.push({ is: 'code', text: read(p.words).map((r) => r.text).join(''), lang: p.look.slice(5) });
      else if (!p.words) continue;
      else if (/^(li|ol|todo)$/.test(p.look)) out.push({ is: 'point', depth: p.depth, says: says(p.words), ...(p.look === 'todo' ? { box: !!p.done } : p.look === 'ol' ? { n: counts[p.depth] } : {}) });
      else out.push({ is: 'words', depth: p.depth + (p.look === 'quote' ? 1 : 0), says: says(p.words, rank(p.look) ? { b: true } : p.look === 'quote' ? { i: true } : {}) });
    }
  }
  return out.length ? out : null;
}
/** The same blocks where an app has no quotation that holds a table or a list: they stand set in, and what the quotation is from after them. */
export const unfolded = (blocks: Block[]): Block[] => blocks.flatMap((b): Block[] => (b.is === 'quote' && b.inner ? [...b.inner.map((x) => (x.is === 'words' || x.is === 'point' ? { ...x, depth: x.depth + 1 } : x)), { ...b, words: [], inner: undefined }] : [b]));
const within = (l: Leaving, blocks: Block[]): Leaving => ({ title: '', blocks, sources: [], of: l.of });

const isPicture = (t: Thing): boolean => t.kind === 'picture' || t.kind === 'film' || (t.kind === 'piece' && !t.words);
const webOf = (url: string): string => (/^https?:/i.test(url) ? url : '');
/** Where something is from, in a few words: its site and how its address begins. */
export function placeOf(url: string, site: string): string {
  if (!/^https?:/.test(url)) return site;
  try { const u = new URL(url), path = decodeURI(u.pathname).replace(/\/$/, ''); return u.hostname.replace(/^www\./, '') + (path.length > 22 ? `${path.slice(0, 20)}…` : path); } catch { return site; }
}
export const clock = (s: number): string => { const t = Math.floor(s), m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600), two = (n: number): string => String(n).padStart(2, '0'); return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`; };

/** The address of a page at exactly these words: a browser opens it there, with the words marked. */
export function toWords(url: string, words: string): string {
  if (!/^https?:/i.test(url)) return url;
  const all = squash(words).split(' ').filter(Boolean), code = (s: string): string => encodeURIComponent(s).replace(/-/g, '%2D');
  if (!all.length) return url;
  const text = all.length <= 9 ? code(all.join(' ')) : `${code(all.slice(0, 5).join(' '))},${code(all.slice(-5).join(' '))}`, [page, at = ''] = url.split('#');
  return `${page}#${at.split(':~:')[0]}:~:text=${text}`;
}
/** The address of a film at a moment, where the site knows how to be asked. */
export function atMoment(url: string, t: number): string {
  try {
    const u = new URL(url), s = Math.floor(t);
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) { u.searchParams.set('t', `${s}s`); return u.href; }
    if (/(^|\.)vimeo\.com$/.test(u.hostname)) { u.hash = `t=${s}s`; return u.href; }
    return /\.(mp4|webm|mp3|m4a|ogg)$/i.test(u.pathname) ? `${url.split('#')[0]}#t=${s}` : url;
  } catch { return url; }
}

/** A source in words. `at`: the page or the moment that was meant. */
export function sourceParts(s: Source, at = ''): { by: string; title: string; more: string; url: string; seen: string } {
  return { by: s.by, title: s.title === s.by ? '' : s.title, more: [s.site && s.site !== s.title && !s.url.includes(s.site) ? s.site : '', at].filter(Boolean).join(', '), url: s.url, seen: s.seen ? dateText(s.seen) : '' };
}
const dateText = (day: string): string => { const d = dateOf(day); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
export const sourceText = (s: Source, at = ''): string => { const p = sourceParts(s, at); return [p.by, p.title, p.more, p.url].filter(Boolean).join(', '); };
const refText = (r: Ref): string => sourceText({ ...r.source, url: r.url || r.source.url }, r.at);

/** One source only is said where it is used; more of them are numbered. */
const counted = (l: Leaving): boolean => l.sources.length > 1;

// plain text ----------------------------------------------------------------------------------------------------------

export function toText(l: Leaving): string {
  const many = counted(l), mark = (r?: Ref): string => (r && many ? ` [${r.source.n}${r.at ? `, ${r.at}` : ''}]` : ''), say = (all: Said[]): string => all.map((r, i) => r.text + (r.href && r.href !== r.text && all[i + 1]?.href !== r.href ? ` (${r.href})` : '') + mark(r.ref)).join('');
  const out: string[] = l.title ? [l.title] : [];
  let was = '';
  for (const b of l.blocks) {
    let t = '';
    if (b.is === 'head') t = say(b.says);
    else if (b.is === 'words') t = '    '.repeat(b.depth) + (b.moment ? `${b.moment.text}  ` : '') + say(b.says);
    else if (b.is === 'point') t = '    '.repeat(b.depth) + (b.n ? `${b.n}. ` : b.box === undefined ? '- ' : b.box ? '[x] ' : '[ ] ') + say(b.says);
    else if (b.is === 'table') t = b.rows.map((r) => r.map(say).join('\t')).join('\n') + (b.ref ? `\n(${refText(b.ref)})` : '');
    else if (b.is === 'code') t = b.text + (b.ref ? `\n(${refText(b.ref)})` : '');
    else if (b.is === 'quote') t = `${b.inner ? toText(within(l, b.inner)) : `“${say(b.words)}”`}${many ? mark(b.ref) : b.ref ? `\n(${refText(b.ref)})` : ''}${b.says.length ? `\n${say(b.says)}` : ''}`;
    else if (b.is === 'pictures') t = [b.all.map((p) => `[${captionOf(p.thing) || 'picture'}]${many ? mark(p.ref) : p.ref?.url ? ` ${p.ref.url}` : ''}`).join('\n'), say(b.says)].filter(Boolean).join('\n');
    else if (b.is === 'card') t = [`${b.title}${b.url ? `\n${b.url}` : ''}`, say(b.says)].filter(Boolean).join('\n');
    else if (b.is === 'rule') t = '* * *';
    else t = `(${say(b.says)})`;
    // Points stand close together; everything else has air round it.
    if (out.length) out.push(b.is === 'point' && was === 'point' ? '\n' : '\n\n');
    out.push(t); was = b.is;
  }
  if (many) out.push('\n\n', 'Sources', ...l.sources.map((s) => `\n${s.n}. ${sourceText(s)}`));
  return out.join('');
}
export const captionOf = (t: Thing): string => [t.by, t.title !== t.by && t.title].filter(Boolean).join(', ');

// Markdown ------------------------------------------------------------------------------------------------------------

/** `file` says where a picture has been put, for its address in the text. */
export function toMd(l: Leaving, file: (t: Thing) => string = () => ''): string {
  const used = new Map<number, Source>(), mark = (r?: Ref): string => { if (!r) return ''; used.set(r.source.n, r.source); return `[^${r.source.n}]`; };
  const esc = signed;
  const say = (all: Said[]): string => markdown(all.map((r) => ({ ...r, href: r.href || r.ref?.url || undefined, after: mark(r.ref) }))).replace(/\n/g, '  \n'), fence = (s: string): string => '`'.repeat(Math.max(3, ...(s.match(/`{3,}/g) ?? []).map((t) => t.length + 1)));
  const out: string[] = l.title ? [`# ${esc(l.title)}`] : [];
  let was = '', wide: number[] = [];                  // how far in the words of each open point stand
  for (const b of l.blocks) {
    let t = '';
    if (b.is !== 'point' && !(b.is === 'words' && b.depth && wide.length)) wide = [];
    if (b.is === 'head') t = `${'#'.repeat(Math.min(6, b.level + (l.title ? 1 : 0)))} ${say(b.says).replace(/\s*\n\s*/g, ' ')}`;
    else if (b.is === 'words') t = ' '.repeat(wide.slice(0, b.depth).reduce((n, x) => n + x, 0)) + (b.moment ? `${b.moment.url ? `[${b.moment.text}](${address(b.moment.url)})` : b.moment.text} ` : '') + say(b.says).replace(/^(\s*)([#>+=|-]|\d+(?=[.)]))/, (_, a: string, c: string) => (/\d/.test(c) ? `${a}${c}\\` : `${a}\\${c}`));
    else if (b.is === 'point') { const sign = b.n ? `${b.n}. ` : '- ', deep = Math.min(b.depth, wide.length), from = wide.slice(0, deep).reduce((n, x) => n + x, 0); wide = [...wide.slice(0, deep), sign.length]; t = `${' '.repeat(from)}${sign}${b.box === undefined ? '' : b.box ? '[x] ' : '[ ] '}${say(b.says).replace(/\n/g, `\n${' '.repeat(from + sign.length)}`)}`; }
    else if (b.is === 'table') t = b.rows.map((r) => `| ${r.map((c) => say(c).replace(/\s*\n/g, ' ').replace(/\|/g, '\\|')).join(' | ')} |`).toSpliced(1, 0, `|${' --- |'.repeat(b.rows[0].length)}`).join('\n') + (b.ref ? mark(b.ref) : '');
    else if (b.is === 'code') t = `${fence(b.text)}${b.lang}\n${b.text}\n${fence(b.text)}${b.ref ? `\n\n${b.ref.url ? `[${esc(b.ref.source.title)}](${address(b.ref.url)})` : esc(sourceText(b.ref.source, b.ref.at))}` : ''}`;
    else if (b.is === 'quote') t = `${(b.inner ? toMd(within(l, b.inner), file).trimEnd() : say(b.words)).split('\n').map((x) => (x ? `> ${x}` : '>')).join('\n')}${mark(b.ref)}${b.says.length ? `\n\n${say(b.says)}` : ''}`;
    else if (b.is === 'pictures') t = [b.all.map((p) => { const at = file(p.thing) || webOf(p.thing.src); return `${at ? `![${esc(captionOf(p.thing))}](${address(at)})` : `*${esc(captionOf(p.thing) || 'a picture')}*`}${mark(p.ref)}`; }).join(' '), say(b.says)].filter(Boolean).join('\n\n');
    else if (b.is === 'card') { const at = b.url || file(b.thing); t = [`${at ? `[${esc(b.title)}](${address(at)})` : esc(b.title)}${b.ref && !b.url ? mark(b.ref) : ''}`, say(b.says)].filter(Boolean).join('\n\n'); }
    else if (b.is === 'rule') t = '---';
    else t = `> *beside:* ${say(b.says)}`;
    if (out.length) out.push(b.is === 'point' && was === 'point' ? '\n' : '\n\n');
    out.push(t); was = b.is;
  }
  if (used.size) out.push('\n\n', [...used.values()].sort((a, b) => a.n - b.n).map((s) => { const p = sourceParts(s); return `[^${s.n}]: ${[esc(p.by), p.title && `*${esc(p.title)}*`, esc(p.more), p.url && `<${p.url}>`].filter(Boolean).join(', ')}${p.seen ? ` (${p.seen})` : ''}`; }).join('\n'));
  return `${out.join('')}\n`;
}

// for other apps, and a web page --------------------------------------------------------------------------------------

export const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const href = (u: string): string => escape(/^(https?|mailto):/i.test(u) ? u : '#');

export interface Write {
  /** The address of a picture: the picture itself written out, or where it was put. */
  src(p: { thing: Thing; pic: Picture | null }): string;
  /** How wide a page of the other app is, in pixels, for a row of pictures to fit. */
  wide: number;
  /** On a page of our own: words on their band of colour, notes on their pictures, notes beside in the margin. */
  page?: boolean;
  /** Where the file of a film was put, for it to play there by itself, without its sound; else it is a picture. */
  file?(t: Thing): string;
  /** These are words one read, not one's own: inside a quotation. */
  read?: boolean;
}
/** The words as HTML: only what every app understands, no looks of ours in it. */
export function toHtml(l: Leaving, w: Write): string {
  const many = counted(l), sup = (r?: Ref): string => { if (!r || !many) return ''; const n = `${r.source.n}${r.at ? `, ${escape(r.at)}` : ''}`; return `<sup>${w.page ? `<a href="#source-${r.source.n}">${n}</a>` : r.url ? `<a href="${href(r.url)}">${n}</a>` : n}</sup>`; };
  // What is known only by whose it is (a post) is named by that, and that leads to it.
  const cite = (r: Ref): string => { const p = sourceParts(r.source, r.at), url = r.url || p.url, name = p.title ? `<em>${escape(p.title)}</em>` : escape(p.by); return [p.title ? escape(p.by) : '', url && name ? `<a href="${href(url)}">${name}</a>` : name, escape(p.more)].filter(Boolean).join(', '); };
  const from = (r: Ref, n = true): string => (w.page ? `<p class="from">${on(cite(r), 'read')}${n ? sup(r) : ''}</p>` : `<p style="color:#595959">${cite(r)}${n ? sup(r) : ''}</p>`);
  const one = (r: Said): string => {
    let t = escape(r.text).replace(/\n/g, '<br>');
    if (r.c) t = `<code${w.page ? '' : ' style="font-family:Consolas,Menlo,monospace"'}>${t}</code>`;
    if (r.m) t = w.page ? `<mark>${t}</mark>` : `<mark style="background-color:#fff099">${t}</mark>`;
    if (r.s) t = `<s>${t}</s>`;
    if (r.i) t = `<em>${t}</em>`;
    if (r.b) t = `<strong>${t}</strong>`;
    if (r.z) t = `<span style="font-size:${Math.round(r.z * 100)}%">${t}</span>`;
    if (r.href) t = `<a href="${href(r.href)}">${t}</a>`; else if (r.ref?.url && !many) t = `<a href="${href(r.ref.url)}">${t}</a>`;
    return t + sup(r.ref);
  };
  const on = (html: string, whose = w.read ? 'read' : 'mine'): string => (w.page && html ? `<span class="${whose}">${html}</span>` : html), say = (all: Said[]): string => on(all.map(one).join(''));
  const mono = w.page ? '' : ' style="font-family:Consolas,Menlo,monospace"';
  const out: string[] = l.title ? [`<h1>${on(escape(l.title))}</h1>`] : [];
  const open: string[] = [];             // the lists that are open
  const shut = (to: number): void => { while (open.length > to) out.push(`</li></${open.pop()}>`); };
  /** A thing whose line is set in stands as far in as the points beside it: within the point it is under, where there is one. */
  const into = (deep: number): void => { shut(deep); while (open.length < deep) { open.push('ul'); out.push('<ul><li style="list-style:none">'); } };
  /** How wide a picture that stands alone is: as wide as it is in the page, and one that fills the words' width there fills it here. */
  const lone = (wide: number): string => (wide >= w.wide - 1 ? '100%' : `${wide.toFixed(0)}px`);
  /** What stands under a film: what it is called, where it is from, how long it is. */
  const under = (p: { thing: Thing; ref?: Ref }): string => { const t = p.thing, film = t.kind === 'film', long = film && t.secs ? clock(t.secs) : '', said = p.ref && (captionOf(t) || film) ? cite(p.ref) + sup(p.ref) : film ? escape(captionOf(t)) : ''; return said || long ? `<figcaption>${[said, long].filter(Boolean).join(' · ')}</figcaption>` : ''; };
  /** A film that plays is held to the part of its frame that is the picture: the black it was packed in stays outside its box. */
  const held = (at?: Part): string => { const to = (from: number, size: number): string => (size < 1 ? (from / (1 - size) * 100).toFixed(1) : '50'); return at ? `;object-position:${to(at.x, at.w)}% ${to(at.y, at.h)}%` : ''; };
  for (const b of l.blocks) {
    if (b.is === 'point') {
      const want = b.depth + 1, kind = b.n ? 'ol' : 'ul';
      if (open.length >= want) { shut(want); if (open.at(-1) === kind) out.push('</li>'); else shut(want - 1); }
      while (open.length < want) { open.push(open.length === want - 1 ? kind : 'ul'); out.push(`<${open.at(-1)}${b.n && b.n > 1 && open.length === want ? ` start="${b.n}"` : ''}>`); if (open.length < want) out.push('<li style="list-style:none">'); }
      out.push(`<li${b.box === undefined ? '' : ' style="list-style:none"'}>${b.box === undefined ? '' : b.box ? '☑ ' : '☐ '}${say(b.says)}`);
      continue;
    }
    // Words under a point stand within it.
    if (b.is === 'words' && b.depth && open.length >= b.depth) { shut(b.depth); out.push(`<p>${say(b.says)}</p>`); continue; }
    into(((b.is === 'pictures' || b.is === 'card' || b.is === 'quote' || b.is === 'code' || b.is === 'table') && b.depth) || 0);
    if (b.is === 'head') { const n = Math.min(6, b.level + (l.title ? 1 : 0)); out.push(`<h${n}>${say(b.says)}</h${n}>`); }
    else if (b.is === 'words') out.push(`<p${b.depth ? ` style="margin-left:${b.depth * 2}em"` : ''}>${b.moment ? `${b.moment.url ? `<a href="${href(b.moment.url)}">${b.moment.text}</a>` : b.moment.text}&nbsp; ` : ''}${say(b.says)}</p>`);
    else if (b.is === 'table') out.push(`<table${w.page ? '' : ' style="border-collapse:collapse"'}>${b.rows.map((r, i) => `<tr>${r.map((c) => { const t = i ? 'td' : 'th'; return `<${t}${w.page ? '' : ' style="border:1px solid #bbb;padding:4px 8px;text-align:left"'}>${say(c)}</${t}>`; }).join('')}</tr>`).join('')}</table>${b.ref ? from(b.ref) : ''}`);
    else if (b.is === 'code') out.push(`<pre${mono}><code${b.lang ? ` class="language-${escape(b.lang)}"` : ''}${mono}>${escape(b.text)}</code></pre>${b.ref ? from(b.ref) : ''}`);
    else if (b.is === 'quote') out.push(`<blockquote>${b.inner ? ((inner: string, n: string): string => (!n ? inner : /<\/(p|li)>(<\/[uo]l>)*$/.test(inner) ? inner.replace(/<\/(p|li)>(<\/[uo]l>)*$/, (end) => n + end) : `${inner}<p>${n}</p>`))(toHtml(within(l, b.inner), { ...w, read: true }), sup(b.ref)) : `<p>${on(b.words.map(one).join(''), b.ref ? 'read' : 'mine')}${sup(b.ref)}</p>`}</blockquote>${b.ref ? from(b.ref, false) : ''}${b.says.length ? `<p>${say(b.says)}</p>` : ''}`);
    else if (b.is === 'pictures') {
      const sizes = row(b.all.map(({ thing: t, pic }) => shapeOf(t, pic)), w.wide, b.all.map((p) => p.wide)), own = b.all.some((p) => p.wide), only = b.all.length === 1 ? b.all[0] : undefined;
      out.push(`${w.page ? '<div class="row">' : '<p>'}${b.all.map((p, i) => {
        const src = w.src(p), film = w.page && p.thing.kind === 'film' ? w.file?.(p.thing) : '', alt = escape(captionOf(p.thing)), size = `width="${Math.round(sizes[i].w)}" height="${Math.round(sizes[i].h)}"`;
        const img = film ? `<video autoplay muted loop playsinline controls src="${escape(film)}"${src ? ` poster="${src}"` : ''} ${size} style="aspect-ratio:${Math.round(sizes[i].w)}/${Math.round(sizes[i].h)}${held(p.pic?.part)}"></video>` : src ? `<img src="${src}" alt="${alt}" ${size}>` : `<span>${alt || 'a picture'}</span>`;
        const link = !film && p.ref?.url && p.thing.kind === 'film' ? `<a href="${href(p.ref.url)}">${img}</a>` : img;
        return w.page ? `<figure style="${own ? `flex:0 0 ${(part(sizes[i].w, w.wide) * 100).toFixed(2)}%;padding-right:6px;box-sizing:border-box` : only ? `flex:0 1 ${lone(sizes[i].w)}` : `flex:${sizes[i].w.toFixed(0)} 1 0`}"><span class="pic">${link}${p.notes.map((n) => placed(n, p.pic?.part)).map((n) => `<span class="note" style="${n.x > .62 ? `right:${((1 - n.x) * 100).toFixed(1)}%;text-align:right` : `left:${(n.x * 100).toFixed(1)}%`};top:${(n.y * 100).toFixed(1)}%${n.size ? `;font-size:${(.9 * n.size).toFixed(2)}rem` : ''}"><span class="mine">${escape(n.words).replace(/\n/g, '<br>')}</span></span>`).join('')}</span>${under(p)}</figure>` : link + (only ? '' : sup(p.ref));
      }).join(w.page ? '' : ' ')}${w.page ? '</div>' : '</p>'}`);
      if (!w.page && only?.ref) out.push(from(only.ref));
      if (b.says.length) out.push(`<p>${say(b.says)}</p>`);
    } else if (b.is === 'card') {
      // As it stands in the page: its picture as a picture, or small beside its name, with where it is from; without one, its name over where it is from.
      const face = b.pic && (w.page || /^image\/(jpeg|png|gif)$/.test(b.pic.mime)) ? faced(b.thing, b.pic, w.wide) : null, to = (inner: string): string => (b.url ? `<a href="${href(b.url)}">${inner}</a>` : inner);
      const img = face ? to(`<img${face.large || !w.page ? '' : ` class="face${b.thing.kind === 'pdf' ? ' pdf' : ''}"`} src="${w.src({ thing: b.thing, pic: b.pic! })}" alt="${face.large ? escape(b.title) : ''}" width="${Math.round(face.w)}" height="${Math.round(face.h)}">`) : '';
      const from = b.from ? `<small>${on(to(escape(b.from)), 'read')}${sup(b.ref)}</small>` : sup(b.ref);
      if (w.page && !face) out.push(`<div class="card"><div><strong>${on(to(escape(b.title)), 'read')}</strong>${from}${b.about ? `<p>${on(escape(b.about), 'read')}</p>` : ''}</div></div>`);
      else if (face && w.page) out.push(face.large ? `<div class="row"><figure class="posted" style="flex:0 1 ${lone(face.w)}"><span class="pic">${img}</span><figcaption><strong>${on(escape(b.title), 'read')}</strong>${from}</figcaption></figure></div>` : `<div class="card">${img}<div><strong>${on(to(escape(b.title)), 'read')}</strong>${from}${b.about ? `<p>${on(escape(b.about), 'read')}</p>` : ''}</div></div>`);
      else out.push(`${face ? `<p>${img}</p>` : ''}<p>${to(escape(b.title))}${b.url ? '' : sup(b.ref)}${b.about ? `<br>${escape(b.about)}` : ''}</p>`);
      if (b.says.length) out.push(`<p>${say(b.says)}</p>`);
    }
    else if (b.is === 'rule') out.push('<hr>');
    else out.push(w.page ? `<aside>${say(b.says)}</aside>` : `<p><em>${say(b.says)}</em></p>`);
  }
  shut(0);
  if (many) out.push(`<h${l.title ? 2 : 3}>Sources</h${l.title ? 2 : 3}><ol${w.page ? ' class="sources"' : ''}>${l.sources.map((s) => { const p = sourceParts(s); return `<li id="source-${s.n}">${[escape(p.by), p.title && `<em>${escape(p.title)}</em>`, escape(p.more), p.url && `<a href="${href(p.url)}">${escape(p.url)}</a>`].filter(Boolean).join(', ')}${p.seen ? ` (${escape(p.seen)})` : ''}</li>`; }).join('')}</ol>`);
  return out.join('\n');
}
export const shapeOf = (t: Thing, pic: Picture | null): { w: number; h: number } => (pic?.w ? { w: pic.w, h: pic.h } : { w: t.w || 640, h: t.h || (t.kind === 'film' ? 360 : 480) });
/**
 * How large the pictures of a line are on a page this wide: as they stand in the app, side by side for as long as there
 * is room. After each comes a space and its number, `after` wide; a page of the web keeps them apart by itself.
 */
export function row(shapes: { w: number; h: number }[], wide: number, by: (number | undefined)[] = [], after = 0): { w: number; h: number }[] {
  const of = shapes.map((s) => s.w / s.h), alone = shapes.length === 1 ? Math.min(shapes[0].w, wide, TALL * of[0]) : 0;
  const all = by.some(Boolean) ? of.map((r, i) => { const w = Math.min(wide, by[i] ? px(by[i]!, wide) : alone || wide / 2); return { w, h: w / r }; }) : alone ? [{ w: alone, h: alone / of[0] }] : justify(of, wide, Math.min(230, wide / 2.4), GAP);
  for (const lane of lanes(all.map((s) => part(s.w, wide)))) { const k = after && lane.length > 1 ? Math.min(1, (wide - after * lane.length) / lane.reduce((n, i) => n + all[i].w, 0)) : 1; if (k < 1) for (const i of lane) all[i] = { w: all[i].w * k, h: all[i].h * k }; }
  return all.map((s) => (s.h > TALL ? { w: s.w * TALL / s.h, h: TALL } : s));
}
/** No picture stands taller than this, here (`widths` in ui/things.ts) or where it goes: about half a page of paper. */
const TALL = 460;
/** Under this many pixels across, a page's picture is a sign or a mark of its site rather than something to look at (`shows` in ui/things.ts). */
export const SMALL = 200;
/** How the picture of a page, a document or a file stands: one to look at, as a picture; else small beside its name. */
export function faced(t: Thing, pic: Picture, wide: number): { w: number; h: number; large: boolean } {
  if (t.kind === 'page' && Math.max(t.w, t.h) >= SMALL) return { ...row([{ w: t.w, h: t.h || t.w }], wide)[0], large: true };
  const of = (pic.w || 3) / (pic.h || 2), w = Math.min(84, 56 * of);
  return { w, h: w / of, large: false };
}
/**
 * Whether a picture has to be made ready before it leaves: a kind not every app reads, larger than anyone needs, or one
 * that is only seen (a film, the first page of a PDF, part of a picture). A page for a browser takes more kinds. A GIF may
 * be larger: made ready, it would stand still.
 */
export const needsFair = (t: Thing, web = false): boolean => t.kind !== 'picture' || !(web ? /^image\/(jpeg|png|gif|webp|avif|svg\+xml)$/ : /^image\/(jpeg|png|gif)$/).test(t.mime) || t.bytes > (t.mime === 'image/gif' ? 16 : 4) << 20;
/** A picture with these notes on it (as they are kept, signs and all), by a short name: the page and the app work out the same. */
export function fairKey(notes: Note[]): string {
  let a = 0x811c9dc5, b = 7;
  for (const c of JSON.stringify(notes)) { a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0; b = Math.imul(b ^ c.charCodeAt(0), 2654435761) >>> 0; }
  return notes.length ? `${a.toString(36)}${b.toString(36)}`.slice(0, 14) : '0';
}
export function dataUrl(p: Picture | null): string {
  if (!p) return '';
  let s = '';
  for (let i = 0; i < p.data.length; i += 0x8000) s += String.fromCharCode(...p.data.subarray(i, i + 0x8000));
  return `data:${p.mime};base64,${btoa(s)}`;
}
