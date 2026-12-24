import itertools
import json
from pathlib import Path
import random
import tempfile
import unittest

import outlines
from outlines import FORMAT, Outlines, between, clean, merge, things, tree


class OutlinesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home, self.folder = Path(temp.name) / "home", Path(temp.name) / "Shared" / "Outline"
        self.folder.mkdir(parents=True)
        self.ms = 1_800_000_000_000
        self.mine = self.make("aaaaaa")

    def make(self, writer):
        def clock():
            self.ms += 1
            return self.ms
        return Outlines(self.home / f"{writer}.json", writer, clock)

    def lines(self, o, key):
        return [(s["depth"], outlines.label(s)) for s in tree(o.pieces[key])]

    def swap(self, *all_of_them):
        for _ in range(2):
            for o in all_of_them:
                o.look(self.folder)
                o.tell(self.folder)

    def hub(self, **data):
        (self.folder / outlines.HUB_FILE).write_text(json.dumps({"format": FORMAT, **data}), encoding="utf-8")

    def test_a_place_is_always_found_between_two(self):
        places = [between(None, None)]
        rng = random.Random(3)
        for _ in range(400):
            at = rng.randrange(len(places) + 1)
            places.insert(at, between(places[at - 1] if at else None, places[at] if at < len(places) else None))
        self.assertEqual(places, sorted(set(places)))
        self.assertFalse(any(p.endswith("0") for p in places))

    def test_lines_are_added_moved_and_taken_out(self):
        o = self.mine
        key = o.new("Hands")
        head, a, b = o.add(key, things("# Fingers\n\none\n\ntwo"))
        o.shift(key, a, "in")
        o.shift(key, b, "in")
        self.assertEqual(self.lines(o, key), [(0, "Fingers"), (1, "one"), (1, "two")])
        o.shift(key, b, "up")
        self.assertEqual(self.lines(o, key)[1:], [(1, "two"), (1, "one")])
        o.shift(key, a, "in")
        self.assertEqual(self.lines(o, key)[1:], [(1, "two"), (2, "one")])
        o.shift(key, a, "out")
        self.assertFalse(o.move(key, head, a, ""))   # not under itself
        went = o.remove(key, head)
        self.assertEqual((len(went), self.lines(o, key)), (3, []))
        o.restore(key, went)
        self.assertEqual(self.lines(o, key), [(0, "Fingers"), (1, "two"), (1, "one")])
        other = o.new("Feet")
        o.carry(key, head, other)
        self.assertEqual((self.lines(o, key), self.lines(o, other)), ([], [(0, "Fingers"), (1, "two"), (1, "one")]))

    def test_what_is_typed_becomes_what_it_is(self):
        found = things("[A \\[b\\]](https://a.example/x%28y%29)\n\n![p](Shared/Outline/pictures/a%20b.png)\n\nhttps://b.example\n\n"
                       "## Head\n\nwords and [a link](https://c.example)\n\n[bad](javascript:x)")
        self.assertEqual([t["kind"] for t in found], ["e", "pic", "e", "h", "p", "p"])
        self.assertEqual(found[0]["emb"]["docTitle"], "A [b]")
        self.assertEqual(found[1]["pics"][0]["path"], "Shared/Outline/pictures/a b.png")

    def test_two_changed_apart_come_to_the_same(self):
        other = self.make("bbbbbb")
        key = self.mine.new("Both")
        a, b, c = self.mine.add(key, things("a\n\nb\n\nc"))
        self.swap(self.mine, other)
        self.mine.set(key, a, text="A")
        self.mine.shift(key, c, "up")
        other.set(key, b, text="B")
        other.remove(key, a)
        other.add(key, things("d"), c)
        self.swap(self.mine, other)
        self.assertEqual(self.mine.pieces, other.pieces)
        self.assertEqual(self.lines(self.mine, key), [(0, "c"), (1, "d"), (0, "B")])
        written = self.mine.file(self.folder).stat().st_mtime_ns
        self.swap(self.mine, other)
        self.assertEqual(self.mine.file(self.folder).stat().st_mtime_ns, written)   # neither answers the other for ever

    def test_the_order_copies_arrive_in_does_not_matter(self):
        key = self.mine.new("Order")
        a, b = self.mine.add(key, things("a\n\nb"))
        copies = []
        for i in range(3):
            o = self.make(f"copy{i}x")
            o.pieces = clean({"pieces": json.loads(json.dumps(self.mine.pieces))})
            o.shift(key, b, "in")
            o.set(key, a, text=f"a{i}")
            copies.append(o.pieces)
        ends = []
        for order in itertools.permutations(copies):
            out = {}
            for one in order:
                out = merge(out, one)
            ends.append(out)
        self.assertTrue(all(e == ends[0] for e in ends))

    def test_it_is_there_after_a_restart_and_a_broken_file_is_kept(self):
        key = self.mine.new("Kept")
        self.mine.add(key, things("a line"))
        self.mine.save()
        self.assertEqual(self.lines(self.make("aaaaaa"), key), [(0, "a line")])
        self.mine.path.write_text("{", encoding="utf-8")
        self.assertEqual(self.make("aaaaaa").pieces, {})
        self.assertTrue(self.mine.path.with_suffix(".unreadable.json").exists())

    def test_a_file_that_is_wrong_changes_nothing(self):
        key = self.mine.new("Safe")
        st = "0001800000000000-0000-x"
        for bad in ([], {"pieces": []}, {"pieces": {"a/b": {"id": "a/b"}}}, {"pieces": {"x": {"id": "x", "f": [], "b": [1]}}},
                    {"pieces": {"w1": {"id": "w1", "f": {"title": ["t", "9"]}, "b": {}}}},
                    {"pieces": {"w1": {"id": "w1", "f": {"title": ["not one", st]}, "b": {}}}}):
            self.hub(**(bad if isinstance(bad, dict) else {}))
            self.mine.look(self.folder)
            self.assertEqual([p["id"] for p in self.mine.all()], [key], bad)
        (self.folder / outlines.HUB_FILE).write_text("{half", encoding="utf-8")
        self.mine.look(self.folder)
        self.assertIn("isn't whole", *self.mine.errors.values())
        block = {"id": "b1", "kind": ["e", st], "emb": [{"kind": "link", "href": "javascript:x"}, st],
                 "pics": [[{"path": "../../secret"}, {"path": "/etc/passwd"}], st]}
        got = clean({"pieces": {"w": {"id": "w", "f": {}, "b": {"b1": block}}}})["w"]["b"]["b1"]
        self.assertEqual((got["emb"][0], got["pics"][0]), (None, []))

    def test_a_clock_far_ahead_is_not_believed(self):
        ahead = f"{self.ms + 3_600_000:016d}-0000-x"
        self.hub(pieces={"w1": {"id": "w1", "made": 1, "f": {"title": ["T", ahead], "outline": [True, ahead]}, "b": {}}})
        self.mine.look(self.folder)
        self.assertEqual(self.mine.pieces, {})

    def test_what_is_behind_a_lock_goes_from_here_too(self):
        key = self.mine.new("Locks")
        a, b = self.mine.add(key, [{"kind": "e", "emb": {"kind": "file", "path": "Private/x.pdf", "docTitle": "Secret"}},
                                   {"kind": "p", "text": "open"}])
        self.hub(pieces={}, withheld=[a])
        self.mine.look(self.folder)
        self.mine.tell(self.folder)
        self.assertNotIn("Secret", self.mine.file(self.folder).read_text(encoding="utf-8"))
        self.assertEqual(self.lines(self.mine, key), [(0, ""), (0, "open")])

    def test_what_an_app_sends_goes_in_once(self):
        key = self.mine.new("Refs")
        head, = self.mine.add(key, things("# Hands"))
        at = "2027-01-15T08:00:00.000Z"
        items = [{"id": "item00001", "at": at, "outline": key, "under": head, "kind": "link", "href": "https://i.example/p", "title": "Post",
                  "picture": "Shared/Outline/pictures/p.jpg"},
                 {"id": "item00002", "at": at, "outline": "newoutline1", "name": "New one", "kind": "text", "text": "hello"},
                 {"id": "item00003", "at": at, "outline": "nowhere0001", "kind": "text", "text": "no such place"},
                 {"id": "item00004", "at": at, "outline": key, "kind": "picture", "picture": "../../x.png"}]
        (self.folder / "sent-ig.json").write_text(json.dumps({"format": "outline-sent/1", "items": items}), encoding="utf-8")
        self.mine.look(self.folder)
        self.assertEqual(self.lines(self.mine, key), [(0, "Hands"), (1, "Post")])
        self.assertEqual([self.mine.title(p) for p in self.mine.all()], ["Refs", "New one"])
        self.mine.remove(key, "sitem00001")
        self.mine.seen.clear()
        self.mine.look(self.folder)
        self.assertEqual(self.lines(self.mine, key), [(0, "Hands")])   # taken out: not put back

    def test_the_menu_names_outlines_and_their_headings(self):
        key = self.mine.new("Refs")
        head, _ = self.mine.add(key, things("# Hands\n\nwords"))
        gone = self.mine.new("Old")
        self.mine.put_field(gone, "state", "gone")
        self.mine.tell(self.folder)
        menu = json.loads(self.mine.file(self.folder).read_text(encoding="utf-8"))["menu"]
        self.assertEqual([(m["title"], [h["id"] for h in m["heads"]]) for m in menu], [("Refs", [head])])

    def test_it_says_what_the_hub_has_not_taken(self):
        key = self.mine.new("Refs")
        self.assertEqual(self.mine.waiting(), 1)
        self.hub(pieces=self.mine.pieces)
        self.mine.look(self.folder)
        self.assertEqual(self.mine.waiting(), 0)
        self.mine.add(key, things("more"))
        self.assertEqual(self.mine.waiting(), 1)


if __name__ == "__main__":
    unittest.main()
