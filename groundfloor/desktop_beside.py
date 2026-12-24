"""Adding to one thing in particular: a paragraph of the text, a heading, some words selected in it, or a line of an outline.

Which paragraph is which is worked out here too: the text on show is the gauntlet's own words with your notes among them.
"""

import re
from collections import namedtuple

from PySide6.QtCore import QPoint, QRect, Qt
from PySide6.QtGui import QCursor
from PySide6.QtWidgets import QApplication, QFrame, QLabel, QSizePolicy, QVBoxLayout

import notes
from desktop_window import button, row

# A paragraph on show: where its block starts, the section it is in, and its words ("" for the section's own heading).
Part = namedtuple("Part", "at place words")
AHEAD = 12   # how many lines of the gauntlet's may be missing from the page before a paragraph is taken for a note


def chunks(markdown):
    """Its paragraphs, lists and code blocks, each as it is written."""
    out, held, fenced = [], [], False
    for line in markdown.split("\n"):
        if line.lstrip().startswith("```"):
            fenced = not fenced
        if line.strip() or fenced:
            held.append(line)
        elif held:
            out.append("\n".join(held))
            held = []
    return out + (["\n".join(held)] if held else [])


def flat(markdown):
    return notes.squeeze(" ".join(words for words, _ in notes.plain_lines(markdown)))


def items(chunk):
    """A plain list as its items, each to have its notes under it. Anything else, or a list in a list, stays whole."""
    lines = chunk.split("\n")
    return lines if all(re.match(r"([-*]|\d+[.)])\s", line) for line in lines) else [chunk]


def among(markdown, found):
    """([(a paragraph, the notes on words in it)], the notes on none of them)."""
    parts = [(chunk, []) for chunk in chunks(markdown)]
    words, rest = [flat(chunk) for chunk, _ in parts], []
    for n in found:
        on = "" if n.get("answer") else notes.squeeze(n.get("on") or (n.get("exact") or "" if n.get("selected", True) else ""))
        at = next((i for i, w in enumerate(words) if on and on in w), None)
        (rest if at is None else parts[at][1]).append(n)
    out = []
    for chunk, mine in parts:
        split = items(chunk) if mine else [chunk]
        if len(split) > 1:
            out += among("\n\n".join(split), mine)[0]
        else:
            out.append((chunk, mine))
    return out, rest


def own_blocks(blocks, markdown):
    """Which of a page's paragraphs [(position, words)] are the text's own, in its order: the others are notes among them."""
    lines, k, out = [notes.squeeze(words) for words, _ in notes.plain_lines(markdown)], 0, []
    for at, words in blocks:
        is_ = notes.squeeze(words)
        if not is_:
            continue
        start = next((i for i in range(k, min(k + AHEAD, len(lines))) if is_.startswith(lines[i])), None)
        if start is None:
            continue
        got, k = "", start
        while k < len(lines) and is_.startswith(got + lines[k]) and got != is_:
            got += lines[k]
            k += 1
        out.append((at, words))
    return out


class Beside(QFrame):
    """The flyout: one box for a note, a link or a picture, and what else can be done with the thing it is on."""

    def __init__(self, panel, composer):
        super().__init__(panel.frame, objectName="beside")
        self.panel, self.composer, self.add, self.key, self.drafts = panel, composer, None, None, {}
        lay = QVBoxLayout(self)
        lay.setContentsMargins(9, 8, 9, 8)
        lay.setSpacing(6)
        self.about = QLabel(objectName="module")
        self.about.setTextFormat(Qt.PlainText)
        self.about.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Fixed)
        composer.setPlaceholderText("A note, a link, a picture")
        composer.add.connect(self.keep)
        composer.textChanged.connect(self.fit)
        self.paste = button("Paste link", self.paste_in, tip="What you copied, into the box")
        self.other = button("", lambda: self.act())
        self.add_button = button("Add", self.keep, "primary", "Enter. Shift+Enter for a new line")
        acts = row()
        acts.setSpacing(4)
        for b in (self.paste, self.other):
            acts.addWidget(b)
        acts.addStretch()
        acts.addWidget(self.add_button)
        lay.addWidget(self.about)
        lay.addWidget(composer)
        lay.addLayout(acts)
        self.act = lambda: None
        self.hide()

    def open(self, rect, about, key, add, other, act):
        """`rect` is what it is on, in the panel's frame. `add` takes what is written, `act` is the other button's."""
        self.shut()
        self.add, self.key, self.act, self.on = add, key, act, rect
        self.other.setText(other)
        room = self.panel.frame.width()
        self.setFixedWidth(min(380, room - 20))
        self.about.setToolTip(about)
        self.about.setText(self.about.fontMetrics().elidedText(re.sub(r"\s+", " ", about), Qt.ElideRight, self.width() - 26))
        self.composer.setPlainText(self.drafts.get(key, ""))
        self.composer.moveCursor(self.composer.textCursor().MoveOperation.End)
        self.show()
        self.raise_()
        self.fit()

    def fit(self):
        """As tall as what is written, up to a few lines, beside what it is on and inside the panel."""
        if self.isHidden():
            return
        lines = min(5, max(1, int(self.composer.document().size().height())))
        self.composer.setFixedHeight(self.composer.fontMetrics().lineSpacing() * lines + 24)
        self.layout().activate()
        self.adjustSize()
        frame, on = self.panel.frame.rect(), self.on
        top = on.bottom() + 5
        if top + self.height() > frame.height() - 6:
            over = on.top() - 5 - self.height()
            top = over if over > 4 else max(4, frame.height() - 6 - self.height())
        self.move(max(9, min(on.left(), frame.width() - self.width() - 9)), top)

    def paste_in(self):
        self.composer.setFocus()
        self.composer.paste()

    def keep(self):
        text, add = self.composer.toPlainText().strip(), self.add
        if not text or not add:
            return
        self.drafts.pop(self.key, None)
        self.composer.clear()
        self.shut()
        add(text)

    def shut(self):
        """What is written and not added is there when it is opened on the same thing again."""
        if self.isHidden():
            return False
        text = self.composer.toPlainText()
        if text.strip():
            self.drafts[self.key] = text
        else:
            self.drafts.pop(self.key, None)
        held = self.isAncestorOf(QApplication.focusWidget()) if QApplication.focusWidget() else False
        self.hide()
        if held:
            self.panel.stack.currentWidget().setFocus()
        return True


class Adding:
    """The panel's part of it: what a click on the text or on a line opens."""

    def make_beside(self, composer):
        self.beside = Beside(self, composer)
        self.reading.pressed_at.connect(self.pressed_on)
        self.reading.verticalScrollBar().valueChanged.connect(self.beside.shut)

    def mark_parts(self, found):
        """After the text is drawn: which of its paragraphs can be added to. `found`: [(place, its words, block to begin at)]."""
        blocks, block = [], self.reading.document().begin()
        while block.isValid():
            blocks.append((block.position(), block.text().replace("\u2028", " "), block.blockFormat().headingLevel()))
            block = block.next()
        parts, whole = [], len(found) > 1 or bool(self.outlined)
        for i, (place, words, start) in enumerate(found):
            end = found[i + 1][2] if i + 1 < len(found) else blocks[-1][0] + 1 if blocks else 0
            mine = [(at, said) for at, said, _ in blocks if start <= at < end]
            if whole and mine:   # its heading, which the panel puts there itself
                parts.append(Part(mine[0][0], place, ""))
                mine = mine[1:]
            parts += [Part(at, place, said) for at, said in own_blocks(mine, words)]
        self.reading.set_parts({p.at: p for p in parts})

    def rect_of(self, widget, rect):
        return QRect(widget.viewport().mapTo(self.frame, rect.topLeft()), rect.size())

    def quote_of(self, place, words):
        """Those words as the page has them, or None when it hasn't."""
        if not words or not place.row:
            return None
        module = next(m for m in self.by_title[place.row.title].modules if m.id == place.row.module)
        found = notes.locate(module, place.row.unit, "", words)
        return found if notes.squeeze(found.get("exact", "")) == notes.squeeze(words) else None

    def pressed_on(self, part):
        """A paragraph was clicked, or words in it selected."""
        cursor = self.reading.textCursor()
        words = cursor.selectedText().replace("\u2029", " ").replace("\u2028", " ").strip()
        rect = self.reading.cursorRect(cursor).adjusted(-40, 0, 0, 0) if words else self.reading.part_rect(part.at)
        words = words or part.words
        place = part.place
        self.beside.open(self.rect_of(self.reading, rect), f"“{words}”" if words else place.heading or place.title,
                         (place.page or place.title, place.heading, words), lambda text: self.keep_on(place, words, text),
                         "To an outline…", lambda: self.words_out(place, words))

    def keep_on(self, place, words, text):
        quote = self.quote_of(place, words)
        # Words the page hasn't, a practice prompt's: the hub has the note on the section, and it stays under them here.
        self.keep_entry(place, text, quote, on="" if quote else words)
        self.store.save()
        self.trade()
        self.draw_again()

    def draw_again(self):
        if self.outlined:
            self.shown = None
            self.draw_outline()
        elif self.reading.parts:
            self.read_again()

    def words_out(self, place, words):
        """The paragraph itself into one of your outlines, with what is written in the box under it."""
        said = self.beside.composer.toPlainText().strip()

        def put(to):
            self.library.add(to, [{"kind": "q", "text": words or place.heading or place.title}] + (self.pieces_of(said) if said else []))
            self.beside.composer.clear()
            self.beside.shut()
            self.kept_outlines()

        self.pick_outline(put, QCursor.pos())

    def line_pressed(self, s):
        """A line of an outline was clicked: what is added goes under it."""
        rect = self.lines.visualItemRect(self.lines.currentItem())
        self.beside.open(self.rect_of(self.lines, rect), self.label_of(s) or "This line", (self.named, s["id"]),
                         lambda text: self.add_under(s, text), "More…",
                         lambda: self.line_menu(s, self.beside.other.mapToGlobal(QPoint(0, self.beside.other.height()))))

    def add_under(self, s, text):
        made = self.library.add(self.named, self.pieces_of(text), s["id"], None)
        self.unfold(s["id"])
        self.kept_outlines()
        self.lines.choose(made[-1])
