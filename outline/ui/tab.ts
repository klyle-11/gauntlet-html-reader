// All of it on one page, in a browser's tab: the desk, and the edge at its side.
import { dayOf } from '../core/bits.ts';
import { heeds, inSight, outOfSight } from './apps.ts';
import { Desk } from './desk.ts';
import { h } from './draw.ts';
import { over } from './errand.ts';
import { keys } from './keys.ts';
import { Looks } from './looks.ts';
import { mem } from './memory.ts';
import { player } from './player.ts';
import { Strip, unhand } from './strip.ts';

export function begin(to?: string): void {
  const desk = new Desk(to), peek = h('div.peek', { hidden: true }), looks = new Looks(), strip = new Strip({ go: (where, how) => { if (where === 'wall') desk.find(); else if (where === 'sought') { const e = mem.errand; over(); if (e) desk.resume(e); } else if (where === 'looks' || where === 'where') looks.show(!looks.open(where), where); else desk.go(where, how, '', desk.main); }, lend: (where) => desk.go(where, 'here', '', desk.main) });
  const seen = (again = false): void => inSight(document.hidden ? [] : desk.places, again);
  desk.onPlace = (places) => { strip.mark(places); seen(); };
  addEventListener('focus', () => seen(true)); document.addEventListener('visibilitychange', () => seen(true)); addEventListener('pagehide', outOfSight);
  heeds(({ at, on }) => { looks.show(false); desk.go(at, 'here', '', desk.main); desk.meet(at, on); });
  strip.onPeek = (what, tab, takes = false) => {
    peek.hidden = !what;
    peek.classList.toggle('takes', takes);
    if (!what || !tab) return;
    peek.replaceChildren(what);
    const r = tab.getBoundingClientRect(), tall = peek.offsetHeight;
    peek.style.top = `${Math.max(10, Math.min(innerHeight - tall - 10, r.top + r.height / 2 - Math.min(tall / 2, 80)))}px`;
  };
  document.body.append(desk.el, strip.el, peek, looks.el, player.dock);
  strip.mark([to ?? `d:${dayOf(Date.now())}`]); seen(true);
  keys(desk, looks);
  (window as unknown as { outline: unknown }).outline = { desk, strip, mem, player, looks, unhand };
}
