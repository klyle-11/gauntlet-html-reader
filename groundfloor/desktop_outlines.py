"""The library: every outline here and in the hub, each as a tree to rearrange, and the pictures in them."""

import base64
import datetime as dt
import re
from urllib.parse import quote as escaped

from PySide6.QtCore import QPoint, QPointF, QRect, QRectF, QSize, Qt, QUrl, Signal
from PySide6.QtGui import (
    QColor, QGuiApplication, QImage, QImageReader, QKeySequence, QPainter, QPainterPath, QPalette, QPen, QTextDocument,
    QAbstractTextDocumentLayout,
)
from PySide6.QtWidgets import (
    QAbstractItemView, QInputDialog, QLineEdit, QListView, QListWidget, QListWidgetItem, QMenu, QMessageBox, QStackedWidget,
    QStyle, QStyledItemDelegate, QTreeWidget, QTreeWidgetItem, QWidget,
)

import notes
import outlines
from desktop_map import wanted
from desktop_window import button

PAGE = "outline:"   # the page of a Place that is one of these outlines
STEP = 16
CARD, CARD_HEIGHT, GAP = 142, 128, 8
THUMB = QSize(66, 50)
TALL = 170          # the most of a line's own picture
KEPT = 300          # pictures held ready to draw
READS = Qt.UserRole


def ago(ms):
    """When something changed, in a word or two."""
    try:
        then = dt.datetime.fromtimestamp(ms / 1000)
    except (ValueError, OverflowError, OSError):
        return ""
    gone = (dt.datetime.now() - then).total_seconds()
    if gone < 3600:
        return "just now" if gone < 90 else f"{int(gone // 60)} min ago"
    if then.date() == dt.date.today():
        return f"{then:%H:%M}"
    return f"{then.day} {then:%b}" + (f" {then.year}" if then.year != dt.date.today().year else "")


def fill(painter, rect, image, radius=6):
    """A picture over the whole of a space, cut to its shape."""
    shape = QPainterPath()
    shape.addRoundedRect(QRectF(rect), radius, radius)
    painter.save()
    painter.setClipPath(shape)
    size = image.size().scaled(rect.size(), Qt.KeepAspectRatioByExpanding)
    painter.drawImage(QRect(rect.center() - QPoint(size.width() // 2, size.height() // 2), size), image)
    painter.restore()


class Words(QTextDocument):
    """A line's own words. Nothing they name is ever loaded."""

    def loadResource(self, kind, url):
        return None


class Row(QStyledItemDelegate):
    """One line of an outline: words, a picture, or a card for something kept."""

    def __init__(self, tree):
        super().__init__(tree)
        self.tree, self.kept = tree, {}

    def words(self, s, width):
        key = s["id"], width
        if key not in self.kept:
            doc = Words()
            font = self.tree.font()
            emb = s["emb"]
            if emb:
                said = [f"**{outlines.label(s)[:200]}**" if emb["kind"] != "note" or not emb.get("quote") else f"*{emb['quote'][:600]}*"]
                about = emb.get("where") or (outlines.urlsplit(emb["href"]).hostname if emb.get("href") else "")
                said += [emb["text"][:400] if emb.get("text") else "", about or ""]
                text = "\n\n".join(filter(None, said))
            elif s["pics"]:
                text = s["text"] or s["pics"][0].get("alt", "")
            else:
                text = s["text"] or ("Locked in the hub" if s["id"] in self.tree.panel.library.withheld else "…")
            font.setBold(s["kind"] == "h")
            font.setItalic(s["kind"] == "q")
            doc.setDefaultFont(font)
            doc.setDocumentMargin(0)
            doc.setMarkdown(text, QTextDocument.MarkdownDialectGitHub | QTextDocument.MarkdownNoHTML)
            doc.setTextWidth(max(40, width))
            if len(self.kept) > 3000:
                self.kept.clear()
            self.kept[key] = doc
        return self.kept[key]

    def lay(self, s, width):
        """(the picture's place, the words' place, the height), from the row's own corner."""
        width -= 8
        image = self.tree.panel.first_picture(s)
        if s["pics"] and image and not image.isNull():
            size = image.size().scaled(QSize(min(width, max(image.width(), 80)), TALL), Qt.KeepAspectRatio)
            doc = self.words(s, width)
            tall = round(doc.size().height()) if doc.toPlainText().strip() else 0
            return QRect(QPoint(0, 4), size), QRect(0, size.height() + 7, width, tall), size.height() + 9 + tall
        if s["emb"] and image and not image.isNull():
            doc = self.words(s, width - THUMB.width() - 10)
            tall = max(THUMB.height(), round(doc.size().height()))
            return QRect(QPoint(0, 4), THUMB), QRect(THUMB.width() + 10, 4, width - THUMB.width() - 10, tall), tall + 8
        pad = 10 if s["emb"] or s["kind"] == "q" else 0
        doc = self.words(s, width - pad)
        return QRect(), QRect(pad, 3, width - pad, round(doc.size().height())), round(doc.size().height()) + 7

    def sizeHint(self, option, index):
        s = index.data(READS)
        return QSize(80, self.lay(s, self.tree.room(s["depth"]))[2])

    def paint(self, painter, option, index):
        s, colours, rect = index.data(READS), self.tree.panel.colours, option.rect
        picture, words, _ = self.lay(s, self.tree.room(s["depth"]))
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        chosen = option.state & QStyle.State_Selected
        if chosen or option.state & QStyle.State_MouseOver:
            painter.setPen(Qt.NoPen)
            painter.setBrush(QColor(colours.hover if chosen else colours.desk))
            painter.drawRoundedRect(QRectF(rect.adjusted(-4, 1, 0, -1)), 6, 6)
        painter.translate(rect.topLeft())
        doc = self.words(s, words.width())
        if self.tree.panel.prefs.get("clear") and not chosen:
            painter.fillRect(QRect(words.topLeft(), QSize(round(doc.idealWidth()), words.height())),
                             QColor(colours.chrome if s["kind"] == "h" else colours.rail if s["kind"] == "q" else colours.paper))
        if not picture.isNull():
            fill(painter, picture, self.tree.panel.first_picture(s))
        elif s["emb"] or s["kind"] == "q":
            painter.fillRect(QRect(1, 4, 3, words.height()), QColor(colours.accent if s["emb"] else colours.line))
        painter.translate(words.topLeft())
        how = QAbstractTextDocumentLayout.PaintContext()
        locked = not (s["text"] or s["emb"] or s["pics"])
        how.palette.setColor(QPalette.Text, QColor(colours.muted if locked or s["pics"] else colours.ink))
        doc.documentLayout().draw(painter, how)
        painter.restore()


class Lines(QTreeWidget):
    """An outline. Lines are dragged to where they belong, and links and pictures are dropped between them."""

    def __init__(self, panel):
        super().__init__()
        self.panel, self.key, self.drop = panel, "", None
        self.setHeaderHidden(True)
        self.setIndentation(STEP)
        self.setMouseTracking(True)
        self.setExpandsOnDoubleClick(False)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.setFrameShape(QTreeWidget.NoFrame)
        self.setObjectName("lines")
        self.setDragDropMode(QAbstractItemView.DragDrop)
        self.setDragEnabled(True)
        self.setContextMenuPolicy(Qt.CustomContextMenu)
        self.customContextMenuRequested.connect(lambda at: panel.line_menu(self.picked(at), self.viewport().mapToGlobal(at)))
        self.setItemDelegate(Row(self))
        self.itemCollapsed.connect(lambda: self.folds())
        self.itemExpanded.connect(lambda: self.folds())
        self.itemClicked.connect(lambda item: panel.line_pressed(item.data(0, READS)))
        self.verticalScrollBar().valueChanged.connect(lambda: panel.beside.shut())
        self.itemDoubleClicked.connect(lambda item: panel.open_line(item.data(0, READS)))
        self.currentItemChanged.connect(lambda *_: panel.aim())
        self.setAccessibleName("Outline")

    def room(self, depth):
        return self.viewport().width() - STEP * (depth + 1)

    def picked(self, at=None):
        item = self.itemAt(at) if at is not None else self.currentItem()
        if at is not None and item:
            self.setCurrentItem(item)
        return item.data(0, READS) if item else None

    def show_outline(self, key, found):
        """Draw it again where it was: the same line chosen, the same ones folded, the same place on the screen."""
        chosen, at = self.picked(), self.verticalScrollBar().value() if key == self.key else 0
        folded = set(self.panel.prefs.setdefault("folded", {}).get(key, ()))
        self.key = ""
        self.itemDelegate().kept.clear()
        self.clear()
        items = {}
        for s in found:
            item = QTreeWidgetItem(items.get(s["under"], self.invisibleRootItem()), [outlines.label(s)])
            item.setData(0, READS, s)
            items[s["id"]] = item
        for one, item in items.items():
            item.setExpanded(one not in folded)
        self.key = key
        if chosen and chosen["id"] in items:
            self.setCurrentItem(items[chosen["id"]])
        self.doItemsLayout()
        self.verticalScrollBar().setValue(at)

    def choose(self, block):
        item = next((i for i in self.every() if i.data(0, READS)["id"] == block), None)
        self.setCurrentItem(item)
        if item:
            self.scrollToItem(item)

    def every(self, item=None):
        item = item or self.invisibleRootItem()
        for i in range(item.childCount()):
            yield item.child(i)
            yield from self.every(item.child(i))

    def folds(self):
        if self.key:
            kept = [i.data(0, READS)["id"] for i in self.every() if i.childCount() and not i.isExpanded()]
            self.panel.prefs["folded"][self.key] = kept
            self.panel.draft.start()   # saved with the draft

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.itemDelegate().kept.clear()
        self.scheduleDelayedItemsLayout()

    def wheelEvent(self, event):
        super().wheelEvent(event)
        self.panel.scrolled()

    def mousePressEvent(self, event):
        if not self.itemAt(event.position().toPoint()):
            self.setCurrentItem(None)
        super().mousePressEvent(event)

    def keyPressEvent(self, event):
        s, key, alt = self.picked(), event.key(), event.modifiers() & Qt.AltModifier
        if event.matches(QKeySequence.Undo):
            self.panel.put_back()
        elif s and key == Qt.Key_Tab:
            self.panel.shift_line(s, "in")
        elif s and key == Qt.Key_Backtab:
            self.panel.shift_line(s, "out")
        elif s and alt and key in (Qt.Key_Up, Qt.Key_Down):
            self.panel.shift_line(s, "up" if key == Qt.Key_Up else "down")
        elif s and key in (Qt.Key_Delete, Qt.Key_Backspace):
            self.panel.remove_line(s)
        elif s and key in (Qt.Key_Return, Qt.Key_Enter):
            self.panel.open_line(s)
        elif key in (Qt.Key_Up, Qt.Key_Down, Qt.Key_Left, Qt.Key_Right, Qt.Key_Home, Qt.Key_End, Qt.Key_PageUp, Qt.Key_PageDown):
            super().keyPressEvent(event)
        else:
            event.ignore()   # typing anywhere writes a line

    def focusNextPrevChild(self, forward):
        return False if self.picked() else super().focusNextPrevChild(forward)   # Tab moves the line

    def drawBranches(self, painter, rect, index):
        if not self.model().hasChildren(index):
            return
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor(self.panel.colours.muted))
        painter.translate(rect.right() - 6, rect.top() + 12)
        painter.rotate(90 if self.isExpanded(index) else 0)
        painter.drawPolygon([QPointF(-2.5, -4), QPointF(3, 0), QPointF(-2.5, 4)])
        painter.restore()

    # dragging

    def target(self, at):
        """Where something let go here goes: (the line it goes under, the one it goes after, what to draw)."""
        item = self.itemAt(at)
        if not item:
            last = self.topLevelItemCount()
            return "", self.topLevelItem(last - 1).data(0, READS)["id"] if last else "", None
        s, rect = item.data(0, READS), self.visualItemRect(item)
        part = (at.y() - rect.top()) / max(1, rect.height())
        if part < .28:
            over = item.parent() or self.invisibleRootItem()
            index = over.indexOfChild(item)
            return s["under"], over.child(index - 1).data(0, READS)["id"] if index else "", (rect.left(), rect.top())
        if part > .72 and not (item.childCount() and item.isExpanded()):
            return s["under"], s["id"], (rect.left(), rect.bottom())
        return s["id"], None, rect

    def dragEnterEvent(self, event):
        if event.source() is self or wanted(event.mimeData()):
            event.acceptProposedAction()

    def dragMoveEvent(self, event):
        self.drop = self.target(event.position().toPoint())[2]
        self.viewport().update()
        event.acceptProposedAction()

    def dragLeaveEvent(self, event):
        self.drop = None
        self.viewport().update()

    def dropEvent(self, event):
        under, after, self.drop = self.target(event.position().toPoint())
        self.viewport().update()
        if event.source() is self:
            event.setDropAction(Qt.IgnoreAction)   # moved here, not by the view
            event.accept()
            self.panel.move_line(self.picked(), under, after)
        else:
            event.acceptProposedAction()
            self.panel.drop_in(event.mimeData(), under, after)

    def paintEvent(self, event):
        super().paintEvent(event)
        if self.drop:
            painter = QPainter(self.viewport())
            painter.setPen(QPen(QColor(self.panel.colours.accent), 2))
            if isinstance(self.drop, tuple):
                painter.drawLine(self.drop[0], self.drop[1], self.viewport().width() - 6, self.drop[1])
            else:
                painter.drawRoundedRect(self.drop.adjusted(-3, 1, -2, -1), 6, 6)


class Face(QStyledItemDelegate):
    """A card: what an outline holds, or one thing in it, over its name."""

    def sizeHint(self, option, index):
        return self.parent().gridSize()

    def paint(self, painter, option, index):
        view, card = self.parent(), index.data(READS)
        colours, rect = view.panel.colours, option.rect.adjusted(0, 0, -GAP, -GAP)
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        lit = option.state & (QStyle.State_MouseOver | QStyle.State_Selected)
        painter.setPen(QPen(QColor(colours.accent if lit else colours.line), 1))
        painter.setBrush(QColor(colours.raised))
        painter.drawRoundedRect(QRectF(rect).adjusted(.5, .5, -.5, -.5), 9, 9)
        face = rect.adjusted(6, 6, -6, -39 if card["about"] else -24)
        images = card["images"]
        columns = min(len(images), 2)
        for i, image in enumerate(images[:4]):
            rows = 2 if len(images) > 2 else 1
            wide, tall = (face.width() - 3 * (columns - 1)) // columns, (face.height() - 3 * (rows - 1)) // rows
            if len(images) == 3 and i == 2:
                wide = face.width()
            fill(painter, QRect(face.left() + (i % 2) * (wide + 3), face.top() + (i // 2) * (tall + 3), wide, tall), image, 4)
        font = self.parent().font()
        if not images:
            font.setPixelSize(11)
            painter.setFont(font)
            painter.setPen(QColor(colours.muted))
            painter.setClipRect(face)
            painter.drawText(face, Qt.TextWordWrap | Qt.AlignLeft | Qt.AlignTop, card["text"])
            painter.setClipping(False)
        font.setPixelSize(13)
        font.setBold(True)
        painter.setFont(font)
        painter.setPen(QColor(colours.ink))
        name = QRect(rect.left() + 8, face.bottom() + 3, rect.width() - 16, 18)
        painter.drawText(name, Qt.AlignVCenter, painter.fontMetrics().elidedText(card["title"], Qt.ElideRight, name.width()))
        if card["about"]:
            font.setPixelSize(11)
            font.setBold(False)
            painter.setFont(font)
            painter.setPen(QColor(colours.muted))
            painter.drawText(name.translated(0, 16), Qt.AlignVCenter,
                             painter.fontMetrics().elidedText(card["about"], Qt.ElideRight, name.width()))
        painter.restore()


class Cards(QListWidget):
    """The outlines, or what is in them, as many across as there is room for."""

    chosen = Signal(object)

    def __init__(self, panel):
        super().__init__()
        self.panel = panel
        self.setObjectName("cards")
        self.setViewMode(QListView.IconMode)
        self.setResizeMode(QListView.Adjust)
        self.setMovement(QListView.Static)
        self.setMouseTracking(True)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.setFrameShape(QListWidget.NoFrame)
        self.setItemDelegate(Face(self))
        self.setContextMenuPolicy(Qt.CustomContextMenu)
        self.customContextMenuRequested.connect(self.ask)
        self.itemClicked.connect(lambda item: self.chosen.emit(item.data(READS)))

    def ask(self, at):
        item = self.itemAt(at)
        if item:
            self.panel.card_menu(item.data(READS), self.viewport().mapToGlobal(at))

    def show_cards(self, cards):
        at, row = self.verticalScrollBar().value(), self.currentRow()
        self.clear()
        for card in cards:
            item = QListWidgetItem(card["title"], self)   # the title is what a screen reader says
            item.setData(READS, card)
        self.fit()
        self.setCurrentRow(min(row, len(cards) - 1))
        self.verticalScrollBar().setValue(at)

    def fit(self):
        room = self.width() - 10   # clear of the scroll bar, there or not
        across = max(1, (room + GAP) // (CARD + GAP))
        self.setGridSize(QSize(room // across, CARD_HEIGHT + GAP))

    def resizeEvent(self, event):
        self.fit()
        super().resizeEvent(event)

    def wheelEvent(self, event):
        super().wheelEvent(event)
        self.panel.scrolled()

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Return, Qt.Key_Enter) and self.currentItem():
            self.chosen.emit(self.currentItem().data(READS))
        elif event.key() in (Qt.Key_Up, Qt.Key_Down, Qt.Key_Left, Qt.Key_Right, Qt.Key_Home, Qt.Key_End, Qt.Key_PageUp, Qt.Key_PageDown):
            super().keyPressEvent(event)
        else:
            event.ignore()


class Large(QWidget):
    """One picture as large as there is room for. The sides, or the arrows, go to the ones beside it."""

    def __init__(self, panel):
        super().__init__()
        self.panel, self.cards, self.at, self.image = panel, [], 0, None
        self.setFocusPolicy(Qt.StrongFocus)
        self.setCursor(Qt.PointingHandCursor)

    def open(self, cards, at):
        self.cards, self.at = cards, at % len(cards)
        card = self.cards[self.at]
        self.image = self.panel.picture_at(card["path"], QSize(2400, 2400)) if card["path"] else None
        self.setAccessibleName(card["title"])
        self.panel.heading(f"{self.at + 1} OF {len(cards)}" + (f"   ·   {card['about']}" if card["about"] else ""), card["title"])
        self.update()

    def step(self, by):
        self.open(self.cards, self.at + by)

    def mouseReleaseEvent(self, event):
        if event.button() != Qt.LeftButton:
            return
        part = event.position().x() / max(1, self.width())
        if len(self.cards) > 1 and part < .3:
            self.step(-1)
        elif len(self.cards) > 1 and part > .7:
            self.step(1)
        else:
            self.panel.close_large()

    def contextMenuEvent(self, event):
        self.panel.card_menu(self.cards[self.at], event.globalPos())

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Left, Qt.Key_Right):
            self.step(1 if event.key() == Qt.Key_Right else -1)
        elif event.key() in (Qt.Key_Return, Qt.Key_Enter, Qt.Key_Space):
            self.panel.close_large()
        else:
            event.ignore()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        if self.image and not self.image.isNull():
            size = self.image.size().scaled(self.size(), Qt.KeepAspectRatio)
            if self.image.width() * 2 < size.width():   # a small preview isn't blown up into a blur
                size = self.image.size() * 2
            painter.drawImage(QRect(self.rect().center() - QPoint(size.width() // 2, size.height() // 2), size), self.image)
        elif self.cards:
            painter.setPen(QColor(self.panel.colours.ink))
            painter.drawText(self.rect().adjusted(12, 8, -12, -8), Qt.AlignCenter | Qt.TextWordWrap, self.cards[self.at]["text"])


class Shelving:
    """The library's part of the panel, over the outline's (desktop_outline.py)."""

    def make_library(self):
        self.library = outlines.Outlines(self.store.path.with_name("outlines.json"), self.synced["writer"])
        self.shelf = ""            # "library", "all" (every picture), "lines", "pictures" or "large"
        self.before_large = ""
        self.drawn = None          # what is on show was drawn from
        self.images, self.taken_out = {}, None
        self.finder = QLineEdit(placeholderText="Find an outline, or a line in one")
        self.finder.setClearButtonEnabled(True)
        self.finder.textChanged.connect(lambda: self.shelf in ("library", "all") and self.draw_shelf())
        self.cards, self.lines, self.large = Cards(self), Lines(self), Large(self)
        self.cards.chosen.connect(self.open_card)
        self.shelf_button = button("Outlines", self.show_library, "view", "Your outlines")
        self.pictures_button = button("Pictures", self.toggle_pictures, "view", "The pictures and links in here")
        self.pictures_button.setCheckable(True)

    def make_stack(self, reading):
        self.stack = QStackedWidget()
        for page in (reading, self.cards, self.lines, self.large):
            self.stack.addWidget(page)
        return self.stack

    @property
    def named(self):
        """The outline of one's own on show, if any."""
        return self.outlined.page[len(PAGE):] if self.outlined and self.outlined.page.startswith(PAGE) else ""

    def leave_shelf(self):
        self.shelf, self.drawn = "", None
        self.stack.setCurrentWidget(self.reading)

    def show_shelf(self, what):
        self.shelf, self.drawn = what, None
        self.stack.setCurrentWidget({"lines": self.lines, "large": self.large}.get(what, self.cards))
        self.module.hide()
        self.draw_shelf()
        self.arrange()
        self.stack.currentWidget().setFocus()

    # the library ----------------------------------------------------------------

    def show_library(self):
        self.explain("Outlines", "", "LIBRARY")
        self.show_shelf("library")

    def open_named(self, key, block=None):
        p = self.library.get(key)
        if not p:
            self.show_library()
            return
        from desktop_outline import Place
        self.open_outline(Place(PAGE + key, "", self.library.title(p), "", ""))
        self.show_shelf("lines")
        self.lines.choose(block) if block else self.lines.setCurrentItem(None)
        self.aim()

    def toggle_pictures(self):
        self.show_shelf({"library": "all", "all": "library", "lines": "pictures"}.get(self.shelf, "lines" if self.named else "library"))

    def draw_shelf(self):
        """Draw what is on show, if anything it shows has changed."""
        if self.shelf in ("", "large"):
            return
        if self.named and not self.library.get(self.named):   # taken out somewhere else
            self.show_library()
            return
        sought = self.finder.text().strip().casefold() if not self.named else ""
        now = self.shelf, self.named, sought, self.library.version, self.hub.folder, dt.date.today()
        if now == self.drawn:
            return
        self.drawn = now
        self.pictures_button.setChecked(self.shelf in ("all", "pictures"))
        if self.shelf == "library":
            cards = [c for c in map(lambda p: self.outline_card(p, sought), self.library.all()) if c]
            many = len(cards)
            self.heading("LIBRARY   ·   " + (f"{many} found" if sought else f"{many} outline{'s' * (many != 1)}"), "Outlines")
            self.cards.show_cards(cards)
            return
        if self.shelf == "lines":
            p = self.library.get(self.named)
            found = outlines.tree(p)
            self.heading(f"OUTLINE   ·   {len(found)} line{'s' * (len(found) != 1)}   ·   {ago(int(outlines.latest(p)[:16]))}",
                         self.library.title(p))
            self.lines.show_outline(self.named, found)
            return
        cards = [c for p in ([self.library.get(self.named)] if self.named else self.library.all())
                 for c in self.picture_cards(p) if not sought or sought in (c["title"] + c["text"] + c["about"]).casefold()]
        name = self.library.title(self.library.get(self.named)) if self.named else "Everything in your outlines"
        self.heading(f"PICTURES AND LINKS   ·   {len(cards)}", name)
        self.cards.show_cards(cards)

    def outline_card(self, p, sought=""):
        found = outlines.tree(p)
        said = [outlines.label(s) for s in found]
        title = self.library.title(p)
        match = next((s for s in said if sought in s.casefold()), "") if sought else ""
        if sought and not match and sought not in title.casefold():
            return None
        images = []
        for s in found:
            image = None if match else self.first_picture(s)
            if image and not image.isNull():
                images.append(image)
            if len(images) == 4:
                break
        return {"key": p["id"], "block": None, "path": "", "title": title, "images": images,
                "text": match or "\n".join(filter(None, said[:8])) or "Empty",
                "about": f"{len(found)} line{'s' * (len(found) != 1)} · {ago(int(outlines.latest(p)[:16]))}"}

    def picture_cards(self, p):
        out, head = [], ""
        for s in outlines.tree(p):
            if s["kind"] == "h":
                head = outlines.label(s)
            if not s["emb"] and not s["pics"]:
                continue
            for i, path in enumerate([x["path"] for x in s["pics"]] or [next(iter(outlines.paths(s)), "")]):
                image = self.picture_at(path) if path else None
                emb = s["emb"] or {}
                out.append({"key": p["id"], "block": s["id"], "path": path, "images": [image] if image and not image.isNull() else [],
                            "title": (s["pics"][i].get("alt") if s["pics"] else outlines.label(s)) or path.rsplit("/", 1)[-1],
                            "text": emb.get("quote") or emb.get("text") or emb.get("href") or outlines.label(s), "href": emb.get("href", ""),
                            "about": head if self.named else self.library.title(p)})
        return out

    def open_card(self, card):
        if card["block"] is None:
            self.open_named(card["key"])
            return
        cards = [self.cards.item(i).data(READS) for i in range(self.cards.count())]
        self.open_large(cards, cards.index(card))

    def open_large(self, cards, at):
        self.before_large = self.shelf
        self.shelf = "large"
        self.stack.setCurrentWidget(self.large)
        self.large.open(cards, at)
        self.large.setFocus()
        self.arrange()

    def close_large(self):
        self.show_shelf(self.before_large)

    # pictures -----------------------------------------------------------------------

    def picture_at(self, path, most=QSize(480, 480)):
        """A picture an outline shows: one of Outline's own from the shared folder, or the small one the hub made of it."""
        key = path, most.width()
        if key in self.images:
            return self.images[key]
        image = None
        name = path[len(outlines.PICTURES) + 1:] if path.startswith(outlines.PICTURES + "/") else ""
        if self.hub.folder and name and "/" not in name and not name.startswith("."):
            reader = QImageReader(str(self.hub.workspace / path))
            reader.setAutoTransform(True)
            size = reader.size()
            if size.isValid() and (size.width() > most.width() or size.height() > most.height()):
                reader.setScaledSize(size.scaled(most, Qt.KeepAspectRatio))
            image = reader.read()
        if (image is None or image.isNull()) and path in self.library.previews:
            try:
                image = QImage.fromData(base64.b64decode(self.library.previews[path], validate=True), "JPEG")
            except ValueError:
                image = None
        if len(self.images) >= KEPT:
            self.images.clear()
        if image is not None and not image.isNull():   # one that isn't there yet is looked for again
            self.images[key] = image
        return image

    def first_picture(self, s):
        return next((i for i in map(self.picture_at, outlines.paths(s)) if i is not None and not i.isNull()), None)

    # writing in one --------------------------------------------------------------------

    def new_outline(self, then=None):
        title, ok = QInputDialog.getText(self, "New outline", "Name")
        if ok and title.strip():
            (then or self.open_named)(self.library.new(title))
            self.kept_outlines()

    def pick_outline(self, then, at, but=""):
        """The menu of outlines to put something in."""
        menu = QMenu(self)
        for p in [p for p in self.library.all() if p["id"] != but][:14]:
            menu.addAction(self.library.title(p).replace("&", "&&"), lambda k=p["id"]: then(k))
        menu.addSeparator()
        menu.addAction("New outline…", lambda: self.new_outline(then))
        menu.exec(at)
        menu.deleteLater()

    def kept_outlines(self):
        """After a change here: saved, shared, and on show."""
        self.trade()
        self.draw_shelf()

    def goes(self):
        """(the line new ones go under, the one they go after): after the chosen line, or last under a chosen heading."""
        s = self.lines.picked() if self.shelf == "lines" else None
        if not s:
            return "", None
        return (s["id"], None) if s["kind"] == "h" else (s["under"], s["id"])

    def aim(self):
        """Say where what is typed will go."""
        s = self.lines.picked() if self.named and self.shelf == "lines" else None
        words = outlines.label(s)[:90] if s and not self.editing else ""
        self.on_words.setText(("Under “" if s and s["kind"] == "h" else "After “") + words + "”" if words else "")
        self.on_words.setVisible(bool(words))
        self.drop_words.hide()
        self.cancel.setVisible(bool(self.editing))
        self.to_practice.setVisible(not self.editing)
        self.add_button.setText("Save" if self.editing else "Add")

    def add_lines(self, text):
        found = outlines.things(text)
        if found:
            under, after = self.goes()
            made = self.library.add(self.named, found, under, after)
            self.kept_outlines()
            self.lines.choose(made[-1])

    def drop_in(self, mime, under, after):
        found = outlines.things(self.taken(mime))
        if found:
            made = self.library.add(self.named, found, under, after)
            self.kept_outlines()
            self.lines.choose(made[-1])

    def move_line(self, s, under, after):
        if s and s["id"] not in (under, after):
            if after is None:   # let go on a line: last of what is under it
                last = [k["id"] for k in outlines.tree(self.library.pieces[self.named]) if k["under"] == under and k["id"] != s["id"]]
                after = last[-1] if last else ""
            if self.library.move(self.named, s["id"], under, after):
                self.unfold(under)
            self.kept_outlines()

    def shift_line(self, s, way):
        if self.library.shift(self.named, s["id"], way):
            if way == "in":
                self.unfold(self.library.block(self.named, s["id"])["under"])
            self.kept_outlines()

    def unfold(self, block):
        folded = self.prefs.setdefault("folded", {})
        folded[self.named] = [b for b in folded.get(self.named, ()) if b != block]

    def remove_line(self, s):
        self.taken_out = self.named, self.library.remove(self.named, s["id"])
        self.kept_outlines()

    def put_back(self):
        if self.taken_out:
            key, went = self.taken_out
            self.taken_out = None
            self.library.restore(key, went)
            self.kept_outlines()

    def edit_line(self, s):
        self.keep_draft()
        self.editing = s["id"]
        self.write_in(s["text"])
        self.write()
        self.aim()

    def save_line(self, text):
        found = self.library.block(self.named, self.editing)
        if found and text:
            head = re.fullmatch(r"#{1,6}\s+([^\n]+)", text)
            self.library.set(self.named, self.editing, **({"kind": "h", "text": head.group(1)} if head else {"text": text}))
            self.kept_outlines()

    pieces_of, label_of = staticmethod(outlines.things), staticmethod(outlines.label)

    def open_line(self, s):
        """What a line is for: words are written in, a link opens, a picture is looked at."""
        self.beside.shut()
        emb = s["emb"] or {}
        if emb.get("href"):
            self.open_link(QUrl(emb["href"]))
        elif s["pics"] or emb:
            cards = self.picture_cards(self.library.get(self.named))
            self.open_large(cards, next((i for i, c in enumerate(cards) if c["block"] == s["id"]), 0))
        elif s["id"] not in self.library.withheld:
            self.edit_line(s)

    def line_menu(self, s, at):
        if not s:
            return
        key, menu, emb = self.named, QMenu(self), s["emb"] or {}
        kids = [k["id"] for k in outlines.tree(self.library.pieces[key]) if k["under"] == s["under"]]
        if emb or s["pics"]:
            menu.addAction("Open link…" if emb.get("href") else "Look at it", lambda: self.open_line(s))
        elif s["id"] not in self.library.withheld:
            menu.addAction("Edit", lambda: self.edit_line(s))
            menu.addAction("Make it a line" if s["kind"] == "h" else "Make it a heading",
                           lambda: (self.library.set(key, s["id"], kind="p" if s["kind"] == "h" else "h"), self.kept_outlines()))
        said = emb.get("href") or s["text"] or outlines.label(s)
        if said:
            menu.addAction("Copy", lambda: QGuiApplication.clipboard().setText(said))
        menu.addSeparator()
        for name, way, can in (("Move up", "up", s["id"] != kids[0]), ("Move down", "down", s["id"] != kids[-1]),
                               ("Move in", "in", s["id"] != kids[0]), ("Move out", "out", bool(s["under"]))):
            menu.addAction(name, lambda w=way: self.shift_line(s, w)).setEnabled(can)
        menu.addAction("To another outline…", lambda: self.pick_outline(lambda to: self.carry_line(s, to), at, key))
        menu.addSeparator()
        menu.addAction("Remove", lambda: self.remove_line(s))
        menu.exec(at)
        menu.deleteLater()

    def carry_line(self, s, to):
        self.library.carry(self.named, s["id"], to)
        self.kept_outlines()

    def card_menu(self, card, at):
        menu = QMenu(self)
        if card["block"] is None:
            menu.addAction("Open", lambda: self.open_named(card["key"]))
            self.outline_acts(menu, card["key"])
        else:
            if card.get("href"):
                menu.addAction("Open link…", lambda: self.open_link(QUrl(card["href"])))
            menu.addAction("Show it in its outline", lambda: self.open_named(card["key"], card["block"]))
        menu.exec(at)
        menu.deleteLater()

    def outline_acts(self, menu, key):
        p = self.library.get(key)
        menu.addAction("Rename…", lambda: self.rename_outline(key))
        if outlines.field(p, "state") != "published":   # a published one is taken back in Writings
            menu.addAction("Remove outline…", lambda: self.remove_outline(key))

    def rename_outline(self, key):
        title, ok = QInputDialog.getText(self, "Rename", "Name", QLineEdit.Normal, self.library.title(self.library.get(key)))
        if ok and title.strip():
            self.library.put_field(key, "title", title.strip())
            self.kept_outlines()

    def remove_outline(self, key):
        title = self.library.title(self.library.get(key))
        if QMessageBox.question(self, "Remove outline", f"Remove “{title}”, here and in the hub?") == QMessageBox.Yes:
            self.library.put_field(key, "state", "gone")
            self.kept_outlines()

    def note_things(self, note):
        """A note as lines of an outline: the words it is on, then what was written."""
        on = notes.squeeze(note["exact"]) if note.get("selected", True) and note.get("exact") else ""
        return ([{"kind": "q", "text": note["exact"]}] if on else []) + outlines.things(note["text"])

    # sharing ------------------------------------------------------------------------------

    def trade_outlines(self):
        folder = self.hub.folder
        if folder and not self.hub.paused:
            if not self.hub.workspace.is_dir():
                raise FileNotFoundError(f"{self.hub.workspace} isn't there")
            if self.library.look(folder):
                self.images.clear()
            self.library.tell(folder)
        self.library.save()
