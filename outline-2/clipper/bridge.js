// ig-rb-ext's library/outline.ts and library/shared.ts contracts. The inbox,
// browser and Electron all read the same formats. No extension APIs needed.
const ROOT = 'Shared/Outline'
const MENU = 'outlines-outline2.json'
const text = (s, n = 300) => typeof s === 'string' ? s.trim().slice(0, n) : ''
const validId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id)
const outlineId = id => validId(id) && id.length >= 8 && id.length <= 36
const blockId = id => validId(id) && id.length <= 40
const date = value => typeof value === 'string' ? Date.parse(value) || 0 : 0

// The extension reads at most 2,000 choices, 200 headings per choice.
// Keep even a very large workspace readable by its 20 MiB JSON parser.
export function destinations(menu, limit = 20 * 1024 * 1024) {
  const encoder = new TextEncoder(), choices = []
  let remaining = limit - 64
  for (const item of menu) {
    const heads = []
    for (const h of item.heads || []) {
      if (!blockId(h.id) || !text(h.text)) continue
      heads.push({id:h.id, text:text(h.text,200), depth:Math.max(0, Math.min(6, Math.trunc(h.depth) || 0))})
      if (heads.length === 200) break
    }
    const row = {id:item.id, title:text(item.title) || 'Untitled', heads, at:item.at || 0}
    remaining -= encoder.encode(JSON.stringify(row)).length + 1
    if (remaining < 0) break
    choices.push(row)
    if (choices.length === 2000) break
  }
  return choices
}

function directKind(url) {
  const path = url.split(/[?#]/)[0]
  if (/\.(?:png|jpe?g|gif|avif|webp|bmp)$/i.test(path)) return 'image'
  if (/\.(?:mp4|mov|m4v|webm)$/i.test(path)) return 'video'
  if (/\.(?:mp3|m4a|ogg|wav|flac|aac)$/i.test(path)) return 'audio'
  if (/\.pdf$/i.test(path)) return 'pdf'
  return 'link'
}

export function web(value) {
  if (typeof value !== 'string' || value.length > 16384) return ''
  try {
    const u = new URL(value)
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u.href
  } catch { /* no address */ }
  return ''
}

// "Send to Outline" in the saved item's menu is a separate action from
// enabling sync on that item. Two intentional sends have distinct ids.
export function sentClips(data) {
  if (data?.format !== 'outline-sent/1' || data.app !== 'ig-rb-ext' || !Array.isArray(data.items)) return []
  const out = []
  for (const row of data.items.slice(-2000)) {
    if (!validId(row?.id) || !outlineId(row.outline)) continue
    const url = web(row.href)
    const picture = 'ig-rb-ext-' + row.id + '.jpg'
    const hasPicture = row.picture === ROOT + '/pictures/' + picture
    const words = text(row.text, 10000)
    if (!url && !hasPicture && !words) continue
    out.push({
      id: 'sent-' + row.id, created: date(row.at), text: words,
      title: text(row.title) || words.slice(0, 120) || url || 'Capture',
      kind: url ? directKind(url) : 'text', source: url || 'ig-rb-ext', url,
      outline: row.outline, outlineTitle: text(row.name) || 'Untitled',
      ...(blockId(row.under) ? {under:row.under} : {}),
      ...(hasPicture ? {kind: 'image', mime: 'image/jpeg', asset: picture} : {}),
    })
  }
  return out
}

export function syncedClips(data) {
  if (data?.format !== 'shared-items/1' || data.app !== 'ig-rb-ext' ||
      !validId(data.writer) || !Array.isArray(data.items)) return []
  const out = []
  for (const group of data.items.slice(0, 50000)) {
    for (const row of group?.group && Array.isArray(group.items) ? group.items : [group]) {
      if (!validId(row?.id)) continue
      const direct = Array.isArray(row.directUrls) && row.directUrls.map(web).find(Boolean)
      const media = direct || web(row.mediaUrl)
      const page = web(row.linkUrl) || web(row.postUrl) || web(group?.group)
      const url = media || page
      if (!url) continue
      const kind = !media || (!direct && (row.pageVideo || row.atSeconds != null)) ? 'link'
        : row.isAudio ? 'audio' : row.isVideo || row.pageVideo ? 'video'
        : directKind(media) === 'link' ? 'image' : directKind(media)
      out.push({
        id: 'sync-' + data.writer + '-' + row.id, created: date(row.savedAt),
        title: text(row.title) || text(row.username) || text(row.caption, 120) || url,
        text: text(row.caption, 10000), kind, source: page || 'ig-rb-ext', url,
      })
    }
  }
  return out
}

const caches = new WeakMap()

// One writer per workspace menu. Read source files only on change. Assets can
// arrive after their JSON, so retry unfulfilled picture references separately.
export async function bridge(folder, menu, importSynced = globalThis.localStorage?.getItem('outline2.importIg') === '1') {
  if (!caches.has(folder)) caches.set(folder, {files: new Map(), pictures: new Set()})
  const state = caches.get(folder)
  const choices = destinations(menu.filter(m => outlineId(m.id)))
  const encoded = JSON.stringify({format: 'outlines/1', menu: choices})
  if (encoded !== state.menu) {
    await folder.write(ROOT, MENU, new TextEncoder().encode(encoded).buffer)
    state.menu = encoded
  }

  const out = []
  const scan = async (dir, pattern, read) => {
    const files = (await folder.list(dir)).filter(f => pattern.test(f.name) && f.size <= 20 * 1024 * 1024)
    for (const file of files) {
      const key = dir + '/' + file.name
      const stamp = file.lastModified + ':' + file.size
      let cache = state.files.get(key)
      if (cache?.stamp !== stamp) {
        const bytes = await folder.read(dir, file.name)
        if (bytes.byteLength > 20 * 1024 * 1024) continue
        try {
          const data = JSON.parse(new TextDecoder().decode(bytes))
          cache = {stamp, clips: read(data)}
          state.files.set(key, cache)
        } catch { continue } // retry partial writes
      }
      out.push(...cache.clips)
    }
  }
  await scan(ROOT, /^sent-ig-rb-ext-[\w-]+\.json$/i, sentClips)
  if (importSynced) await scan('Shared', /^ig-rb-ext-[\w-]+\.json$/i, syncedClips)
  if (out.some(clip => clip.asset && !state.pictures.has(clip.asset))) {
    const dir = ROOT + '/pictures'
    const available = new Set((await folder.list(dir)).filter(f => f.size <= 10 * 1024 * 1024).map(f => f.name))
    for (const clip of out) {
      const name = clip.asset
      if (!name || !available.has(name)) continue
      if (!state.pictures.has(name)) {
        const bytes = await folder.read(dir, name)
        const raw = new Uint8Array(bytes)
        if (raw.length > 10 * 1024 * 1024 || raw[0] !== 255 || raw[1] !== 216) continue
        await folder.write('Outline2/assets', name, bytes)
        state.pictures.add(name)
      }
    }
  }
  return out
}
