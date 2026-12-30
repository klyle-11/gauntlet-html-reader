# To do

## Always in sight (30 December)

- [x] Nothing is hidden until the pointer is over it: the signs over a page, the dots lines are moved by, the name in the bar, the scroll bar, "note" under an outline's name (the last rules of `ui/app.css`). The buttons over one item of a page still come as the pointer is on that item.
- [x] The handle the names are moved by is in the theme's own colour, always.
- [x] No mark where a window is pulled larger; what is said about an outline stands clear of the line beside it.

## Media: films and web links (30 December 2026)

Asked after the first test by hand: "Video - it still doesnt play inline", "it only renders video by downloading? can it use a video tag with src url as the direct media thats sent", "always open webpages in OS default browser, not in the Outline app UI", "need a x for opened pip type outline items like that, also close on esc when focused".

- [x] The answer to "only by downloading?": no. The film's element never waited for the download; it reads `/thing/<id>`, and behind that the app passes the film on from its address (`remote` in `core/api.ts`) until it has a copy. The page itself may not load from a site (its policy allows media from Outline only), so the site sees no page, cookie or source. What changed: a film that began passed on stays so to its end (`/thing/<id>?src`, `readFrom` in `ui/player.ts`), so nothing changes under it when the copy arrives.
- [x] A download that ended short is never kept as whole (`cutShort` in `core/files.ts`, `save` in `core/take.ts`): bytes received against the length said, and for a film that said none, against what its site answers to a request for one byte (`total`). It is fetched again three times, and after that whenever the film is asked for, at most once a minute (`want`). A copy that will not play is measured against its source and replaced when it is shorter (`recheck`, `POST /api/short`).
- [x] What is passed on is the part that was asked for or nothing (`remote`): a site that answers a part with the whole has its beginning let pass; another part is refused. The app's window takes what comes for what it asked. A line to the site is held two minutes while a film stands still, not twenty seconds.
- [x] A film that will not play says so where it stands: "This film cannot be played.", **Try again**, **Open in browser** (`failed`, `.nofilm`). Before: three silent tries and a message no rule drew, so it looked like a still picture with 0:00. First the other source is tried (the site instead of the copy, or the copy that came meanwhile), then the same three times. A film that is to play and gets no further for eight seconds with nothing arriving counts as failed too (`watched`): no error is ever raised for that.
- [x] Which film failed and how (error code or stall, kept or passed on, the second, how much of it was ready) goes to `outline.log` in the settings' folder, with the thing's id and never an address (`onFail`). On the Mac where it did not play, that line says which cause it was.
- [x] Seen large, a film whose copy arrives while it plays goes on (`player.dress` in `Viewer.show`); it was left in a picture that was no longer on the page.
- [x] Web pages always open in the default browser (`outside` in `ui/shell.ts`, `Desk.web`): links in pages, **Open in browser** over a kept page, look-ups, YouTube. The web pane of the large window is gone (`ui/site.ts`, `shell/sites.ts`, `site:*`), and with it "Take the page", "Read it here" and keeping a page "as seen" from that pane: a page behind a login is kept through the browser's extension. A place kept as `web:…` opens in the browser.
- [x] No film floats by itself: the card that came when the sheet went back with a film heard is gone (`Side.tuck`: it is silent with its page), and so is the browser's own picture-in-picture when a window was hidden. Deliberate change to one desktop test ("…one that is heard is silent with its page").
- [x] A film that floats has its × over the film (it lay under it, and half under the corner the window is pulled by, so a press in its middle did nothing: it stands 6 px in from the corner now, which is still to pull), also for a pointer over a window without the keys, and Escape closes a floating film or picture that has the keys and nothing being written on it (`ui/card.ts`).
- [x] Tests: `test/whole.test.ts` (6), two in "What moves" of `test/hand.mjs`, one in `test/shell.mjs`.
- [ ] Not tried, a Mac was not at hand: a real film from the web (an .mp4 address sent by the extension) end to end in the packaged app; whether the × is over a floating film there and shows without the keys; Escape in a card that was never pressed (it has no keys then: the × is the way).
- [ ] The cause on the Mac is not known: it could not be made to happen here. After one try there, read the lines "a film" in `outline.log`.
- [ ] Cookies of sites once signed into in the web pane stay in the app's `window` folder, unused. Clearing them is the owner's call.
- [ ] A site that states no length and refuses parts: how long its film is cannot be known, and what came is kept as before.

## Writing bar, item buttons (29 December 2026)

- [x] The formatting bar shows while one writes, over no words (`Hand.wait` in `ui/sizes.ts`; `own.bar`, switch in Aa).
- [x] Over each item: Hide (this computer only, `own.hid`), Show in folder, Remove… (asks, then Undo for ten seconds): `ui/item.ts`. Tests: "Names" in `test/hand.mjs`. Not seen on a Mac.
- [x] Each area has a shade of its own in every theme (asked, seen as a test first): the steps in `ui/levels.mjs` are wider, the top bar is `rail`, the strip `chrome`, settings `desk` with cards on `raised`. The steps are no longer those of `.claude/skills/colour-levels`, whose `levels-tests.json` holds for its own copy. Lowest contrast 4.66. `test/tight.mjs` names the new areas.
- [x] A video plays when it is pressed, with a sound or without (one without was paused by the press); what does not come through is asked for again from where it was, up to three times, and a press tries afresh (`revive` in `ui/player.ts`, `again` in `ui/live.ts`); a download that breaks off is fetched again (`look` in `core/take.ts`). Seen in the app on a hidden screen with an H.264 film over a line cut nine times.
- [ ] The words of Storage & sync are still long.
- [x] A picture pressed, or the picture of a link, is large over everything (`ui/lightbox.ts`, around `viewer.ts`): written on anywhere, its notes beside it, the others of the page with ← →, Escape or × to close; "Open large" over any item, films too. From the page at the edge it has the large window, and the page is out again after. The words of a link still go to its page.
- [x] Moving and resizing are apart: the top is only to move by, the sides and the foot only to resize, with a mark at the foot's corner. What floats where the library (or the lightbox) comes is out of the way until that is closed (`aways`, `returns` in `ui/edge.ts`).
- [x] What came while the page was put away is lit when it is out, not before (`arrived` in `ui/page.ts`): two desktop tests had failed for it since 863fd4d.
- [ ] Grid's own lightbox has more (lists, a reel); this one is Outline's viewer. See whether anything of Grid's is missed.

## In this order

- [x] Write anywhere: lines, on pictures, in the margin, between the paragraphs of what is read
- [x] Drag anything anywhere; one piece in many places, each keeping its memory
- [x] No paper: words with their own colour tight behind them; colours, faces, looks one keeps
- [x] Everything leaves whole: copied, dragged, saved as Word, rich text, web page, Markdown, PDF
- [x] Text becomes an outline, however it comes in; headers and items rearranged with one pair of keys, or dragged
- [x] The edge of the screen: the tabs over every other app, the sheet that slides out, floating cards, a picture of part of the screen
- [x] References on an item or an outline, in their place by time and as a list; outlines take notes about themselves
- [x] What was collected, by outline, source, time and kind
- [x] What was written and kept on a day anywhere, at the foot of that day, and over the page a thread for every day in the colours of the outlines one wrote in
- [x] A look-up comes back to the word it began at; ~~the web itself beside the page~~ (in one's own browser since 30 December 2026: "Media", above)
- [x] The same Outline on several computers, by files alone: its folder in iCloud Drive or another cloud's, each program adding to a log of its own
- [x] Every outline and every day a text file too, in `Pages`, for any editor and for a phone
- [x] What other apps on the computer send, and answers to them; the same from a terminal, and for an assistant. How any app does it: [WIRE.md](WIRE.md)
- [x] What an extension of a browser sends: by a list in the shared folder, seen here after a tenth of a second; or, once a person let it in, on a line of its own, answered after a thousandth. It sees where things can go, and nothing of what was written: [WIRE.md](WIRE.md)
- [x] The hub's documents, found and read here where they are, and named in the margin while one writes on the same thing. What is locked there is not here
- [x] The hub's outlines and those here are the same ones: made, written, moved and taken away in either, each by a file of its own in the shared folder: [WIRE.md](WIRE.md). The settings can keep them apart
- [x] All of a line is the same in the hub's Writings and here: numbers, things to do and whether they are done, code, tables, lines across, what is marked, links from one outline to another and to a line in it
- [x] Both written in the same line at once, here and in Writings, on a phone, or with Outline closed meanwhile: what both wrote is there. Where both put something else for the same words the other version can be chosen, in either. `test/seam.test.ts` plays out made-up histories of it, each word another one, so that none can be lost, stand twice or come back unseen
- [x] What one writes on one of the hub's documents is a note there, on the same section or the same words; what is changed or taken away there is so here. A section that is sent from the hub opens here, with the pencil on it: [WIRE.md](WIRE.md)
- [x] The first Outline's notes. What it shares is here by itself, on the page it was written on, and stays one note, changed here or there. What it has kept to itself comes when one presses for it in the settings; its own file is only read
- [x] Tests of the page and the app, measurements, how it all works written down: [README.md](README.md)
- [ ] A Word file is made here, but not read: one that is dropped is kept as a file. Its headings, points, tables and pictures as a page to read and write on, as any other document

## Added along the way, in the words it was asked for

- [x] "Font size is per bullet/text selection, media resizable as their views in the app canvas, per outline" (asked again: "Hows the resizing, per line text and media sizing?")

- [x] "Since the tabs are on the inside side of the panel relative to the edge of the screen, put the scroll bar floating just outside the outside edge if it."
- [x] "Toggle mode should determine whether the sidebar fills the whole height if the screen or just matches the content until its long enough to scroll, and user can resize the window anyway"
- [x] "Can you nest outlines / Any outline can be a part of other outlines etc"
- [x] "theres multiple duplicates of outlines getting pinned again": the sign over a page pinned the outline once more at every press. It is pinned once (`keep` in `ui/strip.ts`), pins made before show as one name, and a pinned outline is not also listed among the others
- [x] "the open pinned outline when you click a tab to open it is so confusing, hard to click through, doesnt move … clicking and dragging it to move it should automatically do what the copy/window icon button does, but not a duplicate - the same window can move around or get docked back to its tab wherever it is": the page at the edge is taken by its top and floats (`lift` in `ui/edge.ts`, the pointerdown in `ui/sheet.ts`, `loose`); a place is in one window (`one`): its name, the sign on the card (`redock`) or a drop on its own name docks it; the sign for floating puts the page at the edge away too. Reviewed by a second reader and its six findings fixed (a picture keeps its shape, a film goes on where it was, a card let go on its name is not only lent). `test/shell.mjs`: "taken by its top…".
- [x] "Should be able to resize outline windows easily without having to press a butotn to change its mode": the page's sides are 14 px wide, half outside it, with a line where one can pull (`.side` in `ui/app.css`); under names at the top or foot of the screen it had its right side cut off and could not be pulled there: it has room at both sides now (`fit` in `ui/edge.ts`, `pulling` in `ui/panel.ts`). `test/shell.mjs`: "the page is pulled wider and taller…".
- [x] "Gear icon after Aa and grid button to go to settings (Where it is kept)": `.tab.set` in `ui/strip.ts`, `SIGNS.gear`.
- [x] "needs a toggle to auto make window transparent on unfocus - and opaque fade back in on hover": `faint` is a switch of its own (Aa, and a name's menu), and holds for floating pages too (`faints`, `keyed` in `ui/edge.ts`; one CSS rule that holds only while it is to be faint). On for everyone to begin with, since `faint` was stored as on: say so if it surprises.
- [x] "Hold Cmd/ctrl to click through … without activating the 'open in new tab' or whatever ctrl click does otherwise": a latch (`pressThrough` in `ui/window.ts`; ended by the app, `hear('through')` in `shell/main.ts`). A press that is plain while the key is still down would need a made-up click, which on a Mac needs the Accessibility permission: not done. Whether a window has the keys is what the app says (`hasKeys`), since the page was not always told: on Linux press-through had never started.
- [x] "on macos it gets left on a certain window/desktop … it should just open on the desktop its on": `comes` in `shell/main.ts`. Not run on a Mac. If the pull is still there when the page at the edge closes, keep the large window on every desktop while it is open (drop the timer in `comes`).
- [x] "need to improve being able to drag items to outlines - if its from an app it should work via the folder or the apps setup sync method and if its text annotate right from the browser page it should use marginalia" (29 December 2026). `carry` on the wire may say `id`, `kind`, `t`, `end` (`CAN` in `core/relay.ts`; `WIRE.md`), and what lands by a drop or a paste is then the line that `id` would have been by `put`: `known` in `ui/drag.ts` takes the name (`as`) and `about`, `by`, `what`, `via`, `t` from the app's own answer at `/api/carried` alone, never from `data-outline` in the drag, which any page can write; `takeIn` passes them on to the thing and gives the name back; `namedBy` and `lay` in `ui/put.ts` and `put`, `dropLoose`, `addThings`, `addPieces` in `ui/page.ts` name the first new line by it. A line of that name that stands is left alone (the new one is a line like any other; the same thing is not put on a page twice); one taken away comes back. A drag from another app that rests on a name opens that page, so that its lines are there to let go on (the spring in `Strip.over`; `Host.lend`): in the large window and in a browser the page is gone to (`ui/tab.ts`); at the screen's edge it is lent, shown without the keys, and goes back when the pointer has left (`lend` in `ui/edge.ts`). One let go in the gap between two outlines' names goes to the nearer (`beside` in `ui/strip.ts`; under the last name, by the "+", it is kept at the edge as before). Checked in `test/relay.test.ts` and `test/hand.mjs` ("External drops"). The extensions' part (saying `carry` with the `id` when a card or a selection is dragged, and Marginalia's highlight of the words) is theirs, in their repositories. Not tried: a real browser's extension dragging into the real app, a Mac, Windows
- [ ] At the screen's edge on Linux no page is lent to a drag from another app (`LINUX` in `ui/edge.ts`): the headings beside the name stay the places to let go. Tried here with Chromium under openbox: the page came out and the other app kept the keys, but nothing could be let go on it, because the browser that is dragged from did not see a window brought out while it dragged (one that was out before the drag began took it). The edge and the headings are seen, being windows the window manager leaves alone. So the lent page at the edge has run nowhere it is switched on (a Mac, Windows): try it there. For Linux: keep the page's window there and only empty while it is away, or show the lines in the window of the headings
- [x] "the extensions still say let it in via Outline" though the id was entered: the settings now say what is so under **Direct connection** (`ui/where.ts`): "Not allowed yet." in the review box until **Allow direct sending** is pressed; of each one allowed, "allowed · has connected" or "allowed · not heard from yet" (it says its name the first time it has the line); which browsers were told, or that none was found; in red, a browser that could not be told (`tellBrowsers` in `core/browsers.ts` goes on past it and says which) and what the program a browser starts said when it could not go on (`SAID`, `said.txt` beside it in Outline's own folder, written by the starter each time anew; `LetIn.said`). Not tried with a real browser on a Mac or on Windows: the Windows starter's line is only checked as text
- [x] Two small guards for a Mac with several desktops, beside `comes`: closing the web beside gives the keys back to our page only in the window one is in (`keys` in `shell/sites.ts`; elsewhere as before), and the sign in the Dock is not shown again while it is there, a hide that the system passed over being said once more after 1100 ms (`dress` in `shell/main.ts`). Not run on a Mac: they are written from what Electron says of `dock.show` and `webContents.focus`, and nothing here can show them right or wrong
- [x] "Opening gear icon again opens this panel behind it also - it shouldnt": the settings asked for while no page is out are alone in their window (`alone` in `ui/sheet.ts`, `[data-alone]`; the page is no part of the window for the pointer either, `parts` in `ui/panel.ts`). Over a page that is out they are still over it.
- [x] "had to click twice after having focused outline to get it to actually type in this input box as opposed to the floating outline box": a press into a box in a window that has not the keys takes them (`takesKeys` in `ui/window.ts`, for the page at the edge and what floats). `test/shell.mjs`: "the settings open by themselves…". Not seen on a Mac, where it was reported.
- [x] "Idk what these settings mean … they should have regular settings names/phrases": Appearance, Storage & sync, Commands; switches whose names do not change (`turn` in `ui/looks.ts`, `.opt`, `.sw`). "Where is the transparency on unfocus toggle?": it was the last line there, worded as its state; it is "Fade when not focused". The Storage & sync leaf's own sentences (`ui/where.ts`) and the list of commands are still in the old words: [ ] to do.
- [x] "the fonts … can just be a dropdown": `select.typeface`, with the box for another font behind its last choice.
- [x] "need a visible handle for draggable panels": a bar at the top of the page at the edge and of a floating page (`::before` on the head and `.hold`).
- [x] "Settings panels, all panels and windows need an X button": `button.x` in the settings' top line, "Close" in the page's head at the edge and beside, on what floats; always in sight (`.act[aria-label="Close"]`).
- [x] "Still need a hexcode input for the color chooser": it was there, looking like plain words; it is a box named Hex with "Apply".
- [ ] "need only the thing you open to open, panels not to get in the way of each other, and the outline not to get in the way of the rest of the computer": the settings alone is the first of it. Ask for the next cases by name as they are met.
- [ ] "UI could use a little more color/shade/tone differentiation by default, applied to every theme as a formula … Do this as a test and let me see a screenshot before committing it": tried apart, shown, not committed.
- [x] "need a small tooltip labelling each button": the signs over a page say what they do when the pointer rests on them (`ui/tip.ts`; the system's own are not shown in a window that is not in front). Not seen in the app on a Mac
- [x] "The outline is an item"
- [x] "Gifs and webms autoplay for sure, and videos autoplay on mute and loop"
  Wherever one stands: in a line, in what one reads, among everything kept, in what a name shows, and in a page that leaves as a web page. A GIF that was made to stop goes on too. Pressed, a film is heard, from where it is; out of sight it rests, and goes on from there. Of more films than a computer can keep up with, those nearest to the pointer play. A switch under Aa keeps all of it still.
- [x] From the second Outline: "Anchor a detachable sheet to the tray, fade on blur and let clicks pass through on demand"
  A sign in the menu bar or the tray leads to all of it, and a dot at it says that something new came. Its menu can put away the names at the side; then the sign and the keys are the way in. When one turns to another app, the page goes back to the side, grows faint or stays as it is: Aa has the choice. While ⌘ or Ctrl is held over it, presses go through to what is beneath.

- [ ] "1,000,000x where we're at now in terms of usability, user experience design thinking and affordances eg matuschak, papert, etc"
  So far: a number in a line can be pulled, and what is worked out from it follows; lists and tables add themselves up; a turtle that draws in a line, and can be taught words; a line one wants to remember comes back, ever more rarely; at the foot of an outline, what names it; an outline that shows how it all works, to be tried in place.

## With a phone

"to allow possible syncing with a phone? would an ios pwa or app be able.to fast sync files through icloud drive with desktop apps, would the all.be able to fast write to.the file to edit it without continuous user permission? locally between apps.its a way of networkless sync, across deviced it uses cloud"

| On the phone | Its files in iCloud Drive | What it asks |
| --- | --- | --- |
| A web app put on the home screen (PWA) | No. Safari gives a page no folder, and Apple is against it | |
| An app of its own | Yes: it can remember a folder that was chosen, add files there and change them | Once, for the folder. It can be taken back in the settings |
| A text editor that can open a folder from Files | Yes, now: each page is a text in `Pages` | Once, for the folder |
| A shortcut | It can put a file in a folder set beforehand | |

- [x] Each page is a text in the folder. What is written there is on the page, on every computer, also when both were written in at the same time
- [ ] Tried with a real iPhone and real iCloud Drive: how soon a file comes, each way; whether the editors leave the last line of a text be. Until then only a made-up cloud has been tried, which brings files late, in any order and twice
- [x] What is put into the folder `In` is taken in, on the day it was written: pictures, recordings, addresses, words. On an iPhone: Share, then Save to Files. A folder in there is the outline called that. It is on its page after 15 thousandths of a second when it says itself that it is whole, as pictures and films do; words after a seventh of a second
- [x] A clip: one small file in `In` that says what it brings, where that is from, what one thought of it, and which outline and heading it goes to. A shortcut on a phone can write one, any script, any app: [WIRE.md](WIRE.md)
- [ ] That shortcut itself, made and tried on an iPhone: from the share menu, with the outlines to choose from
- [ ] Of two versions of a file iCloud shows one and hides the other. What is in the hidden one is to be taken in too (on a Mac: `NSFileVersion`)
- [ ] On macOS 12 and 13 a file that was not brought yet is only a name (`.name.icloud`). It has to be asked for
- [x] Photographs as the iPhone takes them (HEIC), and scans (TIFF): the system makes a copy the window can draw. Tried with scans on Linux; on a Mac it is `sips`, and not tried yet
- [ ] An app of its own. The window as it is, in a small frame of the phone's own: it holds everything in its own memory already, and asks for the rest at `/api/…`. The frame answers that, reads the logs in the folder and adds to one of its own. To be made for it: the part of `core/store.ts` that reads and writes files apart from the rest, which is Node's now; signs large enough for a finger, a row of them over the keyboard; a place in the share menu

## Changed on the way: the first idea, and the one that took its place

The first is kept here in case it turns out to have been the better one for something.

| What | First | Now, and why |
| --- | --- | --- |
| The tabs at the side | A slim rail with boxed tabs and small icons | Only the names, each with its own colour tight behind it, a line beside the one that is open: "still just the text w that styling at its base" |
| The page | Lines on paper, panels a shade darker the further back they are | The same, and with the paper turned down to nothing, each word on its own colour over a picture or whatever is behind: "all the no background mode with background-color css with no padding should be togglable and abound" |
| A colour behind words | On paper with a little room around it and soft corners: the tabs, the names in a line, the marks, the menus | As wide and as high as the letters, square, and nothing more, wherever it is; only a page, a card or a panel has room of its own. `test/page.mjs` measures it: "Background-color css on text has no padding, even on ui tabs" |
| What a piece remembers | Shown at the piece as soon as it was opened | A small number; pressed, the older notes come in among the new, dated: "older notes dont show by default , but theres an indicator" |
| How the parts of the app talk | Requests to this computer's own address | The app's own way inside it, shared files between apps, and a socket file only this account can open: "completely local syncing with no network" |
| Taking something off the side | Dragged the way the system drags a file | In the hand at once as itself, and it stays where it is let go: let go of over a browser, a file dragged by the system would have been opened by the browser |
| What is caught in another app | It goes to today | It goes to where the pencil was put down last, one after the other; that page's tab has a line under it. After half an hour, or with nothing open, today |
| Text copied from a page | One quote, with its source | A passage is still that. Text with headings, lists or more than three paragraphs is an outline one can go on working in, and the page it is from stands after it |
| Links kept on something | Lines among the others | In their place by time, set a little apart, and as a list of their own. Let go on a picture, a line or an outline's name, a link belongs to that: "somewhat separated, both chronological … but available as a list on their own" |
| Headings | Typed with `#`, or by keys | Any text becomes an outline, pasted, sent or dropped; Tab and Shift-Tab go through headings and points alike, and a heading carries its section: "without having to fuss with creating the outline format" |
| Notes on a PDF | Under its last page, or on its face as on a picture | Between its lines: the sheet opens right under the words, exactly where nothing is printed, and closes again when the note is taken away. On its face still, where there is no print: "everything can be annotated in a seamless and free way" |
| Marking words one reads | Select them and write; a mark was always a note | The same, and Enter on selected words only marks them; what is typed next, or later on the mark, is said about them |
| Looking something up | The real web opens beside the page | In one's own browser, always (30 December 2026); before that: the same where there is room for it, with Outline open large. From the narrow sheet at the edge it opens in one's own browser; a name at the edge keeps what was looked up, and one press leads back to it |
| A page one takes from the web | Asked for again, by its address | Asked for again, by its address; sent by the browser's extension, as one saw it there (the web pane that kept it so is gone, 30 December 2026). Before: kept as one saw it, so a page behind a login, or one that is drawn by a program, is kept with its words |
| The sheet's scroll bar | At its inner side, between the words and the tabs | Outside it, on the side away from the tabs, floating over whatever is there; held, it goes with the hand. Nothing stands between the words and the tabs: "floating just outside the outside edge" |
| How tall the sheet is | Always as tall as the screen | As tall as what is on it, beginning beside the tabs, until that is as tall as the screen and scrolls. A sign in its head makes it as tall as the screen, always; pulled at any side or corner it is as large as one wants. Under it, the other app is seen and gets the press |
| Today at the edge | With the days before it above | While the sheet is as tall as what is on it, today alone; the days before it are there as soon as one goes up |
| An outline's tab let go on another outline | All its lines stood there as well, one by one | The outline itself stands there, as one line that can be opened in its place: "The outline is an item" |
| Moving lines at the edge of an outline that stands open in another | The keys stopped there; only dragging took a line across | The same keys as for any item: Tab puts a line into it, Shift-Tab takes it out, and what is under it goes along |
| Enter at the end of a line that has others under it | A line after all of them | A line right under it, before the others, where one is looking. With what is under it folded away, a line after it |
| What another app sends | To today, or to a page it names | The same, and to `here`: where the pencil lies, one after the other, as what is caught in another app |
| What came while one was elsewhere | Shown for a moment beside the name of its page | The same, and that name keeps a small mark until the page was looked at, also over a night. Rested on, it shows what is new and under which heading; pressed, the page opens there |
| Which file an outline is | One, which every program writes | Two kinds. The logs are what counts: each program only ever adds to its own, so no cloud has to choose between two of them. The text beside them is for other editors: held against what was last written there, so that two can write at once and neither is written over |
| Finding what was collected | By the outline it was put in, by day, by asking | Also by where it is from, by time, by kind, on shelves: "optionally by source, time collected, media type/kind" |

## Seen while working, not done

- [x] At night a PDF's print is light on dark, and its photographs stay as they are, with whatever is printed on them. Scans, charts and formulas that are pictures turn with the letters. Told by what a picture is made of: one that is mostly like white paper is print. So a thing photographed on a white ground still looks like a negative
- [x] (No longer so: the web opens in one's own browser, 30 December 2026.) A site that signs one in through a second window cannot do that in the web beside, where that window opens in place: "Open it in your browser" is the way round it
- [ ] A quote from a page that only one's own browser can open is signed with a name made from its address, until the browser extension tells the title. An extension can now: it has only to send it
- [ ] The line to an extension was tried with Chromium on Linux. Not yet on a Mac (where the system may ask once whether the browser may see the folder Outline's own program lies in), on Windows (there it is written in the registry), or with Firefox, Orion, Brave, Arc and Vivaldi, whose folders for such programs are known from what others wrote about them
- [ ] In the outlines that are the hub's as well: it has no word for how large a line's words are, so nothing is seen of that there; and what is written here on a card of one of its notes stays here
- [ ] Two computers with Outline, and the hub, all in the same line within the same moment: a word that the hub replaced can stay beside what replaced it. In about one of fifty of the densest made-up histories, and never with one computer
- [ ] A table that is changed on two computers at the same time: the later one's stands, all of it
- [ ] In the notes that are the hub's as well: a note there is on one quote, so of words marked on a line under another line nothing is seen; an outline or a day that is named in one is only words there. And one that was changed there after it was taken away here, before the hub had heard of that, stays there and is not here
- [ ] Words dragged by hand out of the hub's own page do not say on Linux where they are from. Sent with its “Send to outline…” they do
- [ ] On a Mac, how soon a line let go over the desktop floats there: the system may first let it glide back
- [x] When two change the same line while neither knows of the other, what both did is there. Where both put something else for the same words the later one stands, and the other is shown under the line until one is chosen. It is told by what the logs say, not guessed from the time, so it holds when one of them was shut for weeks. Who still has an older Outline is treated as before: the later one stands
- [ ] A line that is written on in a page's file, with another editor, while three or more write there at once stands twice now and then
- [ ] Of the things in a line (pictures, files) that two put in at the same time only the later one's are there; the other's are in the line's past
- [x] With a finger, on a screen that is touched: what else shows only under a pointer is there from the beginning, and what one presses is larger than what is seen of it. Tried with a browser that takes a finger's part, not yet on a real tablet
- [ ] With a finger still: a row of signs over the keyboard for what the keys do (in and out, a point, a box, a link), and dragging, which was not tried
- [ ] A film that is only on the web (on YouTube, or of more than 400 MB) is a picture until it is pressed
- [ ] A desk that other windows lie over completely goes on playing its films on Linux, where nothing says that it is covered. On a Mac and on Windows the browser in it should know; not tried
- [ ] Films were tried in the app and in Chromium. Not yet in Safari or Firefox, with the page in a browser

## After Outline itself, in the words it was asked for

- [ ] "And annotation engine as the anno engine of course! But let outline evolve the anno engine to be what it needs , anno engine is still in development and evolution anyway. Also anno engine ext repo should work with the wite, and focus-aidd"
- [ ] "Interface from cs-learning to Outline is important, and may be tricky since cs learning is currently a pwa and not a desktop app. Considering making it a desktop app but lmk tohughts on that, were making the whole suite 1,000,000x smoother and more usable"
- [ ] "Pip-mediaplayer helps keep up with it, keep relevant videos of a given outline in view"

## From the list of the first Outline, what is not here

That list is in `groundfloor/to-do.md` on the branch it was made on. Most of it is here by now. These are not:

- [ ] A shelf of finds: several possible sources for one question wait under it, and one or two are kept. To be known first: does one usually keep one or two, or most?
- [ ] A heading's pictures in the hub's full viewer, and a heading's films as a list in the media player. Each of those would have to take such a list
- [ ] From the browser's extension: “Add to Outline” on a right-click, with no standing access to any site; the outline in the browser's own side panel, beside the page; a **+** on each result of a search
- [ ] A clip from the app that watches the clipboard. It can send one already, by a file in `In` or over the wire: [WIRE.md](WIRE.md)

## Ideas for later, in the words they were given

- [ ] "Idea for later: Also can we embed videos and tweets, whatever else, basically it takes embed code wherever they are given, youtube, x, soundcloud, anything and renders them properly / 1,000,000x usability than the default for something like this, dont change the whole rebdering rules just for the embed to work, they can be siloed but not in a way thats going to cause issues or incapabilities for other elements to work with or around it later"
  How it would fit what is here: embed code pasted or dropped becomes a thing like any other (its address, title and picture), so it can be dragged, resized, written on, put in many outlines and exported before it ever plays. Only the inside is siloed: a sealed frame of its own, opened when it is pressed, that cannot reach the page. The page's own rules stay as strict as they are.
