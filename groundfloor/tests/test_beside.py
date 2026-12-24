"""Which paragraphs of the page are the gauntlet's own, and where a note among them belongs."""

import unittest

from desktop_beside import among, chunks, own_blocks

TEXT = """**Do:** move the `400%` one with care.

- one thing
- another *thing*

```sh
first

second
```

Use `c 1` after
checking it."""


class BesideTests(unittest.TestCase):
    def test_paragraphs_lists_and_code_stay_whole(self):
        self.assertEqual([c.split("\n")[0] for c in chunks(TEXT)], ["**Do:** move the `400%` one with care.", "- one thing", "```sh", "Use `c 1` after"])
        self.assertIn("first\n\nsecond", chunks(TEXT)[2])

    def test_a_note_goes_under_the_paragraph_its_words_are_in(self):
        notes = [{"id": 1, "exact": "another thing"}, {"id": 2, "exact": "Do: move the 400% one"}, {"id": 3, "exact": "The heading", "selected": False},
                 {"id": 4, "exact": "somewhere else"}, {"id": 5, "exact": "The heading", "selected": False, "on": "after checking it."},
                 {"id": 6, "answer": True, "text": "x"}]
        parts, rest = among(TEXT, notes)
        self.assertEqual([[n["id"] for n in mine] for _, mine in parts], [[2], [], [1], [], [5]])   # under its item, not after the list
        self.assertEqual([n["id"] for n in rest], [3, 4, 6])

    def test_notes_among_the_text_are_not_its_paragraphs(self):
        page = [(0, "Do: move the 400% one with care."), (9, "My own note"), (12, "24 Dec · Edit"), (20, "one thing"), (30, "another thing"),
                (40, "first"), (46, ""), (50, "second"), (60, "Use c 1 after checking it.")]
        self.assertEqual([at for at, _ in own_blocks(page, TEXT)], [0, 20, 30, 40, 50, 60])


if __name__ == "__main__":
    unittest.main()
