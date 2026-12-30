// The writing path ends at a local IndexedDB transaction. The folder is a replica:
// it may be missing, half downloaded or shared by independent offline writers.
import { bridge, destinations } from './clipper/bridge.js'

const EVENTS = 'Outline2/events', ASSETS = 'Outline2/assets', HUB = 'Shared/Outline'
const encoder = new TextEncoder(), decoder = new TextDecoder()
const json = value => encoder.encode(JSON.stringify(value)).buffer
const parse = bytes => JSON.parse(decoder.decode(bytes))
const uuid = () => crypto.randomUUID()
const id = value => typeof value === 'string' && /^[\w:-]{1,120}$/.test(value)
const filename = value => typeof value === 'string' && /^[\w-][\w.-]{0,130}$/.test(value)
const kinds = new Set(['text', 'image', 'video', 'audio', 'pdf', 'link', 'quote', 'code'])
const types = new Set(['piece', 'note', 'edge', 'outline', 'place'])
const date = n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
const strings = new Set(['title','text','source','anchor','hubPage','hubDoc','hubHeading','hubSlug','hubQuote','hubBefore','hubAfter'])
const keys = new Set(['piece','outline','from','to'])
const flags = new Set(['folded','deleted','pinned','done'])
const numbers = new Set(['depth','rank','width','size','review','interval','x','y','time'])
function valid(key, v) {
  if (strings.has(key)) return typeof v === 'string'
  if (key === 'style') return typeof v === 'string' && /^[\w-]{0,30}$/.test(v)
  if (key === 'mime') return typeof v === 'string' && /^(?:(?:image|video|audio)\/[\w.+-]+|application\/pdf)?$/.test(v)
  if (keys.has(key)) return id(v) || v === ''
  if (flags.has(key)) return typeof v === 'boolean'
  if (numbers.has(key)) return Number.isFinite(v)
  if (key === 'created' || key === 'updated') return date(v)
  if (key === 'kind') return kinds.has(v)
  if (key === 'url') return v === '' || (typeof v === 'string' && /^https?:\/\//i.test(v))
  if (key === 'asset') return filename(v) || v === ''
  return false
}

// A local op only mentions fields that changed. Sorting by a logical clock,
// then a stable tie-breaker, gives the same history under every arrival order.
function clean(input) {
  if (!id(input?.id) || !types.has(input?.type)) throw Error('Invalid Outline record')
  const row = {id:input.id, type:input.type}
  for (const [key, v] of Object.entries(input)) if (valid(key, v)) row[key] = v
  return row
}

function validate(event) {
  if (!filename(event?.id) || !Number.isSafeInteger(event.clock) || event.clock < 0 ||
      event.clock > 1e15 || !date(event.time) || !Array.isArray(event.changes) || !event.changes.length) {
    throw Error('Invalid Outline event')
  }
  return {...event, changes:event.changes.map(clean)}
}

function compare(a, b) {
  return a.clock - b.clock || a.time - b.time || (a.id > b.id ? 1 : a.id < b.id ? -1 : 0)
}

export class Journal {
  clock = 1
  events = new Map()
  rows = new Map()
  latest = new Map()
  versions = new Map()
  all() { return Array.from(this.rows.values()) }
  get(key) { return this.rows.get(key) }

  prepare(changes, time = Date.now()) {
    const patches = new Map()
    for (const input of changes) {
      const prev = this.get(input.id)
      const row = clean({...input, type:prev?.type || input.type})
      const patch = patches.get(row.id) || {id:row.id, type:row.type}
      for (const [key, value] of Object.entries(row)) {
        if (key === 'updated' || key === 'id' || key === 'type') continue
        if (value !== prev?.[key]) patch[key] = value
        else delete patch[key]
      }
      if (!prev) patch.created ??= time
      if (Object.keys(patch).some(k => k !== 'id' && k !== 'type' && k !== 'updated')) {
        patch.updated = time
        patches.set(row.id, patch)
      } else patches.delete(row.id)
    }
    if (patches.size) return {id:uuid(), time, clock:this.clock + 1, changes:[...patches.values()]}
  }

  apply(event) {
    if (this.events.has(event.id)) return []
    this.clock = Math.max(this.clock, event.clock)
    this.events.set(event.id, event)
    for (const change of event.changes) {
      const versions = this.versions.get(change.id) || []
      versions.push({event, change})
      this.versions.set(change.id, versions)
      const row = {...this.get(change.id)}
      const latest = this.latest.get(change.id) || Object.create(null)
      // Files from a phone may arrive in reverse. Don't replay the history
      // of a long draft every time another old revision turns up.
      for (const key in change) {
        if (latest[key] && compare(latest[key], event) > 0) continue
        latest[key] = event
        row[key] = change[key]
      }
      this.latest.set(change.id,latest)
      this.rows.set(change.id, row)
    }
    return event.changes.map(row => row.id)
  }

  history(key) {
    let row = {}
    const versions = this.versions.get(key) || []
    versions.sort((a,b) => compare(a.event,b.event))
    return versions.map(({change}) => (row = {...row, ...change})).slice(0, -1).reverse()
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('outline-2', 1)
    req.onupgradeneeded = () => {
      for (const store of ['events','assets','settings']) req.result.createObjectStore(store)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function transaction(db, store, op, write = false) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, write ? 'readwrite' : 'readonly')
    const request = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(request?.result)
    tx.onabort = () => reject(tx.error || Error('Local save failed'))
  })
}

// Same narrow interface as the desktop preload. Never accepts a path from
// incoming metadata. Only selected directories, plain filenames and bytes.
function webFolder(root) {
  async function directory(path, create = false) {
    let dir = root
    for (const part of path.split('/')) dir = await dir.getDirectoryHandle(part, {create})
    return dir
  }
  return {
    async list(path) {
      let dir
      try { dir = await directory(path, path === EVENTS || path === ASSETS || path === 'In') }
      catch (e) {
        if (e.name === 'NotFoundError' && path.startsWith('Shared')) return []
        throw e
      }
      const files = []
      for await (const [name, handle] of dir.entries()) {
        if (name.startsWith('.') || handle.kind !== 'file') continue
        // Immutable events need a directory listing, not a stat per edit.
        if (path === EVENTS || path === ASSETS) files.push({name})
        else {
          const {lastModified, size} = await handle.getFile()
          files.push({name, lastModified, size})
        }
      }
      return files
    },
    async read(path, name) {
      const file = await (await directory(path)).getFileHandle(name)
      return (await file.getFile()).arrayBuffer()
    },
    async write(path, name, bytes) {
      const file = await (await directory(path, true)).getFileHandle(name, {create:true})
      if (path === EVENTS || path === ASSETS) {
        const old = await file.getFile()
        if (old.size) {
          if (old.size !== bytes.byteLength) throw Error('File exists')
          return
        }
      }
      const stream = await file.createWritable()
      await stream.write(bytes)
      await stream.close()
    }
  }
}

async function hash(value) {
  const data = typeof value === 'string' ? encoder.encode(value) : value
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(digest.slice(0,16), n => n.toString(16).padStart(2,'0')).join('')
}

const formats = {
  image:'png jpg jpeg gif webp avif bmp', video:'mp4 mov webm m4v', audio:'mp3 wav m4a ogg flac aac',
  pdf:'pdf', text:'txt md markdown url webloc', code:'js mjs ts py css html c h cpp rs go sh sql jsx tsx'
}
const mimeOf = (kind, ext) => ({
  jpg:'image/jpeg', mp3:'audio/mpeg', m4a:'audio/mp4', m4v:'video/mp4', mov:'video/quicktime', pdf:'application/pdf'
})[ext] || kind + '/' + ext

async function readDrop(folder, {name, lastModified, size}, saveAsset) {
  const ext = name.split('.').at(-1).toLowerCase()
  const kind = Object.keys(formats).find(k => formats[k].split(' ').includes(ext))
  if (!size || (!kind && ext !== 'json')) return
  if ((!kind || kind === 'text' || kind === 'code') && size > 20 * 1024 * 1024) throw Error('Text capture exceeds 20 MB')
  const data = await folder.read('In', name)
  if (data.byteLength !== size) throw Error('Capture still arriving')
  const key = await hash(data)
  const clip = {title:name, kind, created:lastModified}
  if (ext === 'json') Object.assign(clip, parse(data))
  else if (kind === 'text' || kind === 'code') {
    clip.text = decoder.decode(data)
    let url = clip.text.trim()
    if (ext === 'url') url = /^URL=(https?:\/\/.+)$/im.exec(clip.text)?.[1]
    if (ext === 'webloc') {
      // XML Internet Location files exported by Apple apps.
      url = /<key>URL<\/key>\s*<string>([^<]+)<\/string>/.exec(clip.text)?.[1].replaceAll('&amp;','&')
      if (!url) throw Error('Expected an XML Internet Location file')
    }
    if (url && /^https?:\/\/\S+$/i.test(url)) {
      const ext = url.split(/[?#]/)[0].split('.').at(-1).toLowerCase()
      const media = ['image','video','audio','pdf'].find(k => formats[k].split(' ').includes(ext))
      Object.assign(clip, {kind:media || 'link', url, text:''})
    }
  } else {
    clip.asset = key + '.' + ext
    clip.mime = mimeOf(kind, ext)
    await saveAsset(clip.asset, new Blob([data], {type:clip.mime}))
  }
  return {...clip, id:name + '-' + key}
}

const readingOrder = (a,b) => a.rank - b.rank || a.id.localeCompare(b.id)

// Send to the heading's placement, not its reusable piece. The same heading
// can appear twice in a document, or on several outlines at once.
function menuOf(journal, demoInUse) {
  const entries = new Map()
  for (const row of journal.rows.values()) {
    if (row.type !== 'outline' || row.deleted || (!demoInUse && row.id.startsWith('demo-'))) continue
    entries.set(row.id,{id:row.id,title:row.title,at:row.updated || row.created || 0,heads:[]})
  }
  for (const row of journal.rows.values()) {
    if (row.type !== 'place' || !entries.has(row.outline)) continue
    const entry = entries.get(row.outline), piece = journal.get(row.piece)
    entry.at = Math.max(entry.at, row.updated || 0, piece?.updated || 0)
    if (!piece || piece.deleted || row.deleted || row.style !== 'heading') continue
    entry.heads.push({id:row.id,rank:row.rank,depth:row.depth,text:piece.title || piece.text?.split('\n',1)[0]})
  }
  for (const entry of entries.values()) entry.heads.sort(readingOrder)
  return [...entries.values()].sort((a,b) => b.at - a.at || a.id.localeCompare(b.id))
}

// Keep successive sends in reading order. Space the whole group between
// siblings in one step, avoiding precision loss for large batches.
function locate(journal, incoming) {
  if (!incoming.size) return
  const pages = new Map([...incoming.keys()].map(id => [id,[]]))
  for (const row of journal.rows.values()) {
    if (row.type === 'place' && !row.deleted && pages.has(row.outline)) pages.get(row.outline).push(row)
  }
  for (const [outline, additions] of incoming) {
    const rows = pages.get(outline).sort(readingOrder)
    const slots = new Map()
    for (const {under, place} of additions) {
      const head = under && journal.get(under)
      let index = head?.style === 'heading' ? rows.indexOf(head) : -1
      if (index < 0) index = rows.length
      else {
        place.depth = (head.depth || 0) + 1
        index++
        while (index < rows.length && rows[index].depth >= place.depth) index++
      }
      if (!slots.has(index)) slots.set(index,[])
      slots.get(index).push(place)
    }
    for (const [index, group] of slots) {
      group.sort((a,b) => b.depth-a.depth || a.created-b.created)
      const left = rows[index-1]?.rank || 0
      const right = rows[index]?.rank ?? left + 1024 * (group.length + 1)
      group.forEach((row,i) => { row.rank = left + (right-left) * (i+1) / (group.length+1) })
    }
  }
}

async function capture(clip) {
  if (!kinds.has(clip.kind) || !clip.id) throw Error('Unrecognized clip')
  const key = await hash(clip.id)
  const created = date(clip.created) ? clip.created : 0
  const base = {created, updated:created}
  const piece = 'c-' + key
  const {title, kind, text, source, url, asset, mime} = clip
  const changes = [clean({...base, id:piece, type:'piece', title, kind, text, source, url, asset, mime})]
  if (clip.note) changes.push(clean({...base, id:'n-' + key, type:'note', piece, text:clip.note}))
  let outline = clip.outline
  if (clip.outlineTitle) {
    if (!id(outline)) outline = 'o-' + await hash(clip.outlineTitle)
    changes.push(clean({...base, id:outline, type:'outline', title:clip.outlineTitle}))
  }
  if (id(outline)) changes.push({...base, id:'p-' + key, type:'place', piece, outline, rank:created, depth:0})
  return {time:created, changes, under:clip.under}
}

// Large IG archives need far fewer files than one per saved item. IDs for
// individual pieces depend on their source IDs, independent of batch size.
async function batchOf(clips, journal, source) {
  const fresh = (await Promise.all(clips.map(capture))).filter(event => !journal.get(event.changes[0].id))
  if (!fresh.length) return []
  const rows = new Map(), incoming = new Map()
  for (const event of fresh) for (const row of event.changes) {
    if (journal.get(row.id) || rows.has(row.id)) continue
    rows.set(row.id, row)
    if (row.type === 'place') {
      if (!incoming.has(row.outline)) incoming.set(row.outline,[])
      incoming.get(row.outline).push({under:event.under,place:row})
    }
  }
  locate(journal,incoming)
  const changes = [...rows.values()]
  return [{id:source + '-' + await hash(json(changes)), clock:1, time:Math.max(...fresh.map(e => e.time)), changes}]
}

// Same files as groundfloor/hubsync.py. A sent passage is a normal piece, so
// moving or reusing it never breaks the connection to its source document.
async function hub(folder, journal, writer, receive, put) {
  const file = (await folder.list(HUB)).find(file => file.name === 'hub.json')
  if (!file?.size) return
  if (file.size > 20 * 1024 * 1024) throw Error('hub.json exceeds 20 MB')
  const data = parse(await folder.read(HUB, file.name))
  if (data?.format !== 'outline-hub/1') throw Error('Unknown hub.json format')
  const {now} = data
  const created = Date.parse(now?.at)
  if (now?.page && typeof now.page === 'string' && date(created)) {
    const key = await hash([now.page, now.at].join('/'))
    const row = {id:'hub-' + key, type:'piece', kind:now.quote ? 'quote' : 'text',
      title:now.title || now.page, source:'CS Learning', text:now.quote || now.heading || now.title,
      created, updated:created}
    for (const field of ['page','doc','heading','slug','quote','before','after']) {
      if (typeof now[field] === 'string') row['hub' + field[0].toUpperCase() + field.slice(1)] = now[field].slice(0,field === 'quote' ? 4000 : 1000)
    }
    await receive([{id:row.id, clock:1, time:created, changes:[clean(row)]}])
  }
  const acknowledgements = new Map()
  for (const row of Array.isArray(data.notes) ? data.notes : []) if (row?.id) acknowledgements.set(row.id, row)
  const notes = [], removed = []
  const stamp = ms => new Date(ms).toISOString()
  for (const note of journal.rows.values()) {
    if (note.type !== 'note') continue
    const piece = journal.get(note.piece)
    if (!piece?.hubPage || !date(note.created)) continue
    let edited = note.updated ?? note.created
    const ack = acknowledgements.get(note.id)
    const when = Date.parse(ack?.edited)
    if (when > edited && when <= Date.now() + 300000 && typeof ack.text === 'string' && !note.deleted && ack.text !== note.text) {
      await put({id:note.id, text:ack.text},when)
      edited = when
    }
    if (note.deleted) removed.push({id:note.id, at:stamp(edited)})
    else {
      const entry = {id:note.id, at:stamp(note.created), edited:stamp(edited), kind:'note',
        title:piece.title, text:journal.get(note.id).text || ''}
      for (const k of ['Page','Doc','Heading','Slug','Quote','Before','After']) {
        entry[k.toLowerCase()] = piece['hub' + k] || ''
      }
      notes.push(entry)
    }
  }
  if (!notes.length && !removed.length && !now?.at) return
  const payload = {format:'outline-notes/1', app:'Outline', name:'Outline 2', writer,
    notes, removed, seen:now?.at || ''}
  const state = JSON.stringify(payload)
  if (folder.hubState !== state) {
    await folder.write(HUB, 'outline-o2-' + writer + '.json', json({...payload, at:stamp(Date.now())}))
    folder.hubState = state
  }
}

export async function openStore(onChange = () => {}, desktop = globalThis.desktop?.folder) {
  const db = await openDB()
  const bus = new BroadcastChannel('outline-2')
  const read = (store, key) => transaction(db, store, os => os.get(key))
  const write = (store, key, value) => transaction(db, store, os => os.put(value, key), true)
  const journal = new Journal(), assets = new Set(), references = new Map()
  const unsaved = new Set(), changed = new Set()
  let demoInUse = false
  function apply(event, announce) {
    if (journal.events.has(event.id)) return
    for (const row of event.changes) {
      if (row.asset) references.set(row.asset, row.id)
      if (event.clock && [row.id,row.outline,row.piece,row.from,row.to].some(v => v?.startsWith('demo-'))) demoInUse = true
    }
    const ids = journal.apply(event)
    if (announce) ids.forEach(key => changed.add(key))
  }

  // Listen before reading the database so another tab can't slip an edit
  // between the initial snapshot and the first broadcast.
  let folder, name = '', retained, timer, due, stopWatch, poll, running
  let closed = false, again = false, error = '', saveError = '', previous
  const pending = new Set()
  const status = () => ({connected:!!folder, name, error:saveError || error,
    pending:unsaved.size + (folder ? pending.size : 0)})
  function notify() {
    if (closed) return
    const state = JSON.stringify(status())
    if (changed.size || previous !== state) {
      previous = state
      const ids = [...changed]
      changed.clear()
      onChange(ids)
    }
  }
  function schedule(delay = 180, scan = true) {
    if (!folder || closed) return
    if (scan) folder.scan = true
    const at = Date.now() + delay
    if (timer && due <= at) return
    clearTimeout(timer)
    due = at
    timer = setTimeout(() => { timer = null; void sync(false) }, delay)
  }
  const onFocus = () => schedule(20)
  bus.onmessage = async ({data}) => {
    if (data.folder) {
      await resume()
      notify()
      return
    }
    if (data.asset) {
      assets.add(data.asset)
      const key = references.get(data.asset)
      if (key) changed.add(key)
    }
    for (const event of data.events || []) apply(event, true)
    notify()
    schedule()
  }

  const [stored, blobs, identity] = await Promise.all([
    transaction(db, 'events', os => os.getAll()),
    transaction(db, 'assets', os => os.getAllKeys()),
    read('settings','writer')
  ])
  const writer = identity ?? uuid().replaceAll('-','').slice(0,12)
  if (!identity) await write('settings','writer',writer)
  stored.sort(compare).forEach(event => apply(event, false))
  blobs.forEach(key => assets.add(key))

  async function persist(events) {
    if (!events.length) return
    try {
      await transaction(db, 'events', os => {
        for (const event of events) os.put(event, event.id)
      }, true)
      for (const event of events) unsaved.delete(event)
      if (!unsaved.size) saveError = ''
      if (!closed) bus.postMessage({events})
    } catch (e) {
      saveError = 'Local save failed. ' + e.message
      notify()
      throw e
    }
  }

  async function commit(event) {
    if (!event) return
    const firstDemoEdit = !demoInUse
    apply(event, false)
    unsaved.add(event)
    await persist([event])
    if (folder && (event.clock || demoInUse)) {
      pending.add(event.id)
      notify()
      // Plain edits only write their new events. Polling/watch notifications
      // reconcile the entire directory independently of typing speed.
      schedule(180, (firstDemoEdit && demoInUse) ||
        event.changes.some(r => r.asset || r.type === 'outline' || r.type === 'note'))
    }
  }

  const put = (...changes) => commit(journal.prepare(changes))
  async function seed(...records) {
    if (journal.rows.size || !records.length) return
    const changes = records.map(clean)
    await commit({id:'demo-' + await hash(json(changes)), time:0, clock:0, changes})
  }

  async function receive(events) {
    const fresh = events.filter(e => !journal.events.has(e.id))
    if (!fresh.length) return
    await persist(fresh)
    for (const event of fresh) apply(event, true)
  }

  async function saveAsset(key, blob) {
    if (assets.has(key)) return key
    await write('assets', key, blob)
    assets.add(key)
    if (!closed) bus.postMessage({asset:key})
    return key
  }
  const file = async source => {
    const ext = /\.(\w{1,10})$/.exec(source.name || '')?.[0] || ''
    // A File stored directly in IndexedDB may retain a live dependency on the
    // original file. Materialize an independent Blob before publishing the ID.
    const detached = await new Response(source.stream(), {headers:{'Content-Type':source.type}}).blob()
    return saveAsset(uuid() + ext.toLowerCase(), detached)
  }
  const blob = async key => {
    const file = await read('assets', key)
    const owner = journal.get(references.get(key))
    if (file && owner?.kind === 'pdf' && file.type !== 'application/pdf') {
      return new Blob([file],{type:'application/pdf'})
    }
    return file
  }

  // Only one pass runs at a time. A watch event / explicit request received
  // mid-pass schedules another pass instead of racing the outgoing writes.
  async function publish(fs, attempt) {
    const queue = [...pending]
    for (let i = 0; i < queue.length && fs === folder && !closed; i += 8) {
      await Promise.all(queue.slice(i,i+8).map(key => attempt(key, async () => {
        await fs.write(EVENTS, key + '.json', json(journal.events.get(key)))
        pending.delete(key)
      })))
    }
  }
  async function pass(fs) {
    const problems = []
    const attempt = async (name, action) => {
      try { await action() }
      catch (e) { problems.push(name + ' · ' + e.message) }
    }
    const current = () => fs === folder && !closed
    if (!fs.scan) {
      await publish(fs, attempt)
      if (current() && problems.length) error = problems[0]
      return
    }
    fs.scan = false
    const events = await fs.list(EVENTS)
    const present = new Set(events.map(f => f.name))
    const missing = events.filter(f => /^[\w-]+\.json$/.test(f.name) && !journal.events.has(f.name.slice(0,-5)))
    for (let i = 0; i < missing.length && current(); i += 32) {
      const batch = []
      await Promise.all(missing.slice(i, i+32).map(({name}) => attempt(name, async () => {
        const entry = validate(parse(await fs.read(EVENTS, name)))
        if (entry.id + '.json' !== name) throw Error('Event name mismatch')
        batch.push(entry)
      })))
      await receive(batch)
    }
    if (!current()) return
    for (const item of await fs.list('In')) {
      if (!current()) return
      const stamp = [item.size,item.lastModified].join(':')
      if (fs.seen.get(item.name) === stamp) continue
      await attempt(item.name, async () => {
        const clip = await readDrop(fs, item, saveAsset)
        if (clip) await receive(await batchOf([clip], journal, 'in'))
        fs.seen.set(item.name, stamp)
      })
    }

    await attempt('CS Learning', () => hub(fs, journal, writer, receive, async (patch, when) => {
      await commit(journal.prepare([patch],when))
      changed.add(patch.id)
    }))
    const menu = menuOf(journal,demoInUse)
    await attempt('Outline menu', async () => {
      const choices = destinations(menu, 4 * 1024 * 1024)
      const encoded = JSON.stringify(choices)
      if (encoded === fs.menu) return
      await fs.write('Outline2', 'menu.json', json(choices))
      fs.menu = encoded
    })
    await attempt('Shared captures', async () => {
      const clips = (await bridge(fs, menu)).filter(item => !fs.clips.has(item))
      for (let i = 0; i < clips.length && current(); i += 128) {
        const batch = clips.slice(i, i+128)
        const events = await batchOf(batch,journal,'ig')
        await receive(events)
        if (events.some(e => e.changes.some(r => r.type === 'outline'))) schedule(20)
        for (const clip of batch) fs.clips.add(clip)
      }
    })
    if (!current()) return
    const files = new Set((await fs.list(ASSETS)).map(f => f.name))
    for (const [key, owner] of references) {
      if (!current()) return
      if (files.has(key) && assets.has(key)) continue
      await attempt(key, async () => {
        if (assets.has(key)) {
          await fs.write(ASSETS, key, await (await blob(key)).arrayBuffer())
        } else if (files.has(key)) {
          const bytes = await fs.read(ASSETS, key)
          if (!bytes.byteLength) throw Error('Waiting for media')
          await saveAsset(key, new Blob([bytes], {type:journal.get(owner)?.mime || ''}))
          changed.add(owner)
        } else throw Error('Waiting for media')
      })
    }
    pending.clear()
    for (const event of journal.events.values()) {
      if ((event.clock || demoInUse) && !present.has(event.id + '.json')) pending.add(event.id)
    }
    await publish(fs, attempt)
    if (current()) error = problems[0] || ''
  }

  async function sync(scan = true) {
    if (folder && scan) folder.scan = true
    if (running) { again = true; return running }
    running = (async () => {
      do {
        again = false
        try {
          if (unsaved.size) await persist([...unsaved])
          if (folder) await pass(folder)
        } catch (e) { error = e.message }
        notify()
      } while (again && !closed)
    })()
    try { await running } finally { running = null }
  }

  function detach() {
    stopWatch?.()
    globalThis.removeEventListener?.('focus',onFocus)
    clearInterval(poll)
    clearTimeout(timer)
    folder = stopWatch = timer = null
    pending.clear()
    name = error = ''
  }
  function attach(source, label) {
    name = label
    folder = {seen:new Map(), clips:new WeakSet()}
    const bound = folder
    for (const method of ['list','read','write']) {
      bound[method] = (...args) => {
        if (folder !== bound || closed) throw Error('Folder changed')
        return source[method](...args)
      }
    }
    stopWatch = source.watch?.(onFocus)
    globalThis.addEventListener?.('focus',onFocus)
    poll = setInterval(sync, desktop ? 12000 : 3000)
    schedule(0)
  }
  async function resume() {
    detach()
    try {
      if (desktop) {
        const label = await desktop.current()
        if (label) attach(desktop, label)
      } else {
        retained = await read('settings','folder')
        if (retained) {
          name = retained.name
          if (await retained.queryPermission({mode:'readwrite'}) === 'granted') attach(webFolder(retained), name)
          else error = 'Reconnect to allow folder access'
        }
      }
    } catch (e) { error = e.message }
  }
  async function connect() {
    try {
      if (desktop) {
        const label = await desktop.choose()
        if (!label) return false
        detach()
        attach(desktop, label)
      } else {
        if (!globalThis.showDirectoryPicker) throw Error('Choose a folder in desktop Outline or a Chromium browser')
        let handle
        if (!folder && retained) {
          try {
            if (await retained.requestPermission({mode:'readwrite'}) === 'granted') handle = retained
          } catch { /* a moved folder can invalidate the grant */ }
          if (!handle) retained = null
        }
        handle ??= await showDirectoryPicker({mode:'readwrite'})
        await write('settings','folder',handle)
        retained = handle
        detach()
        attach(webFolder(handle),handle.name)
      }
      bus.postMessage({folder:true})
      await sync()
      return true
    } catch (e) {
      if (e.name !== 'AbortError') error = e.message
      notify()
      return false
    }
  }
  async function disconnect() {
    detach()
    retained = null
    if (desktop) await desktop.forget()
    else await write('settings','folder',null)
    bus.postMessage({folder:true})
    notify()
  }
  function close() {
    closed = true
    detach()
    db.close()
    bus.close()
  }
  await resume()
  previous = JSON.stringify(status())
  return {
    all:() => journal.all(), get:key => journal.get(key), history:key => journal.history(key),
    put, seed, file, blob, connect, disconnect, sync, status, close
  }
}
