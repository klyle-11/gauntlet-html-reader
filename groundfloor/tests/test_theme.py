import contextlib
import importlib.util
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as g


CURRICULUM = """# Practice
## M1 — Services
### Ground Floor
#### GF.1 — Check yourself

1. Why record a startup message?
"""


class ThemePreferenceTests(unittest.TestCase):
    def test_cli_remembers_explicit_selection_but_ignores_legacy_default(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                "GROUNDFLOOR_HOME": directory}):
            path = Path(directory) / "practice.md"
            path.write_text(CURRICULUM, encoding="utf-8")
            store = g.Store()
            store.data["theme"] = "dark"
            store.save()
            with patch.object(g, "Ink", wraps=g.Ink) as ink, contextlib.redirect_stdout(io.StringIO()):
                g.main([str(path), "--status"])
                ink.assert_called_with(dark=False)
                self.assertNotIn("theme_preference", g.Store().data)

                g.main([str(path), "--status", "--dark"])
                g.main([str(path), "--status"])
                ink.assert_called_with(dark=True)
                self.assertEqual(g.Store().data["theme_preference"], "dark")

                g.main([str(path), "--status", "--light"])
                g.main([str(path), "--status"])
                ink.assert_called_with(dark=False)
                self.assertEqual(g.Store().data["theme_preference"], "light")


@unittest.skipUnless(importlib.util.find_spec("textual"), "optional Textual dependency not installed")
class TUIThemeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, {
            "GROUNDFLOOR_HOME": temp.name, "GROUNDFLOOR_TEST_APP": "1"})
        env.start()
        self.addCleanup(env.stop)

    def app(self):
        volume = g.parse_volume("practice.md", CURRICULUM)
        return g.run_tui(g.Engine(volume, g.Store()), minutes=0, one=False, review=False)

    async def test_light_default_and_theme_switch_survives_restart(self):
        app = self.app()
        async with app.run_test() as pilot:
            self.assertEqual(app.theme, "textual-light")
            self.assertNotIn("theme_preference", g.Store().data)
            await pilot.press("ctrl+t")
            self.assertEqual(app.theme, "textual-dark")
            await pilot.press("ctrl+q")

        app = self.app()
        async with app.run_test() as pilot:
            self.assertEqual(app.theme, "textual-dark")
            await pilot.press("ctrl+t")
            self.assertEqual(app.theme, "textual-light")
            await pilot.press("ctrl+q")
        self.assertEqual(g.Store().data["theme_preference"], "light")

    async def test_sidebar_is_optional_and_restores_after_terminal_resize(self):
        app = self.app()
        async with app.run_test(size=(120, 30)) as pilot:
            side = app.query_one("#side")
            answer = app.query_one("#answer")
            self.assertFalse(side.display)
            self.assertTrue(answer.has_focus)

            await pilot.press("ctrl+b")
            self.assertTrue(side.display)
            self.assertTrue(answer.has_focus)

            await pilot.resize_terminal(70, 18)
            await pilot.pause()
            self.assertFalse(side.display)
            self.assertTrue(answer.has_focus)

            await pilot.resize_terminal(120, 30)
            await pilot.pause()
            self.assertTrue(side.display)
            await pilot.press("ctrl+b")
            self.assertFalse(side.display)
            await pilot.press("ctrl+q")
