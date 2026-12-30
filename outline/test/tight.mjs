// How far a colour reaches past the words that stand on it. A colour is an area with room of its own, and those are named
// here; or it is behind words, and then it is as wide and as high as the letters, square, and nothing more.

/** A page, a card, a panel, a picture. */
const AREAS = '.pane, .flyout, .flyhead, .flynotes, .flystrip, .pane > .head, .leaves button, .where-kept :is(.home, section, .route, button), .paper, .page:not(.thing), .peek, .looks, .leaves, .names, .tools, .itemacts, .findbar, .tile, .dock, .asking, .shelf > button, .viewer, .float, .then, .then > .time, .nofilm, .screen, .film, .strip, .desk, .pdfpage, .tabbar, .tabstop, .hold, .cardname';

/** Runs in the page. Every colour in sight with words on it that has room around them, more than `most` pixels, or round corners. */
function past([areas, most]) {
  const colour = (el) => getComputedStyle(el).backgroundColor, clear = (c) => c === 'transparent' || c === 'rgba(0, 0, 0, 0)' || / \/ 0\)$/.test(c), out = [], painted = new Set();
  const hidden = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < .02) return true; } return false; };
  const under = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (!clear(colour(e))) return colour(e); return ''; };
  const named = (el) => { const all = []; for (let e = el; e && e !== document.body && all.length < 4; e = e.parentElement) all.unshift([e.tagName.toLowerCase(), ...e.classList].join('.')); return all.join(' > '); };
  const letters = (el) => { const all = [...el.querySelectorAll('svg, img, input, .mark')].map((x) => x.getBoundingClientRect()), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange(); for (let t = walk.nextNode(); t; t = walk.nextNode()) if (t.data.trim()) { r.selectNodeContents(t); all.push(...r.getClientRects()); } return all.filter((x) => x.width > .5 && x.height > .5); };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (!t.data.trim() || t.parentElement.closest('script, style, noscript, .textLayer')) continue;
    let el = t.parentElement;
    while (el && el !== document.body && clear(colour(el))) el = el.parentElement;
    if (el && el !== document.body && !el.matches(areas)) painted.add(el);
  }
  for (const el of painted) {
    if (hidden(el) || colour(el) === under(el)) continue;
    const all = letters(el), s = getComputedStyle(el), room = [0, 0, 0, 0];
    // Words in a line have their colour piece by piece, wherever the line breaks; of the rest it is one box around all of them.
    for (const b of s.display === 'inline' ? el.getClientRects() : [el.getBoundingClientRect()]) {
      const on = s.display === 'inline' ? all.filter((x) => x.left < b.right + 1 && x.right > b.left - 1 && x.top < b.bottom && x.bottom > b.top) : all;
      if (on.length && b.width > .5) [Math.min(...on.map((x) => x.top)) - b.top, b.right - Math.max(...on.map((x) => x.right)), b.bottom - Math.max(...on.map((x) => x.bottom)), Math.min(...on.map((x) => x.left)) - b.left].forEach((x, i) => { room[i] = Math.max(room[i], x); });
    }
    const round = Math.max(...['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map((k) => parseFloat(s[`border${k}Radius`]) || 0));
    if (Math.max(...room) > most || round) out.push(`${named(el)} “${el.textContent.trim().slice(0, 40)}” has ${room.map((x) => Math.round(x * 10) / 10).join(' ')} around it${round ? `, and corners of ${round}` : ''}`);
  }
  // The signs the page writes by itself, a point or a number before a line: as they would be if they were letters in it.
  const probe = document.body.appendChild(document.createElement('span')); probe.style.cssText = 'position:fixed;left:0;top:0;white-space:pre;visibility:hidden';
  for (const el of document.querySelectorAll('body *')) for (const which of ['::before', '::after']) {
    const s = getComputedStyle(el, which), says = /^"(.+)"$/.exec(s.content)?.[1];
    if (!says?.trim() || clear(s.backgroundColor) || s.display === 'inline' || s.display === 'none' || el.matches(areas) || hidden(el) || Number(s.opacity) < .02) continue;
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariantNumeric', 'letterSpacing', 'writingMode', 'lineHeight']) probe.style[k] = s[k];
    probe.textContent = says; const r = document.createRange(); r.selectNodeContents(probe); const box = r.getBoundingClientRect(), w = parseFloat(s.width) - box.width, tall = parseFloat(s.height) - box.height;
    const pad = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((k) => parseFloat(s[k]) || 0), round = parseFloat(s.borderTopLeftRadius) || 0;
    if (w > most * 2 || tall > most * 2 || Math.max(...pad) > most || round) out.push(`${named(el)} ${which} “${says}” is ${Math.round(w * 10) / 10} wider and ${Math.round(tall * 10) / 10} higher than its letters${Math.max(...pad) ? `, with ${pad.join(' ')} around it` : ''}${round ? `, and corners of ${round}` : ''}`);
  }
  probe.remove();
  return [...new Set(out)];
}
export const tight = (page, most = 1.2) => page.evaluate(past, [AREAS, most]);
