// Where it is kept, shown: the folder, who else writes there and when they last did, and the clouds of this computer that
// it could be in. Nothing here has to be set up for Outline to work: it is for whoever wants it on another computer too.
import { ago } from '../core/bits.ts';
import type { LetIn } from '../core/browsers.ts';
import type { Kept } from '../core/where.ts';
import { h, ink } from './draw.ts';
import { mem } from './memory.ts';
import { shell } from './shell.ts';

interface Would { dir: string; home: string; there: boolean; cloud: string; error?: string }
export class Where {
  readonly el = h('div.where-kept');
  private now: Kept | null = null;
  private would: Would | null = null;
  private wrong = '';
  private moving: { done: number; of: number } | null = null;
  private beat = 0;
  private hubAt = h('input', { type: 'text', placeholder: 'its folder: ~/…', spellcheck: false, 'aria-label': 'The hub’s folder', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && this.hubAt.value.trim()) { e.preventDefault(); void this.hub(this.hubAt.value.trim()); } } });
  private let: LetIn = { all: [], browsers: [], failed: '', said: '' };
  /** The extension someone is about to let in: what it can do is said first. */
  private asked: { id: string; name: string } | null = null;
  private folderError = '';
  private idError = '';
  private letAt = h('input', { type: 'text', placeholder: 'Paste extension ID', spellcheck: false, 'aria-label': 'The id of an extension', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && this.letAt.value.trim()) { e.preventDefault(); void this.lets(this.letAt.value.trim()); } } });
  private asks = h('input', { type: 'text', placeholder: 'another folder: ~/…', spellcheck: false, 'aria-label': 'Another folder', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && this.asks.value.trim()) { e.preventDefault(); void this.look(this.asks.value); } } });

  constructor() {
    mem.onSaid((said) => { if (said.moving) { this.moving = said.moving as { done: number; of: number }; this.draw(); } if (typeof said.trouble === 'string') void this.ask(); });
  }
  /** Seen: it is asked again every few seconds, so that a change on another computer is seen to come. */
  show(on: boolean): void {
    clearInterval(this.beat);
    if (!on) { this.would = this.asked = null; this.wrong = this.folderError = this.idError = ''; return; }
    void this.ask();
    this.beat = window.setInterval(() => { if (this.el.offsetParent && !document.hidden) void this.ask(); }, 3000);
  }
  private async ask(): Promise<void> {
    if (!this.el.isConnected) return;
    const [now, all] = await Promise.all([fetch('/api/where').then((r) => r.json() as Promise<Kept>).catch(() => null), fetch('/api/extensions').then((r) => (r.ok ? r.json() as Promise<LetIn> : null)).catch(() => null)]);
    if (all) this.let = all;
    if (now) { this.now = now; this.draw(); }
  }
  private async post(to: string, go = false): Promise<Would> { return (await fetch('/api/where', { method: 'POST', body: JSON.stringify({ to, go }) })).json() as Promise<Would>; }
  private async turn(on: boolean): Promise<void> { this.now = await fetch('/api/pages', { method: 'POST', body: JSON.stringify({ on }) }).then((r) => r.json() as Promise<Kept>); this.draw(); }
  /** The hub's folder: another one, 'none', or '' for where it usually is. */
  private async hub(to: string): Promise<void> { const got = await fetch('/api/hub', { method: 'POST', body: JSON.stringify({ to }) }).then((r) => r.json() as Promise<Kept & { error?: string }>); this.wrong = got.error ?? ''; if (!got.error) { this.now = got; this.hubAt.value = ''; this.hubAt.blur(); } this.draw(); }
  /** The many notes that were taken away in the hub: here too, or there once more. */
  private async settle(away: boolean): Promise<void> { this.now = await fetch('/api/notes', { method: 'POST', body: JSON.stringify({ away }) }).then((r) => r.json() as Promise<Kept>); this.draw(); }
  /** What the first Outline has kept to itself is wanted here. */
  private async brings(): Promise<void> { const got = await fetch('/api/first', { method: 'POST' }).then((r) => r.json() as Promise<Kept & { error?: string }>); this.wrong = got.error ?? ''; if (!got.error) this.now = got; this.draw(); }
  /** Whether the outlines here and the hub's are the same ones. */
  private async shares(on: boolean): Promise<void> { await fetch('/api/own', { method: 'POST', body: JSON.stringify({ shares: on }) }); await this.ask(); }
  private async prepare(path: string): Promise<void> {
    const got = await fetch('/api/browser-folder', { method: 'POST', body: JSON.stringify({ path }) }).then((r) => r.json() as Promise<Kept & { error?: string }>);
    this.folderError = got.error ?? '';
    if (!got.error) this.now = got;
    this.draw();
  }
  /** An extension of a browser is let in, or not any more. Without `on` it is only asked whether that is one. */
  private async lets(id: string, on?: boolean): Promise<void> {
    const got = await fetch('/api/extensions', { method: 'POST', body: JSON.stringify({ id, on }) }).then((r) => r.json() as Promise<LetIn & { error?: string; is?: string }>);
    this.idError = got.error ?? ''; this.asked = !got.error && got.is ? { id: got.is, name: '' } : null;
    if (!got.error) { this.letAt.value = ''; this.letAt.blur(); if (!got.is) this.let = got; }
    this.draw();
  }
  private async look(to: string): Promise<void> { const w = await this.post(to); this.wrong = w.error ?? ''; this.would = w.error ? null : w; this.draw(); }
  private async go(to: string): Promise<void> { this.moving = { done: 0, of: 0 }; this.draw(); const w = await this.post(to, true); if (w.error) { this.wrong = w.error; this.moving = null; this.would = null; this.draw(); } }

  private draw(): void {
    const n = this.now, writes = [this.asks, this.hubAt, this.letAt].find((x) => x === document.activeElement);
    if (!n) return;
    const at = (t: number): string => { const m = Math.floor((n.now - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 600 ? `${Math.round(m / 60)} h ago` : ago(t); };
    const say = (words: string, cls = 'quiet'): HTMLElement => h('p', { class: cls || undefined }, ink(words)), wrong = (words: string | undefined): HTMLElement | null => (words ? say(words, 'wrong') : null), press = (words: string, go: () => void, title?: string): HTMLElement => h('button', { title, onclick: go }, ink(words));
    /** One who writes here, and when it last did; `on`: it is there now. */
    const row = (name: string, when: string, on: boolean, ...more: (HTMLElement | null)[]): HTMLElement => h('div', null, h('i', { class: on ? 'on' : undefined }), ink(name), h('small', null, ink(when)), more);
    /** A part of it: its name, what can be done there, and what there is to say of it. */
    const part = (name: string, acts: (HTMLElement | null)[], ...rest: (HTMLElement | null | (HTMLElement | null)[])[]): HTMLElement => h('section', null, h('header', null, h('h4', null, ink(name)), acts), rest.flat());
    const others = n.writers.filter((w) => !w.own), own = n.writers.find((w) => w.own), { all } = this.let, sends = n.sent.from.filter((s) => s.at).slice(0, 6);
    const web = mem.own.web ?? 'ask';
    const path = h('code.folder-path', null, ink(n.sent.path));
    const copy = press('Copy path', async () => {
      try { await navigator.clipboard.writeText(n.sent.path); copy.replaceChildren(ink('Copied')); }
      catch { window.getSelection()?.selectAllChildren(path); copy.replaceChildren(ink('Copy the selected text')); }
    });
    const instruction = (name: string, steps: string): HTMLElement => h('p', null, ink(h('b', null, name), ' ', steps));
    const review = (): void => {
      const id = this.letAt.value.trim();
      if (id) void this.lets(id); else this.letAt.focus();
    };
    this.el.replaceChildren(...[
      wrong(n.failed), wrong(this.wrong),
      h('div.home', null, h('header', null, h('strong', null, ink(n.home)), shell ? press('Show it', () => shell!.reveal('home')) : null),
        say(n.cloud ? `All you write, in plain files. ${n.cloud} takes them to your other computers; Outline itself sends nothing.` : 'All you write, in plain files. No account, no network.'),
        h('div.writers', null, row(own?.name ?? 'This computer', 'this one', true), others.map((w) => row(w.name, at(w.at), at(w.at) === 'just now', w.ahead > 120_000 ? h('small.far', null, ink(`its clock is ${span(w.ahead)} ahead`)) : null))),
        n.awaited.logs ? say(`${n.awaited.logs} file${n.awaited.logs > 1 ? 's' : ''} on the way here`) : null,
        n.awaited.early ? say(`${n.awaited.early} change${n.awaited.early > 1 ? 's' : ''} from a clock far ahead: taken in when their time comes`) : null,
        this.moves(n, say, press)),
      part('As texts', [n.pages.on && shell ? press('Show them', () => shell!.reveal('pages')) : null, press(n.pages.on ? 'Take them away' : 'Write them', () => void this.turn(!n.pages.on), n.pages.on ? 'The pages stay as they are' : `In ${n.pages.home}`)],
        say(n.pages.on ? 'Each outline and each day, in Pages. What you write in one with any editor, here or on your phone, is on its page.' : 'Each outline and each day, for any editor and for your phone.'), wrong(n.pages.failed)),
      // What Outline asks of the web by itself: of a page, nothing, unless one says so here.
      part('Pages from the web', [],
        h('div.choice', { role: 'radiogroup', 'aria-label': 'Pages from the web' }, ([['ask', 'Ask each time'], ['always', 'Always keep a copy'], ['never', 'Never keep']] as const).map(([is, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(web === is), class: web === is ? 'on' : undefined, 'data-web': is, onclick: () => { void mem.setOwn({ web: is }).then(() => this.draw()); } }, ink(name)))),
        say(web === 'ask' ? 'When you add a quote or a link, Outline keeps its words and its address and asks whether to fetch a copy of the page. Its site hears nothing until you say “Keep a copy”.' : web === 'always' ? 'When you add a quote or a link, Outline fetches the page at once and keeps a copy. Its site sees that request: no cookies, and nothing that says where it was found.' : 'A quote or a link is kept with its words and its address only. Nothing is asked, and nothing is fetched; “Keep a copy” on an item still works.')),
      part('The folder In', [], say('What is put there is on the page of its day at once. From your phone: Share, then Save to Files.'), wrong(n.left)),
      // A direct grant and a folder grant can coexist. Keep both visible, even
      // when reviewing an ID or when the same extension has sent both ways.
      part('From your browser', [],
        h('div.route', null,
          h('header', null, h('b', null, ink('Shared folder')), h('small', null, ink('No ID required'))),
          say('Choose this folder in each extension. It can read and write files here.'),
          path,
          h('header', null, copy, n.sent.ready ? (shell ? press('Show folder', () => shell!.reveal('sent')) : null) : press('Create folder', () => void this.prepare(n.sent.path))),
          wrong(this.folderError || n.sent.failed),
          instruction('IG/RB', 'Saved → sync → choose the folder… Then click “→ outline” on a saved card and pick an outline.'),
          instruction('Marginalia', 'Toolbar → Outline → Choose a folder… Turn on “On for this site”, select text or a figure and press the outline name beside the colours or ▾ for another outline.'),
          sends.length ? h('div.writers', null, sends.map((s) => row(s.name, `by folder · ${at(s.at)}${s.waits ? `, ${s.waits} waiting` : ''}`, false,
            s.extension && !all.some((x) => x.id === s.extension) ? press('Connect directly', () => { this.asked = { id: s.extension, name: s.name }; this.draw(); }, s.extension) : null))) : null,
          n.sent.from.filter((s) => s.wrong).slice(0, 3).map((s) => wrong(`${s.name}: ${s.wrong}`))),
        h('div.route', null,
          h('header', null, h('b', null, ink('Direct connection')), h('small', null, ink('Optional · Extension ID'))),
          say('Send straight to where you’re writing. This works independently of the folder.'),
          // An extension says its name on the line the first time it has it: one with a name has connected.
          all.length ? h('div.writers', null, all.map(({ id, name }) => row(name || n.sent.from.find((s) => s.extension === id)?.name || id, name ? 'allowed · has connected' : 'allowed · not heard from yet', !!name, press('Disconnect', () => void this.lets(id, false), id)))) : null,
          all.length ? say(this.let.browsers.length ? `This was told to: ${this.let.browsers.join(', ')}.` : 'No browser was found on this computer to tell.', this.let.browsers.length ? 'quiet' : 'wrong') : null,
          wrong(this.idError || this.let.failed),
          wrong(this.let.said && `The last time a browser started Outline’s program for an extension, that said: ${this.let.said}`),
          this.asked ? h('div.would', null,
            say(`Allow ${this.asked.name || 'this extension'} to send directly?`, ''), h('code.folder-path', null, ink(this.asked.id)),
            say('It can add items, open pages and see outline names, headings and what you saved from a web page. Your private notes stay in Outline.'),
            say('Not allowed yet.', ''),
            h('div', null, h('button.yes', { onclick: () => void this.lets(this.asked!.id, true) }, ink('Allow direct sending')), press('Cancel', () => { this.asked = null; this.draw(); })))
            : h('div.review-id', null, this.letAt, press('Review', review)))),
      part('CS Learning hub', n.hub.fixed ? [] : [n.hub.home ? press('Leave them out', () => void this.hub('none')) : n.hub.none ? press('Look for them again', () => void this.hub('')) : null, shell && !n.hub.home ? press('its folder…', () => void shell!.folder(n.path).then((dir) => { if (dir) void this.hub(dir); })) : null],
        say(n.hub.home ? `${n.hub.size === 1 ? 'One document' : `${n.hub.size || 'No'} documents`}, found and read here too. They stay in ${n.hub.home} as they are.` : n.hub.none ? 'Its documents are left out here.' : 'With it on this computer, its documents are found and read here too.'), wrong(n.hub.failed),
        n.hub.fixed || n.hub.home || shell ? null : this.hubAt),
      n.shared.there ? part('Shared with the hub', [press(n.shared.on ? 'Keep them apart' : 'Share them', () => void this.shares(!n.shared.on), n.shared.on ? 'What is here stays here' : `By files in ${n.shared.there}`)],
        n.shared.on ? this.meets(n.shared, say, press) : say('Nothing goes from one to the other. What is in both already stays in both.'), wrong(n.shared.failed)) : null,
      n.first.waits || n.first.came ? part('From the first Outline', [n.first.waits ? press('Bring them here', () => void this.brings()) : null], this.first(n.first, say, n.shared.on && !!n.shared.there)) : null,
    ].filter((x): x is HTMLElement => !!x));
    if (writes?.isConnected) writes.focus();
  }
  /** The outlines that are the same in both, and the notes on its documents. */
  private meets({ size, notes: { there, waits, away, lost, over, nowhere } }: Kept['shared'], say: (words: string, cls?: string) => HTMLElement, press: (words: string, go: () => void) => HTMLElement): (HTMLElement | null)[] {
    const notes = (n: number): string => (n === 1 ? 'One note' : `${n} notes`), are = (n: number): string => (n === 1 ? 'is' : 'are'), all = there + waits + away, rest = [waits && `${waits === all ? notes(waits) : waits} ${are(waits)} waiting for it to be opened.`, away && `${away === all ? notes(away) : away} ${are(away)} on documents it does not have.`,
      over && `${notes(over)} came from another Outline.`, nowhere && `${notes(nowhere)} from there ${are(nowhere)} not here: no document is known for ${nowhere === 1 ? 'it' : 'them'}.`].filter(Boolean).join(' ');
    return [say(`${!size ? 'Each outline is' : size === 1 ? 'One outline,' : `${size} outlines,`} the same here and in its Writings: what is written in one is in the other at once.`),
      say(!all && !nowhere ? 'What you write on one of its documents is a note there too.' : `${there ? `${notes(there)} on its documents ${are(there)} there too. ` : ''}${rest}`.trim()),
      lost ? h('div.would', null, say(`${notes(lost)} of yours ${lost === 1 ? 'was' : 'were'} taken away in the hub. Here ${lost === 1 ? 'it is' : 'they are'} still.`, ''), h('div', null, h('button.yes', { onclick: () => void this.settle(false) }, ink('Put them there again')), press('Take them away here too', () => void this.settle(true)))) : null];
  }
  /** What was written in the first Outline and never shared: how much, and where it is once it came. */
  private first({ waits, came }: Kept['first'], say: (words: string, cls?: string) => HTMLElement, shared: boolean): HTMLElement {
    const many = (n: number): string => (n === 1 ? 'One note' : `${n} notes`), names = came?.in.map((x) => `“${x}”`) ?? [], last = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    if (waits) return say(`${many(waits)} you wrote there ${waits === 1 ? 'was' : 'were'} never shared. ${waits === 1 ? 'It goes' : 'Each goes'} to the page it was written on${shared ? ', and is a note in the hub then too' : ''}; without one, to an outline called after its volume.`);
    return say([came!.on && `${many(came!.on)} came to the ${came!.on === 1 ? 'page it was' : 'pages they were'} written on.`, last && `${came!.on ? 'The others are' : 'They are'} in ${last}.`].filter(Boolean).join(' ') || 'All of it is here.');
  }
  /** To another folder: asked, then done, and how far it is. */
  private moves(n: Kept, say: (words: string, cls?: string) => HTMLElement, press: (words: string, go: () => void) => HTMLElement): HTMLElement {
    const { would: w, moving: m } = this;
    if (m) return say(m.of ? `Copying: ${m.done} of ${m.of}` : 'Copying…', '');
    if (w) return h('div.would', null, say(w.there ? `There is an Outline in ${w.home} already: the two become one. Nothing of either is lost.` : `All of it is copied to ${w.home}, and kept there from now on.`, ''), say('The folder it is in now stays as it is.'),
      h('div', null, h('button.yes', { onclick: () => void this.go(w.dir) }, ink(w.there ? 'Join them' : 'Keep it there')), press('Leave it here', () => { this.would = null; this.draw(); })));
    if (n.fixed) return say('The folder was given when Outline was started, so it is not changed here.');
    const ways = [...n.to.map((c) => press(c.name, () => void this.look(c.dir))), ...(shell ? [press('another folder…', () => void shell!.folder(n.path).then((dir) => { if (dir) void this.look(dir); }))] : [])];
    return h('div.to', null, n.cloud && !ways.length ? null : say(n.cloud ? 'Or keep it in' : ways.length ? 'On your other computers and your phone: keep it in' : 'On your other computers and your phone: keep it in a folder that a cloud takes there.'), ways.length ? h('div', null, ways) : null, shell ? null : this.asks);
  }
}
const span = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`; };
