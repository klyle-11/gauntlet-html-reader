"""The progress map: every gauntlet, its modules and their sections, with a preview of whatever is pointed at."""

from collections import namedtuple

from PySide6.QtCore import QPoint, QPointF, QRect, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import (
    QColor, QCursor, QPainter, QPalette, QPen, QTextCharFormat, QTextCursor, QTextDocument, QTextFormat,
)
from PySide6.QtWidgets import (
    QAbstractItemView, QApplication, QFrame, QLabel, QStyle, QStyledItemDelegate, QStyleOptionViewItem,
    QSplitter, QSplitterHandle, QTextBrowser, QTreeWidget, QTreeWidgetItem, QVBoxLayout,
)

STEP = 16   # one level of the tree
NODE = 8    # where a level's rail runs, from its left edge
BAR = 34
PROGRESS = Qt.UserRole + 1

# A row: its volume's place and title, then the module's ID and the section's name, None above those levels.
Row = namedtuple("Row", "where title module unit")
HUB = "hub"   # the place of a page the hub sent: its module is the page's file name, its section the heading's own name there


def short_title(title):
    """"The Gauntlet X — Your Own Server: Run It, Reach It" as "Gauntlet X — Your Own Server"."""
    return title.removeprefix("The ").split(": ")[0]


class Reading(QTextBrowser):
    """Show local curriculum text without fetching embedded resources or following links. The outline takes what is
    dropped on it, and shows the pictures its notes keep in the hub's folder."""

    dropped = Signal(object, object)   # what was let go, and the paragraph it was let go on
    scrolled = Signal()
    pressed_at = Signal(object)        # a paragraph was clicked, or words in it selected
    parts = {}         # the paragraphs that can be added to, by where they start
    over = None        # the one under the pointer
    tints = None       # (behind the paragraph pointed at, behind your own notes)
    grounds = None     # with no background behind the page, the colours behind its words
    text = ""          # what is on show, as Markdown
    takes = False      # something may be dropped here
    picture = None     # finds a note's own picture

    def loadResource(self, kind, url):
        if kind == QTextDocument.ImageResource and self.takes and self.picture:
            return self.picture(url.toString())
        return None

    def dragEnterEvent(self, event):
        if self.takes and wanted(event.mimeData()):
            event.acceptProposedAction()

    dragMoveEvent = dragEnterEvent

    def dropEvent(self, event):
        event.acceptProposedAction()
        self.dropped.emit(event.mimeData(), self.part_at(event.position().toPoint()))

    # paragraphs

    def set_parts(self, parts):
        self.parts, self.over = parts, None
        cursor, block = QTextCursor(self.document()), self.document().begin()
        while self.tints and block.isValid():   # what isn't the text's own is yours
            of = block.blockFormat()
            if parts and block.position() not in parts and of.property(QTextFormat.BlockQuoteLevel):
                of.setBackground(QColor(self.tints[1]))
                of.setLeftMargin(12 * of.property(QTextFormat.BlockQuoteLevel))
                of.setRightMargin(0)
                cursor.setPosition(block.position())
                cursor.setBlockFormat(of)
            block = block.next()

    def part_at(self, at):
        block = self.cursorForPosition(at).block()
        part = self.parts.get(block.position())
        return part if part and self.part_rect(part.at).contains(at) else None

    def part_rect(self, position):
        rect = self.document().documentLayout().blockBoundingRect(self.document().findBlock(position)).toRect()
        rect.translate(0, -self.verticalScrollBar().value())
        return QRect(0, rect.top() - 1, self.viewport().width() - 4, rect.height() + 3)

    def mouseMoveEvent(self, event):
        super().mouseMoveEvent(event)
        over = None if event.buttons() else self.part_at(event.position().toPoint())
        if over != self.over:
            self.over = over
            self.viewport().update()

    def leaveEvent(self, event):
        super().leaveEvent(event)
        self.over = None
        self.viewport().update()

    def mouseReleaseEvent(self, event):
        at = event.position().toPoint()
        link = self.anchorAt(at)
        super().mouseReleaseEvent(event)
        if event.button() != Qt.LeftButton or link:
            return
        chosen = self.textCursor()
        part = self.parts.get(self.document().findBlock(chosen.selectionStart()).position()) if chosen.hasSelection() else self.part_at(at)
        if part:
            self.pressed_at.emit(part)

    def paintEvent(self, event):
        if self.over and self.tints:
            painter = QPainter(self.viewport())
            painter.setRenderHint(QPainter.Antialiasing)
            painter.setPen(Qt.NoPen)
            painter.setBrush(QColor(self.tints[0]))
            painter.drawRoundedRect(self.part_rect(self.over.at), 5, 5)
            painter.end()
        super().paintEvent(event)

    def display(self, text):
        self.text, self.parts, self.over = text, {}, None
        self.document().setMarkdown(text, QTextDocument.MarkdownDialectGitHub |
                                    QTextDocument.MarkdownNoHTML)
        self.document().setIndentWidth(18)
        self.space()
        if self.grounds:
            self.lay_grounds()
        self.verticalScrollBar().setValue(0)

    def space(self):
        """Headings near the size of the text, and room between paragraphs: Qt sets Markdown with neither."""
        cursor, block = QTextCursor(self.document()), self.document().begin()
        while block.isValid():
            of, level = block.blockFormat(), block.blockFormat().headingLevel()
            cursor.setPosition(block.position())
            if level:
                of.setTopMargin(14 if block.blockNumber() else 0)
                cursor.movePosition(QTextCursor.EndOfBlock, QTextCursor.KeepAnchor)
                size = QTextCharFormat()
                size.setProperty(QTextFormat.FontSizeAdjustment, 1 if level == 1 else 0)
                cursor.mergeCharFormat(size)
            of.setBottomMargin(3 if level or block.textList() else 8)
            cursor.setBlockFormat(of)
            block = block.next()

    def lay_grounds(self):
        """A colour behind the words themselves, by what they are: headings, quotes, code, links and the rest."""
        parts, block = [], self.document().begin()
        while block.isValid():
            of = block.blockFormat()
            plain = "heading" if of.headingLevel() else "quote" if of.property(QTextFormat.BlockQuoteLevel) else "words"
            at = block.begin()
            while not at.atEnd():
                piece = at.fragment()
                how = piece.charFormat()
                kind = "link" if how.isAnchor() else "code" if how.fontFixedPitch() else plain
                parts.append((piece.position(), piece.length(), kind))
                at += 1
            block = block.next()
        cursor = QTextCursor(self.document())
        for start, length, kind in parts:
            cursor.setPosition(start)
            cursor.setPosition(start + length, QTextCursor.KeepAnchor)
            ground = QTextCharFormat()
            ground.setBackground(QColor(self.grounds[kind]))
            cursor.mergeCharFormat(ground)

    def wheelEvent(self, event):
        super().wheelEvent(event)
        self.scrolled.emit()

    def recolour(self, link, tints, grounds=None):
        """Links are drawn in the program's link colour as it was when they were read in."""
        colours = QApplication.palette()
        if colours.color(QPalette.Link) != QColor(link) or (grounds, tints) != (self.grounds, self.tints):
            self.grounds, self.tints = grounds, tints
            colours.setColor(QPalette.Link, QColor(link))
            QApplication.setPalette(colours)
            at, parts = self.verticalScrollBar().value(), self.parts
            self.display(self.text)
            self.set_parts(parts)
            self.verticalScrollBar().setValue(at)


def wanted(mime):
    return mime.hasUrls() or mime.hasImage() or mime.hasText()


class Grip(QSplitterHandle):
    """A thin line with a handle in the middle."""

    def paintEvent(self, event):
        colours, middle = self.splitter().panel.colours, self.rect().center()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setPen(QPen(QColor(colours.line), 1))
        painter.drawLine(0, 0, self.width(), 0)   # where the desk ends and the map begins
        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor(colours.accent if self.underMouse() else colours.muted))
        painter.drawRoundedRect(QRect(middle.x() - 18, middle.y() - 2, 36, 4), 2, 2)

    def enterEvent(self, event):
        self.update()

    def leaveEvent(self, event):
        self.update()


class Divided(QSplitter):
    def __init__(self, panel):
        super().__init__(Qt.Vertical)
        self.panel = panel
        self.setHandleWidth(15)

    def createHandle(self):
        return Grip(self.orientation(), self)


class Rows(QStyledItemDelegate):
    """A station on the line for each row, and a small bar for anything with more than one task."""

    def paint(self, painter, option, index):
        tree = self.parent()
        colours, rect = tree.colours, option.rect
        done, total, here = index.data(PROGRESS) or (0, 0, False)
        painter.save()
        painter.setRenderHint(QPainter.Antialiasing)
        if option.state & (QStyle.State_MouseOver | QStyle.State_HasFocus) or index.data(Qt.UserRole) == tree.over:
            painter.fillRect(rect.adjusted(NODE * 2 + 2, 0, 0, 0), QColor(colours.rail_hover))

        centre = QPointF(rect.left() + NODE, rect.center().y() + 0.5)
        painter.setPen(QPen(QColor(colours.line), 1.5))
        if index.row():
            painter.drawLine(QPointF(centre.x(), rect.top()), centre)
        if index.siblingAtRow(index.row() + 1).isValid():
            painter.drawLine(centre, QPointF(centre.x(), rect.bottom() + 1))
        accent = QColor(colours.accent)
        size = 5 if not index.parent().isValid() else 4
        painter.setPen(QPen(accent if done or here else QColor(colours.muted), 1.5))
        painter.setBrush(accent if total and done == total else QColor(colours.rail))
        painter.drawEllipse(centre, size, size)
        if 0 < done < total:   # filled as far as it is done
            painter.setPen(Qt.NoPen)
            painter.setBrush(accent)
            painter.drawPie(QRectF(centre.x() - size, centre.y() - size, 2 * size, 2 * size),
                            90 * 16, -round(360 * 16 * done / total))

        right = rect.right() - 4
        if index.data(Qt.UserRole).unit is None and total:
            bar = QRectF(right - BAR, rect.center().y() - 1, BAR, 3)
            painter.setPen(Qt.NoPen)
            painter.setBrush(QColor(colours.line))
            painter.drawRoundedRect(bar, 1.5, 1.5)
            painter.setBrush(accent)
            bar.setWidth(BAR * done / total)
            painter.drawRoundedRect(bar, 1.5, 1.5)
            right -= BAR + 8
        style = QStyleOptionViewItem(option)
        self.initStyleOption(style, index)
        font = style.font
        font.setBold(here or not index.parent().isValid())
        painter.setFont(font)
        section = index.data(Qt.UserRole).unit is not None
        painter.setPen(QColor(colours.accent if here else colours.muted if section else colours.ink))
        room = QRect(QPoint(rect.left() + NODE * 2 + 5, rect.top()), QPoint(right, rect.bottom()))
        text = painter.fontMetrics().elidedText(style.text, Qt.ElideRight, room.width())
        if tree.panel.prefs.get("clear"):
            painter.fillRect(painter.boundingRect(room, Qt.AlignVCenter | Qt.AlignLeft, text), QColor(colours.paper))
        painter.drawText(room, Qt.AlignVCenter | Qt.AlignLeft, text)
        painter.restore()

    def sizeHint(self, option, index):
        size = super().sizeHint(option, index)
        size.setHeight(24)
        return size


class GauntletMap(QTreeWidget):
    chosen = Signal(object)    # a section was picked
    pointed = Signal(object)   # the pointer rests on a row; None once it has left
    dropped = Signal(object, object)   # (a section, what was let go on it)

    def __init__(self, panel):
        super().__init__(panel)
        self.panel = panel
        self.setHeaderHidden(True)
        self.setRootIsDecorated(False)
        self.setIndentation(STEP)
        self.setUniformRowHeights(True)
        self.setExpandsOnDoubleClick(False)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self.setItemDelegate(Rows(self))
        self.setMouseTracking(True)
        self.setAccessibleName("Map of the gauntlets")
        self.itemClicked.connect(self.pick)
        self.itemEntered.connect(self.point)
        self.rest = QTimer(self, interval=220, singleShot=True)
        self.rest.timeout.connect(lambda: self.pointed.emit(self.under))
        self.under = None
        self.over = None           # the section something is being dragged over
        self.setAcceptDrops(True)
        self.setAutoExpandDelay(600)
        self.verticalScrollBar().valueChanged.connect(self.away)

    @property
    def colours(self):
        return self.panel.colours

    def rows(self):
        def walk(item):
            for i in range(item.childCount()):
                yield item.child(i)
                yield from walk(item.child(i))
        yield from walk(self.invisibleRootItem())

    def fill(self, volumes, pages=()):
        """Rebuild the tree, keeping what was open."""
        fresh = not self.topLevelItemCount()
        opened = {i.data(0, Qt.UserRole)[1:] for i in self.rows() if i.isExpanded()}
        place = self.verticalScrollBar().value()
        self.away()
        self.clear()

        def add(parent, text, row):
            item = QTreeWidgetItem(parent, [text])
            item.setData(0, Qt.UserRole, row)
            return item

        for v in volumes:
            top = add(self, short_title(v.title), Row(v.path, v.title, None, None))
            for m in v.modules:
                branch = add(top, f"{m.id}  {m.title}", Row(v.path, v.title, m.id, None))
                for unit in dict.fromkeys(a.unit for a in m.activities):
                    add(branch, unit, Row(v.path, v.title, m.id, unit))
        for name, title, sections in pages:
            top = add(self, title, Row(HUB, title, name, None))
            for s in sections:
                add(top, s["text"], Row(HUB, title, name, s["slug"]))
        for item in self.rows():
            item.setExpanded(item.data(0, Qt.UserRole)[1:] in opened)
        self.verticalScrollBar().setValue(place)
        return fresh

    def mark(self, count, here):
        """Update every row's progress. `count(row)` gives (done, total); `here` is the section being worked on."""
        for item in self.rows():
            row = item.data(0, Qt.UserRole)
            on = here is not None and all(a is None or a == b for a, b in zip(row[1:], here[1:]))
            done, total = count(row)
            item.setData(0, PROGRESS, (done, total, on))
            item.setData(0, Qt.AccessibleTextRole, item.text(0) + (f", {done} of {total} done" if total else ""))

    def reveal(self, here):
        for item in self.rows():
            if item.data(0, Qt.UserRole)[1:] == here[1:]:
                parent = item.parent()
                while parent:
                    parent.setExpanded(True)
                    parent = parent.parent()
                self.scrollToItem(item, QAbstractItemView.PositionAtCenter)
                return

    def drawBranches(self, painter, rect, index):
        """Carry the line of each level above down past its children."""
        painter.save()
        painter.setPen(QPen(QColor(self.colours.line), 1.5))
        above = index.parent()
        depth = rect.width() // STEP - 1
        while above.isValid():
            if above.siblingAtRow(above.row() + 1).isValid():
                x = rect.left() + depth * STEP + NODE
                painter.drawLine(x, rect.top(), x, rect.bottom() + 1)
            above, depth = above.parent(), depth - 1
        painter.restore()

    def pick(self, item, column=0):
        if item.childCount():
            item.setExpanded(not item.isExpanded())
        else:
            self.away()
            self.chosen.emit(item.data(0, Qt.UserRole))

    def keyPressEvent(self, event):
        if event.key() in (Qt.Key_Return, Qt.Key_Enter, Qt.Key_Space) and self.currentItem():
            self.pick(self.currentItem())
            return
        super().keyPressEvent(event)

    def point(self, item, column=0):
        self.under = item.data(0, Qt.UserRole)
        self.rest.start()

    def away(self):
        self.rest.stop()
        self.under = None
        self.pointed.emit(None)

    def dragEnterEvent(self, event):
        if wanted(event.mimeData()):
            event.acceptProposedAction()

    def dragMoveEvent(self, event):
        super().dragMoveEvent(event)   # opens what the pointer rests on, and scrolls at the edges
        item = self.itemAt(event.position().toPoint())
        self.hold_over(item.data(0, Qt.UserRole) if item and not item.childCount() else None)
        event.setAccepted(self.over is not None)

    def dragLeaveEvent(self, event):
        super().dragLeaveEvent(event)
        self.hold_over(None)

    def dropEvent(self, event):
        row = self.over
        self.hold_over(None)
        if row:
            event.acceptProposedAction()
            self.dropped.emit(row, event.mimeData())

    def hold_over(self, row):
        if row != self.over:
            self.over = row
            self.viewport().update()

    def viewportEvent(self, event):
        if event.type() == event.Type.Leave:
            self.rest.stop()
            self.under = None
            self.pointed.emit(None)
        return super().viewportEvent(event)


class Preview(QFrame):
    """A flyout beside the panel. It stays while the pointer is on it, so a long section can be scrolled."""

    def __init__(self, panel):
        super().__init__(panel, Qt.Tool | Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint |
                         Qt.WindowDoesNotAcceptFocus)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAttribute(Qt.WA_ShowWithoutActivating)
        self.setAttribute(Qt.WA_MacAlwaysShowToolWindow)
        self.panel = panel
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        frame = QFrame(objectName="preview")
        outer.addWidget(frame)
        body = QVBoxLayout(frame)
        body.setContentsMargins(16, 13, 10, 13)
        self.meta = QLabel(objectName="meta")
        self.meta.setTextFormat(Qt.PlainText)
        self.title = QLabel(objectName="title")
        self.title.setTextFormat(Qt.PlainText)
        self.title.setWordWrap(True)
        self.text = Reading(openLinks=False)
        for widget in (self.meta, self.title):
            body.addWidget(widget)
        body.addWidget(self.text, 1)
        self.leaving = QTimer(self, interval=260, singleShot=True)
        self.leaving.timeout.connect(self.leave)

    def show_for(self, meta, title, text):
        self.leaving.stop()
        self.meta.setText(meta)
        self.title.setText(title)
        self.text.display(text)
        area, beside = self.panel.screen().availableGeometry(), self.panel.geometry()
        width = min(380, max(beside.left() - area.left(), area.right() - beside.right()) - 8)
        width = max(width, 260)
        self.text.document().setTextWidth(width - 40)
        height = min(int(self.text.document().size().height()) + self.title.heightForWidth(width - 26) + 76, 460, area.height())
        # Beside the panel, on whichever side has the room.
        left = beside.right() + 7
        if left + width > area.right():
            left = beside.left() - width - 7
        top = min(max(area.top(), QCursor.pos().y() - 60), area.bottom() - height + 1)
        self.setGeometry(max(area.left(), left), top, width, height)
        self.show()

    def leave(self):
        if not self.geometry().contains(QCursor.pos()):
            self.hide()

    def leaveEvent(self, event):
        self.leaving.start()

    def enterEvent(self, event):
        self.leaving.stop()
