// The web itself, beside what one writes. The app shows the page in a view of its own over this pane (shell/sites.ts). Here
// is only its room, what it is called, and how something of it comes over: its words, all of it, a picture, a link. What is
// taken lands where the pencil lies: under the word one looked up, when one did.
import { newId, squash } from '../core/bits.ts';
import type { Carry } from './drag.ts';
import { looked, takePath, takeUrl } from './drag.ts';
import { cmd, h, ink } from './draw.ts';
import { asking } from './errand.ts';
import { edge, shell, type SiteDoes, type SiteSaid, type Taken } from './shell.ts';

const open = new Map<string, Site>();
shell?.on('site', (v) => { const s = v as SiteSaid | SiteDoes; open.get(s.name)?.hear(s); });

/** What a page asks of the desk it stands on. */
export interface Around { lookUp(words: string): void; beside(url: string): void; shut(): void; now(): void; key(k: string): void; thing(id: string): void }

export class Site {
  readonly el = h('div.site');
  private readonly name = newId();
  private around: Around;
  private sent: string;
  private said: SiteSaid;
  private at = '';
  private off: (() => void)[] = [];
  /** Its name, its address, or what can be taken from it is another. */
  onSaid: () => void = () => {};

  constructor(url: string, around: Around) {
    this.around = around; this.sent = url;
    this.said = { name: this.name, url, title: '', back: false, on: false, busy: true, failed: '', picked: false };
    open.set(this.name, this);
    looked.set(url, () => this.page());
    shell!.site.open(this.name, url);
    const stand = (): void => this.stand(), size = new ResizeObserver(stand), over = new MutationObserver(() => requestAnimationFrame(stand));
    size.observe(this.el);
    over.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    addEventListener('resize', stand);
    this.off.push(() => { size.disconnect(); over.disconnect(); removeEventListener('resize', stand); });
  }
  /** Something it led to is looked at in its place: it waits as it was left, and is not heard. */
  rest(on: boolean): void { shell!.site.go(this.name, on ? 'rest' : 'wake'); }
  close(): void { for (const f of this.off) f(); open.delete(this.name); looked.delete(this.said.url); looked.delete(this.sent); shell!.site.shut(this.name); }

  get url(): string { return this.said.url; }
  get title(): string { return this.said.title || this.said.url.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#].*$/, ''); }
  get picked(): boolean { return this.said.picked; }
  get busy(): boolean { return this.said.busy; }
  to(url: string): void { this.sent = url; shell!.site.go(this.name, url); }
  /** What was typed for an address: one, or words to ask for. */
  ask(what: string): void { const s = what.trim(); if (!s) return; this.to(/^https?:\/\//i.test(s) ? s : /^(localhost|\d+(\.\d+){3})(:\d+)?([/?#]\S*)?$/i.test(s) ? `http://${s}` : /^[^\s/?#]+\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(s) ? `https://${s}` : asking(s)); }
  back(): boolean { if (this.said.back) shell!.site.go(this.name, 'back'); return this.said.back; }
  /** The keys are ours again. */
  leave(): void { shell!.site.go(this.name, 'leave'); }
  size(by: 1 | -1 | 0): void { shell!.site.go(this.name, by ? (by > 0 ? 'larger' : 'smaller') : 'whole'); }

  // its room ----------------------------------------------------------------------------------------------------------

  /** The view lies over everything of ours: while something of ours is to be seen there, a picture of it takes its place. */
  private stand(): void {
    const r = this.el.getBoundingClientRect(), under = [...document.querySelectorAll<HTMLElement>('.names, .ways, .looks, .writing')].some((x) => { if (x.hidden) return false; const b = x.getBoundingClientRect(); return b.width > 0 && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom; });
    const box = r.width > 0 && !under && !this.said.failed ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, at = JSON.stringify([box, under]);
    if (at === this.at) return;
    this.at = at;
    if (!under || !r.width) { shell!.site.stand(this.name, box); if (box) setTimeout(() => { if (this.at === at) this.el.style.backgroundImage = ''; }, 250); return; }
    void shell!.site.still(this.name).then((pic) => { if (this.at !== at) return; if (pic) this.el.style.backgroundImage = `url(${pic})`; requestAnimationFrame(() => { if (this.at === at) shell!.site.stand(this.name, null); }); });
  }

  // what is taken -----------------------------------------------------------------------------------------------------

  private page = (): Promise<Taken | null> => shell!.site.take(this.name, true);
  private give(c: Carry): void { void edge()!.caught(c); }
  /** The words selected in it; with none, the page. */
  async take(): Promise<void> {
    const got = await shell!.site.take(this.name);
    if (got && squash(got.text)) this.give({ lines: [], things: [], words: got.text, html: got.html, from: { url: got.url, title: got.title } });
    else await this.whole();
  }
  async whole(): Promise<void> { this.give({ lines: [], things: [await takeUrl(this.url, { title: this.said.title })] }); }
  /** Its words alone, to read here and to write between. */
  async read(): Promise<void> { this.around.thing(await takeUrl(this.url, { title: this.said.title })); }

  hear(v: SiteSaid | SiteDoes): void {
    if (!('does' in v)) {
      if (v.url !== this.said.url) { looked.delete(this.said.url); looked.set(v.url, this.page); }
      this.said = v;
      this.el.replaceChildren(...(v.failed ? [h('div.gone', null, h('p', null, ink('This page did not open.')), h('p', null, ink(v.url)), h('p', null, h('button', { onclick: () => shell!.site.go(this.name, 'again') }, ink('Try it again')), ' ', h('button', { onclick: () => shell!.open(v.url) }, ink('Open it in my browser'))))] : []));
      this.stand();
      this.onSaid();
      return;
    }
    const { url = '', words = '', path = '', key = '', kind } = v, from = { url: this.url, title: this.said.title };
    ({
      now: () => this.around.now(), take: () => void this.take(), page: () => void this.whole(), read: () => void this.read(), beside: () => this.around.beside(url), key: () => (key === 'w' ? this.around.shut() : this.around.key(key)),
      up: () => { if (squash(words)) this.around.lookUp(squash(words)); },
      thing: () => void takeUrl(url, kind ? { kind, ...(url.startsWith('data:') ? {} : { src: url }), url: from.url } : {}).then((id) => this.give({ lines: [], things: [id] })),
      // A PDF is read here, and one can write in it; a picture or a film is on the page.
      file: () => { if (path) void takePath(path, url, true, words.replace(/\.\w+$/, '')).then((id) => this.around.thing(id)); },
    } as Record<SiteDoes['does'], () => void>)[v.does]?.();
  }

  /** Its name over it. Pressed, another address can be typed there, or something to ask; dragged, it is the page. */
  named(): HTMLElement {
    const el = h('div.where.address', { draggable: 'true', title: this.url, ondragstart: (e: DragEvent) => { e.dataTransfer!.setData('text/uri-list', this.url); e.dataTransfer!.setData('text/plain', this.url); e.dataTransfer!.effectAllowed = 'copy'; }, onclick: () => {
      const pen = h('input.address', { value: this.url, spellcheck: false, 'aria-label': 'An address, or something to look up', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !cmd(e)) { e.preventDefault(); this.ask(pen.value); pen.blur(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pen.blur(); } }, onblur: () => pen.replaceWith(this.named()) }) as HTMLInputElement;
      el.replaceWith(pen); pen.focus(); pen.select();
    } }, ink(this.title), this.said.title ? h('small', null, ink(new URL(this.url).hostname.replace(/^www\./, ''))) : null);
    return el;
  }
}
