# Clip to Outline

## First use

1. Connect a workspace folder in Outline 2. If using CS Learning, choose its data workspace, the parent of `Shared`. For private use, keep this folder outside cloud storage.
2. In Chromium's Extensions page, enable Developer mode, choose **Load unpacked** and point it to this `clipper` directory. Pin the button if you want it in reach. No build is required.
3. Open the button, choose **Connect folder** and select that same workspace in the settings tab. The extension remembers the directory handle in its own IndexedDB. A browser may require reconnection after a restart or a permission change. The picker requires a Chromium desktop browser with File System Access enabled.
4. Select words in a web page and click the button. Type a note, choose a destination and press **Ctrl/⌘ + Enter**. Quick saves remember the last outline and heading. An explicit drop on a tab goes to that outline’s end. Inbox is the fallback when the outline is no longer in the menu.

**While reading** use **Alt + Shift + O** (Option on Mac) to save the current selection or a page link with its title. The browser's extension shortcuts page lets you reassign a conflict. Right-click a link, selection, image, video or audio for **Save to Outline**. The toolbar also lets you keep the current visible tab as a PNG, or extract the text of an article, main element or document. The article copy contains plain text, without images and layout. Selection is read from the top frame. Use the context menu for a selection inside an iframe.

A numbered badge means clips are still in this browser. Settings lets you review, reroute and send them or discard them one by one. Disconnecting a folder does not erase queued clips or files. Removing the extension can erase its local queue. A check mark means a write completed. Outline may pick it up on its next sync.

## Tabs at the edge of a web page

Click **Show edge tabs** in the toolbar popup to keep destinations at the right edge of this document. The tabs expand on hover or while dragging. Use **Hide tabs** to dismiss them. A full page navigation closes the tabs too.

- Select words, then click a destination. Without a selection, a click saves the current page link.
- Drag a web image, link or passage onto a destination. A page that intercepts drags can interfere. The toolbar and right-click actions remain available.
- Shift-click a destination to add a note in the extension popup. The pencil opens it for the last destination. In browsers without programmatic popup support, click the toolbar button after choosing the destination.
- The popup also offers **Under** when the chosen outline has headings. This targets one specific occurrence of a heading. Quick clips and drops land at the end of the chosen outline.

These tabs use a one-time script injection into the current page. They receive the names of the outlines present when opened. Reopen them to refresh the list. They do not receive a directory handle or note contents. A closed shadow root keeps the controls separate from the site's styling, but a site can obscure or remove in-page controls. Write private notes in the extension popup.

## Privacy and limits

The extension has access to a tab when invoked, plus context menus and on-demand script execution. It has no host permission list, always-running content scripts, message bridge to web pages or network service. Only the selected page or frame and user actions are captured. Check screenshots, text and URLs for sensitive information, including query strings, before sharing your folder. Files are ordinary unencrypted data. Every app with access to the folder can read them.

Media actions keep addresses. A site may expire a link or expose a temporary blob URL. In the latter case only the page or link address can be kept. To keep the pixels offline, choose **Screenshot**. For a single-line quote of up to 300 characters from a URL without a hash, the return link includes a browser text fragment when it fits in 2,048 characters. This copies the quote into the link and possibly browser history. The original URL stays in `source`. Finding a match depends on the browser and the current page.

## ig-rb-ext and CS Learning

In ig-rb-ext, enable its saved library sync and choose the workspace. In a compatible build, **Send to Outline** picks an outline from `Shared/Outline/outlines-outline2.json`. Outline 2 reads `Shared/Outline/sent-ig-rb-ext-*.json` (`outline-sent/1`) and the matching JPEG when present. Choose a heading in compatible send menus to put a capture in that section. If the heading disappears, the item goes to the end of the outline. This works independently of the clipper installation.

Optionally enable the ig-rb-ext library import in Outline to bring synced `Shared/ig-rb-ext-*.json` (`shared-items/1`) captures into the library. This imports even existing synced items, including grouped posts. Turning it off stops future imports. Removing an item in the other app leaves earlier references intact. Sending a particular item explicitly creates a separate capture. The adapter follows ig-rb-ext's `src/lib/library/outline.ts`, `shared.ts` and `sharedSync.ts`.

The CS Learning section and note exchange runs in Outline itself. See [the folder contract](../SYNC.md). Each client requires its own grant of access to the workspace.

## Annotation clients

In clipper settings, **Bring in highlights** stages a Web Annotation JSON object, an array or a collection's `items` (up to 500, 4 MB). Supported annotations carry a web `target.source`, a `TextQuoteSelector` with `exact`, and optional plain `TextualBody` values. A simple `{"url":"https://example.org/","quote":"excerpt","note":"thought"}` works too. Review each entry before sending. Importing a file twice stages two copies.

A client such as Marginalia can also send a quote directly. Bundle the local modules with that client and pass its own granted folder handle. This requires an integration on the sending side. No modification to another repository is included.

```js
import {annotationClip} from './clipper/annotation.js'
import {deliver, targets} from './clipper/files.js'

async function sendHighlight(folder, highlight, choose) {
  const clip = annotationClip(highlight)
  if (!clip) throw Error('Choose a passage with a source URL.')
  const outline = await choose(await targets(folder))
  if (outline !== null) await deliver(folder, {...clip, outline})
}
```

`choose` returns the selected ID, an empty string for Inbox or null for cancel. The only file written for text is `In/<id>.json`. A screenshot goes to `Outline2/assets/<id>.png` before the JSON. Another app can write the same format using its own file API.

## Checks

- `node clipper/bridge.test.js` from `outline-2` checks the incoming formats, target menu, cache, late JPEG arrival, selected text, unsafe URLs, screenshots and annotations.
- `python clipper/smoke.py` needs Playwright and Chromium. It runs the popup, settings and worker handlers against real IndexedDB, browser file handles and Outline's store. The extension APIs, permission picker gesture and source page are fixtures. The test also exercises the edge controls on a local article fixture with a real selection and pointer drags. Pass up to three PNG paths for the popup, expanded tabs and collapsed tabs.
- On a browser accepting unpacked extensions, also check the toolbar grant, context menu, keyboard shortcut, real screenshot permission, browser restart and reconnect with a throwaway folder.
