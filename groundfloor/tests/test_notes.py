import json
from pathlib import Path
import tempfile
import unittest

import groundfloor as g
import notes


PAGE = """<!doctype html><html><head>
<!--
 Saved from: https://example.com/book/X-M1.html
-->
</head><body><main data-title="M1 — Services"><h2>Briefing</h2>
<p>Listen on <code>0.0.0.0</code> and <strong>every <code>address</code></strong> answers.</p>
<h2>Ground Floor — A door</h2><h3>GF.1 — Check yourself</h3><ol><li>What is a port, in a sentence?</li></ol>
</main></body></html>"""


class NotesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        page = self.folder / "X-M1.html"
        page.write_text(PAGE, encoding="utf-8")
        self.volume = g.open_volume(str(page))
        self.module = self.volume.modules[0]

    def test_a_page_is_known_by_the_address_it_was_saved_from(self):
        self.assertEqual(self.module.address, "https://example.com/book/X-M1.html")

    def test_markdown_volumes_get_the_same_address_from_the_workbook(self):
        (self.folder / "volumes.json").write_text(json.dumps({"address": "https://example.com/book/", "volumes": [
            {"id": "X", "file": "docs/X.md", "append": {"file": "docs/More.md", "keyPrefix": "VII"}}]}))
        (self.folder / "docs").mkdir()
        for name, prefix in (("X", "X"), ("More", "VII")):
            path = self.folder / "docs" / f"{name}.md"
            path.write_text("# V\n\n## M1 — Services\n\n### Briefing\n\nWords.\n", encoding="utf-8")
            self.assertEqual(g.open_volume(str(path)).modules[0].address, f"https://example.com/book/{prefix}-M1.html")

    def test_the_stack_comes_from_the_heading_the_line_under_it_or_the_page(self):
        self.assertEqual(g.stack_line("One · Java → React · (M)", []), "Java → React")
        self.assertEqual(g.stack_line("Two", ["", "**C# · .NET · Medium · ~3 protected blocks**"]), "C# · .NET")
        self.assertEqual(g.stack_line("Three", ["Words"]), "")
        self.assertEqual(g.page_stack('<p class="stack">SQL &amp; <em>ACID</em></p>'), "SQL & ACID")

    def test_a_note_quotes_the_selection_the_task_or_the_heading(self):
        place = notes.locate(self.module, "Briefing", "", "every\u00a0address answers")
        self.assertEqual((place["exact"], place["suffix"][:4]), ("every address answers", ".Gro"))
        question = next(a for a in self.volume.activities() if a.kind == "recall")
        place = notes.locate(self.module, question.unit, question.prompt)
        self.assertEqual(place["exact"], "What is a port, in a sentence?")
        self.assertEqual(notes.locate(self.module, "Briefing", "Words the page lacks", "nor these")["exact"], "Briefing")

    def test_export_is_what_the_hub_imports(self):
        long = "x" * (notes.TEXT * 2 + 5)
        question = next(a for a in self.volume.activities() if a.kind == "recall")
        state = {"notebook": [
            {"at": "2026-12-22T10:00:00", "id": question.id, "module": "M1", "unit": question.unit, "title": "Q",
             "prompt": question.prompt, "answer": "A numbered door"},
            {"at": "2026-12-22T10:01:00", "id": "x", "module": "M1", "unit": "Briefing", "title": "Q", "answer": " "},
            {"at": "2026-12-22T10:02:00", "id": "x", "module": "M9", "unit": "Gone", "title": "Q", "answer": "lost page"}],
            "annotations": [notes.make(self.module, "Briefing", None, long, "Listen on")]}
        data, count, left = notes.export([self.volume], {self.volume.title: state})
        self.assertEqual((count, left), (2, 1))
        rows = data["annotations"]
        self.assertEqual(rows, notes.export([self.volume], {self.volume.title: state})[0]["annotations"])  # same IDs
        answer = rows[0]
        self.assertEqual((answer["text"], answer["uri"]), ("A numbered door", self.module.address))
        self.assertRegex(answer["created"], r"^2026-12-2\dT.*Z$")
        self.assertEqual(answer["target"][0]["selector"][0]["type"], "TextQuoteSelector")
        self.assertEqual("".join(r["text"] for r in rows[1:]), long)
        self.assertTrue(all(r["references"] == [rows[1]["id"]] for r in rows[2:]))
        for r in rows:
            self.assertRegex(r["id"], r"^[\w-]{1,36}$")
            self.assertLess(len(r["text"]), 20000)
