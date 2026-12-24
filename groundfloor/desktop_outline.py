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
from PySide6.QtGui import QCursor, QDesktopServices, QImage, QImageReader
from PySide6.QtWidgets import QFileDialog, QHBoxLayout, QLabel, QMessageBox, QPlainTextEdit, QVBoxLayout, QWidget

import notes
from desktop_beside import among, flat
from desktop_map import HUB, Row
from desktop_outlines import PAGE
from desktop_window import button
from hubsync import HubSync, millis, stamp

# Where notes go: a page's file name, its place in the hub, its title, and the section. `row` when a gauntlet here has it.
Place = namedtuple("Place", "page doc title heading slug row", defaults=("", None))

PICTURES = "Shared/Outline/pictures"   # as a note names it: from the top of the hub's workspace
PICTURE = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
BIGGEST = 25 * 1024 * 1024
PAGES = 30          # pages from the hub kept on the map
OLD = 12 * 3600e3   # a section sent longer ago than this doesn't open by itself
EMPTY = "Nothing here yet. Start typing to write a note, or drop a link or a picture on this page."
ATTENTION = ("nopage", "removed")


def quoted(text):
    """A note among the text it is on."""
    return "\n".join("> " + line for line in text.split("\n"))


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

    def __init__(self, take, quick=False):
        super().__init__()
        self.take, self.quick = take, quick   # quick: Enter adds
        self.setTabChangesFocus(True)

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Return, Qt.Key_Enter) and (event.modifiers() & Qt.ControlModifier or
                                                                 self.quick and not event.modifiers() & Qt.ShiftModifier):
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
        self.rows, self.staying, self.gathered = {}, 0, None
        self.fault = ""
        self.sections, self.marks = [], []   # of the full module: each one's place, and where it starts in the text
        self.placing = False                 # the text is being drawn or moved from here, not read on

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
        for w in (self.module, self.command, self.answer, *self.ratings, self.done, self.folder, self.open, self.pick,
                   self.submit_button, self.more):
            w.hide()
        self.writing = False
        self.arrange()
        self.reading.takes = True
        self.write_in(self.synced["drafts"].get(self.draft_key(), ""))
        self.shown = None
        self.draw_outline(to_end=True)
        if self.by_title:
            self.mark_map()
        self.reading.setFocus()

    def leave_outline(self):
        """The rest of the panel is about to show something else."""
        if self.outlined:
            self.keep_draft()
        self.outlined, self.syncing, self.shown = None, False, None
        self.outline_box.hide()
        self.reading.takes = False
        self.leave_shelf()

    # the full module ---------------------------------------------------------

    @property
    def whole(self):
        return bool(self.prefs.get("whole")) and not self.named

    def set_whole(self, on):
        """The full module at once, or one task at a time."""
        self.flush()
        self.prefs["whole"] = on
        self.store.save()
        place = self.outlined
        if self.engine:   # the list of gauntlets may still be on its way
            self.by_title.setdefault(self.engine.vol.title, self.engine.vol)
        if on:
            row = self.viewing or self.here()
            if row or place:
                self.open_outline(place or self.place_of(row))
        elif place and place.row:
            self.go_to(place.row)
        elif place:
            self.open_outline(place)
        self.arrange()

    def whole_of(self, place):
        """[(place, its words)] for every section of a module, or of a page the hub sent."""
        if not place.row:
            page = self.synced["pages"].get(place.page, {"sections": []})
            found = [(place._replace(heading=s["text"], slug=s["slug"]), "") for s in page["sections"]]
            return found or [(place, "")]
        volume = self.by_title[place.row.title]
        module = next(m for m in volume.modules if m.id == place.row.module)
        units = {}
        for a in module.activities:
            units.setdefault(a.unit, []).append(a)
        slugs = {notes.squeeze(s["text"]).casefold(): s["slug"]
                 for s in self.synced["pages"].get(place.page, {"sections": []})["sections"]}
        found = []
        for unit, tasks in units.items():
            one = self.place_of(place.row._replace(unit=unit))
            one = one._replace(doc=place.doc, slug=slugs.get(notes.squeeze(one.heading).casefold(), ""))
            words = "\n\n".join((f"**{a.title}**\n\n" if len(tasks) > 1 and a.title != unit else "") + a.prompt for a in tasks)
            found.append((one, words))
        return found

    def draw_whole(self):
        """Every section with what was written under it. What is being read stays where it is on the screen."""
        found, heads, text = self.whole_of(self.outlined), [], []
        done = self.finished(self.outlined.row.title) if self.outlined.row else set()
        for place, words in found:
            head = place.heading or place.title
            if place.row:
                head = place.row.unit
                tasks = self.tasks(place.row)
                if tasks and all(a.id in done for a in tasks):
                    head = "✓ " + head
            heads.append(notes.squeeze(head))
            parts, rest = among(words, self.under(place))
            text += [f"# {head}"]
            for chunk, mine in parts:
                text += [chunk, *(quoted(self.entry_md(n, place, chunk)) for n in mine)]
            text += [quoted(self.entry_md(n, place)) for n in rest]
        text = "\n\n".join(filter(None, text))
        fresh = self.shown is None
        self.name_section()
        if text == self.shown:
            return
        bar, was = self.reading.verticalScrollBar(), self.marks
        before = self.section_index()
        off = bar.value() - self.mark_top(was[before]) if was and not fresh and before < len(was) else 0
        self.placing = True
        self.shown = text
        self.reading.display(text)
        self.sections = [place for place, _ in found]
        self.marks, block, left = [], self.reading.document().begin(), list(heads)
        while block.isValid() and left:
            if block.blockFormat().headingLevel() == 1 and notes.squeeze(block.text()) == left[0]:
                self.marks.append(block.position())
                left.pop(0)
            block = block.next()
        if len(self.marks) == len(found):
            self.mark_parts([(place, words, at) for (place, words), at in zip(found, self.marks)])
        at = self.section_index()
        if at < len(self.marks):
            bar.setValue(self.mark_top(self.marks[at]) + off)
        self.placing = False

    def mark_top(self, position):
        block = self.reading.document().findBlock(position)
        return int(self.reading.document().documentLayout().blockBoundingRect(block).top()) - 2

    def section_index(self):
        same = lambda p: (p.page, p.heading, p.row and p.row.unit)
        return next((i for i, p in enumerate(self.sections) if same(p) == same(self.outlined)), 0)

    def name_section(self):
        place = self.outlined
        written = sum(not n.get("answer") for n in self.under(place))
        self.heading(f"{place.row.module if place.row else 'FROM THE HUB'}   ·   {written} note{'s' * (written != 1)}"
                     f"   ·   {place.title}", place.heading or place.title)
        self.quote_line()

    def read_on(self, value):
        """The section being read is the one notes go to. At the end of the page the last ones can't reach the top, so
        the line that decides moves down the window as the page is read."""
        if not self.outlined or not self.whole or self.placing or self.writing or not self.marks:
            return
        bar = self.reading.verticalScrollBar()
        line = value + 8 + (self.reading.viewport().height() - 16) * (value / bar.maximum() if bar.maximum() else 0)
        self.now_reading(max((i for i, m in enumerate(self.marks) if self.mark_top(m) <= line), default=0))

    def point_at(self):
        """A click in a section, or words selected in it, choose it too."""
        if not self.outlined or not self.whole or self.placing or self.writing or not self.marks:
            return
        at = self.reading.textCursor().selectionStart()
        self.now_reading(max((i for i, m in enumerate(self.marks) if m <= at), default=0))

    def now_reading(self, index):
        if index == self.section_index():
            return
        self.keep_draft()
        self.outlined, self.quote = self.sections[index], None
        self.write_in(self.synced["drafts"].get(self.draft_key(), ""))
        self.name_section()
        self.mark_map()
        self.keep_place()
        self.name_buttons()

    def coming_section(self):
        """The one after the section being read, in this module or the next."""
        at = self.section_index() + 1
        if at < len(self.sections):
            return self.sections[at]
        row = self.outlined.row
        if not row:
            return None
        modules = [m for m in self.by_title[row.title].modules if m.activities]
        after = next((i for i, m in enumerate(modules) if m.id == row.module), len(modules)) + 1
        return self.place_of(row._replace(module=modules[after].id, unit=modules[after].activities[0].unit)) \
            if after < len(modules) else None

    def keep_place(self):
        row = self.outlined.row
        if row:
            self.prefs["reading"] = [row.title, row.module, row.unit]
            self.draft.start()   # saved with the draft, not at every section scrolled past

    def where_read(self):
        """Where the open gauntlet was last read, or its current task."""
        volume, kept = self.engine.vol, self.prefs.get("reading")
        self.by_title[volume.title] = volume
        if kept and kept[0] == volume.title and any([a.module, a.unit] == kept[1:] for a in volume.activities()):
            return self.place_of(Row(volume.path, *kept))
        row = self.here()
        if row.unit is None:
            row = row._replace(unit=next(m for m in volume.modules if m.id == row.module).activities[0].unit)
        return self.place_of(row)

    def take_words(self):
        """The words selected in the text are what the note is on."""
        cursor, row = self.reading.textCursor(), self.outlined.row
        words = cursor.selectedText().replace("\u2029", " ").replace("\u2028", " ").strip()
        if not words or not row or self.editing:
            return
        module = next(m for m in self.by_title[row.title].modules if m.id == row.module)
        found = notes.locate(module, row.unit, "", words)
        if notes.squeeze(found.get("exact", "")) == notes.squeeze(words):
            self.quote = found
            self.quote_line()

    def quote_line(self):
        if self.named:
            self.aim()
            return
        short = self.quote["exact"] if self.quote else ""
        self.on_words.setText("On “" + (short if len(short) <= 160 else short[:160] + "…") + "”")
        self.on_words.setVisible(bool(self.quote))
        self.drop_words.setVisible(bool(self.quote and not self.editing))
        self.cancel.setVisible(bool(self.editing))
        self.to_practice.setVisible(not self.editing and not self.whole)
        self.add_button.setText("Save" if self.editing else "Add")

    def draw_outline(self, to_end=False):
        if self.named:
            self.draw_shelf()
            self.aim()
            return
        if self.whole:
            self.draw_whole()
            return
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
        self.quote_line()

    def read_md(self, words, place, rest=False):
        """A task's or a section's text, with what you wrote on its paragraphs under them. `rest`: and the other notes last."""
        parts, others = among(words, self.under(place))
        text = [t for chunk, mine in parts for t in (chunk, *(quoted(self.entry_md(n, place, chunk, said=False)) for n in mine))]
        return "\n\n".join(text + [quoted(self.entry_md(n, place, said=False)) for n in others if rest])

    def entry_md(self, n, place=None, near="", said=True):
        """`near`: the paragraph it is shown under, whose words aren't said again. `said`: with how its sync stands."""
        when = n["at"][:16].replace("T", " ")
        if n.get("answer"):
            return self.note_md(n)
        on = notes.squeeze(n["exact"]) if n.get("selected", True) and n["exact"] else ""
        quote = f"> {n['exact']}\n\n" if on and on not in (notes.squeeze((place or self.outlined).heading), flat(near)) else ""
        state, says = self.state_of(n)
        again = f" · [Send again](note:again:{n['id']})" if state in ATTENTION else ""
        return (f"{quote}{n['text']}\n\n*{when}{' · ' + says if said else ''}*{again if said else ''} · [Edit](note:edit:{n['id']}) · "
                f"[To an outline…](note:outline:{n['id']}) · [Delete](note:delete:{n['id']})")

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
        if self.shelf == "large":
            self.close_large()
        elif self.named:
            self.show_library()
        elif self.syncing and self.last_place and self.last_place.page.startswith(PAGE):
            self.open_named(self.last_place.page[len(PAGE):])
        elif self.syncing and self.last_place:
            self.open_outline(self.last_place)
        elif self.whole and self.engine and not self.outlined:
            self.open_outline(self.where_read())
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
        if self.named:
            if self.editing:
                self.save_line(text)
                self.stop_editing()
            elif text:
                self.write_in("")
                self.synced["drafts"].pop(self.draft_key(), None)
                self.add_lines(text)
            self.store.save()
            self.aim()
            return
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

    def keep_entry(self, place, text, quote=None, on=""):
        if place.row:
            volume = self.by_title[place.row.title]
            module = next(m for m in volume.modules if m.id == place.row.module)
            note = notes.make(module, place.row.unit, None, text)
            note.update(quote and {**quote, "selected": True} or on and {"on": on} or {})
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
            self.write()
            return
        if action == "outline":
            self.pick_outline(lambda to: (self.library.add(to, self.note_things(note)), self.kept_outlines()), QCursor.pos())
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

    def dropped_on(self, row, mime, part=None):
        """A link, a picture or words let go on a section of the map, on a paragraph, or on the page of the outline."""
        text = self.taken(mime).strip()
        if part and text:
            self.keep_on(part.place, part.words, text)
        place = self.place_of(row) if row else self.outlined
        if part or not text or not place:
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
            self.trade_outlines()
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
        found, self.staying = notes.share(list(self.by_title.values()), self.store.data["volumes"], self.synced["notes"],
                                       self.synced.get("answers", False), self.synced.get("since", ""))
        self.rows = {n["id"]: n for n in found}

    def sync_state(self):
        """(a word for the button, whether it needs looking at)."""
        if not self.hub.folder:
            return "", False
        if self.hub.paused:
            return "Sync paused", False
        if self.fault or self.hub.write_error or self.hub.read_error or self.library.errors:
            return "Sync failed", True
        states = [self.hub.state(n)[0] for n in self.rows.values()]
        if any(s in ATTENTION for s in states):
            return f"{sum(s in ATTENTION for s in states)} to check", True
        waiting = states.count("waiting") + states.count("error") + self.library.waiting()
        return f"{waiting} waiting" if waiting else "Synced", False

    def show_sync_state(self):
        text, bad = self.sync_state()
        if (text, bad) != (self.hub_button.text(), self.hub_button.property("bad")):
            self.hub_button.setText(text)
            self.hub_button.setProperty("bad", bad)
            self.hub_button.style().polish(self.hub_button)
            self.hub_button.setVisible(bool(text))
            self.bar_sync.setText("" if not text else "!" if bad else "✓" if text == "Synced" else "‖" if self.hub.paused else text.split()[0])
            self.bar_sync.setToolTip(text)
            self.bar_sync.setAccessibleName("Sync with the hub: " + text)
            self.bar_sync.setProperty("bad", bad)
            self.bar_sync.style().polish(self.bar_sync)
            self.bar_sync.setVisible(bool(text))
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
            problems = [e for e in (self.fault, hub.write_error, hub.read_error, *self.library.errors.values()) if e]
            lines = [f"**{word}**" + (". " + ". ".join(problems) + ". It tries again by itself." if problems else ""),
                     f"Folder: `{hub.folder}`",
                     f"Last heard from the hub: {when(hub.read_at)}  \nLast wrote: {when(hub.wrote_at)}"]
            states = [(n, *hub.state(n)) for n in self.rows.values()]
            done = sum(s == "placed" for _, s, _ in states)
            lines.append(f"{done} of {len(states)} note{'s' * (len(states) != 1)} in the hub")
            count, waits = len(self.library.all()), self.library.waiting()
            if count or waits:
                lines.append(f"{count} outline{'s' * (count != 1)}" + (f", {waits} with changes the hub hasn't taken yet" if waits else ", all in the hub"))
            for title, wanted in (("To check", ATTENTION), ("Waiting", ("waiting", "error"))):
                some = [f"- {self.of_entry(n)}  \n  *{says}*" + (f" · [Send again](note:again:{n['id']})" if s in ATTENTION else "")
                        for n, s, says in states if s in wanted]
                if some:
                    more = [f"- and {len(some) - 20} more"] if len(some) > 20 else []
                    lines += [f"### {title}", "\n".join(some[:20] + more)]
            if waits or any(s == "waiting" for _, s, _ in states):
                lines.append("The hub takes notes in while its page is open, on any device.")
            if self.staying:
                lines.append(f"{self.staying} note{'s' * (self.staying != 1)} stay{'s' * (self.staying == 1)} here: their gauntlet "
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
            self.library.seen.clear()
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
            self.library.forget()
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
        self.library.forget()
        self.images.clear()
        self.store.save()
        self.gathered = None
        self.trade()
        if self.outlined:
            self.draw_outline()
