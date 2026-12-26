// Outline from a terminal, from a script, or by an assistant: the questions any app can ask over the wire, and the same
// answers (answers.ts). They come from the Outline that is open. With none open, what is asked is read in its folder, and
// what is put waits until it opens.
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { Wire, wireDir, type Message, type Reply } from './wire.ts';

export const HELP = `outline                          opens it
outline --browser                in a browser instead

outline put buy milk             on today’s page; what comes in, with no words:  ls | outline put
outline find big wheel           what is found, each with its address
outline read Gears               a page, as Markdown
outline places                   every outline, the one written in last first
outline open Gears               shows it
outline change n:4e9k… words     says something else on a line; --done or --undone ticks it
outline back n:4e9k…             takes back what was put from here
outline follow changed           tells of each page as it changes; or “open”, of what is in sight
outline mcp                      for an assistant: it can ask and put the same things

A page is the name of an outline, a day (2026-12-26), “today”, “here” (where the pencil lies), an address of the web, or
one of the addresses that find and put print.

  --to Gears       where to put it; an outline there is none of yet is made
  --file a.png     a picture, a film, any file: a copy of it is kept
  --url https://…  a page, a film, a picture on the web
  --title, --by    what it is called, and whose it is
  --outline        all of it is an outline of its own, called --to or by its first heading
  --id 7           put once, however often it is sent; changed, when it is sent with a later --when
  --as desk        open it on the whole desk; or as a card, over the other apps
  --most 20        so many are found at most
  --json           the answer as a program wants it
`;
const OPTIONS = { to: { type: 'string' }, file: { type: 'string' }, url: { type: 'string' }, title: { type: 'string' }, by: { type: 'string' }, id: { type: 'string' }, when: { type: 'string' }, as: { type: 'string' }, most: { type: 'string' }, outline: { type: 'boolean' }, done: { type: 'boolean' }, undone: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } as const satisfies ParseArgsOptionsConfig;
type Options = Partial<Record<keyof typeof OPTIONS, string | boolean>>;

/** What each command asks. */
const ASKS: Record<string, (words: string, o: Options) => Message> = {
  put: (text, o) => ({ do: 'put', text, to: o.to, file: o.file && resolve(String(o.file)), url: o.url, title: o.title, by: o.by, id: o.id, when: o.when, as: o.outline ? 'outline' : undefined }),
  find: (q, o) => ({ do: 'find', q, most: o.most && Number(o.most) }),
  read: (at, o) => ({ do: 'read', at: at || 'today', as: o.json ? o.as ?? 'lines' : 'md' }),
  places: () => ({ do: 'places' }),
  open: (at, o) => ({ do: 'open', at: at || 'today', as: o.as }),
  change: (words, o) => { const [at, ...text] = words.split(' '); return { do: 'change', at, text: text.join(' ') || undefined, done: o.done ? true : o.undone ? false : undefined }; },
  back: (at) => ({ do: 'take back', at }),
};
/** The answer for a person, a line for each thing: its address, where it is, what it says. */
const row = (...all: unknown[]): string => all.map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).join('\t');
const SAYS: Record<string, (r: Reply & Record<string, any>) => string> = {
  put: (r) => row(r.at, r.name),
  find: (r) => r.hits.map((h: Record<string, unknown>) => row(h.at, h.name ?? h.kind, h.title ?? h.text ?? h.name)).join('\n'),
  read: (r) => r.md.trimEnd(),
  places: (r) => r.places.map((p: Record<string, unknown>) => row(p.at, p.name)).join('\n'),
  open: () => '',
  change: (r) => row(r.at, r.done ? '✓' : '', r.text),
  back: () => '',
};

/** Who asks: a person in a terminal, or an assistant, by the name it gives itself. */
interface Who { app: string; name: string }
const TERMINAL: Who = { app: 'terminal', name: 'Terminal' };
/** Answered by the Outline that is open; read in its folder when there is none; or it waits there until one opens. */
export async function ask(m: Message, who: Who = TERMINAL, dir = wireDir()): Promise<Reply> {
  const wire = new Wire({ ...who, takes: [] }, () => {}, dir), said = JSON.parse(JSON.stringify(m)) as Message;
  try {
    return await wire.ask('outline', said, 60_000);
  } catch (e) {
    if (!(e instanceof Error) || !/is not running$/.test(e.message)) throw e;
    if (!['find', 'read', 'places'].includes(m.do)) {
      if (!wire.known().some((c) => c.app === 'outline')) throw new Error('Outline was never open on this computer. Open it once: then it takes what is sent.');
      return await wire.send('outline', said, m.do === 'open');
    }
    const [{ Answers }, { findHome, Settings }, { Outline }] = await Promise.all([import('./answers.ts'), import('./home.ts'), import('./outline.ts')]), settings = new Settings(), o = new Outline(findHome(settings.now), settings, '', true);
    try { return JSON.parse(JSON.stringify(await new Answers(o).answer(said, who))) as Reply; } finally { o.close(); }
  } finally { wire.close(); }
}
/** What to say of an answer that has to wait. */
const waits = (m: Message, r: Reply): string => (m.do !== 'open' ? 'Outline is closed. It has this as soon as it opens.' : r.at ? 'Outline has no window open. The next one shows this.' : 'Outline is opening.');

/** One command. What the program ends with: 0 when it went well. */
export async function terminal(what: string, args: string[], out: (text: string) => void = (t) => { process.stdout.write(`${t}\n`); }, wrong: (text: string) => void = (t) => { process.stderr.write(`${t}\n`); }): Promise<number> {
  try {
    if (what === 'mcp') { await assistant(out); return 0; }
    const { values: o, positionals } = parseArgs({ args, options: OPTIONS, allowPositionals: true }), make = Object.hasOwn(ASKS, what) ? ASKS[what] : undefined;
    let words = positionals.join(' ');
    if (what === 'help' || o.help) { out(HELP.trimEnd()); return 0; }
    if (what === 'follow') return await follow(words || 'changed', out);
    if (!make) { wrong(`Outline does not know how to “${what}”.\n\n${HELP.trimEnd()}`); return 1; }
    if (what === 'put' && !words && !o.file && !o.url && !process.stdin.isTTY) for await (const part of process.stdin.setEncoding('utf8')) words += part;
    const m = make(words, o), r = await ask(m), text = o.json ? JSON.stringify(r) : r.waiting ? '' : SAYS[what](r);
    if (text) out(text);
    if (r.waiting && !o.json) wrong(waits(m, r));
    return 0;
  } catch (e) { wrong(e instanceof Error ? e.message : String(e)); return 1; }
}
/** Each thing Outline says of itself, on a line of its own, until it is stopped; also when Outline is closed and opened again. */
async function follow(what: string, out: (text: string) => void): Promise<number> {
  if (!['changed', 'open'].includes(what)) throw new Error('One can follow “changed” or “open”.');
  const wire = new Wire({ app: `terminal-${process.pid}`, name: 'Terminal', takes: [] }, () => {});
  wire.follow('outline', what, (v) => out(JSON.stringify(v)));
  for (;;) { await wire.call('outline').catch(() => false); await new Promise((r) => setTimeout(r, 1000)); }
}

// an assistant ------------------------------------------------------------------------------------------------------------

const words = (description: string): object => ({ type: 'string', description }), AT = 'the name of an outline, a day (2026-12-26), “today”, “here” (the page the person is writing on), an address on the web that something was kept from, or an address from another answer (l:…, n:…, t:…)';
const TOOLS: { name: string; title: string; description: string; inputSchema: object; annotations?: object; asks: (a: Record<string, any>) => Message }[] = [
  { name: 'find', title: 'Find in Outline', description: 'Finds lines, outlines, pictures, films, pages and passages the person has kept, by words, a colour, or a time (“last march”). Each comes with its address.', inputSchema: { type: 'object', properties: { q: words('what to look for'), most: { type: 'integer', description: 'at most so many (60)' } }, required: ['q'] }, annotations: { readOnlyHint: true, openWorldHint: false }, asks: (a) => ({ do: 'find', q: a.q, most: a.most }) },
  { name: 'read', title: 'Read a page of Outline', description: 'Reads an outline, a day, one line with what is under it, or a thing with what is said about it and where it stands. As Markdown, or as lines, each with its address, to change them: what a line says is its “md”, or its “text” when it has none.', inputSchema: { type: 'object', properties: { at: words(AT), as: { type: 'string', enum: ['md', 'lines', 'things'], description: 'Markdown (when nothing is said), lines with their addresses, or the pictures, films and pages in it' } }, required: ['at'] }, annotations: { readOnlyHint: true, openWorldHint: false }, asks: (a) => ({ do: 'read', at: a.at, as: a.as ?? 'md' }) },
  { name: 'places', title: 'The outlines there are', description: 'Every outline the person has, the one written in last first, each with its headings.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, openWorldHint: false }, asks: () => ({ do: 'places' }) },
  { name: 'put', title: 'Put into Outline', description: 'Puts text, a file or an address on a page of the person’s, at its end or under a line of it. Nothing that is there is changed.', inputSchema: { type: 'object', properties: { text: words('Markdown: points, to-dos, headings, tables; [[a name]] leads to that outline'), to: words(`where: ${AT}; without it, today. An outline there is none of yet is made`), url: words('a page, a picture or a film on the web, to be kept there'), file: words('the full path of a file, of which a copy is kept'), title: words('what the file or the page is called'), outline: { type: 'boolean', description: 'all of it is a new outline, called “to”' } } }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, asks: (a) => ({ do: 'put', md: a.text, to: a.to, url: a.url, file: a.file, title: a.title, as: a.outline ? 'outline' : undefined }) },
  { name: 'change', title: 'Change a line of Outline', description: 'Says something else on one line, or ticks it. What it said before stays in its past.', inputSchema: { type: 'object', properties: { at: words('the address of the line, n:…'), text: words('what it says now, as Markdown'), done: { type: 'boolean', description: 'ticked, or not' } }, required: ['at'] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, asks: (a) => ({ do: 'change', at: a.at, text: a.text, done: a.done }) },
  { name: 'open', title: 'Show a page of Outline', description: 'Shows the person a page in Outline’s own window.', inputSchema: { type: 'object', properties: { at: words(AT), as: { type: 'string', enum: ['desk', 'card'], description: 'large, or as a card over the other apps' } }, required: ['at'] }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, asks: (a) => ({ do: 'open', at: a.at, as: a.as }) },
];
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
/** The Model Context Protocol, over what comes in and goes out: a message on each line. */
async function assistant(out: (text: string) => void): Promise<void> {
  let who: Who = { app: 'assistant', name: 'Assistant' };
  const running = new Set<Promise<void>>(), say = (id: unknown, r: object): void => out(JSON.stringify({ jsonrpc: '2.0', id, ...r }));
  const answer = async ({ id, method, params = {} }: { id?: unknown; method?: unknown; params?: Record<string, any> }): Promise<void> => {
    if (id === undefined || id === null || typeof method !== 'string') return;
    if (method === 'initialize') {
      const name = String(params.clientInfo?.title ?? params.clientInfo?.name ?? '').slice(0, 60);
      if (name) who = { app: String(params.clientInfo?.name ?? name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 30) || 'assistant', name };
      return say(id, { result: { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'outline', title: 'Outline', version: '1.0.0' }, instructions: 'Outline is where this person writes and collects: a page for each day, outlines that stand in each other, and the pictures, films, pages and passages on them. Read before writing, and put things where they belong rather than in one place.' } });
    }
    if (method === 'ping') return say(id, { result: {} });
    if (method === 'tools/list') return say(id, { result: { tools: TOOLS.map(({ asks: _, ...t }) => t) } });
    if (method !== 'tools/call') return say(id, { error: { code: -32601, message: `there is no ${method}` } });
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return say(id, { error: { code: -32602, message: `there is no tool ${params.name}` } });
    try {
      const m = tool.asks(params.arguments ?? {}), { n: _, ...r } = await ask(m, who), text = r.waiting ? waits(m, r) : typeof r.md === 'string' ? `${r.at}\n\n${r.md}` : JSON.stringify(r);
      say(id, { result: { content: [{ type: 'text', text }] } });
    } catch (e) { say(id, { result: { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true } }); }
  };
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let m: object;
    try { m = JSON.parse(line) as object; } catch { say(null, { error: { code: -32700, message: 'not JSON' } }); continue; }
    const now = answer(m).finally(() => running.delete(now));
    running.add(now);
  }
  await Promise.all(running);
}
