// npm run test:window opens a private, throwaway Electron profile.
// Wait until Chromium releases its files before cleaning up, also on Windows.
const { execFile, spawnSync } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { setTimeout: pause } = require('node:timers/promises')
const flags = process.platform === 'linux' && !process.env.DISPLAY
  ? ['--ozone-platform=headless', '--disable-gpu', '--screen-info={1440x900}'] : []

if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'outline-window-'))
  try {
    const root = path.join(profile, 'library')
    fs.mkdirSync(root)
    fs.mkdirSync(path.join(root, 'In'))
    fs.writeFileSync(path.join(profile, 'library.json'), JSON.stringify({root}))
    const proc = spawnSync(require('electron'), [...flags, __filename], {
      stdio:'inherit', env:{...process.env, OUTLINE2_SMOKE:profile,
        OUTLINE2_SHOTS:process.argv.includes('--shots') ? 'yes' : ''}
    })
    process.exitCode = proc.status ?? 1
    if (!process.exitCode) {
      assert.ok(fs.existsSync(path.join(root, 'Outline2/assets/final')))
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(profile, 'library.json'))), {})
      console.log('Passed desktop IPC, handoff, folder, tray layout, docking, hover, pass-through, selector and close checks')
    }
  } finally { fs.rmSync(profile, {recursive:true, force:true, maxRetries:3}) }
  return
}

const { app, BrowserWindow } = require('electron')
const profile = process.env.OUTLINE2_SMOKE
app.setPath('userData', profile)
const root = path.join(profile, 'library')
setTimeout(() => { console.error('Window timed out'); app.exit(1) }, 30000).unref()
app.once('browser-window-created', (_, win) => {
  const errors = []
  win.webContents.on('console-message', details => {
    if (details.level === 'error') errors.push(details.message)
  })
  win.webContents.once('did-finish-load', async () => {
    const run = code => win.webContents.executeJavaScript(code)
    const send = async (...args) => {
      await require('node:util').promisify(execFile)(process.execPath,
        [...flags, __filename, ...args], {timeout:8000})
      await pause(150)
    }
    const picture = async name => {
      if (!process.env.OUTLINE2_SHOTS) return
      const dir = path.join(__dirname, '..', 'workspace', 'desktop-shots')
      fs.mkdirSync(dir, {recursive:true})
      await run('document.fonts.ready.then(() => true)')
      fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG())
    }
    try {
      for (let n = 0; n < 80 && !await run("!!document.querySelector('article')"); n++) await pause(60)
      await pause(350)
      await picture('library')
      assert.equal(await run('window.isSecureContext'), true)
      assert.equal(await run('desktop.folder.current()'), 'library')
      assert.equal(await run('typeof require'), 'undefined')
      assert.equal(await run('typeof showDirectoryPicker'), 'function')
      const size = await run(`(async () => {
        const path = 'Outline2/assets'
        const bytes = new TextEncoder().encode('testing')
        await desktop.folder.write(path, 'abc.jpg', bytes.buffer)
        const result = await desktop.folder.read(path, 'abc.jpg')
        if (new TextDecoder().decode(result) !== 'testing') throw Error('IPC corrupt')
        return result.byteLength
      })()`)
      assert.equal(size, 7)
      // A second process forwards the handoff to this instance and exits.
      await run("window.offSmoke = desktop.onCapture(v => window.smokeText = v.text);void 0")
      await send('--clip-text', 'Cross-process note')
      assert.equal(await run('window.smokeText'), 'Cross-process note')
      await run('offSmoke()')
      // Verify a real external edit reaches IndexedDB through the file watcher.
      await run(`(async () => {
        const {openStore} = await import('./store.js')
        window.smokeStore = await openStore()
        await smokeStore.sync()
      })()`)
      fs.writeFileSync(path.join(root, 'In', 'scratch.md'), 'A passage from elsewhere')
      for (let n = 0; n < 60; n++) {
        if (await run("smokeStore.all().some(r => r.text === 'A passage from elsewhere')")) break
        await pause(50)
      }
      assert.equal(await run("smokeStore.all().filter(r => r.text === 'A passage from elsewhere').length"), 1)
      assert.equal(await run('smokeStore.status().error'), '')
      assert.equal(await run("smokeStore.all().filter(r => r.text === 'Cross-process note').length"), 1)
      await run('smokeStore.close()')
      await send('--open-outline','demo-book0')
      if (process.env.OUTLINE2_SHOTS) await pause(6100)
      assert.ok(await run("!!document.querySelector('main [data-line]')"))
      for (const [mode,width] of [['left',380], ['rail-left',52], ['right',380], ['rail-right',52],['full']]) {
        await run("desktop.dock('" + mode + "')")
        await pause(150)
        assert.equal(await run('document.body.dataset.dock'), mode)
        await picture(mode)
        if (mode.startsWith('rail')) {
          await run(`document.querySelector('#ribbon .tileTab').dispatchEvent(
            new PointerEvent('pointerover', {bubbles:true, pointerType:'mouse'}))`)
          await pause(300)
          await picture('peek-' + mode)
          assert.equal(win.getBounds().width, 380)
          assert.equal(await run('document.body.dataset.dock'), mode)
          await run("document.querySelector('#ribbon').dispatchEvent(new PointerEvent('pointerleave'))")
          await pause(100)
        }
        if (width) assert.equal(win.getBounds().width, width)
        else assert.ok(win.getBounds().width > 380)
      }
      await run('desktop.anchor()')
      await pause(200)
      assert.equal(await run("document.body.classList.contains('anchored')"), true)
      assert.equal(win.getBounds().width, 380)
      assert.ok(win.getBounds().height <= 620)
      await picture('tray')
      await run('desktop.detach()')
      await pause(100)
      assert.equal(await run("document.body.classList.contains('anchored')"), false)
      assert.ok(win.isResizable())
      await run('desktop.through()')
      await pause(100)
      assert.equal(await run("document.documentElement.dataset.tone"), 'through')
      await run('desktop.through()')
      await pause(100)
      assert.equal(await run("document.documentElement.dataset.tone"), undefined)
      await run("desktop.fade(true); desktop.dock('full')")
      await pause(100)
      // Feed a modifier directly to Chromium's input event listener.
      win.webContents.emit('before-input-event', {}, {key:'Alt', type:'keyDown'})
      await pause(220)
      assert.equal(await run("document.documentElement.dataset.tone"), 'through')
      win.webContents.emit('before-input-event', {}, {key:'Alt', type:'keyUp'})
      await pause(80)
      assert.equal(await run("document.documentElement.dataset.tone"), undefined)
      // Headless Ozone has no window manager. Exercise the same event handlers.
      win.emit('blur')
      await run("document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))")
      await pause(80)
      assert.equal(await run("document.documentElement.dataset.tone"), 'quiet')
      await run("document.documentElement.dispatchEvent(new MouseEvent('mouseenter'))")
      await pause(80)
      assert.equal(await run("document.documentElement.dataset.tone"), undefined)
      win.emit('focus')
      // Cancel before any pixels are captured.
      await run('desktop.snip()')
      await pause(250)
      const picker = BrowserWindow.getAllWindows().find(w => w !== win)
      assert.ok(picker)
      assert.equal(await picker.webContents.executeJavaScript('typeof desktop'), 'undefined')
      await picker.webContents.executeJavaScript("setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})), 50)")
      await pause(250)
      assert.ok(picker.isDestroyed())
      assert.ok(win.isVisible())
      assert.deepEqual(errors, [])
      // A slow final write must complete before the window is destroyed.
      await run(`desktop.onClosing(async () => {
        await new Promise(resolve => setTimeout(resolve, 100))
        await desktop.folder.write('Outline2/assets', 'final', new ArrayBuffer(1))
        await desktop.folder.forget()
      })`)
      win.close()
    } catch (e) {
      console.error(e)
      app.exit(1)
    }
  })
})
require('./main.cjs')
