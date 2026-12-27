import {annotationClip} from './annotation.js'
import {connected, deliver, enqueue, preference, queued, remove, setPreference, targets} from './files.js'

const $ = id => document.getElementById(id)
const status = text => $('message').textContent = text
const report = e => { if (e.name !== 'AbortError') status(e.message) }

async function render() {
  const folder = await preference('folder')
  const ready = await connected(folder)
  $('forget').hidden = !folder
  $('reconnect').hidden = !folder || ready
  status(!folder ? 'No folder selected' : ready ? 'Connected to ' + folder.name : 'Reconnect ' + folder.name + ' to resume sending.')
  $('reconnect').onclick = () => folder.requestPermission({mode:'readwrite'}).then(render).catch(report)
  const queue = await queued()
  $('waiting').hidden = !queue.length
  $('clips').replaceChildren()
  const menu = queue.length && ready ? await targets(folder) : []
  for (const clip of queue) {
    const row = document.createElement('article')
    const title = document.createElement('strong')
    const note = document.createElement('p')
    title.textContent = clip.title
    note.textContent = [clip.kind, clip.source, clip.text?.slice(0, 200), clip.note].filter(Boolean).join(' · ')
    const target = document.createElement('select')
    target.setAttribute('aria-label', 'Send to')
    target.add(new Option('Inbox', ''))
    for (const item of menu) target.add(new Option(item.title, item.id, false, item.id === clip.outline))
    const send = document.createElement('button')
    const discard = document.createElement('button')
    send.textContent = 'Send'
    send.disabled = !ready
    discard.textContent = 'Discard'
    const done = async () => {
      await remove(clip.id)
      await chrome.runtime.sendMessage({type: 'refresh'})
      await render()
    }
    send.onclick = async () => {
      send.disabled = discard.disabled = true
      try {
        await deliver(folder, {...clip, outline: target.value, under: target.value === clip.outline ? clip.under : ''})
        await done()
      } catch (err) {
        report(err)
        send.disabled = discard.disabled = false
      }
    }
    discard.onclick = () => {
      if (confirm('Discard this unsent clip?')) done().catch(report)
    }
    row.append(title, note, target, send, discard)
    $('clips').append(row)
  }
}
async function change(folder) {
  await setPreference('folder', folder)
  await setPreference('outline', '')
  await render()
}
$('choose').onclick = () => {
  if (!window.showDirectoryPicker) return status('This browser does not support choosing folders.')
  window.showDirectoryPicker({mode:'readwrite'}).then(change).catch(report)
}
$('forget').onclick = () => change(null).catch(report)
$('annotations').onchange = async () => {
  const file = $('annotations').files[0]
  if (!file) return
  $('annotations').value = ''
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('Choose a JSON file smaller than 4 MB.')
    const data = JSON.parse(await file.text())
    const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [data]
    if (list.length > 500) throw Error('Choose up to 500 highlights at once.')
    const clips = list.map(annotationClip).filter(Boolean)
    if (!clips.length) throw Error('No quotes with a web address were found.')
    for (const clip of clips) await enqueue(clip)
    await chrome.runtime.sendMessage({type:'refresh'})
    await render()
    status(clips.length + ' of ' + list.length + ' highlights ready to review.')
    $('waiting').scrollIntoView()
  } catch (e) { report(e) }
}
render().catch(report)
