"""Outlines of one's own: what they hold, how two copies changed apart become one, and the files they are shared in.

An outline is a tree of blocks. Every field of a block is [value, stamp], and the later stamp wins, so this app, the hub
and another Outline can all change one outline at once and come to the same (the contract is docs/shared-files.md in
cs-learning, "Outlines"; the hub's half is js/weave.js and js/outlines.js). There is no Qt in this module.
"""

import copy
import datetime as dt
import json
import os
import re
import secrets
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit

from hubsync import LARGEST, SYSTEM, stamp

FORMAT, SENT, PREVIEWS = "outlines/1", "outline-sent/1", "outline-previews/1"
HUB_FILE, PREVIEW_FILE = "hub-outlines.json", "hub-previews.json"
PICTURES = "Shared/Outline/pictures"
KINDS = ("h", "p", "li", "q", "e", "pic")
STAMP = re.compile(r"\d{16}-\d{4}-[A-Za-z0-9_-]{1,40}")
ID = re.compile(r"[A-Za-z0-9_-]{1,40}")
SENT_ID = re.compile(r"[A-Za-z0-9_-]{8,36}")
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
AHEAD = 5 * 60000   # a stamp further ahead of now than this would win over every later change


# places and stamps ----------------------------------------------------------

def between(a, b):
    """A place strictly between two others (None: the first, the last), as text that sorts so."""
    a, out = a or "", ""
    for i in range(400):
        low = DIGITS.index(a[i]) if i < len(a) else 0
        high = 36 if b is None else DIGITS.index(b[i]) if i < len(b) else 0
        if high - low > 1:
            return out + DIGITS[(low + high) >> 1]
        out += DIGITS[low]
        if high - low == 1:
            b = None   # from here, anything after a's rest is before b
    return out + "i"


def written(value):
    """A value as the hub's JSON has it, to settle two values under one stamp the same way."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def later(x, y):
    if not x or not y:
        return x or y
    if x[1] != y[1]:
        return y if y[1] > x[1] else x

    def says(value):   # a reader from before a kind of thing keeps its stamp and less of it: the whole one stays
        kind = value.get("kind") if isinstance(value, dict) else None
        return (2 if value.get("stale") else 1) if kind == "application" else int(kind in ("file", "link"))

    if says(x[0]) != says(y[0]):
        return y if says(y[0]) > says(x[0]) else x
    return y if written(y[0]) > written(x[0]) else x


# what may be in a file --------------------------------------------------------

def web(address):
    """An http(s) address, or ""."""
    if not isinstance(address, str) or len(address) > 4000 or re.search(r"[\s\x00-\x1f]", address):
        return ""
    try:
        parts = urlsplit(address)
        return address if parts.scheme.lower() in ("http", "https") and parts.hostname else ""
    except ValueError:
        return ""


def inside(path):
    """Whether this is a file of the workspace, named from its top."""
    return (isinstance(path, str) and 0 < len(path) <= 1000 and not path.startswith("/")
            and not re.search(r"(^|/)\.{1,2}(/|$)|[\x00-\x1f\\]", path))


def clean_emb(e):
    if not isinstance(e, dict):
        return None
    out = {k: v[:4000] if isinstance(v, str) else copy.deepcopy(v) for k, v in e.items()
           if isinstance(v, (str, bool, int, list)) and len(str(k)) < 40}
    if out.get("kind") not in ("application", "clip", "file", "link", "note"):
        out["kind"] = "note"
    if out["kind"] == "link" and not web(out.get("href")) or out["kind"] == "file" and not inside(out.get("path")):
        return None
    if "pic" in out and not inside(out["pic"]):
        del out["pic"]
    return out


def clean_pics(pics):
    return [{k: v for k, v in p.items() if k in ("path", "alt", "w", "h") and isinstance(v, (str, int))}
            for p in (pics if isinstance(pics, list) else [])[:24] if isinstance(p, dict) and inside(p.get("path"))]


def text_of(most):
    return lambda v: v[:most] if isinstance(v, str) else ""


FIELD = {"title": text_of(300), "state": lambda v: v if v in ("draft", "published", "archived", "gone") else "draft",
         "outline": lambda v: v is True}
BLOCK = {"parent": lambda v: v if isinstance(v, str) and ID.fullmatch(v) else "",
         "pos": lambda v: v if isinstance(v, str) and re.fullmatch(r"[0-9a-z]{1,400}", v) else "i",
         "kind": lambda v: v if v in KINDS else "p", "text": text_of(100_000), "emb": clean_emb, "pics": clean_pics,
         "gone": lambda v: v is True, "drop": lambda v: v is True or isinstance(v, str) and bool(ID.fullmatch(v))}


def clean_fields(given, rules, now=None):
    out = {}
    for key, rule in rules.items():
        r = given.get(key) if isinstance(given, dict) else None
        if (isinstance(r, list) and len(r) == 2 and isinstance(r[1], str) and STAMP.fullmatch(r[1])
                and (now is None or int(r[1][:16]) <= now + AHEAD)):
            out[key] = [rule(r[0]), r[1]]
    return out


def clean(data, now=None):
    """The outlines in a file, with only what they may hold. A file is untrusted: any program could have written it."""
    out = {}
    pieces = data.get("pieces") if isinstance(data, dict) else None
    for key, p in list(pieces.items() if isinstance(pieces, dict) else ())[:2000]:
        if not ID.fullmatch(key) or not isinstance(p, dict) or p.get("id") != key:
            continue
        blocks = p.get("b") if isinstance(p.get("b"), dict) else {}
        out[key] = {"id": key, "made": p["made"] if isinstance(p.get("made"), (int, float)) else 0,
                    "f": clean_fields(p.get("f"), FIELD, now),
                    "b": {k: {"id": k, **clean_fields(b, BLOCK, now)} for k, b in list(blocks.items())[:20_000]
                          if ID.fullmatch(k)}, "vers": {}}
    return out


def merge(mine, theirs):
    """Two copies as one. Neither is changed."""
    out = dict(mine)
    for key, p in theirs.items():
        have = mine.get(key)
        if not have:
            if p["f"].get("outline", [False])[0]:
                out[key] = copy.deepcopy(p)
            continue
        one = {"id": key, "made": min(filter(None, (have["made"], p["made"])), default=0), "vers": {},
               "f": {k: later(have["f"].get(k), p["f"].get(k)) for k in {**have["f"], **p["f"]}}, "b": dict(have["b"])}
        for k, b in p["b"].items():
            old = have["b"].get(k)
            one["b"][k] = {"id": k, **{f: later(old.get(f), b.get(f)) for f in {**old, **b} if f != "id"}} if old else b
        out[key] = copy.deepcopy(one)
    return out


def latest(p):
    return max((r[1] for part in (p["f"], *p["b"].values()) for k, r in part.items() if k != "id"), default="")


# reading one ----------------------------------------------------------------

def field(p, key, default=""):
    return p["f"].get(key, [default])[0]


def shown(p):
    """Whether it is an outline, and still wanted."""
    return field(p, "outline", False) and field(p, "state", "draft") != "gone"


def snap(b):
    get = lambda k, d: b.get(k, [d])[0]
    return {"id": b["id"], "parent": get("parent", ""), "pos": get("pos", "i"), "kind": get("kind", "p"),
            "text": get("text", ""), "emb": get("emb", None), "pics": get("pics", [])}


def empty(s):
    return not s["text"].strip() and not s["emb"] and not s["pics"]


def live(p):
    """What is there to read. An empty line marked `drop` is out of sight for as long as it is empty."""
    found = [(b, snap(b)) for b in p["b"].values() if not b.get("gone", [False])[0]]
    return [s for b, s in found if not (b.get("drop", [False])[0] and empty(s))]


def tree(p):
    """[{…block, depth, under}] in reading order. A block whose parent is gone, or in a loop, stands at the top."""
    blocks = {s["id"]: s for s in live(p)}
    kids = {}
    for s in blocks.values():
        parent, seen, at = s["parent"] if s["parent"] in blocks else "", {s["id"]}, s["parent"]
        while at in blocks:
            if at in seen:
                parent = ""
                break
            seen.add(at)
            at = blocks[at]["parent"]
        kids.setdefault(parent, []).append(s)
    out = []

    def walk(parent, depth):
        for s in sorted(kids.get(parent, ()), key=lambda s: (s["pos"], s["id"])):
            out.append({**s, "depth": depth, "under": parent})
            if depth < 60:
                walk(s["id"], depth + 1)

    walk("", 0)
    return out


def paths(s):
    """The files a block shows, its pictures first."""
    emb = s["emb"] or {}
    return [p["path"] for p in s["pics"]] + [x for x in (emb.get("pic"), emb.get("path")) if x and inside(x)]


def label(s):
    """A block in one line."""
    emb = s["emb"] or {}
    said = s["text"] or emb.get("docTitle") or emb.get("quote") or emb.get("text") or emb.get("href") or next(
        (p.get("alt") or p["path"].rsplit("/", 1)[-1] for p in s["pics"]), "")
    return re.sub(r"\s+", " ", re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", said)).strip()


def things(text):
    """What was typed, pasted or dropped, as the blocks it makes: a heading, a picture, a link, or words."""
    out = []
    for part in re.split(r"\n\s*\n", text.strip()):
        part = part.strip()
        picture = re.fullmatch(r"!\[([^\]]*)\]\(([^)\s]+)\)", part)
        linked = re.fullmatch(r"\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)", part)
        address = linked.group(2) if linked else part
        if picture and inside(unquote(picture.group(2))):
            out.append({"kind": "pic", "pics": [{"path": unquote(picture.group(2)), "alt": picture.group(1)}]})
        elif web(address):
            title = re.sub(r"\\(.)", r"\1", linked.group(1)) if linked else ""
            out.append({"kind": "e", "emb": {"kind": "link", "href": address, "docTitle": title}})
        elif re.match(r"#{1,6}\s+\S", part) and "\n" not in part:
            out.append({"kind": "h", "text": part.lstrip("#").strip()})
        elif part:
            out.append({"kind": "p", "text": part})
    return out


def read_sent(data, now):
    """What an app that only sends (ig-rb-ext) put in its file, oldest first."""
    if not isinstance(data, dict) or data.get("format") != SENT:
        raise ValueError("it isn't a file of things sent")
    items = []
    for x in (data.get("items") if isinstance(data.get("items"), list) else [])[:5000]:
        if not isinstance(x, dict) or not all(isinstance(x.get(k), str) and SENT_ID.fullmatch(x[k]) for k in ("id", "outline")):
            continue
        try:
            at = round(dt.datetime.fromisoformat(str(x.get("at")).replace("Z", "+00:00")).timestamp() * 1000)
        except (ValueError, OverflowError):
            continue
        line = lambda k: re.sub(r"[\x00-\x1f\x7f]+", " ", x[k]).strip()[:300] if isinstance(x.get(k), str) else ""
        title, text = line("title"), x["text"][:4000] if isinstance(x.get("text"), str) else ""
        pic = x.get("picture") if inside(x.get("picture")) and x["picture"].startswith(PICTURES + "/") else ""
        thing = None
        if x.get("kind") == "link" and web(x.get("href")):
            thing = {"kind": "e", "emb": {"kind": "link", "href": x["href"], "docTitle": title, "text": text,
                                          **({"pic": pic} if pic else {})}}
        elif x.get("kind") == "picture" and pic:
            thing = {"kind": "pic", "pics": [{"path": pic, "alt": title or text[:300]}]}
        elif x.get("kind") == "text" and text.strip():
            thing = {"kind": "p", "text": text}
        if thing and 0 < at <= now + AHEAD:
            under = x["under"] if isinstance(x.get("under"), str) and ID.fullmatch(x["under"]) else ""
            items.append({"id": x["id"], "at": at, "outline": x["outline"], "name": line("name"), "under": under, "thing": thing})
    return sorted(items, key=lambda x: (x["at"], x["id"]))


# keeping them ------------------------------------------------------------------

class Outlines:
    """Every outline here, kept in a file of this app's own and shared through the hub's folder."""

    def __init__(self, path, writer, clock=lambda: round(time.time() * 1000)):
        self.path, self.writer, self.clock = Path(path), re.sub(r"[^A-Za-z0-9_-]", "", writer)[:20] or "outline", clock
        self.pieces, self.previews, self.count = {}, {}, 0
        self.version = 0      # goes up at every change, whoever made it
        self.kept = 0         # the version our own file has
        self.told = None      # the version, and the folder, the shared file has
        self.seen, self.sent = {}, {}         # {file: what it looked like when read}, and what each app has sent
        self.theirs = {}      # the hub's copy, to say what it hasn't taken yet
        self.withheld, self.errors = set(), {}
        self.said = ""        # what the shared file says, its time aside
        try:
            self.pieces = clean(json.loads(self.path.read_text(encoding="utf-8")))
        except FileNotFoundError:
            pass
        except (OSError, ValueError, RecursionError):
            self.path.replace(self.path.with_suffix(".unreadable.json"))
        self.last = max((latest(p) for p in self.pieces.values()), default="")

    def now(self):
        """The stamp for a change made now: after every one seen."""
        ms = f"{self.clock():016d}-0000"
        if self.last[:21] >= ms:
            at, n = int(self.last[:16]), int(self.last[17:21]) + 1
            ms = f"{at + n // 10000:016d}-{n % 10000:04d}"
        self.last = ms
        return f"{ms}-{self.writer}"

    def changed(self):
        self.version += 1

    def save(self):
        if self.kept == self.version:
            return
        self.write(self.path, {"format": FORMAT, "pieces": self.pieces})
        self.kept = self.version

    @staticmethod
    def write(path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.parent / f".{path.name}.tmp"
        part.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        os.replace(part, path)

    # reading

    def all(self):
        """Every outline, the latest changed first."""
        return sorted((p for p in self.pieces.values() if shown(p)), key=latest, reverse=True)

    def get(self, key):
        p = self.pieces.get(key)
        return p if p and shown(p) else None

    @staticmethod
    def title(p):
        return field(p, "title") or "Untitled"

    def block(self, key, block):
        return next((s for s in tree(self.pieces[key]) if s["id"] == block), None)

    def menu(self):
        """The outlines and their headings, for an app that sends things here."""
        return [{"id": p["id"], "title": self.title(p), "at": int(latest(p)[:16] or 0),
                 "heads": [{"id": s["id"], "text": label(s)[:200], "depth": s["depth"]} for s in tree(p)
                           if s["kind"] == "h" and s["text"].strip()][:200]} for p in self.all()]

    # changing

    def new(self, title):
        st, key = self.now(), "w" + secrets.token_hex(8)
        self.pieces[key] = {"id": key, "made": int(st[:16]), "b": {}, "vers": {}, "f": {
            "title": [title.strip()[:300], st], "state": ["draft", st], "outline": [True, st]}}
        self.changed()
        return key

    def put_field(self, key, name, value):
        self.pieces[key]["f"][name] = [FIELD[name](value), self.now()]
        self.changed()

    def set(self, key, block, **values):
        st, b = self.now(), self.pieces[key]["b"][block]
        for name, value in values.items():
            value = BLOCK[name](value)
            if b.get(name, [None])[0] != value:
                b[name] = [value, st]
        self.changed()

    def place(self, key, parent, after, skip=""):
        """A place under `parent`, after its child `after`, or before them all."""
        kids = [s for s in tree(self.pieces[key]) if s["under"] == parent and s["id"] != skip]
        at = next((i for i, s in enumerate(kids) if s["id"] == after), -1)
        # Blocks no longer shown keep their places, so a new one never shares one with them.
        low, high = kids[at]["pos"] if at >= 0 else None, kids[at + 1]["pos"] if at + 1 < len(kids) else None
        if low is not None and high is not None and low >= high:   # two under one place: made apart, at the same moment
            for i, s in enumerate(kids):
                spot = between(kids[i - 1]["pos"] if i else None, None)
                self.set(key, s["id"], pos=spot, parent=parent)
                s["pos"] = spot
            low, high = kids[at]["pos"], kids[at + 1]["pos"]
        return between(low, high)

    def add(self, key, found, parent="", after=None):
        """Put things in, in order: after a line, or at the end of what is under `parent`. Returns their ids."""
        if after is None:
            after = next((s["id"] for s in reversed(tree(self.pieces[key])) if s["under"] == parent), "")
        out = []
        for thing in found:
            block, spot, st = "b" + secrets.token_hex(8), self.place(key, parent, after), self.now()
            self.pieces[key]["b"][block] = {"id": block, "parent": [parent, st], "pos": [spot, st], "text": ["", st],
                                            **{k: [BLOCK[k](v), st] for k, v in thing.items()}}
            out.append(block)
            after = block
        self.changed()
        return out

    def move(self, key, block, parent, after):
        blocks = {s["id"]: s for s in tree(self.pieces[key])}
        at = parent
        while at:
            if at == block:
                return False   # not under itself
            at = blocks[at]["under"]
        self.set(key, block, pos=self.place(key, parent, after, block), parent=parent)
        return True

    def shift(self, key, block, way):
        """One step: "up", "down", "in" (under the line before it) or "out" (after the line it is under)."""
        found = tree(self.pieces[key])
        s = next(s for s in found if s["id"] == block)
        kids = [k["id"] for k in found if k["under"] == s["under"]]
        at = kids.index(block)
        if way == "up" and at:
            return self.move(key, block, s["under"], kids[at - 2] if at > 1 else "")
        if way == "down" and at + 1 < len(kids):
            return self.move(key, block, s["under"], kids[at + 1])
        if way == "in" and at:
            last = [k["id"] for k in found if k["under"] == kids[at - 1]]
            return self.move(key, block, kids[at - 1], last[-1] if last else "")
        if way == "out" and s["under"]:
            above = next(k for k in found if k["id"] == s["under"])
            return self.move(key, block, above["under"], above["id"])
        return False

    def branch(self, key, block):
        """A line and everything under it, in order."""
        found = tree(self.pieces[key])
        at = next((i for i, s in enumerate(found) if s["id"] == block), None)
        if at is None:
            return []
        end = next((i for i in range(at + 1, len(found)) if found[i]["depth"] <= found[at]["depth"]), len(found))
        return found[at:end]

    def remove(self, key, block, gone=True):
        """Take a line out with everything under it. Returns what went, which `restore` brings back."""
        went = [s["id"] for s in self.branch(key, block)]
        for one in went:
            self.set(key, one, gone=gone)
        return went

    def restore(self, key, went):
        for one in went:
            self.set(key, one, gone=False)

    def carry(self, key, block, to, parent=""):
        """Move a line, with everything under it, to another outline."""
        moved = {}
        for s in self.branch(key, block):
            thing = {k: s[k] for k in ("kind", "text", "emb", "pics") if s[k]}
            moved[s["id"]], = self.add(to, [thing], moved.get(s["under"], parent))
        self.remove(key, block)

    # sharing

    def file(self, folder):
        return folder / f"outlines-{SYSTEM[0]}-{self.writer[:6]}.json"

    def read(self, path, largest=LARGEST):
        """A file's JSON if it changed since it was last read, or None. What is wrong with it is in `errors`."""
        name = path.name
        try:
            stat = path.stat()
            state = stat.st_mtime_ns, stat.st_size
            if self.seen.get(name) == state:
                return None
            if stat.st_size > largest:
                raise ValueError("it is over 20 MB")
            data = json.loads(path.read_text(encoding="utf-8"))
            self.seen[name] = state
            self.errors.pop(name, None)
            return data
        except FileNotFoundError:
            self.errors.pop(name, None)
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.errors[name] = f"{name} isn't whole yet"   # looked at again in a second
        except (OSError, ValueError, RecursionError) as err:
            self.errors[name] = f"{name} can't be read ({getattr(err, 'strerror', None) or err})"
        return None

    def look(self, folder):
        """Take in what the hub, other Outlines and the apps that send wrote. True if anything here changed."""
        before, own = self.version, self.file(folder).name
        names = sorted(p.name for p in folder.glob("*.json")) if folder.is_dir() else []
        for name in names:
            hub = name == HUB_FILE
            if hub or name.startswith("outlines-") and name != own:
                data = self.read(folder / name)
                if data is None:
                    continue
                if not isinstance(data, dict) or data.get("format") != FORMAT:
                    self.errors[name] = f"{name} was written by a newer app than this one"
                    continue
                theirs = clean(data, self.clock())
                if hub:
                    self.theirs = theirs
                    held = data.get("withheld")
                    self.withheld = {x for x in held if isinstance(x, str)} if isinstance(held, list) else set()
                self.take(merge(self.pieces, theirs))
            elif name.startswith("sent-"):
                data = self.read(folder / name)
                if data is not None:
                    try:
                        self.sent[name] = read_sent(data, self.clock())
                    except ValueError as err:
                        self.errors[name] = f"{name}: {err}"
            elif name == PREVIEW_FILE:
                data = self.read(folder / name)
                if isinstance(data, dict) and data.get("format") == PREVIEWS and isinstance(data.get("items"), dict):
                    start = "data:image/jpeg;base64,"
                    self.previews = {k: x["data"][len(start):] for k, x in data["items"].items() if isinstance(x, dict)
                                     and isinstance(x.get("data"), str) and x["data"].startswith(start)}
                    self.changed()
        for items in self.sent.values():
            self.put_sent(items)
        self.hold_back()
        return self.version != before

    def take(self, pieces):
        if pieces != self.pieces:
            self.pieces = pieces
            self.last = max(self.last, *(latest(p) for p in pieces.values()), key=lambda s: s[:21])
            self.changed()

    def hold_back(self):
        """What is behind a lock in the hub keeps its place here and nothing else."""
        for p in self.pieces.values():
            for block in self.withheld & p["b"].keys():
                b = p["b"][block]
                if b.keys() & {"emb", "pics", "text"}:
                    p["b"][block] = {k: v for k, v in b.items() if k not in ("emb", "pics", "text")}
                    self.changed()

    def put_sent(self, items):
        """Each thing once, under the stamp of its own time: the hub does the same, and both come to the same."""
        have = {b for p in self.pieces.values() for b in p["b"]}
        for x in items:
            block, st = "s" + x["id"], f"{x['at']:016d}-0000-sent"
            p = self.pieces.get(x["outline"])
            if block in have or (p is None and not x["name"]) or p and not field(p, "outline", False):
                continue
            if p is None:
                p = self.pieces[x["outline"]] = {"id": x["outline"], "made": x["at"], "b": {}, "vers": {}, "f": {
                    "title": [x["name"], st], "state": ["draft", st], "outline": [True, st]}}
            if field(p, "state") == "gone" and st > p["f"]["state"][1]:
                p["f"]["state"] = ["draft", st]   # sent to one taken out: it is wanted again
            parent = x["under"] if any(s["id"] == x["under"] for s in live(p)) else ""
            kids = [s for s in live(p) if s["parent"] == parent]
            spot = between(max((s["pos"] for s in kids), default=None), None)
            p["b"][block] = {"id": block, "parent": [parent, st], "pos": [spot, st], "text": ["", st],
                             **{k: [BLOCK[k](v), st] for k, v in x["thing"].items()}}
            have.add(block)
            self.changed()

    def tell(self, folder):
        """Write our file if it would say something new."""
        if self.told == (self.version, folder) and self.file(folder).exists():
            return
        if not self.pieces and not self.file(folder).exists():
            return
        said = {"menu": self.menu(), "pieces": {k: p for k, p in self.pieces.items() if field(p, "outline", False)}}
        text = written(said)
        if text != self.said or not self.file(folder).exists():
            self.write(self.file(folder), {"format": FORMAT, "app": "Outline", "name": SYSTEM[1], "at": stamp(), **said})
            self.said = text
        self.told = self.version, folder

    def forget(self):
        """The folder is another one now."""
        self.told, self.seen, self.sent, self.theirs, self.withheld, self.errors, self.said = None, {}, {}, {}, set(), {}, ""

    def waiting(self):
        """How many outlines have a change the hub hasn't taken yet."""
        def newer(mine, hub):
            return any(k not in ("id", "drop") and (k not in hub or r[1] > hub[k][1]) for k, r in mine.items())

        count = 0
        for key, p in self.pieces.items():
            hub = self.theirs.get(key)
            if not hub:
                count += bool(shown(p))
            elif field(hub, "state") == "published":
                count += any(newer(b, hub["b"].get(k, {})) for k, b in p["b"].items()
                             if not b.get("gone", [False])[0] and k not in self.withheld)
            elif not shown(p):
                count += p["f"].get("state", ["", ""])[1] > hub["f"].get("state", ["", ""])[1]
            else:
                count += newer({k: r for k, r in p["f"].items() if k != "outline"}, hub["f"]) or any(
                    newer({"gone": b["gone"]} if b.get("gone", [False])[0] else b, hub["b"].get(k, {}))
                    for k, b in p["b"].items() if k not in self.withheld)
        return count
