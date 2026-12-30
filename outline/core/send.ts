// What leaves, by whatever door: the clipboard, a drag into another app, a file. The page says which lines; they are
// written here, where the pictures are.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { partOf } from './bars.ts';
import { dateOf, dayName, newId } from './bits.ts';
import { toDocx, toRtf, zip, type File } from './docx.ts';
import { fileName, sizeOf, sniff } from './files.ts';
import { leaves } from './item.ts';
import { notesOn, noteWords } from './life.ts';
import type { Thing } from './model.ts';
import type { Outline } from './outline.ts';
import { forEver } from './moving.ts';
import { captionOf, dataUrl, escape, fairKey, leaving, needsFair, toHtml, toMd, toText, type Knows, type Leaf, type Leaving, type Note, type Picture } from './out.ts';
import { plain } from './words.ts';

/** `clip`: as other apps take it from a clipboard or a drag. The others are files. */
export type As = 'clip' | 'html' | 'docx' | 'rtf' | 'md' | 'txt';
export interface Sending {
  as: As;
  /** A whole page, or these lines. */
  page?: string; lines?: Leaf[];
  title?: string; beside?: boolean;
  /** No more than this in pictures, for a drag that has to begin at once. */
  most?: number;
  /** It is to be printed: films are pictures in it. */
  print?: boolean;
  /** How it looks, for a page that is to look the same elsewhere: its colours and its typefaces. */
  look?: { css: string; faces: string };
}
const ALL = 28 << 20;    // no more than this goes into one clipboard; beyond it, the small pictures

export class Sender {
  private o: Outline; private dist: string;
  private held = new Map<string, { name: string; mime: string; data: Buffer }>();
  constructor(o: Outline, dist: string) {
    this.o = o; this.dist = dist;
    // Pictures made for leaving are kept a few days, on this computer only.
    try { for (const f of readdirSync(this.fairs)) if (Date.now() - statSync(join(this.fairs, f)).mtimeMs > 3 * 86_400_000) unlinkSync(join(this.fairs, f)); } catch { /* none yet */ }
  }
  private get fairs(): string { return join(this.o.settings.dir, 'fair'); }

  // what it says ------------------------------------------------------------------------------------------------------

  name(to: string): string {
    const id = to.slice(2), m = this.o.store, t = m.things.get(id);
    if (to[0] === 'd') return dayName(id);
    if (to[0] === 'l') return m.libraries.get(id)?.name ?? '';
    if (to[0] === 'n') return plain(m.line(id)?.words ?? '', (x) => (x[0] === 'n' ? '' : this.name(x)));
    if (this.o.isShut(id)) return this.o.name(to);
    return t ? t.title || t.words || t.site || t.kind : '';
  }

  private knows(as: As, most = ALL): Knows {
    let left = Math.min(ALL, most);
    const m = this.o.store, raw = (t: Thing, line: string): Note[] => notesOn(m, t.id, line).shown.map(({ line: l }) => ({ x: l.at!.x!, y: l.at!.y ?? 0, words: noteWords(m, l), ...(l.size === 1 ? {} : { size: l.size }) })), notes = (t: Thing, line: string): Note[] => raw(t, line).map((n) => ({ ...n, words: plain(n.words, (x) => this.name(x)) }));
    return {
      // What is locked in the hub stays behind.
      thing: (id) => (this.o.isShut(id) ? undefined : m.things.get(id)), name: (to) => this.name(to), notes,
      picture: (t, line) => {
        const own = this.o.taker.path(t), said = as === 'html' ? [] : raw(t, line), tries = [
          ...(said.length ? [this.fair(t.id, fairKey(said))] : []),
          ...(!needsFair(t, as === 'html') && own ? [own] : []), this.fair(t.id, fairKey([])), join(this.o.taker.small, t.id),
        ];
        for (const at of tries) {
          if (!existsSync(at)) continue;
          const size = statSync(at).size;
          if (size > left && at !== tries.at(-1)) continue;
          left -= size;
          const kept = readFileSync(at), { mime } = sniff(kept), data = forEver(kept, mime) ?? kept, px = sizeOf(data);
          const part = existsSync(`${at}.part`) ? partOf(readFileSync(`${at}.part`, 'utf8')) : undefined;
          return { mime, data, w: px?.w ?? t.w, h: px?.h ?? t.h, ...(part ? { part } : {}) } satisfies Picture;
        }
        return null;
      },
    };
  }
  private fair(id: string, key: string): string { return join(this.fairs, `${id}-${key}.jpg`); }
  /** A picture made ready to leave: in a form every app reads, no larger than a page shows, with what is written on it. */
  keepFair(id: string, key: string, data: Buffer, part = ''): void {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !/^[a-z0-9]{1,16}$/.test(key) || !data.length) throw new Error('not a picture');
    mkdirSync(this.fairs, { recursive: true, mode: 0o700 });
    const at = this.fair(id, key);
    writeFileSync(at, data);
    // Of a film whose black bars were cut off: which part of its frame this is, for what is written on it.
    if (partOf(part)) writeFileSync(`${at}.part`, part); else rmSync(`${at}.part`, { force: true });
  }

  // as what ----------------------------------------------------------------------------------------------------------

  private leaving(s: Sending): Leaving { const lib = s.page && s.page[0] !== 't' ? this.name(s.page) : ''; return leaving(this.knows(s.as, s.most), s.lines ?? leaves(this.o.store, s.page ?? ''), { title: s.title ?? lib, beside: s.beside, of: s.page?.[0] === 't' ? s.page.slice(2) : '' }); }

  clip(s: Sending): { html: string; text: string; rtf: string } {
    const l = this.leaving(s);
    return { html: toHtml(l, { src: (p) => dataUrl(p.pic), wide: 600 }), text: toText(l), rtf: toRtf(l) };
  }

  /** A file, held for a moment under an address of its own, for the page to save or to drag out. */
  file(s: Sending): { url: string; name: string; mime: string } {
    const l = this.leaving(s), called = fileName(s.title || (s.page?.[0] === 'd' ? dateOf(s.page.slice(2)).toDateString() : l.title) || firstWords(l) || 'Outline'), id = newId();
    let name = `${called}.${s.as}`, mime = TYPES[s.as], data: Buffer;
    if (s.as === 'docx') data = toDocx(l, { letter: /-(US|CA|MX|PH)\b/.test(Intl.DateTimeFormat().resolvedOptions().locale) });
    else if (s.as === 'html') data = Buffer.from(this.whole(l, s));
    else if (s.as === 'txt') data = Buffer.from(toText(l));
    else if (s.as === 'rtf') data = Buffer.from(toRtf(l), 'latin1');
    else {
      const files: File[] = [], of = new Map<string, string>(), pics = new Map(l.blocks.flatMap((b) => (b.is === 'pictures' ? b.all.map((p) => [p.thing.id, p] as const) : [])));
      const text = toMd(l, (t) => {
        const p = pics.get(t.id)?.pic, had = of.get(t.id);
        if (had || !p) return had ?? '';
        const at = `${called}/${String(files.length + 1).padStart(2, '0')} ${fileName(captionOf(t) || t.site || t.kind, 50)}.${p.mime.split('/')[1].replace('jpeg', 'jpg')}`;
        files.push({ name: at, data: Buffer.from(p.data) });
        of.set(t.id, at);
        return at;
      });
      // A text with pictures leaves as both, in one.
      if (files.length) { data = zip([{ name: `${called}.md`, data: text }, ...files]); name = `${called}.zip`; mime = 'application/zip'; } else data = Buffer.from(text);
    }
    this.held.set(id, { name, mime, data });
    for (const old of [...this.held.keys()].slice(0, -6)) this.held.delete(old);
    return { url: `/out/${id}/${encodeURIComponent(name)}`, name, mime };
  }
  held_(id: string): Response | null {
    const f = this.held.get(id);
    return f ? new Response(new Uint8Array(f.data), { headers: { 'content-type': f.mime, 'content-length': String(f.data.length), 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name).replace(/'/g, '%27')}`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; font-src data:" } }) : null;
  }

  /** One file that is a page anywhere, and looks as it does here: its letters and pictures are in it, and as many of its films as there is room for. */
  private whole(l: Leaving, { look, print, most = ALL }: Sending): string {
    let left = print ? 0 : Math.min(ALL, most) - l.blocks.reduce((n, b) => n + (b.is === 'pictures' ? b.all.reduce((m, p) => m + (p.pic?.data.length ?? 0), 0) : 0), 0);
    const film = (t: Thing): string => { const at = /^video\/(mp4|webm)$/.test(t.mime) ? this.o.taker.path(t) : null, size = at && existsSync(at) ? statSync(at).size : 0; if (!at || !size || size > left) return ''; left -= size; return `data:${t.mime};base64,${readFileSync(at).toString('base64')}`; };
    const faces = (look?.faces ?? '').slice(0, 20_000).replace(/url\((["']?)\/fonts\/([a-z0-9-]+\.woff2)\1\)/g, (_, _q, f: string) => { const at = resolve(this.dist, 'fonts', f); return existsSync(at) ? `url(data:font/woff2;base64,${readFileSync(at).toString('base64')})` : 'none'; });
    const css = `${faces}\n:root{${look?.css ?? ''}}\n${LOOK}`.replace(/<\/style/gi, '');
    return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(l.title || firstWords(l))}</title><style>${css}</style></head>\n<body><main>\n${toHtml(l, { src: (p) => dataUrl(p.pic), wide: print ? PAPER : 760, page: true, file: film })}\n</main></body></html>\n`;
  }

  /** What the window asks of it. */
  async answer(path: string, req: Request, url: URL): Promise<Response | null> {
    if (path === '/api/out' && req.method === 'POST') { const s = await req.json() as Sending; return Response.json(s.as === 'clip' ? this.clip(s) : this.file(s), { headers: { 'cache-control': 'no-store' } }); }
    if (path === '/fair' && req.method === 'POST') { this.keepFair(url.searchParams.get('id') ?? '', url.searchParams.get('k') ?? '', Buffer.from(await req.arrayBuffer()), url.searchParams.get('at') ?? ''); return Response.json({}); }
    return path.startsWith('/out/') ? this.held_(path.split('/')[2]) : null;
  }
}
/** How wide the words stand on a sheet of paper, in pixels: the narrower of the two sheets there are, less its margins. */
const PAPER = 650;
/** How a page is made a PDF by the app: its colour to every edge of the sheet (the margins are the page's own, see LOOK), with its headings as the PDF's outline. */
export const PRINT = { printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true, generateDocumentOutline: true };
const firstWords = (l: Leaving): string => { for (const b of l.blocks) { const t = 'says' in b && b.says.length ? b.says.map((s) => s.text).join('') : b.is === 'quote' ? b.words.map((s) => s.text).join('') : ''; if (t.trim()) return t.trim().split(/\s+/).slice(0, 7).join(' '); } return ''; };
const TYPES = { html: 'text/html; charset=utf-8', md: 'text/markdown; charset=utf-8', txt: 'text/plain; charset=utf-8', rtf: 'application/rtf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', clip: '' };
const LOOK = `*{box-sizing:border-box}html{background:var(--paper,#fff);color:var(--ink,#1c1a17);-webkit-text-size-adjust:none}body{margin:0;font:400 17px/1.55 var(--own,system-ui,sans-serif)}
main{max-width:47rem;margin:0 auto;padding:11vh 5vw 22vh}h1,h2,h3,h4{line-height:1.2;letter-spacing:-.015em;font-weight:600;margin:2em 0 .5em}h1{font-size:2.05rem;margin:0 0 1.4em}h2{font-size:1.45rem}h3{font-size:1.18rem}h4{font-size:1rem}
p,ul,ol,pre,blockquote,.row{margin:0 0 .95em}ul,ol{padding-left:1.4em}li{margin:.25em 0}li>ul{margin:.25em 0}a{color:inherit;text-decoration-color:color-mix(in srgb,currentColor 40%,transparent);text-underline-offset:.18em}hr{border:0;border-top:1px solid var(--line,#ddd);margin:2.4em 0}
.mine,.read{-webkit-box-decoration-break:clone;box-decoration-break:clone}.mine{background:var(--mine);color:var(--mine-ink)}.read{background:var(--read);color:var(--read-ink)}
blockquote{margin-inline:0;font:400 1.1rem/1.5 var(--theirs,Georgia,serif);padding-left:15px;border-left:2px solid color-mix(in srgb,currentColor 38%,transparent)}blockquote+.from{padding-left:17px}blockquote p{margin:0}blockquote p+p,blockquote :is(table,ul,ol,pre)+p{margin-top:.6em}blockquote :is(table,ul,ol,pre){margin:.6em 0}blockquote table{font-size:.95rem}.from,figcaption{font-size:.84rem;color:var(--muted,#6b665f)}blockquote+.from{margin-top:-.65em}
pre{font:.86rem/1.5 ui-monospace,Menlo,Consolas,monospace;text-box:trim-both text;background:color-mix(in srgb,var(--ink,#000) 5%,transparent);width:fit-content;max-width:100%;overflow:auto hidden}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em}mark{background:var(--marked,#fff099);color:var(--marked-ink,#1c1a17)}
.row{display:flex;gap:6px}figure{margin:0;min-width:0}.posted figcaption{padding-top:6px}.posted strong,.card strong{display:block;font-weight:500;font-size:1rem;line-height:1.35;color:var(--ink,#1c1a17)}.posted small,.card small{display:block;font-size:.84rem;color:var(--muted,#6b665f);overflow-wrap:anywhere}
.card{display:flex;align-items:center;gap:12px;margin:0 0 .95em}.card>div{min-width:0}.card .face{display:block;flex:none;width:84px;height:56px;object-fit:cover;border-radius:3px}.card .face.pdf{width:44px}.card a{text-decoration:none}.card small a{text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 40%,transparent)}.card sup a,.posted sup a{text-decoration:none}:is(ul,ol) ul{list-style-type:disc}.card p{margin:.15em 0 0;font-size:.88rem;line-height:1.4;color:var(--muted,#6b665f)}li>:is(.row,.card,blockquote,pre,table):first-child{margin-top:.5em}.pic{display:block;position:relative}.pic img,.pic video{display:block;width:100%;height:auto;border-radius:3px}.pic video{object-fit:cover}figcaption{padding-top:4px}.note{position:absolute;font-size:.9rem;line-height:1.35;max-width:60%}.note .mine{background:var(--mine,var(--paper,#fff));color:var(--mine-ink,var(--ink,#1c1a17))}
aside{float:right;clear:right;width:14rem;margin:0 -16rem 1em 0;font-size:.9rem;color:var(--muted,#6b665f)}@media(max-width:80rem){aside{float:none;width:auto;margin:0 0 .95em 1.6em}}table{border-collapse:collapse;margin:0 0 1.1em}td,th{border:1px solid var(--line,#ddd);padding:.3em .6em;text-align:left;vertical-align:top}th{font-weight:600}h5,h6{font-size:.95rem;font-weight:600;margin:1.6em 0 .4em}sup{line-height:0;font-size:.7em}sup a{text-decoration:none}.sources{font-size:.92rem}.sources a{overflow-wrap:anywhere}
figure,.card,pre,tr,blockquote p,p,.sources li{break-inside:avoid}h1,h2,h3,h4,h5,h6{break-after:avoid;break-inside:avoid}.from,figcaption{break-before:avoid}
@page{margin:0}@media print{html{-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:none;padding:17mm 19mm;-webkit-box-decoration-break:clone;box-decoration-break:clone}}`;
