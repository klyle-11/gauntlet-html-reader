// Where it is kept, shown: the folder, who else writes there and when they last did, and the clouds of this computer that
// it could be in. Nothing here has to be set up for Outline to work: it is for whoever wants it on another computer too.
import { ago } from '../core/bits.ts';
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
  private asks = h('input', { type: 'text', placeholder: 'another folder: ~/…', spellcheck: false, 'aria-label': 'Another folder', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && this.asks.value.trim()) { e.preventDefault(); void this.look(this.asks.value); } } });

  constructor() {
    mem.onSaid((said) => { if (said.moving) { this.moving = said.moving as { done: number; of: number }; this.draw(); } if (typeof said.trouble === 'string') void this.ask(); });
  }
  /** Seen: it is asked again every few seconds, so that a change on another computer is seen to come. */
  show(on: boolean): void {
    clearInterval(this.beat);
    if (!on) { this.would = null; this.wrong = ''; return; }
    void this.ask();
    this.beat = window.setInterval(() => { if (this.el.isConnected && !document.hidden) void this.ask(); }, 3000);
  }
  private async ask(): Promise<void> {
    if (!this.el.isConnected) return;
    const now = await fetch('/api/where').then((r) => r.json() as Promise<Kept>).catch(() => null);
    if (now) { this.now = now; this.draw(); }
  }
  private async post(to: string, go = false): Promise<Would> { return (await fetch('/api/where', { method: 'POST', body: JSON.stringify({ to, go }) })).json() as Promise<Would>; }
  private async turn(on: boolean): Promise<void> { this.now = await fetch('/api/pages', { method: 'POST', body: JSON.stringify({ on }) }).then((r) => r.json() as Promise<Kept>); this.draw(); }
  /** The hub's folder: another one, 'none', or '' for where it usually is. */
  private async hub(to: string): Promise<void> { const got = await fetch('/api/hub', { method: 'POST', body: JSON.stringify({ to }) }).then((r) => r.json() as Promise<Kept & { error?: string }>); this.wrong = got.error ?? ''; if (!got.error) { this.now = got; this.hubAt.value = ''; this.hubAt.blur(); } this.draw(); }
  private async look(to: string): Promise<void> { const w = await this.post(to); this.wrong = w.error ?? ''; this.would = w.error ? null : w; this.draw(); }
  private async go(to: string): Promise<void> { this.moving = { done: 0, of: 0 }; this.draw(); const w = await this.post(to, true); if (w.error) { this.wrong = w.error; this.moving = null; this.would = null; this.draw(); } }

  private draw(): void {
    const n = this.now, writes = [this.asks, this.hubAt].find((x) => x === document.activeElement);
    if (!n) return;
    const others = n.writers.filter((w) => !w.own), own = n.writers.find((w) => w.own), at = (t: number): string => { const m = Math.floor((n.now - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 600 ? `${Math.round(m / 60)} h ago` : ago(t); }, say = (words: string, cls = ''): HTMLElement => h('p', { class: cls || undefined }, ink(words));
    const row = (name: string, when: string, own = false, far = 0): HTMLElement => h('div', { class: own ? 'own' : undefined }, h('i', { class: own || when === 'just now' ? 'on' : undefined }), ink(name), h('small', null, ink(when)), far > 120_000 ? h('small.far', null, ink(`its clock is ${span(far)} ahead`)) : null);
    this.el.replaceChildren(...[
      n.failed ? say(n.failed, 'wrong') : null,
      h('div.home', null, h('strong', null, ink(n.home)), shell ? h('button', { onclick: () => shell!.reveal('home') }, ink('Show it')) : null),
      say(n.cloud ? `Everything you write is in this folder, in plain files, and ${n.cloud} takes it to your other computers. Outline itself sends nothing.` : 'Everything you write is in this folder, in plain files. No account, no network.', 'quiet'),
      h('div.writers', null, row(own?.name ?? 'This computer', 'this one', true), others.map((w) => row(w.name, at(w.at), false, w.ahead))),
      n.awaited.logs ? say(`${n.awaited.logs} file${n.awaited.logs > 1 ? 's' : ''} on the way here`, 'quiet') : null,
      n.awaited.early ? say(`${n.awaited.early} change${n.awaited.early > 1 ? 's' : ''} from a clock far ahead: taken in when their time comes`, 'quiet') : null,
      h('div.texts', null, say(n.pages.on ? 'Each outline and each day is a text there too, in Pages. What you write in one, with any editor, here or on your phone, is on its page.' : 'Each outline and each day can be a text there too, for any editor and for your phone.', 'quiet'),
        n.pages.failed ? say(n.pages.failed, 'wrong') : null,
        h('div', null, n.pages.on && shell ? h('button', { onclick: () => shell!.reveal('pages') }, ink('Show them')) : null, h('button', { title: n.pages.on ? 'The pages stay as they are' : `In ${n.pages.home}`, onclick: () => void this.turn(!n.pages.on) }, ink(n.pages.on ? 'Take them away' : 'Write them'))),
        say('Whatever is put into its folder In is taken in, on its day: from another app, or from your phone, with Share, then Save to Files.', 'quiet'), n.left ? say(n.left, 'wrong') : null),
      // What a browser's extension sends comes by this folder as well.
      h('div.texts', null, say(n.sent.from.length ? 'What your browser sends here comes by a list in this folder:' : `An extension of your browser can send pictures, words and pages here. When it asks for a folder, give it ${n.sent.to}: it finds your outlines there.`, 'quiet'),
        n.sent.from.length ? h('div.writers', null, n.sent.from.filter((s) => s.at).slice(0, 6).map((s) => row(s.name, `${at(s.at)}${s.waits ? `, ${s.waits} waiting` : ''}`))) : null,
        [n.sent.failed, ...n.sent.from.map((s) => s.wrong && `${s.name}: ${s.wrong}`)].filter(Boolean).slice(0, 3).map((w) => say(w, 'wrong')),
        shell ? h('div', null, h('button', { onclick: () => shell!.reveal('sent') }, ink('Show the folder'))) : null),
      h('div.texts', null, say(n.hub.home ? `The CS Learning hub’s documents are found and read here too: ${n.hub.size === 1 ? 'one' : n.hub.size || 'none yet'}, in ${n.hub.home}. They stay there as they are.` : n.hub.none ? 'The CS Learning hub’s documents are left out here.' : 'With the CS Learning hub on this computer, its documents are found and read here, too.', 'quiet'),
        n.hub.failed ? say(n.hub.failed, 'wrong') : null,
        n.hub.fixed ? null : h('div', null, n.hub.home ? h('button', { onclick: () => void this.hub('none') }, ink('Leave them out')) : n.hub.none ? h('button', { onclick: () => void this.hub('') }, ink('Look for them again')) : null, shell && !n.hub.home ? h('button', { onclick: () => void shell!.folder(n.path).then((dir) => { if (dir) void this.hub(dir); }) }, ink('its folder…')) : null),
        n.hub.fixed || n.hub.home || shell ? null : this.hubAt),
      this.wrong ? say(this.wrong, 'wrong') : null,
      this.moving ? say(this.moving.of ? `Copying: ${this.moving.done} of ${this.moving.of}` : 'Copying…')
        : this.would ? h('div.would', null, say(this.would.there ? `There is an Outline in ${this.would.home} already: the two become one. Nothing of either is lost.` : `All of it is copied to ${this.would.home}, and kept there from now on.`), say('The folder it is in now stays as it is.', 'quiet'),
          h('div', null, h('button.yes', { onclick: () => void this.go(this.would!.dir) }, ink(this.would.there ? 'Join them' : 'Keep it there')), h('button', { onclick: () => { this.would = null; this.draw(); } }, ink('Leave it here'))))
          : n.fixed ? say('The folder was given when Outline was started, so it is not changed here.', 'quiet')
            : h('div.to', null, n.cloud ? (n.to.length || shell ? say('Or keep it in', 'quiet') : null) : say(n.to.length || shell ? 'On your other computers, and your phone: keep it in' : 'On your other computers, and your phone: keep it in a folder that a cloud takes there.', 'quiet'), h('div', null, n.to.map((c) => h('button', { onclick: () => void this.look(c.dir) }, ink(c.name))), shell ? h('button', { onclick: () => void shell!.folder(n.path).then((dir) => { if (dir) void this.look(dir); }) }, ink('another folder…')) : null), shell ? null : this.asks),
    ].filter((x): x is HTMLElement => !!x));
    if (writes?.isConnected) writes.focus();
  }
}
const span = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`; };
