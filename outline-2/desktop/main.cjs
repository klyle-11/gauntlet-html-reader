const { app, BrowserWindow, dialog, ipcMain, protocol, screen, session, shell, globalShortcut, Menu } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { Inbox, parse } = require('./handoff.cjs')
const { clip, snip } = require('./capture.cjs')
const { Folder, writeBytes } = require('./folder.cjs')
const { installTray } = require('./tray.cjs')
const { effects } = require('./effects.cjs')
const { modes, edgeBounds } = require('./window.cjs')

const mac = process.platform === 'darwin'
const origin = 'outline2://app/'
app.setName('Outline 2')
// Wayland compositors may refuse both window placement and global shortcuts.
if (process.platform === 'linux' && !app.commandLine.hasSwitch('ozone-platform')) {
  app.commandLine.appendSwitch('ozone-platform', 'x11')
}
protocol.registerSchemesAsPrivileged([{
  scheme:'outline2', privileges: {standard:true, secure:true, supportFetchAPI:true, stream:true}
}])

// A local secure origin means IndexedDB, modules and fonts work without a server.
// Only ship static client files. Neither the sync folder nor file:// is served.
const mime = {
  html:'text/html', css:'text/css', js:'text/javascript', svg:'image/svg+xml', webp:'image/webp',
  png:'image/png', jpg:'image/jpeg', woff2:'font/woff2', webmanifest:'application/manifest+json'
}
const policy = [
  "default-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https: http:", "media-src 'self' blob: data: https: http:",
  "frame-src blob:", "worker-src 'self' blob:", "connect-src 'self' blob: data:",
  "object-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"
].join('; ')
async function serve(request) {
  const url = new URL(request.url)
  const file = url.pathname.slice(1) || 'index.html'
  if (url.host === 'app' && /^(?:index\.html|manifest\.webmanifest|clipper\/bridge\.js|[\w-]+\.(?:js|css|svg|png)|(?:demo|fonts)\/[\w.-]+\.(?:woff2|jpg|png|webp|svg))$/.test(file)) {
    try {
      const data = await fs.readFile(path.join(__dirname, '..', file))
      return new Response(data, {headers:{
        'Content-Type':mime[file.split('.').pop()], 'Content-Security-Policy':policy,
        'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'
      }})
    } catch (error) { if (error.code !== 'ENOENT') console.warn(error.message) }
  }
  return new Response('', {status:404})
}

let win, tray, folder, timer, mode = 'full', deskBounds, taking = false
function send(channel, value) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value)
}
const inbox = new Inbox(send)
function deliver(args) {
  const message = parse(args)
  if (!message || message[0] === 'open') show()
  if (message) inbox.put(...message)
}
function trusted(event) {
  return win && !win.isDestroyed() && event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame.url.startsWith(origin)
}
function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw Error('Unavailable')
    return fn(...args)
  })
}
function on(channel, fn) {
  ipcMain.on(channel, (event, ...args) => { if (trusted(event)) fn(...args) })
}
function connect(root) {
  folder?.close()
  clearTimeout(timer)
  folder = root ? new Folder(root, () => {
    clearTimeout(timer)
    timer = setTimeout(() => send('changed'), 35)
  }) : null
  void folder?.watch()
}
async function folders() {
  const config = path.join(app.getPath('userData'), 'library.json')
  try {
    const {root} = JSON.parse(await fs.readFile(config, 'utf8'))
    if (typeof root === 'string' && path.isAbsolute(root)) connect(root)
  } catch (error) { if (error.code !== 'ENOENT') console.warn(error.message) }
  handle('current', () => folder?.name || '')
  handle('choose', async () => {
    const {filePaths, canceled} = await dialog.showOpenDialog(win, {
      title:'Shared folder for Outline', properties:['openDirectory', 'createDirectory'],
      buttonLabel:'Use this folder'
    })
    if (canceled || !filePaths.length) return ''
    const root = await fs.realpath(filePaths[0])
    await new Folder(root).createInbox()
    await writeBytes(config, Buffer.from(JSON.stringify({root})), true)
    connect(root)
    return folder.name
  })
  handle('forget', async () => {
    await writeBytes(config, Buffer.from('{}'), true)
    connect(null)
  })
  for (const action of ['read','list','write']) handle(action, (...args) => {
    if (!folder) throw Error('Choose a shared folder first')
    return folder[action](...args)
  })
}

function dock(next, at) {
  if (!modes.includes(next)) return
  if (!at) tray?.reset()
  const floating = next === 'full'
  if (mode === 'full' && !floating) {
    if (win.isMaximized()) win.unmaximize()
    deskBounds = win.getNormalBounds()
  }
  const area = screen.getDisplayMatching(win.getBounds()).workArea
  win.setResizable(true)
  win.setMinimumSize(floating ? 370 : 1, 300)
  win.setAlwaysOnTop(!floating, 'floating')
  if (mac) win.setVisibleOnAllWorkspaces(!floating, {visibleOnFullScreen: !floating})
  if (!floating) {
    win.setBounds(at || edgeBounds(area, next))
    win.setResizable(false)
  } else if (mode !== 'full') {
    const width = Math.min(area.width, deskBounds.width)
    const height = Math.min(area.height, deskBounds.height)
    win.setBounds({
      width, height,
      x: Math.max(area.x, Math.min(deskBounds.x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(deskBounds.y, area.y + area.height - height))
    })
  }
  mode = next
  send('docked', next)
}
function show() {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  if (mode.startsWith('rail-')) dock(mode.slice(5))
  win.show()
  win.focus()
}
async function take(action) {
  if (taking) return
  taking = true
  try {
    const result = await action()
    if (result) inbox.put('capture', result)
  } catch (error) { dialog.showErrorBox('Capture failed', error.message) }
  finally { taking = false }
}

// A final paragraph can still be waiting on the editor debounce. Keep the
// renderer alive until its IndexedDB transaction finishes, including on Cmd+Q.
function holdForSave() {
  let installed = false, busy = false, serial = 0, answer
  on('saving', () => { installed = true })
  on('saved', (id, ok) => { if (serial === id) answer?.(ok === true) })
  win.on('close', async event => {
    if (!installed) return
    event.preventDefault()
    if (busy) return
    busy = true
    win.setEnabled(false)
    const saved = await new Promise(resolve => {
      const timeout = setTimeout(() => resolve(false), 8000)
      answer = ok => { clearTimeout(timeout); resolve(ok) }
      send('save', ++serial)
    })
    answer = null
    if (win.isDestroyed()) return
    win.setEnabled(true)
    if (!saved) {
      const {response} = await dialog.showMessageBox(win, {
        type:'warning', message:'The latest changes may still be saving.',
        buttons:['Keep open', 'Close anyway'], defaultId:0, cancelId:0
      })
      if (response === 0) { busy = false; return }
    }
    installed = false
    win.close()
  })
}

async function start() {
  protocol.handle('outline2', serve)
  // One-off migration uses the browser's read-only picker. Folder writes go
  // through the separate native adapter and never through fileSystem grants.
  const may = (contents, what, details) => contents === win?.webContents &&
    contents?.getURL().startsWith(origin) && (what === 'fileSystem'
      ? details.fileAccessType === 'readable' && !details.embeddingOrigin
      : details.isMainFrame && ['clipboard-sanitized-write','fullscreen'].includes(what))
  session.defaultSession.setPermissionRequestHandler((c, what, done, d) => done(may(c, what, d)))
  session.defaultSession.setPermissionCheckHandler((c, what, _origin, d) => may(c, what, d))
  await folders()
  win = new BrowserWindow({
    width:1320, height:880, minWidth:370, minHeight:300, show:false, frame:false,
    transparent:true, backgroundColor:'#00000000', title:'Outline 2',
    webPreferences: {
      preload:path.join(__dirname, 'preload.cjs'), sandbox:true, nodeIntegration:false,
      contextIsolation:true, backgroundThrottling:false
    }
  })
  const page = win.webContents
  page.on('will-navigate', event => event.preventDefault())
  page.on('will-attach-webview', event => event.preventDefault())
  page.setWindowOpenHandler(({url}) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(error => console.warn(error.message))
    return {action:'deny'}
  })
  on('ready', name => inbox.ready(name))
  page.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) inbox.pause()
  })
  on('dock', next => dock(next))
  on('peek', active => {
    if (!mode.startsWith('rail-')) return
    const area = screen.getDisplayMatching(win.getBounds()).workArea
    win.setResizable(true)
    win.setBounds(edgeBounds(area, active ? mode.slice(5) : mode))
    win.setResizable(false)
  })
  const through = effects(win, {send, on})
  on('minimize', () => win.minimize())
  holdForSave()
  on('close', () => win.close())
  const screenshot = () => take(() => snip(win))
  on('snip', screenshot)
  const reposition = () => { if (!win.isDestroyed() && mode !== 'full' && !tray?.reposition()) dock(mode) }
  screen.on('display-removed', reposition)
  screen.on('display-metrics-changed', reposition)
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([
    {role:'appMenu'}, {role:'editMenu'}, {role:'windowMenu'}
  ]) : null)
  await win.loadURL(origin)
  win.show()
  tray = installTray(win, {on, send, dock, show, through, screenshot, clip:() => take(clip)})
  for (const [key, fn] of Object.entries({
    O: () => win.isVisible() && !win.isMinimized() ? win.hide() : show(),
    C: () => take(clip),
    X: screenshot,
    P: through
  })) {
    const binding = 'CommandOrControl+Alt+' + key
    if (!globalShortcut.register(binding, fn)) console.warn('Shortcut in use:', binding)
  }
}
const args = process.argv.slice(process.defaultApp ? 2 : 1)
if (!app.requestSingleInstanceLock({args})) app.quit()
else {
  deliver(args)
  app.on('second-instance', (_event, _argv, _cwd, data) => deliver(data?.args))
  app.on('activate', show)
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => { globalShortcut.unregisterAll(); connect(null) })
  app.whenReady().then(start).catch(error => { console.error(error); app.exit(1) })
}
