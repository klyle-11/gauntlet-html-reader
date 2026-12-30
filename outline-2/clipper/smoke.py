"""Exercise clipper → shared folder → actual Outline store with Playwright.

Only Chrome extension APIs, the directory picker gesture and source page are
fixtures. The directory handles, queue, bytes and storage are Chromium's own.
"""
from pathlib import Path
from shutil import which
from sys import argv
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

base = Path(__file__).resolve().parents[1]
origin = "https://outline.example/"
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 366, "height": 600})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(origin + "**", lambda route: route.fulfill(
        path=base / urlparse(route.request.url).path.lstrip("/")))
    page.add_init_script("""
      const tab = {url:'https://study.example/space', title:'The space between things'}
      const event = {addListener(){}}
      let receive
      const act = {
        onInstalled:event, id:'test', getURL: () => location.origin,
        onMessage: {addListener(fn) {receive=fn}},
        sendMessage: m => new Promise(ok => receive(m, {id:'test',url:location.href,frameId:0,tab},ok)),
      }
      Object.assign(window.chrome, {
        runtime:act, commands:{onCommand:event}, contextMenus:{onClicked:event},
        tabs:{
          query:async()=>[tab],
          captureVisibleTab:async()=>document.createElement('canvas').toDataURL(),
        },
        scripting:{executeScript:async ({args:[full]}) => [{result: full ?
          {article:'An entire page'} :
          {selectionText:'I drew the space between the trees. The trees appeared on their own.'}
        }]},
        action:{openPopup(){window.noteOpened=true},setBadgeText(){},setBadgeBackgroundColor(){},setTitle(){}},
      })
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('Fieldwork', {create:true})
    """)

    def visit(name):
        page.goto(origin + "clipper/" + name + ".html")
        page.evaluate("import('./worker.js').then(()=>true)")

    visit("popup")
    page.locator("#save").click()
    page.get_by_text("Queued").wait_for()
    visit("settings")
    page.locator("#choose").click()
    page.get_by_text("Connected to Fieldwork").wait_for()
    page.get_by_role("button", name="Send", exact=True).click()
    page.locator("#waiting").wait_for(state="hidden")
    page.evaluate("""async () => {
      const {openStore}=await import('../store.js')
      const db=await openStore()
      await db.put({type:'outline',id:'study-123',title:'Negative space'})
      await db.put({type:'piece',id:'heading',kind:'text',text:'Composition'})
      await db.put({type:'place',id:'study-heading',piece:'heading',outline:'study-123',style:'heading',depth:0,rank:1})
      await db.connect()
      if (db.status().error) throw Error(db.status().error)
      db.close()
    }""")
    visit("popup")
    page.locator("#reading").click()
    page.get_by_text("An entire page").wait_for()
    page.locator("#selection").click()
    page.locator("#target").select_option("study-123")
    page.locator("#under").select_option("study-heading")
    page.locator("#note").fill("Try this with a city skyline.")
    page.mouse.move(10,10)
    if len(argv) > 1:
        page.locator("body").screenshot(path=argv[1])
    page.keyboard.press("Control+Enter")
    page.get_by_text("Saved").wait_for()
    visit("popup")
    page.wait_for_function("document.querySelector('#under').value === 'study-heading'")
    page.locator("#screen").click()
    page.locator("#save").click()
    page.get_by_text("Saved").wait_for()
    visit("settings")
    rows = page.evaluate("""async () => {
      const {openStore}=await import('../store.js')
      const db = await openStore()
      await db.sync()
      await db.sync()
      if (db.status().error) throw Error(db.status().error)
      const rows = db.all()
      const image = rows.find(r=>r.kind==='image')
      if (!(await db.blob(image.asset)).size) throw Error('Missing screenshot bytes')
      db.close()
      return rows
    }""")
    assert len([r for r in rows if r.get('kind') == 'quote']) == 2, rows
    assert len([r for r in rows if r.get('outline') == 'study-123']) == 3, rows
    assert any(r.get('outline') == 'study-123' and r.get('depth') == 1 for r in rows), rows
    assert any(r.get('text') == 'Try this with a city skyline.' for r in rows)
    page.locator("#annotations").set_input_files({
        'name': 'sample.json', 'mimeType': 'application/json',
        'buffer': b'{"url":"https://example.org/test","quote":"a short quotation","note":"sample note"}'
    })
    page.get_by_text("1 of 1 highlights ready to review.").wait_for()
    page.get_by_text("sample note", exact=False).wait_for()
    # Use the actual isolated-world function on a local web page fixture.
    # A test reference to our own root makes the drop geometry independent
    # of browser fonts. The application keeps this shadow root closed.
    page.set_viewport_size({"width": 1080, "height": 730})
    page.goto(origin + "clipper/settings.html")
    page.get_by_text('Connected to Fieldwork').wait_for()
    page.evaluate("""async () => {
      document.head.replaceChildren()
      document.body.className=''
      document.body.innerHTML = `
        <style>
          @font-face {font-family:book;src:url('../fonts/source-serif-4.woff2')}
          body{margin:0;background:#f9f7f0;color:#25261f}
          article{width:624px;margin:0 auto}
          header{padding:24px 0 14px;border-bottom:1px solid #cecac0;font:italic 23px book}
          h1{margin:58px 0 20px;font:47px/1.1 book;letter-spacing:-1.25px}
          p{font:22px/1.46 book;margin:18px 0}
          a{color:inherit;text-decoration:underline 1px #99885e;text-underline-offset:3px}
          img{width:100%;height:295px;object-fit:cover}
          ::selection{background:#fcd9b2}
        </style>
        <article><header>Field studies</header><h1>Drawing the space between</h1>
        <p>I put down the pencil and looked at the gaps in the canopy.
        <span>I drew the space between the trees. The trees appeared on their own.</span></p>
        <img src="../demo/3.webp" alt="The canopy">
        <p>Start with a shape the eye usually skips over. In a <a href="/study">second drawing</a>,
        trace just the slivers of sky at the edge of a branch.</p></article>`
      await import('./worker.js')
      const {openStore}=await import('../store.js')
      const {edgeTabs}=await import('./edge.js')
      const {preference,targets}=await import('./files.js')
      window.db = await openStore()
      await db.put({type:'outline', id:'studio-456',title:'Studio journal'})
      await db.sync()
      const choices = await targets(await preference('folder'))
      const create = Element.prototype.attachShadow
      Element.prototype.attachShadow = function(init) {
        window.root = create.call(this,init)
        return root
      }
      edgeTabs('show',choices,'study-123')
      Element.prototype.attachShadow = create
      getSelection().selectAllChildren(document.querySelector('article span'))
    }""")
    page.mouse.move(1075, 350)
    page.wait_for_function("root.host.offsetWidth > 205")
    page.wait_for_timeout(200)
    def target(name):
        return page.evaluate("""name=>{
          const b = [...root.querySelectorAll('button')].find(b=>b.textContent.endsWith(name))
          const r = b.getBoundingClientRect()
          return [r.right-19,r.y+r.height/2]
        }""", name)

    page.mouse.move(*target('Negative space'))
    if len(argv) > 2:
        page.screenshot(path=argv[2])
    page.mouse.click(*target('Negative space'))
    page.wait_for_function("root.querySelector('output').textContent==='Saved to Negative space'")
    page.mouse.click(*target('Add a note…'))
    page.wait_for_function('window.noteOpened')
    page.mouse.move(20, 200)
    page.wait_for_timeout(220)
    if len(argv) > 3:
        page.screenshot(path=argv[3])
    for item, destination in [('img','Studio journal'), ('a','Inbox')]:
        page.evaluate("getSelection().removeAllRanges()")
        point = page.locator(item).evaluate('node=>node.getClientRects()[0].toJSON()')
        page.mouse.move(point['x'] + 6, point['y'] + 6)
        page.mouse.down()
        page.mouse.move(point['x']+12,point['y']+12,steps=3)
        page.mouse.move(*target(destination),steps=8)
        page.mouse.up()
        page.wait_for_timeout(200)
        page.wait_for_function("dest=>root.querySelector('output').textContent==='Saved to '+dest", arg=destination)
    page.mouse.click(*target('Hide tabs'))
    assert page.evaluate("!root.host.isConnected")
    rows = page.evaluate("async()=>{await db.sync();db.close();return db.all()}")
    image = next(r for r in rows if r.get('url') == origin+'demo/3.webp')
    assert image['kind'] == 'image' and image['source'] == origin+'clipper/settings.html'
    assert any(r.get('outline')=='studio-456' and r.get('piece')==image['id'] for r in rows)
    assert any(r.get('url')==origin+'study' and r.get('kind')=='link' for r in rows)
    assert len([r for r in rows if r.get('kind')=='quote'])==3
    assert not errors, errors
    browser.close()
    print('Queue, reconnect, targeting, annotation, screenshot, edge tabs, image and link drops and folder import passed.')
