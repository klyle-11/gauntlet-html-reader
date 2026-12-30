// Executed once in the active tab's isolated world by the toolbar button.
// Keep this function self-contained. No host grants or page message channel.
export function edgeTabs(action, choices = [], selected = '') {
  const key = Symbol.for('outline.edge')
  const previous = globalThis[key]
  if (action === 'check') return !!previous?.host.isConnected
  if (previous) {
    previous.remove()
    if (action === 'hide') return false
  }
  if (action !== 'show') return false

  const host = document.createElement('div')
  const root = host.attachShadow({mode:'closed'})
  const lifetime = new AbortController()
  const options = {capture:true, signal:lifetime.signal}
  function remove() {
    lifetime.abort()
    host.remove()
    delete globalThis[key]
  }
  globalThis[key] = {host, remove}
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    :host {
      all:initial !important; position:fixed !important; top:50% !important;
      right:0 !important; transform:translateY(-50%) !important; z-index:2147483647 !important;
      color-scheme:light !important; direction:ltr !important;
      font:13px/1.35 'Segoe UI',system-ui,sans-serif !important;
    }
    * {box-sizing:border-box}
    nav {
      display:grid; grid-template-columns:minmax(0,1fr); width:34px; padding:3px 0 3px 3px; gap:2px; background:#fffefa; color:#282722;
      border:1px solid #29251a24; border-right:none; border-radius:12px 0 0 12px;
      box-shadow:0 3px 15px #19140e15; user-select:none; transition:width .14s ease-out;
      overflow:hidden
    }
    nav:is(:hover,:focus-within,.drag,.open) {width:min(212px,90vw)}
    section {max-height:min(226px,48vh); min-height:0; overflow-y:auto; scrollbar-width:none; overscroll-behavior:contain}
    button {
      cursor:pointer; display:flex; align-items:center; width:100%; height:36px;
      border:none; background:none; padding:0; font:inherit; color:inherit; border-radius:7px 0 0 7px; text-align:left
    }
    section button {margin:1px 0}
    button:hover,button:focus-visible {background:#f0efeb; outline:none}
    button.active {background:#ffebe3; color:#b73715}
    button.drop,button.saving {background:#cf431e; color:white}
    i {width:29px; flex-shrink:0; display:grid; place-items:center; font:600 11px/1 'Segoe UI',system-ui,sans-serif}
    span {display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; padding:0 9px 0 4px}
    svg {width:16px; height:16px; stroke:currentColor; stroke-width:1.65; fill:none; stroke-linejoin:round; stroke-linecap:round}
    .title {font-weight:600; color:#534f48; height:30px}
    .title svg {stroke:none; fill:#ed5936}
    hr {width:calc(100% - 8px); height:1px; background:#29251a17; margin:1px 0 1px 4px; border:none}
    output {position:absolute; background:#24231f; color:white; border-radius:7px;
      top:calc(100% + 5px); right:5px; width:max-content; max-width:min(300px,85vw); padding:7px 10px;
      overflow-wrap:anywhere; pointer-events:none}
    output:empty {display:none}
    @media(prefers-reduced-motion:reduce){nav{transition:none}}
  `)
  root.adoptedStyleSheets = [sheet]
  const rail = document.createElement('nav')
  rail.setAttribute('aria-label','Outline capture')
  const info = document.createElement('output')
  root.append(rail,info)
  let timer
  function status(message) {
    clearTimeout(timer)
    info.textContent = message
    timer = setTimeout(() => {info.textContent = ''}, 2500)
  }
  const shapes = {
    outline:'M1 5 12 0l11 5-11 5zM1 8l11 5 11-5v4l-11 5-11-5zm0 7 11 5 11-5v4l-11 5-11-5z',
    inbox:'M3 13l4-9h10l4 9v7H3z M3 13h6q3 6 6 0h6',
    note:'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
    close:'M6 6l12 12M18 6 6 18',
  }
  function button(parent, icon, label, run) {
    const b = document.createElement('button')
    b.type = 'button'
    const stamp = document.createElement('i')
    if (shapes[icon]) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
      svg.setAttribute('viewBox','0 0 24 24')
      const path = document.createElementNS(svg.namespaceURI,'path')
      path.setAttribute('d',shapes[icon])
      svg.append(path)
      stamp.append(svg)
    } else stamp.textContent = icon
    stamp.setAttribute('aria-hidden','true')
    const span = document.createElement('span')
    span.textContent = label
    b.append(stamp,span)
    b.title = label
    b.onmousedown = e => e.preventDefault() // preserve the page selection
    b.onclick = e => {
      e.stopPropagation()
      if (e.isTrusted) run(e)
    }
    parent.append(b)
    return b
  }
  button(rail,'outline','Outline',() => rail.classList.toggle('open')).className = 'title'
  rail.append(document.createElement('hr'))
  const list = document.createElement('section')
  rail.append(list)
  let dragged
  // Read only the item the user takes in hand. Never parse dragged HTML or
  // request a media URL. A data/blob URL falls back to the current page.
  document.addEventListener('dragstart', e => {
    if (!e.isTrusted) return
    const media = e.target.closest?.('img,video,audio')
    const link = e.target.closest?.('a[href]')
    dragged = media ? {
      mediaType:media.localName === 'img' ? 'image' : media.localName,
      srcUrl:media.currentSrc || media.src,linkUrl:link?.href,
    } : link ? {linkUrl:link.href} : null
    rail.classList.add('drag')
  },options)
  function endDrag() {
    rail.classList.remove('drag')
    list.querySelector('.drop')?.classList.remove('drop')
    dragged = null
  }
  document.addEventListener('dragend',endDrag,options)
  function dropped(data) {
    if (dragged) return dragged
    const uri = data.getData('text/uri-list').split(/\r?\n/).find(line => /^https?:\/\//i.test(line))
    const text = data.getData('text/plain').trim()
    if (uri || /^https?:\/\/\S+$/i.test(text)) return {linkUrl:uri || text}
    return text ? {selectionText:text} : null
  }
  async function send(b, target, details, note = false) {
    if (!details) return status('Drop a passage, link or web image.')
    if (b.classList.contains('saving')) return
    b.classList.add('saving')
    try {
      const result = await chrome.runtime.sendMessage({type:'edge', target:target.id, details, note})
      if (result.error) throw Error(result.error)
      if (!note) {
        list.querySelector('.active')?.classList.remove('active')
        b.classList.add('active')
        status(result.queued ? 'Queued · Review in Clipper settings' : 'Saved to ' + target.title)
      }
      selected = target.id
    } catch (e) { status(e.message) }
    finally { b.classList.remove('saving') }
  }
  const destinations = [{id:'',title:'Inbox'},...choices.sort((a,b)=>(b.id===selected)-(a.id===selected))]
  for (const target of destinations) {
    const initials = target.id ? target.title.split(/\s+/).slice(0,2).map(w => Array.from(w)[0]).join('').toUpperCase() : 'inbox'
    const b = button(list,initials,target.title,e => {
      send(b,target,{selectionText:getSelection()?.toString()},e.shiftKey)
    })
    b.title = 'Save to ' + target.title + ' · Shift-click to add a note'
    if (target.id === selected) b.classList.add('active')
    b.ondragover = e => {
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
      b.classList.add('drop')
    }
    b.ondragleave = () => b.classList.remove('drop')
    b.ondrop = e => {
      e.preventDefault()
      e.stopPropagation()
      if (e.isTrusted) send(b,target,dropped(e.dataTransfer))
      endDrag()
    }
  }
  rail.append(document.createElement('hr'))
  const note = button(rail,'note','Add a note…',() => {
    send(note,{id:selected},{},true)
  })
  button(rail,'close','Hide tabs',remove)
  rail.onkeydown = e => { if (e.key === 'Escape') remove() }
  document.documentElement.append(host)
  return true
}
