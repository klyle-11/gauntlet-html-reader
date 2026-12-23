"""The outline: a section's notes and links, the box they are written in, and the sync with the CS Learning hub."""

import datetime as dt
import html
import re
import secrets
import shutil
from collections import namedtuple
from pathlib import Path
from urllib.parse import quote as escaped

from PySide6.QtCore import QSize, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QDesktopServices, QImage, QImageReader
from PySide6.QtWidgets import QFileDialog, QHBoxLayout, QLabel, QMessageBox, QPlainTextEdit, QVBoxLayout, QWidget

import notes
from desktop_map import HUB, Row
from desktop_window import button
from hubsync import HubSync, millis, stamp

# Where notes go: a page's file name, its place in the hub, its title, and the section. `row` when a gauntlet here has it.
Place = namedtuple("Place", "page doc title heading slug row", defaults=("", None))

PICTURES = "Shared/Outline/pictures"   # as a note names it: from the top of the hub's workspace
PICTURE = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
BIGGEST = 25 * 1024 * 1024
PAGES = 30          # pages from the hub kept on the map
OLD = 12 * 3600e3   # a section sent longer ago than this doesn't open by itself
EMPTY = "Nothing here yet. Write a note below, or drop a link or a picture on this page."
ATTENTION = ("nopage", "removed")


def link(url, title=""):
    """A web address as a note holds it, or "" for any other kind."""
    if url.scheme().lower() not in ("http", "https") or not url.host():
        return ""
    address = bytes(url.toEncoded()).decode("ascii").replace("(", "%28").replace(")", "%29")
    title = re.sub(r"\s+", " ", title).strip()[:200]
    if not title or title == address:
        return address
    return "[" + re.sub(r"([\\\[\]`*_<])", r"\\\1", title) + f"]({address})"


def link_title(mime):
    """What a browser calls the link being dropped."""
    found = re.search(r"<a\b[^>]*>(.*?)</a>", mime.html(), re.S | re.I) if mime.hasHtml() else None
    if found:
        # A search result's link holds the site's name and address too: its heading is the title.
        head = re.search(r"<h[1-6]\b[^>]*>(.*?)</h[1-6]>", found.group(1), re.S | re.I)
        return html.unescape(re.sub(r"<[^>]+>", " ", (head or found).group(1)))
    if mime.hasFormat("text/x-moz-url"):
        lines = bytes(mime.data("text/x-moz-url")).decode("utf-16-le", "replace").strip("\0").split("\n")
        return lines[1] if len(lines) > 1 else ""
    return ""


class Composer(QPlainTextEdit):
    """Takes words, links and pictures: typed, pasted or dropped."""

    add = Signal()

    def __init__(self, take):
        super().__init__()
        self.take = take
        self.setTabChangesFocus(True)

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Return, Qt.Key_Enter) and event.modifiers() & Qt.ControlModifier:
            self.add.emit()
            return
        super().keyPressEvent(event)

    def canInsertFromMimeData(self, mime):
        return mime.hasUrls() or mime.hasImage() or super().canInsertFromMimeData(mime)

    def insertFromMimeData(self, mime):
        self.textCursor().insertText(self.take(mime))


class Outlining:
    """The outline's part of the panel. Practice holds the rest."""

    def make_outline(self):
        self.synced = self.store.data.setdefault("outline", {})
        for key, empty in (("notes", []), ("removed", []), ("pages", {}), ("drafts", {})):
            self.synced.setdefault(key, empty)
        self.hub = HubSync(self.synced)
        self.outlined = self.quote = self.editing = self.last_place = None
        self.syncing = False      # the sync page is on show
        self.shown = None         # what the outline or the sync page says now
        self.rows, self.left, self.gathered = {}, 0, None
        self.fault = ""

        self.hub_button = button("", self.show_sync, "view", "Sync with the hub")
        self.outline_box = QWidget()
        box = QVBoxLayout(self.outline_box)
        box.setContentsMargins(0, 0, 0, 0)
        box.setSpacing(6)
        self.on_words = QLabel(objectName="module")
        self.on_words.setTextFormat(Qt.PlainText)
        self.on_words.setWordWrap(True)
        self.composer = Composer(self.taken)
        self.composer.setPlaceholderText("A note, a link, a picture")
        self.composer.setFixedHeight(92)
        self.composer.add.connect(self.add_entry)
        self.composer.textChanged.connect(lambda: self.draft.start())
        self.draft = QTimer(self, interval=600, singleShot=True)
        self.draft.timeout.connect(self.keep_draft)
        box.addWidget(self.on_words)
        box.addWidget(self.composer)
        line = QHBoxLayout()
        line.setSpacing(5)
        self.to_practice = button("← Practice", self.go_back)
        self.drop_words = button("Whole section", self.unquote, tip="Put this note on the section instead of those words")
        self.cancel = button("Cancel", self.stop_editing)
        self.add_button = button("Add", self.add_entry, "primary", "Ctrl+Enter, or ⌘+Enter on a Mac")
        for b in (self.to_practice, self.drop_words, self.cancel):
            line.addWidget(b)
        line.addStretch()
        line.addWidget(self.add_button)
        box.addLayout(line)
        self.outline_box.hide()
        self.trader = QTimer(self, interval=1000)
        self.trader.timeout.connect(self.trade)
        self.trader.start()

    # where ------------------------------------------------------------------

    def place_of(self, row):
        """The outline of a section on the map."""
        if row.where == HUB:
            page = self.synced["pages"][row.module]
            heading = next((s["text"] for s in page["sections"] if s["slug"] == row.unit), "")
            return Place(row.module, page["doc"], page["title"], heading, row.unit or "", None)
        module = next(m for m in self.by_title[row.title].modules if m.id == row.module)
        return Place(module.page, "", f"{module.id} — {module.title}", notes.heading_of(module, row.unit), "", row)

    def place_sent(self, sent):
        """The outline of the section the hub sent, as one of the gauntlets here if it is in one."""
        same = lambda text: notes.squeeze(text).casefold()
        for volume in self.by_title.values():
            for m in volume.modules:
                if m.page and same(m.page) == same(sent["page"]):
                    for unit in dict.fromkeys(a.unit for a in m.activities):
                        if same(notes.heading_of(m, unit)) == same(sent["heading"]):
                            place = self.place_of(Row(volume.path, volume.title, m.id, unit))
                            return place._replace(doc=sent["doc"], slug=sent["slug"])
        return Place(sent["page"], sent["doc"], sent["title"] or sent["page"], sent["heading"], sent["slug"], None)

    def pages(self):
        """[(file name, title, sections)] for the pages from the hub that no gauntlet here has, latest first."""
        here = {m.page for v in self.by_title.values() for m in v.modules}
        found = sorted(self.synced["pages"].items(), key=lambda p: p[1]["at"], reverse=True)
        return [(name, p["title"], p["sections"]) for name, p in found if name not in here]

    def remember_page(self, sent):
        pages = self.synced["pages"]
        pages[sent["page"]] = {"doc": sent["doc"], "title": sent["title"] or sent["page"],
                               "sections": sent["sections"], "at": sent["at"]}
        noted = {n["page"] for n in self.synced["notes"]}
        spare = sorted((p for p in pages if p not in noted), key=lambda p: pages[p]["at"])
        for name in spare[:max(0, len(pages) - PAGES)]:
            del pages[name]

    def under(self, place):
        """What was written under a section, oldest first."""
        found = [n for n in self.synced["notes"] if (n["page"], n["heading"]) == (place.page, place.heading)]
        if place.row:
            state = self.store.data["volumes"].get(place.row.title, {})
            found += [n for n in notes.collect(state) if (n["module"], n["unit"]) == (place.row.module, place.row.unit)]
        return sorted(found, key=lambda n: n["at"])

    def find_note(self, key):
        """(the list a note is kept in, the note), or (None, None)."""
        kept = [self.synced["notes"], *(v.get("annotations", []) for v in self.store.data["volumes"].values())]
        return next(((found, n) for found in kept for n in found if n["id"] == key), (None, None))

    # the page ---------------------------------------------------------------

    def open_outline(self, place, quote=None):
        self.flush()
        if self.outlined:
            self.keep_draft()
        self.explain(place.heading or place.title, "")
        self.outlined, self.quote, self.editing = place, quote, None
        for w in (self.tools, self.command, self.answer, *self.ratings, self.later, self.done, self.folder, self.open,
                  self.pick, self.submit_button, self.more):
            w.hide()
        self.outline_box.show()
        self.reading.takes = True
        self.write_in(self.synced["drafts"].get(self.draft_key(), ""))
        self.shown = None
        self.draw_outline(to_end=True)
        if self.by_title:
            self.mark_map()
        self.composer.setFocus()

    def leave_outline(self):
        """The rest of the panel is about to show something else."""
        if self.outlined:
            self.keep_draft()
        self.outlined, self.syncing, self.shown = None, False, None
        self.outline_box.hide()
        self.reading.takes = False

    def draw_outline(self, to_end=False):
        found = self.under(self.outlined)
        written = sum(not n.get("answer") for n in found)
        row = self.outlined.row
        meta = f"{row.module if row else 'FROM THE HUB'}   ·   {written} note{'s' * (written != 1)}   ·   {self.outlined.title}"
        text = "\n\n---\n\n".join(map(self.entry_md, found)) or EMPTY
        if not self.hub.folder:
            text += "\n\n[Connect to the hub…](sync:folder) to have these appear there too."
        if (meta, text) == self.shown:
            return
        self.shown = meta, text
        self.heading(meta, self.outlined.heading or self.outlined.title)
        bar = self.reading.verticalScrollBar()
        at = bar.value()
        self.reading.display(text)
        bar.setValue(bar.maximum() if to_end else at)
        short = self.quote["exact"] if self.quote else ""
        self.on_words.setText("On “" + (short if len(short) <= 160 else short[:160] + "…") + "”")
        self.on_words.setVisible(bool(self.quote))
        self.drop_words.setVisible(bool(self.quote and not self.editing))
        self.cancel.setVisible(bool(self.editing))
        self.to_practice.setVisible(not self.editing)
        self.add_button.setText("Save" if self.editing else "Add")

    def entry_md(self, n):
        when = n["at"][:16].replace("T", " ")
        if n.get("answer"):
            return self.note_md(n)
        on = notes.squeeze(n["exact"]) if n.get("selected", True) and n["exact"] else ""
        quote = f"> {n['exact']}\n\n" if on and on != notes.squeeze(self.outlined.heading) else ""
        state, says = self.state_of(n)
        again = f" · [Send again](note:again:{n['id']})" if state in ATTENTION else ""
        return (f"{quote}{n['text']}\n\n*{when} · {says}*{again} · [Edit](note:edit:{n['id']}) · "
                f"[Delete](note:delete:{n['id']})")

    def state_of(self, n):
        row = self.rows.get(n["id"])
        if not row:
            return ("local", "Only in Outline") if not self.hub.folder else ("waiting", "Not sent yet") \
                if self.gathered is None else ("local", "Only in Outline")
        return self.hub.state({**row, "edited": n.get("edited") or row["edited"]})

    def unquote(self):
        self.quote = None
        self.shown = None
        self.draw_outline()

    def go_back(self):
        if self.syncing and self.last_place:
            self.open_outline(self.last_place)
        elif self.engine:
            self.show_task()
        else:
            self.welcome()

    # writing ------------------------------------------------------------------

    def write_in(self, text):
        self.composer.setPlainText(text)
        self.composer.moveCursor(self.composer.textCursor().MoveOperation.End)
        self.draft.stop()

    def draft_key(self):
        return f"{self.outlined.page or self.outlined.title}#{self.outlined.heading}"

    def keep_draft(self):
        """What is typed and not added yet is there after a restart."""
        self.draft.stop()
        if not self.outlined or self.editing:
            return
        text, key, drafts = self.composer.toPlainText(), self.draft_key(), self.synced["drafts"]
        if text != drafts.get(key, ""):
            if text:
                drafts[key] = text
            else:
                del drafts[key]
            self.store.save()

    def add_entry(self):
        text = self.composer.toPlainText().strip()
        if self.editing:
            note = self.find_note(self.editing)[1]
            if note and text:
                notes.change(note, text)
            self.stop_editing()
        elif text or self.quote:
            self.keep_entry(self.outlined, text, self.quote)
            self.quote = None
            self.write_in("")
            self.synced["drafts"].pop(self.draft_key(), None)
        self.store.save()
        self.trade()
        self.shown = None
        self.draw_outline(to_end=True)

    def keep_entry(self, place, text, quote=None):
        if place.row:
            volume = self.by_title[place.row.title]
            module = next(m for m in volume.modules if m.id == place.row.module)
            note = notes.make(module, place.row.unit, None, text)
            note.update(quote and {**quote, "selected": True} or {})
            self.store.volume(volume).setdefault("annotations", []).append(note)
        else:
            self.synced["notes"].append(notes.make_on(place, text, quote))

    def stop_editing(self):
        self.editing = None
        self.write_in(self.synced["drafts"].get(self.draft_key(), ""))
        self.unquote()

    def note_link(self, action, key):
        """Edit, Delete and Send again, under a note."""
        found, note = self.find_note(key)
        if not note:
            return
        if action == "edit":
            if not self.outlined:   # from the list of every note
                self.open_outline(self.place_of_note(note))
            self.keep_draft()
            self.editing = key
            self.write_in(note["text"])
            self.shown = None
            self.draw_outline()
            self.composer.setFocus()
            return
        if action == "again":
            notes.change(note, note["text"])
        elif action == "delete":
            if QMessageBox.question(self, "Note", "Delete this note, here and in the hub?" if self.hub.folder
                                    else "Delete this note?") != QMessageBox.Yes:
                return
            found.remove(note)
            if self.hub.folder:
                old = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=90)
                self.synced["removed"] = [r for r in self.synced["removed"] if millis(r["at"]) > old.timestamp() * 1000]
                self.synced["removed"].append({"id": key, "at": stamp()})
        self.store.save()
        self.trade()
        if self.outlined:
            self.draw_outline()

    def place_of_note(self, note):
        if "page" in note:
            return Place(note["page"], note["doc"], note["title"], note["heading"], note["slug"], None)
        title = next(t for t, v in self.store.data["volumes"].items() if note in v.get("annotations", []))
        return self.place_of(Row(self.by_title[title].path, title, note["module"], note["unit"]))

    # links and pictures ---------------------------------------------------------

    def taken(self, mime):
        """What was pasted or dropped, as a note holds it."""
        out = []
        web = [u for u in mime.urls() if link(u)]
        files = [Path(u.toLocalFile()) for u in mime.urls() if u.isLocalFile()]
        pictures = [f for f in files if f.suffix.lower() in PICTURE]
        only_picture = mime.hasImage() and not re.search(r"<a\b", mime.html() if mime.hasHtml() else "", re.I)
        try:
            if pictures:
                out = [self.keep_picture(f) for f in pictures]
            elif only_picture:
                out = [self.keep_picture(QImage(mime.imageData()))]
            elif web:
                out = [link(web[0], link_title(mime)), *map(link, web[1:])]
        except (OSError, ValueError) as err:
            QMessageBox.warning(self, "Picture", str(err))
            return ""
        return "\n\n".join(out) if out else "" if files else mime.text()

    def keep_picture(self, source):
        """Put a picture in the hub's folder, where the hub can show it."""
        if not self.hub.folder:
            raise ValueError("Connect to the hub first (••• → Sync with the hub). Pictures are kept in its folder.")
        folder = self.hub.workspace / PICTURES
        name = f"{dt.datetime.now():%Y-%m-%d-%H%M%S}-{secrets.token_hex(3)}"
        folder.mkdir(parents=True, exist_ok=True)
        if isinstance(source, QImage):
            if source.isNull() or not source.save(str(folder / f"{name}.png")):
                raise ValueError("That picture couldn't be kept.")
            return f"![picture]({PICTURES}/{name}.png)"
        if source.stat().st_size > BIGGEST:
            raise ValueError(f"{source.name} is over 25 MB.")
        if not QImageReader(str(source)).canRead():
            raise ValueError(f"{source.name} can't be read as a picture.")
        shutil.copyfile(source, folder / (name + source.suffix.lower()))
        title = re.sub(r"[\[\]\\]", "", source.stem) or "picture"
        return f"![{title}]({PICTURES}/{escaped(name + source.suffix.lower())})"

    def picture(self, address):
        """A note's own picture, for the page. Nothing else is ever loaded."""
        name = address.rsplit("/", 1)[-1]
        if not self.hub.folder or address != f"{PICTURES}/{name}" or name.startswith("."):
            return None
        reader = QImageReader(str(self.hub.workspace / PICTURES / name))
        size, room = reader.size(), max(120, self.reading.viewport().width() - 24)
        if size.isValid():
            reader.setScaledSize(size.scaled(QSize(min(room, size.width()), 320), Qt.KeepAspectRatio))
        return reader.read()

    def dropped_on(self, row, mime):
        """A link, a picture or words let go on a section of the map, or on the page of the outline."""
        place = self.place_of(row) if row else self.outlined
        text = self.taken(mime).strip()
        if not text:
            return
        self.keep_entry(place, text)
        self.store.save()
        self.trade()
        self.open_outline(place)

    def open_link(self, url):
        """Outside Outline, once the address has been seen."""
        address = link(url)
        if address and QMessageBox.question(self, "Open in your browser?", address, QMessageBox.Open | QMessageBox.Cancel,
                                            QMessageBox.Open) == QMessageBox.Open:
            QDesktopServices.openUrl(url)

    # the hub ------------------------------------------------------------------------

    def trade(self):
        """Every second: read what the hub said, write what is new here. A fault is shown and tried again."""
        try:
            if self.hub.folder and not self.hub.paused and not self.scanner.isActive():
                if self.hub.look():
                    self.heard()
                self.gather()
                self.hub.tell(list(self.rows.values()), self.synced["removed"])
            self.fault = ""
        except Exception as err:   # nothing here may stop the panel, or the next try
            self.fault = f"Something went wrong: {type(err).__name__}, {err}"
        self.show_sync_state()

    def heard(self):
        for key, p in self.hub.placed.items():
            if p["text"] is None:
                continue
            note = self.find_note(key)[1]
            if note and millis(p["edited"]) > millis(note.get("edited") or note["at"]):
                notes.change(note, p["text"], p["edited"])   # changed in the hub since
                self.store.save()
        sent = self.hub.sent
        if sent and millis(sent["at"]) > millis(self.synced.get("seen")):
            self.synced["seen"] = sent["at"]
            self.remember_page(sent)
            self.store.save()
            self.draw_map()
            if millis(stamp()) - millis(sent["at"]) < OLD:
                quote = {"exact": sent["quote"], "prefix": sent["before"], "suffix": sent["after"]}
                self.reveal_panel()
                self.open_outline(self.place_sent(sent), quote if sent["quote"] else None)
                self.map.reveal(self.here())

    def gather(self):
        if self.gathered == self.store.saves:
            return
        self.gathered = self.store.saves
        found, self.left = notes.share(list(self.by_title.values()), self.store.data["volumes"], self.synced["notes"],
                                       self.synced.get("answers", False), self.synced.get("since", ""))
        self.rows = {n["id"]: n for n in found}

    def sync_state(self):
        """(a word for the button, whether it needs looking at)."""
        if not self.hub.folder:
            return "", False
        if self.hub.paused:
            return "Sync paused", False
        if self.fault or self.hub.write_error or self.hub.read_error:
            return "Sync failed", True
        states = [self.hub.state(n)[0] for n in self.rows.values()]
        if any(s in ATTENTION for s in states):
            return f"{sum(s in ATTENTION for s in states)} to check", True
        waiting = states.count("waiting") + states.count("error")
        return f"{waiting} waiting" if waiting else "Synced", False

    def show_sync_state(self):
        text, bad = self.sync_state()
        if (text, bad) != (self.hub_button.text(), self.hub_button.property("bad")):
            self.hub_button.setText(text)
            self.hub_button.setProperty("bad", bad)
            self.hub_button.style().polish(self.hub_button)
            self.hub_button.setVisible(bool(text))
            self.fit_content()
        if self.syncing:
            self.draw_sync()
        elif self.outlined:
            self.draw_outline()

    def show_sync(self):
        place = self.outlined or (self.last_place if self.syncing else None)
        self.explain("Sync with the hub", "", "SYNC")
        self.syncing, self.last_place = True, place
        self.draw_sync()

    def draw_sync(self):
        hub, (word, _) = self.hub, self.sync_state()
        if not hub.folder:
            lines = ["**[Choose the folder…](sync:folder)**",
                     "With the hub on this computer, it's the folder the hub reads your documents from (`data`, unless "
                     "you gave it another). With the hub on another computer, it's the one you chose in the hub's "
                     "settings, under **Folder on this computer**.",
                     "Outline and the CS Learning hub then share your notes through `Shared/Outline` in it. "
                     "Nothing goes over a network."]
        else:
            when = lambda t: f"{t:%H:%M:%S}" if t else "not yet"
            problems = [e for e in (self.fault, hub.write_error, hub.read_error) if e]
            lines = [f"**{word}**" + (". " + ". ".join(problems) + ". It tries again by itself." if problems else ""),
                     f"Folder: `{hub.folder}`",
                     f"Last heard from the hub: {when(hub.read_at)}  \nLast wrote: {when(hub.wrote_at)}"]
            states = [(n, *hub.state(n)) for n in self.rows.values()]
            done = sum(s == "placed" for _, s, _ in states)
            lines.append(f"{done} of {len(states)} note{'s' * (len(states) != 1)} in the hub")
            for title, wanted in (("To check", ATTENTION), ("Waiting", ("waiting", "error"))):
                some = [f"- {self.of_entry(n)}  \n  *{says}*" + (f" · [Send again](note:again:{n['id']})" if s in ATTENTION else "")
                        for n, s, says in states if s in wanted]
                if some:
                    more = [f"- and {len(some) - 20} more"] if len(some) > 20 else []
                    lines += [f"### {title}", "\n".join(some[:20] + more)]
            if any(s == "waiting" for _, s, _ in states):
                lines.append("The hub takes notes in while its page is open, on any device.")
            if self.left:
                lines.append(f"{self.left} note{'s' * (self.left != 1)} stay{'s' * (self.left == 1)} here: their gauntlet "
                             "isn't found, or its pages have no address (run `npm run build` in the workbook).")
            answers = self.synced.get("answers", False)
            lines += ["---", " · ".join(("[Sync now](sync:now)", "[Resume](sync:pause)" if hub.paused else "[Pause](sync:pause)",
                                         "[Choose another folder…](sync:folder)", "[Disconnect](sync:leave)")),
                      "Practice answers: " + ("sent too. [Keep them here](sync:answers)" if answers else
                                              "kept here. [Send them too](sync:answers)")]
        text = "\n\n".join(lines)
        if text != self.shown:
            self.shown = text
            at = self.reading.verticalScrollBar().value()
            self.reading.display(text)
            self.reading.verticalScrollBar().setValue(at)

    @staticmethod
    def of_entry(n):
        text = re.sub(r"\s+", " ", re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", n["text"] or n["quote"])).strip()
        return f"**{n['heading'] or n['title']}**: " + (text if len(text) <= 80 else text[:80] + "…")

    def sync_link(self, action):
        if action == "folder":
            self.choose_hub()
            return
        if action == "now":
            self.hub.now()
        elif action == "pause":
            self.synced["paused"] = not self.hub.paused
            self.hub.now()
        elif action == "answers":
            self.synced["answers"] = not self.synced.get("answers", False)
        elif action == "leave":
            if QMessageBox.question(self, "Sync with the hub", "Stop syncing? Your notes stay here, and the hub keeps "
                                    "the ones it has.") != QMessageBox.Yes:
                return
            self.hub.leave()
        self.store.save()
        self.gathered = None
        self.trade()

    def choose_hub(self):
        chosen = QFileDialog.getExistingDirectory(self, "The folder shared with the hub", str(self.hub.workspace or Path.home()))
        if not chosen:
            return
        workspace = HubSync.workspace_of(chosen)
        if not HubSync.is_workspace(workspace) and QMessageBox.question(
                self, "Sync with the hub", f"There's no Shared folder in {workspace} yet. Make one there? The hub has to "
                "use the same folder.", QMessageBox.Yes | QMessageBox.No, QMessageBox.Yes) != QMessageBox.Yes:
            return
        self.scan()   # nothing has been read yet if no gauntlet is open
        self.finish_scan()
        found, _ = notes.share(list(self.by_title.values()), self.store.data["volumes"], self.synced["notes"], False)
        if found and not self.synced.get("folder"):
            count = f"{len(found)} note{'s' * (len(found) != 1)}"
            every = QMessageBox.question(self, "Sync with the hub", f"You have {count} from before. Send "
                                         f"{'them' if len(found) != 1 else 'it'} to the hub too?") == QMessageBox.Yes
            self.synced["since"] = "" if every else dt.datetime.now().isoformat(timespec="microseconds")
        self.hub.choose(workspace)
        self.store.save()
        self.gathered = None
        self.trade()
        if self.outlined:
            self.draw_outline()
