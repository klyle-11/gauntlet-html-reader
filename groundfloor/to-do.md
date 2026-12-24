# Outline: to do

Every idea for Outline from the thread that turned Ground Floor into it (December 2026), and where each one stands.

- `[x]` built, and on this repository's or the other app's branch or `main`
- `[ ]` wanted, not built
- **Idea**: raised, not decided
- **No**: decided against, with the reason, so it isn't built by accident

This repository is public. Safety findings about the other apps are in their own repositories.

## What Outline is

An outline you think in, on top of whatever else you are doing. It holds headings with anything under them: notes, links,
quotes, pictures, clips, documents. You take notes *on* what you are studying without having to highlight the outline itself.

Three rules keep it from getting convoluted:

1. **One outline.** The same one in the hub's Writings and here.
2. **One menu.** "Send to outline…" is the same everywhere: pick an outline and a heading, or name a new one.
3. **One home per job.** ig-rb-ext captures. The hub keeps files and finds things. Grid is the full viewer. pip-mediaplayer
   plays. Outline says why something matters: which heading it is under, and what you say about it.

Beyond that: go maximal on what can go in and where you can send from. A little chaos in the content is fine.

## Now

- [ ] Look at all of this on a Mac: the controls' own space, the flyout, and fading.
- [ ] Edit a note in the flyout too. Its **Edit** still opens the box at the foot.

## The window

- [x] Renamed from Ground Floor to Outline. Progress is kept.
- [x] The window is for the text. Titles and progress are under it, with less padding.
- [x] Controls show only while you point at the panel.
- [x] No text field until you point at it: then one line, and the full box when you click or type.
- [x] **Next: (title of the next section)** in place of Verify.
- [x] **Full**: the whole module at once, or one task at a time.
- [x] **No background** puts a colour behind the words themselves, a different one for headings, quotes, code and links.
- [x] Controls have room of their own over the text and never cover it. The line to write in and **Next** take the whole footer while you point at the panel.
- [x] **Fade when unfocused** works on a Mac. Questions can be read in every theme and stay in front.
- [ ] See it on a Mac: fading, questions in front, staying on top of a full-screen hub. See it on Windows.
- [ ] **Idea**: sit beside the browser by itself. On a Mac this needs the permission to control other apps; docking left or right and tiling the browser is what works today. A browser side panel is the other way (below).

## Writing and adding

- [x] Notes, links and pictures under any section. Links and pictures are dragged in from a browser.
- [x] A search result dragged onto a heading becomes a link with its title.
- [x] Every paragraph, heading, list item and outline line can be clicked. A flyout beside it takes a note, a link or a picture for that one.
- [x] What you wrote on a paragraph shows right under it.
- [x] Links and pictures can be dropped on one paragraph.
- [x] Select words first and the note is on those words.
- [x] Copy any note into an outline of your own.
- [ ] **A shelf of finds.** Several possible sources for one question wait under it as links, and you keep one or two. Only the kept ones go in the note. Open question: do you usually keep one or two, or most?
- [ ] **Unsorted**: a place for things sent without a heading, to file later.

## Outlines of your own

- [x] Built here or in the hub's Writings: research outlines, art references, anything.
- [x] A library of every outline, newest first, with search by name and by line.
- [x] Lines dragged, moved by keys, folded, edited, taken out and put back.
- [x] Any entry can have others under it, so one reference can be a heading with comments and pictures below.
- [x] Pictures and links as a gallery, for one outline or all of them, and one picture large.
- [x] New things from other apps go in once, even when two apps are open.
- [ ] **Open in Grid**: a heading's pictures in the hub's full viewer.
- [ ] **Play this heading**: its video links as a list in pip-mediaplayer.
- [ ] Take any study guide in: open or paste a document, and its headings become an outline.
- [ ] Search the hub from here and point to what is there. Outline doesn't keep a catalogue of its own (see "Decided against").
- [ ] Filter the library by kind, site and time, as the hub's Timeline does.
- [ ] Look at off-sl (branch `new-a`) once more for what its outline does that this one doesn't.

## Sending to an outline

- [x] From the hub: files, notes, highlights, clips, selections and Grid items, to an existing outline or a new one you name.
- [x] The hub and Outline write the menu of outlines and headings that other apps read.
- [x] From ig-rb-ext: **→ outline** on a saved item, with its picture kept as a small copy, since saved links expire.
- [ ] From ig-rb-ext: several saved items at once.
- [ ] From Focus Aid: a clip into an outline. It would write a file of its own in the same format.
- [ ] From the browser extension (`annotation-ext`), in this order:
  1. [ ] Its two safety fixes, in its own `TODO.md`.
  2. [ ] Select text on a page, **Add to Outline**. It lands on the heading you are on.
  3. [ ] Right-click → **Add to Outline**, with no standing access to any site.
  4. [ ] Ordinary highlights reach the hub the same way, in place of its export file.
  5. [ ] The outline in the browser's side panel, beside the page. To be tried in Vivaldi and Brave.
  6. [ ] A **+** on each search result, which adds it under the heading you are researching. Last, because it needs access to the search page and breaks when that page changes.

## Syncing

- [x] Tap a section in the hub and Outline opens on it. What you write appears in the hub on the same heading, in a second or two.
- [x] Everything goes through files in a shared folder. Nothing goes over a network. Each app writes only its own files and reads the others'.
- [x] Pause, last read and written, what is waiting, errors, retries by itself and by hand. One failed note doesn't hold up the rest.
- [x] Works on a computer that isn't the hub's: the open hub page carries the files between a folder there and the hub.
- [ ] Try the real extension, hub and Outline together on one computer.
- [ ] **Idea**: from the phone. An iPhone Shortcut (select, Share, "Add to Outline") saves a small file in iCloud Drive, and the computer picks it up. It would put those notes on Apple's servers.
- [ ] **Idea**: the shared folder itself in iCloud. Mostly workable, slower, and two computers may write the hub's file at once. The hub already does this job between computers.

## The annotation engine

- [x] Words you select here are found on the hub's page by the engine.
- [ ] Use it in the browser extension, where you highlight.
- [ ] Use it here only if Outline starts to open PDFs or books.

## One app inside another

- [ ] **Idea**: a small native shell for these apps. The hub, a web page and Outline as panes of one window, each a full page rather than a frame in a page, so most framing and cross-site blocks don't apply. It would use the system's own web view, not a new browser engine. Select in the web pane, press, and it is in the outline, with no extension and no folder to choose.
  - Costs: sign-ins separate from your browser, some sites refuse such views, few or no browser extensions, and web pages must never reach what your own panes can. The phone stays as it is.
  - First step: a trial with the hub on one side, one web page on the other, and "selection → outline".
- [ ] **Idea**: Outline as a window the hub opens itself, always on top (Document Picture-in-Picture). Chrome and Edge only, and it closes with the hub.

## Decided against

- **Outline as a catalogue of what is in the hub.** A second catalogue would drift from the first and could name things you have locked. It searches and points instead.
- **A second Grid.** The gallery here stays simple.
- **The hub starting Outline.** It has to be running already.
- **The hub watching the clipboard.** A web page only sees it while it has the focus. Focus Aid does this better.
- **Sending over the network, or a new way into the hub.** The shared folder does it with neither.
- **Building this into ig-rb-ext's access to pages.** Its **→ outline** works on what you have saved, never on the page you are on.

## Beside Outline

Raised in the same thread, kept with the app they belong to: the hub's backups (start, pause, resume, several places, low
power), the hub as a small server with your computers as clients, and saved items kept in circulation through Grid and
pip-mediaplayer. Filing something under a heading is Outline's part of that last one: it comes back when you work on the heading.
