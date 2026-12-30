// This sandbox has no folder, clipboard or network access.
const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const region = document.querySelector('div')
  let origin
  const selection = event => [
    Math.min(origin.x, event.x), Math.min(origin.y, event.y),
    Math.max(origin.x, event.x), Math.max(origin.y, event.y)
  ]
  document.onkeydown = event => { if (event.key === 'Escape') ipcRenderer.send('region', null) }
  document.onpointerdown = event => {
    if (event.button !== 0) return ipcRenderer.send('region', null)
    event.target.setPointerCapture(event.pointerId)
    origin = event
    document.querySelector('p').hidden = true
  }
  document.onpointermove = event => {
    if (!origin) return
    const [left, top, x2, y2] = selection(event)
    Object.assign(region.style, {
      left: left + 'px', top: top + 'px', width: x2 - left + 'px', height: y2 - top + 'px'
    })
  }
  document.onpointerup = event => {
    if (!origin) return
    const bounds = selection(event).map((value, i) =>
      Math.min(1, Math.max(0, value / (i % 2 ? innerHeight : innerWidth))))
    ipcRenderer.send('region', bounds)
  }
})
