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
        sendMessage: m => new Promise(ok => receive(m, {id:'test',url:location.href},ok)),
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
        action:{setBadgeText(){},setBadgeBackgroundColor(){},setTitle(){}},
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
      await db.connect()
      if (db.status().error) throw Error(db.status().error)
      db.close()
    }""")
    visit("popup")
    page.locator("#reading").click()
    page.get_by_text("An entire page").wait_for()
    page.locator("#selection").click()
    page.locator("#target").select_option("study-123")
    page.locator("#note").fill("Try this with a city skyline.")
    page.mouse.move(10,10)
    if len(argv) > 1:
        page.locator("body").screenshot(path=argv[1])
    page.keyboard.press("Control+Enter")
    page.get_by_text("Saved").wait_for()
    visit("popup")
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
    assert len([r for r in rows if r.get('outline') == 'study-123']) == 2, rows
    assert any(r.get('text') == 'Try this with a city skyline.' for r in rows)
    page.locator("#annotations").set_input_files({
        'name': 'sample.json', 'mimeType': 'application/json',
        'buffer': b'{"url":"https://example.org/test","quote":"a short quotation","note":"sample note"}'
    })
    page.get_by_text("1 of 1 highlights ready to review.").wait_for()
    page.get_by_text("sample note", exact=False).wait_for()
    assert not errors, errors
    browser.close()
    print('Queued clip, reconnection, targeting, annotation, screenshot and folder round trip passed.')
