// What a line of code is for, under it: a formula, set as one would write it; or what the turtle draws when it is told
// those words. It changes with every letter, and with every number that is pulled.
import { draw, type Drawing } from '../core/turtle.ts';
import { h, ink } from './draw.ts';
import { set } from './maths.ts';

export interface Made { kind: 'maths' | 'turtle'; el: HTMLElement; say(text: string): void }
export const make = (kind: Made['kind']): Made => (kind === 'maths' ? maths() : turtle());

function maths(): Made {
  const el = h('div.made.formula', { contenteditable: 'false' });
  let last = '';
  // While it cannot be understood, as one writes, what it was a moment ago stays.
  return { kind: 'maths', el, say: (text) => { const now = h('div'); set(now, text.trim(), true); const odd = now.classList.contains('odd'); el.classList.toggle('odd', odd); if (!odd) { last = text; el.replaceChildren(...now.childNodes); } else if (!last) el.replaceChildren(); } };
}

/** Drawn in the colours there are: when those change, every drawing is drawn again. */
const drawn = new Set<() => void>();
let colours = '';
const looked = (): void => { const css = getComputedStyle(document.documentElement), now = `${css.color} ${css.getPropertyValue('--accent')} ${css.getPropertyValue('--ink')}`; if (now === colours) return; colours = now; for (const f of [...drawn]) f(); };
new MutationObserver(() => requestAnimationFrame(looked)).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-night', 'data-bare', 'data-mine'] });

const TALL = 420;
function turtle(): Made {
  const canvas = h('canvas'), wrong = h('p'), el = h('div.made.turtle', { contenteditable: 'false', title: 'Press to see it drawn' }, canvas, wrong);
  let now: Drawing | null = null, going = 0, scale = 1;
  const show = (upto = now?.steps.length ?? 0): void => {
    if (!now) return;
    const { box, steps, says, fills } = now, all = upto >= steps.length, room = Math.max(120, el.clientWidth || 400), pad = 14, w = box.w + pad * 2, tall = box.h + pad * 2, by = Math.min(1, room / w, TALL / tall), dpr = devicePixelRatio || 1, css = getComputedStyle(el);
    if (canvas.width !== Math.round(w * by * dpr) || canvas.height !== Math.round(tall * by * dpr) || scale !== by) { canvas.width = Math.round(w * by * dpr); canvas.height = Math.round(tall * by * dpr); canvas.style.width = `${w * by}px`; canvas.style.height = `${tall * by}px`; scale = by; }
    const c = canvas.getContext('2d')!, own = css.color;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.setTransform(by * dpr, 0, 0, by * dpr, (pad - box.x) * by * dpr, (pad - box.y) * by * dpr);
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (all) for (const f of fills) { c.fillStyle = own; if (f.colour) c.fillStyle = f.colour; c.beginPath(); f.points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); }
    // One stroke for as long as its colour and width are the same.
    let open = false, was = steps[0];
    const end = (): void => { if (open) c.stroke(); open = false; };
    for (let i = 1; i < Math.min(upto, steps.length); i++) {
      const s = steps[i], from = steps[i - 1];
      if (s.draws) { if (!open || s.colour !== was.colour || s.width !== was.width) { end(); c.beginPath(); c.moveTo(from.x, from.y); c.strokeStyle = own; if (s.colour) c.strokeStyle = s.colour; c.lineWidth = s.width; open = true; was = s; } c.lineTo(s.x, s.y); } else if (s.x !== from.x || s.y !== from.y) end();
    }
    end();
    if (all) for (const s of says) { c.fillStyle = own; if (s.colour) c.fillStyle = s.colour; c.font = `14px ${css.fontFamily}`; c.fillText(s.text, s.x, s.y); }
    // Where it is, and which way it looks.
    const at = steps[Math.min(upto, steps.length) - 1], a = at.heading * Math.PI / 180;
    c.save(); c.translate(at.x, at.y); c.rotate(a); c.beginPath(); c.moveTo(0, -9); c.lineTo(5.5, 5); c.lineTo(0, 2.2); c.lineTo(-5.5, 5); c.closePath(); c.fillStyle = css.getPropertyValue('--accent') || own; c.fill(); c.restore();
  };
  const play = (): void => {
    if (going) { cancelAnimationFrame(going); going = 0; show(); return; }
    const all = now?.steps.length ?? 0, long = Math.max(700, Math.min(9000, all * 45)), began = performance.now();
    const next = (): void => { const part = (performance.now() - began) / long; if (part >= 1 || !el.isConnected) { going = 0; show(); return; } show(Math.max(1, Math.ceil(part * all))); going = requestAnimationFrame(next); };
    going = requestAnimationFrame(next);
  };
  el.addEventListener('mousedown', (e) => e.preventDefault());
  canvas.addEventListener('click', play);
  const again = (): void => { if (!el.isConnected) { drawn.delete(again); return; } if (!going) show(); };
  drawn.add(again);
  new ResizeObserver(() => { if (!going) show(); }).observe(el);
  return { kind: 'turtle', el, say: (text) => { cancelAnimationFrame(going); going = 0; now = draw(text); wrong.replaceChildren(now.wrong ? ink(now.wrong) : ''); wrong.hidden = !now.wrong; show(); } };
}
