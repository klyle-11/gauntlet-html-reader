const { contextBridge, ipcRenderer } = require('electron')

function listen(name, fn) {
  const receive = (_, value) => fn(value)
  ipcRenderer.on(name, receive)
  if (name === 'capture' || name === 'open') ipcRenderer.send('ready', name)
  return () => { ipcRenderer.off(name, receive) }
}

if (window.top === window && location.href.startsWith('outline2://app/')) {
  let flush
  ipcRenderer.on('save', async (_, id) => {
    try { await flush(); ipcRenderer.send('saved', id, true) }
    catch { ipcRenderer.send('saved', id, false) }
  })
  contextBridge.exposeInMainWorld('desktop', {
    onClosing: fn => { flush = fn; ipcRenderer.send('saving') },
    dock: mode => ipcRenderer.send('dock', mode),
    transparent: on => ipcRenderer.send('transparent', on),
    minimize: () => ipcRenderer.send('minimize'),
    close: () => ipcRenderer.send('close'),
    snip: () => ipcRenderer.send('snip'),
    onCapture: fn => listen('capture', fn),
    onOpen: fn => listen('open', fn),
    onDock: fn => listen('docked', fn),
    folder: {
      choose: () => ipcRenderer.invoke('choose'),
      current: () => ipcRenderer.invoke('current'),
      forget: () => ipcRenderer.invoke('forget'),
      list: dir => ipcRenderer.invoke('list', dir),
      read: (dir, name) => ipcRenderer.invoke('read', dir, name),
      write: (dir, name, bytes) => ipcRenderer.invoke('write', dir, name, bytes),
      watch: fn => listen('changed', fn),
    }
  })
}
