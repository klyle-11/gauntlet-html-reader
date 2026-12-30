import {connected, deliver, enqueue, preference, queueSize, remove, setPreference, targets} from './files.js'
import {fromTab, activePage} from './capture.js'

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'clip', title: 'Save to Outline',
    contexts: ['page', 'selection', 'link', 'image', 'video', 'audio'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  })
})

async function badge(message = '') {
  const count = await queueSize()
  await chrome.action.setBadgeBackgroundColor({color: count ? '#c34624' : '#226448'})
  await chrome.action.setBadgeText({text: count ? String(count) : message})
  await chrome.action.setTitle({title: count ? 'Review unsent clips in Outline settings' : 'Clip to Outline'})
  if (!count && message) setTimeout(() => badge(), 1800)
}

async function save(clip, destination) {
  const folder = await preference('folder')
  const id = crypto.randomUUID()
  const out = {...clip, id, outline: destination ?? await preference('outline'), created: Date.now()}
  // Keep successive keyboard and context-menu clips with the last question.
  // An explicit drop onto another destination must never inherit it.
  if (destination === undefined && out.under === undefined && out.outline) {
    const section = await preference('section')
    if (section?.outline === out.outline) out.under = section.under
  }
  // The extension's popup may close before a write completes.
  await enqueue(out)
  if (await connected(folder)) {
    try {
      if (out.outline && !(await targets(folder)).some(item => item.id === out.outline)) {
        out.outline = ''
      }
      await deliver(folder, out)
      await remove(id)
      await badge('✓')
      return {ok: true}
    } catch { /* remains in queue */ }
  }
  await badge()
  return {queued: true}
}

async function handle(action) {
  try { await save(await action()) }
  catch { await badge('!') }
}
chrome.contextMenus.onClicked.addListener((info, tab) => handle(() => fromTab(tab, info)))
chrome.commands.onCommand.addListener((name, tab) => {
  if (name === 'quick-clip') handle(() => activePage(tab))
})

// The isolated tab may send only a clip or a request for the extension's
// own note editor. Never accept files, destination paths or actions from it.
async function edge(message, sender) {
  if (sender.frameId !== 0 || !sender.tab || !/^https?:\/\//i.test(sender.url)) return
  const target = message.target
  if (typeof target !== 'string' || !/^[\w-]{0,128}$/.test(target)) return
  if (target && !(await targets(await preference('folder'))).some(t => t.id === target)) {
    throw Error('Destination unavailable. Reopen the edge tabs.')
  }
  await setPreference('outline', target)
  if (message.note) {
    try {
      await chrome.action.openPopup({windowId:sender.tab.windowId})
      return {ok:true}
    } catch { throw Error('Open the Clipper button to write a note.') }
  }
  return save(fromTab({title:sender.tab.title, url:sender.url}, message.details), target)
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return
  const finish = async () => {
    if (message.type === 'edge') return edge(message, sender)
    if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return
    if (message.type === 'refresh') return badge()
    if (message.type !== 'capture') return
    const {png, clip} = message
    if (png?.startsWith('data:image/png;base64,')) {
      const bytes = Uint8Array.from(atob(png.split(',')[1]), c => c.charCodeAt(0))
      clip.blob = new Blob([bytes], {type: 'image/png'})
    }
    return save(clip)
  }
  finish().then(result => respond(result ?? {}), e => respond({error: e.message}))
  return true
})
