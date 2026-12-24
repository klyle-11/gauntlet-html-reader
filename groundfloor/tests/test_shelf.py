import json
import unittest
from unittest.mock import patch

import test_outline


class ShelfTests(unittest.TestCase):
    """The library and the outlines in it, as they are used."""

    setUpClass = classmethod(test_outline.OutlineTests.setUpClass.__func__)
    base, dispose = test_outline.OutlineTests.base, test_outline.OutlineTests.dispose
    setUp, open, connect = (getattr(test_outline.OutlineTests, n) for n in ("setUp", "open", "connect"))

    def name(self, title):
        from PySide6.QtWidgets import QInputDialog
        return patch.object(QInputDialog, "getText", lambda *a, **k: (title, True))

    def make(self, text, title="Hands"):
        panel = self.made
        panel.show_library()
        with self.name(title):
            panel.go_on()
        self.type(text)
        return panel, panel.named

    def type(self, text):
        self.made.write()
        self.made.composer.setPlainText(text)
        self.made.add_entry()

    def lines(self):
        return [(s["depth"], s["text"]) for s in (i.data(0, 256) for i in self.made.lines.every())]

    def press(self, widget, key, modifiers=None):
        from PySide6.QtCore import Qt
        from PySide6.QtTest import QTest
        QTest.keyClick(widget, key, modifiers or Qt.NoModifier)

    def test_an_outline_is_made_written_in_and_found_again(self):
        panel, key = self.make("# Fingers\n\nfirst\n\nsecond")
        self.assertEqual(self.lines(), [(0, "Fingers"), (0, "first"), (0, "second")])
        panel.lines.choose(panel.library.menu()[0]["heads"][0]["id"])
        self.assertIn("Under “Fingers”", panel.on_words.text())
        self.type("under it")
        self.type("after that")
        self.assertEqual(self.lines(), [(0, "Fingers"), (1, "under it"), (1, "after that"), (0, "first"), (0, "second")])
        panel.go_back()
        self.assertEqual((panel.shelf, panel.outlined, panel.cards.count()), ("library", None, 1))
        panel.finder.setText("after th")
        self.assertEqual(panel.cards.item(0).data(256)["text"], "after that")
        panel.finder.setText("nothing like it")
        self.assertEqual(panel.cards.count(), 0)
        panel.finder.clear()
        panel.cards.chosen.emit(panel.cards.item(0).data(256))
        self.assertEqual(panel.named, key)

    def test_it_is_all_there_after_a_restart(self):
        panel, key = self.make("kept")
        panel.shutdown()
        self.made = again = self.open()
        again.open_named(key)
        self.assertEqual(self.lines(), [(0, "kept")])

    def test_keys_rearrange_edit_and_take_out(self):
        from PySide6.QtCore import Qt
        panel, key = self.make("a\n\nb\n\nc")
        tree = panel.lines
        ids = [i.data(0, 256)["id"] for i in tree.every()]
        tree.choose(ids[1])
        self.press(tree, Qt.Key_Tab)
        self.assertEqual(self.lines(), [(0, "a"), (1, "b"), (0, "c")])
        self.press(tree, Qt.Key_Backtab)
        self.press(tree, Qt.Key_Up, Qt.AltModifier)
        self.assertEqual(self.lines(), [(0, "b"), (0, "a"), (0, "c")])
        self.press(tree, Qt.Key_Return)
        self.assertEqual(panel.composer.toPlainText(), "b")
        panel.composer.setPlainText("# B")
        panel.add_entry()
        self.assertEqual((self.lines()[0], tree.picked()["kind"]), ((0, "B"), "h"))
        self.assertEqual(panel.composer.toPlainText(), "")
        self.press(tree, Qt.Key_Delete)
        self.assertEqual(self.lines(), [(0, "a"), (0, "c")])
        self.press(tree, Qt.Key_Z, Qt.ControlModifier)
        self.assertEqual(self.lines(), [(0, "B"), (0, "a"), (0, "c")])

    def test_a_line_is_dragged_and_a_link_dropped_where_it_goes(self):
        from PySide6.QtCore import QMimeData, QPointF, Qt, QUrl
        from PySide6.QtGui import QDropEvent
        panel, key = self.make("# One\n\n# Two\n\nline")
        tree = panel.lines
        rows = list(tree.every())

        def drop(mime, row, part, source=None):
            rect = tree.visualItemRect(row)
            event = QDropEvent(QPointF(rect.left() + 20, rect.top() + rect.height() * part), Qt.CopyAction, mime, Qt.LeftButton, Qt.NoModifier)
            with patch.object(QDropEvent, "source", lambda e: source):
                tree.dropEvent(event)

        tree.setCurrentItem(rows[2])
        drop(QMimeData(), rows[0], .5, tree)
        self.assertEqual(self.lines(), [(0, "One"), (1, "line"), (0, "Two")])
        rows = list(tree.every())
        tree.setCurrentItem(rows[2])
        drop(QMimeData(), rows[0], .1, tree)
        self.assertEqual(self.lines(), [(0, "Two"), (0, "One"), (1, "line")])
        mime = QMimeData()
        mime.setUrls([QUrl("https://example.org/a")])
        mime.setHtml('<a href="https://example.org/a"><h3>A page</h3></a>')
        drop(mime, next(tree.every()), .5)
        found = tree.picked()
        self.assertEqual((found["depth"], found["emb"]["href"], found["emb"]["docTitle"]), (1, "https://example.org/a", "A page"))

    def test_pictures_are_a_gallery_and_open_large(self):
        from PySide6.QtCore import Qt
        from PySide6.QtGui import QImage
        self.connect(self.made)
        folder = self.workspace / "Shared" / "Outline" / "pictures"
        folder.mkdir(parents=True)
        for name in ("a", "b"):
            image = QImage(300, 200, QImage.Format_RGB32)
            image.fill(Qt.red)
            image.save(str(folder / f"{name}.png"))
        panel, key = self.make("![A](Shared/Outline/pictures/a.png)\n\nwords\n\n![B](Shared/Outline/pictures/b.png)\n\nhttps://example.org/x")
        self.assertEqual(panel.first_picture(next(panel.lines.every()).data(0, 256)).width(), 300)
        panel.toggle_pictures()
        self.assertEqual([panel.cards.item(i).text() for i in range(panel.cards.count())], ["A", "B", "https://example.org/x"])
        panel.cards.chosen.emit(panel.cards.item(0).data(256))
        self.press(panel.large, Qt.Key_Right)
        self.assertEqual((panel.shelf, panel.title.toolTip(), panel.large.image.width()), ("large", "B", 300))
        panel.escape()
        self.assertEqual(panel.shelf, "pictures")
        panel.show_library()
        self.assertEqual(len(panel.cards.item(0).data(256)["images"]), 2)
        panel.toggle_pictures()
        self.assertEqual((panel.shelf, panel.cards.count()), ("all", 3))

    def test_the_hub_and_this_have_one_outline(self):
        import outlines
        panel, key = self.make("from here")
        self.connect(panel)
        mine = json.loads(panel.library.file(panel.hub.folder).read_text(encoding="utf-8"))
        self.assertEqual([m["title"] for m in mine["menu"]], ["Hands"])
        self.assertEqual(panel.sync_state(), ("1 waiting", False))
        theirs = json.loads(json.dumps(mine))
        block, = theirs["pieces"][key]["b"].values()
        block["text"] = ["changed there", f"{panel.library.clock() + 1000:016d}-0000-hub"]
        (panel.hub.folder / outlines.HUB_FILE).write_text(json.dumps(theirs), encoding="utf-8")
        panel.open_named(key)
        panel.trade()
        self.assertEqual((self.lines(), panel.sync_state()), ([(0, "changed there")], ("Synced", False)))
        panel.show_library()
        panel.remove_outline(key)
        self.assertEqual((panel.cards.count(), panel.sync_state()[0]), (0, "1 waiting"))

    def test_a_note_goes_to_an_outline_and_the_practice_is_where_it_was(self):
        panel = self.made
        panel.show_outline()
        panel.composer.setPlainText("A thought\n\nhttps://example.org/y")
        panel.add_entry()
        note = panel.under(panel.outlined)[-1]
        with self.name("Later"), patch.object(type(panel), "pick_outline", lambda self, then, at, but="": self.new_outline(then)):
            panel.note_link("outline", note["id"])
        panel.open_named(panel.library.all()[0]["id"])
        self.assertEqual([s["emb"] and s["emb"]["href"] or s["text"] for s in (i.data(0, 256) for i in panel.lines.every())],
                         ["A thought", "https://example.org/y"])
        panel.go_back()
        panel.go_back()
        self.assertEqual((panel.shelf, panel.outlined, panel.stack.currentWidget()), ("", None, panel.reading))
        self.assertTrue(panel.task and panel.can_write())


if __name__ == "__main__":
    unittest.main()
