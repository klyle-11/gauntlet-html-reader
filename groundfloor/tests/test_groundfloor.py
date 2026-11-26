import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as g

CURRICULUM = '''# Practice
## M1 — Services
### Ground Floor
#### GF.1 — Service
**Build:** Write a program that repeats and a service that supervises it.

**Contract:**
- Prints a timestamp every five seconds.
- Restarts after failure.

**Done when:**
- Observe two timestamps and the service's restart counter.
'''


class PracticeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name)
        env = patch.dict(os.environ, {'GROUNDFLOOR_HOME': str(self.home)})
        env.start()
        self.addCleanup(env.stop)
        self.vol = g.parse_volume('practice.md', CURRICULUM)
        self.engine = g.Engine(self.vol, g.Store())
        self.a = next(a for a in self.vol.activities() if a.kind == 'execute')

    def verify(self, a=None, review=False):
        a = a or self.a
        self.engine.activate(a, review)
        for i in range(1, len(self.engine.criteria(a, review)) + 1):
            self.engine.practice_command(a, 'c ' + str(i), review)
        self.engine.practice_command(a, 'e Observed expected outputs in the lab.', review)

    def test_contract_and_completion_gate(self):
        self.assertEqual(len(self.a.criteria), 3)
        with self.assertRaises(ValueError):
            self.engine.record(self.a, 'I understand', 3)
        self.assertFalse(self.engine.done(self.a.id))
        self.verify()
        self.engine.record(self.a, '', 3)
        self.assertTrue(self.engine.done(self.a.id))
        self.assertIn('Observed expected outputs', self.engine.st['notebook'][-1]['answer'])

    def test_nested_objective_handoff_without_answer(self):
        self.engine.activate(self.a)
        for command in ('d', 'd 1', 'x', 'b 3', 'next Reduce the failing input', 'n Error occurs on empty input'):
            self.engine.practice_command(self.a, command)
        self.assertEqual(self.engine.objective(self.a)[0], '1.2')
        reloaded = g.Engine(self.vol, g.Store())
        self.assertEqual(reloaded.plan(5, one=True)[0][0].id, self.a.id)
        self.assertEqual(reloaded.objective(self.a)[0], '1.2')
        self.assertIn('Reduce the failing input', reloaded.practice_text(self.a))
        self.assertTrue(reloaded.practice(self.a)['blockers'])

    def test_steps_must_finish_before_assignment(self):
        self.verify()
        self.engine.practice_command(self.a, 'd')
        with self.assertRaises(ValueError):
            self.engine.record(self.a, '', 3)
        for _ in range(4):
            self.engine.practice_command(self.a, 'x')
        self.engine.record(self.a, '', 3)
        self.assertTrue(self.engine.done(self.a.id))

    def test_legacy_state_and_parser_ids(self):
        expected = json.loads((Path(__file__).parent / 'fixtures' / 'legacy_activity_ids.json').read_text())
        for name, ids in expected.items():
            volume = g.open_volume(str(Path(__file__).parent / 'fixtures' / name))
            self.assertEqual(list(volume.by_id()), ids)
        legacy = {'volumes': {self.vol.title: {'items': {self.a.id: {'status': 'done'}},
                                           'drafts': {}, 'sessions': [], 'notebook': []}}}
        (self.home / 'state.json').write_text(json.dumps(legacy))
        reloaded = g.Engine(self.vol, g.Store())
        self.assertTrue(reloaded.done(self.a.id))
        self.assertEqual(reloaded.st['practice'], {})

    def test_manifest_metadata_separate_from_progress(self):
        path = self.home / 'exercises.json'
        path.write_text(json.dumps({'version': 1, 'activities': {self.a.id: {
            'kind': 'implementation', 'skills': ['Shell'], 'steps': [
                {'title': 'Make it repeat', 'steps': [{'title': 'Print a timestamp'}]}]}}}))
        g.load_manifest(self.vol, path)
        self.engine.practice_command(self.a, 'd')
        self.engine.practice_command(self.a, 'd 1.1')
        self.assertNotIn('steps', self.a.steps[0]['steps'][0])
        self.assertEqual(self.a.kind, 'implementation')
        self.assertEqual(self.engine.objective(self.a)[0], '1.1.1')
        path.write_text('{"version": 1, "activities": {"bad-id": {}}}')
        with self.assertRaisesRegex(ValueError, 'unknown activity ID'):
            g.load_manifest(self.vol, path)

    def test_reviews_get_fresh_checks_and_preserve_original(self):
        self.verify()
        self.engine.record(self.a, '', 3)
        self.engine.activate(self.a, True)
        self.assertTrue(self.engine.ready(self.a, True))
        self.engine.record(self.a, 'Still debugging', 1, True)
        self.assertTrue(self.engine.done(self.a.id))
        self.assertTrue(self.engine.plan(5, one=True)[0][1])
        self.verify(review=True)
        self.engine.record(self.a, '', 3, True)
        self.assertTrue(self.engine.ready(self.a, True))
        self.assertTrue(self.engine.practice(self.a)['checks'])

    def test_scheduler_reserves_forward_progress_and_caps_reviews(self):
        self.engine.st['items'][self.a.id] = {'status': 'done', 'due': '2000-01-01'}
        plan = self.engine.plan(15)
        self.assertFalse(plan[0][1])
        self.assertLessEqual(sum(review for _, review in plan), 1)
        self.assertTrue(any(review for _, review in plan))
        self.assertEqual(len(self.engine.plan(5, one=True)), 1)
        self.assertTrue(self.engine.plan(0))

    def test_resumed_review_uses_normal_sessions_review_slot(self):
        other = g.Activity('M1.earlier.1', 'M1', 'Services', 'Build', 'debugging',
                           'Earlier task', 'Find a failure')
        forward = g.Activity('M1.forward.1', 'M1', 'Services', 'Build', 'implementation',
                             'Next task', 'Make a change')
        self.vol.modules[0].activities.extend([other, forward])
        engine = g.Engine(self.vol, g.Store())
        engine.st['items'][self.a.id] = {'status': 'done', 'due': '2001-01-01'}
        engine.st['items'][other.id] = {'status': 'done', 'due': '2000-01-01'}
        engine.activate(self.a, True)
        plan = engine.plan(0)
        self.assertEqual(plan[0], (self.a, True))
        self.assertEqual([a for a, review in plan if review], [self.a])
        self.assertIn((forward, False), plan)

    def test_guided_work_is_not_independent(self):
        self.verify()
        self.engine.hint_used(self.a, 1)
        self.engine.record(self.a, '', 3)
        self.assertEqual(self.engine.item(self.a.id)['rating'], 2)

    def test_both_uploaded_html_pages_import_standalone(self):
        for path in (Path(__file__).parent / 'fixtures').glob('*.html'):
            where, module = g.find_volume(str(path), g.Store())
            vol = g.open_volume(where)
            self.assertTrue(list(vol.activities()))
            if path.name == 'VII-M82.html':
                self.assertEqual(vol.modules[0].id, 'M82')
                slowwalk = [a for a in vol.activities() if 'slow-walk' in a.id]
                self.assertTrue(slowwalk[0].criteria)

    def test_changed_requirements_invalidate_old_checks(self):
        self.verify()
        self.engine.practice_command(self.a, 'd')
        self.engine.practice_command(self.a, 'x')
        self.a.criteria = ['A new observable requirement']
        self.assertTrue(self.engine.ready(self.a))
        self.assertEqual(self.engine.practice(self.a)['checks'], {})
        self.assertEqual(self.engine.practice(self.a)['steps'], [])
        self.assertIn('Observed expected outputs', self.engine.practice(self.a)['evidence'])

    def test_reading_does_not_demonstrate_practical_skill(self):
        self.a.skills = ['Services']
        reading = g.Activity('M1.read.1', 'M1', 'Services', 'Intro', 'read', 'Intro', 'Read about services', skills=['Services'])
        self.vol.modules[0].activities.append(reading)
        self.engine.acts.append(reading)
        self.engine.record(reading, 'Understood', 3)
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            g.print_skills(self.engine)
        self.assertIn('Services: Not demonstrated', output.getvalue())

    def test_full_site_and_zip_import_keep_activity_ids(self):
        import zipfile
        fixture = Path(__file__).parent / 'fixtures' / 'VII-M82.html'
        root = self.home / 'site'
        root.mkdir()
        (root / fixture.name).write_text(fixture.read_text())
        (root / 'vol-VII.html').write_text('<h1>Volume VII</h1><ul><li class="card"><a href="VII-M82.html">M82</a></li></ul>')
        volume = g.open_volume(str(root) + '::vol-VII.html')
        expected = json.loads((fixture.parent / 'legacy_activity_ids.json').read_text())[fixture.name]
        self.assertEqual(list(volume.by_id()), expected)
        archive = self.home / 'site.zip'
        with zipfile.ZipFile(archive, 'w') as zipped:
            for file in root.iterdir():
                zipped.write(file, file.name)
        self.assertEqual(list(g.open_volume(str(archive) + '::vol-VII.html').by_id()), expected)

    def test_incomplete_rating_preserves_output_for_resumption(self):
        self.engine.activate(self.a)
        self.engine.record(self.a, 'error: empty input fails', 1)
        self.assertEqual(self.engine.draft(self.a), 'error: empty input fails')
        self.assertFalse(self.engine.done(self.a.id))

    def test_plain_practice_can_resume_without_narration(self):
        with patch('builtins.input', side_effect=['d', 'x', 'next Add the loop', 's', '']), contextlib.redirect_stdout(io.StringIO()):
            result = g.Plain(self.engine, g.Ink()).run_practice(self.a)
        self.assertEqual(result, 'save')
        self.assertEqual(self.engine.objective(self.a)[0], '2')
        self.assertEqual(self.engine.practice(self.a)['next'], 'Add the loop')


if __name__ == '__main__':
    unittest.main()
