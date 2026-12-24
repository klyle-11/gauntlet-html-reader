"""Window management for Outline. Positions are in Qt logical screen coordinates."""

import sys
from pathlib import Path

from PySide6.QtCore import QPoint, QPropertyAnimation, QRect, Qt, QTimer
from PySide6.QtGui import QActionGroup, QColor, QCursor, QFontDatabase, QIcon, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (
    QApplication, QDialog, QFrame, QGraphicsOpacityEffect, QHBoxLayout, QLabel, QMenu, QPushButton, QSizeGrip,
    QStyle, QSystemTrayIcon, QVBoxLayout, QWidget, QWidgetAction,
)

from desktop_native import held, keep_above, mouse_passthrough, over_full_screen, window_shadow
from desktop_themes import DEFAULT, PAIRS, THEMES, look, readable

# Fixed weights: Qt draws the variable font at its lightest weight.
FONT_FILES = [Path(__file__).with_name("fonts") / f"SpaceGrotesk-{weight}.ttf" for weight in ("Regular", "Bold")]
FONTS = {"space-grotesk": "Space Grotesk", "system": "System font"}
LAYOUTS = {"float": "Floating", "left": "Left side", "right": "Right side"}
MODIFIER = "Cmd" if sys.platform == "darwin" else "Ctrl"


def bounded(rect, area):
    w, h = min(rect.width(), area.width()), min(rect.height(), area.height())
    return QRect(max(area.x(), min(rect.x(), area.right() - w + 1)),
                 max(area.y(), min(rect.y(), area.bottom() - h + 1)), w, h)


def placement(mode, area, floating=None):
    if mode == "float":
        return bounded(floating or QRect(area.right() - 424, area.top() + 48, 400, 760), area)
    width = min(360, area.width())
    return QRect(area.left() if mode == "left" else area.right() - width + 1,
                 area.top(), width, area.height())


def logo(color):
    # Three ascending steps on a common baseline. Use a mask for the macOS menu bar.
    pix = QPixmap(64, 64)
    pix.fill(Qt.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(Qt.NoPen)
    p.setBrush(QColor(color))
    for i in range(3):
        p.drawRoundedRect(4 + 20 * i, 39 - 16 * i, 15, 18 + 16 * i, 4, 4)
    p.end()
    return QIcon(pix)


def layout_icon(mode, color):
    pix = QPixmap(40, 40)
    pix.fill(Qt.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(QPen(QColor(color), 3))
    p.drawRoundedRect(3, 5, 34, 30, 5, 5)
    if mode == "float":
        p.fillRect(15, 14, 14, 13, QColor(color))
    else:
        p.fillRect(8 if mode == "left" else 22, 10, 10, 20, QColor(color))
    p.end()
    return QIcon(pix)


def button(text, callback, name="text", tip=""):
    b = QPushButton(text)
    b.setObjectName(name)
    b.setFocusPolicy(Qt.TabFocus)   # a click leaves the focus where the typing is
    b.setCursor(Qt.PointingHandCursor)
    b.setToolTip(tip)
    b.setAccessibleName(tip or text)
    b.clicked.connect(callback)
    return b


def row(parent=None):
    line = QHBoxLayout(parent)
    line.setContentsMargins(0, 0, 0, 0)
    line.setSpacing(5)
    return line


class Appearing:
    """Fades a part of the panel in and out, unless the system asks for no animation."""

    def __init__(self, widget):
        self.widget, self.shown = widget, False
        self.effect = QGraphicsOpacityEffect(widget, opacity=0)
        self.effect.setEnabled(False)   # it is only wanted on the way
        widget.setGraphicsEffect(self.effect)
        self.way = QPropertyAnimation(self.effect, b"opacity", widget)
        self.way.finished.connect(self.settle)
        widget.hide()

    def show(self, shown, at_once=False):
        if shown == self.shown and not at_once:
            return
        self.shown = shown
        self.way.stop()
        self.way.setDuration(0 if at_once else min(160, self.widget.style().styleHint(QStyle.SH_Widget_Animation_Duration)))
        if not self.way.duration():
            self.settle()
            return
        self.effect.setEnabled(True)
        self.widget.show()
        self.way.setStartValue(self.effect.opacity())
        self.way.setEndValue(1.0 if shown else 0.0)
        self.way.start()

    def settle(self):
        self.effect.setOpacity(1 if self.shown else 0)
        self.effect.setEnabled(False)
        self.widget.setVisible(self.shown)


class Handle(QFrame):
    """A part to drag the panel by. Pulling a sidebar away restores its compact size."""

    def __init__(self, panel, parent, name):
        super().__init__(parent, objectName=name)
        self.panel = panel
        self.setCursor(Qt.OpenHandCursor)
        self.origin = None

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.origin = event.globalPosition().toPoint()
            self.offset = self.origin - self.panel.pos()
            self.setCursor(Qt.ClosedHandCursor)

    def mouseMoveEvent(self, event):
        if self.origin is None or not event.buttons() & Qt.LeftButton:
            return
        pos = event.globalPosition().toPoint()
        if (pos - self.origin).manhattanLength() < QApplication.startDragDistance():
            return
        if self.panel.mode != "float":
            self.panel.place("float")
        screen = QApplication.screenAt(pos) or self.panel.screen()
        rect = QRect(pos - self.offset, self.panel.size())
        self.panel.move(bounded(rect, screen.availableGeometry()).topLeft())

    def mouseReleaseEvent(self, event):
        self.origin = None
        self.setCursor(Qt.OpenHandCursor)
        self.panel.remember()


class Panel(QWidget):
    def __init__(self, store):
        super().__init__(None, Qt.Tool | Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAttribute(Qt.WA_MacAlwaysShowToolWindow)
        self.setWindowTitle("Outline")
        self.setMinimumSize(332, 260)
        self.store = store
        self.prefs = store.data.setdefault("desktop", {})
        self.mode = self.prefs.get("layout", "float")
        self.summary = ""
        loaded = [QFontDatabase.addApplicationFont(str(path)) for path in FONT_FILES]
        self.font_family = next(iter(QFontDatabase.applicationFontFamilies(loaded[0])), None)
        self.frame = QFrame(self, objectName="panel")
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.addWidget(self.frame)
        self.body = QVBoxLayout(self.frame)
        self.body.setContentsMargins(1, 1, 1, 1)   # inside the panel's edge
        self.body.setSpacing(0)
        self.top = Handle(self, self.frame, "top")   # the controls' own room, over the text
        self.top.setToolTip("Drag to move or detach")
        self.body.addWidget(self.top)
        # Over the text, and only while the pointer is on the panel: the rest of the time the text has the window.
        self.near = False
        self.still = None   # where the pointer was when the text was scrolled: nothing covers it until it moves
        self.chrome = Handle(self, self.frame, "chrome")
        self.chrome.setToolTip("Drag to move or detach")
        head = row(self.chrome)
        head.setContentsMargins(5, 3, 5, 3)
        head.setSpacing(2)
        head.addWidget(QLabel("⠿", objectName="grab"))
        self.head = head
        self.modes = {}
        for key, text in LAYOUTS.items():
            b = button("", lambda checked, k=key: self.place(k), "tool", text)
            b.setCheckable(True)
            self.modes[key] = b
            head.addWidget(b)
        self.options = button("•••", self.options_menu, "tool", "Settings and practice options")
        head.addWidget(self.options)
        self.close_button = button("×", self.close, "close", "Hide in tray")
        head.addWidget(self.close_button)
        self.chrome_shown = Appearing(self.chrome)
        self.grip = QSizeGrip(self)
        self.grip.setFixedSize(14, 14)
        self.grip.setToolTip("Drag to resize")
        self.tray = QSystemTrayIcon(self)
        icon = logo("#000000" if sys.platform == "darwin" else "#54cea2")
        icon.setIsMask(sys.platform == "darwin")
        self.tray.setIcon(icon)
        self.tray.setToolTip("Outline")
        self.popup = QMenu(self)
        self.popup.setMinimumWidth(262)
        self.tray.activated.connect(self.tray_click)
        if sys.platform.startswith("linux"):
            # StatusNotifier hosts may support only an exported context menu.
            self.popup.aboutToShow.connect(self.fill_tray)
            self.tray.setContextMenu(self.popup)
        self.tray.show()
        self.passthrough = False
        self.poll = QTimer(self, interval=32)
        self.poll.timeout.connect(self.update_input)
        self.restore_style()
        self.save_geometry = QTimer(self, interval=350, singleShot=True)
        self.save_geometry.timeout.connect(self.remember)
        self.settled = QTimer(self, interval=0, singleShot=True)   # between two windows, none has the focus
        self.settled.timeout.connect(self.focus_moved)
        QApplication.instance().focusWindowChanged.connect(self.focus_moving)
        QApplication.instance().screenRemoved.connect(self.fit_screen)
        for screen in QApplication.screens():
            self.watch_screen(screen)
        QApplication.instance().screenAdded.connect(self.watch_screen)

    def focus_moving(self):
        self.settled.start()

    def focus_moved(self):
        self.fade()
        asking = QApplication.activeModalWidget()
        if (isinstance(asking, QDialog) and asking.parentWidget() is self and self.isVisible()
                and not asking.testAttribute(Qt.WA_DontShowOnScreen)):   # the system's own file chooser
            keep_above(asking, self)

    def watch_screen(self, screen):
        screen.availableGeometryChanged.connect(self.fit_screen)

    def fit_screen(self):
        self.place(self.mode)

    def place(self, mode, screen=None):
        screen = screen or self.screen()
        if self.mode == "float" and self.isVisible():
            self.remember()
        self.mode = self.prefs["layout"] = mode
        for key, b in self.modes.items():
            b.setChecked(mode == key)
        self.grip.setVisible(mode == "float")
        saved = self.prefs.get("floating")
        rect = QRect(*saved) if saved else None
        if rect and not self.isVisible() and mode == "float":
            screen = QApplication.screenAt(rect.center()) or screen
        area = screen.availableGeometry()
        target = placement(mode, area, rect)
        self.setGeometry(bounded(target, area))
        self.prefs["screen"] = screen.name()
        self.store.save()

    def remember(self):
        if self.mode == "float" and self.isVisible():
            rect = self.geometry()
            self.prefs["floating"] = list(rect.getRect())
            self.prefs["screen"] = self.screen().name()
            self.store.save()

    def resizeEvent(self, event):
        self.grip.move(self.width() - 15, self.height() - 15)
        self.place_controls()
        self.save_geometry.start()

    def reveal_panel(self):
        if not self.isVisible():
            screen = next((s for s in QApplication.screens() if s.name() == self.prefs.get("screen")), None)
            self.place(self.mode, screen)
        self.show()
        self.raise_()
        self.activateWindow()

    def update_input(self):
        self.set_passthrough(self.prefs.get("through", True) and held())
        near = self.pointed()
        if near != self.near:
            self.near = near
            self.came() if near else self.went()
        elif near:
            self.place_controls()

    def pointed(self):
        """Whether the pointer is on the panel. Asked rather than told: macOS says nothing while another app is in front."""
        if self.passthrough:
            return False
        if QApplication.activePopupWidget():
            return self.near
        at, focus = QCursor.pos(), QApplication.focusWidget()
        if self.still and (at - self.still).manhattanLength() < 4:
            return False
        self.still = None
        return self.geometry().contains(at) or bool(focus and self.on_controls(focus))

    def came(self):
        self.show_controls()

    went = came

    def on_controls(self, widget):
        return self.chrome.isAncestorOf(widget)

    def scrolled(self):
        self.still = QCursor.pos()

    def show_controls(self):
        self.chrome_shown.show(self.near)
        self.chrome.raise_()
        self.place_controls()

    def place_controls(self):
        size = self.chrome.sizeHint()
        self.top.setFixedHeight(size.height() + 6)
        self.chrome.setGeometry(self.frame.width() - size.width() - 6, 4, size.width(), size.height())

    def focusNextPrevChild(self, forward):
        if not self.near:   # so Tab reaches them
            self.near, self.still = True, None
            self.show_controls()
        return super().focusNextPrevChild(forward)

    def set_passthrough(self, enabled):
        if self.passthrough != enabled and self.windowHandle():
            mouse_passthrough(self, enabled)
            self.passthrough = enabled

    def fade(self):
        # Not isActiveWindow(): on macOS and Windows that is always true for a tool window.
        faded = self.prefs.get("fade", True) and QApplication.activeWindow() is None
        self.setWindowOpacity(0.48 if faded else 1.0)

    def showEvent(self, event):
        self.fade()
        window_shadow(self, not self.prefs.get("clear"))
        over_full_screen(self)
        self.poll.start()
        self.update_input()

    def hideEvent(self, event):
        self.poll.stop()
        self.set_passthrough(False)

    def closeEvent(self, event):
        self.remember()
        if not self.tray.isSystemTrayAvailable():
            QTimer.singleShot(0, QApplication.quit)

    def tray_click(self, reason):
        if reason not in (QSystemTrayIcon.Trigger, QSystemTrayIcon.Context):
            return
        if reason == QSystemTrayIcon.Context and self.tray.contextMenu():
            return
        if self.popup.isVisible():
            self.popup.hide()
            return
        anchor = self.tray.geometry()
        pos = anchor.center() if anchor.isValid() else QCursor.pos()
        area = (QApplication.screenAt(pos) or self.screen()).availableGeometry()
        self.fill_tray()
        size = self.popup.sizeHint()
        y = anchor.bottom() + 1 if anchor.isValid() else pos.y()
        if y + size.height() > area.bottom():
            y = (anchor.top() if anchor.isValid() else pos.y()) - size.height()
        rect = QRect(QPoint(pos.x() - size.width() // 2, y), size)
        self.popup.popup(bounded(rect, area).topLeft())

    def show_at(self, mode):
        screen = QApplication.screenAt(QCursor.pos()) or self.screen()
        self.place(mode, screen)
        self.reveal_panel()

    def fill_tray(self):
        menu = self.popup
        menu.clear()
        for old in menu.findChildren(QMenu, options=Qt.FindDirectChildrenOnly):
            old.deleteLater()
        summary = QWidgetAction(menu)
        label = QLabel("Outline\n" + self.summary, objectName="summary")
        label.setTextFormat(Qt.PlainText)
        label.setFixedWidth(260)
        label.setWordWrap(True)
        summary.setDefaultWidget(label)
        menu.addAction(summary)
        menu.addAction("Hide panel" if self.isVisible() else "Show panel",
                       self.close if self.isVisible() else self.reveal_panel)
        menu.addSeparator()
        for key, text in LAYOUTS.items():
            menu.addAction(layout_icon(key, self.ink), text, lambda checked=False, k=key: self.show_at(k))
        menu.addSeparator()
        self.add_preferences(menu)
        menu.addSeparator()
        menu.addAction("Quit Outline", QApplication.quit)

    def options_menu(self):
        menu = QMenu(self)
        self.add_tools(menu)
        menu.addSeparator()
        self.add_preferences(menu)
        menu.addSeparator()
        menu.addAction("Quit Outline", QApplication.quit)
        menu.exec(self.options.mapToGlobal(self.options.rect().bottomRight()))
        menu.deleteLater()

    @property
    def dark(self):
        return self.store.data.get("theme_preference", "light") == "dark"

    @property
    def theme(self):
        """The chosen theme, or its partner when dark mode calls for that."""
        key = self.prefs.get("theme") or self.prefs.get("dark_theme" if self.dark else "light_theme")
        if key not in THEMES:
            key = DEFAULT
        return PAIRS[key] if key in PAIRS and THEMES[key].dark != self.dark else key

    def set_theme(self, key):
        """Change the theme and leave dark mode as it is: a theme made for the other mode shows its version for this one."""
        self.prefs["theme"] = key
        self.set_dark(self.dark)

    @property
    def font_choice(self):
        key = self.prefs.get("font")
        return key if key in FONTS else "space-grotesk"

    def submenu(self, menu, title):
        sub = QMenu(title, menu)
        menu.addMenu(sub)
        return sub

    def choices(self, menu, items, current, choose):
        group = QActionGroup(menu)
        for key, text in items:
            action = menu.addAction(text)
            action.setCheckable(True)
            action.setChecked(key == current)
            action.triggered.connect(lambda checked, k=key: choose(k))
            group.addAction(action)

    def add_preferences(self, menu):
        dark = menu.addAction("Dark mode")
        dark.setCheckable(True)
        dark.setChecked(self.dark)
        dark.toggled.connect(self.set_dark)

        themes = self.submenu(menu, "Theme")
        # Of a light and dark pair, only the one for this mode: choosing the other would come to the same.
        offered = {k: t for k, t in THEMES.items() if k not in PAIRS or t.dark == self.dark}
        for name in dict.fromkeys(t.group for t in THEMES.values()):
            self.choices(self.submenu(themes, name),
                         [(k, t.name) for k, t in offered.items() if t.group == name], self.theme, self.set_theme)
        self.choices(self.submenu(menu, "Font"), FONTS.items(), self.font_choice,
                     lambda key: self.preference("font", key))

        for key, text, default in (("clear", "No background", False),
                                   ("fade", "Fade when unfocused", True),
                                   ("through", f"Hold {MODIFIER} to click through", True)):
            action = menu.addAction(text)
            action.setCheckable(True)
            action.setChecked(self.prefs.get(key, default))
            action.toggled.connect(lambda value, k=key: self.preference(k, value))

    def preference(self, key, value):
        self.prefs[key] = value
        self.store.save()
        self.restore_style()
        self.fade()
        self.update_input()

    def restore_style(self):
        theme = self.colours = look(self.theme, self.dark)
        self.accent, self.ink = theme.accent, theme.ink
        self.setWindowIcon(logo(self.accent))
        for key, b in self.modes.items():
            b.setIcon(layout_icon(key, self.ink))

        muted, line, hover = theme.muted, theme.line, theme.hover
        warning = readable("#ff9d94" if self.dark else "#b3261e", (theme.chrome, theme.chrome_hover), self.dark)
        font = f"font-family: '{self.font_family}';" if self.font_choice != "system" and self.font_family else ""
        clear = self.prefs.get("clear")
        # Fully clear pixels in a Windows layered window also pass mouse hits through.
        empty = "rgba(0, 0, 0, 1)" if sys.platform == "win32" else "transparent"
        self.setStyleSheet(f"""
            QWidget {{ color: {self.ink}; {font} font-size: 14px; background: transparent; }}
            QDialog, QComboBox QAbstractItemView {{ background: {theme.raised}; }}
            QDialog QPushButton {{ background: {hover}; min-width: 54px; }}
            QDialog QPushButton:default {{ border: 1px solid {self.accent}; }}
            QFrame#panel {{ background: {empty if clear else theme.rail};
                border: 1px solid {'transparent' if clear else line}; border-radius: 14px; }}
            QFrame#chrome {{ background: {theme.raised}; border: 1px solid {line}; border-radius: 9px; }}
            QFrame#top {{ background: {theme.paper}; border-top-left-radius: 13px; border-top-right-radius: 13px; }}
            QFrame#paper {{ background: {theme.paper}; }}
            QFrame#beside {{ background: {theme.raised}; border: 1px solid {self.accent}; border-radius: 10px; }}
            #beside QPushButton {{ font-size: 12px; padding: 4px 6px; }}
            #beside #primary {{ padding: 4px 10px; }}
            QFrame#strip, QFrame#bar {{ background: {theme.desk}; border-top: 1px solid {line}; }}
            QFrame[last="true"] {{ border-bottom-left-radius: 13px; border-bottom-right-radius: 13px; }}
            QFrame#preview {{ background: {theme.raised}; border: 1px solid {line}; border-radius: 12px; }}
            #meta {{ color: {self.accent}; font-size: 11px; font-weight: 700; letter-spacing: 1px; }}
            #module {{ color: {muted}; font-size: 12px; }}
            #view {{ color: {self.accent}; font-size: 12px; padding: 2px 5px; }}
            #view[bad="true"] {{ color: {warning}; }}
            #title {{ font-size: 19px; font-weight: 650; }}
            #strip #title {{ font-size: 13px; }}
            #strip #meta, #strip #module {{ font-size: 11px; }}
            #strip #view {{ padding: 0 2px; }}
            QPushButton {{ border: none; border-radius: 6px; padding: 6px 8px; font-size: 13px; }}
            QPushButton:hover, QPushButton:checked, QMenu::item:selected {{ background: {hover}; }}
            #text {{ color: {muted}; }}
            #text:hover {{ color: {self.ink}; }}
            #tool:hover, #tool:checked, #close:hover, #view:hover {{ background: {theme.chrome_hover}; }}
            QPushButton:focus {{ border: 1px solid {self.accent}; }}
            #tool, #close {{ min-width: 26px; max-width: 26px; height: 26px; padding: 0; }}
            #close {{ font-size: 21px; }}
            #tools QPushButton, #bar QPushButton {{ font-size: 12px; padding: 4px 6px; }}
            #tools #primary, #bar #primary {{ padding: 4px 9px; }}
            #bar #line {{ background: {theme.field}; border: 1px solid {line}; border-radius: 6px; color: {muted};
                font-size: 13px; text-align: left; }}
            #bar #line:hover {{ border-color: {self.accent}; }}
            #grab {{ color: {muted}; font-size: 13px; padding: 0 4px; }}
            #primary {{ background: {self.accent}; color: {theme.paper}; font-weight: 650; padding: 8px 15px; }}
            #primary:hover {{ background: {theme.press}; color: {theme.press_ink}; }}
            #primary:focus {{ border: 1px solid {self.ink}; }}
            #secondary {{ background: {hover}; padding: 7px; }}
            #secondary:hover {{ border: 1px solid {self.accent}; }}
            QLineEdit, QPlainTextEdit {{ border: 1px solid {line}; border-radius: 8px;
                padding: 6px; background: {theme.field}; }}
            QLineEdit:focus, QPlainTextEdit:focus {{ border-color: {self.accent}; }}
            QTextBrowser, QTreeWidget, QListWidget {{ border: none; }}
            QTreeWidget {{ font-size: 13px; padding: 0 5px 9px 13px; }}
            #lines {{ font-size: 14px; padding: 0 2px 4px 0; selection-background-color: transparent; }}
            QProgressBar {{ background: {line}; border: none; border-radius: 2px; }}
            QProgressBar::chunk {{ background: {self.accent}; border-radius: 2px; }}
            QMenu {{ background: {theme.raised}; border: 1px solid {line}; padding: 5px; }}
            QMenu::item {{ padding: 6px 24px; border-radius: 4px; }}
            QMenu::separator {{ height: 1px; background: {line}; margin: 4px 6px; }}
            #summary {{ background: {theme.chrome}; padding: 9px; color: {self.accent}; font-weight: bold; }}
            QScrollBar:vertical {{ width: 6px; }}
            QScrollBar::handle:vertical {{ background: {line}; min-height: 18px; border-radius: 3px; }}
            QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{ height: 0; }}
        """ + (f"""
            QFrame#strip, QFrame#paper, QFrame#top {{ background: transparent; border-color: transparent; }}
            #strip #title {{ background: {theme.chrome}; }}
            #strip #meta, #strip #module, #strip #view, #box #text {{ background: {theme.paper}; border-radius: 0; padding: 0; }}
            #strip #view:hover, #box #text:hover {{ background: {hover}; }}
        """ if clear else ""))
        if self.isVisible():   # otherwise once there is a window to change
            window_shadow(self, not clear)
