# Outline 2 on the desktop

Use Node 22.18 or later. In `outline-2`, run `npm ci` and then `npm start`. Electron downloads its native runtime on the first start. After installation the window works offline. No build or running server is needed.

The desktop and browser have separate local databases. Choose the **same workspace folder** on each to exchange work. Use a dedicated directory you trust. The desktop app remembers this choice locally in its Electron profile and checks the workspace on startup. Disconnecting stops synchronization and clears the remembered path. Existing files and local history remain. Choosing another folder combines the current local library with that folder.

## Keep a page beside another app

Dock left or right for a 380-pixel window that stays above other windows. Collapse it to a 52-pixel strip to give the space back. Return to the full workspace to restore its former size. Measurements use desktop logical pixels. Turn off the paper in Appearance to see through the window where the content is transparent. By default the window still receives clicks within its bounds. Hover over a strip tab to see the piece or the first lines of its outline. Move away to retract the preview.

Click the **tray icon** to bring the current page into a small always-on-top window beside the icon. Click again to hide it. In **Screen edge**, choose **Undock from tray** or drag its header to float the same window. You can then resize it, reattach it, pin it at either edge or return to the full workspace. On systems without a tray location, **Dock to tray** uses the upper right of the current display. Linux indicator behavior depends on the desktop environment.

Enable **Fade when unfocused, reveal on hover** in Screen edge to dim the window while working elsewhere. Hover or focus Outline to bring the words back. With Outline focused, hold **Alt** (Option on Mac) briefly to send clicks through to the app behind it. Release the key or press Escape to restore normal interaction. If clicking through moves focus to another app, Outline may miss the key release and resets after four seconds. The keyboard shortcut below also works from another app.

| Global shortcut | Action |
| --- | --- |
| Ctrl + Alt + O | Hide or bring Outline back |
| Ctrl + Alt + P | Pass clicks through for four seconds. Repeat to cancel early. |
| Ctrl + Alt + C | Capture copied text or a PNG. Chromium may provide its source address. |
| Ctrl + Alt + X | Drag out a screenshot on the display under the pointer. Escape or right-click cancels. |

On macOS use Command and Option. Clipboard reads happen on request. The screenshot selector hides Outline, leaves the clipboard alone and returns only the selected rectangle to the editor. The OS may ask for screen recording permission. Protected video, incompatible compositors and unavailable displays may prevent a capture. Under Linux the app requests X11 by default. A window manager can still override placement or transparency. If another app owns a global shortcut the terminal logs the conflict.

## Open or send from another desktop app

From the app folder, pass one action. Use IDs from the local workspace, for example `Outline2/menu.json` for outlines.

```sh
npm start -- --open-outline demo-book0
npm start -- --open-piece demo-0
npm start -- --clip-url 'https://example.org/article'
npm start -- --clip-text 'Compare these two paragraphs.'
```

An existing window receives the request via Electron's single-instance channel. A cold launch buffers the action until the page is listening. Open requests bring the window forward. Clips can arrive while hidden. This channel carries a short action, with no HTTP port or permanent OS protocol handler. It gives no delivery receipt. Other programs can invoke the installed Electron binary directly with the app directory and action as separate arguments, without a command shell. Only use trusted actions and non-sensitive arguments. Command lines can appear in process lists and history. For large, private or durable captures, write a complete file to `In/` using [the folder contract](SYNC.md).

## File and permission boundaries

- The selected shared directory is ordinary storage. Anyone with access can read or modify it. Use OS permissions, disk encryption and backups. A cloud provider controls any transfer between machines.
- The renderer runs sandboxed, with context isolation and Node disabled. The internal secure origin serves bundled UI assets. The native folder adapter accepts specific directory names and a single filename, checks for symbolic links, and exposes no command execution. Use the read-only picker to import an older Outline library.
- The desktop adapter stages files beside their destination. It publishes completed immutable entries by hard link or exclusive copy on volumes without hard links. Same-name retries must have matching bytes. Mutable menu and hub exports use rename. Filesystem notifications trigger a scan and polling covers missed changes. Provider-level conflict resolution and offline placeholder hydration depend on the filesystem.
- The sync path opens no network listener. Opening a source uses the default browser. Loading a remote media URL contacts its host.

## Verify

`npm test` runs the dependency-free tests. `npm run test:window` uses a temporary profile, verifies binary writes and reads, sends a clip from a second Electron process, drops a Markdown file into the watched directory, checks both docks and rails, opens the mini window, exercises hover, fade and click-through events, cancels the screenshot selector, and verifies a final write before close. Add `-- --shots` to save sample screen captures under `workspace/desktop-shots/`. On Linux without a display it simulates a 1440 × 900 screen. Run this test without another app using the same shortcuts.

Headless checks simulate the focus and modifier events. A physical tray, OS click routing and screen permissions need desktop testing. Click the system tray icon, drag the window away and reattach it. Hold Alt while focused to click into the app underneath. Then move Outline to a secondary monitor, dock on both sides, switch paper on and off, capture a small region of a non-sensitive page, and inspect its edges. Copy a passage in a browser, capture it with the global shortcut and confirm it survives a restart. Disconnect and verify a new file placed in the old inbox stays outside the library.
