import importlib.util
import json
import os
from argparse import Namespace
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as gf


@unittest.skipUnless(importlib.util.find_spec("PySide6"), "optional desktop dependencies not installed")
class DesktopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from PySide6.QtWidgets import QApplication
        with patch.dict(os.environ, {"QT_QPA_PLATFORM": "offscreen"}):
            cls.app = QApplication.instance() or QApplication([])
        cls.app.setQuitOnLastWindowClosed(False)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, GROUNDFLOOR_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        # The curriculum around this folder belongs to test_library. These tests open the example.
        near = patch.object(gf, "library", return_value=[])
        near.start()
        self.addCleanup(near.stop)
        self.examples = Path(__file__).resolve().parents[1] / "examples"

    def panel(self, manifest=True, theme=None):
        from desktop import Practice
        args = Namespace(minutes=15, theme=theme, coding=None, module=None, project=None,
                         one=False, quick=False, review=False,
                         manifest=str(self.examples / "services.exercises.json") if manifest else None)
        panel = Practice(gf.Store(), args)
        panel.reveal_panel()
        panel.load(str(self.examples / "services.md"))
        self.app.processEvents()
        self.addCleanup(self.dispose, panel)
        return panel

    def hover(self, panel, on=True):
        """The pointer comes over the panel, or leaves it, and stays there."""
        from PySide6.QtCore import QPoint
        from PySide6.QtTest import QTest
        spot = panel.mapToGlobal(QPoint(60, 60)) if on else QPoint(-9000, -9000)
        self.pointer = getattr(self, "pointer", None) or patch("desktop_window.QCursor.pos").start()
        self.addCleanup(patch.stopall)
        self.pointer.return_value = spot
        panel.update_input()
        QTest.qWait(200)   # the fade

    def dispose(self, panel):
        panel.hide()
        panel.tray.hide()
        panel.deleteLater()
        self.app.processEvents()

    def test_default_light_and_saved_theme_across_launches(self):
        panel = self.panel()
        self.assertFalse(panel.dark)
        self.assertNotIn("theme_preference", panel.store.data)
        panel.fill_tray()
        toggle = next(a for a in panel.popup.actions() if a.text() == "Dark mode")
        self.assertFalse(toggle.isChecked())
        panel.answer.setPlainText("in progress")
        toggle.trigger()
        self.assertTrue(panel.dark)
        self.assertEqual(panel.answer.toPlainText(), "in progress")
        self.assertEqual(gf.Store().data["theme_preference"], "dark")
        panel.hide()
        second = self.panel()
        self.assertTrue(second.dark)
        second.set_dark(False)
        second.hide()
        self.assertEqual(gf.Store().data["theme_preference"], "light")
        self.assertFalse(self.panel().dark)

    def test_launch_theme_does_not_override_later_choice_on_volume_load(self):
        panel = self.panel(theme="dark")
        self.assertTrue(panel.dark)
        panel.set_dark(False)
        panel.load(str(self.examples / "services.md"))
        self.assertEqual(gf.Store().data["theme_preference"], "light")

    def test_dark_mode_follows_the_chosen_theme(self):
        from desktop_themes import PAIRS, THEMES, look
        panel = self.panel()
        self.assertEqual(panel.theme, "green")
        panel.answer.setPlainText("in progress")
        for dark in (True, False):
            panel.set_dark(dark)
            for key, theme in THEMES.items():
                panel.set_theme(key)
                self.assertEqual(panel.dark, dark, key)   # changing the theme leaves the mode alone
                self.assertEqual(panel.theme, PAIRS[key] if key in PAIRS and theme.dark != dark else key)
                self.assertIn(look(key, dark).paper, panel.styleSheet())
                self.assertNotEqual(look(key, dark).paper, look(key, not dark).paper)
        self.assertEqual(panel.answer.toPlainText(), "in progress")
        panel.set_theme("lime-dark")
        self.assertEqual((panel.theme, panel.dark), ("lime", False))
        panel.set_dark(True)
        self.assertEqual(panel.theme, "lime-dark")
        panel.set_theme("sepia")
        panel.hide()
        second = self.panel()
        self.assertEqual((second.theme, second.dark), ("sepia", True))
        second.prefs["theme"] = "removed-theme"
        self.assertEqual(second.theme, "green-dark")

    def test_theme_picked_in_the_previous_version_is_kept(self):
        panel = self.panel()
        panel.prefs["light_theme"] = "sage"
        self.assertEqual(panel.theme, "sage")

    def test_theme_text_is_readable_in_both_modes(self):
        from desktop_themes import THEMES, contrast, look, variant
        planes = ("chrome", "rail", "desk", "paper", "raised", "field", "hover", "rail_hover", "chrome_hover")
        for key in THEMES:
            for dark in (False, True):
                self.assertEqual(variant(key, dark).dark, dark)
                t = look(key, dark)
                pairs = [(text, plane, 4.5) for text in ("ink", "muted", "accent") for plane in planes]
                for text, on, least in (*pairs, ("press_ink", "press", 4)):  # bold button text
                    with self.subTest(theme=key, dark=dark, text=text, on=on):
                        self.assertGreaterEqual(contrast(getattr(t, text), getattr(t, on)), least)

    def test_every_theme_sets_its_areas_apart_with_the_reading_lightest(self):
        from desktop_themes import THEMES, look, oklab
        for key in THEMES:
            for dark in (False, True):
                t = look(key, dark)
                steps = [oklab(getattr(t, name))[0] for name in ("paper", "desk", "rail", "chrome")]
                for front, behind in zip(steps, steps[1:]):
                    with self.subTest(theme=key, dark=dark):
                        self.assertGreater(front - behind, .02)
        grey = look("greyscale", False)
        self.assertTrue(all(len({c[1:3], c[3:5], c[5:]}) == 1 for c in (grey.rail, grey.chrome)))

    def test_text_strip_and_map_are_drawn_in_their_own_colours(self):
        from PySide6.QtCore import QPoint
        panel = self.panel()
        panel.show_map(True)

        def at(widget, x, y):
            image = panel.grab().toImage()
            return image.pixelColor(widget.mapTo(panel, QPoint(x, y)) * image.devicePixelRatio()).name()

        for key in ("green", "triple-m"):
            panel.set_theme(key)
            self.app.processEvents()
            look = panel.colours
            self.assertEqual(at(panel.strip, 4, panel.strip.height() - 4), look.desk)
            self.assertEqual(at(panel.reading, 4, panel.reading.height() - 3), look.paper)
            self.assertEqual(at(panel.map, 3, 20), look.rail)
        panel.show_map(False)
        self.app.processEvents()
        corner = panel.grab().toImage()
        self.assertEqual(corner.pixelColor(0, corner.height() - 1).alpha(), 0)   # still round

    def test_only_the_text_shows_until_the_pointer_is_over_the_panel(self):
        panel = self.panel()
        inputs = (panel.answer, panel.command, panel.composer, panel.line, panel.next_button, panel.chrome)
        self.assertFalse(any(w.isVisible() for w in inputs))
        self.assertGreater(panel.reading.height(), panel.height() * .8)
        room = panel.reading.geometry()
        self.hover(panel)
        self.assertTrue(panel.line.isVisible() and panel.next_button.isVisible() and panel.chrome.isVisible())
        self.assertFalse(panel.answer.isVisible())
        self.assertEqual(panel.reading.geometry(), room)   # laid over the strip: the text doesn't move
        self.assertGreaterEqual(panel.bar.geometry().top(), room.bottom())
        self.hover(panel, False)
        self.assertFalse(any(w.isVisible() for w in inputs))

    def test_the_line_opens_into_the_box_and_closes_when_left_empty(self):
        panel = self.panel()
        self.hover(panel)
        panel.line.click()
        self.assertTrue(panel.answer.isVisible())
        self.assertFalse(panel.bar_shown.shown)
        self.hover(panel, False)
        self.assertFalse(panel.answer.isVisible())
        self.hover(panel)
        panel.line.click()
        panel.answer.setPlainText("half a\nthought")
        self.hover(panel, False)
        self.assertTrue(panel.answer.isVisible())   # there is something in it
        panel.write(False)
        self.assertEqual((panel.line.text(), panel.answer.toPlainText()), ("thought", "half a\nthought"))

    def test_typing_over_the_text_starts_an_answer(self):
        from PySide6.QtCore import Qt
        from PySide6.QtTest import QTest
        panel = self.panel()
        with patch("desktop.QApplication.activeWindow", return_value=panel):
            QTest.keyClick(panel, Qt.Key_A)
        self.assertTrue(panel.answer.isVisible())
        self.assertEqual(panel.answer.toPlainText(), "a")

    def test_the_full_module_at_once(self):
        panel = self.panel()
        task = panel.task.activity
        panel.set_whole(True)
        self.app.processEvents()
        module = panel.engine.module(task.module)
        text = panel.reading.toPlainText()
        for a in module.activities:
            self.assertIn(a.unit, text)
        self.assertEqual(len(panel.marks), len({a.unit for a in module.activities}))
        self.assertEqual(panel.title.toolTip(), panel.outlined.heading)
        panel.write()
        panel.composer.setPlainText("Seen in the lab.")
        panel.add_entry()
        self.assertIn("Seen in the lab.", panel.reading.toPlainText())
        panel.set_whole(False)
        self.assertFalse(panel.outlined)
        self.assertEqual(panel.task.activity.unit, task.unit)
        panel.set_whole(True)
        self.assertIn("Seen in the lab.", panel.reading.toPlainText())
        panel.hide()
        self.assertTrue(self.panel().outlined)   # kept across launches

    def test_reading_on_moves_the_section_notes_go_to(self):
        panel, path, edit = self.follow("# Practice\n## M1 — One\n" + "".join(
            f"### Part {n}\n" + "Words to read here.\n\n" * 12 for n in range(1, 5)))
        panel.set_whole(True)
        self.app.processEvents()
        bar = panel.reading.verticalScrollBar()
        self.assertEqual(panel.outlined.heading, "Part 1")
        panel.next_button.click()
        self.assertEqual(panel.outlined.heading, "Part 2")
        self.assertAlmostEqual(bar.value(), panel.mark_top(panel.marks[1]), delta=2)
        bar.setValue(bar.maximum())
        self.assertEqual(panel.outlined.heading, "Part 4")
        bar.setValue(0)
        self.assertEqual(panel.outlined.heading, "Part 1")

    def press(self, panel, part):
        from PySide6.QtCore import QPoint, Qt
        from PySide6.QtTest import QTest
        QTest.mouseClick(panel.reading.viewport(), Qt.LeftButton, pos=panel.reading.part_rect(part.at).topLeft() + QPoint(24, 9))

    def test_the_controls_and_the_footer_have_room_of_their_own(self):
        panel = self.panel()
        for size in ((332, 260), (540, 430)):
            panel.resize(*size)
            self.hover(panel)
            top = lambda w: w.mapTo(panel, w.rect().topLeft()).y()
            self.assertLessEqual(top(panel.chrome) + panel.chrome.height(), top(panel.reading))
            self.assertEqual(panel.bar.geometry(), panel.strip.geometry())   # nothing of the footer shows beside it
            self.assertLessEqual(top(panel.reading) + panel.reading.height(), top(panel.bar))

    def test_a_note_goes_on_the_paragraph_clicked_and_shows_under_it(self):
        panel = self.panel()
        panel.set_whole(True)
        parts = list(panel.reading.parts.values())
        words = [p.words for p in parts]
        self.assertEqual(words[0], "")   # the section's heading
        self.assertIn("The program prints the current time every five seconds.", words)
        item = parts[words.index("The service restarts after an unexpected process failure.")]
        self.press(panel, item)
        self.assertTrue(panel.beside.isVisible())
        self.assertIn("restarts after", panel.beside.about.text())
        panel.beside.composer.setPlainText("Try [this](https://example.org/r) first")
        panel.beside.add_button.click()
        self.assertFalse(panel.beside.isVisible())
        note = panel.store.data["volumes"][panel.engine.vol.title]["annotations"][-1]
        self.assertEqual((note["exact"], note["selected"]), (item.words, True))
        text = panel.reading.toPlainText()
        self.assertLess(text.index(item.words), text.index("Try this first"))
        self.assertLess(text.index("Try this first"), text.index("Write down what you did"))
        self.assertEqual([p.words for p in panel.reading.parts.values()], words)   # the note isn't taken for the gauntlet's text
        self.press(panel, parts[0])   # on the heading: the section's
        panel.beside.composer.setPlainText("About all of it")
        panel.beside.keep()
        self.assertFalse(panel.store.data["volumes"][panel.engine.vol.title]["annotations"][-1]["selected"])

    def test_a_note_on_a_practice_prompt_stays_under_it(self):
        from PySide6.QtWidgets import QMessageBox
        panel = self.panel()
        part = next(iter(panel.reading.parts.values()))
        self.press(panel, part)
        panel.beside.composer.setPlainText("It starts it again")
        panel.beside.keep()
        self.assertIn("It starts it again", panel.reading.toPlainText())
        self.assertEqual(len(panel.reading.parts), 1)
        with patch("desktop_outline.QMessageBox.question", return_value=QMessageBox.Yes):
            key = panel.store.data["volumes"][panel.engine.vol.title]["annotations"][-1]["id"]
            panel.note_link("delete", key)
            panel.draw_again()
        self.assertNotIn("It starts it again", panel.reading.toPlainText())

    def test_the_flyout_keeps_what_is_half_written_and_typing_goes_to_it(self):
        from PySide6.QtCore import Qt
        from PySide6.QtTest import QTest
        panel = self.panel()
        self.hover(panel)
        part = next(iter(panel.reading.parts.values()))
        self.press(panel, part)
        QTest.keyClick(panel, Qt.Key_A)
        self.assertEqual(panel.beside.composer.toPlainText(), "a")
        self.assertFalse(panel.writing)
        self.hover(panel, False)
        self.assertTrue(panel.beside.isVisible())   # there is something in it
        panel.escape()
        self.assertFalse(panel.beside.isVisible())
        self.press(panel, part)
        self.assertEqual(panel.beside.composer.toPlainText(), "a")
        panel.beside.composer.clear()
        self.hover(panel, False)
        self.assertFalse(panel.beside.isVisible())

    def test_the_map_is_read_in_while_the_library_is_open(self):
        with patch.object(gf, "library", return_value=[(str(self.examples / "services.md"), "")]):
            panel = self.panel()
            panel.show_library()
            panel.scan()
            panel.finish_scan()
            self.assertEqual([v.title for v in panel.volumes()], [panel.engine.vol.title])
            self.assertEqual(panel.shelf, "library")

    def test_a_link_dropped_on_a_paragraph_is_on_that_paragraph(self):
        from PySide6.QtCore import QMimeData, QUrl
        panel = self.panel()
        panel.set_whole(True)
        part = list(panel.reading.parts.values())[1]
        mime = QMimeData()
        mime.setUrls([QUrl("https://example.org/a")])
        panel.reading.dropped.emit(mime, part)
        note = panel.store.data["volumes"][panel.engine.vol.title]["annotations"][-1]
        self.assertEqual((note["text"], note["exact"]), ("https://example.org/a", part.words))

    def test_a_paragraph_or_a_line_can_be_added_to_in_an_outline(self):
        panel = self.panel()
        key = panel.library.new("Mine")
        with patch.object(panel, "pick_outline", lambda then, at, but="": then(key)):
            panel.words_out(panel.place_of(panel.here()), "Its own words")
        panel.open_named(key)
        item = panel.lines.topLevelItem(0)
        panel.lines.setCurrentItem(item)
        panel.lines.itemClicked.emit(item, 0)
        panel.beside.composer.setPlainText("https://example.org/b")
        panel.beside.keep()
        from outlines import tree
        first, under = tree(panel.library.get(key))
        self.assertEqual((first["kind"], first["text"], under["under"], under["emb"]["href"]), ("q", "Its own words", first["id"], "https://example.org/b"))

    def test_no_background_keeps_words_and_inputs_readable(self):
        from PySide6.QtCore import QPoint
        panel = self.panel()
        height = panel.reference.sizeHint().height()
        panel.write()
        panel.preference("clear", True)
        self.app.processEvents()
        image = panel.grab().toImage()

        def colour(widget, x, y):
            return image.pixelColor(widget.mapTo(panel, QPoint(x, y)) * image.devicePixelRatio()).name()

        green = panel.colours
        for widget in (panel.title, panel.reference):
            at = widget.mapTo(panel, QPoint(1, 1)) * image.devicePixelRatio()
            self.assertEqual(image.pixelColor(at).alpha(), 255)
            self.assertLessEqual(widget.width(), widget.sizeHint().width())
        self.assertEqual(colour(panel.answer, panel.answer.width() - 12, 8), green.field)
        behind = {image.pixelColor(x, y).name() for x in range(20, 80, 2)
                  for y in range(panel.top.height() + 8, panel.top.height() + 36, 2)
                  if image.pixelColor(x, y).alpha() == 255}
        self.assertIn(green.paper, behind)   # the text itself has a ground, line by line
        self.assertEqual(image.pixelColor(20, panel.top.height() + panel.reading.height() // 2).alpha(), 0)
        self.assertLess(panel.reference.sizeHint().height(), height)
        panel.preference("clear", False)
        self.assertEqual(panel.reference.sizeHint().height(), height)

    def test_no_background_has_no_window_shadow(self):
        # On macOS a see-through window's shadow is the shape of its words, and stays behind when they scroll.
        panel = self.panel()
        with patch("desktop_window.window_shadow") as shadow:
            panel.preference("clear", True)
            shadow.assert_called_with(panel, False)
            shadow.reset_mock()
            panel.hide()
            panel.show()
            shadow.assert_called_with(panel, False)
            panel.preference("clear", False)
            shadow.assert_called_with(panel, True)

    def test_shadow_is_changed_on_the_mac_window(self):
        import desktop_native as native
        panel = self.panel()
        with patch.object(native.QApplication, "platformName", return_value="cocoa"), \
                patch.object(native, "send", return_value=7) as send:
            native.window_shadow(panel, False)
        target, selector, result, value = send.call_args.args
        self.assertEqual((target, selector, result, value.value), (7, b"setHasShadow:", None, False))

    def test_menus_pick_theme_and_font(self):
        panel = self.panel()

        def submenu(menu, title):
            return next(m for m in menu.findChildren(type(menu)) if m.title() == title)

        panel.fill_tray()
        more = submenu(submenu(panel.popup, "Theme"), "More")
        next(a for a in more.actions() if a.text() == "Dusk").trigger()
        self.assertEqual(panel.theme, "dusk")
        self.assertEqual(panel.font_family, "Space Grotesk")
        self.assertIn("Space Grotesk", panel.styleSheet())
        panel.fill_tray()
        self.app.sendPostedEvents(None, 52)  # DeferredDelete: the menu before this one is gone
        self.assertEqual(len([m for m in panel.popup.findChildren(type(panel.popup)) if m.title() == "Font"]), 1)
        fonts = submenu(panel.popup, "Font")
        next(a for a in fonts.actions() if a.text() == "System font").trigger()
        self.assertNotIn("Space Grotesk", panel.styleSheet())
        self.assertEqual(gf.Store().data["desktop"]["font"], "system")

    def test_sidebar_position_and_floating_restore(self):
        from PySide6.QtCore import QRect, Qt
        from desktop_window import placement
        area = QRect(-1920, 35, 1920, 1045)
        self.assertEqual(placement("right", area), QRect(-360, 35, 360, 1045))
        self.assertEqual(placement("left", area), QRect(-1920, 35, 360, 1045))
        self.assertTrue(area.contains(placement("float", area, QRect(30, 50, 370, 600))))
        panel = self.panel()
        self.assertTrue(panel.windowFlags() & Qt.WindowStaysOnTopHint)
        self.assertEqual(panel.windowType(), Qt.Tool)
        panel.show_map(False)
        panel.setGeometry(44, 90, 348, 462)
        panel.modes["left"].click()
        self.assertEqual(panel.height(), panel.screen().availableGeometry().height())
        panel.modes["float"].click()
        self.assertEqual(panel.geometry(), QRect(44, 90, 348, 462))

    def finish_scan(self, panel):
        while panel.scanner.isActive():
            panel.scan_next()

    def row(self, panel, unit):
        from desktop_map import Row
        volume = panel.engine.vol
        module = next(m for m in volume.modules if any(a.unit == unit for a in m.activities))
        return Row(volume.path, volume.title, module.id, unit)

    def test_headings_name_the_gauntlet_and_the_stack(self):
        from desktop_map import short_title
        self.assertEqual(short_title("The Gauntlet X — Your Own Server: Run It, Reach It"), "Gauntlet X — Your Own Server")
        panel = self.panel()
        panel.resize(900, 700)
        self.app.processEvents()
        self.assertIn(short_title(panel.engine.vol.title), panel.module.text())
        self.assertEqual(panel.meta.text(), panel.meta.toolTip())
        name = panel.task.shown.title
        self.assertEqual(panel.title.text(), name)   # the example has no stack
        module = panel.engine.module(panel.task.activity.module)
        module.stack = "C# & .NET · Entity Framework Core · SQL Server · schema design · transactions"
        panel.show_task()
        self.assertEqual(panel.title.text(), module.stack)
        self.assertIn(name, panel.meta.text())
        panel.resize(panel.minimumWidth(), 700)
        self.app.processEvents()
        self.assertTrue(panel.title.text().endswith("…"))   # one line, whole in its tooltip
        self.assertEqual(panel.width(), panel.minimumWidth())
        panel.show_map(False)
        panel.resize(panel.minimumSize())
        self.app.processEvents()
        self.assertGreaterEqual(panel.reading.height(), panel.reading.minimumHeight())
        panel.write()
        self.app.processEvents()
        self.assertLess(panel.submit_button.mapTo(panel, panel.submit_button.rect().bottomLeft()).y(), panel.height())
        panel.show_map(True)
        self.finish_scan(panel)
        panel.view_section(self.row(panel, panel.task.activity.unit))
        self.assertEqual(panel.title.toolTip(), module.stack)

    def test_divider_moves_and_is_remembered(self):
        panel = self.panel()
        self.assertFalse(panel.map.isVisible())   # the text has the window at first
        panel.show_map(True)
        self.app.processEvents()
        above, below = panel.split.sizes()
        self.assertGreater(above, below)
        panel.answer.setPlainText("half a thought")
        panel.split.moveSplitter(panel.split.height() - 100, 1)
        kept = panel.prefs["map_height"]
        self.assertAlmostEqual(kept, 100, delta=20)
        panel.view.click()
        self.assertFalse(panel.map.isVisible())
        self.assertFalse(gf.Store().data["desktop"]["map"])
        panel.view.click()
        self.assertAlmostEqual(panel.split.sizes()[1], kept, delta=2)
        self.assertEqual(panel.answer.toPlainText(), "half a thought")

    def test_map_lists_sections_with_progress_and_opens_them(self):
        from desktop_map import PROGRESS
        panel = self.panel()
        self.finish_scan(panel)
        units = list(dict.fromkeys(a.unit for a in panel.engine.acts))
        rows = {r.data(0, 256).unit: r for r in panel.map.rows() if r.data(0, 256).title == panel.engine.vol.title}
        self.assertEqual([u for u in rows if u], units)
        self.assertEqual([u for u, r in rows.items() if u and r.data(0, PROGRESS)[2]], [panel.task.activity.unit])
        first = panel.task.activity
        done, total, _ = rows[first.unit].data(0, PROGRESS)
        self.assertEqual(done, 0)
        panel.go_to(self.row(panel, units[-1]))
        self.assertEqual(panel.task.activity.unit, units[-1])
        for a in panel.engine.acts:
            if a.unit == units[0]:
                panel.engine.st["items"][a.id] = {"status": "done"}
        panel.answer.setPlainText("keep this")
        panel.go_to(self.row(panel, units[0]))   # finished, so it opens to read again
        self.assertEqual(panel.viewing.unit, units[0])
        panel.back.click()
        self.assertEqual((panel.task.activity.unit, panel.answer.toPlainText()), (units[-1], "keep this"))
        panel.refresh_progress()
        rows = {r.data(0, 256).unit: r for r in panel.map.rows() if r.data(0, 256).title == panel.engine.vol.title}
        self.assertEqual(rows[units[0]].data(0, PROGRESS)[:2], (total, total))

    def test_pointing_at_a_section_shows_it_beside_the_panel(self):
        panel = self.panel()
        self.finish_scan(panel)
        row = self.row(panel, panel.engine.acts[0].unit)
        panel.preview(row)
        self.assertTrue(panel.flyout.isVisible())
        self.assertEqual(panel.flyout.title.text(), row.unit)
        self.assertTrue(panel.flyout.text.toPlainText().strip())
        for part in (row._replace(unit=None), row._replace(unit=None, module=None)):
            panel.preview(part)
            self.assertIn("○", panel.flyout.text.toPlainText())
        panel.hide()
        self.assertFalse(panel.flyout.isVisible())

    def test_notes_are_kept_shown_deleted_and_exported(self):
        from PySide6.QtCore import QUrl
        from PySide6.QtWidgets import QFileDialog, QMessageBox
        panel = self.panel()
        self.finish_scan(panel)
        for m in panel.engine.vol.modules:
            m.address = f"https://example.com/{m.id}.html"
        panel.reading.selectAll()
        panel.note.click()
        self.assertIsNone(panel.quote)   # the page has no such run of words: the note is on the section
        panel.composer.setPlainText("Mine")
        panel.add_button.click()
        self.assertEqual(panel.composer.toPlainText(), "")
        self.assertIn("Mine", panel.reading.toPlainText())
        panel.back.click()
        self.assertTrue(panel.answer.isVisible())
        self.assertFalse(panel.composer.isVisible())
        saved = gf.Store().data["volumes"][panel.engine.vol.title]["annotations"]
        self.assertEqual((saved[0]["text"], saved[0]["unit"]), ("Mine", panel.task.activity.unit))
        panel.show_notes()
        self.assertIn("Mine", panel.reading.toPlainText())
        out = Path(os.environ["GROUNDFLOOR_HOME"]) / "out.json"
        with patch.object(QFileDialog, "getSaveFileName", return_value=(str(out), "")), \
                patch.object(QMessageBox, "information"):
            panel.export_notes()
        rows = json.loads(out.read_text(encoding="utf-8"))["annotations"]
        self.assertEqual([r["text"] for r in rows], ["Mine"])
        with patch.object(QMessageBox, "question", return_value=QMessageBox.Yes):
            panel.follow_link(QUrl("note:delete:" + saved[0]["id"]))
        self.assertNotIn("Mine", panel.reading.toPlainText())

    def test_tray_controls_and_modifier_release(self):
        panel = self.panel()
        panel.fill_tray()
        actions = {a.text(): a for a in panel.popup.actions()}
        actions["No background"].trigger()
        actions["Fade when unfocused"].trigger()
        self.assertTrue(gf.Store().data["desktop"]["clear"])
        self.assertFalse(gf.Store().data["desktop"]["fade"])
        self.assertEqual(panel.grab().toImage().pixelColor(8, 80).alpha(), 0)
        with patch("desktop_window.held") as held, patch("desktop_window.mouse_passthrough") as change:
            held.return_value = True
            panel.update_input()
            panel.update_input()
            change.assert_called_once_with(panel, True)
            held.return_value = False
            panel.update_input()
            change.assert_called_with(panel, False)
            held.return_value = True
            panel.update_input()
            panel.hide()
            change.assert_called_with(panel, False)
        panel.fill_tray()
        next(a for a in panel.popup.actions() if a.text() == "Show panel").trigger()
        self.assertTrue(panel.isVisible())

    def test_resume_attempt_and_feedback(self):
        panel = self.panel()
        self.assertIn("Process or service?", panel.title.text())
        panel.reference.click()
        self.assertNotIn("A supervisor can start", panel.reading.toPlainText())
        panel.back.click()
        panel.answer.setPlainText("It can restart a program.")
        panel.hide()
        second = self.panel()
        self.assertEqual(second.answer.toPlainText(), "It can restart a program.")
        second.submit_button.click()
        self.assertIn("A supervisor can start", second.reading.toPlainText())
        second.hide()
        third = self.panel()
        self.assertTrue(third.answer.isReadOnly())
        third.ratings[2].click()
        self.assertFalse(third.answer.isVisible())
        third.more.click()
        self.assertIn("Predict", third.title.text())   # what the question was the way in to
        self.assertFalse(third.answer.toPlainText())

    def test_manual_checks_gate_practical_completion(self):
        panel = self.panel(manifest=False)
        task = panel.task
        panel.write()
        self.assertTrue(panel.command.isVisible())
        panel.answer.setPlainText("Observed timestamps and restart.")
        panel.submit_button.click()   # Next: goes on, and says nothing is done
        self.assertFalse(panel.engine.done(task.activity.id))
        self.assertEqual(panel.engine.draft(task.shown), "Observed timestamps and restart.")
        self.assertNotEqual(panel.task.activity.id, task.activity.id)
        panel.go_to(self.row(panel, task.activity.unit))
        self.assertEqual(panel.task.activity.id, task.activity.id)
        for i, _ in enumerate(panel.engine.criteria(task.activity), 1):
            panel.command.setText(f"c {i}")
            panel.command.returnPressed.emit()
        panel.submit_button.click()
        self.assertTrue(panel.engine.done(task.activity.id))

    def test_next_names_where_it_goes_and_keeps_an_open_task(self):
        panel = self.panel()
        task = panel.task
        self.assertEqual(panel.submit_button.toolTip(), "Next: " + panel.coming().title)
        panel.answer.setPlainText("try later")
        self.assertEqual(panel.submit_button.toolTip(), "Submit")   # an answer is compared first
        panel.answer.setPlainText("")
        coming = panel.coming()
        panel.submit_button.click()
        self.assertFalse(panel.engine.done(task.activity.id))
        self.assertEqual(panel.task.activity.id, coming.id)

    def follow(self, text="# Practice\n## M1 — One\n### Briefing\nFirst.\n### The trap\nSecond.\n"):
        """A panel on an editable volume, and a function that edits it and polls until settled."""
        path = Path(os.environ["GROUNDFLOOR_HOME"]) / "volume.md"
        path.write_text(text, encoding="utf-8")
        panel = self.panel(manifest=False)
        panel.load(str(path))

        def edit(old, new):
            path.write_text(path.read_text(encoding="utf-8").replace(old, new), encoding="utf-8")
            panel.sync()
            panel.sync()
        return panel, path, edit

    def test_refresh_waits_for_files_to_settle(self):
        panel, path, _ = self.follow()
        path.write_text(path.read_text(encoding="utf-8").replace("First.", "Edited."), encoding="utf-8")
        panel.sync()
        self.assertIn("First.", panel.reading.toPlainText())
        panel.sync()
        self.assertIn("Edited.", panel.reading.toPlainText())
        self.assertIn("UPDATED", panel.meta.text())

    def test_refresh_elsewhere_in_the_volume_leaves_the_task_alone(self):
        panel, _, edit = self.follow()
        panel.answer.setPlainText("half a thought")
        before = len(panel.engine.acts)
        edit("Second.", "Second.\n## M2 — Two\n### Briefing\nNew module.")
        self.assertGreater(len(panel.engine.acts), before)
        self.assertEqual(panel.answer.toPlainText(), "half a thought")
        self.assertNotIn("UPDATED", panel.meta.text())
        self.assertIs(panel.task.activity, panel.engine.by_id[panel.task.activity.id])

    def test_refresh_never_changes_a_task_being_answered(self):
        panel, _, edit = self.follow()
        task = panel.task.activity.id
        panel.answer.setPlainText("half a thought")
        edit("First.", "Edited.")
        self.assertIn("First.", panel.reading.toPlainText())
        self.assertIn("Update ready", panel.sync_note)
        panel.submit()
        panel.sync()
        self.assertTrue(panel.engine.done(task))
        self.assertIn("Edited.", panel.engine.by_id[task].prompt)
        self.assertFalse(panel.sync_note)

    def test_refresh_moves_on_when_the_task_is_removed(self):
        panel, _, edit = self.follow()
        edit("### Briefing\nFirst.\n", "")
        self.assertIn("Second.", panel.reading.toPlainText())

    def test_unreadable_source_keeps_the_last_good_copy_until_it_returns(self):
        panel, path, _ = self.follow()
        text = path.read_text(encoding="utf-8")
        for broken in (lambda: path.write_text("", encoding="utf-8"), path.unlink):
            broken()
            panel.sync()
            panel.sync()
            self.assertIn("First.", panel.reading.toPlainText())
            self.assertIn("last good copy", panel.sync_note)
        path.write_text(text.replace("First.", "Back again."), encoding="utf-8")
        panel.sync()
        panel.sync()
        self.assertIn("Back again.", panel.reading.toPlainText())
        self.assertFalse(panel.sync_note)

    def test_retitled_volume_keeps_progress(self):
        panel, _, edit = self.follow()
        task = panel.task.activity.id
        panel.submit()
        edit("# Practice", "# Practice, second edition")
        self.assertEqual(panel.engine.vol.title, "Practice, second edition")
        self.assertTrue(panel.engine.done(task))
        self.assertIn("Practice", gf.Store().data["volumes"])

    def test_reopened_panel_catches_up_at_once(self):
        panel, path, _ = self.follow()
        panel.hide()
        path.write_text(path.read_text(encoding="utf-8").replace("First.", "Edited."), encoding="utf-8")
        panel.show()
        self.assertIn("Edited.", panel.reading.toPlainText())

    def test_first_launch_offers_volumes_found_nearby(self):
        from desktop import Practice
        args = Namespace(minutes=15, theme=None, coding=None, module=None, project=None,
                         one=False, quick=False, review=False, manifest=None)
        services = str(self.examples / "services.md")
        found = [(services, "Service Practice"), ("other.md", "Other")]
        with patch.object(gf, "library", return_value=found):
            panel = Practice(gf.Store(), args)
            self.addCleanup(self.dispose, panel)
            panel.start(None)
            panel.reveal_panel()
            self.assertIn("Found 2 volumes", panel.reading.toPlainText())
            self.assertTrue(panel.pick.isVisible())
            self.assertFalse(panel.open.isVisible())
            with patch.object(panel, "choose", return_value=services):
                panel.pick.click()
        self.assertEqual(panel.engine.vol.path, services)
        self.assertFalse(panel.pick.isVisible())

    def test_the_panel_fades_when_another_app_has_the_focus(self):
        from PySide6.QtWidgets import QApplication, QProxyStyle, QStyle

        class Mac(QProxyStyle):   # where a tool window says it is active whoever has the focus
            def styleHint(self, hint, *rest):
                return 1 if hint == QStyle.SH_Widget_ShareActivation else super().styleHint(hint, *rest)

        before = self.app.style().name()
        self.app.setStyle(Mac())
        self.addCleanup(self.app.setStyle, before)
        panel = self.panel()
        self.app.processEvents()
        self.assertEqual(panel.windowOpacity(), 1)
        QApplication.setActiveWindow(None)
        panel.focus_moving()
        self.app.processEvents()
        self.assertTrue(panel.isActiveWindow())
        self.assertAlmostEqual(panel.windowOpacity(), .48, 1)
        panel.preference("fade", False)
        self.assertEqual(panel.windowOpacity(), 1)

    def test_a_question_can_be_read_and_stays_over_the_panel(self):
        from PySide6.QtCore import QTimer
        from PySide6.QtGui import QColor
        from PySide6.QtWidgets import QApplication, QMessageBox
        panel = self.panel()
        seen = []

        def look():
            box = QApplication.activeModalWidget()
            panel.focus_moved()
            seen.append((box, box.grab().toImage().pixelColor(4, 4), panel.windowOpacity()))
            box.button(QMessageBox.Yes).click()

        for dark in (False, True):
            panel.set_dark(dark)
            with patch("desktop_window.keep_above") as above:
                QTimer.singleShot(50, look)
                self.assertEqual(QMessageBox.question(panel, "Outline", "Go on?"), QMessageBox.Yes)
            above.assert_called_with(seen[-1][0], panel)
            self.assertEqual(seen[-1][1], QColor(panel.colours.raised))
            self.assertEqual(seen[-1][2], 1)
