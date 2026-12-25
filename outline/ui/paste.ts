// Code that was copied somewhere else, told from words.
import { squash } from '../core/bits.ts';

/** Code that was copied: from an editor, which says in what language, or from a page that shows it as code. Null when it is none. */
export function codeIn(dt: DataTransfer, html: string, text: string): string | null {
  const from = dt.getData('vscode-editor-data');
  if (from) { try { const lang = String((JSON.parse(from) as { mode?: string }).mode ?? ''); return /^(markdown|plaintext)$/.test(lang) || !text.trim().includes('\n') ? null : lang; } catch { return ''; } }
  if (!/<(pre|code)[\s>]/i.test(html)) return null;
  const body = new DOMParser().parseFromString(html, 'text/html').body, pre = body.querySelector('pre') ?? body.querySelector('code');
  if (!pre || squash(pre.textContent ?? '') !== squash(body.textContent ?? '') || !text.trim().includes('\n')) return null;
  return /(?:language|lang|source|brush:?)[- ]([\w+#]+)/.exec(`${pre.className} ${pre.querySelector('code')?.className ?? ''} ${pre.parentElement?.className ?? ''}`)?.[1] ?? '';
}
