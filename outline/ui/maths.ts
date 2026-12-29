import temml from 'temml';
/** Maths, set by the browser itself. What can't be understood stays as it was written. */
export function set(el: HTMLElement, tex: string, block: boolean): void {
  try { el.innerHTML = temml.renderToString(tex, { displayMode: block, throwOnError: true, trust: false }); } catch { el.classList.add('odd'); }
}
