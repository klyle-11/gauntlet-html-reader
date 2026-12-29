// A table one can write in, where it stands. Tab goes to the next cell and Enter to the one below; past the last there is
// a new row. What begins with "=" is worked out: a total under a column, or "= price * how many" from its own row. Cells
// copied in a spreadsheet are pasted as cells.
import { cells, column, filled, lessColumn, lessRow, put, row, sumsOf } from '../core/table.ts';
import { fromMarkdown, markdown, read } from '../core/words.ts';
import { cmd, elsewhere, h, ink } from './draw.ts';
import { mem } from './memory.ts';
import { marked } from './things.ts';

/** What a cell says while one writes in it: its words with their signs, as one would type them. */
const source = (words: string): string => markdown(read(words).map((r) => (r.to ? { ...r, raw: `[[${r.to}]]` } : r)));
const live = new WeakMap<HTMLElement, () => void>();
/** The table in it that is being written in shows what is new, and is not drawn again: the pencil is in it. */
export function writing(box: HTMLElement): boolean { const el = box.contains(document.activeElement) ? elsewhere(document.activeElement, '.thing.table') : null, again = el && live.get(el); again?.(); return !!again; }

/** Its cells, to be written in. `leave`: the keys go on to the line after it, or before it. */
export function tableIn(el: HTMLElement, id: string, leave: (after: boolean) => void): void {
  if (live.has(el)) return;
  const table = el.querySelector('table');
  if (!table) return;
  const words = (): string => mem.things.get(id)?.words ?? '', change = (to: string, key = ''): void => { if (to !== words()) mem.change([['thing', id, { words: to }]], { key: key && `cell ${id} ${key}` }); };
  let now: HTMLElement | null = null;
  const at = (cell: HTMLElement): [number, number] => [(cell.parentElement as HTMLTableRowElement).rowIndex, (cell as HTMLTableCellElement).cellIndex];
  const cell = (r: number, c: number): HTMLElement | undefined => table.rows[r]?.cells[c];
  const show = (td: HTMLElement, w: string, sum: string): void => { td.classList.toggle('sum', !!sum); td.replaceChildren(ink(sum || marked(w))); td.title = sum ? source(w) : ''; };
  // A row that is taken away takes the pencil with it, which would have it drawn again half way.
  let drawing = false;
  const draw = (): void => {
    if (drawing) return;
    drawing = true;
    const all = cells(words()), sums = sumsOf(all);
    el.style.setProperty('--cols', String(all[0]?.length ?? 1));
    while (table.rows.length > all.length) table.deleteRow(-1);
    all.forEach((r, i) => {
      const tr = table.rows[i] ?? table.insertRow();
      while (tr.cells.length > r.length) tr.deleteCell(-1);
      r.forEach((w, j) => {
        let td = tr.cells[j] as HTMLElement | undefined;
        if (!td) { td = h(i ? 'td' : 'th'); tr.append(td); }
        td.setAttribute('contenteditable', 'plaintext-only'); td.setAttribute('spellcheck', 'false');
        if (td === now) { if (fromMarkdown(td.textContent ?? '', known) !== w) { td.textContent = source(w); getSelection()?.selectAllChildren(td); getSelection()?.collapseToEnd(); } } else show(td, w, sums[i][j]);
      });
    });
    drawing = false;
  };
  const go = (r: number, c: number, end = true): void => { const td = cell(r, c); if (!td) return; td.focus(); const s = getSelection(); s?.selectAllChildren(td); if (end) s?.collapseToEnd(); };
  const out = (after: boolean): void => { now = null; draw(); leave(after); };
  const empty = (r: number): boolean => cells(words())[r]?.every((x) => !x) ?? false;
  el.classList.add('live');
  table.addEventListener('focusin', (e) => { const td = elsewhere(e.target, 'td, th'); if (!td || td === now) return; const [r, c] = at(td); now = td; el.draggable = false; td.classList.remove('sum'); td.title = ''; const own = source(cells(words())[r]?.[c] ?? ''); if (td.textContent !== own) { td.textContent = own; const s = getSelection(); s?.selectAllChildren(td); s?.collapseToEnd(); } });
  table.addEventListener('focusout', () => { now = null; el.draggable = true; draw(); });
  table.addEventListener('input', (e) => { e.stopPropagation(); if (!now) return; const [r, c] = at(now); change(put(words(), r, c, fromMarkdown((now.textContent ?? '').replace(/\n/g, ' '), known)), `${r} ${c}`); });
  table.addEventListener('paste', (e) => {
    if (!now) return;
    e.stopPropagation();
    const text = e.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n$/, '') ?? '';
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();
    const [r, c] = at(now), given = text.split('\n').map((x) => x.split('\t').map((y) => fromMarkdown(y.trim(), known)));
    change(filled(words(), r, c, given)); go(r + given.length - 1, c + given.at(-1)!.length - 1);
  });
  for (const k of ['copy', 'cut', 'mousedown', 'dblclick', 'beforeinput', 'compositionstart', 'compositionend'] as const) table.addEventListener(k, (e) => e.stopPropagation());
  table.addEventListener('keydown', (e) => {
    if (!now || e.isComposing) return;
    const [r, c] = at(now), rows = table.rows.length, wide = table.rows[0].cells.length, s = getSelection()!, done = (): void => { e.preventDefault(); e.stopPropagation(); };
    // Undo is one thing everywhere, and is the window's.
    if (cmd(e) || e.key === 'Shift') return;
    e.stopPropagation();
    if (e.key === 'Tab') { done(); if (e.shiftKey) { if (c) go(r, c - 1); else if (r) go(r - 1, wide - 1); else out(false); } else if (c < wide - 1) go(r, c + 1); else { if (r === rows - 1) change(row(words(), rows)); go(r + 1, 0); } return; }
    if (e.key === 'Enter') { done(); if (r === rows - 1) { if (rows > 1 && empty(r)) { change(lessRow(words(), r)); out(true); return; } change(row(words(), rows)); go(r + 1, 0); } else go(r + 1, c); return; }
    if (e.key === 'Escape') { done(); out(true); return; }
    if (e.key === 'ArrowUp' && !e.altKey) { done(); if (r) go(r - 1, c); else out(false); return; }
    if (e.key === 'ArrowDown' && !e.altKey) { done(); if (r < rows - 1) go(r + 1, c); else out(true); return; }
    const len = now.textContent?.length ?? 0;
    if (s.isCollapsed && e.key === 'ArrowLeft' && !s.anchorOffset && (r || c)) { done(); if (c) go(r, c - 1); else go(r - 1, wide - 1); return; }
    if (s.isCollapsed && e.key === 'ArrowRight' && s.anchorOffset === len && (r < rows - 1 || c < wide - 1)) { done(); if (c < wide - 1) go(r, c + 1); else go(r + 1, 0); return; }
    // In a row, or a column, with nothing in it, the key that takes away takes that.
    if (e.key === 'Backspace' && !len) { done(); if (rows > 1 && empty(r)) { change(lessRow(words(), r)); go(Math.max(0, r - 1), c); } else if (wide > 1 && cells(words()).every((x) => !x[c])) { change(lessColumn(words(), c)); go(r, Math.max(0, c - 1)); } else if (c) go(r, c - 1); }
  });
  el.append(h('button.grow.wide', { title: 'Another column', contenteditable: 'false', onmousedown: (e: Event) => { e.preventDefault(); e.stopPropagation(); }, onclick: (e: Event) => { e.stopPropagation(); const n = table.rows[0].cells.length; change(column(words(), n)); draw(); go(0, n); } }, ink('+')), h('button.grow.tall', { title: 'Another row', contenteditable: 'false', onmousedown: (e: Event) => { e.preventDefault(); e.stopPropagation(); }, onclick: (e: Event) => { e.stopPropagation(); const n = table.rows.length; change(row(words(), n)); draw(); go(n, 0); } }, ink('+')));
  live.set(el, draw);
  draw();
}
/** The pencil in its first cell. */
export function begin(el: HTMLElement | null): void { el?.querySelector<HTMLElement>('th, td')?.focus(); }
const known = (name: string): string | null => { if (/^[lntd]:[\w-]+$/.test(name)) return name; for (const l of mem.libraries.values()) if (!l.gone && l.name.toLowerCase() === name.trim().toLowerCase()) return `l:${l.id}`; return null; };
