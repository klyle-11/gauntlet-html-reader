"""Ground Floor desktop client. The terminal and the panel share the same Store and Engine."""

import sys
import zipfile
from argparse import Namespace
from pathlib import Path

from PySide6.QtCore import QLockFile, Qt, QTimer
from PySide6.QtGui import QColor, QKeySequence, QShortcut, QTextDocument
from PySide6.QtWidgets import (
    QApplication, QFileDialog, QInputDialog, QLabel, QLineEdit, QListWidget,
    QListWidgetItem, QMessageBox, QPlainTextEdit, QProgressBar, QSizePolicy,
    QTextBrowser, QVBoxLayout, QWidget,
)

import groundfloor as gf
from desktop_native import hide_dock_icon
from desktop_window import LIST_HEIGHT, Panel, button, row


class Reading(QTextBrowser):
    """Show local curriculum text without fetching embedded resources or following links."""

    def loadResource(self, kind, url):
        return None

    def display(self, text):
        self.document().setMarkdown(text, QTextDocument.MarkdownDialectGitHub |
                                    QTextDocument.MarkdownNoHTML)
        self.document().setIndentWidth(18)
        self.verticalScrollBar().setValue(0)


class Cancelled(Exception):
    pass


UNREADABLE = (OSError, ValueError, KeyError, zipfile.BadZipFile)


class Practice(Panel):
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

        self.module = QLabel(objectName="module")
        self.module.setTextFormat(Qt.PlainText)
        self.module.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        info = row()
        info.addWidget(self.module, 1)
        self.view = button("Task list", self.toggle_list, "view")
        info.addWidget(self.view)
        self.body.addLayout(info)
        self.progress = QProgressBar(textVisible=False)
        self.progress.setFixedHeight(4)
        self.body.addWidget(self.progress)
        self.outline = QListWidget()
        self.outline.setSelectionMode(QListWidget.NoSelection)
        self.outline.setFocusPolicy(Qt.NoFocus)
        self.outline.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.outline.setTextElideMode(Qt.ElideRight)
        self.body.addWidget(self.outline)
        self.details = QWidget()
        content = QVBoxLayout(self.details)
        content.setContentsMargins(0, 0, 0, 0)
        content.setSpacing(9)
        self.body.addWidget(self.details, 1)
        self.meta = QLabel(objectName="meta")
        content.addWidget(self.meta)
        self.title = QLabel(objectName="title")
        self.title.setTextFormat(Qt.PlainText)
        self.title.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        content.addWidget(self.title, alignment=Qt.AlignLeft)  # as wide as its words
        self.reading = Reading(openLinks=False)
        self.reading.setMinimumHeight(52)
        content.addWidget(self.reading, 1)

        self.tools = QWidget()
        tools = row(self.tools)
        self.back = button("← Task", self.show_task)
        self.hint = button("Hint", lambda: self.help_for(self.task.hint))
        self.reference = button("Reference", lambda: self.help_for(lambda: self.task.reference(True)))
        self.practice = button("Checks", lambda: self.execute("v"))
        for b in (self.back, self.hint, self.reference, self.practice):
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
        QShortcut(QKeySequence("Ctrl+T"), self, activated=lambda: self.set_dark(not self.dark))
        QShortcut(QKeySequence.Save, self, activated=self.submit)
        QShortcut(QKeySequence.Quit, self, activated=QApplication.quit)
        QShortcut(QKeySequence.Open, self, activated=self.browse_file)
        QShortcut(QKeySequence("F4"), self, activated=self.defer)
        self.welcome()

    def set_dark(self, enabled):
        self.store.data["theme_preference"] = "dark" if enabled else "light"
        self.store.save()
        self.restore_style()
        if self.engine:
            self.refresh_progress()

    def welcome(self):
        self.summary = "Choose a volume"
        self.heading("PRACTICE", "Open a Gauntlet volume")
        self.nearby = gf.library(self.store)
        count = len(self.nearby)
        self.reading.display((f"Found {count} volume{'s' * (count != 1)} next to Ground Floor. "
                              "To use another copy, open **•••**." if count else
                              "Choose a Markdown file, HTML page, site folder or ZIP.") +
                             " Ground Floor will remember your place.\n\n"
                             "**Drag the title** to move this panel. Use the three window icons "
                             "to float it or fit it to either edge of your screen.")
        self.controls()

    def choose(self, choices, what, current=0):
        if not choices:
            raise ValueError(f"No {what} found.")
        labels = [f"{i}. {label}" for i, (_, label) in enumerate(choices, 1)]
        label, ok = QInputDialog.getItem(self, "Ground Floor", f"Choose a {what}", labels, current, False)
        if not ok:
            raise Cancelled()
        return choices[labels.index(label)][0]

    def choose_volume(self):
        found = gf.library(self.store)
        if not found:
            QMessageBox.information(self, "Ground Floor", "No volumes found next to Ground Floor. "
                                    "Use Open file or Open folder instead.")
            return
        open_now = self.engine.vol.title if self.engine else None
        titles = [title for _, title in found]
        try:
            source = self.choose(found, "volume", titles.index(open_now) if open_now in titles else 0)
        except Cancelled:
            return
        self.load(source)

    def start(self, source):
        if source or self.store.data.get("last"):
            self.load(source)
        elif len(self.nearby) == 1:
            self.load(self.nearby[0][0])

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

    def load(self, source):
        self.flush()
        try:
            engine = gf.prepare_engine(self.store, source, self.args, self.choose)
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

    def sync(self, settled=False):
        """Pick up edits to the open volume, once its files have stopped changing."""
        if not self.engine or QApplication.activeModalWidget() or QApplication.activePopupWidget():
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
        if changed:
            place = self.reading.verticalScrollBar().value() if latest else 0
            self.advance()
            self.reading.verticalScrollBar().setValue(place)
            self.meta.setText("UPDATED   /   " + self.meta.text())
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
            menu.addAction("Choose module…", self.change_module)
            menu.addAction("Notebook", self.notebook)
            if self.task and self.task.card:
                menu.addAction("Original assignment", lambda: self.explain("Assignment", self.task.activity.prompt))
            menu.addSeparator()
            for title, review, quick in (("Curriculum order", False, False), ("Quick question", False, True),
                                         ("Review", True, False)):
                action = menu.addAction(title)
                action.setCheckable(True)
                action.setChecked((self.args.review, self.args.quick) == (review, quick))
                action.triggered.connect(lambda checked=False, r=review, q=quick: self.switch(r, q))

    def notebook(self):
        self.explain("Notebook", gf.notebook_md(self.engine))

    def change_module(self):
        try:
            selected = self.choose([(m.id, f"{m.id} — {m.title}") for m in self.engine.vol.modules], "module")
        except Cancelled:
            return
        self.flush()
        self.engine.set_module(selected)
        self.switch(False, False)

    def switch(self, review, quick):
        self.flush()
        self.args.review, self.args.quick = review, quick
        self.excluded.clear()
        self.advance()

    def heading(self, meta, title):
        self.meta.setText(meta)
        self.title.setToolTip(title)
        self.title.setText(self.title.fontMetrics().elidedText(title, Qt.ElideRight, self.width() - 34))

    def refresh_progress(self):
        e = self.engine
        active = self.task.activity if self.task else None
        module = e.module(active.module) if active else e.current_module()
        total = len(module.activities)
        count = sum(e.done(a.id) for a in module.activities)
        self.progress.setRange(0, total)
        self.progress.setValue(count)
        self.module.setToolTip(f"{module.id}   ·   {count} / {total}     {module.title}")
        self.outline.clear()
        for a in module.activities:
            current = a is active
            prefix = "●" if current else "✓" if e.done(a.id) else "○"
            item = QListWidgetItem(f"{prefix}    {a.title}", self.outline)
            item.setToolTip(a.unit + " · " + a.title)
            if current:
                item.setForeground(QColor(self.accent))
        self.summary = f"{module.id}  ·  {count}/{total}     " + (self.task.shown.title if active else "Session paused")
        self.tray.setToolTip("Ground Floor — " + self.summary)
        self.fit_content()

    def toggle_list(self):
        self.remember()
        self.list_only = not self.list_only
        self.setMinimumHeight(174 if self.list_only else 394)
        self.details.setVisible(not self.list_only)
        self.view.setText("Practice" if self.list_only else "Task list")
        if self.mode == "float":
            target = self.prefs.get("list_height", LIST_HEIGHT) if self.list_only else self.prefs["floating"][3]
            self.resize(self.width(), target)
            self.fit_screen()
        self.fit_content()

    def fit_content(self):
        width = self.width() - 34
        self.title.setText(self.title.fontMetrics().elidedText(self.title.toolTip(), Qt.ElideRight, width))
        room = width - self.view.sizeHint().width() - 5
        self.module.setText(self.module.fontMetrics().elidedText(self.module.toolTip(), Qt.ElideRight, room))
        self.answer.setFixedHeight(54 if self.rating or self.height() < 455 else 80)
        show = self.list_only or (self.height() >= 620 and self.outline.count() > 1)
        self.outline.setVisible(show)
        if show:
            if self.list_only:
                self.outline.setMinimumHeight(0)
                self.outline.setMaximumHeight(self.height())
            else:
                row_height = max(1, self.outline.sizeHintForRow(0))
                rows = min(self.outline.count(), int(self.height() * .32) // row_height)
                self.outline.setFixedHeight(rows * row_height)
            if self.task:
                module = self.engine.module(self.task.activity.module)
                self.outline.scrollToItem(self.outline.item(module.activities.index(self.task.activity)))

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.fit_content()

    def controls(self):
        t = self.task
        answering = bool(t and not self.rating)
        finished = bool(self.engine and not t)
        for widget in (self.module, self.view, self.progress):
            widget.setVisible(bool(self.engine))
        self.back.hide()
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
            self.heading("RATE YOUR WORK", title or self.task.shown.title)
            self.reading.display(text or self.task.body())
            for n, b in enumerate(self.ratings, 1):
                b.setText(scale[n][0])
        else:
            t = self.task
            prefix = "REVIEW   /   " if t.review else ""
            self.heading(prefix + gf.KIND_VERB[t.shown.kind].upper(), t.shown.title)
            self.reading.display(t.body())

    def explain(self, title, text):
        if self.list_only:
            self.toggle_list()
        self.heading("GROUND FLOOR", title)
        self.reading.display(text)
        self.tools.show()
        self.back.show()
        for b in (self.hint, self.reference, self.practice):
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
        if self.task and not self.rating and not self.list_only:
            self.flush()
            a = self.task.activity
            self.engine.defer_focus(a, self.task.review, self.args.quick)
            self.excluded.add(a.id)
            self.finish("Deferred for now.")

    def submit(self):
        if not self.task or self.rating or self.list_only:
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
        self.shutdown()
        super().hideEvent(event)

    def shutdown(self):
        self.flush()
        if self.engine:
            self.engine.end_session()

    def showEvent(self, event):
        super().showEvent(event)
        self.follow.start()
        self.sync(settled=True)
        if self.engine and not self.engine.session:
            self.engine.start_session(self.args.minutes)
            if not self.task:
                self.excluded.clear()
                self.advance()


def run(args):
    app = QApplication(["Ground Floor"])
    app.setApplicationName("Ground Floor")
    app.setQuitOnLastWindowClosed(False)
    hide_dock_icon()
    gf.home().mkdir(parents=True, exist_ok=True)
    lock = QLockFile(str(gf.home() / "desktop.lock"))
    lock.setStaleLockTime(0)
    if not lock.tryLock(0):
        QMessageBox.information(None, "Ground Floor", "Ground Floor is already running. Open it from the tray.")
        return
    store = gf.Store()
    panel = Practice(store, args)
    app.aboutToQuit.connect(panel.shutdown)
    panel.reveal_panel()
    panel.start(args.volume)
    app.exec()
