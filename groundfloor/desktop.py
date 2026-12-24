"""Outline, the desktop client: practice on the Gauntlets, and notes on what is being read in the hub. The terminal and the
panel share the same Store and Engine."""

import datetime as dt
import json
import zipfile
from argparse import Namespace
from pathlib import Path

from PySide6.QtCore import QLockFile, Qt, QTimer
from PySide6.QtGui import QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QApplication, QFileDialog, QFrame, QInputDialog, QLabel, QLineEdit, QMessageBox, QPlainTextEdit,
    QProgressBar, QSizePolicy, QVBoxLayout, QWidget,
)

import groundfloor as gf
import notes
from desktop_beside import Adding
from desktop_map import HUB, Divided, GauntletMap, Preview, Reading, Row, short_title
from desktop_native import hide_dock_icon
from desktop_outlines import Shelving
from desktop_outline import Composer, Outlining
from desktop_window import Appearing, Handle, Panel, button, row


class Cancelled(Exception):
    pass


UNREADABLE = (OSError, ValueError, KeyError, zipfile.BadZipFile)
ALL_NOTES = "YOUR NOTES"
MAP_ROOM = 640   # opening the map makes a shorter floating panel this tall


class Practice(Shelving, Outlining, Adding, Panel):
    def __init__(self, store, args):
        # Apply a launch override once, even if no volume has been opened yet.
        if args.theme is not None:
            store.data["theme_preference"] = args.theme
            store.save()
        super().__init__(store)
        self.args = Namespace(**{**vars(args), "theme": None})
        self.engine = self.task = None
        self.left = self.onward = None   # the task just gone on from, and the same one if there is more of it
        self.excluded = set()
        self.rating = False
        self.timer = QTimer(self, interval=600, singleShot=True)
        self.timer.timeout.connect(self.flush)
        self.follow = QTimer(self, interval=2000)
        self.follow.timeout.connect(self.sync)
        self.seen = self.incoming = None
        self.sync_note = ""
        self.nearby = []
        self.by_title = {}
        self.found = {}         # every gauntlet found, by where it is
        self.waiting = []       # those still to be read
        self.viewing = None     # the section on show, when it isn't the current task
        self.scanner = QTimer(self, interval=0)
        self.scanner.timeout.connect(self.scan_next)
        self.make_outline()
        self.make_library()

        self.view = button("Map", self.toggle_map, "view", "Show or hide the map of every gauntlet")
        self.full = button("Full", lambda: self.set_whole(not self.whole), "view", "The full module at once, or one task at a time")
        self.full.setCheckable(True)
        for b in (self.view, self.full, self.pictures_button, self.shelf_button):
            self.head.insertWidget(1, b)
        self.details = QFrame(objectName="paper")   # the text, what is written about it, and a strip saying what it is
        content = QVBoxLayout(self.details)
        content.setContentsMargins(0, 0, 0, 0)
        content.setSpacing(0)
        self.map = GauntletMap(self)
        self.map.chosen.connect(self.go_to)
        self.map.pointed.connect(self.preview)
        self.map.dropped.connect(self.dropped_on)
        self.flyout = Preview(self)
        self.split = Divided(self)
        self.split.addWidget(self.details)
        self.split.addWidget(self.map)
        self.split.setCollapsible(0, False)
        self.split.setStretchFactor(0, 1)
        self.split.setStretchFactor(1, 0)
        self.split.handle(1).setToolTip("Drag to give the task or the map more room")
        self.split.splitterMoved.connect(self.divided)
        self.body.addWidget(self.split, 1)
        self.reading = Reading(openLinks=False)
        self.reading.setMinimumHeight(52)
        self.reading.anchorClicked.connect(self.follow_link)
        self.reading.dropped.connect(lambda mime, part: self.dropped_on(None, mime, part))
        self.reading.picture = self.picture
        self.reading.scrolled.connect(self.scrolled)
        self.reading.verticalScrollBar().valueChanged.connect(self.read_on)
        self.reading.cursorPositionChanged.connect(self.point_at)
        page = QVBoxLayout()
        page.setContentsMargins(9, 6, 3, 0)
        page.addWidget(self.make_stack(self.reading))
        content.addLayout(page, 1)

        self.writing = False   # the box to write in is open
        self.box = QWidget(objectName="box")
        self.within = QVBoxLayout(self.box)
        self.within.setContentsMargins(9, 6, 9, 7)
        self.within.setSpacing(6)
        content.addWidget(self.box)

        # All that is over the text's own strip while the pointer is on the panel: one line to write in, and Next.
        self.bar = QFrame(self.details, objectName="bar")
        self.bar_shown = Appearing(self.bar)
        bar = row(self.bar)
        bar.setContentsMargins(7, 4, 18, 4)   # clear of the corner that resizes
        bar.setSpacing(5)
        self.bar_back = button("← Task", self.go_back)
        self.line = button("", lambda: self.write(), "line", "Write. Or just start typing")
        self.line.setCursor(Qt.IBeamCursor)
        self.line.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        self.next_button = button("Next", self.go_on, "primary")
        bar.addWidget(self.bar_back)
        bar.addWidget(self.line, 1)
        self.bar_sync = button("", self.show_sync, "view")
        self.bar_sync.hide()
        bar.addWidget(self.next_button)
        bar.addWidget(self.bar_sync)

        self.tools = QWidget(objectName="tools")
        tools = row(self.tools)
        tools.setSpacing(1)
        self.back = button("← Task", self.go_back)
        self.hint = button("Hint", lambda: self.help_for(self.task.hint))
        self.reference = button("Reference", lambda: self.help_for(lambda: self.task.reference(True)))
        self.practice = button("Checks", lambda: self.execute("v"))
        self.note = button("Notes", self.show_outline, tip="Write about the selected words, or this section")
        for b in (self.back, self.hint, self.reference, self.practice, self.note):
            tools.addWidget(b)
        tools.addStretch()
        self.submit_button = button("Next", self.go_on, "primary")
        tools.addWidget(self.submit_button)
        self.command = QLineEdit(placeholderText="Practice command   ·   ? for help")
        self.command.returnPressed.connect(lambda: self.execute(self.command.text()))
        self.within.addWidget(self.command)
        self.answer = QPlainTextEdit()
        self.answer.setTabChangesFocus(True)
        self.answer.textChanged.connect(self.edited)
        self.within.addWidget(self.answer)

        self.ratings = []
        for n in (1, 2, 3):
            b = button("", lambda checked, score=n: self.rate(score), "secondary")
            self.ratings.append(b)
            self.within.addWidget(b)
        self.done = button("Done for now", self.close)
        self.folder = button("Open folder", lambda: self.browse(True))
        self.open = button("Open file…", self.browse_file, "primary")
        self.pick = button("Choose volume…", self.choose_volume, "primary")
        self.more = button("Next", self.go_on, "primary")
        footer = row()
        for b in (self.done, self.folder):
            footer.addWidget(b)
        footer.addStretch()
        for b in (self.open, self.pick, self.more):
            footer.addWidget(b)
        self.within.addWidget(self.tools)
        self.within.addLayout(footer)
        self.within.addWidget(self.outline_box)
        self.within.addWidget(self.finder)

        self.strip = Handle(self, self.details, "strip")
        about = QVBoxLayout(self.strip)
        about.setContentsMargins(12, 0, 18, 6)
        about.setSpacing(1)
        self.progress = QProgressBar(textVisible=False)
        self.progress.setFixedHeight(2)
        about.addWidget(self.progress)
        about.addSpacing(3)
        self.title, self.meta, self.module = (QLabel(objectName=name) for name in ("title", "meta", "module"))
        for label in (self.title, self.meta, self.module):
            label.setTextFormat(Qt.PlainText)
            label.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        self.meta.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Fixed)
        named, where = row(), row()
        named.addWidget(self.title, 1, Qt.AlignLeft)   # as wide as its words
        named.addWidget(self.hub_button)
        where.addWidget(self.meta, 0, Qt.AlignLeft)
        where.addWidget(self.module, 1, Qt.AlignLeft)
        about.addLayout(named)
        about.addLayout(where)
        self.strip.setMinimumHeight(self.bar.sizeHint().height())
        content.addWidget(self.strip)
        self.make_beside(Composer(self.taken, quick=True))
        QShortcut(QKeySequence("Ctrl+T"), self, activated=lambda: self.set_dark(not self.dark))
        QShortcut(QKeySequence.Save, self, activated=self.go_on)
        QShortcut(QKeySequence.Quit, self, activated=QApplication.quit)
        QShortcut(QKeySequence.Open, self, activated=self.browse_file)
        QShortcut(QKeySequence("Escape"), self, activated=self.escape)
        QShortcut(QKeySequence("F4"), self, activated=self.defer)
        self.restore_style()
        self.welcome()

    def set_dark(self, enabled):
        self.store.data["theme_preference"] = "dark" if enabled else "light"
        self.store.save()
        self.restore_style()
        if self.engine:
            self.refresh_progress()

    def restore_style(self):
        super().restore_style()
        if hasattr(self, "map"):
            c = self.colours
            self.reading.recolour(self.accent, (c.desk, c.raised), dict(words=c.paper, heading=c.chrome, quote=c.rail, code=c.raised, link=c.hover)
                                  if self.prefs.get("clear") else None)
            self.map.viewport().update()
            self.split.handle(1).update()

    def welcome(self):
        self.leave_outline()
        self.summary = "Choose a volume"
        self.heading("PRACTICE", "Open a Gauntlet volume")
        self.nearby = gf.library(self.store)
        count = len(self.nearby)
        self.reading.display((f"Found {count} volume{'s' * (count != 1)} next to Outline. "
                              "To use another copy, open **•••**." if count else
                              "Choose a Markdown file, HTML page, site folder or ZIP.") +
                             " Outline will remember your place.\n\n"
                             "**Drag the strip below** to move this panel. Point at the panel for its controls: "
                             "the three window icons float it or fit it to either edge of your screen.")
        self.controls()

    def choose(self, choices, what, current=0):
        if not choices:
            raise ValueError(f"No {what} found.")
        labels = [f"{i}. {label}" for i, (_, label) in enumerate(choices, 1)]
        label, ok = QInputDialog.getItem(self, "Outline", f"Choose a {what}", labels, current, False)
        if not ok:
            raise Cancelled()
        return choices[labels.index(label)][0]

    def choose_volume(self):
        found = gf.library(self.store)
        if not found:
            QMessageBox.information(self, "Outline", "No volumes found next to Outline. "
                                    "Use Open file or Open folder instead.")
            return
        open_now = self.engine.vol.title if self.engine else None
        titles = [title for _, title in found]
        try:
            source = self.choose(found, "volume", titles.index(open_now) if open_now in titles else 0)
        except Cancelled:
            return
        self.load(source)

    # the map --------------------------------------------------------------

    def scan(self):
        """Read every gauntlet for the map, one at a time so the panel stays responsive."""
        self.waiting = gf.library(self.store)
        self.scanner.start()

    def scan_next(self):
        if not self.waiting:
            self.scanner.stop()
            self.draw_map()
            return
        where, _ = self.waiting.pop(0)
        state = gf.source_state(where)
        known = self.found.get(where)
        if known and known.state and known.state[0] == state:
            return
        try:
            volume = gf.open_volume(where)
        except UNREADABLE:
            return   # the last good copy, if there is one, stays
        volume.state = state, None
        if volume.modules:
            self.found[where] = volume

    def finish_scan(self):
        while self.scanner.isActive():
            self.scan_next()

    def volumes(self):
        """Every gauntlet, in the library's order, with the open one as it is now."""
        found = [self.found[where] for where, _ in gf.library(self.store) if where in self.found]
        if self.engine:
            titles = [v.title for v in found]
            if self.engine.vol.title in titles:
                found[titles.index(self.engine.vol.title)] = self.engine.vol
            else:
                found.insert(0, self.engine.vol)
        return found

    def here(self):
        """The section being worked on, for the map."""
        if self.outlined and not self.named:
            place = self.outlined
            return place.row or Row(HUB, place.title, place.page, place.slug or None)
        if not self.engine:
            return None
        a = self.task.activity if self.task else None
        module = a.module if a else self.engine.current_module().id
        return Row(self.engine.vol.path, self.engine.vol.title, module, a.unit if a else None)

    def draw_map(self):
        shown = self.volumes()
        self.by_title = {v.title: v for v in shown}
        fresh = self.map.fill(shown, self.pages())
        self.mark_map()
        self.gathered = None   # a note may have a page now
        if fresh and self.here():
            self.map.reveal(self.here())

    def tasks(self, row):
        volume = self.by_title[row.title]
        return [a for m in volume.modules if row.module in (None, m.id)
                for a in m.activities if row.unit in (None, a.unit)]

    def finished(self, title):
        items = self.store.data["volumes"].get(title, {}).get("items", {})
        return {key for key, item in items.items() if item.get("status") == "done"}

    def mark_map(self):
        counts = {}
        for title, volume in self.by_title.items():
            done = self.finished(title)
            for a in volume.activities():
                for key in ((title, None, None), (title, a.module, None), (title, a.module, a.unit)):
                    d, n = counts.get(key, (0, 0))
                    counts[key] = d + (a.id in done), n + 1
        self.map.mark(lambda row: counts.get(tuple(row[1:]), (0, 0)), self.here())

    def section(self, row):
        """(meta, title, Markdown) for a gauntlet, a module or a section."""
        if row.where == HUB:
            place = self.place_of(row)
            mine = self.under(place) if row.unit else [n for n in self.synced["notes"] if n["page"] == row.module]
            return (f"FROM THE HUB   ·   {len(mine)} note{'s' * (len(mine) != 1)}", place.heading or place.title,
                    "\n\n---\n\n".join(n["text"] for n in mine) or "Nothing here yet.")
        tasks, done = self.tasks(row), self.finished(row.title)
        count = f"{sum(a.id in done for a in tasks)} / {len(tasks)} done"
        volume = self.by_title[row.title]
        if row.unit is None:
            parts = [(m.id + " — " + m.title, m.activities) for m in volume.modules]
            title = row.title
            if row.module:
                module = next(m for m in volume.modules if m.id == row.module)
                parts = [(u, [a for a in tasks if a.unit == u]) for u in dict.fromkeys(a.unit for a in tasks)]
                title = module.title
            lines = []
            for name, acts in parts:
                n = sum(a.id in done for a in acts)
                lines.append(f"{'✓' if n == len(acts) else '◐' if n else '○'} {name}")
            return f"{row.module or 'GAUNTLET'}   ·   {count}", title, "  \n".join(lines)
        text = "\n\n".join(a.prompt for a in tasks)
        mine = [n for n in notes.collect(self.store.data["volumes"].get(row.title, {}))
                if (n["module"], n["unit"]) == (row.module, row.unit)]
        if mine:
            text += "\n\n---\n\n### Your notes\n\n" + "\n\n".join(map(self.note_md, mine))
        return f"{row.module}   ·   {count}", row.unit, text

    def preview(self, row):
        if row is None or row.where != HUB and row.title not in self.by_title:
            self.flyout.leaving.start()
            return
        self.flyout.show_for(*self.section(row))

    def go_to(self, row):
        """Work on a section, or read it again if nothing in it is left to do. One from the hub opens its notes."""
        self.flush()
        if row.where == HUB or self.whole:
            self.open_outline(self.place_of(row))
            return
        ready = [a for a in self.tasks(row) if a.id not in self.finished(row.title)]
        if not self.engine or row.title != self.engine.vol.title:
            if not ready and self.engine:
                self.view_section(row)
                return
            self.load(row.where, row.module)
            if not self.engine or self.engine.vol.title != row.title:
                return
        target = next((a for a in ready if self.engine.eligible(self.engine.by_id.get(a.id, a))), None)
        if not target:
            self.view_section(row)
            return
        self.engine.set_module(row.module)
        self.engine.st.setdefault("active_focus", {})["forward"] = target.id
        self.switch(False, False)

    def view_section(self, row):
        meta, title, text = self.section(row)
        self.explain(title, text, meta)
        self.task_heading(meta, next(m for m in self.by_title[row.title].modules if m.id == row.module), title)
        self.viewing = row
        self.read_again()
        self.note.show()

    def toggle_map(self):
        self.show_map(self.map.isHidden())

    def show_map(self, shown):
        self.prefs["map"] = shown
        self.map.setVisible(shown)
        self.round_desk()
        if shown:
            # Make room below for the map rather than taking it from the task.
            if self.mode == "float" and self.height() < MAP_ROOM:
                self.resize(self.width(), MAP_ROOM)
                self.fit_screen()
            self.divide()
            if self.here():
                self.map.reveal(self.here())
        else:
            self.flyout.hide()
        self.store.save()

    def round_desk(self):
        """With the map closed, the strip is what reaches the panel's bottom corners."""
        for part in (self.details, self.strip, self.bar):
            part.setProperty("last", self.map.isHidden())
            part.style().polish(part)

    def divide(self):
        """Put the divider where it was left. At first the task gets about two thirds."""
        self.body.activate()
        room = self.split.height() - self.split.handleWidth()
        wanted = self.prefs.get("map_height") or int(room * .3)
        self.split.setSizes([room - wanted, wanted])

    def divided(self):
        below = self.split.sizes()[1]
        if below:
            self.prefs["map_height"] = below
        else:   # dragged shut
            self.map.hide()
            self.round_desk()
            self.prefs["map"] = False
        self.store.save()

    # opening --------------------------------------------------------------

    def start(self, source):
        if source or self.store.data.get("last"):
            self.load(source)
        elif len(self.nearby) == 1:
            self.load(self.nearby[0][0])
        if self.hub.folder and not self.engine:
            self.scan()   # the hub may name a page of a gauntlet that isn't open

    def browse_file(self):
        self.browse(False)

    def browse(self, folder):
        if folder:
            source = QFileDialog.getExistingDirectory(self, "Open a site or volume folder")
        else:
            source, _ = QFileDialog.getOpenFileName(self, "Open a volume", "",
                                                     "Gauntlet (*.md *.html *.htm *.zip)")
        if source:
            self.load(source)

    def load(self, source, module=None):
        self.flush()
        args = Namespace(**{**vars(self.args), "module": module or self.args.module})
        try:
            engine = gf.prepare_engine(self.store, source, args, self.choose)
        except Cancelled:
            return
        except (*UNREADABLE, SystemExit) as err:
            QMessageBox.warning(self, "Could not open volume", str(err))
            return
        if self.engine:
            self.engine.end_session()
        self.engine = engine
        # Initial command-line overrides belong to this volume only.
        self.args = Namespace(**{**vars(self.args), "module": None, "project": None,
                                 "manifest": None, "coding": None})
        self.excluded.clear()
        self.sync_note = ""
        self.advance()
        self.scan()

    def sync(self, settled=False):
        """Pick up edits to the open volume, once its files have stopped changing."""
        if not self.engine or self.outlined and (not self.whole or self.writing) or QApplication.activeModalWidget() or QApplication.activePopupWidget():
            return
        vol, state = self.engine.vol, gf.volume_state(self.engine.vol)
        settled, self.seen = settled or state == self.seen, state
        if state == vol.state:
            self.sync_note = ""
            return
        if not settled:  # a site rebuild deletes every page, then writes them again
            return
        if not self.incoming or self.incoming[0] != state:
            try:
                self.incoming = state, gf.reread(vol)
            except UNREADABLE:
                self.incoming = state, None
        new = self.incoming[1]
        if not new:
            self.sync_note = "Can't read the changed files. Using the last good copy"
            return
        t = self.task
        latest = new.by_id().get(t.activity.id) if t else None
        changed = bool(t) and latest != t.activity
        if changed and (self.rating or self.answer.toPlainText().strip()):
            self.sync_note = "Update ready. It loads when you finish this task"
            return
        self.sync_note, self.incoming = "", None
        if new == vol:
            vol.state = new.state
            return
        self.flush()
        self.engine.refresh(new)
        self.scan()
        if self.outlined:   # the full module, read again where it was
            self.by_title[new.title] = self.engine.vol
            self.refresh_progress()
            self.open_outline(self.outlined)
            return
        if changed:
            place = self.reading.verticalScrollBar().value() if latest else 0
            self.advance()
            self.reading.verticalScrollBar().setValue(place)
            self.heading("UPDATED   /   " + self.meta.toolTip(), self.title.toolTip())
            return
        if t:
            t.activity = latest
            t.shown = t.card or latest
        self.refresh_progress()
        if not t and self.back.isHidden():
            self.controls()

    def add_tools(self, menu):
        if self.engine:
            root, _, page = self.engine.vol.path.partition("::")
            status = self.sync_note or "Following " + "/".join(filter(None, (Path(root).name, page)))
            menu.addAction(status).setEnabled(False)
        menu.addAction("Choose volume…", self.choose_volume)
        menu.addAction("Open file…", self.browse_file)
        menu.addAction("Open folder…", lambda: self.browse(True))
        if self.engine:
            menu.addAction("All notes", self.show_notes)
        menu.addAction("Export notes…", self.export_notes)
        for b in (self.hint, self.reference, self.practice, self.note):
            if not b.isHidden() and not self.outlined:
                menu.addAction("Notes on this section" if b is self.note else b.text(), b.click)
        menu.addAction("Sync with the hub…", self.show_sync)
        menu.addAction("Outlines", self.show_library)
        if self.named:
            self.outline_acts(menu, self.named)
        if self.engine:
            if self.task and self.task.card:
                menu.addAction("Original assignment", lambda: self.explain("Assignment", self.task.activity.prompt))
            menu.addSeparator()
            for title, review, quick in (("Curriculum order", False, False), ("Quick question", False, True),
                                         ("Review", True, False)):
                action = menu.addAction(title)
                action.setCheckable(True)
                action.setChecked((self.args.review, self.args.quick) == (review, quick))
                action.triggered.connect(lambda checked=False, r=review, q=quick: self.switch(r, q))

    # notes ----------------------------------------------------------------

    def show_outline(self):
        """What is written under this section, and the selected words to write about."""
        row = self.viewing or self.here()
        module = next(m for m in self.by_title[row.title].modules if m.id == row.module)
        cursor = self.reading.textCursor()
        selection = cursor.selectedText().replace("\u2029", " ").replace("\u2028", " ").strip()
        found = notes.locate(module, row.unit, "", selection) if selection else {}
        self.open_outline(self.place_of(row), found if notes.squeeze(found.get("exact", "")) == notes.squeeze(selection) else None)
        self.write()

    @staticmethod
    def note_md(n):
        when = n["at"][:16].replace("T", " ")
        if n["answer"]:
            text = f"```\n{n['text']}\n```" if "\n" in n["text"] else n["text"]
            return f"**{n['title']}** · {when}\n\n{text}"
        return (f"> {n['exact']}\n\n{n['text']}\n\n{when} · [Edit](note:edit:{n['id']}) · "
                f"[Delete](note:delete:{n['id']})")

    def show_notes(self):
        """Everything written in this gauntlet, under the section it is about."""
        found = notes.collect(self.engine.st)
        out = []
        for m in self.engine.vol.modules:
            for unit in dict.fromkeys(a.unit for a in m.activities):
                mine = [n for n in found if (n["module"], n["unit"]) == (m.id, unit)]
                if mine:
                    out += [f"### {m.id} · {unit}", *map(self.note_md, mine)]
        text = "\n\n".join(out) or ("Nothing yet. Your answers show up here. To write about a section, or about words "
                                    "you select in it, press **Notes**.")
        self.explain("Notes", "[Export notes…](note:export)\n\n" + text, ALL_NOTES)

    def follow_link(self, url):
        action, _, key = url.path().partition(":")
        if url.scheme() == "sync":
            self.sync_link(action)
        elif url.scheme() != "note":
            if self.outlined:   # only what was written here: the gauntlet's own links stay where they are
                self.open_link(url)
        elif action == "export":
            self.export_notes()
        else:
            row, all_notes = self.viewing, self.meta.toolTip() == ALL_NOTES
            self.note_link(action, key)
            if action != "edit" and not self.outlined:
                self.view_section(row) if row else self.show_notes() if all_notes else self.draw_again()

    def export_notes(self):
        """Every gauntlet's notes in one file. The hub skips what it already has, so the file can always hold all."""
        self.flush()
        self.scan()
        self.finish_scan()
        try:
            data, count, left = notes.export(self.volumes(), self.store.data["volumes"])
        except ValueError as err:
            QMessageBox.warning(self, "Export notes", str(err))
            return
        missed = (f"{left} can't be placed: their pages have no address. Run npm run build in the workbook, then "
                  "export again." if left else "")
        if not count:
            QMessageBox.information(self, "Export notes", missed or "There are no notes to export yet.")
            return
        name = f"gauntlet-notes-{dt.date.today().isoformat()}.json"
        path, _ = QFileDialog.getSaveFileName(self, "Export notes for the CS Learning hub",
                                              str(Path.home() / name), "Notes (*.json)")
        if not path:
            return
        try:
            Path(path).write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
        except OSError as err:
            QMessageBox.warning(self, "Export notes", str(err))
            return
        QMessageBox.information(self, "Export notes", f"Saved {count} note{'s' * (count != 1)}. In the hub's settings, "
                                "choose “import from Hypothesis…” and pick this file.\n\n" + missed)

    def switch(self, review, quick):
        self.flush()
        self.args.review, self.args.quick = review, quick
        self.excluded.clear()
        self.advance()

    def heading(self, meta, title):
        self.meta.setToolTip(meta)
        self.title.setToolTip(title)
        self.fit_heading()

    def fit_heading(self):
        """One line for the name and one for where it is from, cut to fit. The whole of each is in its tooltip."""
        width = self.width() - 46   # clear of the corner that resizes

        def fit(label, room):
            label.setText(label.fontMetrics().elidedText(label.toolTip(), Qt.ElideRight, max(0, int(room))))

        fit(self.title, width - (0 if self.hub_button.isHidden() else self.hub_button.sizeHint().width() + 8))
        # The label's letter spacing isn't in its font, so leave room for it.
        fit(self.meta, width * (.85 if self.module.isHidden() else .5))
        fit(self.module, width - self.meta.sizeHint().width() - 8)

    def task_heading(self, meta, module, title):
        """The stack being worked with, above the task's own name. Without a stack, the name is the heading."""
        stack = module.stack
        self.heading(f"{meta}   ·   {title}" if stack else meta, stack or title)

    def refresh_progress(self):
        e = self.engine
        active = self.task.activity if self.task else None
        module = e.module(active.module) if active else e.current_module()
        total = len(module.activities)
        count = sum(e.done(a.id) for a in module.activities)
        self.progress.setRange(0, total)
        self.progress.setValue(count)
        self.module.setToolTip(f"{module.id}  ·  {count} / {total}  ·  {short_title(e.vol.title)}  ·  {module.title}")
        self.summary = f"{module.id}  ·  {count}/{total}     " + (self.task.shown.title if active else "Session paused")
        self.tray.setToolTip("Outline — " + self.summary)
        if self.by_title:
            self.mark_map()
        self.fit_content()

    def fit_content(self):
        self.fit_heading()
        self.answer.setFixedHeight(54 if self.rating or self.height() < 455 else 80)
        self.name_buttons()

    # what is on show -------------------------------------------------------

    def write(self, on=True):
        """Open the box to write in, or put it away and give its room back to the text."""
        self.writing = on
        self.beside.shut()
        self.arrange()
        if on and self.can_write():
            if self.outlined and self.whole:
                self.take_words()
            self.entry().setFocus()
        else:
            self.stack.currentWidget().setFocus()

    def escape(self):
        if self.beside.shut():
            return
        if self.shelf == "large":
            self.close_large()
        elif self.writing and self.editing and self.named:
            self.stop_editing()
            self.write(False)
        elif self.shelf == "lines" and not self.writing:
            self.lines.setCurrentItem(None)
        else:
            self.write(False)

    def entry(self):
        """What is typed goes in here."""
        return self.composer if self.outlined else self.finder if self.shelf else self.answer

    def can_write(self):
        if self.shelf and not self.outlined or self.shelf in ("pictures", "large"):
            return self.shelf in ("library", "all")
        return bool(self.outlined or self.task and not self.rating)

    def arrange(self):
        writing, answering = self.writing and self.can_write(), self.can_write() and not self.outlined and not self.shelf
        self.line.setVisible(self.can_write())
        self.tools.setVisible(answering and writing)
        self.outline_box.setVisible(bool(self.outlined) and writing)
        self.finder.setVisible(bool(self.shelf) and not self.outlined and writing)
        self.box.setVisible(writing or not self.shelf and bool(self.rating or not (self.task or self.outlined)))
        self.pictures_button.setVisible(bool(self.shelf))
        self.full.setVisible(not self.shelf and bool(self.engine or self.outlined))
        self.view.setVisible(bool(self.engine) and not (self.shelf and self.map.isHidden()))   # little room beside Pictures
        self.name_buttons()
        self.show_controls()

    def typed(self):
        if not self.can_write():
            return ""
        entry = self.entry()
        return (entry.text() if entry is self.finder else entry.toPlainText()).strip()

    def name_buttons(self):
        """The one line says what is written so far, and the main button where it goes."""
        whole = self.whole and self.outlined
        self.full.setChecked(self.whole)
        self.bar_back.setVisible(not self.back.isHidden() and not whole)
        coming = self.coming_section() if whole else None
        self.next_button.setVisible(bool(coming if self.outlined else self.can_write()) and self.shelf != "all")
        back = "← Back" if self.shelf == "large" else "← Outlines" if self.named else "← Task" if self.engine else "← Practice"
        for b in (self.back, self.bar_back):
            b.setText(back)
        self.to_practice.setText("← Outlines" if self.named else "← Practice")
        text = "New outline" if self.shelf == "library" else "Submit"
        if self.shelf:
            pass
        elif whole:
            text = f"Next: {coming.heading or coming.title}" if coming else "Next"
        elif self.engine and not self.outlined and not self.asks():
            coming, here = self.coming(), self.task and self.task.activity
            text = "Next"
            if coming:
                same = here and (coming.module, coming.unit) == (here.module, here.unit)
                text += ": " + (coming.title if same else coming.unit)
        tools = sum(b.sizeHint().width() + 1 for b in (self.back, self.hint, self.reference, self.practice, self.note)
                    if not b.isHidden())
        for b, room in ((self.next_button, self.width() * .45), (self.submit_button, self.width() - 40 - tools),
                        (self.more, self.width() - 40 - self.done.sizeHint().width())):
            b.setToolTip(text)
            b.setAccessibleName(text)
            b.setText(b.fontMetrics().elidedText(text, Qt.ElideRight, max(60, int(room) - 30)))
        self.place_controls()
        said = self.typed().split("\n")[-1] or (f"Note on {self.outlined.heading or self.outlined.title}" if whole else
                                                "Write a line, or drop a link or a picture" if self.named else
                                                self.entry().placeholderText())
        self.line.setText(self.line.fontMetrics().elidedText(said, Qt.ElideRight, max(20, self.line.width() - 16)))

    def show_controls(self):
        useful = any(not b.isHidden() for b in (self.bar_back, self.line, self.next_button))
        self.bar_shown.show(bool(self.near and useful and self.box.isHidden()))
        self.bar.raise_()
        super().show_controls()

    def place_controls(self):
        super().place_controls()
        if hasattr(self, "strip"):
            self.bar.setGeometry(self.strip.geometry())   # in its place, not over a part of it
            self.bar.layout().activate()

    def on_controls(self, widget):
        return super().on_controls(widget) or self.bar.isAncestorOf(widget) or self.beside.isAncestorOf(widget)

    def keyPressEvent(self, event):
        """Start typing anywhere to write: on the paragraph or the line the flyout is on, if it is open."""
        if not self.beside.isHidden() and (event.matches(QKeySequence.Paste) or event.text().strip() and event.text().isprintable()
                                           and not event.modifiers() & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier)):
            self.beside.composer.setFocus()
            QApplication.sendEvent(self.beside.composer, event)
            return
        if (event.text().strip() and event.text().isprintable() and self.can_write() and not self.writing
                and not event.modifiers() & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier)):
            self.write()
            QApplication.sendEvent(QApplication.focusWidget() or self, event)
            return
        super().keyPressEvent(event)

    def went(self):
        """The pointer has left: a box with nothing in it goes too."""
        if not self.beside.composer.toPlainText().strip() and not self.still:
            self.beside.shut()
        if self.writing and not self.typed() and not self.still:
            self.write(False)
        else:
            self.show_controls()

    def focus_moved(self):
        super().focus_moved()
        if self.writing and QApplication.activeWindow() is None and not self.near:
            self.write(False)   # what is typed is kept, and its last line shows when the pointer is back

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.beside.shut()
        self.fit_content()

    def controls(self):
        t = self.task
        answering = bool(t and not self.rating)
        finished = bool(self.engine and not t)
        for widget in (self.module, self.view, self.progress):
            widget.setVisible(bool(self.engine))
        self.leave_outline()
        self.back.hide()
        self.viewing = None
        self.note.setVisible(answering)
        self.hint.setVisible(bool(answering and t.shown.hints))
        self.reference.setVisible(answering)
        self.practice.setVisible(bool(answering and t.practical))
        self.command.setVisible(bool(answering and t.practical))
        self.answer.setVisible(bool(t))
        self.answer.setReadOnly(self.rating)
        self.submit_button.setVisible(answering)
        self.done.setVisible(finished)
        self.more.setVisible(finished and not self.args.one and bool(self.coming()))
        for b in self.ratings:
            b.setVisible(self.rating)
        for b in (self.folder, self.open):
            b.setVisible(not self.engine and not self.nearby)
        self.pick.setVisible(bool(not self.engine and self.nearby))
        self.arrange()
        self.fit_content()

    def next_task(self):
        return self.engine.focus_task(self.args.review, self.args.quick, self.excluded)

    def asks(self):
        """A question has been answered: the answer is compared before going on."""
        t = self.task
        return bool(t and not self.rating and self.typed() and (t.short or not t.practical and not self.finishes()))

    def finishes(self):
        """Whether going on completes this task: something to read, or practical work with all its checks met."""
        t = self.task
        if t.card:
            return t.card.kind == "read" and not t.observe and not t.compare
        if t.short:
            return False
        return t.activity.kind == "read" or t.practical and not self.engine.ready(
            t.activity, t.review, self.answer.toPlainText())

    def coming(self):
        """The task after this one, in the gauntlet's order: the next that is open, from the top again at the end."""
        e, t = self.engine, self.task
        here = t.activity if t else self.left
        if t and t.card and self.finishes():
            return t.activity   # what that was the way in to
        if not t and self.onward:
            return self.onward
        if self.args.review or self.args.quick or not here or here.id not in e.by_id:
            return e.focus_task(self.args.review, self.args.quick, self.excluded | ({here.id} if here else set()))[0]
        done = bool(t) and self.finishes()
        order = [a for m in e.vol.modules for a in m.activities]
        at = next(i for i, a in enumerate(order) if a.id == here.id)
        return next((a for a in order[at + 1:] + order[:at] if not e.done(a.id)
                     and (e.eligible(a) or done and a.after == here.id and not a.delay_days)), None)

    def go_on(self):
        """Next. A task that isn't finished stays open, with what was written in it."""
        if self.shelf:
            self.new_outline() if self.shelf == "library" else None
            return
        if self.outlined and self.whole:
            place = self.coming_section()
            if place:
                self.open_outline(place)
            return
        if self.outlined or self.rating or not self.engine:
            return
        if self.asks():
            self.submit()
            return
        e, t, coming = self.engine, self.task, self.coming()
        if t:
            self.flush()
            text, a = self.answer.toPlainText(), t.activity
            self.left = a
            if not self.finishes():
                e.defer_focus(a, t.review, self.args.quick)
                self.excluded.add(a.id)
            elif t.practical:
                e.record(a, text, None, t.review, self.args.quick)
            else:
                t.submit(text)
            if t.review:
                self.excluded.add(a.id)
            self.task = None
        if coming:
            self.excluded.discard(coming.id)
            if not (self.args.review or self.args.quick):
                e.set_module(coming.module)
                e.st.setdefault("active_focus", {})["forward"] = coming.id
        self.advance()

    def advance(self):
        a, rev = self.next_task()
        if not a:
            self.finish("No task is ready in this mode.")
            return
        if not self.engine.session:
            self.engine.start_session(self.args.minutes)
        self.writing = False
        self.task = t = gf.FocusPrompt(self.engine, a, rev, self.args.quick, self.excluded)
        self.rating = self.engine.awaiting_feedback(t.shown, rev)
        self.command.clear()
        self.answer.setPlaceholderText("Notes or test output" if t.practical else
                                       "Optional notes" if t.shown.kind == "read" else "Your answer")
        self.answer.setPlainText(self.engine.draft(t.shown, rev))
        self.timer.stop()
        self.refresh_progress()
        self.show_task()
        self.reading.setFocus()
        if self.whole:
            self.open_outline(self.where_read())

    def show_task(self):
        self.controls()
        if not self.task:
            self.heading("SESSION", self.result)
            self.reading.display("Your progress is saved. You can close the panel and return later.")
        elif self.rating:
            scale, title, text = self.task.feedback()
            if title:
                self.heading("RATE YOUR WORK", title)
            else:
                self.task_heading("RATE YOUR WORK", self.engine.module(self.task.activity.module), self.task.shown.title)
            self.reading.display(text or self.task.body())
            for n, b in enumerate(self.ratings, 1):
                b.setText(scale[n][0])
        else:
            t = self.task
            prefix = "REVIEW   /   " if t.review else ""
            self.task_heading(prefix + gf.KIND_VERB[t.shown.kind].upper(), self.engine.module(t.activity.module), t.shown.title)
            self.read_again()

    def read_again(self):
        """The task or section on show, with your notes under the paragraphs they are on, where it was scrolled to."""
        row = self.viewing or self.here()
        if not row.unit or row.where == HUB:   # a list of sections, or a page only the hub has the text of
            return
        self.by_title.setdefault(self.engine.vol.title, self.engine.vol)
        words = "\n\n".join(a.prompt for a in self.tasks(row)) if self.viewing else self.task.body()
        place, bar = self.place_of(row), self.reading.verticalScrollBar()
        text = self.read_md(words, place, rest=bool(self.viewing))
        at = bar.value() if self.reading.parts else 0
        self.reading.display(text)
        self.mark_parts([(place, words, 0)])
        self.reading.takes = True
        bar.setValue(at)

    def explain(self, title, text, meta="HELP"):
        if self.outlined:   # the outline had put the task's own parts away
            self.controls()
        self.leave_outline()
        self.viewing = None
        self.heading(meta, title)
        self.reading.display(text)
        self.back.show()
        for b in (self.hint, self.reference, self.practice, self.note):
            b.hide()
        self.arrange()

    def help_for(self, action):
        try:
            self.explain(*action())
        except ValueError as err:
            self.explain("Before comparing", str(err))

    def execute(self, command):
        self.command.clear()
        if command.strip().lower() in ("s", ":s"):
            self.close()
            return
        result = self.engine.practice_command(self.task.activity, command, self.task.review)
        self.explain("Practice", result or "Unknown command. Enter ? for help.")

    def edited(self):
        self.name_buttons()
        if self.task and not self.rating:
            self.timer.start()

    def flush(self):
        self.timer.stop()
        if self.task and not self.rating:
            text = self.answer.toPlainText()
            t = self.task
            if text != self.engine.draft(t.shown, t.review):
                self.engine.save_draft(t.shown, text, t.review)

    def defer(self):
        if self.task and not self.rating:
            self.flush()
            a = self.task.activity
            self.engine.defer_focus(a, self.task.review, self.args.quick)
            self.excluded.add(a.id)
            self.finish("Deferred for now.")

    def submit(self):
        if not self.task or self.rating:
            return
        self.timer.stop()
        try:
            message = self.task.submit(self.answer.toPlainText())
        except ValueError as err:
            self.explain("Before continuing", str(err))
            self.timer.start()
            return
        if message:
            self.finish(message)
        else:
            self.rating = True
            self.show_task()

    def rate(self, n):
        try:
            self.finish(self.task.rate(self.answer.toPlainText(), n))
        except ValueError as err:
            self.explain("Still open", str(err))

    def finish(self, message):
        t = self.task
        if t:
            self.left = a = t.activity
            on_the_way = t.short or t.card and self.engine.encounter(a, t.review) != t.card
            self.onward = a if on_the_way and not self.engine.done(a.id) else None
        self.task = None
        self.rating = self.writing = False
        self.result = message
        self.refresh_progress()
        self.show_task()

    def hideEvent(self, event):
        self.follow.stop()
        self.flyout.hide()
        self.shutdown()
        super().hideEvent(event)

    def shutdown(self):
        self.flush()
        self.keep_draft()
        self.library.save()
        if self.engine:
            self.engine.end_session()

    def showEvent(self, event):
        super().showEvent(event)
        self.follow.start()
        self.show_map(self.prefs.get("map", False))
        if self.engine:
            self.scan()
        self.sync(settled=True)
        if self.engine and not self.engine.session:
            self.engine.start_session(self.args.minutes)
            if not self.task:
                self.excluded.clear()
                if not self.outlined:
                    self.advance()


def run(args):
    app = QApplication(["Outline"])
    app.setApplicationName("Outline")
    app.setQuitOnLastWindowClosed(False)
    hide_dock_icon()
    gf.home().mkdir(parents=True, exist_ok=True)
    lock = QLockFile(str(gf.home() / "desktop.lock"))
    lock.setStaleLockTime(0)
    if not lock.tryLock(0):
        QMessageBox.information(None, "Outline", "Outline is already running. Open it from the tray.")
        return
    store = gf.Store()
    panel = Practice(store, args)
    app.aboutToQuit.connect(panel.shutdown)
    panel.reveal_panel()
    panel.start(args.volume)
    app.exec()
