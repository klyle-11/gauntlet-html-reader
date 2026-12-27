const { Tray, Menu, nativeImage, screen, app } = require('electron')
const { trayBounds } = require('./window.cjs')

// The three layers of mark.svg drawn into an Electron BGRA tray bitmap.
function badge() {
  const mac = process.platform === 'darwin'
  const bytes = Buffer.alloc(32 * 32 * 4)
  for (let i = 0; i < 1024; i++) {
    const x = Math.abs(i % 32 + .5 - 16) / 15
    const y = Math.floor(i / 32) + .5
    const h = (1 - x) * 7
    if (x > 1 || !(Math.abs(y - 7) <= h || Math.abs(y - 13.5 - h) < 2.5 ||
      Math.abs(y - 22.5 - h) < 2.5)) continue
    bytes.set(mac ? [0,0,0,255] : [54,89,237,255], i * 4)
  }
  const image = nativeImage.createFromBitmap(bytes, {width:32, height:32, scaleFactor:mac ? 2 : 1})
  if (mac) image.setTemplateImage(true)
  return image
}

function installTray(win, {on, send, dock, show, through, screenshot, clip}) {
  let icon, attached, floating = false
  function position(fromClick) {
    const native = icon?.getBounds?.()
    const cursor = screen.getCursorScreenPoint()
    const area = screen.getDisplayNearestPoint(cursor).workArea
    // Linux indicators may not expose an icon rectangle.
    const at = native?.width ? native : fromClick?.width ? fromClick :
      {x:area.x + area.width - 1, y:area.y, width:0, height:0}
    const work = screen.getDisplayNearestPoint({x:at.x, y:at.y}).workArea
    const bounds = trayBounds(work, at)
    return {bounds, side: at.x < work.x + work.width / 2 ? 'left' : 'right'}
  }
  function anchor(fromClick, reveal = true) {
    const {side, bounds} = position(fromClick)
    floating = false
    attached = bounds
    dock(side, bounds)
    send('anchored', true)
    if (reveal) show()
  }
  function reset() {
    floating = false
    if (!attached) return
    attached = null
    send('anchored', false)
  }
  function detach() {
    if (!attached) return
    reset()
    floating = true
    win.setResizable(true)
    win.setMinimumSize(320, 300)
  }
  // Manual dragging unpins the window without tearing down the editor.
  win.on('move', () => {
    if (!attached) return
    const {x, y} = win.getBounds()
    if (Math.abs(attached.x - x) > 6 || Math.abs(attached.y - y) > 6) detach()
  })
  on('anchor', () => anchor())
  on('detach', detach)
  try {
    const image = badge()
    if (process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') === 'headless') {
      throw Error('The headless display has no system tray')
    }
    icon = new Tray(image)
    icon.setToolTip('Outline 2')
    icon.on('click', (_event, bounds) => {
      if (attached && win.isVisible() && !win.isMinimized()) win.hide()
      else anchor(bounds)
    })
    const menu = Menu.buildFromTemplate([
      {label:'Open at tray', click:() => anchor()},
      {label:'Float here', click:() => { if (!attached && !floating) anchor(); detach(); show() }},
      {label:'Left pin strip', click:() => { dock('rail-left'); win.show() }},
      {label:'Right pin strip', click:() => { dock('rail-right'); win.show() }},
      {label:'Full workspace', click:() => { dock('full'); show() }},
      {type:'separator'},
      {label:'Capture clipboard', click:clip},
      {label:'Take screenshot', click:screenshot},
      {label:'Pass clicks through for 4 seconds', click:through},
      {type:'separator'},
      {label:'Quit Outline', click:() => app.quit()}
    ])
    if (process.platform === 'linux') icon.setContextMenu(menu)
    else icon.on('right-click', () => icon.popUpContextMenu(menu))
    win.once('closed', () => icon.destroy())
  } catch (error) { console.warn('Tray unavailable:', error.message) }
  return {
    reset,
    reposition() {
      if (attached) anchor(null, false)
      return !!attached || floating
    }
  }
}
module.exports = {installTray}
