"""Real browser storage and file handles. Requires Playwright and Chromium."""
import functools
import http.server
import pathlib
import shutil
import threading
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1]
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as p:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context()

    def open_tab():
        page = context.new_page()
        page.on('pageerror', lambda e: print(e))
        page.goto(f'http://127.0.0.1:{server.server_port}/store.js')
        page.evaluate("""async () => {
          window.openStore = (await import('./store.js')).openStore
          window.dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('vault', {create:true})
          // Replace only the picker gesture. The directory and files are browser-native.
          window.showDirectoryPicker = async () => dir
          window.changes = []
          window.db = await openStore(ids => changes.push(ids))
          window.folder = async path => {
            let at = dir
            for (const part of path.split('/')) at = await at.getDirectoryHandle(part, {create:true})
            return at
          }
          window.save = async (path, name, data) => {
            const file = await (await folder(path)).getFileHandle(name, {create:true})
            const stream = await file.createWritable()
            await stream.write(typeof data === 'string' ? data : JSON.stringify(data))
            await stream.close()
          }
          window.load = async (path, name) => {
            const file = await (await folder(path)).getFileHandle(name)
            return (await file.getFile()).text()
          }
          window.list = async path => Array.fromAsync((await folder(path)).keys())
          window.rows = () => db.all().filter(r => r.type === 'piece')
        }""")
        return page

    page = open_tab()
    run = page.evaluate
    run("""async () => {
      await db.seed({id:'demo-1', type:'outline', title:'Sample'})
      await db.put({id:'real-outline', type:'outline', title:'A project'})
      await db.connect()
    }""")
    assert run('db.status()') == dict(name='vault', error='', pending=0, connected=True), run('db.status()')
    assert run("list('Outline2/events').then(files => files.length)") == 1
    assert run("load('Outline2','menu.json').then(JSON.parse)") == [{'id':'real-outline','title':'A project'}]
    run("""async () => {
      const asset = await db.file(new File(['sample'], 'test.jpg', {type:'image/jpeg'}))
      await db.put({id:'local', type:'piece', asset, title:'Portrait', kind:'image', mime:'image/jpeg'})
      await save('In','first.md', 'An idea')
      await save('In','snap.png', 'other')
      await save('In','send.json', {kind:'quote', title:'A clip', text:'a phrase', url:'https://example.com/', outline:'real-outline', note:'Margin'})
      await save('Shared/Outline','hub.json', {format:'outline-hub/1', now:{at:'2026-11-02T12:01:10Z',page:'example.md',title:'Example document',quote:'from the hub'}})
      await db.sync()
      await db.sync()
    }""")
    assert not run('db.status().error'), run('db.status()')
    assert run('rows().length') == 5, run('rows()')
    assert run("db.all().some(r=>r.type==='place' && r.outline==='real-outline')")
    assert run("db.all().some(r=>r.type==='note' && r.text==='Margin')")
    assert run("list('Outline2/assets').then(files => files.length)") == 2
    run("""async () => {
      const piece = rows().find(r => r.hubPage).id
      await db.put({id:'new-note',type:'note',piece,text:'Back to CS Learning'})
      await db.sync()
    }""")
    note = run("""async () => {
        const name = (await list('Shared/Outline')).find(f=> f.startsWith('outline-o2-'))
        return JSON.parse(await load('Shared/Outline', name)).notes[0]
    }""")
    assert note['text'] == 'Back to CS Learning' and note['page'] == 'example.md'
    run("""async () => {
      const hub = JSON.parse(await load('Shared/Outline','hub.json'))
      hub.notes = [{id:'new-note',state:'words',edited:new Date(Date.now()+100).toISOString(),text:'Hub revision'}]
      await save('Shared/Outline','hub.json',hub)
      await db.sync()
    }""")
    assert run("db.get('new-note').text") == 'Hub revision'
    assert run("changes.some(ids => ids.includes('new-note'))")
    assert run("db.history('new-note')[0].text") == 'Back to CS Learning'
    other = open_tab()
    assert other.evaluate("db.status().connected"), other.evaluate("db.status()")
    run("db.put({id:'local', title:'Next'})")
    other.wait_for_function("db.get('local').title === 'Next'")
    assert other.evaluate("changes.some(ids => ids.includes('local'))")
    other.close()
    run("""async () => {
      await db.sync()
      await save('Outline2/events','broken.json','{')
      await save('Outline2/events','z.json',{id:'z', clock:100, time:5, changes:[{id:'local',type:'piece',title:'From elsewhere'}]})
      await db.sync()
    }""")
    assert 'broken.json' in run("db.status().error")
    assert run("db.get('local').title") == 'From elsewhere'
    assert run("db.history('local')[0].title") == 'Next'
    run("""async () => {
      await (await folder('Outline2/events')).removeEntry('broken.json')
      await db.sync()
      db.close()
      await new Promise((resolve,reject) => {
        const req = indexedDB.deleteDatabase('outline-2')
        req.onsuccess = resolve
        req.onerror = reject
      })
      window.db = await openStore()
      await db.connect()
    }""")
    assert run("db.get('local').title") == 'From elsewhere'
    assert run("db.blob(db.get('local').asset).then(b => b.text())") == 'sample'
    assert run("db.get('demo-1')") is None
    assert run('rows().length') == 5
    assert not run('db.status().error'), run('db.status()')
    run("""async () => {
      await save('In','photo.json',{kind:'image',title:'Delayed photo',mime:'image/png',asset:'delayed.png'})
      await db.sync()
    }""")
    assert 'delayed.png' in run('db.status().error')
    run("""async () => {
      await save('Outline2/assets','delayed.png','late')
      await db.sync()
    }""")
    assert run("db.blob('delayed.png').then(b=>b.text())") == 'late'
    assert run('rows().length') == 6
    assert not run('db.status().error'), run('db.status()')
    run("""async () => {
      await save('In','link.webloc','<plist><dict><key>URL</key><string>https://example.org/clip.mp4?t=1&amp;v=2</string></dict></plist>')
      await db.sync()
    }""")
    assert run("rows().some(r => r.kind === 'video' && r.url === 'https://example.org/clip.mp4?t=1&v=2')")
    run("db.disconnect()")
    assert not run('db.status().connected')
    result = run("""async () => {
      const {migrate} = await import('./migration.js')
      const row = (time, ...op) => JSON.stringify([String(time).padStart(16,'0')+'-0000-mac',...op])+'\\n'
      await save('log','second.jsonl',
        row(20,'line','line1',{words:'Updated'}) +
        row(21,'line','gone1',{gone:21}) + 'broken')
      await save('log','first.jsonl',
        row(10,'place','book',{name:'Old project'}) +
        row(11,'thing','picture',{kind:'picture',file:'Things/2026/Portrait.jpg'}) +
        row(11,'thing','bad',{kind:'picture',file:'Things/../secret.jpg'}) +
        row(12,'line','line1',{page:'l:book',look:'h1',words:'Draft',pos:'a'}) +
        row(13,'line','gone1',{page:'l:book',words:'Deleted'}) +
        row(14,'line','child',{page:'l:book',up:'line1',things:['picture']}) +
        row(15,'line','note1',{page:'t:picture',words:'On a picture',at:{x:0.4,y:0.5}}) +
        row(16,'line','day1',{page:'d:2025-12-25',words:'Journal entry'}))
      await save('Things/2026','Portrait.jpg','image')
      const first = await migrate(dir,db)
      await db.put({id:'g-l-line1',text:'Mine'})
      const second = await migrate(dir,db)
      return [first,second]
    }""")
    assert result[0].startswith('Imported 2 outlines, 4 pieces and 1 note'), result
    assert result[1].startswith('No new records'), result
    assert run("db.get('g-l-line1').text") == 'Mine'
    assert run("db.history('g-l-line1')[0].text") == 'Updated'
    assert run("db.get('g-l-gone1')") is None
    assert run("db.get('g-p-child-0').depth") == 1
    assert run("db.get('g-n-note1').piece") == 'g-t-picture'
    assert run("db.get('g-n-note1').x") == 40
    run("""async () => {
      await (await folder('Things/2026')).removeEntry('Portrait.jpg')
      db.close()
      window.db = await openStore()
    }""")
    assert run("db.blob(db.get('g-t-picture').asset).then(b => b.text())") == 'image'
    browser.close()
    server.shutdown()
    print('Browser storage, folder exchange, CS Learning, attachment recovery, legacy migration and tab sync passed.')
