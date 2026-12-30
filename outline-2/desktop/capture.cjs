const { BrowserWindow, desktopCapturer, ipcMain, screen } = require('electron')
const path = require('node:path')
const { setTimeout: pause } = require('node:timers/promises')
const { cropRect } = require('./window.cjs')

const { clip } = require('./clipboard.cjs')

function pickRegion(display) {
  const win = new BrowserWindow({
    show: false, ...display.bounds, frame: false, transparent: true, hasShadow: false,
    alwaysOnTop: true, resizable: false, skipTaskbar: true, enableLargerThanScreen: true,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.join(__dirname, 'selector.cjs')
    }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen:true})
  return new Promise((resolve, reject) => {
    const receive = (event, parts) => {
      if (event.senderFrame !== win.webContents.mainFrame) return
      if (parts) resolve({parts, bounds: win.getContentBounds()})
      win.close()
    }
    ipcMain.on('region', receive)
    win.on('closed', () => { ipcMain.off('region', receive); resolve(null) })
    win.once('blur', () => win.close())
    win.loadFile(path.join(__dirname, 'selector.html')).then(
      () => { if (!win.isDestroyed()) win.show() },
      error => { reject(error); win.close() })
  })
}

async function snip(main) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const visible = main.isVisible() && !main.isMinimized()
  const active = main.isFocused()
  if (visible) main.hide()
  try {
    const region = await pickRegion(display)
    if (!region) return null
    await pause(150) // let the compositor remove the overlay
    const sources = await desktopCapturer.getSources({
      types: ['screen'], thumbnailSize: {
        width: Math.round(display.bounds.width * display.scaleFactor),
        height: Math.round(display.bounds.height * display.scaleFactor)
      }
    })
    const source = sources.find(s => s.display_id === String(display.id)) ??
      (screen.getAllDisplays().length === 1 && sources.length === 1 ? sources[0] : null)
    if (!source || source.thumbnail.isEmpty()) throw Error('This screen is unavailable. Check screen recording permissions.')
    const rect = cropRect(region.parts, region.bounds, display.bounds, source.thumbnail.getSize())
    return rect ? {image:source.thumbnail.crop(rect).toDataURL()} : null
  } finally {
    if (visible && !main.isDestroyed()) active ? main.show() : main.showInactive()
  }
}

module.exports = {clip, snip}
