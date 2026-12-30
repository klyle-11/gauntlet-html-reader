// Preserve provenance when Chromium gives the copy a source URL. Metadata
// formats vary by operating system and may disappear during a clipboard read.
async function sourceOf(item) {
  for (const name of ['chromium/x-source-url', 'chromium/x-internal-source-url', 'Chromium internal source URL', 'org.chromium.source-url', 'HTML Format']) {
    const type = 'electron application/osclipboard;format="' + name + '"'
    if (!item?.types.includes(type)) continue
    try {
      const raw = await (await item.getType(type)).text()
      const value = name === 'HTML Format' ? /^SourceURL:(\S+)/mi.exec(raw)?.[1] : raw.replace(/\0+$/, '')
      const url = new URL(value)
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href
    } catch { /* The selected words or image are still useful. */ }
  }
  return ''
}

// Read a single snapshot on the explicit shortcut. Never poll the clipboard.
async function clip(clipboard = require('electron').clipboard) {
  const [item] = await clipboard.read()
  const capture = {}
  if (item?.types.includes('image/png')) {
    const image = await item.getType('image/png')
    capture.image = 'data:image/png;base64,' + Buffer.from(await image.arrayBuffer()).toString('base64')
  } else {
    const text = item?.types.includes('text/plain') && await (await item.getType('text/plain')).text()
    if (!text || !text.trim()) throw Error('Copy some text or an image first.')
    capture.text = text
  }
  const url = await sourceOf(item)
  if (url) capture.url = url
  return capture
}

module.exports = {clip}
