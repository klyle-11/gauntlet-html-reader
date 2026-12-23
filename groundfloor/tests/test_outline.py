import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import test_desktop
from test_notes import PAGE


class OutlineTests(unittest.TestCase):
    """The outline page, with a folder standing in for the hub's."""

    setUpClass = classmethod(test_desktop.DesktopTests.setUpClass.__func__)
    base, dispose = test_desktop.DesktopTests.setUp, test_desktop.DesktopTests.dispose

    def setUp(self):
        self.base()
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.workspace = Path(temp.name) / "data"
        (self.workspace / "notes").mkdir(parents=True)
        self.page = Path(temp.name) / "X-M1.html"
        self.page.write_text(PAGE, encoding="utf-8")
        from PySide6.QtWidgets import QMessageBox
        self.answer = QMessageBox.Yes
        for name, value in (("question", lambda *a, **k: self.answer), ("warning", lambda *a, **k: self.warned.append(a[2]))):
            p = patch.object(QMessageBox, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.warned = []
        self.made = self.open()

    def open(self):
        from argparse import Namespace
        import groundfloor as gf
        from desktop import Practice
        panel = Practice(gf.Store(), Namespace(minutes=15, theme=None, coding=None, module=None, project=None, one=False,
                                               quick=False, review=False, manifest=None))
        panel.reveal_panel()
        panel.load(str(self.page))
        panel.finish_scan()
        self.addCleanup(self.dispose, panel)
        return panel

    def connect(self, panel):
        from PySide6.QtWidgets import QFileDialog
        with patch.object(QFileDialog, "getExistingDirectory", lambda *a, **k: str(self.workspace)):
            panel.sync_link("folder")

    def mine(self):
        return json.loads(self.made.hub.file.read_text(encoding="utf-8"))

    def hub_says(self, now=None, notes=()):
        (self.workspace / "Shared" / "Outline").mkdir(parents=True, exist_ok=True)
        (self.workspace / "Shared" / "Outline" / "hub.json").write_text(
            json.dumps({"format": "outline-hub/1", "now": now, "notes": list(notes)}), encoding="utf-8")
        self.made.trade()

    def sent(self, **over):
        from hubsync import stamp
        return {"at": stamp(), "doc": "Gauntlet/X-M1.html", "page": "X-M1.html", "title": "M1", "heading": "Briefing",
                "slug": "briefing", "quote": "", "before": "", "after": "", "sections": [], **over}

    def test_a_section_the_hub_sends_opens_and_its_note_goes_back(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent())
        self.assertEqual((panel.outlined.page, panel.outlined.heading, panel.outlined.row.unit), ("X-M1.html", "Briefing", "Briefing"))
        panel.composer.setPlainText("A note")
        panel.add_entry()
        note, = self.mine()["notes"]
        self.assertEqual((note["page"], note["heading"], note["quote"], note["text"]), ("X-M1.html", "Briefing", "", "A note"))
        self.assertEqual(self.mine()["seen"], panel.hub.sent["at"])
        self.assertEqual(panel.sync_state(), ("1 waiting", False))
        self.hub_says(panel.hub.sent, [{"id": note["id"], "state": "section", "of": note["edited"]}])
        self.assertEqual(panel.sync_state(), ("Synced", False))
        self.assertIn("In the hub", panel.reading.toPlainText())

    def test_a_section_with_code_in_its_heading_is_one_of_the_pages(self):
        import notes
        self.page.write_text(PAGE.replace("GF.1 — Check yourself", "GF.1 — <code>this</code>, closely"), encoding="utf-8")
        panel = self.open()
        module = panel.engine.vol.modules[0]
        unit = next(a.unit for a in module.activities if "GF.1" in a.unit)
        self.assertEqual(notes.heading_of(module, unit), "GF.1 — this, closely")

    def test_the_words_selected_there_are_what_the_note_is_on(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent(quote="every address", before="0.0.0.0and", after="answers."))
        self.assertIn("every address", panel.on_words.text())
        panel.composer.setPlainText("All of them")
        panel.add_entry()
        self.assertEqual((self.mine()["notes"][0]["quote"], self.mine()["notes"][0]["before"]), ("every address", "0.0.0.0and"))
        self.assertIsNone(panel.quote)

    def test_a_page_no_gauntlet_here_has_is_kept_with_its_sections(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent(page="queues.md", doc="cs/queues.md", title="Queues", heading="Bounded", slug="bounded",
                                sections=[{"text": "Queues", "slug": "queues", "level": 1}, {"text": "Bounded", "slug": "bounded", "level": 2}]))
        self.assertIsNone(panel.outlined.row)
        self.assertEqual(panel.pages(), [("queues.md", "Queues", panel.synced["pages"]["queues.md"]["sections"])])
        long = "word " * 30_000 + "end"
        panel.composer.setPlainText(long)
        panel.add_entry()
        note, = self.mine()["notes"]
        self.assertEqual((note["doc"], note["slug"], note["text"]), ("cs/queues.md", "bounded", long))

    def test_an_edit_in_the_hub_is_taken_and_an_older_one_is_not(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent())
        panel.composer.setPlainText("Mine")
        panel.add_entry()
        note, = self.mine()["notes"]
        self.hub_says(panel.hub.sent, [{"id": note["id"], "state": "section", "of": note["edited"], "edited": "2020-01-01T00:00:00.000Z", "text": "old"}])
        self.assertEqual(self.mine()["notes"][0]["text"], "Mine")
        self.hub_says(panel.hub.sent, [{"id": note["id"], "state": "section", "of": note["edited"], "edited": "2099-01-01T00:00:00.000Z", "text": "Theirs"}])
        self.assertEqual((self.mine()["notes"][0]["text"], self.mine()["notes"][0]["edited"]), ("Theirs", "2099-01-01T00:00:00.000Z"))

    def test_deleted_here_it_is_said_and_removed_there_it_can_be_sent_again(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent())
        for text in ("One", "Two"):
            panel.composer.setPlainText(text)
            panel.add_entry()
        one, two = self.mine()["notes"]
        panel.note_link("delete", one["id"])
        self.assertEqual(([n["id"] for n in self.mine()["notes"]], [r["id"] for r in self.mine()["removed"]]), ([two["id"]], [one["id"]]))
        self.hub_says(panel.hub.sent, [{"id": two["id"], "state": "removed", "of": two["edited"]}])
        self.assertEqual(panel.sync_state(), ("1 to check", True))
        panel.show_sync()
        self.assertIn("Removed in the hub", panel.reading.toPlainText())
        panel.note_link("again", two["id"])
        self.assertGreaterEqual(self.mine()["notes"][0]["edited"], two["edited"])
        self.assertEqual(panel.sync_state()[0], "1 waiting")

    def test_links_and_pictures_dropped_are_kept_as_links_and_files(self):
        from PySide6.QtCore import QMimeData, QUrl
        from PySide6.QtGui import QImage
        panel = self.made
        picture = QMimeData()
        image = QImage(40, 20, QImage.Format_RGB32)
        image.fill(0)
        picture.setImageData(image)
        self.assertEqual(panel.taken(picture), "")
        self.assertIn("Connect to the hub first", self.warned[0])
        self.connect(panel)
        found = QMimeData()
        found.setHtml('<a href="https://example.org/a"><h3>A &amp; B [x]</h3><cite>example.org</cite></a>')
        found.setUrls([QUrl("https://example.org/a(b)")])
        self.assertEqual(panel.taken(found), r"[A & B \[x\]](https://example.org/a%28b%29)")
        text = panel.taken(picture)
        name = text.split("(")[1][:-1]
        self.assertTrue((self.workspace / name).is_file())
        panel.reading.takes = True
        self.assertEqual(panel.picture(name).width(), 40)
        for other in ("https://example.org/x.png", "Shared/Outline/pictures/../../../notes/x.png", "notes/x.png"):
            self.assertIsNone(panel.picture(other))
        bad = QMimeData()
        bad.setUrls([QUrl("javascript:alert(1)")])
        bad.setText("words")
        self.assertEqual(panel.taken(bad), "words")

    def test_what_is_typed_and_not_added_is_there_after_a_restart(self):
        panel = self.made
        self.connect(panel)
        self.hub_says(self.sent())
        panel.composer.setPlainText("Half a thought")
        panel.keep_draft()
        self.hub_says({**self.sent(heading="GF.1 — Check yourself", slug="gf1"), "at": "2099-01-01T00:00:00.000Z"})
        self.assertEqual(panel.composer.toPlainText(), "")
        self.assertEqual(self.open().synced["drafts"], {"X-M1.html#Briefing": "Half a thought"})

    def test_a_fault_in_syncing_is_shown_and_the_panel_goes_on(self):
        panel = self.made
        self.connect(panel)
        with patch.object(panel, "gather", side_effect=RuntimeError("boom")):
            panel.trade()
            self.assertEqual(panel.sync_state(), ("Sync failed", True))
            panel.show_sync()
            self.assertIn("boom", panel.reading.toPlainText())
        panel.trade()
        self.assertEqual(panel.sync_state(), ("Synced", False))

    def test_paused_and_disconnected_nothing_is_written(self):
        panel = self.made
        self.connect(panel)
        panel.sync_link("pause")
        self.assertEqual(panel.sync_state()[0], "Sync paused")
        self.hub_says(self.sent())
        self.assertIsNone(panel.outlined)
        panel.sync_link("pause")
        self.assertEqual(panel.outlined.heading, "Briefing")
        before = panel.hub.file.read_text(encoding="utf-8")
        path = panel.hub.file
        panel.sync_link("leave")
        panel.composer.setPlainText("Only here")
        panel.add_entry()
        self.assertEqual(path.read_text(encoding="utf-8"), before)
        self.assertEqual(len(panel.under(panel.outlined)), 1)

    def test_links_take_the_themes_colour(self):
        from PySide6.QtGui import QPalette
        panel = self.made
        self.assertEqual(self.app.palette().color(QPalette.Link).name(), panel.colours.accent.lower())   # as it starts
        for dark in (False, True):
            panel.set_dark(dark)
            self.assertEqual(self.app.palette().color(QPalette.Link).name(), panel.colours.accent.lower())


import importlib.util   # noqa: E402
if not importlib.util.find_spec("PySide6"):
    OutlineTests = unittest.skip("optional desktop dependencies not installed")(OutlineTests)


if __name__ == "__main__":
    unittest.main()
