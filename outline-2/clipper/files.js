// Shared only by the extension's own pages and worker. No web page gets
// access to a directory handle or a list of the user's outlines.
let database
function open() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('outline-clips', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('prefs')
      request.result.createObjectStore('queue', {keyPath: 'id'})
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function run(store, mode, callback) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const request = callback(tx.objectStore(store))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}
export const preference = key => run('prefs', 'readonly', s => s.get(key))
export const setPreference = (key, value) => run('prefs', 'readwrite', s => s.put(value, key))
export const enqueue = clip => run('queue', 'readwrite', s => s.put(clip))
export const queueSize = () => run('queue', 'readonly', s => s.count())
export const queued = () => run('queue', 'readonly', s => s.getAll())
export const remove = id => run('queue', 'readwrite', s => s.delete(id))

export async function connected(folder) {
  return folder && await folder.queryPermission({mode: 'readwrite'}) === 'granted'
}

export async function targets(folder) {
  if (!await connected(folder)) return []
  try {
    const root = await folder.getDirectoryHandle('Outline2')
    const handle = await root.getFileHandle('menu.json')
    const file = await handle.getFile()
    if (file.size > 4 * 1024 * 1024) return []
    const menu = JSON.parse(await file.text())
    return menu.filter(item => item && typeof item.title === 'string' && /^[\w-]{1,128}$/.test(item.id))
  } catch { return [] }
}

async function write(dir, file, bytes) {
  const handle = await dir.getFileHandle(file, {create: true})
  const stream = await handle.createWritable()
  try {
    await stream.write(bytes)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}

export async function deliver(folder, {id, blob, ...clip}) {
  if (!/^[\w-]{1,64}$/.test(id)) throw Error('Invalid clip identifier')
  if (!await connected(folder)) throw Error('Please reconnect your folder.')
  if (blob) {
    const root = await folder.getDirectoryHandle('Outline2', {create: true})
    const assets = await root.getDirectoryHandle('assets', {create: true})
    clip.asset = id + '.png'
    clip.mime = 'image/png'
    await write(assets, clip.asset, blob)
  }
  const inbox = await folder.getDirectoryHandle('In', {create: true})
  await write(inbox, id + '.json', JSON.stringify(clip))
}
