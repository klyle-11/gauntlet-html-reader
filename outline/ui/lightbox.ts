// A picture, a film or the picture of a page, large over everything, with those before and after it on the same page. What is
// large in it is the viewer (viewer.ts): one writes on it anywhere, and what was said of it stands beside it.
import { leaves } from '../core/item.ts';
import { h, sign, SIGNS } from './draw.ts';
import { mem } from './memory.ts';
import type { Host } from './page.ts';
import { player } from './player.ts';
import { smallOf } from './things.ts';
import { Viewer } from './viewer.ts';

/** What can be looked at so. */
export const large = (id: string): boolean => { const t = mem.things.get(id); return !!t && !t.gone && !mem.shut.has(id) && (['picture', 'film'].includes(t.kind) || (['page', 'doc'].includes(t.kind) && !!smallOf(t))); };

export class Lightbox {
  readonly el = h('div.lightbox', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Large' });
  private readonly all: { id: string; line: string }[] = [];
  private readonly host: Host;
  private readonly shut: () => void;
  private viewer: Viewer | null = null;
  private at = 0;
  /** How far the film it was opened from had come. */
  private from: number | undefined;

  /** `page`: where it stands, for what is before and after it. */
  constructor(id: string, line: string, page: string, host: Host, shut: () => void, from?: number) {
    this.shut = shut; this.from = from;
    this.host = { ...host, go: (to, how, on) => { this.close(); host.go(to, how, on); } };
    if (/^[ln]:|^days$/.test(page)) for (const l of leaves(mem, page)) for (const t of l.things) if (large(t) && !this.all.some((x) => x.id === t)) this.all.push({ id: t, line: l.id ?? line });
    this.at = this.all.findIndex((x) => x.id === id);
    if (this.at < 0) { this.all.splice(0, this.all.length, { id, line }); this.at = 0; }
    this.el.addEventListener('pointerdown', (e) => { if ((e.target as Element).matches('.stage, .lightbox')) { e.preventDefault(); this.close(); } });
  }
  open(on: HTMLElement): void { on.append(this.el); this.show(); }
  private show(): void {
    const { id, line } = this.all[this.at], t = mem.things.get(id)!, was = player.thing?.id === id ? player.time : this.from, one = this.all.length < 2;
    this.from = undefined;
    if (player.id) player.stop();
    this.viewer?.close();
    this.viewer = new Viewer(t, this.host, line);
    this.el.removeAttribute('style'); for (const [k, v] of Object.entries(this.viewer.colours ?? {})) this.el.style.setProperty(k, v);
    const act = (name: string, cls: string, d: string, does: () => void, off = false): HTMLElement => h(`button.${cls}`, { 'aria-label': name, title: name, disabled: off, onclick: does }, sign(d));
    this.el.replaceChildren(this.viewer.el, act('Close', 'shut', SIGNS.close, () => this.close()), ...(one ? [] : [act('Previous', 'prev', SIGNS.back, () => this.step(-1), !this.at), act('Next', 'next', SIGNS.next, () => this.step(1), this.at === this.all.length - 1), h('span.nth', null, `${this.at + 1} / ${this.all.length}`)]));
    const figure = this.viewer.el.querySelector<HTMLElement>('.stage figure');
    if (t.kind === 'film' && figure) player.play(t.id, { page: `t:${t.id}`, frame: figure, ...(was ? { at: was } : {}) });
  }
  step(by: 1 | -1): void { if (!this.all[this.at + by]) return; this.at += by; this.show(); }
  /** Whether the key was for it. */
  key(e: KeyboardEvent): boolean {
    // What is being written ends first.
    if ((document.activeElement as HTMLElement | null)?.isContentEditable) return false;
    if (e.key === 'Escape') { if (!this.viewer?.page.done()) this.close(); return true; }
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { this.step(e.key === 'ArrowLeft' ? -1 : 1); return true; }
    return false;
  }
  close(): void { if (!this.el.isConnected) return; if (player.id && this.el.contains(player.video)) player.stop(); this.viewer?.close(); this.viewer = null; this.el.remove(); this.shut(); }
}
