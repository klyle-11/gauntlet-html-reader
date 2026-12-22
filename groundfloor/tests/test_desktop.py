import importlib.util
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
        panel.setGeometry(44, 90, 348, 462)
        panel.modes["left"].click()
        self.assertEqual(panel.height(), panel.screen().availableGeometry().height())
        self.assertTrue(panel.outline.isVisible())
        panel.modes["float"].click()
        self.assertEqual(panel.geometry(), QRect(44, 90, 348, 462))

    def test_compact_list_keeps_draft_and_separate_window_sizes(self):
        panel = self.panel()
        panel.resize(360, 515)
        panel.answer.setPlainText("half a thought")
        panel.view.click()
        self.assertTrue(panel.outline.isVisible())
        self.assertFalse(panel.answer.isVisible())
        self.assertLess(panel.height(), 250)
        panel.submit()
        self.assertFalse(panel.rating)
        panel.resize(375, 260)
        panel.place("right")
        panel.place("float")
        self.assertEqual(panel.height(), 260)
        panel.view.click()
        self.assertEqual(panel.height(), 515)
        self.assertEqual(panel.answer.toPlainText(), "half a thought")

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
        self.assertIn("Predict", third.title.text())
        self.assertFalse(third.answer.toPlainText())

    def test_manual_checks_gate_practical_completion(self):
        panel = self.panel(manifest=False)
        self.assertTrue(panel.command.isVisible())
        task = panel.task
        panel.answer.setPlainText("Observed timestamps and restart.")
        panel.submit_button.click()
        self.assertIn("Still open", panel.reading.toPlainText())
        self.assertFalse(panel.rating)
        for i, _ in enumerate(panel.engine.criteria(task.activity), 1):
            panel.command.setText(f"c {i}")
            panel.command.returnPressed.emit()
        panel.submit_button.click()
        self.assertTrue(panel.rating)
        panel.ratings[2].click()
        self.assertTrue(panel.engine.done(task.activity.id))

    def test_defer_keeps_draft_and_changes_task(self):
        panel = self.panel()
        task = panel.task
        panel.answer.setPlainText("try later")
        panel.later.click()
        self.assertEqual(panel.engine.draft(task.shown), "try later")
        self.assertFalse(panel.engine.done(task.activity.id))
        panel.more.click()
        self.assertNotEqual(panel.task.activity.id, task.activity.id)
