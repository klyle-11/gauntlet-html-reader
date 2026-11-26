import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as g


@unittest.skipUnless(importlib.util.find_spec('textual'), 'optional Textual dependency not installed')
class TUITests(unittest.IsolatedAsyncioTestCase):
    async def test_authored_sequence_resumes_draft_and_feedback_and_keeps_parent_open(self):
        from textual.widgets import Markdown, TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            examples = Path(__file__).resolve().parents[1] / 'examples'
            vol = g.open_volume(str(examples / 'services.md'))
            g.load_manifest(vol, examples / 'services.exercises.json')
            parent = next(a for a in vol.activities() if a.encounters)
            first = g.Engine(vol, g.Store())
            app = g.run_tui(first, 15, False, False)
            async with app.run_test(size=(70, 18)) as pilot:
                await pilot.pause()
                prompt = app.query_one('#prompt', Markdown)
                help_ = app.query_one('#help', Markdown)
                self.assertIn('Process or service?', prompt.source)
                self.assertNotIn('Predict the process listing', prompt.source)
                await pilot.press('f2')
                self.assertFalse(help_.has_class('shown'))
                await pilot.press('f5')
                self.assertIn('Original assignment', help_.source)
                await pilot.press('s', 'u', 'p', '3', 'ctrl+q')

            second = g.Engine(vol, g.Store())
            app = g.run_tui(second, 15, False, False)
            async with app.run_test(size=(70, 18)) as pilot:
                answer = app.query_one('#answer', TextArea)
                self.assertEqual(answer.text, 'sup3')
                await pilot.press('enter')
                self.assertEqual(app.mode, 'rate')
                self.assertIn('A supervisor can start', app.query_one('#help', Markdown).source)
                await pilot.press('ctrl+q')

            third = g.Engine(vol, g.Store())
            app = g.run_tui(third, 15, False, False)
            async with app.run_test(size=(70, 18)) as pilot:
                prompt = app.query_one('#prompt', Markdown)
                answer = app.query_one('#answer', TextArea)
                self.assertEqual(app.mode, 'rate')
                self.assertEqual(answer.text, 'sup3')
                await pilot.press('1')
                self.assertEqual(app.mode, 'done')
                self.assertNotIn('Predict the process listing', prompt.source)
                await pilot.press('k')
                self.assertIn('Predict the process listing', prompt.source)
                answer.load_text('It should show the shell executable.')
                await pilot.press('enter', '2', 'k')
                self.assertIn('Observe one running process', prompt.source)
                self.assertIn('Recorded the command name', prompt.source)
                await pilot.press('ctrl+s')
                self.assertEqual(app.mode, 'answer')
                answer.load_text('observed-shell')
                await pilot.press('ctrl+s', '1', 'k')
                self.assertIn('Observe one running process', prompt.source)
                self.assertEqual(answer.text, 'observed-shell')
                await pilot.press('ctrl+s', '3')
                self.assertEqual(app.mode, 'done')
                self.assertIsNone(third.encounter(parent))
                self.assertFalse(third.done(parent.id))
                self.assertTrue(third.ready(parent))
                await pilot.press('k')
                self.assertIn('Create the program file', prompt.source)
                await pilot.press('ctrl+q')

    async def test_practice_commands_resume_and_verify(self):
        from textual.widgets import Input, TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            a = g.Activity('M1.build.1', 'M1', 'Example', 'Build', 'implementation',
                           'Create a repeating program', 'Print the time repeatedly.',
                           criteria=['Prints repeatedly'], steps=[{'title': 'Add the loop'}], multiline=True)
            b = g.Activity('M1.recall.1', 'M1', 'Example', 'Check', 'recall',
                           'Check the interval', 'How often did it print?')
            vol = g.Volume('Example', 'example.md', [g.Module('M1', 'Example', [a, b])])
            eng = g.Engine(vol, g.Store())
            app = g.run_tui(eng, 15, True, False, True)
            async with app.run_test(size=(130, 45)) as pilot:
                await pilot.pause()
                self.assertEqual(eng.st['handoff']['id'], a.id)
                command = app.query_one('#command', Input)
                for text in ('b 3', 'next Check the interval', 'c 1', 'x'):
                    command.focus()
                    command.value = text
                    await pilot.press('enter')
                    await pilot.pause()
                self.assertEqual(eng.practice(a)['next'], 'Check the interval')
                self.assertIsNone(eng.objective(a)[0])
                answer = app.query_one('#answer', TextArea)
                answer.focus()
                await pilot.press('a')
                self.assertIn('a', answer.text)
                answer.load_text('Observed three timestamps spaced five seconds apart.')
                await pilot.press('ctrl+s')
                await pilot.pause()
                self.assertEqual(app.mode, 'rate')
                await pilot.click('#r3')
                await pilot.pause()
                self.assertTrue(eng.done(a.id))
                self.assertEqual(eng.item(a.id)['rating'], 2)  # blocked guidance was used
                self.assertEqual(app.mode, 'done')
                self.assertFalse(app.query_one('#more').display)
                await pilot.press('k')
                self.assertEqual(app.mode, 'done')
            eng.end_session()

    async def test_save_keeps_empty_objective_and_pasted_output(self):
        from textual.widgets import Input, TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            a = g.Activity('M1.test.1', 'M1', 'Example', 'Build', 'debugging', 'Find the error',
                           'Find why this fails.', multiline=True)
            vol = g.Volume('Example', 'example.md', [g.Module('M1', 'Example', [a])])
            eng = g.Engine(vol, g.Store())
            app = g.run_tui(eng, 5, True, False, True)
            async with app.run_test(size=(110, 40)) as pilot:
                await pilot.pause()
                app.query_one('#answer', TextArea).load_text('error: line 3\nsecond line')
                command = app.query_one('#command', Input)
                command.focus()
                command.value = 'd'
                await pilot.press('enter')
                await pilot.pause()
                self.assertEqual(app.query_one('#answer', TextArea).text, 'error: line 3\nsecond line')
                await pilot.press('ctrl+q')
            reloaded = g.Engine(vol, g.Store())
            self.assertEqual(reloaded.plan(5, one=True)[0][0].id, a.id)
            self.assertEqual(reloaded.draft(a), 'error: line 3\nsecond line')
            self.assertEqual(reloaded.objective(a)[0], '1')

    async def test_split_terminal_keeps_task_and_inputs_on_screen(self):
        from textual import events
        from textual.containers import VerticalScroll
        from textual.widgets import Input, TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            a = g.Activity('M1.split.1', 'M1', 'Example', 'Build', 'implementation',
                           'Build a small program', 'Prompt\n\n' * 25, multiline=True)
            vol = g.Volume('Example', 'example.md', [g.Module('M1', 'Example', [a])])
            eng = g.Engine(vol, g.Store())
            app = g.run_tui(eng, 5, True, False, True)
            async with app.run_test(size=(110, 40)) as pilot:
                await pilot.resize_terminal(70, 18)
                await pilot.pause()
                answer = app.query_one('#answer', TextArea)
                command = app.query_one('#command', Input)
                task = app.query_one('#task', VerticalScroll)
                for widget in (task, answer, command):
                    self.assertGreaterEqual(widget.region.height, 3)
                    self.assertLessEqual(widget.region.bottom, app.size.height - 1)
                self.assertTrue(answer.has_focus)
                app.post_message(events.Paste('line 1\nline 2'))
                await pilot.pause()
                self.assertEqual(answer.text, 'line 1\nline 2')
                await pilot.press('tab')
                self.assertTrue(command.has_focus)
                await pilot.press(*'next test', 'enter')
                await pilot.press('f8')
                await pilot.pause()
                self.assertEqual(eng.practice(a)['next'], 'test')
                self.assertGreater(task.scroll_y, 0)
                await pilot.press('shift+tab', 'shift+tab')
                self.assertTrue(task.has_focus)
                await pilot.press('home')
                await pilot.pause()
                self.assertEqual(task.scroll_y, 0)
                await pilot.press('ctrl+q')
            self.assertEqual(g.Engine(vol, g.Store()).draft(a), 'line 1\nline 2')

    async def test_skip_preserves_unsubmitted_practical_output(self):
        from textual.widgets import TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            a = g.Activity('M1.skip.1', 'M1', 'Example', 'Build', 'debugging',
                           'Find a failure', 'Prompt', multiline=True)
            vol = g.Volume('Example', 'example.md', [g.Module('M1', 'Example', [a])])
            eng = g.Engine(vol, g.Store())
            app = g.run_tui(eng, 5, True, False, True)
            async with app.run_test(size=(110, 40)) as pilot:
                app.query_one('#answer', TextArea).load_text('one\ntwo')
                await pilot.press('f4')
                self.assertEqual(app.mode, 'done')
                await pilot.press('ctrl+q')
            reloaded = g.Engine(vol, g.Store())
            self.assertEqual(reloaded.draft(a), 'one\ntwo')
            self.assertFalse(reloaded.done(a.id))

    async def test_lookup_pauses_and_only_reveals_next_prompt_on_request(self):
        from textual.widgets import Markdown, TextArea
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
                'GROUNDFLOOR_HOME': directory, 'GROUNDFLOOR_TEST_APP': '1'}):
            a = g.Activity('M1.lookup.1', 'M1', 'Example', 'Lookup', 'research',
                           'Look it up', 'Both lookups', lookups=['First lookup?', 'Second lookup?'])
            b = g.Activity('M1.recall.1', 'M1', 'Example', 'Check', 'recall',
                           'Recall', 'Third question?')
            vol = g.Volume('Example', 'example.md', [g.Module('M1', 'Example', [a, b])])
            eng = g.Engine(vol, g.Store())
            app = g.run_tui(eng, 15, False, False, True, quick=True)
            async with app.run_test(size=(110, 40)) as pilot:
                await pilot.pause()
                prompt = app.query_one('#prompt', Markdown)
                answer = app.query_one('#answer', TextArea)
                self.assertIn('First lookup?', prompt.source)
                self.assertNotIn('Second lookup?', prompt.source)
                self.assertFalse(app.query_one('#side').display)
                await pilot.press('enter')
                self.assertEqual(app.mode, 'answer')
                answer.load_text('First answer')
                await pilot.press('enter')
                self.assertEqual(app.mode, 'done')
                self.assertTrue(app.query_one('#quit').has_focus)
                self.assertIn('One lookup saved.', prompt.source)
                self.assertNotIn('Second lookup?', prompt.source)
                await pilot.press('k')
                self.assertIn('Second lookup?', prompt.source)
                self.assertNotIn('First lookup?', prompt.source)
                self.assertEqual(answer.text, '')
                answer.load_text('Second answer')
                await pilot.press('enter')
                self.assertTrue(eng.done(a.id))
                self.assertIn('First answer\n\nSecond answer', eng.st['notebook'][-1]['answer'])
                self.assertNotIn('Third question?', prompt.source)
                await pilot.press('k')
                self.assertIn('Third question?', prompt.source)
                self.assertFalse(eng.done(b.id))
                await pilot.press('ctrl+q')
