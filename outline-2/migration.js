// Read-only snapshot of Outline's "log/*.jsonl" and "Things/YYYY/...".
// This deliberately never opens a log for writing or executes a stored page.
const key = id => typeof id === 'string' && /^[\w-]{1,40}$/.test(id)
const text = s => typeof s === 'string' ? s : ''
const web = s => /^https?:\/\//i.test(text(s)) ? s : ''
const day = page => /^d:\d{4}-\d{2}-\d{2}$/.test(page)
const outline = page => day(page) ? 'day-' + page.slice(2) : 'g-o-' + page.slice(2)
const thing = id => 'g-t-' + id
const when = row => Number.isSafeInteger(row.made) && row.made > 0 && row.made < 8640000000000000 ? row.made : row.first
const formats = new Map([['picture','image'],['film','video'],['sound','audio'],['pdf','pdf']])

// Writers can arrive out of order. Every field has its own winning timestamp.
async function snapshot(root) {
  const logs = await root.getDirectoryHandle('log')
  const rows = new Map(), types = new Set(['place','line','thing'])
  let invalid = 0, files = 0
  for await (const [name, handle] of logs.entries()) {
    if (handle.kind !== 'file' || !/^[^.].*\.jsonl$/.test(name)) continue
    const content = await (await handle.getFile()).text()
    files++
    const lines = content.split('\n')
    if (lines.pop()) invalid++ // a torn final append
    for (const line of lines) {
      if (!line.trim()) continue
      let op
      try { op = JSON.parse(line) } catch { invalid++; continue }
      if (!Array.isArray(op)) { invalid++; continue }
      const [stamp, type, id, patch] = op
      const time = Number(text(stamp).slice(0,16))
      if (!/^\d{16}-\d{4}-[\w-]{1,40}$/.test(text(stamp)) || time > Date.now() + 86400000 ||
          !types.has(type) || !key(id) || !patch || typeof patch !== 'object' || Array.isArray(patch)) {
        invalid++
        continue
      }
      const k = type + id
      if (!rows.has(k)) rows.set(k, {id,type,first:time,stamps:new Map()})
      const row = rows.get(k)
      row.first = Math.min(time,row.first)
      for (const [prop,val] of Object.entries(patch)) {
        if (!/^(name|gone|made|page|up|pos|words|things|same|grown|look|done|fold|at|kind|file|mime|bytes|src|url|site|about|title|of)$/.test(prop)) continue
        if (stamp > (row.stamps.get(prop) || '')) {
          row.stamps.set(prop, stamp)
          row[prop] = val
        }
      }
    }
  }
  if (!files) throw Error('Choose the original Outline folder containing log/*.jsonl')
  return {rows,invalid}
}

function ordered(lines) {
  const ids = new Set(lines.map(l => l.id)), children = new Map(), seen = new Set(), result = []
  for (const l of lines) {
    const parent = ids.has(l.up) ? l.up : ''
    if (!children.has(parent)) children.set(parent,[])
    children.get(parent).push(l)
  }
  function visit(start) {
    const stack = [{line:start,depth:0}]
    while (stack.length) {
      const {line,depth} = stack.pop()
      if (seen.has(line.id)) continue
      seen.add(line.id)
      result.push({line,depth})
      const under = children.get(line.id) || []
      for (let i = under.length - 1; i >= 0; i--) stack.push({line:under[i],depth:depth + 1})
    }
  }
  for (const root of children.get('') || []) visit(root)
  for (const l of lines) if (!seen.has(l.id)) visit(l) // keep cycles readable
  return result
}

async function localFile(root, row) {
  const parts = text(row.file).split('/')
  if (parts.length !== 3 || parts[0] !== 'Things' || !/^\d{4}$/.test(parts[1]) ||
      !parts[2] || /^[.]/.test(parts[2]) || /[\\:\x00-\x1f]/.test(parts[2])) throw Error('Invalid media path')
  const things = await root.getDirectoryHandle('Things')
  const year = await things.getDirectoryHandle(parts[1])
  const file = await (await year.getFileHandle(parts[2])).getFile()
  if (!file.size || row.bytes && file.size !== row.bytes) throw Error('Incomplete file')
  return file
}

export async function migrate(folderHandle, store) {
  const {rows,invalid} = await snapshot(folderHandle)
  const pending = new Map(), pages = new Map(), counts = {outline:0,piece:0,note:0}
  const existing = id => store.get(id) || pending.get(id)
  function add(record) {
    if (existing(record.id)) return
    pending.set(record.id,record)
    if (Object.hasOwn(counts,record.type)) counts[record.type]++
  }
  let missing = 0
  const active = [...rows.values()].filter(r => !r.gone)
  for (const r of active) {
    const created = when(r)
    if (r.type === 'place') add({id:'g-o-' + r.id, type:'outline', title:text(r.name), created})
    if (r.type === 'line' && typeof r.page === 'string') {
      if (!pages.has(r.page)) pages.set(r.page,[])
      pages.get(r.page).push(r)
    }
    if (r.type !== 'thing' || existing(thing(r.id))) continue
    const media = formats.get(r.kind)
    const url = (media && web(r.src)) || web(r.url)
    const piece = {id:thing(r.id), type:'piece', created, kind:media || (r.kind === 'piece' ? 'quote' : url ? 'link' : 'text'),
      title:text(r.title), text:text(r.words) || text(r.about), url, source:web(r.url) || text(r.site) || 'Outline'}
    if (r.file) {
      let file
      try { file = await localFile(folderHandle,r) } catch { missing++ }
      if (file && media && (media === 'pdf' ? file.type === 'application/pdf' : file.type.startsWith(media + '/'))) {
        piece.asset = await store.file(file)
        piece.mime = file.type || text(r.mime)
      } else if (file && /\.(md|txt|markdown)$/i.test(file.name)) piece.text ||= await file.text()
      else if (file) missing++
    }
    if (media && !piece.asset && !url) piece.kind = 'text'
    add(piece)
    if (key(r.of)) add({id:'g-from-' + r.id,type:'edge',created,from:piece.id,to:thing(r.of),text:'Excerpt from'})
  }

  const source = line => {
    let row = line
    for (let i = 0; i < 50 && !row.grown && key(row.same); i++) {
      const other = rows.get('line' + row.same)
      if (!other || other.gone || other === row) break
      row = other
    }
    return row
  }
  const position = row => text(row.pos) + '!' + row.id
  for (const [page, lines] of pages) {
    const pin = page === 'edge', note = /^[to]:/.test(page)
    if (!pin && !day(page) && !/^[lot]:[\w-]{1,40}$/.test(page)) continue
    const target = page.startsWith('t:') ? thing(page.slice(2)) : outline(page)
    if (day(page)) add({type:'outline', id:target,title:page.slice(2),created:when(lines[0])})
    if (!pin && !existing(target)) continue
    let rank = 0
    for (const {line,depth} of ordered(lines.sort((a,b) => position(a) < position(b) ? -1 : 1))) {
      const body = source(line), created = when(line), words = text(body.words)
      const refs = Array.isArray(body.things) ? body.things.filter(key).map(thing) : []
      const link = /^\[\[([lnt]):([\w-]{1,40})\]\]$/.exec(words)
      const direct = link && (link[1] === 'l' ? 'g-o-' : link[1] === 't' ? 'g-t-' : 'g-l-') + link[2]
      const lineId = 'g-l-' + body.id
      const pieces = refs.filter(id => existing(id))
      if (note) {
        const at = line.at || {}
        if (words) add({id:'g-n-' + line.id, type:'note', piece:target, created, text:words,
          anchor:text(at.exact), x:Number.isFinite(at.x) ? at.x * 100 : undefined,
          y:Number.isFinite(at.y) ? at.y * 100 : undefined, time:at.t})
        pieces.forEach((to,i) => add({id:'g-e-' + line.id + '-' + i,type:'edge',created,from:target,to,text:words}))
        continue
      }
      if (direct && existing(direct)) pieces.unshift(direct)
      else if (words || !pieces.length) {
        const kind = line.look === 'quote' ? 'quote' : text(line.look).startsWith('code') ? 'code' : 'text'
        add({id:lineId,type:'piece',text:words,kind,created:when(body),source:'Outline'})
        pieces.unshift(lineId)
      }
      pieces.forEach((piece,i) => {
        if (pin) {
          const row = pending.get(piece)
          if (row) row.pinned = true
          return
        }
        const style = /^h[1-6]$/.test(line.look) ? 'heading' : line.look === 'todo' ? 'task' : 'body'
        rank += 1024
        add({id:'g-p-' + line.id + '-' + i,type:'place',outline:target,piece,depth,rank,
          style, done:!!line.done,folded:!!line.fold,created})
      })
    }
  }
  const batch = [...pending.values()]
  for (let i = 0; i < batch.length; i += 500) await store.put(...batch.slice(i,i+500))
  const number = key => counts[key] + ' ' + key + (counts[key] === 1 ? '' : 's')
  const summary = batch.length ? 'Imported ' + number('outline') + ', ' + number('piece') + ' and ' + number('note') : 'No new records'
  return summary + (invalid ? ' · ' + invalid + ' incomplete or invalid rows' : '') +
    (missing ? ' · ' + missing + ' missing or unsupported files' : '')
}
