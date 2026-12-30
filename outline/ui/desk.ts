// The desk: the page one writes on, and what one wants in sight of it, beside. Opening something never takes the page
// away: a picture, a document, the wall come up beside it, and things are dragged across.
import { dayName, dayOf, hubAt, hubNote, squash } from '../core/bits.ts';
import { life } from '../core/life.ts';
import type { Spot } from '../core/model.ts';
import type { Found } from '../core/outline.ts';
import { plain } from '../core/words.ts';
import { IN_A_LINE, keyed, named, type Can } from './does.ts';
import { cmd, elsewhere, h, ink, sign, SIGNS } from './draw.ts';
import { finds } from './finds.ts';
import { hueOf } from './look.ts';
import { mem, type Caret } from './memory.ts';
import { Page, type Host } from './page.ts';
import { player } from './player.ts';
import { pickUp, takeUrl, type Carry } from './drag.ts';
import { waysOut } from './leave.ts';
import { edge, outside, shell } from './shell.ts';
import { ask, asking, found, seek, type Errand, type Met } from './errand.ts';
import { caught, fresh } from './put.ts';
import { keep, lately } from './strip.ts';
import { cut } from '../core/bits.ts';
import { fromOf, nameOf, pageName, placeName, smallOf, tiny, wordsOf } from './things.ts';
import { Flyout, oldest, onScreen, sourceOf, type From } from './flyout.ts';
import { Viewer } from './viewer.ts';
import { groupWalls, laterWalls, seekWalls, Wall } from './wall.ts';
import type { Leaf, Looks } from './looks.ts';
import { SETTINGS } from './tabplace.ts';
import type { Tabs } from './tabs.ts';
import type { Slot } from './slot.ts';
import type { EdgeBar } from './edgetabs.ts';

interface View { el: HTMLElement; readonly place: string; page?: Page; wall?: Wall; /** The colours of the room it is looked at in. */ room?: Record<string, string> | null; /** A step larger or smaller, all of what is shown. */ size?(by: 1 | -1 | 0): void; close(): void }

export class Pane {
  readonly el: HTMLElement;
  readonly body = h('div.body');
  readonly head = h('div.head');
  readonly desk: Desk; readonly main: boolean;
  view!: View;
  private back: { to: string; top: number }[] = [];
  constructor(desk: Desk, main: boolean) {
    this.desk = desk; this.main = main;
    this.el = h(`section.pane${main ? '.main' : ''}` as 'section', null, this.head, this.body);
    this.el.addEventListener('pointerdown', () => { desk.now = this; }, true);
    this.el.addEventListener('focusin', () => { desk.now = this; });
  }
  /** Host for what is shown in it: where a press leads depends on which side it was on. */
  readonly host: Host = {
    go: (to, how, line) => this.desk.go(to, how, line, this, true),
    back: (to, on, how) => { this.desk.go(to, how, '', this, true); this.desk.panes.find((p) => p.view.place === to)?.view.page?.sight(on); },
    lookUp: (words, met) => this.desk.lookUp(words, met),
    pick: (page, sign, at, done) => this.desk.names.open(page, sign, at, done),
    take: (c) => this.desk.take(c),
    rested: (page, line, words, el) => void this.desk.echoes.rested(page, line, words, el),
    can: (q) => this.desk.can(q),
    begin: (name) => this.desk.begin(name),
    guide: () => this.desk.guide(),
    view: (id, from) => this.desk.view(id, from, this.host),
    more: (id) => this.desk.more(id),
    relay: (id) => { for (const p of this.desk.panes) p.view.page?.relay(id); },
  };
  show(to: string, { from = true, line = '' } = {}): void {
    const page = to[0] === 'n' ? pageOf(to) : to, had = this.view;
    // The settings are one place: another leaf of them is turned to where they stand.
    if (SETTINGS.test(to) && had?.place === 'looks') { this.desk.looks!.show(true, to as Leaf); return; }
    if (had && had.place === page) { this.land(to); return; }
    // A viewer that fills the window is small again: what was asked for is under it.
    if (had?.place) this.desk.rest();
    if (had?.place && from) this.back.push({ to: had.place, top: (had.page?.el ?? had.el).scrollTop });
    if (this.back.length > 50) this.back.shift();
    had?.close();
    // What was being looked for in what stood here is over with it.
    if (finds.el.parentElement === this.el) finds.close();
    this.view = this.make(page, line);
    this.body.replaceChildren(this.view.el);
    // The settings ask for what they show once they stand in the window: before that they would ask for nothing.
    if (this.view.place === 'looks') this.desk.looks!.show(true, to as Leaf);
    this.dyed();
    this.top();
    this.land(to);
    this.desk.changed();
  }
  /** The room one thing is looked at in is all of the pane, and what stands over it as well. */
  private dyed(): void {
    const { room } = this.view;
    for (const k of this.dye) this.el.style.removeProperty(k);
    this.dye = Object.keys(room ?? {});
    for (const k of this.dye) this.el.style.setProperty(k, room![k]);
    this.el.classList.toggle('roomed', !!room);
  }
  private dye: string[] = [];
  private make(to: string, line = ''): View {
    // Nothing: what the main window holds while it has no tab.
    if (!to) return { el: this.main ? h('div.nothing', null, h('p', null, ink('No outline is open.')), h('button.begin', { onclick: () => this.desk.begin() }, ink('New outline'))) : h('div'), place: '', close() {} };
    // The settings stand in a tab as they are: the one panel there is, not another.
    if (SETTINGS.test(to) && this.desk.looks) { const l = this.desk.looks, el = h('div.settings', null, l.el); l.hosted = true; return { el, place: 'looks', close: () => { l.show(false); l.hosted = false; document.body.append(l.el); } }; }
    if (to === 'wall' || to.startsWith('wall:')) { const w = new Wall(this.host, to.slice(5)); w.onPut = (keys) => this.desk.put(keys); return { el: w.el, place: to, wall: w, size: (by) => w.size(by), close: () => w.close() }; }
    if (to[0] === 't') { const t = mem.things.get(to.slice(2)); if (t && !['page', 'doc', 'pdf'].includes(t.kind)) { const v = new Viewer(t, this.host, line); return { el: v.el, place: to, page: v.page, room: v.colours, size: (by) => v.size(by), close: () => v.close() }; } }
    const p = new Page(to, this.host), pdf = to[0] === 't' && mem.things.get(to.slice(2))?.kind === 'pdf';
    return { el: p.el, place: to, page: p, ...(pdf ? { size: (by) => p.wider(by) } : {}), close: () => p.close() };
  }
  /** Come to the place within the page: the line, or its end, ready to write. */
  private land(to: string): void {
    const p = this.view.page;
    if (!p) { if (this.view.wall) { this.view.wall.input.focus(); setTimeout(() => this.view.wall?.input.focus(), 0); } return; }
    p.clear();
    if (to[0] === 'n') { p.show(to.slice(2)); return; }
    if (to[0] === 'd') { p.end(); return; }
    // One that has no name yet is named first.
    if (to[0] === 'l' && this.main) { if (mem.page(to).length || mem.libraries.get(to.slice(2))?.name) p.write(); else p.title(); }
  }
  close(): void { this.view.close(); }
  /** What is shown next was not come to from what is shown now: there is no way back from it. */
  fresh(): void { this.back = []; }
  /** A step back, to what was shown before. */
  step(): boolean { return this.goBack(); }
  goBack(): boolean {
    const last = this.back.pop();
    if (!last) return false;
    // What was shown before has a tab of its own meanwhile: one goes to that tab, and it is not open twice.
    if (this.desk.tabs?.other(last.to, this)) { this.desk.tabs.open(last.to); this.top(); return true; }
    this.show(last.to, { from: false });
    if (last.top && this.view.page) requestAnimationFrame(() => { this.view.page!.el.scrollTop = last.top; });
    return true;
  }
  /** It shows something to look at, not a page one writes on. */
  get looked(): boolean { return !!this.view.size && !this.view.page?.reads.length; }
  /** The ways out of here: under the sign, until one is taken or the pointer goes elsewhere. */
  ways(): void {
    const had = this.el.querySelector('.ways');
    if (had) { had.remove(); return; }
    const { place } = this.view;
    this.view.page?.flush();
    const box = waysOut(place, () => { box.classList.add('done'); setTimeout(() => box.remove(), 700); }), away = (e: Event): void => { if (!box.contains(e.target as Node)) { box.remove(); removeEventListener('pointerdown', away, true); } };
    this.el.append(box);
    setTimeout(() => addEventListener('pointerdown', away, true), 0);
  }
  /** Larger or smaller, by the keys: a picture in it, or all of what is looked at. False when neither is there. */
  size(by: 1 | -1 | 0, over: Element | null): boolean { if (this.view.size) { this.view.size(by); return true; } return this.view.page?.hand?.step(by, over) ?? false; }
  /** A word on why something did not happen; it goes by itself. */
  says(words: string): void { const el = h('p.says', { role: 'status' }, ink(words)); this.el.querySelector('.says')?.remove(); this.el.append(el); setTimeout(() => el.remove(), 5000); }
  /** Its name was changed. */
  named(): void { const el = this.head.querySelector('.where .ink'); if (el) el.textContent = pageName(this.view.place); }
  /** The line over what is shown: back, its name, and what can be done with it. */
  top(): void {
    this.head.hidden = false;
    const { place } = this.view, t = place[0] === 't' ? mem.things.get(place.slice(2)) : undefined, lib = place[0] === 'l' ? mem.libraries.get(place.slice(2)) : undefined;
    const act = (name: string, d: string, does: () => void): HTMLElement => h('button.act', { 'aria-label': name, onclick: does }, sign(d)), { tabs } = this.desk, tabbed = !!tabs || (this.main && !!this.desk.edgebar), plain = !place || place === 'looks' || place.startsWith('wall');
    this.el.classList.toggle('titled', !!lib);
    this.head.replaceChildren(...[
      this.back.length ? act('Back', SIGNS.back, () => this.step()) : null,
      // Where there are tabs the tab says what it is: the bar under it holds only what is done with it.
      tabbed ? null : h('div.where', { draggable: place === 'wall' ? undefined : 'true', ondragstart: (e: DragEvent) => pickUp(e, t ? { lines: [], things: [t.id] } : { lines: [], things: [], place }), style: lib ? { '--h': String(hueOf(lib)) } : undefined }, place.startsWith('wall') ? null : ink(pageName(place))),
      t && ['page', 'doc', 'pdf'].includes(t.kind) ? h('div.reads', null, ink(fromOf(t)), this.view.page!.past, act('Only the headings and what is written', SIGNS.fold, () => this.view.page!.fold()), /^https?:/.test(t.url) ? act('Open in browser', SIGNS.out, () => this.desk.web(this.view.page!.there(t.url))) : null) : null,
      h('div.acts', null, lib ? act('Show in Library', SIGNS.wall, () => this.desk.find(`#${lib.name || lib.id}`)) : null, lib ? act('Headings only', SIGNS.fold, () => this.view.page!.bare()) : null, place[0] === 'd' || lib ? act('History', SIGNS.past, () => this.view.page!.versions()) : null, plain ? null : act('Share or export', SIGNS.leave, () => this.ways()), !plain && place[0] !== 'd' ? act('Pin to the strip', SIGNS.keep, () => { if (!keep(t ? { lines: [], things: [t.id] } : { lines: [], things: [], place })) this.says('It is pinned to the strip already'); }) : null, shell && !plain ? act('Pop out', SIGNS.float, () => { if (tabs) tabs.float(this, screenX + 120, screenY + 120); else void edge()?.float(t ? { lines: [], things: [t.id] } : { lines: [], things: [], place }, screenX + 120, screenY + 120); }) : null, this.main && this.desk.tall ? act(this.desk.tall.whole ? 'Fit to content' : 'Full height', this.desk.tall.whole ? SIGNS.fits : SIGNS.tall, () => this.desk.tall!.turn()) : null, // Everything that opens has its × where one looks for it: the page at the edge, a page beside; in the main window, on its tab.
      tabs ? null : this.main ? (shell ? act('Close', SIGNS.close, () => edge()!.settled(window, true)) : null) : act('Close', SIGNS.close, () => this.desk.shut(this))),
    ].filter((x): x is HTMLElement => !!x));
    // Under the tabs the bar is there for what it holds: the Library and the settings have nothing to put in it.
    if (tabs) this.head.hidden = !this.head.querySelector('button, .reads');
  }
}
/** The page a line is on. One that is only kept at the edge, or is not known, is on none: the Library. */
export const pageOf = (to: string): string => { const p = mem.lines.get(to.slice(2))?.page ?? ''; return p[0] === 'o' ? `l:${p.slice(2)}` : !p || p === 'edge' ? 'wall' : p; };
/** Where one is when nothing was asked for: the outline that was written in last. '' when there is none; never a day. */
export const home = (): string => { const [l] = lately(); return l ? `l:${l.id}` : ''; };
/** Whether a day has a page: only when something stands on it, caught with no outline chosen. */
const stands = (to: string): boolean => mem.page(to).some(({ line }) => line.words || line.things.length);

export class Desk implements Host {
  readonly el = h('main.desk');
  readonly panes: Pane[] = [];
  now!: Pane;
  readonly names = new Names((q) => this.can(q));
  readonly echoes = new Echoes(this);
  /** How tall it is, where one can choose: at the edge. */
  tall: { readonly whole: boolean; turn(): void } | null = null;
  /** What can be done here that goes by some words. */
  can: (q: string) => Can[] = () => [];
  guide: () => void = () => {};
  /** Told which places are open, for the edge to mark. */
  onPlace: (places: string[]) => void = () => {};
  /** The settings of this window: in the main window they stand in a tab. */
  looks: Looks | null = null;
  /** The tabs, in the main window: there everything that is opened is one of them, and nothing is beside. */
  tabs: Tabs | null = null;
  /** The panel beside the page in front, in the main window: the Library or the settings. */
  slot: Slot | null = null;
  /** The tabs over the page at the edge: the same list, shown there. */
  edgebar: EdgeBar | null = null;

  constructor(to = home()) {
    const main = new Pane(this, true);
    this.now = main;
    this.panes.push(main);
    this.el.append(main.el);
    main.show(to);
    mem.on((rows) => { for (const [, kind, id] of rows) if (kind === 'thing') { for (const p of this.panes) if (p.view.place === `t:${id}`) p.named(); } else for (const p of this.panes) if (kind === 'place' ? p.view.place === `l:${id}` : p.view.place === mem.lines.get(id)?.page && p.view.place[0] === 'l') p.named(); });
  }
  get main(): Pane { return this.panes[0]; }
  /** The sheet at the edge has room for one thing at a time. */
  private get slim(): boolean { return this.el.clientWidth < 760; }

  /** A new outline, the pencil in its name; or one with a name already, the pencil on its first line. */
  begin(name = ''): void { if (name) { this.go(`l:${newLibrary(name)}`, 'here', '', this.main); this.main.view.page?.begin(); return; } void fresh().then((id) => { this.go(`l:${id}`, 'here', '', this.main); this.main.view.page?.title(); }); }
  /** `inside`: it was pressed in what `from` shows, and not asked for from elsewhere. */
  go(to: string, how: 'here' | 'beside' | 'desk' = 'here', line = '', from: Pane = this.now, inside = false): void {
    if (to === 'new') { this.begin(); return; }
    // The date at the edge: the Library, grouped by date, in the main window. Nothing is made for it.
    if (to === 'when') { if (!this.tabs && edge()) { void edge()!.desk('when'); return; } groupWalls('time'); const open = this.panes.find((p) => p.view.wall); if (this.tabs) this.tabs.open('wall'); else if (open) open.view.wall!.input.focus(); else this.go('wall', 'here', '', this.main); return; }
    // “Saved for later” at the edge: the Library, at that part of it.
    if (to === 'later') { if (!this.tabs && edge()) { void edge()!.desk('later'); return; } const open = this.panes.find((p) => p.view.wall); if (this.tabs) this.tabs.open('wall'); else if (!open) this.go('wall', 'here', '', this.main); laterWalls(); return; }
    // A day is no page of its own: the Library says what was done on it. Only what was caught with no outline chosen stands on one.
    if (to[0] === 'd' && !stands(to)) { this.go('when'); return; }
    // The settings are a tab of the main window, from wherever they are asked for; in a browser they stand over the page.
    if (SETTINGS.test(to) && !this.tabs) { if (edge()) void edge()!.desk(to); else this.looks?.show(true, to as Leaf); return; }
    // A page of the web is never shown here; nor one that was, at a place kept from then.
    if (/^(web:)?(https?|mailto):/.test(to)) { this.web(to.replace(/^web:/, '')); return; }
    // A document of the hub's, by its address, or as it was found.
    if (/^h(ub)?:/.test(to)) { void this.hub(to.replace(/^h:/, 'hub:'), how, from, inside); return; }
    // A note of the hub's, by its name there: the passage it is on, when that is here.
    if (/^ann:/.test(to)) to = `t:${hubNote(to.slice(4))}`;
    if (to[0] === 'n' && !mem.lines.has(to.slice(2))) return;
    // What is said about an outline is under its name.
    if (to[0] === 'o') { const own = `l:${to.slice(2)}`; this.go(own, how, line, from, inside); this.panes.find((p) => p.view.place === own)?.view.page?.turn(to, 'notes', true); return; }
    if (to[0] === 't') { const t = mem.things.get(to.slice(2)); if (!t || t.gone) return; }
    if (this.tabs) { this.tabs.go(to, how, line, from, inside); return; }
    // At the edge every switch is in the one page: only a link followed inside it leaves a way back.
    if (this.slim || this.edgebar) { if (how === 'beside' && edge()) void edge()!.desk(this.places[0], to); else { if (this.edgebar && !inside) this.main.fresh(); this.main.show(to, { line, from: !this.edgebar || inside }); } return; }
    const writes = /^[dln]:/.test(to), side = this.panes.at(-1)!;
    // A page to write on goes where one writes; anything to look at comes up beside it.
    if (how === 'here' && writes && from.main) from.show(to);
    else if (how === 'here' && writes) this.main.show(to);
    else if (how === 'here' && !from.main) from.show(to, { line });
    else if (how === 'here' && this.panes.length > 1) this.panes[1].show(to, { line });
    else if (this.panes.length > 1 && (this.panes.length > 2 || this.el.clientWidth < 1500)) side.show(to, { line });
    else this.open(to, line);
  }
  private open(to: string, line = ''): void {
    const p = new Pane(this, false), bar = h('div.divide', { role: 'separator' }), before = this.panes.at(-1)!;
    bar.addEventListener('pointerdown', (e) => {
      bar.setPointerCapture(e.pointerId);
      const a = before.el, w0 = a.clientWidth, w1 = p.el.clientWidth, x0 = e.clientX;
      bar.onpointermove = (m) => { const d = Math.max(320 - w0, Math.min(w1 - 300, m.clientX - x0)); a.style.flex = `${w0 + d} 1 0`; p.el.style.flex = `${w1 - d} 1 0`; };
      bar.onpointerup = () => { bar.onpointermove = null; };
    });
    this.panes.push(p);
    this.el.append(bar, p.el);
    p.show(to, { line });
    this.now = p;
  }
  shut(p: Pane): void { if (this.slot?.holds(p)) { this.slot.shut(); return; } if (this.tabs) { this.tabs.shut(p); return; } if (p.main) return; p.close(); p.el.previousElementSibling?.remove(); p.el.remove(); this.panes.splice(this.panes.indexOf(p), 1); this.now = this.main; this.changed(); this.main.view.page?.view.focus(); }
  /** What is on it, side by side. */
  get places(): string[] { return this.panes.map((p) => p.view.place).filter(Boolean); }
  /** And whether what stands against the names has a room of its own: they are seen against that. */
  changed(): void { this.tabs?.draw(); this.el.toggleAttribute('data-roomed', !!(this.tabs ? this.main : this.panes.at(-1)!).view.room); this.onPlace(this.places); }

  /** Everything, to look through or to find in. */
  find(q = ''): void {
    // In the main window the panel beside the page: asked for again with nothing while one is in its field, it shuts.
    if (this.tabs) { const w = this.slot?.which === 'wall' && this.panes.find((p) => p.view.wall)?.view.wall; if (w && !q && document.activeElement === w.input) this.slot!.shut(); else this.tabs.open(q ? `wall:${q}` : 'wall'); return; }
    // At the edge its tab there: the page is narrow, and shows the Library instead of what it showed.
    if (this.edgebar) { this.edgebar.show('wall', q); return; }
    if (edge()) { void edge()!.desk(q ? `wall:${q}` : 'wall'); return; }
    const open = this.panes.find((p) => p.view.wall);
    if (open) { if (q) { open.view.wall!.input.value = q; void open.view.wall!.look(); } if (document.activeElement === open.view.wall!.input && !q) { if (!open.goBack()) this.shut(open); return; } open.view.wall!.input.focus(); open.view.wall!.input.select(); return; }
    this.go(q ? `wall:${q}` : 'wall', 'here', '', this.main);
  }
  /** The page one was writing on last, for what is put on it from beside. */
  private get writing(): Page | undefined { return (this.now.main ? this.now : this.main).view.page ?? this.main.view.page; }
  async put(keys: string[]): Promise<void> {
    const p = this.writing;
    if (!p) return;
    const things = await Promise.all(keys.filter((k) => /^[th]/.test(k)).map((k) => (k[0] === 't' ? k.slice(2) : takeUrl(`hub:${k.slice(2)}`)))), rest = keys.filter((k) => !/^[th]/.test(k));
    if (things.length) p.addThings(things);
    for (const k of rest) p.view.dispatch(p.view.state.tr.replaceSelectionWith(p.view.state.schema.nodes.place.create({ to: k })));
    p.focus();
  }

  /** Words of what one reads, for the page one writes on: under what is being looked up, or where the pencil lies. */
  take(c: Carry): void {
    if (edge()) { void edge()!.caught(c); return; }
    if (mem.errand) { void found(c); return; }
    const to = this.main.view.page?.place ?? '';
    void caught(c, { page: /^[ld]:/.test(to) ? to : `d:${dayOf(Date.now())}`, line: '' });
  }

  /** An address of the web, or of somebody's mail: in one's own browser, wherever it was pressed. */
  web(url: string): void { outside(url); }
  /** Look something up, in one's own browser. Where it was met is remembered: what is sent or dragged back from there lands under it. */
  lookUp(words: string, met?: Met): void { if (met) seek(words, met); this.web(asking(words)); }
  seek(over: { x: number; y: number }): void {
    const from = getSelection()!.anchorNode, under = document.elementFromPoint(over.x, over.y), pane = this.panes.find((p) => p.el.contains(from) && String(getSelection()).trim()) ?? (this.now.view.page?.view.hasFocus() ? this.now : this.panes.find((p) => p.el.contains(under))) ?? this.now, asks = pane.view.wall?.input.value.trim();
    if (asks) this.lookUp(asks); else ask(pane.view.page, over, (words, met) => this.lookUp(words, met));
  }
  /** Back from it: the pencil on a fresh line after what was found; with nothing found, just where it was. */
  resume({ page, line, last, at }: Errand): void {
    const place = page[0] === 'o' ? `l:${page.slice(2)}` : page, on = (): Pane | undefined => this.panes.find((p) => p.view.place === place);
    if (!on()) this.go(line ? `n:${line}` : page, 'here', '', this.main);
    const p = on()?.view.page;
    if (last) p?.after(last); else if (at) p?.write(at);
  }
  /** Someone wants to write there: on a section of what is open now, or on some words of it. */
  meet(to: string, on?: Spot): void { if (on) this.panes.find((p) => p.view.place === to)?.view.page?.meet(on); }
  /** A document of the hub's, at one of its headings. */
  private async hub(address: string, how: 'here' | 'beside' | 'desk', from: Pane, inside = false): Promise<void> {
    if (!this.tabs && this.slim && how === 'beside' && edge()) { void edge()!.desk(this.places[0], address); return; }
    const id = await takeUrl(address).catch((e: Error) => { from.says(e.message); return ''; }), { slug } = hubAt(address)!;
    if (!id) return;
    this.go(`t:${id}`, how, '', from, inside);
    if (slug) this.panes.find((p) => p.view.place === `t:${id}`)?.view.page?.toPart(slug, { own: true });
  }

  /** The viewers open in this window, where it has no app around it to give each a window of its own: the last is in front. */
  readonly flies: Flyout[] = [];
  /** The viewer that has the keys. */
  get fly(): Flyout | null { const a = document.activeElement; return this.flies.find((f) => f.el.contains(a)) ?? null; }
  /**
   * One item in a viewer: a small window of its own, beside what was pressed, that stays until it is closed. Asked for
   * again, another one opens (never in place of one that is open). In the app it is a floating window (edge.ts).
   */
  view(id: string, from: From, host = this.now.host): void {
    const t = mem.things.get(id), e = edge();
    if (!t || t.gone) return;
    if (e) { void e.view(id, onScreen(from, id)); return; }
    oldest(this.flies)?.close();
    const fly = new Flyout(id, from, host, () => { const i = this.flies.indexOf(fly); if (i >= 0) this.flies.splice(i, 1); });
    // Pressed anywhere, it is in front and the keys are its own.
    const front = (): void => { if (!this.flies.includes(fly)) return; if (!fly.el.contains(document.activeElement)) fly.el.focus({ preventScroll: true }); const i = this.flies.indexOf(fly); this.flies.splice(i, 1); this.flies.push(fly); this.flies.forEach((f, k) => { f.el.style.zIndex = String(30 + k); }); };
    fly.el.addEventListener('pointerdown', front, true); fly.el.addEventListener('focusin', front);
    fly.open(this.el, this.flies.map((f) => f.box));
    this.flies.push(fly); front();
  }
  /** What was asked for is under the viewers: one that fills the window is small again. */
  rest(): void { for (const f of this.flies) f.fill(false); }
  /** More from where an item is from: the Library by source, at that source's shelf; of something by someone, what is by them. */
  more(id: string): void {
    const t = mem.things.get(id);
    if (!t) return;
    const { site, by } = sourceOf(t);
    localStorage.setItem('wall by', 'source'); localStorage.setItem('wall to', site || ':here');
    this.rest();
    if (this.tabs) this.tabs.open(by ? `wall:${by}` : 'wall');
    else if (edge()) { void edge()!.desk(by ? `wall:${by}` : 'wall'); return; }
    else { const open = this.panes.find((p) => p.view.wall); if (open) { open.view.wall!.input.value = by; void open.view.wall!.look(); } else this.go(by ? `wall:${by}` : 'wall', 'here', '', this.main); }
    seekWalls();
  }

  /** Take back the last thing done, whatever it was, and put the pencil back where it was. */
  undo(again = false): void {
    const at = mem.undo(again);
    if (!at) return;
    this.write(at);
  }
  write(at: Caret, first = ''): void { for (const p of this.panes) if (p.view.page?.view.dom.querySelector(`[data-line="${CSS.escape(at.line)}"]`)) { p.view.page.write(at, first); return; } }

  /** Pasted with no pencil anywhere: on what is selected of what one reads, or at the end of the page one is looking at. */
  paste(e: ClipboardEvent, over: { x: number; y: number }): void {
    const under = document.elementFromPoint(over.x, over.y), pane = this.panes.find((p) => p.el.contains(under)) ?? this.now, p = this.panes.map((x) => x.view.page).find((x) => x?.aimed()) ?? (pane.view.wall ? this.main.view.page : pane.view.page) ?? this.main.view.page;
    if (!p) return;
    if (!p.aimed()) p.write();
    p.paste(e);
  }
  /** A key was pressed and nothing was being written in: it goes where one is looking. */
  type(first: string, over: { x: number; y: number }): void {
    const under = document.elementFromPoint(over.x, over.y), pane = this.panes.find((p) => p.el.contains(under)) ?? this.now, page = pane.view.page, theirs = elsewhere(under, '.theirs'), on = page?.chosen() ?? (theirs && page?.view.dom.contains(theirs) ? { key: theirs.dataset.key!, ...over } : null);
    if (on) { page!.noteAt(on, first); return; }
    const p = (pane.view.wall ? this.main.view.page : page) ?? this.main.view.page;
    p?.write(null, first);
  }
}

/** Names, offered by the caret as one is typed: libraries, things, lines. The one chosen stands in the words. After “/” it is what can be done there. */
class Names {
  private box = h('div.names', { hidden: true });
  private done: ((to: string | null, go?: () => void) => void) | null = null;
  private page: Page | null = null;
  private sign: '#' | '/' = '#';
  private all: { to: string; name: string; hue?: number; face?: string; says?: string; go?: () => void }[] = [];
  private i = 0;
  private can: (q: string) => Can[];
  constructor(can: (q: string) => Can[]) {
    this.can = can;
    document.addEventListener('keydown', (e) => {
      if (this.box.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { this.i = (this.i + (e.key === 'ArrowDown' ? 1 : -1) + this.all.length) % this.all.length; this.draw(); } else if (e.key === 'Enter' || e.key === 'Tab') this.choose(this.i); else if (e.key === 'Escape') this.close(null); else return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    document.addEventListener('keyup', (e) => { if (!this.box.hidden && !/^(Arrow(Up|Down)|Shift|Control|Alt|Meta)$/.test(e.key)) this.look(); });
    document.addEventListener('pointerdown', (e) => { if (!this.box.hidden && !this.box.contains(e.target as Node)) this.close(null); }, true);
  }
  /** What is given back puts them away again. */
  open(page: Page, sign: '#' | '/', at: DOMRect, done: (to: string | null, go?: () => void) => void): () => void {
    if (!this.box.hidden) this.close(null);
    this.page = page; this.sign = sign; this.done = done; this.i = 0; this.was = '';
    this.box.classList.toggle('signs', sign === '/');
    document.body.append(this.box);
    this.box.hidden = false;
    const low = at.bottom + 260 > innerHeight;
    this.box.style.left = `${Math.min(at.left, innerWidth - 270)}px`; this.box.style.top = low ? 'auto' : `${at.bottom + 6}px`; this.box.style.bottom = low ? `${innerHeight - at.top + 6}px` : 'auto';
    this.look();
    return () => { if (this.done === done) this.close(null); };
  }
  private was = '';
  private look(): void {
    const q = this.page?.sinceSign(this.sign);
    if (q === null || q === undefined) { this.close(null); return; }
    if (q !== this.was) { this.was = q; this.i = 0; }
    if (this.sign === '/') { this.doing(q); return; }
    const want = q.toLowerCase(), libs = [...mem.libraries.values()].filter((l) => !l.gone && l.name.toLowerCase().includes(want)).sort((a, b) => Number(b.name.toLowerCase().startsWith(want)) - Number(a.name.toLowerCase().startsWith(want))).slice(0, 7).map((l) => ({ to: `l:${l.id}`, name: l.name, hue: hueOf(l) }));
    const things = want.length < 2 ? [] : [...mem.things.values()].filter((t) => !t.gone && nameOf(t).toLowerCase().includes(want)).sort((a, b) => b.made - a.made).slice(0, 5).map((t) => ({ to: `t:${t.id}`, name: cut(nameOf(t), 60) }));
    const make = want && !libs.some((l) => l.name.toLowerCase() === want.trim()) ? [{ to: `new:${q.trim()}`, name: `New outline “${q.trim()}”` }] : [];
    // In an outline, what stands in it and what was written on that are the nearest to hand.
    const here = this.page!.place, own = here[0] === 'l' && want.length !== 1 ? here : '', has = (s: string): boolean => s.toLowerCase().includes(want), notes = own ? life(mem, own).filter((s) => s.how === 'part' && s.words && has(plain(s.words))) : [], face = (id: string): string => smallOf(mem.things.get(id)!) || '';
    const said = notes.slice(0, 6).map((s) => ({ to: `n:${s.line}`, name: cut(plain(s.words, placeName), 80), face: face(s.part!) }));
    const inside = !own || want ? [] : [...new Set(mem.page(own).flatMap(({ line }) => line.things))].flatMap((id) => { const t = mem.things.get(id); return t && !t.gone ? [{ to: `t:${id}`, name: cut(nameOf(t), 60), face: face(id) }] : []; }).slice(0, 8);
    this.all = want ? [...libs, ...said, ...things.map((t) => ({ ...t, face: face(t.to.slice(2)) })), ...make] : [...said, ...inside, ...libs];
    this.i = Math.min(this.i, Math.max(0, this.all.length - 1));
    this.box.hidden = !this.all.length && q.length > 24;
    this.draw();
  }
  /** What the line can become and what can be put in it; with some words typed, anything else that goes by them, too. */
  private doing(q: string): void {
    const own = q ? named({ line: IN_A_LINE.map((x) => ({ ...x, go: () => {} })) }, q, 8) : IN_A_LINE, had = new Set(own.map((x) => x.name));
    this.all = [...own.map((x) => { const { act, sign, keys, name } = x as (typeof IN_A_LINE)[0]; return { to: act, name, says: sign ?? (keys && keyed(keys)) }; }), ...(q.length > 1 ? this.can(q).filter((c) => !had.has(c.name)).slice(0, 4).map((c) => ({ to: 'go', name: c.name, says: c.keys, go: c.go })) : [])];
    if (!this.all.length) { this.close(null); return; }
    this.i = Math.min(this.i, this.all.length - 1);
    this.draw();
  }
  private draw(): void { this.box.replaceChildren(...(this.all.length ? this.all.map((x, i) => h('button', { class: `${i === this.i ? 'on' : ''}${x.hue === undefined ? '' : ' lib'}`, style: x.hue === undefined ? undefined : { '--h': String(x.hue) }, onpointerdown: (e: Event) => { e.preventDefault(); this.choose(i); } }, x.face ? h('img', { src: x.face, alt: '' }) : null, ink(x.name), x.says ? h('code', null, ink(x.says)) : null)) : [h('p', null, ink('Type a name'))])); this.box.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
  private choose(i: number): void {
    const x = this.all[i];
    if (!x) { this.close(null); return; }
    if (!x.to.startsWith('new:')) { this.close(x.to, x.go); return; }
    const id = newLibrary(x.to.slice(4), true);
    this.close(`l:${id}`);
  }
  private close(to: string | null, go?: () => void): void { this.box.hidden = true; const f = this.done; this.done = null; f?.(to, go); }
}
import { between, newId } from '../core/bits.ts';
export function newLibrary(name: string, goes = false): string {
  const id = newId(), last = [...mem.libraries.values()].reduce<string | null>((a, l) => (a === null || l.pos > a ? l.pos : a), null);
  mem.change([['place', id, { name: squash(name), pos: between(last, null), made: Date.now() }]], { goes });
  return id;
}

/** What was kept before on the same thing as the line being written, in the margin beside it, quietly. */
class Echoes {
  private box = h('aside.echoes', { hidden: true });
  private desk: Desk;
  private turn = 0;
  constructor(desk: Desk) {
    this.desk = desk;
    this.box.addEventListener('click', (e) => { const k = elsewhere(e.target, '[data-to]')?.dataset.to; if (k) desk.go(k, k[0] === 'n' ? 'beside' : 'here'); });
    this.box.addEventListener('dragstart', (e) => { const k = elsewhere(e.target, '[data-to]')?.dataset.to; if (k) pickUp(e, k[0] === 't' ? { lines: [], things: [k.slice(2)] } : { lines: [], things: [], place: k }); });
  }
  async rested(page: Page, line: string, words: string, el: HTMLElement): Promise<void> {
    const turn = ++this.turn;
    if (!words) { this.box.hidden = true; return; }
    if (page.el.classList.contains('narrow') || page.reads.length) return;
    const l0 = mem.lines.get(line), not = [`n:${line}`, ...mem.page(l0?.page ?? '').flatMap(({ line: l }) => [`n:${l.id}`, ...l.things.map((t) => `t:${t}`)])];
    const hits = await (await fetch('/api/near', { method: 'POST', body: JSON.stringify({ text: words, not }) })).json() as Found[];
    // The same words kept twice are said once, and what one has just written is not told back.
    const told = new Set([squash(words).toLowerCase()]), own = hits.filter((x) => { if (x.key[0] === 'h') return false; const s = (x.key[0] === 't' ? nameOf(mem.things.get(x.key.slice(2))!) : wordsOf(mem.lines.get(x.key.slice(2)))).toLowerCase(); return s && !told.has(s) && told.add(s); }), some = [...own.slice(0, 3), ...hits.filter((x) => x.key[0] === 'h')].slice(0, 4);
    if (turn !== this.turn || !some.length || !el.isConnected) return;
    // Loose notes stand in the same margin: they are one's own, and come first.
    const r = el.getBoundingClientRect(), box = page.el.getBoundingClientRect(), col = el.parentElement!.getBoundingClientRect(), room = box.right - col.right - 36;
    if (room < 130 || [...page.el.querySelectorAll('.loose')].some((x) => { const l = x.getBoundingClientRect(); return l.right > col.right && l.bottom > r.top - 10 && l.top < r.top + 200; })) return;
    this.box.replaceChildren(...some.flatMap((x) => {
      if (x.key[0] === 'h') return [h('div', { 'data-to': x.key }, h('p', null, ink(cut(x.part || x.title || '', 90))), h('small', null, ink(x.part ? cut(x.title ?? '', 60) : 'in the hub')))];
      const id = x.key.slice(2), t = x.key[0] === 't' ? mem.things.get(id) : undefined, l = x.key[0] === 'n' ? mem.lines.get(id) : undefined;
      if (!t && !l) return [];
      return [h('div', { 'data-to': x.key, draggable: 'true' }, t && smallOf(t) ? tiny(t) : null, h('p', null, ink(cut(t ? nameOf(t) : wordsOf(l), 90))), h('small', null, ink(t ? fromOf(t) : l!.page[0] === 'd' ? dayName(l!.page.slice(2)) : placeName(l!.page))))];
    }));
    page.el.append(this.box);
    this.box.style.top = `${r.top - box.top + page.el.scrollTop}px`; this.box.style.left = `${col.right - box.left + 26}px`; this.box.style.width = `${Math.min(210, room)}px`;
    this.box.hidden = false;
  }
}
export { cmd, player };
