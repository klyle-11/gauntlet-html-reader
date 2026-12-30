// Outline as an app: the edge of the screen, and what comes out of it. One window is the edge itself. The others are its
// own: it opens them, they run in the same process and share one memory. The windows' requests are answered here, in this
// program; no port is opened, and nothing but what one asks for goes to a network.
import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, protocol, screen, session, shell, Tray, type BrowserWindowConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { connect } from '../core/answers.ts';
import { api, tellWindows } from '../core/api.ts';
import { extensions } from '../core/browsers.ts';
import { findHome, findHub, Settings } from '../core/home.ts';
import { Outline } from '../core/outline.ts';
import { where } from '../core/where.ts';
import type { Area, Box, Choice } from '../ui/shell.ts';
import { inBar, onPaper } from './sign.ts';
import { Sites } from './sites.ts';

const dist = __dirname, MAC = process.platform === 'darwin', WIN = process.platform === 'win32', ORIGIN = 'outline://app';
protocol.registerSchemesAsPrivileged([{ scheme: 'outline', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
// Only there can a window be put at the side of the screen and stand over others.
if (!MAC && !WIN && !app.commandLine.hasSwitch('ozone-platform')) app.commandLine.appendSwitch('ozone-platform', 'x11');

// A Mac checks spelling by itself. Elsewhere Electron fetches a dictionary from Google as soon as it is started, also when
// that is turned off: it does not when there is no language to check.
if (!MAC) app.on('session-created', (s) => s.setSpellCheckerLanguages([]));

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

/** How another app starts it: as it was started now. On a Mac the system does that. Started by a program itself, it would count as a part of it, and the system would ask whether that one may see one's files. */
function startedBy(): string[] {
  const exe = process.env.APPIMAGE ?? process.execPath, own = app.isPackaged ? [] : [app.getAppPath()], bundle = process.platform === 'darwin' && !process.env.OUTLINE_HOME && !process.env.OUTLINE_OWN && !process.env.WIRE_DIR ? /^(.+?\.app)\/Contents\/MacOS\//.exec(exe)?.[1] : undefined;
  return bundle ? ['/usr/bin/open', '-n', '-a', bundle, ...(own.length ? ['--args', ...own] : [])] : [exe, ...own];
}
function start(): void {
  if (MAC) app.dock?.hide();
  const home = findHome(settings.now);
  outline = new Outline(home, settings, '', false, findHub(settings.now, home)).follow();
  // Windows has no program for photographs from a phone, but shows them in its folders, and lends that.
  outline.taker.redraw = async (from, to) => { const i = await nativeImage.createThumbnailFromPath(from, { width: 2560, height: 2560 }); if (!i.isEmpty()) writeFileSync(to, i.toJPEG(82)); return !i.isEmpty(); };
  // Kept in another folder from now on, it is started again there.
  // Another app that has something for it while it is closed starts it as it was started now.
  const handle = api(outline, dist, [where(outline, () => { app.relaunch(); app.quit(); }), connect(outline, startedBy()), extensions(outline, join(app.getAppPath(), 'start.mjs'))]);
  outline.store.onTrouble = (why) => { if (why) note('not written', why); tellWindows(outline, { trouble: why }); };
  protocol.handle('outline', (req) => (new URL(req.url).host === 'app' ? handle(req) : new Response('', { status: 404 })));
  // Our pages need nothing of a browser's: no camera, no place, no messages.
  const may = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((w, what, done) => done(may.has(what) && w.getURL().startsWith(`${ORIGIN}/`)));
  session.defaultSession.setPermissionCheckHandler((_, what, origin) => may.has(what) && origin.startsWith(ORIGIN));
  // What is saved goes where downloads go, without asking where.
  session.defaultSession.on('will-download', (_, item) => item.setSavePath(free(join(app.getPath('downloads'), item.getFilename()))));
  // No “Close” in the Window menu: ⌘W is the page's, and closes the tab in front (the last one puts the window away).
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'selectAll' }] }, { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] }]) : null);

  if (MAC && !app.isPackaged) app.dock?.setIcon(pictured(128, [1, 2, 4], onPaper));
  edge = new BrowserWindow(looks('edge'));
  dress(edge, 'edge');
  void edge.loadURL(`${ORIGIN}/?as=edge`);
  edge.on('closed', () => app.quit());
  if (MAC) passing = setInterval(passes, 90);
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
  if (as === 'desk') return { show: false, width: 1280, height: 840, minWidth: 420, minHeight: 320, title: 'Outline', ...(MAC ? {} : { icon: pictured(64, [1, 2, 4], onPaper) }), transparent: true, frame: false, ...(MAC ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 13 } } : {}), webPreferences: web };
  const over: BrowserWindowConstructorOptions = { show: false, frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, acceptFirstMouse: true, title: 'Outline', ...(MAC ? { type: 'panel' } : {}), webPreferences: web };
  // The edge and what it shows never take the keyboard from the app one is in.
  return as === 'edge' ? { ...over, width: 30, height: 400, focusable: false } : as === 'peek' ? { ...over, width: 440, height: 600, focusable: false } : { ...over, width: 460, height: 700, ...(as === 'snip' ? { enableLargerThanScreen: true } : {}) };
}
function dress(w: BrowserWindow, as: string): void {
  if (as !== 'desk') {
    w.setAlwaysOnTop(true, 'screen-saver', as === 'snip' ? 4 : as === 'peek' ? 3 : as === 'edge' ? 2 : 1);
    if (MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  } else if (MAC) {
    // Its sign is in the Dock while the large window is in sight. Shown once more while it is there, it would put the app in
    // front again; and for a second after it is shown the system passes over that it is to go, so that is said once more.
    let seen = false, late: NodeJS.Timeout | undefined;
    w.on('show', () => { seen = true; clearTimeout(late); if (!app.dock?.isVisible()) void app.dock?.show(); });
    w.on('hide', () => { seen = false; clearTimeout(late); app.dock?.hide(); late = setTimeout(() => { if (!seen && !w.isDestroyed()) app.dock?.hide(); }, 1100); });
  }
  if (as === 'peek') { w.setIgnoreMouseEvents(true); passed.set(w, { held: true, beside: false }); }
  w.on('blur', () => say('blur', null, w)); w.on('focus', () => say('focus', null, w));
  // A page of ours goes on in a window that is put away, and does not know that it is.
  for (const [what, seen] of [['show', true], ['restore', true], ['hide', false], ['minimize', false]] as const) w.on(what as 'show', () => say('seen', seen, w));
  // Closed by the system's own button, a window of ours is only put away.
  if (as !== 'edge') w.on('close', (e) => { if (as === 'desk' && !leaving) { e.preventDefault(); w.hide(); say('blur', 'shut', w); } });
  const page = w.webContents;
  // Once it shows its page it goes nowhere else.
  page.on('will-navigate', (e) => { if (page.getURL() || !e.url.startsWith(`${ORIGIN}/?as=`)) e.preventDefault(); });
  page.on('will-attach-webview', (e) => e.preventDefault());
  page.on('render-process-gone', (_, why) => { note('the window stopped', why.reason); if (as === 'edge' && why.reason !== 'clean-exit') { app.relaunch(); app.exit(1); } });
  // Only the edge opens windows, and only these.
  page.setWindowOpenHandler(({ url }) => {
    const to = new URL(url), kind = to.searchParams.get('as') ?? '';
    if (as === 'edge' && url.startsWith(`${ORIGIN}/?`) && ['peek', 'sheet', 'desk', 'card', 'snip'].includes(kind)) return { action: 'allow', overrideBrowserWindowOptions: looks(kind) };
    if (/^(https?|mailto):$/.test(to.protocol)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  page.on('did-create-window', (made, { url }) => dress(made, new URL(url).searchParams.get('as') ?? ''));
}
let leaving = false;
app.on('before-quit', () => { leaving = true; });

const areas = (): Area[] => { const main = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((d) => ({ id: d.id, main: d.id === main, x: d.workArea.x, y: d.workArea.y, w: d.workArea.width, h: d.workArea.height, all: { x: d.bounds.x, y: d.bounds.y, w: d.bounds.width, h: d.bounds.height } })); };
/** A name nothing has yet. */
const free = (at: string): string => { const end = extname(at), stem = at.slice(0, at.length - end.length); let to = at; for (let n = 2; existsSync(to); n++) to = `${stem} ${n}${end}`; return to; };

// what a window asks --------------------------------------------------------------------------------------------------

type From = IpcMainEvent | IpcMainInvokeEvent;
/** The window that asks, when it is one of ours: nothing else is heard. */
const own = (e: From): BrowserWindow | null => (e.senderFrame?.origin === ORIGIN && e.senderFrame.parent === null ? BrowserWindow.fromWebContents(e.sender) : null);
const hear = (what: string, does: (w: BrowserWindow, ...v: never[]) => void): void => { ipcMain.on(what, (e, ...v) => { const w = own(e); if (w && !w.isDestroyed()) does(w, ...v as never[]); }); };
const answer = (what: string, does: (w: BrowserWindow, ...v: never[]) => unknown): void => { ipcMain.handle(what, (e, ...v) => { const w = own(e); if (!w) throw new Error('not one of ours'); return does(w, ...v as never[]); }); };
const fileOf = (id: unknown): string | null => { const t = typeof id === 'string' ? outline.store.things.get(id) : undefined; return t?.file ? outline.taker.path(t) : null; };

/**
 * Shown again, a window left on another desktop of a Mac would take one there. It comes to the desktop one is on instead:
 * the windows that stand over other apps are on every desktop (dress); the large one is, for the moment it is shown in, and
 * stays where that was. Electron cannot ask for a window that moves to the desktop in front.
 */
const coming = new Map<BrowserWindow, NodeJS.Timeout>();
function comes(w: BrowserWindow): void {
  if (!MAC || w.isFullScreen() || (w.isVisibleOnAllWorkspaces() && !coming.has(w))) return;
  clearTimeout(coming.get(w));
  w.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
  // Not at once: its sign in the Dock (dress) puts the app in front a second time, a moment after the window is shown.
  coming.set(w, setTimeout(() => { coming.delete(w); if (!w.isDestroyed()) w.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true }); }, 700));
}
hear('show', (w, keys?: boolean) => { comes(w); if (keys === false) w.showInactive(); else { w.show(); w.focus(); } if (w !== edge) w.moveTop(); });
hear('hide', (w) => w.hide());
hear('shut', (w) => { if (w !== edge) w.destroy(); });
hear('place', (w, at: Partial<Box>) => {
  const b = w.getBounds(), n = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : or);
  w.setBounds({ x: n(at?.x, b.x), y: n(at?.y, b.y), width: Math.max(8, n(at?.w, b.width)), height: Math.max(8, n(at?.h, b.height)) });
});
/** Pressed through: because ⌘ is held over it, or because the pointer is on none of its parts. */
const passed = new Map<BrowserWindow, { held: boolean; beside: boolean }>();
function pass(w: BrowserWindow, now: { held?: boolean; beside?: boolean }): void {
  const was = passed.get(w) ?? { held: false, beside: false }, is = { ...was, ...now }, on = is.held || is.beside;
  passed.set(w, is);
  if (on !== (was.held || was.beside)) w.setIgnoreMouseEvents(on, on && (MAC || WIN) ? { forward: true } : undefined);
}
/**
 * Where a window is there for the pointer: elsewhere in it, what is beneath gets the press. A Mac knows no such parts: there,
 * for as long as the window is seen, it is asked where the pointer is, also while something is dragged from another app. The
 * edge does without: between its names there is next to nothing.
 */
const parted = new Map<BrowserWindow, { parts: Box[]; timer: NodeJS.Timeout }>();
/** The parts of a window as it last gave them, on every system: where the pointer is on it, and where it is only beside it. */
const shaped = new WeakMap<BrowserWindow, Box[]>();
const onIt = (w: BrowserWindow): boolean => {
  const p = screen.getCursorScreenPoint(), b = w.getBounds(), x = p.x - b.x, y = p.y - b.y, parts = shaped.get(w);
  return x >= 0 && y >= 0 && x < b.width && y < b.height && (!parts || parts.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h));
};
hear('shape', (w, given: Box[]) => {
  if (!Array.isArray(given)) return;
  const parts = given.slice(0, 200);
  shaped.set(w, parts);
  if (!MAC) { w.setShape(parts.map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), width: Math.ceil(p.w), height: Math.ceil(p.h) }))); return; }
  if (w === edge) return;
  const had = parted.get(w);
  if (had) { had.parts = parts; return; }
  const look = (): void => {
    const now = parted.get(w)!;
    if (w.isDestroyed() || !w.isVisible()) { clearInterval(now.timer); parted.delete(w); if (!w.isDestroyed()) pass(w, { beside: false }); return; }
    const p = screen.getCursorScreenPoint(), b = w.getBounds(), x = p.x - b.x, y = p.y - b.y;
    pass(w, { beside: !now.parts.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) });
  };
  parted.set(w, { parts, timer: setInterval(look, 40) });
});
const back = new Map<BrowserWindow, NodeJS.Timeout>();
hear('through', (w, on: boolean) => {
  clearInterval(back.get(w)); back.delete(w);
  pass(w, { held: !!on });
  // It stays pressed through once the key is let go (ui/window.ts), and is there again when the pointer has left it. That is
  // asked here on every system: a window that is pressed through, and has not the keys, is not always told of the pointer.
  if (on) back.set(w, setInterval(() => { const gone = w.isDestroyed() || !w.isVisible(); if (!gone && onIt(w)) return; clearInterval(back.get(w)); back.delete(w); if (!w.isDestroyed()) { pass(w, { held: false }); say('through', false, w); } }, 150));
});
// A window that never has the keyboard may hear nothing of a pointer that only passes over it, on a Mac. Until it is heard
// once at the edge, the edge is told where the pointer is.
let passing: NodeJS.Timeout | null = null, over = false;
function passes(): void {
  const p = screen.getCursorScreenPoint(), b = edge!.getBounds(), now = p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height;
  if (now || over) say('pointer', now ? p : null);
  over = now;
}
hear('heard', () => { if (passing) clearInterval(passing); passing = null; });
// On a Mac a window one is not writing in may hear nothing of a pointer that rests on it: each is told whether it does, so
// that what is faint there is clear under the pointer (ui/window.ts, data-over).
const overs = new WeakMap<BrowserWindow, boolean>();
if (MAC) setInterval(() => { for (const w of BrowserWindow.getAllWindows()) { if (w === edge || w.isDestroyed() || !w.isVisible()) continue; const is = onIt(w); if (is !== (overs.get(w) ?? false)) { overs.set(w, is); say('over', is, w); } } }, 80);
answer('areas', () => areas());
answer('pointer', () => screen.getCursorScreenPoint());
/** A menu of the system's. In a name, the sign that would mark a key to choose it by is only a sign. */
const rows = (items: Choice[], chosen: (is: string) => void): MenuItemConstructorOptions[] => items.map((i) => (i.name === '-' ? { type: 'separator' } : { label: String(i.name).replace(/&/g, '&&'), ...(i.of ? { submenu: rows(i.of, chosen) } : { click: () => chosen(i.is) }), ...(i.on === undefined ? {} : { type: i.one ? 'radio' : 'checkbox', checked: i.on }), ...(i.keys ? { accelerator: i.keys, registerAccelerator: false } : {}) }));
answer('menu', (w, items: Choice[]) => new Promise<string>((done) => {
  let chose = '';
  Menu.buildFromTemplate(rows(items, (is) => { chose = is; })).popup({ window: w, callback: () => setTimeout(() => done(chose), 0) });
}));

/** A picture in every size a screen may want: `side` in points. */
function pictured(side: number, sizes: number[], draw: (n: number) => Buffer): Electron.NativeImage {
  const image = nativeImage.createEmpty();
  for (const scaleFactor of sizes) { const n = Math.round(side * scaleFactor); image.addRepresentation({ scaleFactor, width: n, height: n, buffer: draw(n) }); }
  return image;
}
/** The sign in a Mac's menu bar, or in the tray, where a desktop has one. A press on it is for the page, the other button for its menu; on Linux a desktop may show the menu for both. */
let bar: Tray | null = null, barMenu: Menu | null = null, barSaid = '';
hear('bar', (w, v: { menu: Choice[]; fresh: boolean; says: string } | null) => {
  const now = JSON.stringify(v);
  if (w !== edge || now === barSaid) return;
  barSaid = now;
  if (!v) { bar?.destroy(); bar = null; return; }
  try {
    // On Linux it is made as large as the bar by the desktop, and is sharp at a half and a third of this.
    const image = MAC || WIN ? pictured(16, [1, 1.25, 1.5, 2, 3], (n) => inBar(n, MAC, !!v.fresh)) : pictured(48, [1], (n) => inBar(n, false, !!v.fresh));
    if (MAC) image.setTemplateImage(true);
    barMenu = Menu.buildFromTemplate(rows(v.menu, (is) => say('bar', is)));
    if (bar) bar.setImage(image); else {
      bar = new Tray(image);
      bar.on('click', () => say('bar', 'open'));
      if (MAC || WIN) { bar.on('right-click', () => { if (barMenu) bar?.popUpContextMenu(barMenu); }); bar.setIgnoreDoubleClickEvents?.(true); }
    }
    bar.setToolTip(String(v.says));
    if (!MAC && !WIN) bar.setContextMenu(barMenu);
  } catch (e) { note('no sign in the bar', e); }
});
hear('open', (_, url: string) => { if (/^(https?|mailto):/i.test(String(url))) void shell.openExternal(String(url)); });
hear('reveal', (_, id: string) => { const file = id === 'home' ? join(outline.home, 'log') : id === 'sent' ? outline.sent.gives : id === 'pages' ? [join(outline.pages.dir, 'Days'), outline.pages.dir].find((p) => existsSync(p)) : fileOf(id); if (file) shell.showItemInFolder(file); });
/** Chosen in the system's own window, which on a Mac also gives leave to read and write there. */
answer('folder', async (w, from?: string) => (await dialog.showOpenDialog(w, { title: 'Where Outline is kept', buttonLabel: 'Choose', properties: ['openDirectory', 'createDirectory'], ...(typeof from === 'string' && from ? { defaultPath: from } : {}) })).filePaths[0] ?? '');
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

/** A part of the screen as a picture, and what the window in front is called. On a Mac its own tool draws the part out. */
answer('snip', async (_, part?: Box) => {
  const title = async (): Promise<string> => { try { return named((await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).map((s) => s.name)); } catch { return ''; } };
  if (MAC) {
    const front = title(), file = join(settings.dir, 'part.png');
    rmSync(file, { force: true });
    await new Promise<void>((done) => { execFile('/usr/sbin/screencapture', ['-i', '-x', file], () => done()); });
    if (!existsSync(file)) return null;
    const image = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
    rmSync(file, { force: true });
    return { image, title: await front };
  }
  if (![part?.x, part?.y, part?.w, part?.h].every((n) => Number.isFinite(n))) return null;
  const at = { x: Math.round(part!.x), y: Math.round(part!.y), width: Math.round(part!.w), height: Math.round(part!.h) }, d = screen.getDisplayMatching(at), k = d.scaleFactor, front = title();
  // Our own veil has to be gone from the screen first.
  await new Promise((r) => setTimeout(r, 120));
  const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * k), height: Math.round(d.size.height * k) } }), of = all.find((s) => s.display_id === String(d.id)) ?? all[screen.getAllDisplays().findIndex((x) => x.id === d.id)] ?? all[0];
  if (!of || of.thumbnail.isEmpty()) return null;
  const image = of.thumbnail.crop({ x: Math.round((at.x - d.bounds.x) * k), y: Math.round((at.y - d.bounds.y) * k), width: Math.round(at.width * k), height: Math.round(at.height * k) });
  return { image: `data:image/png;base64,${image.toPNG().toString('base64')}`, title: await front };
});
/** What the window in front shows, without the name of its app. */
const named = (all: string[]): string => (all.find((n) => n && n !== 'Outline') ?? '').replace(/\s+[-–—]\s+(Google Chrome|Chromium|Google Chrome for Testing|Brave|Vivaldi|Mozilla Firefox|Firefox|Safari|Opera|Arc|Microsoft.{0,2}Edge)( [-–—].*)?$/, '').trim();

// the web beside ------------------------------------------------------------------------------------------------------

const sites = new Sites((w, v) => say('site', v, w), join(settings.dir, 'from-the-web'), (at) => free(at));
hear('site:open', (w, name: string, url: string) => sites.open(w, String(name), String(url)));
hear('site:stand', (w, name: string, at: Box | null) => sites.stand(w, String(name), at && typeof at === 'object' ? at : null));
hear('site:go', (w, name: string, to: string) => sites.go(w, String(name), String(to)));
hear('site:shut', (w, name: string) => sites.shut(w, String(name)));
answer('site:take', (w, name: string, all?: boolean) => sites.take(w, String(name), all === true));
answer('site:still', (w, name: string) => sites.still(w, String(name)));
answer('site:pulled', (w) => sites.pulled(w));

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
  const own = MAC || WIN ? await blob(raw(MAC ? 'org.chromium.source-url' : 'Chromium internal source URL')) : await blob(raw('chromium/x-source-url')) ?? await blob(raw('chromium/x-internal-source-url'));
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
