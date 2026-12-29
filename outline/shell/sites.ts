// Pages of the web, beside what one writes. Each is shown in a view of its own, laid over the room it has in our window:
// another process, with nothing of ours in it and no way to ask us for anything. When one takes something, it is asked what
// is selected in it; nothing is put into the page. It may use nothing of this computer, and what it opens opens in its place.
import { app, Menu, session, shell, WebContentsView, type BrowserWindow, type MenuItemConstructorOptions, type Session, type WebContents } from 'electron';
import { mkdirSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isInner } from '../core/get.ts';
import type { Box, SiteSaid, Taken } from '../ui/shell.ts';

const MAC = process.platform === 'darwin', web = (u: string): boolean => /^https?:\/\//i.test(u);
/** An address inside the house: a page from outside may not reach one through this window. */
const inner = (u: string): boolean => { try { const h = new URL(u).hostname.replace(/^\[|\]$/g, ''); return /^[\d.]+$|:/.test(h) ? isInner(h) : /^localhost$|\.(localhost|local|internal|home\.arpa)$/i.test(h) || !h.includes('.'); } catch { return true; } };
/** Where a page is, without the words that were marked in it when it was opened. */
const urlOf = (page: WebContents): string => page.getURL().replace(/#?:~:.*$/, '');
/** Kept by us as what they are; any other file goes where downloads go. */
const OURS = /\.(pdf|png|jpe?g|gif|webp|avif|heic|mp4|m4v|mov|webm|mp3|m4a|wav|flac|ogg|opus|aiff?|md|markdown|txt|rtf)$/i;

interface Site { name: string; w: BrowserWindow; view: WebContentsView; picked: boolean; failed: string; /** What it was sent to by us. */ sent: string; /** The pointer went down in it, and nothing was heard since. */ down: number; /** When something was last pressed in it, and when it last went elsewhere. */ acted: number; went: number; soon?: NodeJS.Timeout }

// What is selected, with what it stands in when that says what it is, and with addresses that lead there from anywhere. Run
// apart from the page's own programs, which know nothing of it.
const WORDS = `(() => {
  const s = getSelection(), text = s ? String(s) : '';
  if (!s || s.isCollapsed || !text.trim()) return null;
  // Over several words, the first and the last are taken whole.
  const inert = document.implementation.createHTMLDocument(''), box = inert.createElement('div'), letter = /[\\p{L}\\p{N}]/u, more = ['', ''];
  for (let i = 0; i < s.rangeCount; i++) {
    const r = s.getRangeAt(i).cloneRange(), a = r.startContainer, b = r.endContainer;
    if (/\\s/.test(text.trim())) {
      let n = r.startOffset, m = r.endOffset;
      if (a.nodeType === 3 && letter.test(a.data[n] || '')) while (n > 0 && letter.test(a.data[n - 1])) n--;
      if (b.nodeType === 3 && m > 0 && letter.test(b.data[m - 1])) while (m < b.length && letter.test(b.data[m])) m++;
      if (a.nodeType === 3 && !i) more[0] = a.data.slice(n, r.startOffset);
      if (b.nodeType === 3 && i === s.rangeCount - 1) more[1] = b.data.slice(r.endOffset, m);
      r.setStart(a, n); r.setEnd(b, m);
    }
    const on = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    let part = inert.importNode(r.cloneContents(), true);
    for (const e of [on?.closest('code'), on?.closest('pre'), on?.closest('ul,ol'), on?.closest('table')]) if (e && !(e.matches('ul,ol') && !part.querySelector?.('li')) && !(e.matches('table') && !part.querySelector?.('tr'))) { const c = inert.importNode(e, false); c.append(part); part = c; }
    box.append(part);
  }
  box.querySelectorAll('script,style,noscript,template,iframe').forEach((e) => e.remove());
  const full = (u) => { try { return new URL(u, document.baseURI).href; } catch { return ''; } };
  for (const a of box.querySelectorAll('a[href]')) a.setAttribute('href', full(a.getAttribute('href')));
  for (const m of box.querySelectorAll('img')) { m.setAttribute('src', full(m.getAttribute('src') || m.getAttribute('data-src') || '')); m.removeAttribute('srcset'); }
  return { text: more[0] + text + more[1], html: box.innerHTML.slice(0, 4e6) };
})()`;
const PAGE = "'<!doctype html>' + document.documentElement.outerHTML.slice(0, 12e6)", WORLD = 2010;

export class Sites {
  private all = new Map<string, Site>();
  private own?: Session;
  private say: (w: BrowserWindow, v: object) => void; private dir: string; private free: (at: string) => string;
  constructor(say: (w: BrowserWindow, v: object) => void, dir: string, free: (at: string) => string) { this.say = say; this.dir = dir; this.free = free; rmSync(dir, { recursive: true, force: true }); }

  /** Where one stays known to the sites one has said one's name to, apart from ours. */
  private get session(): Session {
    if (this.own) return this.own;
    const s = this.own = session.fromPartition('persist:web'), may = (what: string): boolean => what === 'clipboard-sanitized-write';
    // It says what every Chrome says, and nothing of us.
    s.setUserAgent(app.userAgentFallback.replace(/ (Electron|Outline)\/\S+/gi, ''));
    s.setPermissionRequestHandler((_, what, done) => done(may(what)));
    s.setPermissionCheckHandler((_, what) => may(what));
    s.setDevicePermissionHandler(() => false);
    s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, done) => done({ cancel: d.resourceType !== 'mainFrame' && inner(d.url) && !inner(d.webContents?.getURL() ?? '') }));
    // A PDF is not for the browser to show: it comes to us, to be read here and written between.
    s.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'], types: ['mainFrame'] }, (d, done) => {
      const said = Object.entries(d.responseHeaders ?? {}), pdf = said.some(([k, v]) => /^content-type$/i.test(k) && /application\/(x-)?pdf/i.test(String(v)));
      done(pdf ? { responseHeaders: { ...Object.fromEntries(said.filter(([k]) => !/^content-disposition$/i.test(k))), 'content-disposition': ['attachment'] } } : {});
    });
    s.on('will-download', (e, item, page) => {
      const site = this.by(page), file = basename(item.getFilename()), url = item.getURL(), ours = OURS.test(file) || /^(image|video|audio)\/|pdf/.test(item.getMimeType());
      if (!site || !(item.hasUserGesture() || item.getURLChain()[0] === site.sent)) { e.preventDefault(); return; }
      const own = join(this.dir, String(Date.now()));
      if (ours) mkdirSync(own, { recursive: true, mode: 0o700 });
      const path = ours ? join(own, file) : this.free(join(app.getPath('downloads'), file));
      item.setSavePath(path);
      item.once('done', (_, how) => { if (how === 'completed') this.does(site, 'file', { path: ours ? path : '', url, words: file }); });
      this.tell(site);
    });
    return s;
  }
  private by(page: WebContents): Site | undefined { return [...this.all.values()].find((s) => s.view.webContents === page); }
  private of(w: BrowserWindow, name: string): Site | undefined { const s = this.all.get(name); return s?.w === w ? s : undefined; }

  open(w: BrowserWindow, name: string, url: string): void {
    if (this.all.has(name) || !web(url) || this.all.size > 12) return;
    const view = new WebContentsView({ webPreferences: { session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, navigateOnDragDrop: false, disableDialogs: true, autoplayPolicy: 'user-gesture-required', spellcheck: MAC } }), page = view.webContents;
    const site: Site = { name, w, view, picked: false, failed: '', sent: url, down: 0, acted: 0, went: 0 };
    this.all.set(name, site);
    view.setVisible(false);
    view.setBackgroundColor('#ffffff');
    w.contentView.addChildView(view);
    page.setWebRTCIPHandlingPolicy('default_public_interface_only');

    // Only the web, and in its own place. What it opens in another window opens here; held with a key, beside. It may do that
    // once for each press, and not when the same press went somewhere already.
    const only = (e: { url: string; preventDefault(): void }): void => { if (web(e.url)) return; e.preventDefault(); if (/^mailto:/i.test(e.url)) void shell.openExternal(e.url); };
    page.on('will-navigate', only); page.on('will-redirect', only);
    page.on('will-attach-webview', (e) => e.preventDefault());
    page.setWindowOpenHandler(({ url: to, disposition }) => {
      const pressed = site.acted;
      if (web(to) && Date.now() - pressed < 2500) {
        site.acted = 0;
        if (disposition === 'background-tab') this.does(site, 'beside', { url: to }); else setTimeout(() => { if (site.went < pressed && !page.isDestroyed()) void page.loadURL(to).catch(() => {}); }, 60);
      }
      return { action: 'deny' };
    });
    page.on('will-prevent-unload', (e) => e.preventDefault());
    page.on('select-client-certificate', (e, _, __, done) => { e.preventDefault(); (done as () => void)(); });
    page.on('select-bluetooth-device', (e, _, done) => { e.preventDefault(); done(''); });

    const tell = (): void => this.tell(site);
    page.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) { site.went = Date.now(); site.failed = ''; site.picked = false; tell(); } });
    page.on('did-fail-load', (_, code, why, __, main) => { if (main && code !== -3) { site.failed = why || String(code); tell(); } });
    page.on('render-process-gone', () => { site.failed = 'it stopped'; tell(); });
    for (const k of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated'] as const) page.on(k as 'did-start-loading', tell);

    page.on('input-event', (_, e) => {
      if (/^(mouseDown|rawKeyDown|keyDown|touchEnd|gestureTap)$/.test(e.type)) site.acted = Date.now();
      if (e.type === 'mouseDown') { site.down = Date.now(); this.does(site, 'now'); }
      if (e.type === 'mouseUp') site.down = 0;
      if (e.type === 'mouseUp' || e.type === 'keyUp') setTimeout(() => void this.words(site).then((got) => { if (site.picked !== !!got) { site.picked = !!got; tell(); } }), 30);
    });
    page.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && this.key(site, i)) e.preventDefault(); });
    page.on('context-menu', (_, at) => this.menu(site, at));
    // Put away with its window, it is not heard.
    const quiet = (): void => { if (!page.isDestroyed()) page.setAudioMuted(!w.isVisible()); };
    w.on('hide', quiet); w.on('show', quiet);
    page.once('destroyed', () => { this.all.delete(name); w.off('hide', quiet); w.off('show', quiet); });
    w.once('closed', () => this.shut(w, name));
    void page.loadURL(url).catch(() => {});
  }
  /** Where it stands in its window; nowhere, and it goes on unseen. */
  stand(w: BrowserWindow, name: string, at: Box | null): void {
    const site = this.of(w, name), view = site?.view, n = (v: number): number => (Number.isFinite(v) ? Math.round(v) : 0);
    if (at) view?.setBounds({ x: n(at.x), y: n(at.y), width: Math.max(1, n(at.w)), height: Math.max(1, n(at.h)) });
    view?.setVisible(!!at);
  }
  go(w: BrowserWindow, name: string, to: string): void {
    const site = this.of(w, name), page = site?.view.webContents;
    if (!site || !page) return;
    const { navigationHistory: past } = page, size = (by: number): void => { page.setZoomLevel(by ? Math.max(-4, Math.min(6, page.getZoomLevel() + by)) : 0); };
    if (web(to)) { site.sent = to; void page.loadURL(to).catch(() => {}); return; }
    ({ back: () => past.canGoBack() && past.goBack(), on: () => past.canGoForward() && past.goForward(), again: () => page.reload(), stop: () => page.stop(), rest: () => page.setAudioMuted(true), wake: () => page.setAudioMuted(false), larger: () => size(.5), smaller: () => size(-.5), whole: () => size(0), look: () => page.focus(), leave: () => this.keys(w) } as Record<string, () => void>)[to]?.();
  }
  /** The keys go back to our own page. On a Mac that puts the app in front, and would take one to the desktop of a window left on another: there, only in the window one is in. */
  private keys(w: BrowserWindow): void { if (!MAC || w.isFocused()) w.webContents.focus(); }
  shut(w: BrowserWindow, name: string): void {
    const site = this.all.get(name);
    if (!site || site.w !== w) return;
    this.all.delete(name);
    if (!w.isDestroyed()) { w.contentView.removeChildView(site.view); this.keys(w); }
    if (!site.view.webContents.isDestroyed()) site.view.webContents.close();
  }

  // taking from it --------------------------------------------------------------------------------------------------------

  private async words(site: Site): Promise<{ text: string; html: string } | null> {
    const page = site.view.webContents, ok = (v: unknown): v is { text: string; html: string } => typeof (v as { text?: unknown } | null)?.text === 'string' && typeof (v as { html?: unknown }).html === 'string';
    if (page.isDestroyed()) return null;
    try {
      const got: unknown = await page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: WORDS }]);
      if (ok(got)) return got;
      // A page within the page, as what is said under an article often is.
      const within = page.focusedFrame, had: unknown = within && within !== page.mainFrame ? await within.executeJavaScript(WORDS) : null;
      return ok(had) ? had : null;
    } catch { return null; }
  }
  /** The words selected in it; or all of it, as it stands there now, with a picture of it. */
  async take(w: BrowserWindow, name: string, all = false): Promise<Taken | null> {
    const site = this.of(w, name), page = site?.view.webContents;
    if (!site || !page) return null;
    const from = { url: urlOf(page), title: page.getTitle() }, got = all ? null : await this.words(site);
    if (!all) return got && { ...from, ...got };
    try { return { ...from, text: '', html: String(await page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: PAGE }])), face: await this.still(w, name) }; } catch { return { ...from, text: '', html: '' }; }
  }
  /** As it looks now. */
  async still(w: BrowserWindow, name: string): Promise<string> {
    const pic = await this.of(w, name)?.view.webContents.capturePage().catch(() => null);
    return pic && !pic.isEmpty() ? `data:image/jpeg;base64,${pic.toJPEG(88).toString('base64')}` : '';
  }
  /** The page something is being dragged out of, over ours. */
  pulled(w: BrowserWindow): { url: string; title: string } | null {
    const s = [...this.all.values()].filter((x) => x.w === w && x.down && Date.now() - x.down < 60_000).sort((a, b) => b.down - a.down)[0];
    if (!s) return null;
    s.down = 0;
    return { url: urlOf(s.view.webContents), title: s.view.webContents.getTitle() };
  }

  private key(site: Site, i: Electron.Input): boolean {
    const c = MAC ? i.meta : i.control, k = i.key.toLowerCase(), go = (to: string): true => { this.go(site.w, site.name, to); return true; }, say = (what: string, more: object = {}): true => { this.does(site, what, more); return true; };
    if (!MAC && i.alt && (k === 'arrowleft' || k === 'arrowright')) return go(k === 'arrowleft' ? 'back' : 'on');
    if (k === 'f5') return go('again');
    if (!c || i.alt) return false;
    if (k === '[') return go('back');
    if (k === ']') return go('on');
    if (k === 'r') return go('again');
    if (/^[=+\-_0]$/.test(k)) return go(k === '0' ? 'whole' : /[-_]/.test(k) ? 'smaller' : 'larger');
    if (k === 'enter') return say('take');
    if (k === 'l') { void this.words(site).then((got) => this.does(site, 'up', { words: got?.text ?? '' })); return true; }
    return /^[wknt\\]$/.test(k) ? say('key', { key: k }) : false;
  }
  private menu(site: Site, at: Electron.ContextMenuParams): void {
    const page = site.view.webContents, items: MenuItemConstructorOptions[] = [], add = (label: string, what: string, more: object = {}, accelerator?: string): void => { items.push({ label, accelerator, registerAccelerator: false, click: () => this.does(site, what, more) }); }, line = (): void => { if (items.length && items.at(-1)!.type !== 'separator') items.push({ type: 'separator' }); };
    const words = at.selectionText.trim(), src = web(at.srcURL) || at.srcURL.startsWith('data:image/') ? at.srcURL : '';
    if (words && !at.isEditable) { add('Put these words on my page', 'take', {}, 'CmdOrCtrl+Enter'); add('Look them up', 'up', { words }, 'CmdOrCtrl+L'); items.push({ role: 'copy' }); line(); }
    if (src && at.mediaType === 'image') add('Put this picture on my page', 'thing', { url: src, kind: 'picture' });
    if (web(at.srcURL) && at.mediaType === 'video') add('Put this film on my page', 'thing', { url: at.srcURL, kind: 'film' });
    if (web(at.linkURL)) { add('Put this link on my page', 'thing', { url: at.linkURL }); add('Open it beside', 'beside', { url: at.linkURL }); items.push({ label: 'Open it in my browser', click: () => void shell.openExternal(at.linkURL) }); }
    if (at.isEditable) { line(); items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }); }
    if (!items.length) { add('Put this page on mine', 'page'); add('Read it here', 'read'); items.push({ label: 'Open it in my browser', click: () => void shell.openExternal(page.getURL()) }, { type: 'separator' }, { label: 'Load it again', click: () => page.reload() }); }
    if (items.at(-1)!.type === 'separator') items.pop();
    Menu.buildFromTemplate(items).popup({ window: site.w });
  }

  private does(site: Site, does: string, more: object = {}): void { if (!site.w.isDestroyed()) this.say(site.w, { name: site.name, does, ...more }); }
  private tell(site: Site): void {
    clearTimeout(site.soon);
    site.soon = setTimeout(() => {
      const page = site.view.webContents;
      if (page.isDestroyed() || site.w.isDestroyed()) return;
      const past = page.navigationHistory, said: SiteSaid = { name: site.name, url: urlOf(page) || site.sent, title: page.getTitle(), back: past.canGoBack(), on: past.canGoForward(), busy: page.isLoadingMainFrame(), failed: site.failed, picked: site.picked };
      this.say(site.w, said);
    }, 16);
  }
}
