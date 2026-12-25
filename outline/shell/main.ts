// Outline as an app: the edge of the screen, and what comes out of it. One window is the edge itself. The others are its
// own: it opens them, they run in the same process and share one memory. The windows' requests are answered here, in this
// program; no port is opened, and nothing but what one asks for goes to a network.
import { app, BrowserWindow, clipboard, ClipboardItem, globalShortcut, ipcMain, Menu, nativeImage, protocol, screen, session, shell, type BrowserWindowConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { appendFileSync, existsSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { api } from '../core/api.ts';
import { findHome, Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import type { Area, Box } from '../ui/shell.ts';

const dist = __dirname, MAC = process.platform === 'darwin', WIN = process.platform === 'win32', ORIGIN = 'outline://app';
protocol.registerSchemesAsPrivileged([{ scheme: 'outline', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const settings = new Settings();
app.setName('Outline');
app.setPath('userData', join(settings.dir, 'window'));
// Never a box that stops everything: what went wrong is written down, and the rest goes on.
const log = join(settings.dir, 'outline.log'), note = (what: string, e: unknown): void => { try { if (existsSync(log) && statSync(log).size > 1 << 20) truncateSync(log, 0); appendFileSync(log, `${new Date().toISOString()} ${what} ${e instanceof Error ? e.stack : String(e)}\n`, { mode: 0o600 }); } catch { /* nowhere to write it */ } };
process.on('uncaughtException', (e) => note('stopped', e));
process.on('unhandledRejection', (e) => note('refused', e));

let edge: BrowserWindow | null = null, outline: Outline;
const say = (what: string, v?: unknown, to = edge): void => { if (to && !to.isDestroyed()) to.webContents.send(`said:${what}`, v); };

if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(start);

function start(): void {
  if (MAC) app.dock?.hide();
  outline = new Outline(findHome(settings.now), settings);
  const handle = api(outline, dist);
  protocol.handle('outline', (req) => (new URL(req.url).host === 'app' ? handle(req) : new Response('', { status: 404 })));
  // Our pages need nothing of a browser's: no camera, no place, no messages.
  const may = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((w, what, done) => done(may.has(what) && w.getURL().startsWith(`${ORIGIN}/`)));
  session.defaultSession.setPermissionCheckHandler((_, what, origin) => may.has(what) && origin.startsWith(ORIGIN));
  // What is saved goes where downloads go, without asking where.
  session.defaultSession.on('will-download', (_, item) => item.setSavePath(free(join(app.getPath('downloads'), item.getFilename()))));
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'selectAll' }] }, { role: 'windowMenu' }]) : null);

  edge = new BrowserWindow(looks('edge'));
  dress(edge, 'edge');
  void edge.loadURL(`${ORIGIN}/?as=edge`);
  edge.on('closed', () => app.quit());
  screen.on('display-added', () => say('areas', areas())); screen.on('display-removed', () => say('areas', areas())); screen.on('display-metrics-changed', () => say('areas', areas()));
  for (const [what, keys] of Object.entries(settings.now.keys)) if (keys) { try { if (!globalShortcut.register(keys, () => say('key', what))) note('another app has the keys', keys); } catch (e) { note('no such keys', e); } }
}
app.on('second-instance', () => say('key', 'open'));
app.on('activate', () => say('key', 'open'));
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { globalShortcut.unregisterAll(); outline?.close(); });

// the windows ---------------------------------------------------------------------------------------------------------

const web = { preload: join(dist, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: MAC, backgroundThrottling: false };
/** Each window as the system is to make it. All but the desk stand over other apps, full screen ones too. */
function looks(as: string): BrowserWindowConstructorOptions {
  if (as === 'desk') return { show: false, width: 1280, height: 840, minWidth: 420, minHeight: 320, title: 'Outline', transparent: true, frame: false, ...(MAC ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 13 } } : {}), webPreferences: web };
  const over: BrowserWindowConstructorOptions = { show: false, frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, acceptFirstMouse: true, title: 'Outline', ...(MAC ? { type: 'panel' } : {}), webPreferences: web };
  // The edge and what it shows never take the keyboard from the app one is in.
  return as === 'edge' ? { ...over, width: 30, height: 400, focusable: false } : as === 'peek' ? { ...over, width: 440, height: 600, focusable: false } : { ...over, width: 460, height: 700 };
}
function dress(w: BrowserWindow, as: string): void {
  if (as !== 'desk') {
    w.setAlwaysOnTop(true, 'screen-saver', as === 'edge' ? 2 : as === 'peek' ? 3 : 1);
    if (MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  } else if (MAC) { w.on('show', () => void app.dock?.show()); w.on('hide', () => app.dock?.hide()); }
  if (as === 'peek') w.setIgnoreMouseEvents(true);
  w.on('blur', () => say('blur', null, w)); w.on('focus', () => say('focus', null, w));
  // Closed by the system's own button, a window of ours is only put away.
  if (as !== 'edge') w.on('close', (e) => { if (as === 'desk' && !leaving) { e.preventDefault(); w.hide(); say('blur', 'shut', w); } });
  const page = w.webContents;
  page.on('will-navigate', (e) => e.preventDefault());
  page.on('will-attach-webview', (e) => e.preventDefault());
  page.on('render-process-gone', (_, why) => { note('the window stopped', why.reason); if (as === 'edge' && why.reason !== 'clean-exit') { app.relaunch(); app.exit(1); } });
  // Only the edge opens windows, and only these.
  page.setWindowOpenHandler(({ url }) => {
    const to = new URL(url), kind = to.searchParams.get('as') ?? '';
    if (as === 'edge' && url.startsWith(`${ORIGIN}/?`) && ['peek', 'sheet', 'desk', 'card'].includes(kind)) return { action: 'allow', overrideBrowserWindowOptions: looks(kind) };
    if (/^(https?|mailto):$/.test(to.protocol)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  page.on('did-create-window', (made, { url }) => dress(made, new URL(url).searchParams.get('as') ?? ''));
}
let leaving = false;
app.on('before-quit', () => { leaving = true; });

const areas = (): Area[] => { const main = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((d) => ({ id: d.id, main: d.id === main, x: d.workArea.x, y: d.workArea.y, w: d.workArea.width, h: d.workArea.height })); };
/** A name nothing has yet. */
const free = (at: string): string => { const end = extname(at), stem = at.slice(0, at.length - end.length); let to = at; for (let n = 2; existsSync(to); n++) to = `${stem} ${n}${end}`; return to; };

// what a window asks --------------------------------------------------------------------------------------------------

type From = IpcMainEvent | IpcMainInvokeEvent;
/** The window that asks, when it is one of ours: nothing else is heard. */
const own = (e: From): BrowserWindow | null => (e.senderFrame?.origin === ORIGIN && e.senderFrame.parent === null ? BrowserWindow.fromWebContents(e.sender) : null);
const hear = (what: string, does: (w: BrowserWindow, ...v: never[]) => void): void => { ipcMain.on(what, (e, ...v) => { const w = own(e); if (w && !w.isDestroyed()) does(w, ...v as never[]); }); };
const answer = (what: string, does: (w: BrowserWindow, ...v: never[]) => unknown): void => { ipcMain.handle(what, (e, ...v) => { const w = own(e); if (!w) throw new Error('not one of ours'); return does(w, ...v as never[]); }); };
const fileOf = (id: unknown): string | null => { const t = typeof id === 'string' ? outline.store.things.get(id) : undefined; return t?.file ? outline.taker.path(t) : null; };

hear('show', (w, keys?: boolean) => { if (keys === false) w.showInactive(); else { w.show(); w.focus(); } });
hear('hide', (w) => w.hide());
hear('shut', (w) => { if (w !== edge) w.destroy(); });
hear('place', (w, at: Partial<Box>) => {
  const b = w.getBounds(), n = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : or);
  w.setBounds({ x: n(at?.x, b.x), y: n(at?.y, b.y), width: Math.max(8, n(at?.w, b.width)), height: Math.max(8, n(at?.h, b.height)) });
});
/** Where a window is there for the pointer: elsewhere in it, what is beneath gets the press. Not on a Mac. */
hear('shape', (w, parts: Box[]) => { if (!MAC && Array.isArray(parts)) w.setShape(parts.slice(0, 200).map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), width: Math.ceil(p.w), height: Math.ceil(p.h) }))); });
const back = new Map<BrowserWindow, NodeJS.Timeout>();
hear('through', (w, on: boolean) => {
  clearInterval(back.get(w)); back.delete(w);
  w.setIgnoreMouseEvents(!!on, on && (MAC || WIN) ? { forward: true } : undefined);
  // Where a window that is pressed through hears nothing of the pointer, it is there again once the pointer has left it.
  if (on && !MAC && !WIN) back.set(w, setInterval(() => { const p = screen.getCursorScreenPoint(), b = w.isDestroyed() ? null : w.getBounds(); if (b && p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height) return; clearInterval(back.get(w)); back.delete(w); if (b) w.setIgnoreMouseEvents(false); }, 150));
});
answer('areas', () => areas());
answer('pointer', () => screen.getCursorScreenPoint());
answer('menu', (w, items: { name: string; on?: boolean; is: string }[]) => new Promise<string>((done) => {
  let chose = '';
  Menu.buildFromTemplate(items.map((i) => (i.name === '-' ? { type: 'separator' as const } : { label: String(i.name), ...(i.on === undefined ? {} : { type: 'checkbox' as const, checked: i.on }), click: () => { chose = i.is; } }))).popup({ window: w, callback: () => setTimeout(() => done(chose), 0) });
}));
hear('open', (_, url: string) => { if (/^(https?|mailto):/i.test(String(url))) void shell.openExternal(String(url)); });
hear('reveal', (_, id: string) => { const file = fileOf(id); if (file) shell.showItemInFolder(file); });
/** Into another app, as the file it is. */
hear('drag', (w, ids: string[]) => { const files = (Array.isArray(ids) ? ids : []).flatMap((id) => fileOf(id) ?? []); if (files.length) void small(files[0]).then((icon) => w.webContents.startDrag({ file: files[0], files, icon })); });
const small = async (file: string): Promise<Electron.NativeImage> => { try { const i = MAC || WIN ? await nativeImage.createThumbnailFromPath(file, { width: 96, height: 96 }) : nativeImage.createFromPath(file).resize({ width: 96 }); if (!i.isEmpty()) return i; } catch { /* no picture of it */ } return app.getFileIcon(file); };
answer('starts', (_, on?: boolean) => {
  const how = WIN ? { path: process.execPath, args: [resolve(dist, '..')] } : undefined;
  if (typeof on === 'boolean') app.setLoginItemSettings({ openAtLogin: on, ...how });
  return app.getLoginItemSettings(how).openAtLogin;
});
hear('quit', () => app.quit());
answer('pdf', async (_, path: string, name: string) => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  try {
    await w.loadURL(new URL(String(path), ORIGIN).href);
    const file = free(join(app.getPath('downloads'), basename(String(name)).replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Outline.pdf'));
    writeFileSync(file, await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true, generateDocumentOutline: true }));
    return file;
  } finally { w.destroy(); }
});

// the clipboard -------------------------------------------------------------------------------------------------------

const raw = (what: string): string => `electron application/osclipboard;format="${what}"`;
hear('copy', (_, c: { html: string; text: string; rtf: string }) => void clipboard.write([new ClipboardItem({ 'text/html': String(c.html), 'text/plain': String(c.text), ...(c.rtf ? { 'text/rtf': String(c.rtf) } : {}) })]).catch((e) => note('could not copy', e)));
answer('copied', async () => {
  const item = (await clipboard.read())[0], blob = async (what: string): Promise<Blob | null> => { try { const b = item?.types.includes(what) ? await item.getType(what) : null; return b instanceof Blob ? b : null; } catch { return null; } }, read = async (what: string): Promise<string> => (await blob(what))?.text() ?? '';
  const files = await copiedFiles(blob), pic = files.length ? null : await blob('image/png');
  return { html: await read('text/html'), rtf: await read('text/rtf'), text: await read('text/plain'), url: await source(blob), image: pic ? `data:image/png;base64,${Buffer.from(await pic.arrayBuffer()).toString('base64')}` : '', files };
});
answer('copiedFrom', async () => {
  const item = (await clipboard.read())[0], url = await source(async (what) => { try { const b = item?.types.includes(what) ? await item.getType(what) : null; return b instanceof Blob ? b : null; } catch { return null; } });
  return url ? { url, title: '' } : null;
});
type Read = (what: string) => Promise<Blob | null>;
/** The page something was copied from, as Chromium's browsers leave it beside what was copied. */
async function source(blob: Read): Promise<string> {
  const own = await blob(raw(MAC ? 'org.chromium.source-url' : WIN ? 'Chromium internal source URL' : 'chromium/x-internal-source-url'));
  let url = own ? Buffer.from(await own.arrayBuffer()).toString('utf8').replace(/\0+$/, '') : '';
  if (!url && WIN) { const html = await blob(raw('HTML Format')); url = html ? /^SourceURL:(\S+)/m.exec(await html.text())?.[1] ?? '' : ''; }
  return /^https?:\/\//.test(url) ? url : '';
}
/** Files copied in the system's own folders. */
async function copiedFiles(blob: Read): Promise<string[]> {
  const read = async (what: string, as: BufferEncoding = 'utf8'): Promise<string> => { const b = await blob(raw(what)); return b ? Buffer.from(await b.arrayBuffer()).toString(as) : ''; };
  if (MAC) return [...(await read('NSFilenamesPboardType')).matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  if (WIN) return (await read('FileNameW', 'utf16le')).split('\0').filter(Boolean).slice(0, 1);
  return (await read('x-special/gnome-copied-files')).split('\n').slice(1).filter((l) => l.startsWith('file://')).map((l) => decodeURIComponent(new URL(l).pathname));
}
