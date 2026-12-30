// "Keep a copy of this page?" Something was added that is from a page of the web: a quote, a link. Outline has its words and
// its address and asks nothing of the site by itself; this small question does, of the person. It comes up beside the item
// when that is in sight, else at the lower corner of the window of ours that is in front; it never takes the keys or the
// pencil, does not lie on the line one writes in, and goes by itself after a while, which is "Not now". Several pages at
// once are one question that counts them. With no window of ours in sight nothing is asked, and nothing is fetched.
import { h, ink, sign, SIGNS } from './draw.ts';
import { copyOf, fetchCopy } from './kept.ts';
import { mem, owner } from './memory.ts';
import { edge, shell } from './shell.ts';

/** How long it stands before it goes by itself; how long "Kept" does. */
const LONG = 12_000, SHORT = 2600;
/** A window that can ask: how well it is placed for these pages (0: not in sight), and asking there. */
export interface Asker { w: Window; rank(ids: string[]): number; show(ids: string[]): void }
interface One { id: string; state: 'asks' | 'busy' | 'kept' | 'failed'; said: string }

const hostOf = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const named = (id: string): { title: string; host: string } => { const t = mem.things.get(id), host = hostOf(t?.url ?? ''); return { title: t?.title || host || 'A page', host }; };
const pages = (n: number): string => (n === 1 ? 'one page' : `${n} pages`);

class Question {
  readonly el = h('section.askkeep', { role: 'status', 'aria-live': 'polite', 'aria-label': 'Keep a copy of this page?' });
  private all: One[] = [];
  private listed = false;
  private timer = 0;
  /** The pointer is on it, or the keys are in it: it does not go meanwhile. */
  private held = false;
  /** Where the keys were before someone went to it with them. */
  private from: HTMLElement | null = null;

  constructor() {
    // A press on it leaves the pencil where it is.
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    // The pointer is moved on it: it stays. One that only lay where it came up, while one writes, does not hold it there for ever.
    this.el.addEventListener('pointermove', (e) => { if (!this.held && (e.movementX || e.movementY)) this.hold(true); });
    this.el.addEventListener('pointerleave', () => this.hold(this.el.contains(document.activeElement)));
    this.el.addEventListener('focusin', () => this.hold(true));
    this.el.addEventListener('focusout', (e) => { if (!this.el.contains(e.relatedTarget as Node | null)) this.hold(false); });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.away(true); } });
    // F6 goes to it with the keys, and back: it never takes them by itself.
    addEventListener('keydown', (e) => {
      if (e.key !== 'F6' || !this.el.isConnected || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      if (this.el.contains(document.activeElement)) { this.back(); return; }
      this.from = document.activeElement as HTMLElement | null;
      this.el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }, true);
    addEventListener('resize', () => { if (this.el.isConnected) this.place(); });
    // Kept meanwhile by its own button, here or in another window: that page is asked about no longer.
    mem.onSaid((said) => { const id = said.kept; if (typeof id === 'string' && this.all.some((x) => x.id === id && x.state === 'asks')) void copyOf(id).then((now) => { if (now?.kept || now?.busy) this.drop(id); }); });
  }
  get on(): boolean { return this.el.isConnected; }
  private back(): void { const to = this.from; this.from = null; if (this.el.contains(document.activeElement)) { if (to?.isConnected) to.focus({ preventScroll: true }); else (document.activeElement as HTMLElement).blur(); } }
  private hold(on: boolean): void { this.held = on; if (on) clearTimeout(this.timer); else this.wait(); }
  /** It goes by itself: asked and not answered, that is "Not now"; what was kept needs no word more. */
  private wait(): void {
    clearTimeout(this.timer);
    if (this.held || !this.on || this.all.some((x) => x.state === 'busy')) return;
    const asks = this.all.some((x) => x.state === 'asks'), failed = this.all.some((x) => x.state === 'failed');
    this.timer = window.setTimeout(() => this.away(), asks ? LONG : failed ? LONG * 2 : SHORT);
  }

  /** More pages to ask about: they join the question that stands there. */
  add(ids: string[]): void {
    const fresh = ids.filter((id) => !this.all.some((x) => x.id === id) && mem.things.get(id));
    if (!fresh.length && this.on) return;
    // What was kept or let be a moment ago makes room for what is asked now.
    if (this.all.every((x) => x.state === 'kept')) this.all = [];
    this.all.push(...fresh.map((id): One => ({ id, state: 'asks', said: '' })));
    if (!this.all.length) return;
    if (!this.on) document.body.append(this.el);
    this.draw();
    this.wait();
  }
  private drop(id: string): void {
    const at = this.all.findIndex((x) => x.id === id && x.state === 'asks');
    if (at < 0 || !this.on) return;
    this.all.splice(at, 1);
    if (this.all.length) { this.draw(); this.wait(); } else this.away();
  }
  /** `no`: the person said so, and is not asked about these again while Outline runs. Left to go by itself, a page is asked about when something more is added from it. */
  private away(no = false): void {
    clearTimeout(this.timer);
    if (no) for (const x of this.all) if (x.state === 'asks') mem.asking.no.add(x.id);
    this.back();
    this.all = []; this.listed = false; this.held = false;
    this.el.remove();
  }
  private async keep(): Promise<void> {
    const todo = this.all.filter((x) => x.state === 'asks' || x.state === 'failed');
    for (const x of todo) { x.state = 'busy'; x.said = ''; }
    this.draw(); clearTimeout(this.timer);
    await Promise.all(todo.map(async (x) => {
      const now = await fetchCopy(x.id);
      x.state = now?.kept ? 'kept' : 'failed';
      x.said = now?.kept ? '' : now?.said || now?.why || 'It could not be fetched.';
      if (this.all.includes(x)) this.draw();
    }));
    if (this.on) this.wait();
  }

  private draw(): void {
    const { all } = this, n = all.length, had = this.el.contains(document.activeElement), count = (s: One['state']): number => all.filter((x) => x.state === s).length;
    const asks = count('asks'), busy = count('busy'), kept = count('kept'), failed = all.filter((x) => x.state === 'failed');
    const press = (words: string, go: () => void, cls = ''): HTMLElement => h('button', { class: cls || undefined, type: 'button', onclick: (e: Event) => { e.stopPropagation(); go(); } }, ink(words));
    const what = (x: One): HTMLElement => { const { title, host } = named(x.id); return h('p.what', { 'data-of': x.id, 'data-state': x.state }, h('b', { title }, title), host && host !== title ? h('small', null, host) : null, x.state === 'failed' ? h('span.why', null, x.said) : x.state === 'kept' && n > 1 ? h('span.is', null, 'Kept') : null); };
    const list = n > 1 ? [press(this.listed ? 'Hide the list' : `Show the ${n} pages`, () => { this.listed = !this.listed; this.draw(); }, 'lists'), this.listed ? h('div.list', null, all.map(what)) : null] : [];
    const state = busy ? 'busy' : asks ? 'asks' : failed.length ? 'failed' : 'kept';
    this.el.dataset.state = state; this.el.dataset.n = String(n);
    const title = state === 'asks' ? (n === 1 ? 'Keep a copy of this page?' : `${n} pages: keep a copy of each?`)
      : state === 'busy' ? (n === 1 ? 'Fetching a copy…' : `Fetching ${pages(busy)}…${kept ? ` ${kept} kept` : ''}`)
        : state === 'kept' ? (n === 1 ? 'Kept' : `Kept ${pages(kept)}`)
          : n === 1 ? 'It could not be kept' : `${kept ? `Kept ${kept} of ${n}` : `None of the ${n} could be kept`}`;
    this.el.setAttribute('aria-label', title);
    this.el.replaceChildren(...[
      h('h3', null, state === 'busy' ? sign(SIGNS.busy) : state === 'kept' ? sign(SIGNS.check) : null, title),
      ...(n === 1 ? [what(all[0])] : list),
      state === 'kept' ? h('p.note', null, n === 1 ? 'A copy of the page is on this computer.' : 'Their copies are on this computer.') : null,
      n > 1 && state === 'failed' && !this.listed ? h('p.why', null, `${named(failed[0].id).title}: ${failed[0].said}`) : null,
      state === 'asks' ? h('div.btns', null, press(n === 1 ? 'Keep a copy' : 'Keep all', () => void this.keep(), 'yes'), press('Not now', () => this.away(true)))
        : state === 'failed' ? h('div.btns', null, press('Try again', () => void this.keep(), 'yes'), press('Not now', () => this.away(true)))
          : null].filter((x): x is HTMLElement => !!x));
    if (had) this.el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    this.place();
  }

  /** The item of a page in this window, when it is in sight: the page itself, or the words taken from it last. */
  item(id: string): HTMLElement | null {
    const b = this.bounds();
    for (const of of [...mem.pieces.get(id) ?? [], id].reverse()) for (const el of document.querySelectorAll<HTMLElement>(`figure.thing[data-thing="${CSS.escape(of)}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && r.bottom > b.top + 8 && r.top < b.bottom - 8 && r.right > b.left && r.left < b.right && !el.closest('[hidden]')) return el;
    }
    return null;
  }
  /** The part of the window there is something of ours in: the page, where the window is larger than that. */
  private bounds(): DOMRect {
    const el = document.querySelector('main.desk, section.float'), r = el?.getBoundingClientRect();
    if (!el || !r || r.width < 40 || r.height < 40) return new DOMRect(0, 0, innerWidth, innerHeight);
    // Not under the names at the side, where the page reaches behind them.
    const names = parseFloat(getComputedStyle(el).getPropertyValue('--edge')) || 0, left = document.documentElement.dataset.side === 'left';
    return new DOMRect(r.left + (left ? names : 0), r.top, r.width - names, r.height);
  }
  /** Where one writes just now, if anywhere in this window. */
  private pencil(): DOMRect | null {
    const s = getSelection(), a = document.activeElement as HTMLElement | null;
    if (!s?.rangeCount || !a || !(a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName))) return null;
    if (!a.isContentEditable) return a.getBoundingClientRect();
    const range = s.getRangeAt(0), r = range.getClientRects()[0] ?? range.getBoundingClientRect(), node = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement ?? null;
    return r.height ? r : node?.closest('.words, [data-line]')?.getBoundingClientRect() ?? null;
  }
  /** Beside the item (under it, or over it), else at a lower corner; never on the line one writes in. */
  private place(): void {
    const { el } = this, b = this.bounds(), m = 14, w = el.offsetWidth, tall = el.offsetHeight, pen = this.pencil();
    const at = this.all.map((x) => this.item(x.id)).find(Boolean)?.getBoundingClientRect(), spots: [number, number, string][] = [];
    const within = (x: number): number => Math.max(b.left + m, Math.min(b.right - w - m, x));
    if (at) spots.push([within(at.right - w), at.bottom + 8, 'item'], [within(at.right - w), at.top - tall - 8, 'item']);
    spots.push([b.right - w - m, b.bottom - tall - m, 'corner'], [b.left + m, b.bottom - tall - m, 'corner'], [b.right - w - m, b.top + m + 40, 'corner']);
    const fits = ([x, y]: [number, number, string]): boolean => y >= b.top + 4 && y + tall <= b.bottom - 4 && !(pen && x < pen.right + 10 && x + w > pen.left - 10 && y < pen.bottom + 10 && y + tall > pen.top - 10);
    const [x, y, where] = spots.find(fits) ?? spots[at ? 2 : 0];
    el.dataset.at = where;
    el.style.left = `${Math.round(Math.max(4, x))}px`; el.style.top = `${Math.round(Math.max(4, y))}px`;
  }
}

/**
 * In every window of ours: `can`, it can ask (the names at the edge cannot). The window that holds everything hears that
 * something was added, waits a moment for more and for the item to stand on its page, and has the best placed window ask:
 * one that asks already, one with the item in sight, the one with the keys, the one that had them last.
 */
export function begin(can: boolean): void {
  if (can) {
    const q = new Question();
    let front = document.hasFocus() ? Date.now() : 0;
    addEventListener('focus', () => { front = Date.now(); });
    const me: Asker = {
      w: window,
      rank(ids) {
        const seen = shell ? edge()?.sight(window) ?? 0 : document.hidden ? 0 : document.hasFocus() ? 2 : 1;
        if (!seen || innerWidth < 300 || innerHeight < 190) return 0;
        return (q.on ? 16 : 0) + (ids.some((id) => q.item(id)) ? 4 : 0) + seen + front / 1e14;
      },
      show: (ids) => q.add(ids),
    };
    mem.asking.all.add(me);
    addEventListener('pagehide', () => mem.asking.all.delete(me));
  }
  if (!owner) return;
  let waits: string[] = [], soon = 0;
  mem.onSaid((said) => {
    const id = said.ask;
    if (typeof id !== 'string' || mem.own.web !== 'ask' || mem.asking.no.has(id)) return;
    if (!waits.includes(id)) waits.push(id);
    clearTimeout(soon);
    soon = window.setTimeout(() => {
      const ids = waits; waits = [];
      let best: Asker | null = null, most = 0;
      for (const a of mem.asking.all) { let r = 0; try { r = a.w.closed ? 0 : a.rank(ids); } catch { mem.asking.all.delete(a); } if (r > most) { most = r; best = a; } }
      // With no window of ours in sight nothing is asked: the item has its own "Keep a copy" for later. Nor about what was kept in the meantime, or is being fetched.
      if (best) void Promise.all(ids.map(async (id) => { const now = await copyOf(id); return now && now.can && !now.busy ? [id] : []; })).then((still) => { const left = still.flat(); if (left.length && mem.own.web === 'ask') best!.show(left); });
    }, 350);
  });
}
