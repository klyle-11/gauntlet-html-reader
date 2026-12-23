import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import hubsync
from hubsync import HubSync, read_hub

NOTE = {"id": "n1", "at": "2026-12-23T10:00:00.000Z", "edited": "2026-12-23T10:00:00.000Z", "page": "X-M1.html", "text": "hi"}


def said(state="section", of=NOTE["edited"], **more):
    return {"format": "outline-hub/1", "now": None, "notes": [{"id": "n1", "state": state, "of": of, **more}]}


class HubSyncTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.workspace = Path(temp.name)
        self.time, self.prefs = 0.0, {}
        self.hub = HubSync(self.prefs, clock=lambda: self.time)
        self.hub.choose(self.workspace)

    def hub_writes(self, data):
        self.hub.folder.mkdir(parents=True, exist_ok=True)
        (self.hub.folder / "hub.json").write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")

    def test_its_file_is_written_whole_and_only_when_it_says_something_new(self):
        self.assertTrue(self.hub.tell([NOTE], []))
        self.assertEqual([p.name for p in self.hub.folder.iterdir()], [self.hub.file.name])
        data = json.loads(self.hub.file.read_text(encoding="utf-8"))
        self.assertEqual((data["format"], data["notes"], data["removed"]), ("outline-notes/1", [NOTE], []))
        before = self.hub.file.stat().st_mtime_ns
        self.assertTrue(self.hub.tell([NOTE], []))
        self.assertTrue(HubSync(self.prefs).tell([NOTE], []))   # started again
        self.assertEqual(self.hub.file.stat().st_mtime_ns, before)
        self.hub.file.unlink()
        self.hub.tell([NOTE], [])
        self.assertTrue(self.hub.file.exists())   # taken away: written again

    def test_a_note_says_where_it_is(self):
        self.assertEqual(self.hub.state(NOTE)[0], "waiting")
        for state, expected in (("words", "placed"), ("near", "placed"), ("section", "placed"), ("page", "placed"),
                                ("nopage", "nopage"), ("removed", "removed"), ("something new", "waiting")):
            self.hub_writes(said(state, x=state))
            self.assertTrue(self.hub.look())
            self.assertEqual(self.hub.state(NOTE)[0], expected)
        self.assertFalse(self.hub.look())   # nothing new
        self.hub_writes(said("section"))
        self.hub.look()
        self.assertEqual(self.hub.state({**NOTE, "edited": "2026-12-23T11:00:00.000Z"})[0], "waiting")
        self.prefs["paused"] = True
        self.assertEqual(self.hub.state({**NOTE, "edited": "2026-12-23T11:00:00.000Z"})[0], "paused")
        self.hub.leave()
        self.assertEqual(self.hub.state(NOTE)[0], "local")

    def test_a_file_caught_half_written_is_read_again_and_the_last_good_one_stays(self):
        self.hub_writes(said())
        self.hub.look()
        self.hub_writes('{"format": "outline-h')
        self.assertFalse(self.hub.look())
        self.assertIn("isn't whole", self.hub.read_error)
        self.assertEqual(self.hub.state(NOTE)[0], "placed")
        self.hub_writes(said("words"))
        self.assertFalse(self.hub.look())   # not before its time
        self.time = 2
        self.assertTrue(self.hub.look())
        self.assertEqual((self.hub.read_error, self.hub.placed["n1"]["state"]), ("", "words"))

    def test_other_files_are_refused_and_every_field_is_checked(self):
        for text, why in ((json.dumps([]), "isn't the hub's"), ('{"format": "outline-hub/2"}', "newer"),
                          ('{"format": "outline-notes/1"}', "isn't the hub's")):
            with self.assertRaisesRegex(ValueError, why):
                read_hub(text)
        sent, placed = read_hub(json.dumps({"format": "outline-hub/1", "now": {"at": "2026-12-23T10:00:00Z", "page": "a.html",
                                "heading": 7, "sections": [{"text": "A", "slug": "a", "level": 4}, {"text": 3}, "x"]},
                                "notes": [{"id": 4}, "x", {"id": "a", "state": [], "text": {}}]}))
        self.assertEqual((sent["heading"], sent["sections"]), ("", [{"text": "A", "slug": "a", "level": 4}]))
        self.assertEqual(placed, {"a": {"state": "", "of": "", "edited": "", "text": None}})
        self.assertIsNone(read_hub('{"format": "outline-hub/1", "now": {"page": "a.html"}}')[0])   # no time

    def test_a_write_that_fails_is_said_and_tried_again(self):
        with patch.object(os, "replace", side_effect=PermissionError(13, "Permission denied")):
            self.assertFalse(self.hub.tell([NOTE], []))
            self.assertIn("Permission denied", self.hub.write_error)
            self.assertEqual(self.hub.state(NOTE)[0], "error")
        self.assertFalse(self.hub.tell([NOTE], []))   # not before its time
        self.time = 1.6
        self.assertTrue(self.hub.tell([NOTE], []))
        self.assertEqual((self.hub.write_error, self.hub.writes), ("", 0))

    def test_try_again_does_not_wait(self):
        self.hub.prefs["folder"] = str(self.workspace / "gone")
        for tries in range(7):
            self.time += 100
            self.assertFalse(self.hub.tell([NOTE], []))
        self.assertEqual(self.hub.next_write, self.time + hubsync.SLOW)
        self.assertFalse((self.workspace / "gone").exists())   # a disk that isn't there is not made
        (self.workspace / "gone").mkdir()
        self.assertFalse(self.hub.tell([NOTE], []))
        self.hub.now()
        self.assertTrue(self.hub.tell([NOTE], []))

    def test_paused_it_reads_and_writes_nothing(self):
        self.prefs["paused"] = True
        self.hub_writes(said())
        self.assertFalse(self.hub.look())
        self.assertFalse(self.hub.tell([NOTE], []))
        self.assertFalse(self.hub.file.exists())

    def test_the_workspace_is_known_by_any_of_its_folders(self):
        for chosen in (self.workspace, self.workspace / "Shared", self.workspace / "Shared" / "Outline"):
            self.assertEqual(HubSync.workspace_of(chosen), self.workspace)
        self.assertFalse(HubSync.is_workspace(self.workspace))
        (self.workspace / "notes").mkdir()
        self.assertTrue(HubSync.is_workspace(self.workspace))


if __name__ == "__main__":
    unittest.main()
