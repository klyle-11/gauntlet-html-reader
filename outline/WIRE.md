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

One folder, `~/.wire` (or `WIRE_DIR`), that only its owner can open. Each app has three files there, by the name it goes by: small letters, digits and `-`, a letter first, up to 31 in all.

| File | |
| --- | --- |
| `player.json` | Who it is: `app`; `name`, for people; `start`, the program that opens it with what comes after it; `takes`, what it can be asked to `do`; `key`, made anew each time it starts. Written after the socket is there |
| `player.sock` | Its socket, while it is open. On Windows a pipe: `\\.\pipe\wire-` and the first 24 letters of the SHA-256, in hex, of the folder, a line break and the app's name |
| `player.jsonl` | Messages left for it while it was closed. It takes them, and the file is gone |

Everything is JSON, a message on each line, in UTF-8, up to 16 MB. A file never goes over the wire. Its path does, and whoever takes it makes a copy of its own.

1. Whoever opens a line says first who it is and gives the key of the other, from its `.json`: `{"i":"player","name":"PiP Player","key":"…"}`. Without the right key the line is closed.
2. From then on both ends can ask. A question has a number of the asker's own: `{"do":"put","text":"…","n":7}`. The answer has the same: `{"at":"n:…","n":7}`, or `{"error":"what went wrong, in words","n":7}`. Several can be on their way at once. Without a number no answer is given.
3. `{"do":"follow","what":"open"}` asks to be told. What was said last comes at once, and then each time something is said: `{"on":"open","value":…}`. `{"do":"let go","what":"open"}` ends it.
4. For an app that is closed, the message goes at the end of its `.jsonl`, with `"i"`: who sent it. When it should not wait until a person opens it, start the program in `start`.

## What Outline can be asked

A **place** is the name of an outline, a day (`2026-12-26`), `today`, an address on the web that something was kept from, or an address of Outline's own, from another answer: `l:` an outline, `d:` a day, `n:` a line, `t:` a thing (a picture, film, sound, page, document, or a passage of one). These stay the same for good, on every computer.

`here` is where the person is writing: after the line their pencil lies on, one after the other; or at the end of the page in sight; or on today, when there is none. It is right for what someone does this moment, by pressing something in another app. What happens by itself belongs to a place of its own.

### `put`

Adds something, and never changes what is there. Answers `at` (the line), `thing` (if there is one), `page` and `name`.

| | |
| --- | --- |
| `to` | Where: at the end of a place, or under a line. Without it, today. An outline there is none of yet is made; so is a page of the web |
| `text` | Words. Several lines become several, and signs before them are read: `- [ ] bread` |
| `md`, `html`, `rtf` | The same from Markdown, a web page or rich text, with its headings, lists, tables and pictures |
| `file`; `data`, `name`, `kind` | A file by its full path, or what is in it, in base64, with its name and MIME type. `move: true`: it was made for this and need not be copied |
| `url`, `src` | A page, picture, film or sound on the web; `src` is the picture or film itself, where that is not the address people know |
| `quote`, `from` | Words taken from a page, and `{ url, title, by }` of it |
| `title`, `by` | What the thing is called, and whose it is |
| `t`, `end` | The moment of a film or sound that `text` is about, in seconds, and where it ends |
| `spot` | Where on `to` this is written: `{ exact, before, after }`, words of a page with a few around them; `{ x, y }` on a picture, from 0 to 1; `{ t }` in a film |
| `as: "outline"` | All of it is an outline of its own, called `to` or by its first heading |
| `id` | What you call it, by any words. It is put once, however often it is sent, also on two computers |
| `when` | When it was made: `2026-12-26T09:30:00Z`, or thousandths of a second. The same `id` sent with a later one changes the words, unless a person changed them here since |

### The rest

| | |
| --- | --- |
| `find` | `q`: words, a colour, “last march”, `#Gears`; `most`: so many at most. Answers `hits`, the nearest first, each with its `at`. The documents of the CS Learning hub, which a person finds here too, are not among them |
| `read` | `at` a place. Answers `lines`, each with `at`, `depth`, `look` (`h1`…`h6`, `li`, `ol`, `todo`, `quote`, `code`, `hr`), `text`, `done`, `things`, and `md` when it has marks or leads somewhere. With `as: "md"` it is all one Markdown text; with `as: "things"`, the pictures, films and pages in it, and in the outlines that stand open there, with their files. Of a line it is that line with what is under it. `in` says where else it stands; of a thing there are also its `pieces`, the passages taken from it |
| `places` | Every outline and today, the one written in last first, each with its headings |
| `change` | `at` a line, or `id`, what you called it: `text`, `done`, or both |
| `take back` | `at` what you put there since Outline was opened, or `id` at any time |
| `open` | `at` a place, shown to the person where pages are; `as: "desk"`, large; `as: "card"`, over the other apps. With no window open, `waiting: true`, and the next window shows it |

### What it tells

| | |
| --- | --- |
| `changed` | `{ at: […] }`: pages on which something changed, and things and outlines that did, four times a second at most |
| `open` | `{ at: […], here }`: the pages and things in sight, the window used last first, and the page one is writing on. Each has its `at` and `name`; a thing has what `read` says of it |

## What Outline sends

An app that has `put` in its `takes` is offered where a page leaves: “To PiP Player”. It gets what a person sees there, in the same words:

- of a thing: `{ do: "put", kind, title, by, url, src, file, text, … , from: { at, title: "Outline" } }`; of a passage, `quote` and `from` with its page
- of an outline or a day: `{ do: "put", as: "outline", title, md, things, from: { at, title } }`

`from.at` is its address: what the app says about it later can be put back there.

## From a browser's extension

An extension cannot open a socket. It can have a small program of its own started by the browser (*native messaging*), and that opens the line: what comes from the extension goes to the wire, and the other way round.
