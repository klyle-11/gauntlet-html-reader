// No keyboard monitor. Listen only to keys delivered to this app. A click in
// another app can take focus before Alt-up arrives, so always provide a way back.
function effects(win, {send, on}) {
  let held = false, timed = false, fade = false, hovered = false, passing = false
  let timeout, holdDelay, focused = win.isFocused()
  function update() {
    if (win.isDestroyed()) return
    if (passing !== (held || timed)) {
      passing = held || timed
      win.setIgnoreMouseEvents(passing, {forward:true})
    }
    const dim = passing || (fade && !focused && !hovered)
    win.setHasShadow(!dim && !bare)
    // Linux compositors may ignore setOpacity. In that case let the page
    // fade its own ink over an already transparent native window.
    if (process.platform !== 'linux') win.setOpacity(passing ? 0.15 : dim ? 0.32 : 1)
    send('tone', passing ? 'through' : dim ? 'quiet' : '')
  }
  let bare = false
  function end() {
    clearTimeout(timeout)
    clearTimeout(holdDelay)
    held = timed = false
    update()
  }
  function through() {
    if (timed) return end()
    clearTimeout(holdDelay)
    clearTimeout(timeout)
    held = false
    timed = true
    timeout = setTimeout(end, 4000)
    update()
  }
  win.webContents.on('before-input-event', (_, event) => {
    if (event.key === 'Escape') return end()
    if (timed) return
    if (event.key !== 'Alt' || event.type === 'keyUp') {
      clearTimeout(holdDelay)
      if (held) end()
      return
    }
    if (event.type !== 'keyDown' || event.isAutoRepeat || event.control || event.meta) return
    holdDelay = setTimeout(() => { held = true; update() }, 160)
  })
  win.on('blur', () => {
    focused = false
    clearTimeout(holdDelay)
    if (held) timeout = setTimeout(end, 4000)
    update()
  })
  win.on('focus', () => { focused = true; end() })
  win.on('hide', () => { hovered = false; end() })
  win.on('closed', () => { clearTimeout(timeout); clearTimeout(holdDelay) })
  on('through', through)
  on('hovered', value => { hovered = !!value; update() })
  on('fade', value => { fade = !!value; update() })
  on('transparent', value => { bare = !!value; update() })
  return through
}
module.exports = {effects}
