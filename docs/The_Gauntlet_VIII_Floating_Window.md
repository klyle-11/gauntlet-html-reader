# The Gauntlet VIII — The Floating Window

One small module: a window that floats over everything else and stays out of your way. It is a research path, not a big build. There are six stops, and each one adds a single behaviour.

**How to use it:** do one stop per sitting. Look things up until the timer ends, try it in a scratch project, tick "done when", and stop. If something interesting isn't needed for the current stop, write one line about it and move on.

---

<a id="m83"></a>
# M83 — The Window That Stays Out of the Way · always-on-top overlay, desktop or browser · (M)

> **Story.** As someone who works in other apps all day, I want a small window that floats on top without blocking what's under it, so that I can keep something in view while I work.
>
> **Finished means:**
> - It stays above other apps, and you can drag it anywhere.
> - No-background mode shows only the content.
> - Fade when unfocused is a toggle.
> - Holding Ctrl (Cmd on Mac) lets clicks go through to whatever is underneath.

## Ground Floor — Who decides what

*Ten minutes, before the first timer.*

```
your page (HTML/CSS)     what's drawn, and what's see-through inside the window
        │ asks
your app's main process  creates the window and changes its settings
        │ asks
the operating system     what's on top, who has focus, who gets the click
```

Every behaviour in this module is a request to the operating system. When something doesn't work, first ask which of these three layers was supposed to handle it.

**Do:** find one app you already use that floats on top, such as a video pop-out or a sticky note. Which of the four "finished" behaviours does it have?

## Briefing

Each behaviour is its own switch, and each can be learned alone. The order matters because each stop leaves you something visible to build the next one on.

Desktop is the simpler place to start, because a desktop app can do all four. A browser extension can only do some of them, and stop 6 is where you find out which.

## The trap

**A window that ignores the mouse can't be clicked to turn that off.** Before you try click-through, have another way out: a keyboard shortcut, a tray icon, or a timer that switches it back.

## The feature

One window with some text and one button in it. The content doesn't matter. Add four things: always on top with dragging, a no-background toggle, a fade toggle that remembers its setting, and hold-to-click-through.

## Research targets

- **1. On top, and draggable — 25 min.**  
  **Look up:** always-on-top; frameless windows; drag regions. Electron: `alwaysOnTop`, `frame`, `app-region`. Tauri: `alwaysOnTop`, `decorations`, `data-tauri-drag-region`.  
  **Try:** put your button inside the draggable area and click it. What happens?  
  **Start here:** [Electron: window interactions](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions) or [Tauri: window customization](https://v2.tauri.app/learn/window-customization/)  
  **Done when:** it floats over another app, you can move it, and the button still works.
- **2. No background — 25 min.**  
  **Look up:** transparent windows and their limitations; which layers paint a background (window, page, your own elements).  
  **Try:** put it over a white document, then over a dark photo. Can you read it on both?  
  **Start here:** [Electron: window styles](https://www.electronjs.org/docs/latest/tutorial/custom-window-styles)  
  **Done when:** only the content shows, and it's readable over light and dark.
- **3. Fade when unfocused — 25 min.**  
  **Look up:** window `focus` and `blur` events; fading the whole window vs fading with CSS; saving a setting.  
  **Try:** click another app, then click back. Then open a menu inside your own window. Did it fade when it shouldn't have?  
  **Start here:** [Electron: BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)  
  **Done when:** the toggle works both ways and is still set after a restart.
- **4. Click-through, switched on and off — 25 min.**  
  **Look up:** Electron's `setIgnoreMouseEvents` and its `forward` option; Tauri's `setIgnoreCursorEvents`.  
  **Try:** build your way out first (see the trap). Then turn click-through on from a timer and click something underneath.  
  **Start here:** [Electron: click-through windows](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions#click-through-windows)  
  **Done when:** you can turn it on, click the app underneath, and turn it off without touching the window.
- **5. Only while Ctrl or Cmd is held — 45 min.**  
  **Look up:** why your page stops getting key events when another app has focus; how to ask the system whether a modifier key is down right now (`GetAsyncKeyState` on Windows, `CGEventSource` flags on macOS); what Control-click already means on a Mac.  
  **Try:** hold the key and click a link in a browser underneath. What did the browser think you pressed?  
  **Start here:** [GetAsyncKeyState](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getasynckeystate) or [CGEventSource](https://developer.apple.com/documentation/coregraphics/cgeventsource)  
  **Done when:** holding lets clicks through, releasing brings the window back, and it works while another app has focus.
- **6. The browser version — 25 min, optional.**  
  **Look up:** Document Picture-in-Picture (a real floating window, opened by the browser) and content scripts (a box drawn inside the web page); `pointer-events`.  
  **Start here:** [Document Picture-in-Picture](https://developer.mozilla.org/en-US/docs/Web/API/Document_Picture-in-Picture_API) and [content scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts)  
  **Done when:** you've marked each of the four behaviours yes, no or partly for both options, and decided whether an extension is worth building.

## Decision map

Write one sentence for each when you reach its stop.

1. **Electron or Tauri** (before stop 1). Which language do you want to be in when you reach stop 5?
2. **What fades** (stop 3). The whole window, or only the background?
3. **Which key on a Mac** (stop 5). Control, Command or Option?
4. **Hold or toggle** (stop 5). What should happen if the key is released halfway through a click?

## Out of scope

Installers, app stores, several windows, remembering position across monitors, and Linux on Wayland, where the desktop decides what stays on top. Read only whether the modifier key is down; never record what someone types. → parking lot.

## Measure ritual

Use it for ten minutes of real work. **Numbers:** times it got in your way, times click-through got stuck (must be **0**), and times you couldn't read it.

## Hint ladder

<details><summary>It's still white behind my content</summary>

**Orient:** more than one layer paints a background.

**Approach:** check the window setting, then `html`, `body`, and your own container, one at a time. In Electron, close DevTools before you judge it.

</details>

<details><summary>Click-through works once, then never turns off</summary>

**Orient:** your window stopped hearing the mouse, so nothing in the page can notice you've let go.

**Approach:** move the check out of the page and into the part of the app that can ask the system.

**Near-spoiler (after two attempts):** check the key's state on a short repeating timer in the main process, and set click-through from the answer each time.

</details>

## Prove it

- **Show it:** hold the key, click something underneath, release, and drag the window away, all in one go.
- **Explain it:** why can't the web page do click-through by itself?
- **Say what's next:** pick one line from your parking lot, or stop here.

**Reach-back:** M31 covers Electron's main and renderer processes. Read it first if stop 1 feels unfamiliar.
