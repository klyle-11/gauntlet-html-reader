import {web} from './bridge.js'

// Match the passage when returning to the page, without changing the source
// field or interfering with a hash-based router. Text fragments are best effort.
export function quoteURL(source, text) {
  if (source.includes('#') || !text || text.length > 300 || /[\r\n]/.test(text)) return source
  const fragment = encodeURIComponent(text.toWellFormed()).replaceAll('-', '%2D')
  const candidate = source + '#:~:text=' + fragment
  return candidate.length <= 2048 ? candidate : source
}

export function fromTab(tab, {selectionText, srcUrl, linkUrl, mediaType, article} = {}) {
  const source = web(tab?.url)
  if (!source) throw Error('Open a web page to clip.')
  const title = tab.title || new URL(source).hostname
  const media = web(srcUrl)
  const link = web(linkUrl)
  const text = (selectionText || article || '').trim()
  const kind = text ? (selectionText ? 'quote' : 'text')
    : media && ['image','video','audio'].includes(mediaType) ? mediaType : 'link'
  const url = kind === 'quote' ? quoteURL(source, text) : text ? source : media || link || source
  return {title, kind, url, source, text}
}

export async function activePage(tab, full = false) {
  let details = {}
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId: tab.id}, args: [full],
      func: full => full
        ? {article: (document.querySelector('article, main') || document.body).innerText}
        : {selectionText: getSelection()?.toString()},
    })
    details = frame.result
  } catch {
    if (full) throw Error('Page text is unavailable. Try a screenshot.')
  }
  if (full && !details.article?.trim()) throw Error('No readable text on this page.')
  return fromTab(tab, details)
}
