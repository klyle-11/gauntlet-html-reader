import { openStore } from './store.js'
import {
  uid,
  samples,
  index,
  title,
  photo,
  kindOf,
  make,
  parse,
  subtree,
  insert,
  safe,
  host,
  dateKey,
} from './model.js'
import icons from './icons.js'
import { levels, complete, inMode, toCss } from './levels.js'

const $ = (s, el = document) => el.querySelector(s),
  $$ = (s, el = document) => [...el.querySelectorAll(s)]
const esc = (s = '') =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const ic = (name, size = 17) =>
  icons[name]
    ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
    : ''
const button = (a, i, label = '', id = '', cl = '', html = '', extra = '') =>
  `<button type="button" data-act="${a}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}" class="${cl}" ${extra}>${ic(i)}${html}</button>`
const txt = (a, i, label, id = '', cl = '', extra = '') => button(a, i, label, id, cl, esc(label), extra)
const field = (name, label, value = '', type = 'text') =>
  `<label>${label}<input type="${type}" name="${name}" value="${esc(value)}"></label>`
const options = (values, sel) =>
  Object.entries(values)
    .map(([k, v]) => `<option value="${esc(k)}" ${sel === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('')
const drag = (id) => `draggable="true" data-drag="${id}"`
const kindIcons = {
  text: 'StickyNote',
  quote: 'Quote',
  image: 'Image',
  audio: 'AudioLines',
  video: 'Video',
  link: 'Link2',
  pdf: 'FileText',
  code: 'Code',
  outline: 'ListTree',
}
const kinds = {
  text: 'Note',
  quote: 'Quote',
  link: 'Link',
  image: 'Image',
  audio: 'Audio',
  video: 'Video',
  code: 'Code',
  pdf: 'PDF',
}
const tabs = {
  library: ['LayoutGrid', 'Library'],
  inbox: ['Inbox', 'Inbox'],
  today: ['CalendarDays', 'Journal'],
  pinned: ['Pin', 'Pinned'],
}
const palette = ['#e46c49', '#508b75', '#6486c4', '#b48347', '#9b7ebe']
const fonts = {
  Inter: 'Inter',
  Segoe: '"Segoe UI",Inter',
  Serif: 'SourceSerif,Georgia',
  Georgia: 'Georgia,SourceSerif',
  Garamond: 'Garamond,SourceSerif',
  Mono: '"SFMono-Regular",Consolas,monospace',
  Arial: 'Arial,sans-serif',
}
const nav = $('nav'),
  main = $('main'),
  side = $('aside'),
  header = $('header'),
  dialog = $('dialog'),
  native = window.desktop
const pref = JSON.parse(localStorage.outlinePrefs || '{}')
let current = pref.current || 'library',
  query = '',
  filter = 'All',
  sort = pref.sort || 'new',
  view = pref.view || 'grid',
  source = '',
  after = '',
  panel = '',
  selected = '',
  day = dateKey(),
  dock = 'full',
  drawer = false,
  db,
  store,
  notice,
  frame,
  scale = pref.scale || 1
const get = (id) => db.byId.get(id),
  page = (id = current) => db.pages.get(id) || [],
  notes = (id) => db.notes.get(id) || [],
  uses = (id) => db.uses.get(id) || []
const isPage = () => get(current)?.type === 'outline'
const journal = () => current.startsWith('day-')
const mobile = () => innerWidth < 760 || dock !== 'full'
const remember = () => {
  Object.assign(pref, { current, sort, view, scale })
  localStorage.outlinePrefs = JSON.stringify(pref)
}
function toast(t, action = '', label = 'Undo', id = '') {
  const el = $('#toast')
  el.hidden = false
  el.innerHTML = esc(t) + (action ? txt(action, '', label, id) : '')
  clearTimeout(notice)
  notice = setTimeout(() => (el.hidden = true), action ? 6000 : 3000)
}
function failure(e) {
  if (e?.name !== 'AbortError') {
    console.error(e)
    toast(e.message || e)
  }
}
window.addEventListener('unhandledrejection', (e) => failure(e.reason))
const date = (t) =>
  new Date(t || 0).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
function theme() {
  let base = complete({
    background: pref.warm ? '#faf6ec' : '#fbfbfa',
    ink: '#22221f',
    accent: '#c34020',
    muted: '#71716e',
  })
  let dark = !!pref.dark
  if (dark && !pref.warm)
    base = complete({ background: '#202124', ink: '#f2f1eb', accent: '#ff987d', muted: '#bdbeba' })
  document.documentElement.style.cssText =
    toCss(levels(inMode(base, dark), dark)) +
    `;--face:${fonts[pref.font || 'Serif']};--size:${pref.size || 19}px;color-scheme:${dark ? 'dark' : 'light'}`
  document.body.classList.toggle('bare', !!pref.bare)
  document.body.classList.toggle('dark', dark)
  native?.transparent(!!pref.bare)
}
function status() {
  let { connected, name, pending, error } = store.status()
  let el = $('[data-act=sync]', nav)
  if (el) {
    el.innerHTML = `${ic(error ? 'CloudOff' : connected ? 'FolderSync' : 'HardDrive', 16)}<span>${esc(error ? 'Check sync' : connected ? (pending ? 'Syncing…' : name || 'Connected') : 'Local only')}</span><i class="status ${error ? 'warn' : ''}"></i>`
    el.title = error || 'Shared folder and backups'
  }
}
function thumb(p) {
  return p.kind === 'image'
    ? media(p, 'tiny')
    : `<div class="tiny glyph ${p.kind}">${ic(kindIcons[p.kind])}</div>`
}
function sidebar() {
  let pins = db.pieces.filter((p) => p.pinned)
  nav.innerHTML = `<div class="brand"><img src="mark.svg" alt="" width="26">Outline${button('sidebar', 'PanelLeft', 'Toggle sidebar')}</div>
 <div class="scroll"><div class="group">${Object.entries(tabs)
   .map(([id, [icon, label]]) =>
     button(
       'go',
       icon,
       label,
       id,
       'nav ' + (current === id || (id === 'today' && journal()) ? 'active' : ''),
       `<span>${label}</span>` +
         (id === 'inbox' ? `<small>${db.pieces.filter((p) => !uses(p.id).length).length}</small>` : ''),
     ),
   )
   .join('')}</div>
 <div class="section">Outlines${button('new', 'Plus', 'New outline')}</div>
 ${db.outlines
   .filter((o) => !o.id.startsWith('day-'))
   .map((o, i) =>
     button(
       'go',
       '',
       title(o),
       o.id,
       'nav ' + (o.id === current ? 'active' : ''),
       `<i style="color:${palette[i % 5]}">${ic('ListTree', 18)}</i><span>${esc(title(o))}</span>`,
       `data-target="${o.id}" ${drag(o.id)}`,
     ),
   )
   .join('')}
 <div class="section">Within reach${button('go', 'Pin', 'All pinned pieces', 'pinned')}</div>
 ${pins.map((p) => button('open', '', title(p), p.id, 'nav quick', thumb(p) + `<span>${esc(title(p))}</span>`, drag(p.id))).join('') || '<small>Pin pieces to keep them here.</small>'}</div>
 <footer>${button('sync', '', 'Shared folder')}${button('settings', 'Settings', 'Settings')}</footer>`
  status()
}
const quickBox = document.createElement('div')
quickBox.id = 'quickBox'
quickBox.hidden = true
$('#desk').append(quickBox)
quickBox.innerHTML =
  '<textarea rows="1" aria-label="Quick note" id="quickNote"></textarea>' +
  button('quickSave', 'ArrowUp', 'Save quick note')
function quickSave() {
  let field = $('#quickNote')
  if (!field.value.trim()) return field.focus()
  let text = field.value
  field.value = ''
  captureText(text, isPage() ? current : '')
  field.focus()
}
function top() {
  quickBox.hidden = dock === 'full' || !!panel
  $('#quickNote').placeholder = isPage() ? 'Write in ' + title(get(current)) + '…' : 'Save to Inbox…'
  header.innerHTML = `${button('sidebar', 'PanelLeft', 'Show sidebar', '', 'reveal')}${button('back', 'ChevronLeft', 'Back', '', 'wide')}${button('forward', 'ChevronRight', 'Forward', '', 'wide')}
 <div class="search">${ic('Search', 18)}<input id="search" placeholder="${innerWidth < 620 ? 'Search' : 'Search everything'}" aria-label="Search everything" value="${esc(query)}">${query ? button('clear', 'X', 'Clear search') : '<kbd>⌘ K</kbd>'}</div>
 <div class="spacer"></div>${button('appearance', '', 'Appearance', '', 'aa', 'Aa')}${button('dock', 'PanelRight', 'Dock to screen edge')}${button('add', 'Plus', 'Add piece', '', 'primary', '<span>Add piece</span>')}${native ? button('minimize', 'Minus', 'Minimize') + button('close', 'X', 'Close') : ''}`
}
let urls = new Map(),
  enabled = new Set()
function media(p, mode = 'card') {
  let n = photo[p.id],
    local = Number.isInteger(n) ? 'demo/' + n + '.webp' : urls.get(assetKey(p))
  let src = local || (enabled.has(p.id) && safe(p.url))
  if (p.asset && !src) return `<div class="loading ${mode}" data-asset="${p.id}">Loading…</div>`
  if (!src)
    return mode === 'tiny'
      ? `<div class="tiny glyph">${ic('Image')}</div>`
      : txt('load', 'Globe', 'Load ' + p.kind + ' from ' + (host(p.url) || 'source'), p.id, 'load')
  let attr = `src="${esc(src)}" draggable="false"`
  if (p.kind === 'image')
    return `<img ${attr} class="${mode}" loading="lazy" alt="${esc(title(p))}" style="--ratio:${[1.04, 1.4, 0.85, 0.87, 1.26, 1.02, 1.6, 0.95, 1.1][n] || 'auto'}">`
  if (p.kind === 'pdf')
    return local && mode === 'large'
      ? `<iframe src="${esc(src)}" title="PDF"></iframe>`
      : txt('external', 'FileText', 'Open PDF', p.id)
  return `<${p.kind} ${attr} preload="metadata" controls></${p.kind}>`
}
// Read only nearby blobs. PDF viewers get a dedicated, typed URL even if a
// shared workspace references the same bytes as an image elsewhere.
const assetKey = (p) => p.kind + ':' + p.asset
const assetPromises = new Map()
const visible = new IntersectionObserver(
  (entries) => {
    for (let entry of entries)
      if (entry.isIntersecting) {
        visible.unobserve(entry.target)
        loadAsset(entry.target).catch(failure)
      }
  },
  { rootMargin: '300px' },
)
async function loadAsset(el) {
  const p = get(el.dataset.asset)
  if (!p?.asset) return
  const key = assetKey(p)
  if (!assetPromises.has(key) && !urls.has(key)) {
    assetPromises.set(
      key,
      store
        .blob(p.asset)
        .then((b) => {
          if (!b) return
          if (p.kind === 'pdf') b = new Blob([b], { type: 'application/pdf' })
          urls.set(key, URL.createObjectURL(b))
        })
        .finally(() => assetPromises.delete(key)),
    )
  }
  await assetPromises.get(key)
  if (!el.isConnected) return
  if (!urls.has(key)) el.textContent = 'Waiting for file'
  else {
    el.outerHTML = media(p, el.classList[1])
    queueLayout()
  }
}
function hydrate() {
  visible.disconnect()
  for (let el of $$('[data-asset]')) visible.observe(el)
  if (urls.size > 80) {
    const used = new Set($$('[src^="blob:"]').map((n) => n.src))
    for (const [key, url] of urls)
      if (!used.has(url)) {
        URL.revokeObjectURL(url)
        urls.delete(key)
      }
  }
}
const mediaKinds = ['image', 'video', 'audio', 'pdf']
function preview(p) {
  if (mediaKinds.includes(p.kind)) return media(p)
  if (p.kind === 'link')
    return `<div class="linkbody"><div class="site">${ic('Globe', 16)}<span class="clip">${esc(host(p.url))}</span>${ic('ArrowUpRight', 15)}</div><b>${esc(title(p))}</b><p>${esc(p.text)}</p></div>`
  if (p.kind === 'quote')
    return `<div class="quoteBody"><strong>“</strong><div>${esc(p.text)}</div><small>— ${esc(p.source || host(p.url) || title(p))}</small></div>`
  return `<div class="words">${p.title ? '<b>' + esc(p.title) + '</b>' : ''}<div>${esc(p.text || '…')}</div></div>`
}
function card(p) {
  let count = notes(p.id).length,
    id = p.id
  return `<article ${drag(id)} tabindex="0" role="button" aria-label="${esc(title(p))}" data-act="open" data-id="${id}" class="${selected === id ? 'selected' : ''}">
 <div class="surface ${p.kind}">${preview(p)}
 <div class="hover">${button('expand', 'Maximize2', 'Open large', id)}${button('pin', 'Pin', p.pinned ? 'Unpin' : 'Pin', id, p.pinned ? 'marked' : '')}${button('more', 'Ellipsis', 'More actions', id)}</div>
 </div>
 <div class="caption">${ic(kindIcons[p.kind], 15)}<span>${esc(title(p))}</span>${count ? `<small>${ic('MessageSquare', 13)}${count}</small>` : ''}</div>
 <small class="when">${date(p.created)}</small></article>`
}
const filters = {
  All: '',
  Images: 'Image',
  Notes: 'StickyNote',
  Links: 'Link2',
  Quotes: 'Quote',
  Media: 'Video',
}
function matches(p, q) {
  const text = [
    p.title,
    p.text,
    p.source,
    p.url,
    p.kind,
    ...notes(p.id).map((n) => n.text),
    ...uses(p.id).map((u) => get(u.outline)?.title),
  ]
    .join(' ')
    .toLowerCase()
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((w) => text.includes(w))
}
function results() {
  let rows = db.pieces.filter(
    (p) =>
      (query
        ? matches(p, query)
        : current === 'inbox'
          ? !uses(p.id).length
          : current === 'pinned'
            ? p.pinned
            : true) &&
      (!source || source === host(p.source || p.url)) &&
      (!after || p.created >= new Date(after + 'T00:00:00').getTime()) &&
      {
        All: true,
        Images: p.kind === 'image',
        Notes: ['text', 'code'].includes(p.kind),
        Links: p.kind === 'link',
        Quotes: p.kind === 'quote',
        Media: ['audio', 'video', 'pdf'].includes(p.kind),
      }[filter],
  )
  if (sort === 'old') rows.reverse()
  if (sort === 'title') rows.sort((a, b) => title(a).localeCompare(title(b)))
  if (sort === 'used') rows.sort((a, b) => uses(b.id).length - uses(a.id).length)
  if (sort === 'edit') rows.sort((a, b) => b.updated - a.updated)
  return rows
}
const sorts = {
  new: 'Newest first',
  old: 'Oldest first',
  edit: 'Last edited',
  title: 'Title',
  used: 'Most used',
}
let limit = 80
function library() {
  let rows = results()
  let outlines = query ? db.outlines.filter((p) => matches(p, query)) : []
  main.innerHTML = `<section class="library"><div class="heading"><h1>${query ? 'Search results' : tabs[current]?.[1] || 'Library'}</h1><small>${rows.length} piece${rows.length === 1 ? '' : 's'}</small>
 <div class="spacer"></div>${button('sort', 'ArrowDownWideNarrow', 'Sort pieces', '', 'sort', '<span>' + sorts[sort] + '</span>' + ic('ChevronDown', 14))}
 ${button('filter', 'SlidersHorizontal', 'Filter and size', '', source || after ? 'on' : '')}<div class="split"></div>
 ${button('grid', 'LayoutGrid', 'Grid view', '', view === 'grid' ? 'on' : '')}${button('list', 'List', 'List view', '', view === 'list' ? 'on' : '')}</div>
 <div class="filters">${Object.entries(filters)
   .map(([k, i]) => txt('filterKind', i, k, k, k === filter ? 'chosen' : ''))
   .join('')}${source || after ? txt('resetFilter', 'X', 'Clear filters') : ''}</div>
 ${outlines.map((p) => txt('go', 'ListTree', title(p), p.id)).join('')}
 <div class="cards ${view}">${rows.slice(0, limit).map(card).join('')}</div>
 ${!rows.length ? empty(query || source || after || filter !== 'All' ? 'No matching pieces' : current === 'pinned' ? 'Pin a piece to keep it here' : current === 'inbox' ? 'All caught up' : 'Paste a link, drop a file or start writing') : ''}
 ${rows.length > limit ? txt('moreRows', 'Plus', 'Show more') : ''}</section>`
  layout()
}
function empty(s) {
  return `<div class="empty">${ic('Layers', 30)}<h3>${s}</h3>${txt('add', 'Plus', 'Add piece', '', 'primary')}</div>`
}
function layout() {
  let grid = $('.grid')
  if (!grid) return
  let gap = grid.clientWidth < 600 ? 13 : 21,
    n = Math.max(1, Math.round((grid.clientWidth + gap) / (268 * scale))),
    ys = Array(n).fill(0)
  if (grid.clientWidth < 470 && grid.clientWidth > 310 && scale <= 1) {
    n = 2
    ys = [0, 0]
  }
  let w = (grid.clientWidth + gap) / n - gap
  grid.style.setProperty('--w', w + 'px')
  let heights = Array.from(grid.children, (c) => c.offsetHeight)
  Array.from(grid.children).forEach((c, i) => {
    let col = ys.indexOf(Math.min(...ys))
    c.style.transform = `translate(${(w + gap) * col}px,${ys[col]}px)`
    ys[col] += heights[i] + gap + 3
  })
  grid.style.height = Math.max(...ys) + 'px'
}
function queueLayout() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(layout)
}
new ResizeObserver(queueLayout).observe(main)
document.addEventListener('load', queueLayout, true)
document.addEventListener('loadedmetadata', queueLayout, true)
document.fonts.ready.then(queueLayout)

async function init() {
  store = await openStore(remote)
  if (!store.all().length) await store.seed(...samples())
  db = index(store.all())
  if (!tabs[current] && !isPage()) current = 'library'
  if (journal()) day = current.slice(4)
  theme()
  render()
  hook()
}
function render() {
  db = index(store.all())
  document.body.classList.toggle('collapsed', !!pref.collapse)
  document.body.classList.toggle('drawer', drawer)
  edgeTabs()
  if (dock.startsWith('rail')) {
    hydrate()
    return
  }
  sidebar()
  top()
  if (!query && isPage()) editor()
  else library()
  side.hidden = !panel
  if (panel) inspect()
  hydrate()
}
function remote(ids) {
  if (!db) return
  let received = ids.find(
    (id) => !get(id) && store.get(id)?.type === 'piece' && !store.get(id)?.deleted && !id.startsWith('demo-'),
  )
  if (received) {
    latest = received
    if (dock === 'full')
      toast('Received · ' + title(store.get(received)).slice(0, 42), 'open', 'View', received)
  }
  status()
  if (ids.length) refreshRemote(ids)
}
init().catch((e) => {
  failure(e)
  main.textContent = 'Could not open local storage. ' + e.message
})

let pending = new Map(),
  timer,
  deferred = false,
  undo = [],
  redo = [],
  back = [],
  forward = [],
  caret = '',
  solo = '',
  context = '',
  picker = '',
  activeNote = {},
  collection = false,
  showAllNotes = false

function flush() {
  clearTimeout(timer)
  if (!pending.size) return
  const rows = [...pending.values()]
  pending.clear()
  const done = store.put(...rows)
  for (let row of rows) db.byId.set(row.id, store.get(row.id))
  return done
}
function change(...patches) {
  flush()
  let inverse = patches.map((p) => {
    const old = store.get(p.id)
    if (!old) return { id: p.id, deleted: true }
    const out = { id: p.id }
    for (let k in p)
      out[k] = old[k] ?? (typeof p[k] === 'boolean' ? false : typeof p[k] === 'number' ? 0 : '')
    return out
  })
  undo.push({ inverse, patches: patches.map((p) => ({ ...p, deleted: p.deleted ?? false })) })
  if (undo.length > 100) undo.shift()
  redo = []
  store.put(...patches)
  db = index(store.all())
}
function revert(direction) {
  let task = (direction ? redo : undo).pop()
  if (!task) return toast('No more changes')
  flush()
  store.put(...(direction ? task.patches : task.inverse))
  ;(direction ? undo : redo).push(task)
  redraw()
}
function redraw(focus, offset) {
  let pos = main.scrollTop,
    y = side.scrollTop
  db = index(store.all())
  if (!isPage() && !tabs[current]) current = 'library'
  if (panel === 'piece' && !get(selected)) panel = selected = ''
  render()
  main.scrollTop = pos
  side.scrollTop = y
  if (focus) focusLine(focus, offset)
}
function refreshRemote(ids) {
  if ($('[data-write]:focus, #memo:focus, #search:focus, #pick:focus, dialog[open]')) {
    deferred = true
    if (ids.some((id) => pending.has(id) || document.activeElement.dataset.write === id))
      toast('Updated elsewhere · both versions kept in history')
    return
  }
  redraw()
}
window.addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush()
})
document.addEventListener('focusout', () => {
  flush()
  setTimeout(() => {
    if (deferred && !$('input:focus,textarea:focus,dialog[open]')) {
      deferred = false
      redraw()
    }
  }, 100)
})
function go(id, travel = false) {
  flush()
  if (id === 'today') id = 'day-' + dateKey()
  if (id.startsWith('day-')) {
    day = id.slice(4)
    if (!get(id))
      change({
        id,
        type: 'outline',
        title: new Date(day + 'T12:00').toLocaleDateString('en-US', {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
        deleted: false,
      })
  }
  if (!tabs[id] && get(id)?.type !== 'outline') return toast('Outline unavailable')
  if (!travel && current !== id) {
    back.push(current)
    forward = []
  }
  current = id
  drawer = false
  collection = false
  query = after = source = selected = solo = caret = ''
  filter = 'All'
  limit = 80
  panel = isPage() && !mobile() ? 'sources' : ''
  remember()
  render()
  main.scrollTop = side.scrollTop = 0
  if (isPage() && !page().length) $('#emptyline')?.focus()
}
function travel(dir) {
  let dest = (dir ? forward : back).pop()
  if (!dest) return toast('No more pages in this direction')
  ;(dir ? back : forward).push(current)
  go(dest, true)
}
function focusLine(id, at) {
  let el = $('[data-line="' + id + '"] textarea')
  if (!el) return
  el.focus({ preventScroll: true })
  el.selectionStart = el.selectionEnd = at ?? el.value.length
  el.scrollIntoView({ block: 'nearest' })
}
function place(outline, piece, attrs = {}) {
  return { type: 'place', id: uid(), piece, outline, depth: 0, style: 'body', ...attrs }
}
function addRows(entries, dest, at = page(dest).length, base = 0) {
  const lines = entries.map(({ piece, depth = 0, style, done }) =>
    place(dest, piece.id, { depth: depth + base, style: style || 'body', done: !!done }),
  )
  const changes = entries.map((r) => r.piece).filter((p) => !get(p.id))
  if (dest) changes.push(...insert(page(dest), at, lines))
  if (changes.length) change(...changes)
  return lines[0]?.id
}
function attach(id, dest, before) {
  if (id === dest || !get(id)) return toast('Choose a different outline')
  let at = page(dest).findIndex((r) => r.id === before)
  addRows([{ piece: get(id) }], dest, at < 0 ? page(dest).length : at)
  redraw()
  toast('Added to ' + title(get(dest)), 'undo')
}
function groups(rows, i, depth) {
  let branch = subtree(rows, i)
  return branch.map((l) => ({ id: l.id, depth: Math.max(0, (l.depth || 0) + depth) }))
}
function move(id, at) {
  let rows = page(),
    i = rows.findIndex((l) => l.id === id),
    branch = subtree(rows, i)
  if (i < 0 || (at >= i && at <= i + branch.length)) return
  let remaining = rows.filter((l) => !branch.includes(l))
  change(
    ...insert(
      remaining,
      at > i ? at - branch.length : at,
      branch.map((l) => ({ id: l.id })),
    ),
  )
  redraw(id)
}
function editKey(e, el) {
  let id = el.closest('[data-line]')?.dataset.line,
    rows = page(),
    i = rows.findIndex((l) => l.id === id),
    line = rows[i],
    key = e.key,
    offset = el.selectionStart
  if (e.isComposing || !line) return
  let p = get(line.piece)
  if (key === 'Tab') {
    e.preventDefault()
    if (e.shiftKey ? line.depth > 0 : i > 0 && line.depth <= (rows[i - 1].depth || 0)) {
      change(...groups(rows, i, e.shiftKey ? -1 : 1))
      redraw(id, offset)
    }
  } else if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(key)) {
    e.preventDefault()
    let end = i + subtree(rows, i).length
    move(id, key === 'ArrowUp' ? Math.max(0, i - 1) : end + subtree(rows, end).length)
  } else if (key === 'Enter' && !e.shiftKey && (p.kind !== 'code' || e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    let value = el.value
    if (!value && line.depth) {
      change(...groups(rows, i, -1))
      return redraw(id, 0)
    }
    let next = make(value.slice(el.selectionEnd))
    let at = line.folded ? i + subtree(rows, i).length : i + 1
    let added = place(current, next.id, {
      depth: (line.depth || 0) + (line.style === 'heading' && !line.folded ? 1 : 0),
      style: line.style === 'task' ? 'task' : 'body',
    })
    flush()
    change({ id: p.id, text: value.slice(0, offset) }, next, ...insert(rows, at, [added]))
    redraw(added.id, 0)
  } else if (key === 'Backspace' && offset === 0 && !el.selectionEnd) {
    e.preventDefault()
    if (line.depth > 0) {
      change(...groups(rows, i, -1))
      return redraw(id, 0)
    }
    let prev = rows[i - 1],
      other = get(prev?.piece)
    if (
      !el.value ||
      (other?.kind === 'text' &&
        other.id !== p.id &&
        uses(p.id).length === 1 &&
        !notes(p.id).length &&
        !p.title &&
        !p.source &&
        !db.edges.has(p.id))
    ) {
      let last = other?.text || ''
      change(
        { id, deleted: true },
        ...(!el.value && !notes(p.id).length && uses(p.id).length === 1 ? [{ id: p.id, deleted: true }] : []),
        ...(el.value
          ? [
              { id: other.id, text: last + el.value },
              { id: p.id, deleted: true },
            ]
          : []),
      )
      redraw(prev?.id, last.length)
      if (!page().length) $('#emptyline')?.focus()
    }
  } else if (
    ((key === 'ArrowUp' && !offset) || (key === 'ArrowDown' && offset === el.value.length)) &&
    !e.shiftKey
  ) {
    let lines = $$('.line textarea'),
      next = lines[lines.indexOf(el) + (key === 'ArrowUp' ? -1 : 1)]
    if (next) {
      e.preventDefault()
      next.focus()
      next.selectionStart = next.selectionEnd = key === 'ArrowUp' ? next.value.length : 0
    }
  }
}
function inputLine(el) {
  let line = el.closest('[data-line]')?.dataset.line,
    p = get(el.dataset.write),
    value = el.value,
    key = el.dataset.field || 'text'
  let style = { '# ': 'heading', '## ': 'heading', '[] ': 'task', '- [ ] ': 'task', '- ': 'body' }[value]
  if (typeof style === 'string' && line) {
    change({ id: line, style }, { id: p.id, text: '' })
    redraw(line, 0)
    return
  }
  let mirror = el.parentNode.querySelector('.inktext')
  if (mirror) mirror.textContent = value || ' '
  if (key === 'title') {
    const label = $('main .toolbar .clip')
    if (label) label.textContent = value
    for (let span of $$('nav [data-target="' + p.id + '"] span')) span.textContent = value
  } else {
    for (let field of $$('[data-write="' + p.id + '"]'))
      if (field !== el) {
        field.value = value
        let label = field.nextElementSibling
        if (label?.classList.contains('inktext')) label.textContent = value
      }
  }
  pending.set(p.id, { id: p.id, [key]: value })
  clearTimeout(timer)
  timer = setTimeout(flush, 350)
}
function refs(p) {
  return [...(p.text || '').matchAll(/\[\[([^\]]+)\]\]/g)]
    .map((m) => txt('wiki', 'ArrowUpRight', m[1], m[1], 'tag'))
    .join('')
}
function visibleNotes(id, where = current) {
  return notes(id).filter((n) => !n.outline || n.outline === where || !where)
}
function annotatedMedia(p, l) {
  const comments = visibleNotes(p.id)
  let captions = comments.filter((n) => n.x == null)
  const tags = comments
    .filter((n) => n.x != null)
    .map((n) =>
      button('open', '', n.text, p.id, 'sticker', esc(n.text), 'style="left:' + n.x + '%;top:' + n.y + '%"'),
    )
    .join('')
  return `<figure style="width:${l.width || 58}%"><div class="art">${media(p, 'large')}${pref.annotations ? tags : ''}</div>
 <figcaption>${esc(title(p))}</figcaption>
 ${pref.annotations ? captions.map((n) => '<p class="marginNote">' + esc(n.text) + '</p>').join('') : ''}</figure>`
}
function lineBody(p, l) {
  if (p.type === 'outline') return txt('go', 'ListTree', title(p), p.id, 'nested')
  if (mediaKinds.includes(p.kind)) return annotatedMedia(p, l)
  if (p.kind === 'link' || p.kind === 'quote')
    return `<div class="reference" data-act="open" data-id="${p.id}" tabindex="0">${p.kind === 'quote' ? '<q>' + esc(p.text) + '</q>' : ''}<div>${ic(kindIcons[p.kind], 15)} ${esc(title(p))} · ${esc(host(p.source || p.url))}</div></div>`
  return `${p.title ? '<b>' + esc(p.title) + '</b>' : ''}<textarea rows="1" data-write="${p.id}" aria-label="Write" placeholder="Write…">${esc(p.text)}</textarea><span class="inktext" aria-hidden="true">${esc(p.text || ' ')}</span>${refs(p)}`
}
function journalActivity() {
  if (!journal()) return ''
  const captures = db.pieces.filter(
    (p) =>
      dateKey(new Date(p.created)) === day &&
      !uses(p.id).some((l) => l.outline === current) &&
      (!uses(p.id).length || p.kind !== 'text' || p.source),
  )
  if (!captures.length) return ''
  const thumbnails = captures
    .slice(0, 48)
    .map((p) =>
      button(
        'open',
        '',
        title(p),
        p.id,
        'dayPiece',
        thumb(p) + '<span>' + esc(title(p)) + '</span>',
        drag(p.id),
      ),
    )
    .join('')
  return `<div class="journalGroup"><small>Collected this day · ${captures.length}</small><div class="daystrip">${thumbnails}</div></div>`
}
function editor() {
  let o = get(current),
    rows = page(),
    hidden = Infinity,
    all = []
  if (!rows.some((l) => l.id === solo)) solo = ''
  let due = journal()
    ? [...db.pieces, ...db.outlines].filter((p) => p.review && dateKey(new Date(p.review)) <= day)
    : []
  rows.forEach((l, i) => {
    let d = l.depth || 0
    if ((!solo && d > hidden) || (solo && solo !== l.id)) return
    hidden = l.folded ? d : Infinity
    let p = get(l.piece),
      n = visibleNotes(p.id).length
    if (collection) {
      all.push(
        `<div class="slot" data-line="${l.id}">${p.type === 'outline' ? mini(p, 'go') : card(p)}${
          pref.annotations
            ? visibleNotes(p.id)
                .map((n) => '<p class="marginNote">' + esc(n.text) + '</p>')
                .join('')
            : ''
        }</div>`,
      )
      return
    }
    all.push(`<div data-line="${l.id}" class="line ${l.style === 'heading' ? 'headingText' : ''} ${l.done ? 'done' : ''} ${p.kind === 'code' ? 'code' : ''}" style="--depth:${Math.min(d, 12)};${l.size ? '--size:' + l.size + 'px' : ''}">
 <div class="handles">${button('line', 'GripVertical', 'Move or format line', l.id, 'grip', '', drag(p.id))}${rows[i + 1]?.depth > d ? button('fold', l.folded ? 'ChevronRight' : 'ChevronDown', 'Fold section', l.id) : ''}${l.style === 'task' ? button('done', l.done ? 'SquareCheck' : 'Square', 'Toggle task', l.id) : ''}</div>
 <div class="body">${lineBody(p, l)}${
   pref.annotations && !mediaKinds.includes(p.kind)
     ? visibleNotes(p.id)
         .map((n) => '<p class="marginNote">' + esc(n.text) + '</p>')
         .join('')
     : ''
 }</div>
 ${button('open', 'MessageSquare', 'View notes and connections', p.id, n ? 'count' : 'comment', n || '')}</div>`)
  })
  let name = esc(title(o))
  let backlinks = db.pieces.filter((p) => p.text?.includes('[[' + title(o) + ']]'))
  main.innerHTML = `<div class="toolbar">${journal() ? `<input type="date" value="${day}" id="day" aria-label="Journal date">` : button('go', 'LayoutGrid', 'Library', 'library', '', 'Library') + '<span> / </span><span class="clip">' + name + '</span>'}
 <div class="spacer"></div>${button('collection', collection ? 'ListTree' : 'Grid2X2', collection ? 'Write in outline' : 'View as collection')}${button('solo', solo ? 'List' : 'Focus', solo ? 'Show all lines' : 'One line at a time')}${button('open', 'MessageSquare', 'Outline notes', current)}${button('book', 'Ellipsis', 'Outline actions', current)}${button('sources', 'PanelRight', 'Reference shelf', '', panel === 'sources' ? 'on' : '')}</div>
 <section class="page ${collection ? 'spread' : ''}" data-target="${current}">
 <textarea rows="1" class="pageTitle" aria-label="Outline title" data-write="${current}" data-field="title" ${journal() ? 'readonly' : ''} placeholder="Untitled">${esc(o.title)}</textarea>
 ${journalActivity()}
 ${due.map((p) => mini(p, 'open', txt('again', 'Repeat2', 'Reviewed', p.id))).join('')}
 ${collection ? '<div class="slots">' + all.join('') + '</div>' : all.join('')}
 ${solo ? '<div class="row">' + txt('prev', 'ChevronLeft', 'Previous') + txt('next', 'ChevronRight', 'Next') + '</div>' : '<textarea rows="1" id="emptyline" placeholder="Write or drop a reference…" aria-label="Add a line"></textarea>'}
 ${backlinks.length ? '<div class="section">Mentioned by</div>' + backlinks.map((p) => txt('open', 'CornerUpLeft', title(p), p.id)).join('') : ''}</section>`
}
function openPiece(id) {
  if (id === latest) latest = ''
  if (!get(id)) db = index(store.all())
  if (!get(id)) return toast('Piece unavailable')
  showAllNotes = false
  context = isPage() ? current : ''
  selected = id
  panel = 'piece'
  drawer = false
  activeNote = {}
  redraw()
  side.scrollTop = 0
}
function closeSide() {
  panel = selected = ''
  redraw()
}
function mini(p, a = 'open', append = '') {
  return `<div class="mini row" ${drag(p.id)}>${button(a, '', title(p), p.id, '', thumb(p) + '<span class="clip">' + esc(title(p)) + '</span>')}${append}</div>`
}
function shelf() {
  let seen = new Set(page().map((l) => l.piece))
  let list = db.pieces
    .filter((p) => matches(p, picker))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  let group = (rows) =>
    rows
      .slice(0, 60)
      .map((p) => mini(p, 'open', button('insert', 'Plus', 'Insert into outline', p.id)))
      .join('')
  return `<div class="shelf"><div class="section">On this page</div>${group(list.filter((p) => seen.has(p.id) && p.kind !== 'text')) || '<small>Drop pieces between your lines.</small>'}
 <div class="section">Library</div>${group(list.filter((p) => !seen.has(p.id))) || '<small>No other matches</small>'}</div>`
}
const link = (url, label) =>
  safe(url)
    ? `<a href="${esc(safe(url))}" target="_blank" rel="noopener noreferrer">${esc(label || host(url))}${ic('ArrowUpRight', 14)}</a>`
    : ''
function shownNotes(p) {
  return showAllNotes ? notes(p.id) : visibleNotes(p.id, context)
}
function noteList(p) {
  return shownNotes(p)
    .map(
      (
        n,
      ) => `<div class="memo" id="memo-${n.id}"><small>${n.outline ? esc(title(get(n.outline))) + ' · ' : ''}${date(n.created)}${button('editNote', 'Pencil', 'Edit note', n.id)}${button('delete', 'X', 'Remove note', n.id)}</small>
 ${n.anchor ? '<q>' + esc(n.anchor) + '</q>' : ''}${n.time != null ? txt('seek', 'Play', n.time.toFixed(1) + 's', n.id) : ''}<p>${esc(n.text)}</p></div>`,
    )
    .join('')
}
function detail(p) {
  let id = p.id,
    items = db.edges.get(id) || [],
    isBook = p.type === 'outline'
  let old = store.history(id)
  let sourceUrl = p.kind === 'quote' && p.url ? p.url : safe(p.source) || p.url
  let visual = mediaKinds.includes(p.kind)
  return `<div class="detail">
 ${
   visual
     ? `<div class="visual ${p.kind}">${media(p, 'large')}${
         p.kind === 'image'
           ? shownNotes(p)
               .map((n, i) =>
                 n.x != null
                   ? button('point', '', n.text, n.id, 'point', i + 1, `style="left:${n.x}%;top:${n.y}%"`)
                   : '',
               )
               .join('')
           : ''
       }</div>`
     : ''
 }
 <h2>${esc(title(p))}</h2>
 <div class="meta">${ic(kindIcons[p.kind] || 'ListTree', 15)} ${link(sourceUrl) || esc(p.source || kinds[p.kind] || 'Outline')} · ${date(p.created)}</div>
 ${p.text && (p.title || p.text !== title(p)) ? '<div class="read ' + p.kind + '">' + esc(p.text) + '</div>' : ''}
 ${p.url && p.url !== sourceUrl ? link(p.url, 'Original file') : ''}
 <div class="row actions">${isPage() && current !== id ? txt('insert', 'Plus', 'Insert', id, 'primary') : ''}${isBook ? txt('go', 'ListTree', 'Open', id) : txt('target', 'ListPlus', 'Add to…', id)}${txt('connect', 'Link2', 'Connect', id)}${button('more', 'Ellipsis', 'More actions', id)}</div>
 <div class="section">Notes · ${shownNotes(p).length}${context && visibleNotes(id, context).length !== notes(id).length ? txt('otherNotes', '', showAllNotes ? 'This outline' : 'Show other contexts') : ''}</div>
 <div class="compose"><div id="anchor"></div><textarea id="memo" rows="2" placeholder="${p.kind === 'image' ? 'Click a point or write a note…' : 'Write a note…'}"></textarea><div class="row">${context && id !== context ? `<select id="scope" aria-label="Note context">${options({ '': 'Everywhere', [context]: 'In ' + title(get(context)) }, '')}</select>` : '<small>Everywhere</small>'}<div class="spacer"></div>${button('note', 'ArrowUp', 'Save note', '', 'primary')}</div></div>
 ${noteList(p)}
 ${items.length ? '<div class="section">Connections</div>' + items.map((e) => mini(get(e.from === id ? e.to : e.from), 'open', button('delete', 'Link2Off', 'Disconnect', e.id)) + (e.text ? '<small>' + esc(e.text) + '</small>' : '')).join('') : ''}
 <div class="section">Used in</div>${
   uses(id)
     .map((l) => txt('locate', 'ListTree', title(get(l.outline)), l.id, 'location'))
     .join('') || '<small>In the library</small>'
 }
 ${old.length ? txt('history', 'History', 'Earlier versions (' + old.length + ')', id, 'location') : ''}</div>`
}
function inspect() {
  let shelfOpen = panel === 'sources',
    p = get(selected)
  side.innerHTML = `<div class="toolbar">${!shelfOpen && isPage() ? button('sources', 'ChevronLeft', 'Back to references') : ''}<b>${shelfOpen ? 'References' : 'Piece'}</b><div class="spacer"></div>
 ${shelfOpen || p?.type === 'outline' ? '' : button('pin', 'Pin', p.pinned ? 'Unpin' : 'Pin', selected, p.pinned ? 'marked' : '') + button('expand', 'Maximize2', 'Expand')}
 ${button('closeSide', 'X', 'Close panel')}</div>
 ${shelfOpen ? `<div class="search">${ic('Search')}<input id="pick" value="${esc(picker)}" placeholder="Find a reference"></div>${shelf()}` : detail(p)}`
  if (!shelfOpen) {
    $('#memo').value = memoDrafts.get(p.id) || ''
    if (Object.keys(activeNote).length) noteAnchor(activeNote)
  }
  hydrate()
}

let submit,
  memoDrafts = new Map(),
  pasteFiles = []
// Freeze the reading order for this visit. The desk's selection and unsent
// inspector memo belong to the desk, even when the reader visits another piece.
let study
const studyDrafts = new Map()
function beginStudy(id) {
  const outline = !query && isPage() ? current : ''
  const ids = outline
    ? $$('.line[data-line], .slot[data-line]', main).map((el) => get(el.dataset.line)?.piece)
    : results().map((p) => p.id)
  const items = [...new Set(ids)].filter((key) => get(key)?.type === 'piece')
  study = { ids: items.includes(id) ? items : [id], outline, dirty: false }
  showStudy(id)
}
// Scale the image element itself so every percentage point stays on the image,
// even as a second reference comes into view or the screen rotates.
dialog.addEventListener(
  'load',
  (e) => {
    if (e.target.matches('.studyFrame > img') && e.target.naturalHeight)
      e.target.style.width = 'min(100cqw, ' + (100 * e.target.naturalWidth) / e.target.naturalHeight + 'cqh)'
  },
  true,
)
function showStudy(id) {
  const { ids, outline } = study
  const pos = ids.indexOf(id),
    p = get(id)
  if (!p || pos < 0) return
  study.pos = pos
  const key = JSON.stringify([outline, id])
  if (!studyDrafts.has(key)) studyDrafts.set(key, { text: '', scope: '', anchor: {} })
  study.draft = studyDrafts.get(key)
  const held = get(study.held)
  const canCompare = p.kind === 'image' && ids.some((key) => key !== id && get(key).kind === 'image')
  const start = Math.max(0, Math.min(pos - 3, ids.length - 7))
  const strip = ids
    .slice(start, start + 7)
    .map((key) => {
      const item = get(key)
      return button(
        'studyJump',
        item.kind === 'image' ? '' : kindIcons[item.kind],
        title(item),
        key,
        '',
        item.kind === 'image' ? media(item, 'tiny') : '',
        'aria-current="' + (key === id) + '"',
      )
    })
    .join('')
  submit = null
  dialog.className = 'gallery'
  dialog.setAttribute('aria-label', 'Reference viewer')
  dialog.innerHTML = `<div class="studyHead row">
    <h2 class="clip">${esc(title(p))}</h2>
    ${held || canCompare ? button('studyCompare', 'Columns2', held ? 'Stop comparing' : 'Compare with another image', '', 'compare', held ? 'Done' : 'Compare') : ''}
    ${
      ids.length > 1
        ? button('earlier', 'ArrowLeft', 'Previous piece') +
          '<small aria-live="polite">' +
          (pos + 1) +
          ' / ' +
          ids.length +
          '</small>' +
          button('later', 'ArrowRight', 'Next piece')
        : ''
    }
    ${button('dismiss', 'X', 'Close viewer')}</div>
    <div class="studyBody"><div class="studyPair">
      ${held && held.id !== id ? '<div class="studyHeld"><div class="clip">' + esc(title(held)) + '</div>' + media(held, 'large') + '</div>' : ''}
      <div class="studyStage">
      <div class="studyFrame">${mediaKinds.includes(p.kind) ? media(p, 'large') : preview(p)}</div>
    </div></div><div class="studyNotes">
      <b>Notes</b>
      <div class="studyList"></div>
      <div class="studyCompose">
        <div id="studyAnchor" class="row"></div>
        <textarea id="studyMemo" aria-label="Write a note" placeholder="${p.kind === 'image' ? 'Click a point or write a note…' : 'Write a note…'}"></textarea>
        <div class="row">${outline ? '<select aria-label="Note context">' + options({ '': 'Everywhere', [outline]: 'In ' + title(get(outline)) }, study.draft.scope) + '</select>' : '<small>Everywhere</small>'}
        <div class="spacer"></div>${button('studySave', 'ArrowUp', 'Save note', '', 'primary')}</div>
      </div>
    </div></div>
    ${ids.length > 1 ? '<div class="studyStrip">' + strip + '</div>' : ''}`
  $('#studyMemo').value = study.draft.text
  $('#studyMemo').oninput = (e) => (study.draft.text = e.target.value)
  const scope = $('.studyCompose select')
  if (scope) scope.onchange = () => (study.draft.scope = scope.value)
  const player = $('video,audio', dialog)
  if (player)
    player.onpause = () => {
      if (player.isConnected && player.currentTime) studyAnchor({ time: player.currentTime })
    }
  if (!dialog.open) dialog.showModal()
  $('[data-act="dismiss"]', dialog).focus({ preventScroll: true })
  studyNotes()
  hydrate()
}
function studyNotes() {
  const id = study.ids[study.pos],
    rows = visibleNotes(id, study.outline)
  $$('.studyFrame .point').forEach((el) => el.remove())
  $('.studyList').innerHTML = rows
    .map((n, i) => {
      if (n.x != null)
        $('.studyFrame').insertAdjacentHTML(
          'beforeend',
          button('studyPoint', '', n.text, n.id, 'point', i + 1, `style="left:${n.x}%;top:${n.y}%"`),
        )
      return `<div id="study-${n.id}" class="memo"><small>${n.x != null ? i + 1 + ' · ' : ''}${esc(n.outline ? title(get(n.outline)) : date(n.created))}</small>
      ${n.time != null ? txt('studySeek', 'Play', n.time.toFixed(1) + 's', n.id) : ''}
      ${n.anchor ? '<q>' + esc(n.anchor) + '</q>' : ''}<p>${esc(n.text)}</p></div>`
    })
    .join('')
  studyAnchor(study.draft.anchor, false)
}
function studyAnchor(anchor, focus = true) {
  study.draft.anchor = anchor
  $('.studyFrame .pendingPoint')?.remove()
  if (anchor.x != null)
    $('.studyFrame').insertAdjacentHTML(
      'beforeend',
      `<span class="point pendingPoint" style="left:${anchor.x}%;top:${anchor.y}%"></span>`,
    )
  $('#studyAnchor').innerHTML = Object.keys(anchor).length
    ? (anchor.time != null ? anchor.time.toFixed(1) + 's' : 'Point on image') +
      button('studyClear', 'X', 'Clear anchor')
    : ''
  if (focus) $('#studyMemo').focus()
}
function studyAction(a, id) {
  const { ids, pos, draft } = study
  if (a === 'later' || a === 'earlier')
    return showStudy(ids[(pos + ids.length + (a === 'later' ? 1 : -1)) % ids.length])
  if (a === 'studyCompare') {
    if (study.held) {
      delete study.held
      return showStudy(ids[pos])
    }
    study.held = ids[pos]
    const next = [...ids.slice(pos + 1), ...ids.slice(0, pos)].find((key) => get(key).kind === 'image')
    return showStudy(next)
  }
  if (a === 'studyJump') return showStudy(id)
  if (a === 'load') {
    enabled.add(id)
    return showStudy(id)
  }
  if (a === 'studyClear') return studyAnchor({})
  if (a === 'studySeek') {
    const player = $('video,audio', dialog)
    if (player) {
      player.currentTime = get(id).time
      player.play().catch(failure)
    }
    return
  }
  if (a === 'studyPoint') {
    const row = document.getElementById('study-' + id)
    row.scrollIntoView({ block: 'nearest' })
    row.animate([{ background: 'var(--rule)' }, { background: 'transparent' }], 650)
    return
  }
  if (a === 'studySave') {
    const text = draft.text.trim()
    if (!text) return $('#studyMemo').focus()
    change({ type: 'note', id: uid(), piece: ids[pos], outline: draft.scope, text, ...draft.anchor })
    draft.text = $('#studyMemo').value = ''
    draft.anchor = {}
    study.dirty = true
    studyNotes()
    $('.studyList').scrollTop = 0
    $('#studyMemo').focus()
  }
}
dialog.addEventListener('close', () => {
  if (!study || dialog.open) return
  const dirty = study.dirty
  study = null
  for (const [key, draft] of studyDrafts) if (!draft.text) studyDrafts.delete(key)
  dialog.removeAttribute('aria-label')
  dialog.replaceChildren()
  if (dirty) {
    const origin = document.activeElement.closest('article')?.dataset.id
    redraw()
    if (origin)
      main.querySelector('article[data-id="' + CSS.escape(origin) + '"]')?.focus({ preventScroll: true })
  }
})

function modal(name, content, confirm = '', onSubmit, focus = true) {
  dialog.className = ''
  dialog.innerHTML = `<form><div class="row"><h2>${esc(name)}</h2>${button('dismiss', 'X', 'Close dialog')}</div>${content}${confirm ? '<div class="row"><div class="spacer"></div><button class="primary">' + esc(confirm) + '</button></div>' : ''}</form>`
  submit = onSubmit
  if (!dialog.open) dialog.showModal()
  if (focus) $('textarea,input:not([type=checkbox])', dialog)?.focus()
  hydrate()
}
function menu(name, id, items) {
  modal(name, items.map(([action, i, label, c]) => txt(action, i, label, id, 'item ' + (c || ''))).join(''))
}
function targetSelect(value = '') {
  return `<label>Save to<select name="dest">${options({ '': 'Inbox', ...Object.fromEntries(db.outlines.map((p) => [p.id, title(p)])), new: '+ New outline…' }, value)}</select></label>`
}
function newOutline(piece = '', destAction) {
  modal('New outline', field('title', 'Name'), 'Create', ({ title }) => {
    let o = { type: 'outline', id: uid(), title: title.trim() || 'Untitled' }
    change(o, ...(piece ? [place(o.id, piece, { rank: 1024 })] : []))
    go(o.id)
    if (destAction) destAction(o.id)
  })
}
function target(id) {
  modal(
    'Add to outline',
    txt('new', 'Plus', 'New outline', id, 'item') +
      db.outlines
        .filter((p) => p.id !== id)
        .map((p) => txt('attach', 'ListTree', title(p), id, 'item', `data-dest="${p.id}"`))
        .join(''),
  )
}
function noteAnchor(data) {
  activeNote = data
  if (!$('#anchor')) return
  $('#anchor').innerHTML = Object.keys(data).length
    ? esc(data.anchor || (data.time != null ? 'At ' + data.time.toFixed(1) + 's' : 'Point on image')) +
      button('cancelAnchor', 'X', 'Clear anchor')
    : ''
  if (Object.keys(data).length) $('#memo').focus()
}
function saveNote() {
  let text = $('#memo').value.trim()
  if (!text) return $('#memo').focus()
  change({
    type: 'note',
    piece: selected,
    text,
    id: uid(),
    outline: $('#scope')?.value || '',
    ...activeNote,
  })
  activeNote = {}
  memoDrafts.delete(selected)
  redraw()
  $('#memo').focus()
}
async function captureFiles(files, dest, before, source = '') {
  let entries = []
  for (let file of files) {
    let kind = kindOf(file.name, file.type)
    if (kind === 'text') {
      if (
        !file.type.startsWith('text/') &&
        !/\.(md|markdown|txt|js|ts|py|css|json|log|csv|rs|go|cpp|java)$/i.test(file.name)
      ) {
        toast('Unsupported file · ' + file.name)
        continue
      }
      let text = await file.text()
      if (/\.(md|markdown|txt)$/i.test(file.name)) entries.push(...parse(text, file.name))
      else entries.push({ piece: make(text, { kind: 'code', title: file.name, source: file.name }) })
    } else {
      let asset = await store.file(file)
      entries.push({
        piece: make('', { kind, asset, title: file.name, source: source || 'Local file', mime: file.type }),
      })
    }
  }
  if (entries.length) finishCapture(entries, dest, before)
}
function finishCapture(entries, dest, before, note) {
  let at = page(dest).findIndex((l) => l.id === before)
  let first = addRows(entries, dest, at < 0 ? page(dest).length : at)
  if (dest === current) {
    let pos = page().findIndex((l) => l.id === first)
    caret = page()[pos + entries.length - 1]?.id
  }
  if (note?.trim()) change({ id: uid(), type: 'note', piece: entries[0].piece.id, text: note })
  if (query || (!isPage() && current !== 'library' && current !== 'inbox')) go(dest || 'inbox')
  filter = 'All'
  after = source = ''
  redraw()
  if (dest === current) $('[data-line="' + first + '"]')?.scrollIntoView({ block: 'nearest' })
  else main.scrollTop = 0
  toast('Saved to ' + (dest ? title(get(dest)) : 'Inbox'), 'open', 'View', entries[0].piece.id)
}
function captureText(text, dest, before, source = '') {
  if (!text.trim()) return
  let items =
    /\n/.test(text) && (/^# |^[-*] /m.test(text) || text.trim().split('\n').length > 3)
      ? parse(text, source)
      : [{ piece: make(text, { source }) }]
  if (items.length) finishCapture(items, dest, before)
}
function addDialog(p) {
  const isFile = p?.asset || Number.isInteger(photo[p?.id])
  const kindsEdit = isFile ? { [p.kind]: kinds[p.kind] } : { auto: 'Automatic', ...kinds }
  modal(
    p ? 'Edit piece' : 'Add piece',
    `
 ${!p ? '<div class="row">' + txt('file', 'Upload', 'Choose files') + (native ? txt('snip', 'ScanLine', 'Screenshot') : '') + '<small id="chosenFiles">or paste below</small></div>' : ''}
 <textarea name="text" placeholder="Paste a link, quote or Markdown, or write…" aria-label="Content">${esc(p?.text || p?.url)}</textarea>
 ${field('title', 'Title', p?.title)}
 <div class="row"><label>Kind<select name="kind">${options(kindsEdit, p?.kind || 'auto')}</select></label>${p ? '' : targetSelect(isPage() ? current : '')}</div>
 ${field('source', 'Source or author', p?.source)}
 ${p ? (p.url && p.text ? field('url', 'URL', p.url) : '') : field('note', 'Note')}
 `,
    p ? 'Save' : 'Save piece',
    async (data) => {
      let save = (dest) => {
        if (pasteFiles.length && !p) return captureFiles(pasteFiles, dest, null, data.source)
        if (!data.text.trim() && !data.title.trim() && !isFile) return
        if (!p && data.kind === 'auto' && !data.title && data.text.includes('\n')) {
          let items = parse(data.text, data.source)
          if (items.length) return finishCapture(items, dest, null, data.note)
        }
        let piece = make(data.text, { title: data.title.trim(), source: data.source.trim() })
        if (data.kind !== 'auto') piece.kind = data.kind
        if (data.url) piece.url = safe(data.url)
        if (p) {
          change({ ...piece, id: p.id })
          redraw()
          return
        }
        finishCapture([{ piece }], dest, null, data.note)
      }
      if (data.dest === 'new') newOutline('', save)
      else await save(data.dest)
    },
  )
  pasteFiles = []
}
function more(id) {
  let p = get(id)
  menu(title(p).slice(0, 55), id, [
    ...(p.type === 'piece'
      ? [
          ['edit', 'Pencil', 'Edit piece'],
          ['pin', 'Pin', p.pinned ? 'Unpin' : 'Pin within reach'],
        ]
      : []),
    ['target', 'ListPlus', 'Add to outline'],
    ['connect', 'Link2', 'Connect to another piece'],
    ['copy', 'Copy', 'Copy text or URL'],
    ['permalink', 'Link', 'Copy local link'],
    ...(p.asset ? [['download', 'Download', 'Save original file']] : []),
    ['review', 'Bell', p.review ? 'Remove from review' : 'Review tomorrow'],
    ['history', 'History', 'Earlier versions'],
    ['delete', 'Trash2', 'Move to trash', 'danger'],
  ])
}
function lineMenu(id) {
  let l = get(id),
    p = get(l.piece)
  modal(
    'Line',
    `<div class="row">${['body', 'heading', 'task'].map((s) => txt('style', '', s[0].toUpperCase() + s.slice(1), id, s === l.style ? 'chosen' : '', `data-value="${s}"`)).join('')}</div>
 <label>${mediaKinds.includes(p.kind) ? 'Width (%)' : 'Text size (px)'}<input type="range" id="measure" data-id="${id}" ${mediaKinds.includes(p.kind) ? 'min="25" max="100" value="' + (l.width || 58) + '"' : 'min="12" max="46" value="' + (l.size || pref.size || 19) + '"'}></label>
 ${txt('up', 'ArrowUp', 'Move up', id, 'item')}${txt('down', 'ArrowDown', 'Move down', id, 'item')}
 ${txt('open', 'MessageSquare', 'Notes & connections', p.id, 'item')}${txt('more', 'Ellipsis', 'Piece actions', p.id, 'item')}${txt('delete', 'X', 'Remove from outline', id, 'item danger')}`,
  )
}
function appearance() {
  modal(
    'Appearance',
    `<div class="row">${txt('dark', pref.dark ? 'Sun' : 'Moon', pref.dark ? 'Light mode' : 'Dark mode')}${txt('warm', 'Palette', 'Warm paper', '', pref.warm ? 'chosen' : '')}${txt('bare', 'Layers', 'No background', '', pref.bare ? 'chosen' : '')}</div>
 <p>In the desktop window, no background shows the app behind your words.</p>
 <label>Writing font<select id="font">${options({ Inter: 'Inter', Segoe: 'Segoe UI', Serif: 'Source Serif 4', Georgia: 'Georgia', Garamond: 'Garamond', Mono: 'Monospace', Arial: 'Arial' }, pref.font || 'Serif')}</select></label>
 <label>Size · ${pref.size || 19}px<input id="fontSize" type="range" min="13" max="34" value="${pref.size || 19}"></label>
 <p style="font:var(--size)/1.5 var(--face)">A pencil in the margin.</p>`,
  )
}
function syncDialog() {
  let s = store.status()
  modal(
    'Shared folder',
    `<p>${esc(s.connected ? 'Connected to ' + s.name + ' · ' + s.pending + ' pending' : 'Saved in this app on this device.')}</p>
 <p>Connect a trusted folder to merge and publish your local edits, history and attachments there. Disconnecting keeps both copies. A cloud folder may send these files to other devices.</p>
 ${s.error ? '<p class="danger">' + esc(s.error) + '</p>' : ''}
 ${s.connected ? txt('syncNow', 'RefreshCw', 'Sync now', '', 'item') + txt('disconnect', 'Folder', 'Disconnect', '', 'item') : native || window.showDirectoryPicker ? txt('folder', 'FolderOpen', 'Choose shared folder', '', 'primary') : '<p>Folder access requires the desktop app or Chromium on desktop. Use Files to share into In/ from a phone.</p>'}
 <label><input id="ig" type="checkbox" ${localStorage['outline2.importIg'] === '1' ? 'checked' : ''}> Collect ig-rb-ext synced media</label>
 ${window.showDirectoryPicker ? txt('migrate', 'Upload', 'Import original Outline folder', '', 'item') : ''}
 <p>For a one-time import choose the original folder with log/ and Things/. Its files stay untouched.</p>`,
  )
}
function settings() {
  menu('Settings', '', [
    ['sync', 'FolderSync', 'Shared folder & import'],
    ['appearance', 'Palette', 'Appearance'],
    ['dock', 'PanelRight', 'Screen edge'],
    ['dayPick', 'CalendarDays', 'Open journal date'],
    ['trash', 'Trash2', 'Trash'],
    ['help', 'CircleHelp', 'How to use Outline'],
    ['clearDemo', 'X', 'Remove sample workspace'],
  ])
}
function help() {
  modal(
    'At your fingertips',
    `<p>Drag cards into outlines, between lines or onto another piece to connect them. Click a card to write on it. Click a point on an image, select text, or pause audio or video to anchor a note.</p><p>Enter starts a line. Shift + Enter continues it. Tab and Shift + Tab nest and lift. Alt + ↑ or ↓ moves a branch. Type # and a space for a heading, [] and a space for a task, or [[a title]] to link an outline.</p><p>⌘ / Ctrl + K searches everything. ⌘ / Ctrl + Shift + B toggles the background. ⌘ / Ctrl + Enter saves a note. Paste outside a text field to collect.</p><p>Desktop shortcuts use ⌘ / Ctrl + Alt with C for clipboard, X for a screenshot and O to hide or reveal.</p>`,
  )
}
function download(data, name) {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function exportPage() {
  let files = []
  let body = page()
    .map((l) => {
      let p = get(l.piece),
        indent = '  '.repeat(Math.min(30, l.depth || 0)),
        ref = p.url
      if (p.asset) {
        ref = p.asset
        files.push(p)
      }
      let s = ref
        ? (p.kind === 'image' ? '!' : '') + '[' + title(p) + '](' + ref + ')'
        : p.kind === 'code'
          ? '\n```\n' + p.text + '\n```'
          : p.text || title(p)
      return (
        indent +
        (l.style === 'heading'
          ? '## '
          : l.style === 'task'
            ? l.done
              ? '- [x] '
              : '- [ ] '
            : p.kind === 'quote'
              ? '> '
              : '') +
        s +
        (p.source ? ' — ' + p.source : '') +
        notes(p.id)
          .filter((n) => !n.outline || n.outline === current)
          .map((n) => '\n' + indent + '> ' + n.text)
          .join('')
      )
    })
    .join('\n\n')
  download(
    new Blob(['# ' + title(get(current)) + '\n\n' + body], { type: 'text/markdown' }),
    title(get(current)) + '.md',
  )
  if (files.length) toast('Media referenced by file name · save originals from the piece menu')
}
function connection(id, to) {
  if (to && id === to) return
  let choices = [...db.pieces, ...db.outlines].filter((p) => p.id !== id)
  modal(
    'Connect pieces',
    `<p>${esc(title(get(id)))}</p><label>Connect to<select name="other">${options(Object.fromEntries(choices.map((p) => [p.id, title(p)])), to)}</select></label>${field('text', 'What connects them?')}`,
    'Connect',
    ({ other, text }) => {
      if (!other) return
      change({ type: 'edge', from: id, to: other, text, id: uid() })
      openPiece(id)
    },
  )
}
function showHistory(id) {
  let hist = store.history(id)
  modal(
    'Earlier versions',
    hist
      .map(
        (p, i) =>
          `<p>${esc(date(p.updated))}</p>${txt('restoreVersion', 'RotateCcw', (p.text || title(p)).slice(0, 180), id, 'item', `data-version="${i}"`)}`,
      )
      .join('') || '<p>No earlier edits.</p>',
  )
}

const ribbon = document.createElement('div'),
  peek = document.createElement('div')
ribbon.id = 'ribbon'
peek.id = 'peek'
peek.hidden = true
document.body.append(ribbon, peek)
let anchored = false,
  hoverTimer,
  latest = ''
function edgeTabs() {
  ribbon.hidden = dock === 'full'
  if (ribbon.hidden) return
  const rail = dock.startsWith('rail'),
    edge = dock.replace('rail-', '')
  const now = new Date()
  const rec = get(latest)
  const pinned = db.pieces.filter((p) => p.pinned && p.id !== latest)
  const today = 'day-' + dateKey()
  ribbon.innerHTML = `
 ${button('dockMode', rail ? (edge === 'left' ? 'ChevronsRight' : 'ChevronsLeft') : edge === 'left' ? 'ChevronsLeft' : 'ChevronsRight', rail ? 'Open sheet' : 'Tuck away', rail ? edge : 'rail-' + edge)}
 ${button('go', '', 'Journal', 'today', 'todayTab', '<b>' + now.getDate() + '</b>' + now.toLocaleDateString('en-US', { weekday: 'short' }), `data-target="${today}" data-peek="${today}"`)}
 ${[...(rec ? [rec] : []), ...pinned].map((p) => button('open', '', title(p), p.id, 'tileTab ' + (p.id === latest ? 'fresh' : ''), thumb(p), drag(p.id) + ' data-peek="' + p.id + '"')).join('')}
 ${db.outlines
   .filter((o) => !o.id.startsWith('day-'))
   .map((o, i) =>
     button(
       'go',
       '',
       title(o),
       o.id,
       'nameTab ' + (current === o.id ? 'here' : ''),
       esc(title(o)),
       `style="--tag:${palette[i % 5]}" data-peek="${o.id}" data-target="${o.id}" ${drag(o.id)}`,
     ),
   )
   .join('')}
 ${button('new', 'Plus', 'New outline')}
 <div class="spacer"></div>
 ${button('go', 'LayoutGrid', 'Library', 'library')}
 ${button('dockMode', 'Maximize2', 'Full workspace', 'full')}`
}
function clearPeek() {
  clearTimeout(hoverTimer)
  if (!peek.hidden) {
    native?.peek?.(false)
    peek.hidden = true
    peek.replaceChildren()
  }
  document.body.classList.remove('peeking')
}
function showPeek(id, top) {
  if (!dock.startsWith('rail')) return
  let p = get(id)
  if (!p) return
  native?.peek?.(true)
  document.body.classList.add('peeking')
  peek.hidden = false
  peek.innerHTML =
    `<b>${esc(title(p))}</b>` +
    (p.type === 'outline'
      ? page(id)
          .slice(0, 6)
          .map((l) => mini(get(l.piece)))
          .join('') || '<p>Drop a piece here</p>'
      : `<div class="surface">${preview(p)}</div><p>${esc(notes(id)[0]?.text || host(p.source || p.url))}</p>`)
  peek.style.top = Math.max(8, Math.min(top - 12, innerHeight - peek.offsetHeight - 9)) + 'px'
  hydrate()
}
ribbon.addEventListener('pointerover', (e) => {
  let tab = e.target.closest('[data-peek]')
  if (!tab || tab.contains(e.relatedTarget) || e.pointerType === 'touch' || !dock.startsWith('rail')) return
  clearTimeout(hoverTimer)
  hoverTimer = setTimeout(() => showPeek(tab.dataset.peek, tab.getBoundingClientRect().top), 175)
})
ribbon.addEventListener('pointerleave', clearPeek)
ribbon.addEventListener('dragstart', clearPeek)
function setDock(mode) {
  clearPeek()
  flush()
  dock = mode
  drawer = false
  panel = selected = ''
  document.body.dataset.dock = mode
  redraw()
}
function dockMode(mode) {
  anchored = false
  setDock(mode)
  native?.dock(mode)
}
function dockMenu() {
  modal(
    'Screen edge',
    `<p>${native ? 'Hold Alt / Option in the focused window to click through. Ctrl / Cmd + Alt + P gives you four seconds from another app.' : 'Preview the compact layout here. Use the desktop app to float above other windows.'}</p>
 ${Object.entries({
   left: 'Left sheet',
   right: 'Right sheet',
   'rail-left': 'Left pin strip',
   'rail-right': 'Right pin strip',
   full: 'Full workspace',
 })
   .map(([k, v]) =>
     txt(
       'dockMode',
       k === 'full' ? 'Maximize2' : k.includes('left') ? 'PanelLeft' : 'PanelRight',
       v,
       k,
       'item',
     ),
   )
   .join('')}
 ${native ? txt('anchor', 'Dock', anchored ? 'Undock from tray' : 'Dock to tray', '', 'item') + txt('through', 'Pointer', 'Click through for four seconds', '', 'item') + '<label><input type="checkbox" id="fade" ' + (pref.fade ? 'checked' : '') + '> Fade when unfocused, reveal on hover</label>' : ''}`,
  )
}

function deepLink({ outline, piece }) {
  if (outline) go(outline)
  if (piece) openPiece(piece)
}
function hook() {
  native?.onAnchor?.((value) => {
    anchored = value
    document.body.classList.toggle('anchored', value)
  })
  native?.fade?.(!!pref.fade)
  native?.onClosing(async () => {
    await flush()
    await store.sync()
    if (store.status().error.startsWith('Local save failed')) throw Error('Save failed')
  })
  native?.onCapture(async ({ image, text, url }) => {
    let dest = isPage() ? current : ''
    let after = page().findIndex((l) => l.id === caret)
    let before = after < 0 ? '' : page()[after + 1]?.id
    if (image) {
      let blob = await (await fetch(image)).blob()
      await captureFiles(
        [new File([blob], 'Screenshot ' + new Date().toLocaleTimeString() + '.png', { type: blob.type })],
        dest,
        before,
        url,
      )
    } else if (text) captureText(text, dest, before, url)
  })
  native?.onOpen(deepLink)
  native?.onDock((mode) => {
    if (dock !== mode) setDock(mode)
  })
  let route = () => deepLink(Object.fromEntries(new URLSearchParams(location.hash.slice(1))))
  if (location.hash) route()
  window.addEventListener('hashchange', route)
  if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(failure)
}
async function act(a, id, el) {
  let p = get(id)
  $('#selection').hidden = true
  if (dialog.open && study && a !== 'dismiss' && a !== 'external') return studyAction(a, id)
  if (dialog.open) dialog.close()
  if (dock.startsWith('rail') && a !== 'dockMode') dockMode(dock.slice(5))
  if ($('#toast').contains(el)) $('#toast').hidden = true
  flush()
  switch (a) {
    case 'go':
      go(id)
      break
    case 'back':
    case 'forward':
      travel(a === 'forward')
      break
    case 'sidebar':
      if (innerWidth <= 950 || dock !== 'full') drawer = !drawer
      else pref.collapse = !pref.collapse
      remember()
      redraw()
      break
    case 'add':
      addDialog()
      break
    case 'new':
      newOutline(id)
      break
    case 'open':
      openPiece(id)
      break
    case 'edit':
      addDialog(p)
      break
    case 'more':
      more(id)
      break
    case 'pin':
      change({ id, pinned: !p.pinned })
      redraw()
      break
    case 'grid':
    case 'list':
      view = a
      remember()
      redraw()
      break
    case 'sort':
      modal(
        'Sort by',
        Object.entries(sorts)
          .map(([k, v]) => txt('order', k === sort ? 'Check' : '', v, k, 'item'))
          .join(''),
      )
      break
    case 'order':
      sort = id
      remember()
      redraw()
      break
    case 'filterKind':
      filter = id
      limit = 80
      redraw()
      break
    case 'resetFilter':
      after = source = ''
      filter = 'All'
      redraw()
      break
    case 'filter': {
      let names = [...new Set(db.pieces.map((p) => host(p.source || p.url)).filter(Boolean))]
      modal(
        'Filter library',
        `<label>Source<select name="source">${options({ '': 'All sources', ...Object.fromEntries(names.map((k) => [k, k])) }, source)}</select></label>${field('after', 'Collected since', after, 'date')}<label>Card size<input type="range" name="size" min="0.65" max="1.65" step=".05" value="${scale}"></label>`,
        'Apply',
        (data) => {
          source = data.source
          after = data.after
          scale = Number(data.size)
          remember()
          redraw()
        },
      )
      break
    }
    case 'moreRows':
      limit += 100
      redraw()
      break
    case 'sources':
      panel = panel === 'sources' ? '' : 'sources'
      selected = ''
      picker = ''
      redraw()
      break
    case 'clear':
      query = ''
      redraw()
      break
    case 'closeSide':
      closeSide()
      break

    case 'snip':
      native.snip()
      break
    case 'target':
      target(id)
      break
    case 'attach':
      attach(id, el.dataset.dest)
      break
    case 'insert':
      attach(id, current, caret ? page()[page().findIndex((r) => r.id === caret) + 1]?.id : null)
      break
    case 'connect':
      connection(id)
      break
    case 'note':
      saveNote()
      break
    case 'cancelAnchor':
      noteAnchor({})
      break
    case 'editNote':
      modal('Edit note', '<textarea name="text">' + esc(p.text) + '</textarea>', 'Save', ({ text }) => {
        change({ id, text })
        redraw()
      })
      break
    case 'point': {
      let node = document.getElementById('memo-' + id)
      node?.scrollIntoView({ block: 'center' })
      node?.classList.add('flash')
      setTimeout(() => node?.classList.remove('flash'), 1500)
      break
    }
    case 'seek': {
      let media = $('audio,video', side)
      if (media) {
        media.currentTime = p.time
        media.play()
      }
      break
    }
    case 'locate':
      go(p.outline)
      $('[data-line="' + p.id + '"]')?.scrollIntoView({ block: 'center' })
      break
    case 'load':
      enabled.add(id)
      redraw()
      break
    case 'external':
      if (safe(p.url)) window.open(safe(p.url), '_blank', 'noopener,noreferrer')
      else openPiece(id)
      break
    case 'expand':
      beginStudy(id || selected)
      break
    case 'copy':
    case 'permalink': {
      let value =
        a === 'copy' ? p.text || p.url || title(p) : location.href.split('#')[0] + '#' + p.type + '=' + id
      await navigator.clipboard.writeText(value)
      toast('Copied')
      break
    }
    case 'download':
      download(await store.blob(p.asset), p.title || p.asset)
      break
    case 'history':
      showHistory(id)
      break
    case 'restoreVersion':
      change({ ...store.history(id)[Number(el.dataset.version)], deleted: false })
      redraw()
      break
    case 'delete':
      change({ id, deleted: true })
      redraw()
      toast('Removed', 'undo')
      break
    case 'undo':
      revert(false)
      break
    case 'restore':
      change({ id, deleted: false })
      redraw()
      break
    case 'trash':
      modal(
        'Trash',
        store
          .all()
          .filter((r) => r.deleted)
          .map((r) =>
            txt(
              'restore',
              'RotateCcw',
              r.type + ' · ' + title(r.type === 'place' ? store.get(r.piece) : r),
              r.id,
              'item',
            ),
          )
          .join('') || '<p>Empty</p>',
      )
      break
    case 'clearDemo':
      modal(
        'Remove samples?',
        '<p>This removes the sample outlines and pieces including their edited versions. You can recover them in Trash.</p>',
        'Remove samples',
        () => {
          let rows = store
            .all()
            .filter((r) => r.id.startsWith('demo-') && ['outline', 'piece'].includes(r.type) && !r.deleted)
          if (rows.length) change(...rows.map((r) => ({ id: r.id, deleted: true })))
          go('library')
          toast('Samples removed', 'undo')
        },
      )
      break
    case 'line':
      lineMenu(id)
      break
    case 'style':
      change({ id, style: el.dataset.value })
      redraw(id)
      break
    case 'fold':
      change({ id, folded: !p.folded })
      redraw()
      break
    case 'done':
      change({ id, done: !p.done })
      redraw()
      break
    case 'up':
    case 'down': {
      let rows = page(),
        i = rows.indexOf(p),
        end = i + subtree(rows, i).length
      move(id, a === 'up' ? Math.max(0, i - 1) : end + subtree(rows, end).length)
      break
    }
    case 'otherNotes':
      showAllNotes = !showAllNotes
      redraw()
      break
    case 'annotations':
      pref.annotations = !pref.annotations
      remember()
      redraw()
      break
    case 'collection':
      collection = !collection
      solo = ''
      redraw()
      break
    case 'solo':
      collection = false
      solo = solo ? '' : caret || page()[0]?.id
      redraw()
      break
    case 'prev':
    case 'next': {
      let rows = page(),
        i = rows.findIndex((l) => l.id === solo)
      solo = rows[(i + (a === 'next' ? 1 : -1) + rows.length) % rows.length]?.id
      redraw()
      break
    }
    case 'book':
      menu(title(p), id, [
        [
          'annotations',
          pref.annotations ? 'EyeOff' : 'Eye',
          pref.annotations ? 'Hide inline notes' : 'Show inline notes',
        ],
        ['more', 'Ellipsis', 'Outline details'],
        ['export', 'FileDown', 'Export Markdown'],
        ['print', 'Printer', 'Print / PDF'],
        ['undo', 'Undo2', 'Undo last action'],
        ['delete', 'Trash2', 'Remove outline', 'danger'],
      ])
      break
    case 'export':
      exportPage()
      break
    case 'print':
      window.print()
      break
    case 'wiki': {
      let o = db.outlines.find((o) => title(o) === id)
      if (!o) {
        o = { type: 'outline', title: id, id: uid() }
        change(o)
      }
      go(o.id)
      break
    }
    case 'appearance':
      appearance()
      break
    case 'dark':
    case 'warm':
    case 'bare':
      pref[a] = !pref[a]
      theme()
      remember()
      appearance()
      break
    case 'settings':
      settings()
      break
    case 'help':
      help()
      break
    case 'dayPick':
      modal('Open journal', field('day', 'Date', day, 'date'), 'Open', (data) => {
        if (data.day) go('day-' + data.day)
      })
      break
    case 'again': {
      let interval = Math.min(120, (p.interval || 1) * 2)
      change({ id, interval, review: Date.now() + interval * 86400000 })
      redraw()
      toast('Review in ' + interval + ' days')
      break
    }
    case 'review':
      change({ id, review: p.review ? 0 : Date.now() + 86400000 })
      redraw()
      toast(p.review ? 'Review removed' : 'Returns in tomorrow’s journal')
      break
    case 'sync':
      syncDialog()
      break
    case 'folder':
      await store.connect()
      redraw()
      syncDialog()
      break
    case 'disconnect':
      await store.disconnect()
      redraw()
      syncDialog()
      break
    case 'syncNow':
      await store.sync()
      redraw()
      syncDialog()
      break
    case 'migrate': {
      let dir = await window.showDirectoryPicker({ mode: 'read' })
      let { migrate } = await import('./migration.js')
      let message = await migrate(dir, store)
      redraw()
      toast(message)
      break
    }
    case 'dock':
      dockMenu()
      break
    case 'anchor':
      if (anchored) native.detach?.()
      else native.anchor?.()
      break
    case 'through':
      native.through?.()
      break
    case 'dockMode':
      dockMode(id)
      break
    case 'minimize':
      native.minimize()
      break
    case 'quickSave':
      quickSave()
      break
    case 'close':
      native.close()
      break
    case 'selectedNote':
      openPiece(id)
      noteAnchor({ anchor: selectionText })
      break
    case 'lookup':
      window.open(
        'https://www.google.com/search?q=' + encodeURIComponent(selectionText),
        '_blank',
        'noopener,noreferrer',
      )
      openPiece(id)
      noteAnchor({ anchor: selectionText })
      break
    case 'excerpt': {
      let piece = make(selectionText, { kind: 'quote', source: p.source || title(p), url: p.url || '' })
      change(piece, { id: uid(), type: 'edge', from: id, to: piece.id, text: 'Excerpt' })
      openPiece(piece.id)
      break
    }
  }
}
dialog.onsubmit = (e) => {
  e.preventDefault()
  let data = Object.fromEntries(new FormData(e.target))
  if (!submit) return
  dialog.close()
  submit(data)
}
document.addEventListener('click', (e) => {
  let el = e.target.closest('[data-act]')
  if (dialog.open && e.target === dialog) {
    dialog.close()
    return
  }
  if (el?.dataset.act === 'file') return $('#files').click()
  if (drawer && !nav.contains(e.target) && !el?.classList.contains('reveal') && !dialog.open) {
    drawer = false
    document.body.classList.remove('drawer')
    return
  }
  if (e.target.closest('audio,video')) return
  if (el) return act(el.dataset.act, el.dataset.id, el)
  if (e.target.matches('.studyFrame > img')) {
    const r = e.target.getBoundingClientRect()
    studyAnchor({ x: (100 * (e.clientX - r.left)) / r.width, y: (100 * (e.clientY - r.top)) / r.height })
    return
  }
  if (e.target.matches('.visual.image img')) {
    let rect = e.target.getBoundingClientRect()
    noteAnchor({
      x: ((e.clientX - rect.left) * 100) / rect.width,
      y: ((e.clientY - rect.top) * 100) / rect.height,
    })
  }
  if (e.target.matches('figure img')) openPiece(get(e.target.closest('[data-line]').dataset.line).piece)
})
document.addEventListener(
  'pause',
  (e) => {
    if (side.contains(e.target) && e.target.currentTime) noteAnchor({ time: e.target.currentTime })
  },
  true,
)
document.addEventListener('input', (e) => {
  let el = e.target
  if (el.id === 'search') {
    let prev = query
    query = el.value
    limit = 80
    filter = 'All'
    after = source = ''
    if (!prev !== !query) {
      top()
      $('#search').focus()
    }
    if (!query && isPage()) editor()
    else library()
    main.scrollTop = 0
    hydrate()
  } else if (el.id === 'pick') {
    picker = el.value
    $('.shelf').outerHTML = shelf()
    hydrate()
  } else if (el.id === 'memo') memoDrafts.set(selected, el.value)
  else if (el.dataset.write) inputLine(el)
  else if (el.id === 'emptyline' && !e.isComposing && el.value) {
    let id = addRows([{ piece: make(el.value) }], current)
    redraw(id)
  }
})
document.addEventListener('change', (e) => {
  let el = e.target
  if (el.id === 'files') {
    pasteFiles = Array.from(el.files)
    el.value = ''
    if ($('#chosenFiles')) $('#chosenFiles').textContent = pasteFiles.length + ' selected'
  }
  if (el.id === 'fade') {
    pref.fade = el.checked
    native.fade?.(pref.fade)
    remember()
  }
  if (el.id === 'day' && el.value) go('day-' + el.value)
  if (el.id === 'font' || el.id === 'fontSize') {
    if (el.id === 'font') pref.font = el.value
    else pref.size = Number(el.value)
    theme()
    remember()
    appearance()
  }
  if (el.id === 'measure') {
    let l = get(el.dataset.id)
    change({ id: l.id, [mediaKinds.includes(get(l.piece).kind) ? 'width' : 'size']: Number(el.value) })
    redraw()
  }
  if (el.id === 'ig') {
    localStorage['outline2.importIg'] = el.checked ? '1' : '0'
    store.sync()
  }
})
document.addEventListener('focusin', (e) => {
  let line = e.target.closest('[data-line]')
  if (line) caret = line.dataset.line
})
document.addEventListener('keydown', (e) => {
  let el = e.target,
    k = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey
  if (dialog.open) {
    if (study && el.id === 'studyMemo' && mod && k === 'enter' && !e.isComposing) {
      e.preventDefault()
      studyAction('studySave')
      return
    }
    if (
      study &&
      study.ids.length > 1 &&
      !el.matches('input,textarea,select,video,audio') &&
      ['arrowleft', 'arrowright'].includes(k)
    ) {
      e.preventDefault()
      act(k === 'arrowleft' ? 'earlier' : 'later', '', el)
    }
    if (mod && k === 'enter' && submit) {
      e.preventDefault()
      $('form', dialog).requestSubmit()
    }
    return
  }
  if (k === 'enter' && el.id === 'quickNote' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    quickSave()
    return
  }
  if (mod && k === 'k') {
    e.preventDefault()
    $('#search')?.focus()
    $('#search')?.select()
  } else if (mod && e.shiftKey && k === 'b') {
    e.preventDefault()
    pref.bare = !pref.bare
    theme()
    remember()
  } else if (mod && k === 'z' && !el.matches('textarea,input')) {
    e.preventDefault()
    revert(e.shiftKey)
  } else if (k === 'escape') {
    if (drawer) {
      drawer = false
      redraw()
    } else if (query) {
      query = ''
      redraw()
    } else if (panel) closeSide()
    else if (dock !== 'full') dockMode(dock.startsWith('rail') ? 'full' : 'rail-' + dock)
  } else if (k === ' ' && el.matches('article[data-id]')) {
    e.preventDefault()
    act('expand', el.dataset.id, el)
  } else if (k === 'enter' && el.id === 'memo' && mod) {
    e.preventDefault()
    saveNote()
  } else if (k === 'enter' && el.id === 'search' && query && results().length) openPiece(results()[0].id)
  else if (k === 'enter' && el.matches('[role=button],.reference')) el.click()
  else if (el.closest('.line') && el.dataset.write) editKey(e, el)
  else if (k === 'enter' && el.id === 'emptyline') {
    e.preventDefault()
    let id = addRows([{ piece: make() }], current)
    redraw(id)
  }
})
let selectionText = ''
document.addEventListener('selectionchange', () => {
  let el = document.activeElement,
    bar = $('#selection'),
    selection = getSelection()
  if (dialog.open) return
  let input = el?.matches('[data-write]') && el.selectionStart !== el.selectionEnd
  let node = input ? el : selection.anchorNode?.parentElement?.closest('.read')
  let text = input ? el.value.slice(el.selectionStart, el.selectionEnd) : String(selection)
  bar.hidden = true
  if (!node || !text.trim() || !node.isConnected) return
  let pos = input ? el.getBoundingClientRect() : selection.getRangeAt(0).getBoundingClientRect()
  let id = input ? el.dataset.write : selected
  selectionText = text.trim()
  bar.hidden = false
  bar.style.cssText =
    'left:' + Math.max(4, Math.min(innerWidth - 315, pos.left)) + 'px;top:' + Math.max(0, pos.top - 49) + 'px'
  bar.innerHTML =
    txt('selectedNote', 'MessageSquare', 'Note', id) +
    txt('excerpt', 'Quote', 'Clip', id) +
    txt('lookup', 'Search', 'Look up', id)
})
$('#selection').onmousedown = (e) => e.preventDefault()

let moving, over
document.addEventListener('dragstart', (e) => {
  let el = e.target.closest('[data-drag]')
  if (!el) return
  let p = get(el.dataset.drag)
  moving = { id: p.id, line: el.closest('[data-line]')?.dataset.line }
  e.dataTransfer.effectAllowed = 'copyMove'
  e.dataTransfer.setData('text/plain', p.text || p.url || title(p))
  if (p.url) e.dataTransfer.setData('text/uri-list', p.url)
})
function clearDrop() {
  over?.classList.remove('drop')
  over = null
}
document.addEventListener('dragend', () => {
  clearDrop()
  moving = null
})
document.addEventListener('dragover', (e) => {
  if (dialog.open) return
  if (!moving && !e.dataTransfer.types.some((t) => ['Files', 'text/plain', 'text/uri-list'].includes(t)))
    return
  e.preventDefault()
  let dest = e.target.closest('[data-line],[data-target],article,.detail,.quick')
  if (over !== dest) {
    clearDrop()
    over = dest
    dest?.classList.add('drop')
  }
  e.dataTransfer.dropEffect = moving?.line && dest?.dataset.line ? 'move' : 'copy'
})
document.addEventListener('drop', async (e) => {
  e.preventDefault()
  clearDrop()
  if (dialog.open) return
  let line = e.target.closest('[data-line]')?.dataset.line,
    dest = e.target.closest('[data-target]')?.dataset.target || (isPage() ? current : '')
  let card = e.target.closest('article,.quick')?.dataset.id || (e.target.closest('.detail') ? selected : '')
  if (dest.startsWith('day-') && !get(dest))
    change({ id: dest, type: 'outline', title: date(Date.now()), deleted: false })
  let id = moving?.id
  if (id) {
    if (card && card !== id && !(moving.line && dest === current && !e.shiftKey)) connection(id, card)
    else if (moving.line && dest === current && !e.altKey)
      move(moving.line, line ? page().findIndex((r) => r.id === line) : page().length)
    else if (dest && moving.line && dest !== current) {
      const branch = subtree(
        page(),
        page().findIndex((l) => l.id === moving.line),
      )
      const copies = branch
        .filter((r) => r.piece !== dest)
        .map((r) =>
          place(dest, r.piece, {
            style: r.style || 'body',
            depth: Math.max(0, r.depth - branch[0].depth),
            done: !!r.done,
          }),
        )
      if (copies.length) {
        change(...insert(page(dest), page(dest).length, copies))
        redraw()
        toast('Added to ' + title(get(dest)), 'undo')
      }
    } else if (dest) attach(id, dest, line)
    else if (e.target.closest('nav') && get(id).type === 'piece') {
      change({ id, pinned: true })
      redraw()
    }
    moving = null
    return
  }
  if (e.dataTransfer.files.length) await captureFiles([...e.dataTransfer.files], dest, line)
  else {
    let text =
      e.dataTransfer
        .getData('text/uri-list')
        .split('\n')
        .find((s) => safe(s)) || e.dataTransfer.getData('text/plain')
    if (card && text.trim()) {
      let p = make(text)
      change(p, { id: uid(), type: 'edge', from: card, to: p.id, text: 'Reference' })
      openPiece(card)
    } else captureText(text, dest, line)
  }
})
document.addEventListener('paste', (e) => {
  let clip = e.clipboardData,
    text = clip.getData('text/plain')
  if (dialog.open) {
    if (clip.files.length && $('#chosenFiles')) {
      e.preventDefault()
      pasteFiles = [...clip.files]
      $('#chosenFiles').textContent = pasteFiles.length + ' selected'
    }
    return
  }
  let dest = isPage() ? current : '',
    line = e.target.closest('[data-line]')?.dataset.line
  if (clip.files.length) {
    e.preventDefault()
    return captureFiles([...clip.files], dest, line)
  }
  if (text.startsWith('outline2://app/#')) {
    e.preventDefault()
    return deepLink(Object.fromEntries(new URLSearchParams(text.split('#')[1])))
  }
  if (
    e.target.matches('input,textarea') &&
    !e.target.matches('#emptyline') &&
    !(line && text.includes('\n') && get(get(line).piece).kind !== 'code')
  )
    return
  e.preventDefault()
  captureText(text, dest, line)
})
