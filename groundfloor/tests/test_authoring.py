import json
from pathlib import Path
import tempfile
import unittest

import groundfloor as g


class EncounterManifestTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.manifest = Path(directory.name) / "exercises.json"
        self.example = Path(__file__).resolve().parents[1] / "examples"
        self.volume = g.open_volume(str(self.example / "services.md"))
        self.activity = next(a for a in self.volume.activities() if a.kind == "execute")

    def load(self, encounters):
        self.manifest.write_text(
            json.dumps({"version": 1, "activities": {self.activity.id: {"encounters": encounters}}}),
            encoding="utf-8",
        )
        return g.load_manifest(self.volume, self.manifest)

    def test_encounters_keep_the_activity_id_and_normalize_optional_fields(self):
        activity_id = self.activity.id
        criteria = list(self.activity.criteria)
        volume = self.load([
            {"id": "short-answer", "kind": "recall", "prompt": "What is a process?"},
            {"id": "observe-one", "kind": "execute", "prompt": "Observe a process.",
             "criteria": ["Recorded its command name."]},
        ])
        activity = volume.by_id()[activity_id]
        self.assertEqual(activity.criteria, criteria)
        self.assertEqual(activity.encounters[0], {
            "id": "short-answer", "kind": "recall", "prompt": "What is a process?",
            "title": "Recall", "hints": [], "reference": "", "multiline": False, "criteria": [],
        })
        self.assertTrue(activity.encounters[1]["multiline"])
        self.assertEqual(activity.encounters[1]["criteria"], ["Recorded its command name."])

    def test_malformed_encounters_are_rejected(self):
        valid = {"id": "short-answer", "kind": "recall", "prompt": "What is a process?"}
        cases = [
            ([valid, valid], "duplicate encounter ID"),
            ([{**valid, "id": "Not a slug"}], "lowercase slug ID"),
            ([{**valid, "kind": "fictional"}], "unknown encounter kind"),
            ([{**valid, "prompt": " "}], "encounter prompt must be nonempty"),
            ([{**valid, "critera": ["a"]}], "unknown encounter fields"),
            ([{**valid, "criteria": ["one", "two"]}], "at most one criterion"),
            ([{**valid, "multiline": 1}], "multiline must be true or false"),
        ]
        for entries, error in cases:
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                self.load(entries)

    def test_packaged_example_combines_encounters_with_practical_steps(self):
        g.load_manifest(self.volume, self.example / "services.exercises.json")
        self.assertEqual([entry["kind"] for entry in self.activity.encounters],
                         ["recall", "prediction", "execute"])
        self.assertTrue(self.activity.encounters[-1]["criteria"])
        self.assertTrue(self.activity.steps)
