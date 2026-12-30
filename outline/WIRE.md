# The wire

How the programs on one computer talk to each other, with nothing in between: no network, no port, no browser, no window that has to be in front. Outline answers on it. Any app that opens a socket can use it, in any language.

A film player puts the moment one is at on the page one is writing on. An extension keeps the words one marked, on the page they are from. A program that watches what one works at asks which outline is in sight, and shows its films. A script puts a line on today.

## In a minute

From a terminal, with [`start.mjs`](start.mjs) called `outline` (`npm link` in this folder does that):

```
outline put buy milk
outline put --to Gears --url https://youtu.be/… the part with the clutch
outline find big wheel
outline read Gears
outline follow open
```

`outline help` has all of it. It is enough for a script, and for any app that can start another program.

For an assistant that speaks the Model Context Protocol, `outline mcp` is the same: it can find, read, put, change and open. In Claude Code:

```
claude mcp add outline -- node /where/it/is/outline/start.mjs mcp
```

An app that is open for long has a line of its own, and gets its answers sooner. This is all it takes, in Python:

```python
import json, os, socket

def outline(message, app="example", name="An example"):
    """Ask Outline something, and get its answer."""
    wire = os.environ.get("WIRE_DIR") or os.path.expanduser("~/.wire")
    with open(os.path.join(wire, "outline.json")) as f:
        key = json.load(f)["key"]
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(os.path.join(wire, "outline.sock"))
        for m in ({"i": app, "name": name, "key": key}, {**message, "n": 1}):
            s.sendall(json.dumps(m).encode() + b"\n")
        for line in s.makefile(encoding="utf-8"):
            answer = json.loads(line)
            if answer.get("n") == 1:
                if "error" in answer:
                    raise RuntimeError(answer["error"])
                return answer

at = outline({"do": "put", "to": "Gears", "text": "What the hand has turned, the head can use"})["at"]
print(outline({"do": "read", "at": at})["lines"][0]["text"])
```

In JavaScript or TypeScript, take a copy of [`core/wire.ts`](core/wire.ts). It needs nothing but Node, and does the rest of what is below as well: it answers, follows, finds apps that come later, and leaves messages for those that are closed.

```ts
const wire = new Wire({ app: 'player', name: 'PiP Player', start: ['/usr/bin/player'], takes: ['put', 'open'] }, (message, from, name) => {
  if (message.do === 'put') return play(message);
});
await wire.start();
await wire.ask('outline', { do: 'put', to: 'here', url: film, t: 83, text: 'the clutch' });
wire.follow('outline', 'open', ({ at, here }) => show(at));
```

## What goes over it

One folder, `~/.wire` (or `WIRE_DIR`), that only its owner can open. Each app has three files there, by the name it goes by: small letters, digits and `-`, a letter first, up to 31 in all. Names that begin with `ext-` are those of a browser's extensions.

| File | |
| --- | --- |
| `player.json` | Who it is: `app`; `name`, for people; `start`, the program that opens it with what comes after it; `takes`, what it can be asked to `do`; `key`, made anew each time it starts. Written after the socket is there |
| `player.sock` | Its socket, while it is open. On Windows a pipe: `\\.\pipe\wire-` and the first 24 letters of the SHA-256, in hex, of the folder, a line break and the app's name |
| `player.jsonl` | Messages left for it while it was closed. It takes them, and the file is gone |

Everything is JSON, a message on each line, in UTF-8, up to 16 MB. A file never goes over the wire. Its path does, and whoever takes it makes a copy of its own.

1. Whoever opens a line says first who it is and gives the key of the other, from its `.json`: `{"i":"player","name":"PiP Player","key":"…"}`. Without the right key the line is closed.
2. From then on both ends can ask. A question has a number of the asker's own: `{"do":"put","text":"…","n":7}`. The answer has the same: `{"at":"n:…","n":7}`, or `{"error":"what went wrong, in words","n":7}`. Several can be on their way at once; what one app puts, changes and takes back is done in the order it was sent. Without a number no answer is given.
3. `{"do":"follow","what":"open"}` asks to be told. What was said last comes at once, and then each time something is said: `{"on":"open","value":…}`. `{"do":"let go","what":"open"}` ends it.
4. For an app that is closed, the message goes at the end of its `.jsonl`, with `"i"`: who sent it. When it should not wait until a person opens it, start the program in `start`.

## What Outline can be asked

**A page of the web is not fetched because you put it** (since 30 December 2026). `put` with a `url`, or a `quote` with its `from`, makes the item at once from what you sent: words, `title`, `by`, `about`, the address, and the small picture in `data` or `picture`. Outline asks the page's site nothing; so send the title and the picture, for nothing is looked up. The person is asked in Outline, "Keep a copy of this page?", when a window of Outline is in sight, and the page is fetched if they say so (or at once, if their settings say "Always keep a copy"). A picture, a film or a sound (`src`, `what`) is fetched as before. `read` at an address still answers what is kept of it; `text` of a page that was not kept is empty. `by` and `about` as you sent them stay when the page is kept later. A PDF or a file put by its address waits the same way (it is not passed on from its site to be shown), and of a page sent whole nothing it names is fetched.

A **place** is the name of an outline, a day (`2026-12-26`), `today`, an address on the web that something was kept from, or an address of Outline's own, from another answer: `l:` an outline, `d:` a day, `n:` a line, `t:` a thing (a picture, film, sound, page, document, or a passage of one). These stay the same for good, on every computer.

`here` is where the person is writing: after the line their pencil lies on, one after the other; or at the end of the page in sight; or on today, when there is none. It is right for what someone does this moment, by pressing something in another app. What happens by itself belongs to a place of its own.

### Saved for later

What is sent with no outline chosen is **saved for later**: it is in no outline, and the person finds it in the Library under “Saved for later”, grouped by date, source or kind, until they move it into an outline. It is always there to send to, and it is the first of `places`:

```json
{ "at": "d:2026-12-30", "name": "Saved for later", "later": true, "used": 1798624200000, "heads": [] }
```

- `later: true` marks it; `name` is always exactly `Saved for later`; `at` is the day it stands on today (`d:` and the date), which changes at midnight, so send by the name or leave `to` out rather than keep the `at`.
- A `put` lands there when `to` is absent, or is `"Saved for later"` (any case; `saved-for-later` too), `"today"`, or a `d:<date>`. It answers `page: "d:<date>"` and `name: "Saved for later"`. No outline is ever made by that name.
- `here` has `later: true` and `name: "Saved for later"` when the person is writing in no outline.
- With `most: 1`, `places` is that one alone.
- Everything said of the thing is kept with it and shown there: `url`, `src`, `title`, `by`, `about`, `kind`, `from`, `when`, and the app that sent it.
- An Outline from before 30 December 2026 lists the same place as `{ "at": "d:<date>", "name": "Today" }` with no `later`, and makes an outline called “Saved for later” when sent that name: to such a one send `to: "today"`. Any place whose `at` begins `d:` is this one. A newer Outline that finds an outline so made empties it into Saved for later and puts it away.

### `put`

Adds something, and never changes what is there. Answers `at` (the line), `thing` (if there is one), `page` and `name`. When something of a passage was not kept as it was sent, the answer also has `cut`, a list of what: `"quote"` (its plain words were cut at 100,000 characters), `"quoteMd"`, `"turns"` (left out whole as too long; the passage is there in its plain words). Without `cut`, all of it was kept. (Before 30 December 2026 the answer never said so.)

| | |
| --- | --- |
| `to` | Where: at the end of a place, or under a line. Without it, **Saved for later** (below). An outline there is none of yet is made; so is a page of the web |
| `under` | A heading there, by its words, or by its name in `places`. Without it, or when there is none like it, the end of the page |
| `text` | Words. Several lines become several, and signs before them are read: `- [ ] bread`. With an `id`, or said about a thing, they are one line, unless `lines: true` |
| `md`, `html`, `rtf` | The same from Markdown, a web page or rich text, with its headings, lists, tables and pictures |
| `file`; `data`, `name`, `kind` | A file by its full path, or what is in it, in base64, with its name and MIME type. `move: true`: it was made for this and need not be copied |
| `url`, `src`, `about` | A page, picture, film or sound on the web; `src` is the picture or film itself, where that is not the address people know; `about`, what it says of itself. `data` with it is a picture of what it looks like: kept as sent, and drawn in the page as a picture (in its own proportions, the column's width at most) when it is 200 pixels or more across, so send it as large as it should be seen (ig-rb-ext sends 900 at most); smaller, it stands small beside the name |
| `quote`, `from` | Words taken from a page, and `{ url, title, by }` of it. The words are plain text, at most 100,000 characters: longer, they are cut there (never refused), and the answer says `cut: ["quote"]`. The page is not fetched: say its `title` and `by`, which is all Outline will know of it until the person keeps a copy |
| `quoteMd` | Only beside `quote`: the same passage as Markdown, as it was formatted where it was taken (links as `[words](address)`, bold, italic, struck, code, headings, lists, block quotes, code blocks, tables). At most 60,000 characters; longer, it is left out whole and the quote is its plain words: the put still succeeds, and its answer says `cut: ["quoteMd"]`. See “A passage with its formatting” below |
| `turns` | Only beside `quote`, of a chat: `[{ "role": "user" \| "assistant", "by": "You", "md": "…" }]`, at most 60 with 60,000 characters of `md` in all (more: left out whole, and the answer says `cut: ["turns"]`). Two or more are drawn as a chat, each turn under its `by`; one alone is not, and `quoteMd` is drawn |
| `title`, `by` | What the thing is called, and whose it is |
| `t`, `end` | The moment of a film or sound that `text` is about, in seconds, and where it ends |
| `spot` | Where on `to` this is written: `{ exact, before, after }`, words of a page with a few around them; `{ x, y }` on a picture, from 0 to 1; `{ t }` in a film |
| `tint`, `about` | Of a `quote`: the colour it was marked in where it was found, `#cfe0f5`, and what that means there, “Question” |
| `here: true` | The person chose this place just now. From then on it is `here`, for every app and for Outline itself |
| `as: "outline"` | All of it is an outline of its own, called `to` or by its first heading |
| `id` | What you call it, by any words. It is put once, however often it is sent, also on two computers. Was it taken away here since, the answer is `gone: true`, and it stays away |
| `again: true` | The person asks for it once more: what has this `id` and was taken away here is back, where it goes now |
| `when` | When it was made: `2026-12-26T09:30:00Z`, or thousandths of a second. The same `id` sent with a later one changes the words, unless a person changed them here since |


### A passage with its formatting

Since 30 December 2026. `quote` is the passage as plain words, as before: it is what is searched, what `spot` finds again in its page, what a line's name is cut from and what “Copy” gives as plain text. Beside it Outline reads two more names, on `put`, on `carry`, and in the folder's list (`outline-sent/1`, an item of `kind: "text"` that has an `href` or a `from.url`):

| | |
|---|---|
| `quote` | A string of plain words. The first 100,000 characters are kept, the rest cut; the answer to the `put` then has `"quote"` in `cut`. (By the folder nothing answers: keep to the limits.) |
| `quoteMd` | A string of Markdown, at most 60,000 characters. Longer, or not a string, or only spaces: not taken at all (never cut). Ignored without `quote` (in the folder: without `text`) |
| `turns` | An array of `{ role, by, md }`. `role` is `"user"` or anything else, which is read as `"assistant"`. `by` is a name: control characters and line breaks become spaces, at most 120 characters; empty, it is said as “You” or “Assistant” by the role. `md` as `quoteMd`. An entry without words in `md` is passed over. More than 60 entries, or more than 60,000 characters of `md` together: none are taken |

Both are kept with the quote (`md` and `turns` of the thing, in the log and wherever Outline's data goes: another computer, the hub's file) and go out again when the quote is sent to another app (`put` with `quoteMd`, `turns`). The same words from the same page sent again (the same `quote` under the same `from.url`) are the one quote there is; if that one had no formatting and this one has, it gains it.

**How it is read.** By Outline's own Markdown reader (`core/md.ts`, then `core/in.ts`, called from `core/passage.ts`), set to read words from a page nobody chose:

- What is understood: paragraphs; `#` to `######` headings (drawn a little larger than the words, never as headings of the outline); `-`, `*`, `+` and `1.` lists, one inside another, `- [ ]` and `- [x]`; `>` quotes; fenced and indented code; `---`; tables with a `| --- |` line; `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` (not `==marked==`: two signs of equality are words in a page's own text); `[words](address)`; `<https://…>` and an address written out; CommonMark's backslash before a sign makes it a letter.
- **A line break inside a paragraph is a line break** (not a space).
- **Nothing in it is HTML.** A tag (`<b>`, `<img …>`, `<script>`, a comment) is shown as the letters it is written with.
- **A link leads only to `http://`, `https://` or `mailto:`.** With any other address (`javascript:`, `data:`, `file:`, a relative one) the link is only its words. Pressed, a link opens in the person's browser; Outline fetches nothing for it.
- **A picture, `![alt](address)`, is not fetched.** It is drawn as its `alt` words (or “picture”) with a small **Show picture**; pressed, Outline itself asks the address (as it passes on films and pictures: no cookie, no referrer, and the window never goes there). Only `http(s)` addresses; a `data:` picture is only its `alt`. On a tile, and in what is exported, it is its words (in an export, a link to its address).
- A formula between `$` is shown as written. A numbered list keeps the number it begins with (`3.`, `4.`: points taken from the middle of a list stay the third and the fourth), in the page and in what is exported.
- **Bounds, so that no page can make it slow** (since the review of 30 December): what is bold, italic or struck ends within 3,000 characters of where it began, and so does a link's `[words](address)`; a quote in a quote, or a list in a list, is read 24 deep and is words beyond that. A passage that cannot be read at all is shown as its plain `quote`.
- A link whose words are of several looks (`[Disk *Utility*'s guide](…)`) is one link. Round brackets in an address are kept as `%28` and `%29`. A link around a picture is the picture alone.
- **Words changed afterwards.** When a person changes the quote's words (in the outline's text file, or the hub does), `md` and `turns` are forgotten with the old words: the quote is then its plain words.
- Reference links (`[a][b]`, `[b]: …`), footnotes and front matter are not read: they are words.

**What Outline does not read of what Marginalia 0.10 sends:** `pictures` (the pictures of a passage are those written in its `quoteMd`; a list of addresses is neither kept nor fetched) and `from.site` (a quote's site is the host of `from.url`). `from.title`, `from.by` and `turns[].by` are shown as text, never as Markdown or HTML.

**Where it shows.** In the page, in the viewer, opened by itself, floating, and on its tile in the Library (there its beginning: seven parts, four rows of a table, nothing in it to press). In exports and on the clipboard: as a quotation holding the paragraphs, table, list and code (web page, PDF, Markdown, and “Copy” as HTML); in Word and rich text, which have no quotation that holds a table, the same parts set in, and the source after them. **Copy as Markdown** (Share or export, of the quote opened by itself; or a right press on a link in it, in the app) gives `quoteMd` as it came, a chat with each turn under `**<by>:**`.

A quote that has neither (from before, or from an app that sends only `quote`) is drawn as its plain words, as always.

### The rest

| | |
| --- | --- |
| `find` | `q`: words, a colour, “last march”, `#Gears`; `most`: so many at most. Answers `hits`, the nearest first, each with its `at`. The documents of the CS Learning hub, which a person finds here too, are not among them |
| `read` | `at` a place. Answers `lines`, each with `at`, `depth`, `look` (`h1`…`h6`, `li`, `ol`, `todo`, `quote`, `code`, `hr`), `text`, `done`, `things`, and `md` when it has marks or leads somewhere. With `as: "md"` it is all one Markdown text; with `as: "things"`, the pictures, films and pages in it, and in the outlines that stand open there, with their files. Of a line it is that line with what is under it. `in` says where else it stands; of a thing there are also its `pieces`, the passages taken from it. With `ids`, the names you gave to what you put, it answers `mine`: those that are still there, each with its `id`, `at`, `page` and `name` |
| `places` | Every outline and today, the one written in last first, each with its headings; and `here`: where the person is writing, by its `at` and `name`, and the heading it is `under`. `hue` is the colour an outline has at the edge of the screen, as an angle: `oklch(.91 .06 <hue>)` behind its name. `most`: so many at most |
| `change` | `at` a line, or `id`, what you called it: `text`, `done`, or both |
| `take back` | `at` what you put there since Outline was opened, or `id` at any time |
| `carry` | What a person picks up in your app this moment, by dragging or copying, in the words of `put`: `quote` (with `quoteMd` and `turns`), `url`, `src`, `title`, `from`, `spot`, `tint`, `about`, `by`, `text`, and of a thing `kind`, `t` and `end`. Nothing is put and nothing is written down; when the same words, picture or link land in Outline within the hour, by a drop or a paste, it knows what they are. With `id`, your own name for it (at most 40 characters, the one you would give it by `put`), the first line it becomes there has the name it would have had by `put`: `read` with `ids` answers it under `mine`, and a later `put` of the same `id` is that line and no second one. While a line of that name stands, nothing else is given the name; one that was taken away comes back, as with `again` |
| `open` | `at` a place, shown to the person where pages are; `as: "desk"`, large; `as: "card"`, over the other apps. With no window open, `waiting: true`, and the next window shows it |

### What it tells

| | |
| --- | --- |
| `changed` | `{ at: […] }`: pages on which something changed, and things and outlines that did, four times a second at most |
| `open` | `{ at: […], here }`: the pages and things in sight, the window used last first, and the page one is writing on. Each has its `at` and `name`; a thing has what `read` says of it |

## What Outline sends

An app that has `put` in its `takes` is offered where a page leaves: “To PiP Player”. It gets what a person sees there, in the same words:

- of a thing: `{ do: "put", kind, title, by, url, src, file, text, … , from: { at, title: "Outline" } }`; of a passage, `quote` and `from` with its page, and `quoteMd` and `turns` when it has them
- of an outline or a day: `{ do: "put", as: "outline", title, md, things, from: { at, title } }`

`from.at` is its address: what the app says about it later can be put back there.

## What is dragged or copied

What a person drags into Outline, or copies and pastes there, comes as the browser gives it: often without the page it is from, and of a picture there is only its own address. An app that is on the wire says more with `carry`, and the drag stays as it was. A web page that has no way to the wire can say it in the drag or the copy itself. In the `text/html` of that stands an element with `data-outline`, and in it what one would `put`:

```html
<div data-outline='{ "from": { "url": "https://example.org/gears", "title": "How gears think" },
                     "spot": { "exact": "What the hand has turned", "heading": "To think with", "slug": "think" },
                     "tint": "#cfe0f5", "about": "Question", "text": "and what of the eye?" }'>What the hand has turned</div>
```

`from` with a `url` has to be there. Of a picture or a link, `url` is where it leads, `src` the picture itself, and `title` what it is called. Other apps show the words and pass over the rest; but whoever they are let go on can read it, so say only what may be known there.

An `id` is not read from there: any page could write one, and so name a line as an app of yours would. The name a line is to have is said by `carry` alone, on the wire, by the app itself. An app's own window may do both: the element in the drag for where it is from, and `carry` with its `id`.

Where it is let go: on the name of a page at the edge, on a heading of it (they come out beside the name it rests on), or, when it rests there a moment longer, on a line of the page itself, which comes out for that and leaves the keyboard with the app it is carried from (not at the screen's edge on Linux, where the headings stay). Between the names of two outlines it goes to the nearer one.

## The folder In

In the folder Outline is kept in there is one called `In`. Whatever is put there is on its page a moment later, and is not in the folder any more: a script, a shortcut on a phone that has the same folder through a cloud, a person with a file in the hand. Outline does not have to be open; it takes it when it is.

- A short text becomes lines, an address the page it leads to, a picture, film, sound or document a thing. It goes to the day it was written on.
- In a folder within `In` it goes to the outline called like that folder, or to that day: `In/Gears/note.txt`, `In/2026-12-27/note.txt`. `In/Saved for later/note.txt` is saved for later, on the day it was written, and makes no outline.
- **A clip** is one JSON file that says more. In it is what one would `put` over the wire, with the same words for everything:

```json
{ "do": "put", "app": "Shortcuts", "to": "Gears", "under": "To think with",
  "quote": "What the hand has turned, the head can use", "from": { "url": "https://example.org/gears", "title": "How gears think" },
  "text": "what a word processor never asks", "when": "2026-12-27T09:30:00Z" }
```

`app` says who sends it. What is in a file goes along as `data`, in base64: a clip cannot name a file on this computer, since others may write in the folder too. With an `id` it is put once, however often it is sent, also when it came over the wire as well. What there is to send to stands in the menu that is described below.

Call it as you like, with `.json` at the end; write it whole, or under a name that begins with a dot and then give it its own. What says itself that it is whole, as a clip, a picture or a film does, is taken as soon as it is there; a few words when nobody has gone on writing for a tenth of a second; anything else after a second and a half.

## From an app that can only write files

An extension of a browser cannot open a socket. It can write into a folder that a person gave it once, and that is enough to send by. Everything is in `Shared/Outline` there: a menu that Outline writes, and a list of what was sent, which Outline takes in a tenth of a second later. A person sees it come, beside the name of the page it goes to.

The settings say which folder to give. Outline looks in the one it is kept in, in a `Shared/Outline` beside it or within it, and in that of the CS Learning hub, so nearly every folder a person is likely to choose will do.

### What there is to choose from

`outlines-2-<computer>.json`, written again whenever it would say something else:

```json
{ "format": "outlines/1", "app": "Outline", "name": "Outline on Mac", "at": "2026-12-26T09:30:00.000Z",
  "menu": [
    { "id": "2026-12-26", "title": "Saved for later", "later": true, "at": 1798277400000, "heads": [] },
    { "id": "gears00001", "title": "Gears", "at": 1798277400000, "heads": [{ "id": "g2", "text": "To think with", "depth": 0 }] }] }
```

`at` in it is when that outline was worked on last. **Saved for later is always the first entry**: `later: true`, the title `Saved for later`, its `id` today's date (it changes at midnight). To send there, an item says `"outline": "saved-for-later"` or `"name": "Saved for later"` (either is enough, in any case), or that date as `outline`; it lands on the day of its own `at`, and no outline is made. (Before 30 December 2026 this entry stood last, titled with the day's name and without `later`: an entry whose `id` is a date is this one.) The file may have the outlines themselves too, which whoever only sends can pass over. Another computer and another app may each have such a file there, `outlines-….json` and `hub-outlines.json`: read all of them, and of an outline that is in several take the one with the latest `at`.

### What is sent

`sent-<app>-<which>.json`, one for each browser an app is in, which nobody else writes:

```json
{ "format": "outline-sent/1", "app": "clip", "name": "Clip in Firefox", "extension": "clip@example.org", "at": "2026-12-26T09:31:00.000Z",
  "items": [{ "id": "0c7e1f52-clip", "at": "2026-12-26T09:31:00.000Z", "outline": "gears00001", "name": "Gears", "under": "g2",
              "kind": "text", "text": "What the hand has turned, the head can use", "href": "https://example.org/gears", "title": "How gears think" }] }
```

| | |
| --- | --- |
| `id` | 8 to 36 letters, digits, `-` and `_`. It is put once, on every computer that has the folder, and not again when a person took it off the page |
| `at` | When it was sent |
| `outline`, `name` | From the menu. `saved-for-later` and `Saved for later` for what is in no outline. For a new outline an `id` of your own making, and what to call it: one that has that name already is taken for it. Always send the name too, for whoever does not have the outline yet |
| `under` | One of its `heads`. Without it, the end of the outline |
| `kind: "link"` | `href`, a page, picture or film on the web, and its `title`, `by`, and `text`, what it says of itself. `src` is the picture or film itself; `what` says which it is, `page`, `picture`, `film` or `sound`, when the address does not |
| `kind: "picture"` | `picture`, a file; the page it is `from`, `{ url, title }`; `src`, its own address |
| `kind: "text"` | `text`. With `href` or `from` it is a passage of that page, and `spot` is where it stands there: `{ exact, before, after, heading, slug }`. Without, it is only words. A passage may have `quoteMd` and `turns` as on the line (“A passage with its formatting”) |
| `picture` | `Shared/Outline/pictures/<name>`, a PNG, JPEG, GIF or WebP of up to 25 MB that lies there. Of a link, it is what that looks like. Write it before the list |
| `note` | What the person wrote about it |
| `t`, `end` | The moment of a film or a sound, in seconds, and where it ends |

Write the list whole, beside its place, and then put it there: a browser does so by itself (`createWritable`). What is new goes at the end, and what is some weeks old may be left out. An item that Outline cannot make anything of is passed over; one whose picture is not there yet, or that is dated later than now, waits.

## The same outlines in two apps

Where another app keeps outlines too, as the CS Learning hub does in its Writings, they are the same ones in both: written in one, a line is in the other about a second later. Neither writes into what is the other's. Each has a file in `Shared/Outline` that only it writes, and reads the others'. Ours is the one with the menu; beside that it has all outlines, for as long as there is such an app and the settings say so (“Shared with the hub”):

```json
{ "format": "outlines/1", "app": "Outline", "menu": [ … ], "withheld": [], "knows": ["look", "of", "signs"],
  "pieces": { "gears00001": { "id": "gears00001", "made": 1798277400000, "vers": {},
    "f": { "title": ["Gears", "0001798277400000-0000-mac-a1b2c3"], "state": ["draft", "…"], "outline": [true, "…"] },
    "b": { "g2": { "id": "g2", "parent": ["", "…"], "pos": ["i", "…"], "kind": ["h", "…"], "text": ["To think with", "…"] },
           "g3": { "id": "g3", "parent": ["g2", "…"], "pos": ["i", "…"], "kind": ["li", "…"], "text": ["What the **hand** has turned", "…"] } } } } }
```

Whatever is said of an outline or of a block in it is a pair: the value, and when that was so and who said it. The later one counts, each field by itself, so a block can be moved in one app and mended in the other at the same time. The time is 16 digits of thousandths of a second since 1970, `-`, 4 digits to count what was changed within the same one, `-`, and a name that is the writer's alone. Whoever changes something gives it a time later than all it has seen; a change dated more than five minutes ahead waits.

| | |
| --- | --- |
| `kind` | `h` a heading, `p` a paragraph, `li` a point, `q` a quote, `pic` pictures, `e` a card |
| `parent`, `pos` | Under which block, `""` for none; and where among those, by letters and digits that sort so, then by `id`. What follows a heading stands under it, and so does a smaller heading |
| `look` | `ol`: a point with a number |
| `text` | Markdown: bold, italic, struck, `==marked==`, code, links. `\[ \] ` or `\[x\] ` at the beginning of a point is something to do. A paragraph that is all of it `---` is a line across, one that is all of it between two rows of three backticks is code, and one that is a table is a table |
| `of` | What the words were made of, with the same time as `text`: see below |
| `pics` | `[{ path, alt, w, h }]`, files in the workspace. One of ours is copied to `Shared/Outline/pictures` |
| `emb` | What a card is of: `{ kind: "link", href, docTitle, text, pic }`, or what the other app keeps there; that stays as it is |
| `gone` | Taken out. A block is never left out of the file for that, or another app would bring it back |

An address among words that begins with `#writing=` leads to an outline that is in both, by its `id`; with `&line=` and a block's `id`, to that line.

**When both write in the same line** before either has heard of the other, what both wrote is there, and where both put something else for the same words the later stands and the other is kept beside, to choose from. For that each says what its words were made of:

```json
"g3": { "id": "g3", "text": ["What the old hand has turned well", "0001798277460000-0001-both-1k2j3h"],
        "of": [{ "all": ["0001798277400000-0000-mac-a1b2c3", "0001798277430000-0000-hub-x9y8z7"],
                 "was": [["What the old hand has turned", "0001798277430000-0000-hub-x9y8z7", []]],
                 "or": ["What the left hand has turned well"] }, "0001798277460000-0001-both-1k2j3h"] }
```

| | |
| --- | --- |
| `all` | One mark for each writer: all that one wrote until then is in these words |
| `was` | A few earlier versions as they were, each `[text, its mark, its own "all"]`. The newest that both know is what the two are held against |
| `or` | Other versions for the same words, at most three. Whoever chooses one writes the words anew, without it |

Two that put the same versions together come to the same words, under a mark that is made from those words (`both-…`): so they do not go to and fro. How it is done is in [core/met.ts](core/met.ts) and [core/both.ts](core/both.ts); an app that shares outlines this way has to do it in the very same way. One that does not leaves `knows` out: it is told only what it can read, without `look`, `of` and marks, and of two changes to the same words the later one stands.

A file is written whole under a name that begins with a dot, and then given its own. What one app has no word for stays as it was when the other changes the words: how large a heading or a letter is. Of what is locked in the hub nothing is said, neither what it is nor what it is called: such a block has only its place, and its `id` stands in `withheld`, so that nobody takes it for taken out.

## Notes on the same document, in two apps

What one writes in Outline on a document of the hub's is a note there, on the same section or the same words; what becomes of it there is so here; and a section that is sent from there opens here, with the pencil on it. That goes by two files in `Shared/Outline`. An Outline writes `outline-<who>.json`, each one its own:

```json
{ "format": "outline-notes/1", "app": "Outline", "name": "Outline on a Mac", "writer": "mac-a1b2c3", "at": "2026-12-24T10:16:31.000Z",
  "notes": [{ "id": "firstline1", "at": "2026-12-24T10:15:00.000Z", "edited": "2026-12-24T10:16:30.250Z", "kind": "note",
    "page": "gears.html", "doc": "Books/gears.html", "title": "Gears", "heading": "To think with", "slug": "to-think-with",
    "quote": "", "before": "", "after": "", "text": "What the **hand** has turned\n- and the foot" }],
  "removed": [{ "id": "secondline", "at": "2026-12-24T10:12:07.114Z" }],
  "seen": "2026-12-24T10:14:51.900Z" }
```

| | |
| --- | --- |
| `id` | 8 to 36 letters, digits, `-` and `_`. It stays with its place: put elsewhere, a note is another one, and this one is `removed` |
| `at`, `edited` | When it was begun, and when it was changed last, here or there: the later words count. More than five minutes ahead, it waits |
| `doc`, `page`, `title` | The document: its path in the hub's folder, the name of its file, what it is called |
| `heading`, `slug` | The section it is in, by the hub's names for them; empty for the document as a whole |
| `quote`, `before`, `after` | The words it is on, if it is on some, and up to 24 letters on either side of them, without the spaces |
| `text` | Markdown. An address without `https:` is a path in the hub's folder; a picture of ours lies in `Shared/Outline/pictures` |
| `removed` | What was taken away, and when. It is said for 90 days |
| `seen` | The `at` of the section that was opened last |

The hub writes `hub.json`:

```json
{ "format": "outline-hub/1", "at": "2026-12-24T10:16:32.000Z",
  "now": { "at": "2026-12-24T10:14:51.900Z", "page": "gears.html", "doc": "Books/gears.html", "title": "Gears", "heading": "To think with", "slug": "to-think-with",
    "quote": "", "before": "", "after": "", "sections": [{ "text": "Gears", "slug": "gears", "level": 1 }] },
  "notes": [{ "id": "firstline1", "state": "section", "of": "2026-12-24T10:16:30.250Z" }] }
```

| | |
| --- | --- |
| `now` | What a person sent to be written on: a section, or the words in `quote`. It opens once, in whichever window of Outline is there, or as soon as one is; not when it was sent more than twelve hours ago. `sections` are all headings of the document, for a computer that does not have it |
| `state` | Where the note is there: on its `words`, `near` them, in its `section`, on its `page`; `nopage` when the hub does not have the document, `removed` when it was taken away there |
| `of` | The `edited` that this is an answer to |
| `edited`, `text` | Only for as long as the words there are later than those in our file |

A note is what was written at one spot in one go, with all that is under it. Marked words begin another; so does coming back to the spot after three hours. Changed there, it is changed here line by line: what was written here in the meantime stays, and so does what its text has no word for, such as how large some words are. Taken away on one side, it is on the other; but when more than five are taken away there at once, Outline asks first, in its settings. Of what is locked in the hub nothing is said.

More than one app can write such a file: the first Outline does, and any of yours could. What is in it is here as well, as lines at the same place, under the `id` it has there, so for the hub it is one note, whoever says it. Changed in that app, or taken away there, it is so here. What was changed here since stays, and is said in our file from then on, with a later `edited`: so of two files that have a note, the later one counts. An app that does not know where a page lies leaves `doc` empty: then the note goes by `page`, the name of its file, as long as only one document is called so.

On several computers with the same lines, each note is said by one, the one it was changed on last. For that there is more in our file, which another app passes over: `lines`, `thing`, `spot` and `own` in a note, `on` in what was removed, and `over`: which notes of other apps are here, and in what version.

## From a browser's extension, on the wire

An extension can also talk to Outline itself: it needs no folder, hears where one is writing, and has its answer after a thousandth of a second. A person lets it in, in Outline's settings where it is kept: by the id that the browser shows for it, or, when it sends by a list already that says its `extension`, with one press there. From then on the browser starts a small program for it (*native messaging*), and what the extension says goes over the wire.

This is all it takes, with `nativeMessaging` among the permissions:

```js
let line, count = 0;
const asked = new Map();

/** Ask Outline something, and get its answer. */
const outline = (message) => new Promise((done, fail) => {
  if (!line) {
    line = chrome.runtime.connectNative('outline.wire');
    line.onMessage.addListener(({ n, error, ...answer }) => {
      const who = asked.get(n);
      asked.delete(n);
      if (error) who?.fail(new Error(error)); else who?.done(answer);
    });
    line.onDisconnect.addListener(() => {
      const why = chrome.runtime.lastError?.message ?? 'The line was closed';
      for (const who of asked.values()) who.fail(new Error(why));
      asked.clear(); line = undefined;
    });
    line.postMessage({ name: 'Clip in Chrome' });
  }
  asked.set(++count, { done, fail });
  line.postMessage({ ...message, n: count });
});

const { here, places } = await outline({ do: 'places' });
await outline({ do: 'put', to: 'here', id: 'mark-0c7e1f52', quote: 'What the hand has turned, the head can use',
  from: { url: 'https://example.org/gears', title: 'How gears think' }, spot: { before: 'So. ', after: ' And' }, text: 'so' });
await outline({ do: 'change', id: 'mark-0c7e1f52', text: 'what a word processor never asks' });
```

An extension is open to every page one visits. So it can do less than a program on the computer:

| | |
| --- | --- |
| `put` | With all that is said above but `file`, `move` and `rtf`: what is in a file goes as `data`, up to 48 MB. With `url`, `data` is a small picture of what that looks like; `about` is what it says of itself; `kind` says what it is, `page`, `picture`, `film`, `sound` or `pdf`, when the address does not. Answers `at`, `thing`, `page`, `name`, and `cut` when part of a passage was cut or left out (see `put`): also while Outline is closed and the put waits |
| `change`, `take back` | What it put there itself, by its `id` |
| `places` | Saved for later first (`later: true`, see “Saved for later”), then the outlines, each with its headings and its `hue`; and `here`, where the person is writing: `at`, `name`, `hue`, and the heading that is `under`. `most`: so many at most |
| `read` | `at` an address on the web: what is kept of it (`thing`), the passages and parts taken from it (`pieces`), each with its `spot` and the pages it stands on (`in`). Not what the person wrote about it. With `ids`, what became of what it put there itself: `mine` |
| `carry` | What is dragged or copied this moment, in the words of `put` without `to` and `data`. Nothing is put. When the same words, picture or link then land in Outline, by a drop or a paste, it knows which page they are from, where they stand on it and how they were marked there. It may say `id` (at most 40 characters: exactly the `id` the same thing would have by `put`), and of a thing `kind`, `t` and `end`: the first line laid for it then has that name, so `read` with `ids` answers it under `mine` as if it had been put. With a line of that name there already, nothing is named again |
| `open` | `at` a place; the page comes out |

Where the next thing goes is then the same for every extension and for Outline: a button can say “→ Gears” from `here`, in its `hue`, and what is chosen instead goes with `here: true`, so that the next one finds it there.

While Outline is closed, `places` answers with what there was when it was open last, and `closed: true`; `here` is today; what is put, changed or taken back waits for it, and the answer is `waiting: true`; `open` starts it.

Keep a thing until it is answered. When there is no line, because the extension was not let in on this computer, put it in the list in the folder: with the same `id` of 8 to 36 letters, digits, `-` and `_`, it is there once, whichever way it came, and both ways. Say in the list which extension it is, so that a person can let it in with one press: `"extension": "<its id>"`, beside `app`.

Firefox and Orion start such a program for an extension that has an id of its own in its manifest (`browser_specific_settings.gecko.id`); Chrome and the browsers made from it give one that is not from their store another id wherever it lies, unless its manifest has a `key`.
