"""Desktop integration that Qt's portable window flags don't cover."""

import ctypes as c
from functools import lru_cache
import sys

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QApplication


@lru_cache
def objc():
    lib = c.CDLL("/usr/lib/libobjc.A.dylib")
    lib.objc_getClass.restype = lib.sel_registerName.restype = c.c_void_p
    return lib


def send(target, selector, result=c.c_void_p, *args):
    # objc_msgSend must be called with the exact method signature, including on arm64.
    signature = c.CFUNCTYPE(result, c.c_void_p, c.c_void_p, *map(type, args))
    return signature(("objc_msgSend", objc()))(target, objc().sel_registerName(selector), *args)


def hide_dock_icon():
    if sys.platform == "darwin":
        app = send(objc().objc_getClass(b"NSApplication"), b"sharedApplication")
        send(app, b"setActivationPolicy:", c.c_bool, c.c_long(1))  # accessory


def held():
    # Sample only the modifier, even while another app has keyboard focus.
    if sys.platform == "win32":
        return bool(c.windll.user32.GetAsyncKeyState(0x11) & 0x8000)
    # Qt maps Command to ControlModifier on macOS.
    return bool(QApplication.queryKeyboardModifiers() & Qt.ControlModifier)


def window_shadow(widget, enabled):
    """macOS shades whatever a see-through window shows, down to single letters, and keeps that shadow as they move."""
    if QApplication.platformName() == "cocoa":
        window = send(int(widget.winId()), b"window")
        send(window, b"setHasShadow:", None, c.c_bool(enabled))


def over_full_screen(widget):
    """macOS gives a full-screen app a space of its own, which other windows stay out of unless they ask to join."""
    if QApplication.platformName() == "cocoa":
        window = send(int(widget.winId()), b"window")
        send(window, b"setCollectionBehavior:", None, c.c_ulong(1 | 1 << 8))   # every space, beside a full-screen window


def keep_above(dialog, panel):
    """A click on the panel would bring it in front of its own question, which then can't be answered."""
    if QApplication.platformName() == "cocoa":
        window, under = (send(int(w.winId()), b"window") for w in (dialog, panel))
        send(window, b"setLevel:", None, c.c_long(send(under, b"level", c.c_long) + 1))
        over_full_screen(dialog)


def mouse_passthrough(widget, enabled):
    """Change native hit testing only. Qt's transparent-input flag also drops key events."""
    platform = QApplication.platformName()
    if platform == "cocoa":
        window = send(int(widget.winId()), b"window")
        send(window, b"setIgnoresMouseEvents:", None, c.c_bool(enabled))
    elif platform == "windows":
        # WA_TranslucentBackground already gives this frameless window WS_EX_LAYERED.
        user = c.windll.user32
        hwnd = c.c_void_p(int(widget.winId()))
        exstyle, transparent = -20, 0x20
        flags = user.GetWindowLongW(hwnd, exstyle)
        user.SetWindowLongW(hwnd, exstyle, flags | transparent if enabled else flags & ~transparent)
    elif platform == "xcb":
        # ShapeInput: an empty region passes all mouse events to the next window.
        display = c.c_void_p(QApplication.instance().nativeInterface().display())
        xid = c.c_ulong(int(widget.winId()))
        ext = c.CDLL("libXext.so.6")
        if enabled:
            ext.XShapeCombineRectangles(display, xid, 2, 0, 0, None, 0, 0, 0)
        else:
            ext.XShapeCombineMask(display, xid, 2, 0, 0, c.c_ulong(0), 0)
        c.CDLL("libX11.so.6").XFlush(display)
    else:
        widget.windowHandle().setFlag(Qt.WindowTransparentForInput, enabled)
