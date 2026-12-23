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
from desktop_map import HUB, Divided, GauntletMap, Preview, Reading, Row, short_title
from desktop_native import hide_dock_icon
from desktop_outline import Outlining
from desktop_window import Panel, button, row, two_lines


class Cancelled(Exception):
    pass


UNREADABLE = (OSError, ValueError, KeyError, zipfile.BadZipFile)
ALL_NOTES = "YOUR NOTES"
MAP_ROOM = 640   # opening the map makes a shorter floating panel this tall


class Practice(Outlining, Panel):
    def __init__(self, store, args):
        # Apply a launch override once, even if no volume has been opened yet.
        if args.theme is not None:
            store.data["theme_preference"] = args.theme
            store.save()
        super().__init__(store)
        self.args = Namespace(**{**vars(args), "theme": None})
        self.engine = self.task = None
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
        self.shelf = {}         # every gauntlet found, by where it is
        self.waiting = []       # those still to be read
        self.viewing = None     # the section on show, when it isn't the current task
        self.scanner = QTimer(self, interval=0)
        self.scanner.timeout.connect(self.scan_next)
        self.make_outline()

        self.module = QLabel(objectName="module")
        self.module.setTextFormat(Qt.PlainText)
        self.module.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        info = row()
        info.addWidget(self.module, 1)
        info.addWidget(self.hub_button)
        self.view = button("Map", self.toggle_map, "view", "Show or hide the map of every gauntlet")
        info.addWidget(self.view)
        self.top.addLayout(info)
        self.progress = QProgressBar(textVisible=False)
        self.progress.setFixedHeight(4)
        self.top.addWidget(self.progress)
        self.details = QFrame(objectName="desk")
        content = QVBoxLayout(self.details)
        content.setContentsMargins(11, 11, 11, 10)
        content.setSpacing(9)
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
        paper = QFrame(objectName="paper")   # the gauntlet's own words
        page = QVBoxLayout(paper)
        page.setContentsMargins(12, 9, 6, 6)
        page.setSpacing(6)
        content.addWidget(paper, 1)
        self.meta = QLabel(objectName="meta")
        page.addWidget(self.meta)
        self.title = QLabel(objectName="title")
        self.title.setTextFormat(Qt.PlainText)
        self.title.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        page.addWidget(self.title, alignment=Qt.AlignLeft)  # as wide as its words
        self.reading = Reading(openLinks=False)
        self.reading.setMinimumHeight(52)
        self.reading.anchorClicked.connect(self.follow_link)
        self.reading.dropped.connect(lambda mime: self.dropped_on(None, mime))
        self.reading.picture = self.picture
        page.addWidget(self.reading, 1)

        self.tools = QWidget()
        tools = row(self.tools)
        self.back = button("← Task", self.go_back)
        self.hint = button("Hint", lambda: self.help_for(self.task.hint))
        self.reference = button("Reference", lambda: self.help_for(lambda: self.task.reference(True)))
        self.practice = button("Checks", lambda: self.execute("v"))
        self.note = button("Notes", self.show_outline, tip="Write about the selected words, or this section")
        for b in (self.back, self.hint, self.reference, self.practice, self.note):
            tools.addWidget(b)
        tools.addStretch()
        content.addWidget(self.tools)
        self.command = QLineEdit(placeholderText="Practice command   ·   ? for help")
        self.command.returnPressed.connect(lambda: self.execute(self.command.text()))
        content.addWidget(self.command)
        self.answer = QPlainTextEdit()
        self.answer.setTabChangesFocus(True)
        self.answer.textChanged.connect(self.edited)
        content.addWidget(self.answer)

        self.ratings = []
        for n in (1, 2, 3):
            b = button("", lambda checked, score=n: self.rate(score), "secondary")
            self.ratings.append(b)
            content.addWidget(b)
        self.later = button("Defer", self.defer)
        self.done = button("Done for now", self.close)
        self.folder = button("Open folder", lambda: self.browse(True))
        self.open = button("Open file…", self.browse_file, "primary")
        self.pick = button("Choose volume…", self.choose_volume, "primary")
        self.submit_button = button("Submit", self.submit, "primary")
        self.more = button("One more", self.advance, "primary")
        footer = row()
        for b in (self.later, self.done, self.folder):
            footer.addWidget(b)
        footer.addStretch()
        for b in (self.open, self.pick, self.submit_button, self.more):
            footer.addWidget(b)
        content.addLayout(footer)
        content.addWidget(self.outline_box)
        QShortcut(QKeySequence("Ctrl+T"), self, activated=lambda: self.set_dark(not self.dark))
        QShortcut(QKeySequence.Save, self, activated=self.submit)
        QShortcut(QKeySequence.Quit, self, activated=QApplication.quit)
        QShortcut(QKeySequence.Open, self, activated=self.browse_file)
        QShortcut(QKeySequence("F4"), self, activated=self.defer)
        self.reading.recolour(self.accent)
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
            self.reading.recolour(self.accent)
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
                             "**Drag the title** to move this panel. Use the three window icons "
                             "to float it or fit it to either edge of your screen.")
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
        known = self.shelf.get(where)
        if known and known.state and known.state[0] == state:
            return
        try:
            volume = gf.open_volume(where)
        except UNREADABLE:
            return   # the last good copy, if there is one, stays
        volume.state = state, None
        if volume.modules:
            self.shelf[where] = volume

    def finish_scan(self):
        while self.scanner.isActive():
            self.scan_next()

    def volumes(self):
        """Every gauntlet, in the library's order, with the open one as it is now."""
        found = [self.shelf[where] for where, _ in gf.library(self.store) if where in self.shelf]
        if self.engine:
            titles = [v.title for v in found]
            if self.engine.vol.title in titles:
                found[titles.index(self.engine.vol.title)] = self.engine.vol
            else:
                found.insert(0, self.engine.vol)
        return found

    def here(self):
        """The section being worked on, for the map."""
        if self.outlined:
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
        if row.where == HUB:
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
        """With the map closed, the desk is what reaches the panel's bottom corners."""
        self.details.setProperty("last", self.map.isHidden())
        self.details.style().polish(self.details)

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
        if not self.engine or self.outlined or QApplication.activeModalWidget() or QApplication.activePopupWidget():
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
        menu.addAction("Sync with the hub…", self.show_sync)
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
                self.view_section(row) if row else self.show_notes() if all_notes else None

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
        width = self.width() - 46   # inside the paper
        # The label's letter spacing isn't in its font, so leave room for it.
        self.meta.setText(self.meta.fontMetrics().elidedText(self.meta.toolTip(), Qt.ElideRight, int(width * .85)))
        self.title.setText("\n".join(two_lines(self.title.toolTip(), self.title.fontMetrics(), width)))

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
        self.module.setToolTip(f"{module.id}   ·   {count} / {total}     {module.title}")
        self.summary = f"{module.id}  ·  {count}/{total}     " + (self.task.shown.title if active else "Session paused")
        self.tray.setToolTip("Outline — " + self.summary)
        self.header, self.about = short_title(e.vol.title), e.vol.title
        if self.by_title:
            self.mark_map()
        self.fit_content()

    def fit_content(self):
        width = self.width() - 34
        self.fit_heading()
        room = width - sum(b.sizeHint().width() + 5 for b in (self.view, self.hub_button) if not b.isHidden())
        self.module.setText(self.module.fontMetrics().elidedText(self.module.toolTip(), Qt.ElideRight, room))
        self.answer.setFixedHeight(54 if self.rating or self.height() < 455 else 80)
        self.name_header()

    def resizeEvent(self, event):
        super().resizeEvent(event)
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
        self.tools.setVisible(answering)
        self.hint.setVisible(bool(answering and t.shown.hints))
        self.reference.setVisible(answering)
        self.practice.setVisible(bool(answering and t.practical))
        self.command.setVisible(bool(answering and t.practical))
        self.answer.setVisible(bool(t))
        self.answer.setReadOnly(self.rating)
        self.later.setVisible(answering)
        self.submit_button.setVisible(answering)
        self.submit_button.setText("Verify" if t and t.practical else "Submit")
        self.done.setVisible(finished)
        self.more.setVisible(finished and not self.args.one and bool(self.next_task()[0]))
        for b in self.ratings:
            b.setVisible(self.rating)
        for b in (self.folder, self.open):
            b.setVisible(not self.engine and not self.nearby)
        self.pick.setVisible(bool(not self.engine and self.nearby))
        self.fit_content()

    def next_task(self):
        return self.engine.focus_task(self.args.review, self.args.quick, self.excluded)

    def advance(self):
        a, rev = self.next_task()
        if not a:
            self.finish("No task is ready in this mode.")
            return
        if not self.engine.session:
            self.engine.start_session(self.args.minutes)
        self.task = t = gf.FocusPrompt(self.engine, a, rev, self.args.quick, self.excluded)
        self.rating = self.engine.awaiting_feedback(t.shown, rev)
        self.command.clear()
        self.answer.setPlaceholderText("Notes or test output" if t.practical else
                                       "Optional notes" if t.shown.kind == "read" else "Your answer")
        self.answer.setPlainText(self.engine.draft(t.shown, rev))
        self.timer.stop()
        self.refresh_progress()
        self.show_task()
        if not self.rating:
            self.answer.setFocus()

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
            self.reading.display(t.body())

    def explain(self, title, text, meta="HELP"):
        if self.outlined:   # the outline had put the task's own parts away
            self.controls()
        self.leave_outline()
        self.viewing = None
        self.heading(meta, title)
        self.reading.display(text)
        self.tools.show()
        self.back.show()
        for b in (self.hint, self.reference, self.practice, self.note):
            b.hide()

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
        self.task = None
        self.rating = False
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
        if self.engine:
            self.engine.end_session()

    def showEvent(self, event):
        super().showEvent(event)
        self.follow.start()
        self.show_map(self.prefs.get("map", True))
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
