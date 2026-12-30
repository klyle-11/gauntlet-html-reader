// The renderer receives neither a filesystem path nor a general file API.
const { constants, watch } = require('node:fs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

const readers = new Map([
  ['Outline2', /^menu\.json$/],
  ['Outline2/events', /^[\w.-]+\.json$/],
  ['Outline2/assets', /^[\w.-]+$/],
  ['In', /./s],
  ['Shared', /^ig-rb-ext-[\w-]+\.json$/i],
  ['Shared/Outline', /^(?:hub|sent-ig-rb-ext-[\w-]+|outline-o2-[a-f\d]{12}|outlines-outline2)\.json$/i],
  ['Shared/Outline/pictures', /^ig-rb-ext-[\w-]+\.jpg$/i],
])
const mutable = new Map([
  ['Outline2', readers.get('Outline2')],
  ['Shared/Outline', /^(?:outline-o2-[a-f\d]{12}|outlines-outline2)\.json$/i],
])

function accepts(dir, name) {
  return typeof name === 'string' && name.length <= 255 &&
    !/(^[. ]|[. ]$|[\0-\x1f/\\:]|^(aux|nul|prn|con|com\d|lpt\d)(\.|$))/i.test(name) &&
    readers.get(dir)?.test(name)
}

async function ensureDirectory(root, dir, create = false) {
  if (!readers.has(dir)) throw Error('Unknown Outline folder')
  let at = root
  // Also check the selected directory. It could have become a link since approval.
  for (const part of ['', ...dir.split('/')]) {
    at = path.join(at, part)
    if (create && part) {
      try { await fs.mkdir(at, {mode: 0o700}) }
      catch (error) { if (error.code !== 'EEXIST') throw error }
    }
    if (!(await fs.lstat(at)).isDirectory()) throw Error('Expected a directory, not a link')
  }
  return at
}

async function readBytes(file) {
  if (!(await fs.lstat(file)).isFile()) throw Error('Expected a file, not a link')
  const fd = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    if (!(await fd.stat()).isFile()) throw Error('Not a file')
    return await fd.readFile()
  } finally { await fd.close() }
}

// Stage beside the destination. Never replace a completed immutable event or asset.
// A different writer may win the race, including another copy of this very client.
async function writeBytes(file, bytes, replace) {
  const temp = path.join(path.dirname(file), '.' + randomUUID() + '.tmp')
  const fd = await fs.open(temp, 'wx', 0o600)
  try {
    try { await fd.writeFile(bytes); await fd.sync() }
    finally { await fd.close() }
    if (replace) return await fs.rename(temp, file)
    try {
      try { await fs.link(temp, file) }
      catch (error) {
        // FAT volumes and some file providers do not support hard links.
        if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)) throw error
        await fs.copyFile(temp, file, constants.COPYFILE_EXCL)
      }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (!(await readBytes(file)).equals(bytes)) throw Error('File exists')
    }
  } finally {
    await fs.unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error })
  }
}

class Folder {
  #watchers = new Map()
  constructor(root, onChange) {
    this.root = root
    this.name = path.basename(root) || path.parse(root).root
    this.onChange = onChange
  }
  // Hints only. Store also polls for files arriving through cloud providers.
  async watch() {
    for (const dir of readers.keys()) {
      try {
        const at = await ensureDirectory(this.root, dir)
        this.#listen(dir, at)
      } catch { /* Unsupported provider or directory not created yet. */ }
    }
  }
  #listen(dir, at) {
    if (this.#watchers.has(dir) || !this.onChange) return
    try {
      const watcher = watch(at, {persistent:false}, this.onChange)
      watcher.on('error', () => { watcher.close(); this.#watchers.delete(dir) })
      this.#watchers.set(dir, watcher)
    } catch { /* Poll when this provider has no watcher. */ }
  }
  close() {
    this.onChange = null
    for (const watcher of this.#watchers.values()) watcher.close()
    this.#watchers.clear()
  }
  async createInbox() { await ensureDirectory(this.root, 'In', true) }
  async list(dir) {
    let at
    try { at = await ensureDirectory(this.root, dir) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      // Distinguish an empty library from an unavailable drive.
      await fs.stat(this.root)
      return []
    }
    this.#listen(dir, at)
    const entries = await fs.readdir(at, {withFileTypes: true})
    if (dir === 'Outline2/events' || dir === 'Outline2/assets') {
      return entries.filter(e => e.isFile() && accepts(dir, e.name)).map(({name}) => ({name}))
    }
    const files = []
    for (let i = 0; i < entries.length; i += 32) {
      await Promise.all(entries.slice(i, i + 32).map(async entry => {
        const {name} = entry
        if (!accepts(dir, name) || !entry.isFile()) return
        try {
          const stat = await fs.lstat(path.join(at, name))
          if (stat.isFile()) files.push({name, size: stat.size, lastModified: Math.floor(stat.mtimeMs)})
        } catch (error) { if (error.code !== 'ENOENT') throw error }
      }))
    }
    return files
  }
  async read(dir, name) {
    if (!accepts(dir, name)) throw Error('Invalid filename')
    const bytes = await readBytes(path.join(await ensureDirectory(this.root, dir), name))
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
  }
  async write(dir, name, data) {
    const replace = mutable.get(dir)?.test(name)
    if (!accepts(dir, name) || !(replace || dir === 'Outline2/events' || dir === 'Outline2/assets')) {
      throw Error('Cannot write that file')
    }
    if (!(data instanceof ArrayBuffer)) throw Error('Expected bytes')
    const at = await ensureDirectory(this.root, dir, true)
    this.#listen(dir, at)
    await writeBytes(path.join(at, name), Buffer.from(data), replace)
  }
}

module.exports = {Folder, writeBytes}
