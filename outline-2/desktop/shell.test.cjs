const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { Folder } = require('./folder.cjs')
const { edgeBounds, cropRect } = require('./window.cjs')

async function library(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'outline-2-test-'))
  const folder = new Folder(root)
  t.after(async () => {
    folder.close()
    await fs.rm(root, {recursive:true, force:true})
  })
  return folder
}
const bytes = text => new TextEncoder().encode(text).buffer
const events = 'Outline2/events'
test('immutable appends, idempotent retries, racing writers and replaceable menu', async t => {
  const folder = await library(t)
  assert.deepEqual(await folder.list(events), [])
  const write = text => folder.write(events, 'abc.json', bytes(text))
  const results = await Promise.allSettled([write('X'), write('Y')])
  assert.equal(results.filter(r => r.status === 'rejected').length, 1)
  const committed = (await folder.read(events, 'abc.json'))
  await folder.write(events, 'abc.json', committed)
  assert.deepEqual(await folder.list(events), [{name:'abc.json'}])
  assert.deepEqual(await fs.readdir(path.join(folder.root, events)), ['abc.json'])
  for (const name of ['1','2']) {
    await folder.write('Outline2','menu.json', bytes(name))
    assert.deepEqual(await folder.read('Outline2','menu.json'), bytes(name))
  }
})
test('inbox supports non-ASCII names and ignores temporary files', async t => {
  const folder = await library(t)
  await folder.createInbox()
  for (const name of ['ζ study.md', '.incomplete']) {
    await fs.writeFile(path.join(folder.root, 'In', name), 'hello')
  }
  const files = await folder.list('In')
  assert.equal(files.length, 1)
  assert.equal(files[0].size, 5)
  assert.deepEqual(await folder.read('In','ζ study.md'), bytes('hello'))
  await assert.rejects(folder.write('In', 'ζ study.md', bytes('erase')))
})
test('only Outline’s outboxes are writable in Shared/Outline', async t => {
  const folder = await library(t)
  for (const name of ['outline-o2-0123456789ab.json','outlines-outline2.json']) {
    await folder.write('Shared/Outline', name, bytes('{}'))
    assert.deepEqual(await folder.read('Shared/Outline', name), bytes('{}'))
  }
  await assert.rejects(folder.write('Shared/Outline','hub.json',bytes('{}')))
  await assert.rejects(folder.read('Shared','private.txt'))
})
test('rejects paths, devices and disguised streams', async t => {
  const folder = await library(t)
  for (const name of ['.', '..', '../file', 'file:secret', 'a/b', 'a\\b', 'LPT1.txt', 'CON', 'NUL.json', 'x.', '.hidden', 'x\0y']) {
    await assert.rejects(folder.read('In',name), /Invalid filename/)
    await assert.rejects(folder.write('Outline2/assets',name, bytes('x')))
  }
  await assert.rejects(folder.list('../In'))
  await assert.rejects(folder.write('../In', 'test.json', bytes('x')))
})
test('rejects linked directories and files', {skip:process.platform === 'win32'}, async t => {
  const folder = await library(t)
  await folder.createInbox()
  await fs.symlink(folder.root, path.join(folder.root, 'Outline2'))
  await assert.rejects(folder.write(events, 'x.json', bytes('x')), /link/)
  await fs.writeFile(path.join(folder.root,'private.txt'), 'private')
  await fs.symlink('../private.txt', path.join(folder.root,'In','note.txt'))
  assert.deepEqual(await folder.list('In'), [])
  await assert.rejects(folder.read('In', 'note.txt'), /link/)
})
test('docking accounts for secondary monitor origins, work area and rail widths', () => {
  const area = {x:-1200, y:45, width:1200, height:780}
  assert.deepEqual(edgeBounds(area,'left'), {...area, width:380})
  assert.deepEqual(edgeBounds(area,'right'), {...area, width:380, x:-380})
  assert.deepEqual(edgeBounds(area,'rail-left'), {...area, width:52})
  assert.deepEqual(edgeBounds(area,'rail-right'), {...area, width:52, x:-52})
})
test('cropping on a scaled display accounts for a shorter viewport', () => {
  const display = {x:-1000, y:0, width:1000, height:1000}
  const viewport = {...display, y:100, height:900}
  const size = {width:2000, height:2000}
  assert.deepEqual(cropRect([.1,.2,.6,.9], viewport, display, size),
    {x:200, y:560, width:1000, height:1260})
  for (const invalid of [null, [0,0,0,0], [0,-1,1,1], [0,NaN,1,1]]) {
    assert.equal(cropRect(invalid, viewport, display, size), null)
  }
})

const {parse, Inbox} = require('./handoff.cjs')
test('handoffs recognize references and HTTPS without executing commands or opening files', () => {
  assert.deepEqual(parse(['--open-outline','demo-book0']), ['open', {outline:'demo-book0'}])
  assert.deepEqual(parse(['--open-piece','note:1']), ['open', {piece:'note:1'}])
  assert.deepEqual(parse(['--clip-text','some / code']), ['capture', {text:'some / code'}])
  assert.deepEqual(parse(['--clip-url','https://example.com']), ['capture', {text:'https://example.com/'}])
  assert.equal(parse(['--clip-url','file:///tmp/test']), null)
  assert.equal(parse(['--clip-url','https://user:pwd@example.com/']), null)
  assert.equal(parse(['--open-outline','../other']), null)
  assert.equal(parse(['--open-piece']), null)
})
test('handoffs wait for the renderer, stay in order and only replay once', () => {
  const received = []
  const inbox = new Inbox((key, value) => received.push([key,value]))
  inbox.put('open', 'a')
  inbox.put('open', 'b')
  inbox.ready('capture')
  assert.deepEqual(received, [])
  inbox.ready('open')
  inbox.ready('open')
  inbox.put('open', 'c')
  inbox.pause()
  inbox.put('capture', 'd')
  assert.deepEqual(received, [['open','a'],['open','b'],['open','c']])
  inbox.ready('capture')
  assert.deepEqual(received.at(-1), ['capture','d'])
})

const {clip} = require('./clipboard.cjs')
const clipboard = entries => ({
  async read() {
    return [{types:Object.keys(entries), getType:async type => new Blob([entries[type]])}]
  }
})
test('clipboard keeps source metadata when available, never requires it', async () => {
  const source = 'electron application/osclipboard;format="chromium/x-source-url"'
  const windows = 'electron application/osclipboard;format="HTML Format"'
  const text = {'text/plain':'A passage'}
  const expected = {text:'A passage',url:'https://example.org/'}
  assert.deepEqual(await clip(clipboard({...text,[source]:expected.url + '\0'})), expected)
  assert.deepEqual(await clip(clipboard({...text,[windows]:'version:1\nSourceURL:https://example.org/\n'})), expected)
  assert.deepEqual(await clip(clipboard({...text,[source]:'https://me:password@example.org/'})), {text:expected.text})
  assert.deepEqual(await clip(clipboard({...text,[source]:'file:///private/'})), {text:expected.text})
  await assert.rejects(clip(clipboard({})), /Copy some text/)
})
test('copied PNG keeps provenance and bytes intact', async () => {
  const source = 'electron application/osclipboard;format="org.chromium.source-url"'
  const entries = {'image/png':new Uint8Array([0,255]), [source]:'https://example.org/test'}
  assert.deepEqual(await clip(clipboard(entries)), {image:'data:image/png;base64,AP8=',url:entries[source]})
})

test('mini sheet opens by the menu bar, taskbar or side tray on the correct display', () => {
  const {trayBounds} = require('./window.cjs')
  const area = {x:-1200, y:30, width:1200, height:820}
  assert.deepEqual(trayBounds(area,{x:-90,y:0,width:24,height:30}),
    {x:-388, y:38, width:380, height:620})
  assert.deepEqual(trayBounds(area,{x:-600,y:850,width:20,height:30}),
    {x:-780, y:222, width:380, height:620})
  assert.deepEqual(trayBounds(area,{x:-1230,y:410,width:30,height:20}),
    {x:-1192, y:110, width:380, height:620})
})
