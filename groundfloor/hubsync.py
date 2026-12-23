"""What Outline and the CS Learning hub say to each other, through two files in one folder on this computer.

The folder is Shared/Outline in the hub's workspace (the contract is docs/shared-files.md in cs-learning). Outline writes
one file there, its notes, and never touches another. The hub writes hub.json: the section it last sent here, and where
it put each note. Nothing goes over a network. There is no Qt in this module.
"""

import datetime as dt
import json
import os
import secrets
import sys
import time
from pathlib import Path

NOTES, HUB = "outline-notes/1", "outline-hub/1"
HUB_FILE = "hub.json"
RETRY = (1.5, 4, 10, 25)   # seconds between tries, then every minute
SLOW = 60
LARGEST = 20 * 1024 * 1024
SYSTEM = {"darwin": ("mac", "Outline on a Mac"), "win32": ("windows", "Outline on Windows")}.get(
    sys.platform, ("linux", "Outline on Linux"))
WORKSPACE = ("hub.json", "notes", "FRONTPAGE.md", "Shared")   # any of these says a folder is a hub's workspace


def stamp(at=None):
    """A time as both sides write it: UTC, to the millisecond."""
    at = at or dt.datetime.now(dt.timezone.utc)
    return at.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{at.microsecond // 1000:03d}Z"


def millis(text):
    """A written time in milliseconds, or 0 for one that can't be read. Times without a zone are this computer's."""
    try:
        return round(dt.datetime.fromisoformat(str(text).replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, OverflowError, OSError):
        return 0


def words(value, most):
    return value[:most] if isinstance(value, str) else ""


def read_hub(raw):
    """(the section sent here or None, {note id: what became of it}) from hub.json. Raises ValueError for anything else.
    It is a file any program could have written, so every field is checked and nothing in it is run or opened."""
    if len(raw) > LARGEST:
        raise ValueError("The hub's file is over 20 MB")
    data = json.loads(raw)
    if not isinstance(data, dict) or data.get("format") != HUB:
        newer = isinstance(data, dict) and str(data.get("format", "")).startswith("outline-hub/")
        raise ValueError("The hub is newer than this Outline. Update Outline" if newer else "hub.json isn't the hub's file")
    now, sent = data.get("now"), None
    if isinstance(now, dict) and words(now.get("page"), 300) and millis(now.get("at")):
        sections = [{"text": words(s.get("text"), 300), "slug": words(s.get("slug"), 300),
                     "level": s["level"] if s.get("level") in (1, 2, 3, 4) else 2}
                    for s in (now.get("sections") if isinstance(now.get("sections"), list) else [])[:2000]
                    if isinstance(s, dict) and words(s.get("text"), 300)]
        sent = {k: words(now.get(k), 1000) for k in ("at", "doc", "page", "title", "heading", "slug", "quote", "before", "after")}
        sent["sections"] = sections
    placed = {}
    for p in data.get("notes") if isinstance(data.get("notes"), list) else []:
        if isinstance(p, dict) and isinstance(p.get("id"), str):
            placed[p["id"]] = {"state": words(p.get("state"), 20), "of": words(p.get("of"), 40),
                               "edited": words(p.get("edited"), 40),
                               "text": p["text"][:200_000] if isinstance(p.get("text"), str) else None}
    return sent, placed


class HubSync:
    """Reads what the hub says and writes this app's notes for it, trying again by itself when either fails."""

    def __init__(self, prefs, clock=time.monotonic):
        self.prefs, self.clock = prefs, clock
        prefs.setdefault("writer", secrets.token_hex(12))
        self.sent, self.placed = None, {}
        self.read_error = self.write_error = ""
        self.read_at = self.wrote_at = None          # when each last worked, as times of day
        self.seen_state = None                       # what hub.json looked like when last read
        self.reads = self.writes = 0                 # tries that have failed in a row
        self.next_read = self.next_write = 0.0
        self.said = None                             # what our file says, its time aside
        self.out = {}                                # {note id: the version of it our file has}

    # the folder -----------------------------------------------------------

    @property
    def workspace(self):
        return Path(self.prefs["folder"]) if self.prefs.get("folder") else None

    @property
    def folder(self):
        return self.workspace / "Shared" / "Outline" if self.workspace else None

    @property
    def file(self):
        return self.folder / f"outline-{SYSTEM[0]}-{self.prefs['writer'][:6]}.json"

    @property
    def paused(self):
        return bool(self.prefs.get("paused"))

    @staticmethod
    def workspace_of(chosen):
        """The workspace, whether it was chosen itself or its Shared or Shared/Outline folder."""
        path = Path(chosen)
        if path.name == "Outline" and path.parent.name == "Shared":
            path = path.parent
        return path.parent if path.name == "Shared" else path

    @staticmethod
    def is_workspace(path):
        return any((path / name).exists() for name in WORKSPACE)

    def choose(self, workspace):
        self.prefs["folder"] = str(workspace)
        self.sent, self.placed, self.seen_state, self.said, self.out = None, {}, None, None, {}
        self.read_error = self.write_error = ""
        self.read_at = self.wrote_at = None
        self.now()

    def leave(self):
        """Stop syncing. The file stays: the hub keeps the notes it has."""
        self.prefs.pop("folder", None)
        self.placed, self.read_error, self.write_error = {}, "", ""

    def now(self):
        """Try both again at once."""
        self.next_read = self.next_write = 0.0
        self.reads = self.writes = 0
        self.seen_state = None

    def later(self, tries):
        return self.clock() + (RETRY[tries] if tries < len(RETRY) else SLOW)

    # reading --------------------------------------------------------------

    def look(self):
        """Read hub.json if it changed. True if it said something new."""
        if not self.folder or self.paused:
            return False
        path = self.folder / HUB_FILE
        try:
            stat = path.stat()
            state = stat.st_mtime_ns, stat.st_size
        except FileNotFoundError:
            self.read_error = ""   # the hub hasn't written one yet
            return False
        except OSError as err:
            self.read_error = f"The hub's file can't be read ({err.strerror or err})"
            return False
        if state == self.seen_state or self.clock() < self.next_read:
            return False
        try:
            sent, placed = read_hub(path.read_text(encoding="utf-8"))
        except (OSError, ValueError, RecursionError) as err:
            half = isinstance(err, (json.JSONDecodeError, UnicodeDecodeError))
            self.read_error = "The hub's file isn't whole yet" if half else str(err)
            self.next_read = self.later(self.reads)
            self.reads += 1
            return False
        self.seen_state, self.reads, self.next_read, self.read_error = state, 0, 0.0, ""
        self.read_at = dt.datetime.now()
        changed = (sent, placed) != (self.sent, self.placed)
        self.sent, self.placed = sent, placed
        return changed

    # writing --------------------------------------------------------------

    def tell(self, notes, removed):
        """Write our file if it would say something new. True once it says all of it."""
        if not self.folder or self.paused or self.clock() < self.next_write:
            return False
        said = {"notes": notes, "removed": removed, "seen": self.prefs.get("seen", "")}
        try:
            if not self.workspace.is_dir():
                raise FileNotFoundError(2, "it isn't there")
            if self.said is None:
                self.said = self.already()
                self.out = self.versions()
            if said != self.said or not self.file.exists():
                self.write({"format": NOTES, "app": "Outline", "name": SYSTEM[1], "writer": self.prefs["writer"],
                            "at": stamp(), **said})
                self.said = json.loads(json.dumps(said))
                self.out = self.versions()
                self.wrote_at = dt.datetime.now()
        except (OSError, ValueError) as err:
            self.write_error = f"Can't write to {self.folder} ({getattr(err, 'strerror', None) or err})"
            self.next_write = self.later(self.writes)
            self.writes += 1
            return False
        self.write_error, self.writes, self.next_write = "", 0, 0.0
        return True

    def already(self):
        """What our file says now, so that starting up writes nothing the hub has already read."""
        try:
            data = json.loads(self.file.read_text(encoding="utf-8"))
            return {k: data[k] for k in ("notes", "removed", "seen")}
        except (OSError, ValueError, KeyError, TypeError):
            return {}

    def versions(self):
        return {n["id"]: n["edited"] for n in self.said.get("notes", [])}

    def write(self, data):
        # Written beside it under a hidden name, which the hub doesn't watch, then put in its place whole.
        self.folder.mkdir(parents=True, exist_ok=True)
        part = self.folder / f".{self.file.name}.tmp"
        part.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(part, self.file)

    # what is said of it -----------------------------------------------------

    def state(self, note):
        """(state, words) for one note. The states that need the person are "nopage", "removed" and "error"."""
        if not self.folder:
            return "local", "Only in Outline"
        p = self.placed.get(note["id"])
        current = p and max(millis(p["of"]), millis(p["edited"])) >= millis(note["edited"])
        if current and p["state"] == "removed":
            return "removed", "Removed in the hub"
        if self.paused:
            return "paused", "Sync paused"
        if self.write_error and self.out.get(note["id"]) != note["edited"]:
            return "error", "Not written yet"
        if not current:
            return "waiting", "Waiting for the hub"
        return {"words": ("placed", "In the hub, on its words"),
                "near": ("placed", "In the hub, near its words"),
                "section": ("placed", "In the hub"),
                "page": ("placed", "In the hub, on the page: its heading isn't there"),
                "nopage": ("nopage", f"The hub has no page {note['page']}, or it's locked")}.get(
                    p["state"], ("waiting", "Waiting for the hub"))
