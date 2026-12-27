"""Exercise actual app interactions with real Chromium storage, including offline and two tabs."""
import functools
import re
import http.server
import pathlib
import shutil
import threading
from playwright.sync_api import sync_playwright, expect

root = pathlib.Path(__file__).resolve().parents[1]
class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

handler = functools.partial(Static, directory=root)
errors = []
with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as p:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context(viewport={'width':1360, 'height':820})
    page = context.new_page()
    page.set_default_timeout(3000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: errors.append(req.url) if req.url.startswith('https:') else None)
    url = f'http://127.0.0.1:{server.server_port}/'
    page.goto(url)
    find = page.locator
    def click(a, where=''):
        find(f'{where} [data-act="{a}"]').first.click()
    def check_layout():
        assert page.evaluate("""() => [...document.querySelectorAll('body, main, header, aside, .page, .library')].filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+1).map(n=>n.tagName)""")==[], page.evaluate("""() => [...document.querySelectorAll('main *')].filter(n=>n.getBoundingClientRect().right>document.querySelector('main').getBoundingClientRect().right+1).map(n=>n.outerHTML.slice(0,90)).slice(0,5)""")
    expect(find('article')).to_have_count(20)
    check_layout()
    click('new','nav')
    find('[name=title]').fill('Field book')
    find('dialog .primary').click()
    page.keyboard.type('The first idea')
    page.keyboard.press('Enter')
    page.keyboard.type('The second idea')
    page.keyboard.press('Tab')
    expect(find('.line textarea').first).to_have_value('The first idea')
    expect(find('.line textarea').nth(1)).to_have_value('The second idea')
    assert '--depth:1' in find('.line').nth(1).get_attribute('style')
    click('fold')
    expect(find('.line')).to_have_count(1)
    click('fold')
    find('.shelf [data-drag="demo-0"]').drag_to(find('.line').nth(1))
    expect(find('.line figure')).to_have_count(1)
    find('figure img').click()
    find('.visual img').click()
    find('#memo').fill('The edge of the shadow')
    page.keyboard.press('Control+Enter')
    expect(find('.point')).to_have_count(1)
    click('closeSide')
    page.reload()
    expect(find('figure img')).to_be_visible()
    click('go','nav')
    find('#search').fill('edge of the shadow')
    expect(find('article')).to_have_count(1)
    find('article').click()
    expect(find('.point')).to_have_count(1)
    expect(find('.location').first).to_be_visible()
    click('closeSide')
    click('clear')
    click('add','header')
    find('dialog textarea').fill('https://example.org/a.png')
    find('dialog .primary').click()
    expect(find('article [data-act=load]').first).to_be_visible()
    click('add','header')
    find('#files').set_input_files(root/'demo'/'8.webp')
    find('dialog .primary').click()
    expect(find('article img').first).to_have_attribute('src', re.compile('^blob:'))
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    context.set_offline(True)
    page.reload()
    expect(find('article img').first).to_have_attribute('src', re.compile('^blob:'))
    context.set_offline(False)
    other = context.new_page()
    other.goto(url)
    other.locator('nav [data-id="demo-book0"]').click()
    other.locator('[data-write="demo-15"]').fill('Live update')
    other.keyboard.press('Enter')
    find('#search').fill('Live update')
    page.wait_for_timeout(400)
    find('#search').blur()
    expect(find('article')).to_have_count(1)
    click('clear')
    click('dock')
    find('[data-id="rail-right"]').click()
    find('[data-peek="demo-0"]').hover()
    expect(find('#peek')).to_be_visible()
    find('[data-peek="demo-book0"]').click()
    page.set_viewport_size({'width':380,'height':690})
    expect(find('.page')).to_be_visible()
    check_layout()
    click('dockMode','#ribbon')
    expect(find('body')).to_have_attribute('data-dock','rail-right')
    find('#ribbon [data-id=full]').click()
    page.set_viewport_size({'width':390,'height':810})
    check_layout()
    page.keyboard.press('Control+Shift+b')
    expect(find('body')).to_have_class(re.compile('.*bare.*'))
    assert not errors, errors
    print('Writing, folding, drag, image annotation, search, direct/local media, no external requests, offline reload, live refresh and screen edges passed.')
    browser.close()
    server.shutdown()
