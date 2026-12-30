// Where small pictures are made: of a picture, a moment of a film, the first page of a PDF, the shape of a sound. And its
// colours, so that things are found by them. One at a time, when nothing else is going on.
import { cut } from '../core/bits.ts';
import type { Thing } from '../core/model.ts';
import { oklab } from './levels.mjs';
import { mem } from './memory.ts';
import { readable } from './read.ts';
import { wholeOf } from './things.ts';

const WIDE = 720;
let working = false, more = false;
export async function work(): Promise<void> {
  if (working) { more = true; return; }
  working = true;
  try {
    for (;;) {
      more = false;
      const { id, face, kind } = await (await fetch('/api/make')).json() as { id?: string; face?: boolean; kind?: string };
      if (!id) { if (more) continue; break; }
      await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(0), { timeout: 400 }) : setTimeout(r, 30)));
      const t = mem.things.get(id);
      // A page looked at once more only to know how large its picture is keeps the small one it has, when that cannot be told.
      if (t) await make(t, face ?? false, kind ?? t.kind).catch(() => (face && t.kind === 'page' && t.thumb > 1 && !t.w ? undefined : send(id, null, {})));
    }
  } finally { working = false; }
}

async function send(id: string, canvas: HTMLCanvasElement | null, said: Record<string, unknown>): Promise<void> {
  const blob = canvas && await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', .84));
  await fetch(`/small/${id}`, { method: 'POST', headers: { 'x-said': JSON.stringify(said) }, body: blob ?? new Blob() });
}

async function make(t: Thing, face: boolean, kind: string): Promise<void> {
  if (kind === 'page' || kind === 'doc') void tell(t);
  if (kind === 'film' && !face) {
    const { canvas, secs, w, h } = await frame(`/thing/${t.id}`);
    return send(t.id, canvas, { tint: tints(canvas), secs, w, h });
  }
  if (kind === 'sound') { const { canvas, secs } = await wave(`/thing/${t.id}`); return send(t.id, canvas, { secs, w: 4, h: 1 }); }
  if (kind === 'pdf') { const { firstPage } = await import('./pdf.ts'); const { canvas, text } = await firstPage(`/thing/${t.id}`); await fetch(`/api/says?id=${t.id}`, { method: 'POST', body: text }); return send(t.id, canvas, { tint: tints(canvas), w: canvas.width, h: canvas.height }); }
  if (kind !== 'picture' && !face) return send(t.id, null, {});
  const img = new Image();
  img.src = face ? `/face/${t.id}` : wholeOf(t);
  await img.decode();
  // How large the picture a page came with is, is known from here on: the page then draws it as a picture, or small beside its name.
  const canvas = fit(img, img.naturalWidth, img.naturalHeight);
  await send(t.id, canvas, { tint: tints(canvas), ...(kind === 'picture' || kind === 'film' || face ? { w: img.naturalWidth, h: img.naturalHeight } : {}) });
}

function fit(from: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const k = Math.min(1, WIDE / Math.max(w, h * .75)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A frame of a film that shows something: a little way in, and not a black one. */
async function frame(src: string): Promise<{ canvas: HTMLCanvasElement; secs: number; w: number; h: number }> {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = src;
  const on = (name: string): Promise<void> => new Promise((done, fail) => { const t = setTimeout(() => fail(new Error('slow')), 15_000); v.addEventListener(name, () => { clearTimeout(t); done(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); fail(new Error('cannot be played')); }, { once: true }); });
  try {
    await on('loadeddata');
    const secs = Number.isFinite(v.duration) ? v.duration : 0;
    let canvas = fit(v, v.videoWidth, v.videoHeight);
    for (const at of [Math.min(3, secs * .1), secs * .3, secs * .5]) {
      const there = on('seeked');
      v.currentTime = at;
      await there;
      canvas = fit(v, v.videoWidth, v.videoHeight);
      if (tints(canvas).some((c) => oklab(c)[0] > .3)) break;
    }
    return { canvas, secs: Math.round(secs * 10) / 10, w: v.videoWidth, h: v.videoHeight };
  } finally { v.removeAttribute('src'); v.load(); }
}

/** The shape of a sound: how loud it is from beginning to end. */
async function wave(src: string): Promise<{ canvas: HTMLCanvasElement; secs: number }> {
  const got = await fetch(src);
  if (Number(got.headers.get('content-length')) > 60 << 20) throw new Error('long');
  const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await got.arrayBuffer()), data = sound.getChannelData(0), n = 160, step = Math.floor(data.length / n), canvas = document.createElement('canvas'), g = canvas.getContext('2d')!;
  canvas.width = 640; canvas.height = 160;
  g.fillStyle = '#8a8377';
  for (let i = 0; i < n; i++) { let top = 0; for (let j = i * step; j < (i + 1) * step; j += 7) top = Math.max(top, Math.abs(data[j])); const tall = Math.max(3, top * 150); g.beginPath(); g.roundRect(i * 4, 80 - tall / 2, 2.4, tall, 1.2); g.fill(); }
  return { canvas, secs: sound.duration };
}

/** What a page or document says goes to the finder, so that it is found by any of its words; how it begins is shown on the wall. */
export async function tell(t: Thing): Promise<void> {
  const said = await readable(t).catch(() => null);
  if (said && !t.about) { const first = said.filter((b) => !b.level && b.text.length > 30).slice(0, 3).map((b) => b.text).join(' '); if (first) mem.change([['thing', t.id, { about: cut(first, 400) }]], { keep: false }); }
  if (said) await fetch(`/api/says?id=${t.id}`, { method: 'POST', body: said.map((b) => b.text).join('\n') });
}

/** The colours of a picture, the most of it first: near ones are counted together, and a small bright one still counts. */
export function tints(canvas: HTMLCanvasElement): string[] {
  const n = 64, c = document.createElement('canvas');
  c.width = n; c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(canvas, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data, bins = new Map<string, { n: number; l: number[]; rgb: number[] }>();
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const hex = `#${[0, 1, 2].map((k) => px[i + k].toString(16).padStart(2, '0')).join('')}`, [l, a, b] = oklab(hex), key = `${Math.round(l * 7)},${Math.round(a * 22)},${Math.round(b * 22)}`;
    const bin = bins.get(key) ?? { n: 0, l: [0, 0, 0], rgb: [0, 0, 0] };
    bin.n++; [l, a, b].forEach((x, k) => { bin.l[k] += x; }); [0, 1, 2].forEach((k) => { bin.rgb[k] += px[i + k]; });
    bins.set(key, bin);
  }
  const all = [...bins.values()].map((b) => ({ n: b.n, l: b.l.map((x) => x / b.n), hex: `#${b.rgb.map((x) => Math.round(x / b.n).toString(16).padStart(2, '0')).join('')}` }));
  const out: typeof all = [];
  while (out.length < 6 && all.length) {
    const worth = (x: (typeof all)[0]): number => x.n * (1 + 260 * Math.hypot(x.l[1], x.l[2]) ** 2), best = all.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    all.splice(all.indexOf(best), 1);
    if (best.n > n * n * (Math.hypot(best.l[1], best.l[2]) > .07 ? .002 : .008) && !out.some((o) => Math.hypot(...o.l.map((x, k) => (x - best.l[k]) * (k ? 1.6 : 1))) < .1)) out.push(best);
  }
  return out.map((o) => o.hex);
}
