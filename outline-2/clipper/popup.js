import {connected, preference, queueSize, setPreference, targets} from './files.js'
import {activePage, fromTab} from './capture.js'

const $ = id => document.getElementById(id)
let current, png
function status(text) {
  $('message').textContent = text
  $('message').hidden = !text
}

async function init() {
  $('options').onclick = () => chrome.runtime.openOptionsPage()
  const folder = await preference('folder')
  const ready = await connected(folder)
  const unsent = await queueSize()
  if (ready) $('options').textContent = folder.name + ' · Settings'
  else status('Clips stay in this browser until you send them from settings.')
  if (unsent) $('options').textContent = unsent + ' unsent · Review'
  const last = await preference('outline')
  for (const {id, title} of await targets(folder)) {
    $('target').add(new Option(title || 'Untitled', id, false, id === last))
  }

  const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
  const page = fromTab(tab)
  $('title').textContent = page.title
  $('source').textContent = new URL(page.source).hostname
  const selected = await activePage(tab)
  $('selection').hidden = selected.kind !== 'quote'

  let revision = 0
  async function show(id) {
    const token = ++revision
    for (const button of $('tabs').children) button.setAttribute('aria-pressed', button.id === id)
    $('save').disabled = true
    $('photo').hidden = $('excerpt').hidden = true
    png = null
    try {
      const clip = id === 'selection' ? selected : id === 'reading' ? await activePage(tab, true) : {...page}
      if (id === 'screen') {
        const [active] = await chrome.tabs.query({active: true, currentWindow: true})
        if (active?.id !== tab.id) throw Error('This tab changed. Open the clipper again.')
        const shot = await chrome.tabs.captureVisibleTab(tab.windowId, {format:'png'})
        if (token !== revision) return
        png = shot
        $('photo').src = shot
        $('photo').hidden = false
        clip.kind = 'image'
        clip.url = ''
      }
      if (token !== revision) return
      current = clip
      $('excerpt').textContent = clip.text
      $('excerpt').hidden = !clip.text
      $('save').disabled = false
      if (ready) status('')
    } catch (error) { if (token === revision) status(error.message) }
  }

  for (const button of $('tabs').children) button.onclick = () => show(button.id)
  await show(selected.kind === 'quote' ? 'selection' : 'link')
  $('note').focus()
}

$('save').onclick = async () => {
  $('save').disabled = true
  const clip = {...current, note: $('note').value.trim()}
  try {
    await setPreference('outline', $('target').value)
    const result = await chrome.runtime.sendMessage({type: 'capture', clip, png})
    if (result.error) throw Error(result.error)
    if (result.queued) {
      status('Kept in this browser. Open settings to send it.')
      $('options').textContent = 'Review unsent'
      $('save').textContent = 'Queued'
    } else {
      $('save').textContent = 'Saved'
      setTimeout(() => window.close(), 450)
    }
  } catch (error) {
    status(error.message)
    $('save').disabled = false
  }
}

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') $('save').click()
})
init().catch(error => status(error.message))
