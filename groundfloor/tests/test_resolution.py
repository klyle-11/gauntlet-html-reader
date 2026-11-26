import os
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as g


CURRICULUM = """# Focus practice
## M1 — Services
### Ground Floor: Service lifecycle
#### Lifecycle check yourself
1. What starts a service?
2. What shuts it down?

### Ground Floor: Service logging
#### Logging check yourself
1. Why capture startup output?
2. Why capture shutdown output?

## M2 — Processes
### Ground Floor: Process state
#### Processes check yourself
1. What tracks a running process?
"""


class ResolutionTests(unittest.TestCase):
    def setUp(self):
        storage = tempfile.TemporaryDirectory()
        self.addCleanup(storage.cleanup)
        context = patch.dict(os.environ, {"GROUNDFLOOR_HOME": storage.name})
        context.start()
        self.addCleanup(context.stop)

    def engine(self):
        volume = g.parse_volume("practice.md", CURRICULUM)
        return g.Engine(volume, g.Store())

    def test_resume_empty_task_over_earlier_drafts_and_ignore_completed_pointer(self):
        engine = self.engine()
        first, second = engine.vol.modules[0].activities[:2]
        engine.save_draft(first, "Earlier answer")
        engine.activate_focus(second)
        self.assertFalse(engine.draft(second))

        restarted = self.engine()
        self.assertEqual(restarted.focus_task()[0].id, second.id)
        restarted.record(second, "An answer", 2)
        self.assertEqual(self.engine().focus_task()[0].id, first.id)

    def test_current_ground_floor_beats_other_activities_until_complete(self):
        engine = self.engine()
        first, second, another, _ = engine.vol.modules[0].activities
        self.assertEqual(first.ground_floor, second.ground_floor)
        self.assertNotEqual(first.ground_floor, another.ground_floor)
        engine.activate_focus(first)
        engine.save_draft(another, "A draft in another Ground Floor")
        engine.record(first, "First answer", 2)
        self.assertEqual(self.engine().focus_task()[0].id, second.id)

        restarted = self.engine()
        restarted.activate_focus(restarted.by_id[second.id])
        restarted.record(second, "Second answer", 2)
        self.assertEqual(self.engine().focus_task()[0].id, another.id)

    def test_deferred_draft_survives_restart_and_returns_after_other_work(self):
        engine = self.engine()
        first, second = engine.vol.modules[0].activities[:2]
        engine.activate_focus(first)
        engine.save_draft(first, "Unfinished answer")
        engine.defer_focus(first)

        restarted = self.engine()
        self.assertEqual(restarted.draft(first), "Unfinished answer")
        self.assertEqual(restarted.focus_task()[0].id, second.id)
        restarted.activate_focus(restarted.by_id[second.id])
        restarted.record(second, "One answer", 2)
        self.assertEqual(self.engine().focus_task()[0].id, first.id)

    def test_quick_and_review_resume_separately_from_ordinary_work(self):
        engine = self.engine()
        forward, quick, first_review, other_review = engine.vol.modules[0].activities
        engine.record(first_review, "First review answer", 2)
        engine.record(other_review, "Second review answer", 2)
        engine.activate_focus(forward)
        engine.activate_focus(quick, quick=True)
        engine.activate_focus(other_review, review=True)

        restarted = self.engine()
        self.assertEqual(restarted.focus_task()[0].id, forward.id)
        self.assertEqual(restarted.focus_task(quick=True)[0].id, quick.id)
        self.assertEqual(restarted.focus_task(review=True)[0].id, other_review.id)
        restarted.clear_focus(other_review, review=True)
        restarted.record(other_review, "Another review", 2, review=True)
        self.assertEqual(self.engine().focus_task(review=True)[0].id, first_review.id)

    def test_explicit_module_change_replaces_active_path(self):
        engine = self.engine()
        before, after = (module.activities[0] for module in engine.vol.modules)
        engine.activate_focus(before)
        engine.save_draft(before, "Remember me")
        engine.set_module(after.module)

        restarted = self.engine()
        self.assertEqual(restarted.focus_task()[0].id, after.id)
        self.assertEqual(restarted.draft(before), "Remember me")
