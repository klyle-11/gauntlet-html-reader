// Small adapter for a Web Annotation or a selection a client already holds.
// Only text and web addresses survive. JSON-LD contexts are never resolved.
import {web} from './bridge.js'
import {quoteURL} from './capture.js'

const many = value => Array.isArray(value) ? value : [value]
const text = value => typeof value === 'string' ? value.trim() : ''
export function annotationClip(annotation) {
  const target = many(annotation?.target).find(t => t?.source || typeof t === 'string')
  const source = web(target?.source?.id || target?.source || target || annotation?.url)
  const selector = many(target?.selector).find(s => s?.type === 'TextQuoteSelector')
  const quote = text(selector?.exact || annotation?.quote)
  if (!quote || !source) return null
  const notes = many(annotation.body).map(body => {
    if (typeof body === 'string') return body
    if (body?.type === 'TextualBody' && (!body.format || body.format === 'text/plain')) return text(body.value)
    return ''
  }).filter(Boolean)
  const timestamp = Date.parse(annotation.created)
  return {
    id: crypto.randomUUID(), kind:'quote', title:text(annotation.title) || new URL(source).hostname,
    text:quote, note:text(annotation.note) || notes.join('\n'), url:quoteURL(source, quote), source,
    created:Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now(),
  }
}
