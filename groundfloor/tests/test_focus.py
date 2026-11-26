import contextlib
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
#### GF.1 — Start a service
**Build:** Make a small program that prints a startup message.

#### GF.2 — Lookup repository behavior
**Look up:**

- When does the service start?
- What happens after a program stops?

#### GF.3 — Check yourself

1. Why record a startup message?
2. What can a shutdown message tell you?
"""


class FocusTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.volume_path = Path(temp.name) / "practice.md"
        self.volume_path.write_text(CURRICULUM, encoding="utf-8")
        env = patch.dict(os.environ, {"GROUNDFLOOR_HOME": temp.name})
        env.start()
        self.addCleanup(env.stop)

    def engine(self):
        return g.Engine(g.open_volume(str(self.volume_path)), g.Store())

    def launch(self, responses, *args):
        output = io.StringIO()
        with patch("builtins.input", side_effect=responses) as ask, contextlib.redirect_stdout(output):
            g.main([str(self.volume_path), *args])
        return output.getvalue(), ask.call_args_list

    def test_default_plain_pauses_after_one_task_without_preview(self):
        output, prompts = self.launch(["c 1", "Observed a startup message.", "", "3", ""])
        self.assertIn("Make a small program that prints a startup message.", output)
        self.assertIn("Progress saved.", output)
        self.assertNotIn("Lookup repository behavior", output)
        self.assertNotIn("Why record a startup message?", output)
        self.assertEqual(len(prompts), 5)
        self.assertIn("Show one more?", prompts[-1].args[0])

        engine = self.engine()
        self.assertTrue(engine.done("M1.gf-1-start-a-service.execute.1"))
        self.assertFalse(engine.done("M1.gf-2-lookup-repository-behav.research.1"))

    def test_lookup_resumes_next_item_under_the_same_id(self):
        first, prompts = self.launch(["The supervisor starts the service.", ""], "--quick")
        self.assertIn("When does the service start?", first)
        self.assertNotIn("What happens after a program stops?", first)
        self.assertEqual(len(prompts), 2)

        engine = self.engine()
        activity, _ = engine.focus_task(quick=True)
        self.assertEqual(activity.id, "M1.gf-2-lookup-repository-behav.research.1")
        self.assertFalse(engine.done(activity.id))

        second, prompts = self.launch(["It may restart according to its policy.", ""], "--quick")
        self.assertNotIn("When does the service start?", second)
        self.assertIn("What happens after a program stops?", second)
        self.assertNotIn("Why record a startup message?", second)
        self.assertEqual(len(prompts), 2)

        reloaded = self.engine()
        self.assertTrue(reloaded.done(activity.id))
        note = reloaded.st["notebook"][-1]
        self.assertEqual(note["id"], activity.id)
        self.assertEqual(note["answer"], "The supervisor starts the service.\n\nIt may restart according to its policy.")

    def test_previous_lookup_completion_is_still_recognized(self):
        engine = self.engine()
        lookup, _ = engine.focus_task(quick=True)
        engine.record(lookup, "Earlier notes from the grouped lookup.", 2)

        reloaded = self.engine()
        self.assertTrue(reloaded.done(lookup.id))
        self.assertEqual(reloaded.focus_task(quick=True)[0].kind, "recall")
        self.assertEqual(reloaded.st["notebook"][-1]["answer"], "Earlier notes from the grouped lookup.")

    def test_quick_question_preserves_active_practical_handoff(self):
        engine = self.engine()
        practical, _ = engine.focus_task()
        engine.activate(practical)
        engine.practice_command(practical, "next Try a single startup")
        engine.save_draft(practical, "Pending test output")
        lookup, _ = engine.focus_task(quick=True)
        for reply in ("The supervisor starts it.", "It may restart."):
            engine.submit_short_answer(lookup, reply)

        output, prompts = self.launch(["It confirms the task began.", ""], "--quick")
        self.assertIn("Why record a startup message?", output)
        self.assertNotIn("What can a shutdown message tell you?", output)
        self.assertNotIn("Make a small program", output)
        self.assertEqual(len(prompts), 2)

        reloaded = self.engine()
        self.assertEqual(reloaded.focus_task()[0].id, practical.id)
        self.assertEqual(reloaded.practice(practical)["next"], "Try a single startup")
        self.assertEqual(reloaded.draft(practical), "Pending test output")
        self.assertEqual(reloaded.st["notebook"][-1]["answer"], "It confirms the task began.")
