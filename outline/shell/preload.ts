// The little a page of ours may ask of the app. Given to our own pages only; what a page of the web is shown in has none of it.
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Shell } from '../ui/shell.ts';

const say = (what: string) => (...v: unknown[]): void => ipcRenderer.send(what, ...v), ask = (what: string) => (...v: unknown[]): Promise<never> => ipcRenderer.invoke(what, ...v) as Promise<never>;
const heard = new Set(['key', 'bar', 'areas', 'blur', 'focus', 'pointer', 'open', 'put', 'site', 'seen', 'through', 'over']);
const shell: Shell = {
  platform: process.platform,
  show: say('show'), hide: say('hide'), shut: say('shut'), place: say('place'), through: say('through'), shape: say('shape'), areas: ask('areas'), pointer: ask('pointer'), menu: ask('menu'), bar: say('bar'),
  copy: say('copy'), copied: ask('copied'), copiedFrom: ask('copiedFrom'), snip: ask('snip'), pathOf: (f) => webUtils.getPathForFile(f), drag: say('drag'), pdf: ask('pdf'),
  site: { open: say('site:open'), stand: say('site:stand'), go: say('site:go'), shut: say('site:shut'), take: ask('site:take'), still: ask('site:still'), pulled: ask('site:pulled') },
  open: say('open'), reveal: say('reveal'), folder: ask('folder'), starts: ask('starts'), quit: say('quit'), heard: say('heard'),
  on: (what, hear) => { if (heard.has(what)) ipcRenderer.on(`said:${what}`, (_, v) => hear(v)); },
};
if (location.origin === 'outline://app') contextBridge.exposeInMainWorld('shell', shell);
