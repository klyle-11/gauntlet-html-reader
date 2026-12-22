import contextlib
import io
import os
from argparse import Namespace
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

import groundfloor as g

PAGE = '<main data-title="M1 — Services"><h1>Services</h1><section><h2>Briefing</h2><p>{}</p></section></main>'
ARGS = Namespace(module=None, project=None, manifest=None, coding=None, theme=None)


def write_site(folder, *volumes, text='Keep it running.'):
    folder.mkdir(parents=True, exist_ok=True)
    for vid in volumes:
        (folder / f'vol-{vid}.html').write_text(
            f'<h1>Gauntlet {vid}</h1><ul><li class="card">\n<a href="{vid}-M1.html">M1</a></li></ul>', encoding='utf-8')
        (folder / f'{vid}-M1.html').write_text(PAGE.format(text), encoding='utf-8')


class LibraryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.app = self.root / 'curriculum' / 'groundfloor'
        self.app.mkdir(parents=True)
        for change in (patch.dict(os.environ, GROUNDFLOOR_HOME=str(self.root / 'home')),
                       patch.object(g, 'app_folder', lambda: self.app)):
            change.start()
            self.addCleanup(change.stop)
        self.store = g.Store()

    def titles(self):
        return [title for _, title in g.library(self.store)]

    def test_finds_the_nearest_site_and_new_volumes_in_it(self):
        self.assertEqual(self.titles(), [])
        site = self.app.parent / 'site'
        write_site(site, 'I')
        write_site(self.root, 'far')
        self.assertEqual(g.library(self.store), [(f'{site}::vol-I.html', 'Gauntlet I')])
        write_site(site, 'II')
        self.assertEqual(self.titles(), ['Gauntlet I', 'Gauntlet II'])

    def test_finds_pages_beside_the_app_and_markdown_without_a_site(self):
        docs = self.app.parent / 'docs'
        docs.mkdir()
        (docs / 'The_Gauntlet_X.md').write_text('\n# Gauntlet X\n## M1 — One\n', encoding='utf-8')
        (docs / 'notes.md').write_text('# Notes\n', encoding='utf-8')
        self.assertEqual(self.titles(), ['Gauntlet X'])
        (self.app.parent / 'VII-M82.html').write_text(PAGE.format('Text'), encoding='utf-8')
        self.assertEqual(self.titles(), ['VII-M82.html'])

    def test_remembered_copy_adds_only_volumes_the_surroundings_lack(self):
        site, copy = self.app.parent / 'site', self.root / 'download'
        write_site(site, 'I')
        write_site(copy, 'I', 'II')
        self.store.data['last'] = f'{copy}::vol-I.html'
        self.assertEqual(g.library(self.store), [(f'{site}::vol-I.html', 'Gauntlet I'),
                                                 (f'{copy}::vol-II.html', 'Gauntlet II')])

    def test_search_stops_at_the_home_folder(self):
        write_site(self.root, 'far')
        with patch.object(Path, 'home', return_value=self.app.parent):
            self.assertEqual(self.titles(), [])
        self.assertEqual(self.titles(), ['Gauntlet far'])

    def test_first_run_opens_the_only_volume_nearby(self):
        write_site(self.app.parent / 'site', 'I')
        self.assertEqual(g.prepare_engine(self.store, None, ARGS).vol.title, 'Gauntlet I')

    def test_moved_source_reopens_from_the_surroundings_with_progress(self):
        old = self.root / 'download'
        write_site(old, 'I')
        engine = g.prepare_engine(self.store, str(old / 'vol-I.html'), ARGS)
        first = engine.acts[0]
        engine.record(first, '', 3)
        shutil.rmtree(old)
        write_site(self.app.parent / 'site', 'I', 'II')
        engine = g.prepare_engine(g.Store(), None, ARGS)
        self.assertEqual(engine.vol.path, f"{self.app.parent / 'site'}::vol-I.html")
        self.assertTrue(engine.done(first.id))

    def test_state_changes_with_any_page_and_is_none_when_missing(self):
        site = self.app.parent / 'site'
        write_site(site, 'I')
        where = f'{site}::vol-I.html'
        before = g.source_state(where)
        self.assertEqual(before, g.source_state(where))
        (site / 'I-M1.html').write_text(PAGE.format('A longer page.'), encoding='utf-8')
        self.assertNotEqual(before, g.source_state(where))
        (site / 'vol-I.html').unlink()
        self.assertIsNone(g.source_state(where))
        self.assertIsNone(g.source_state(str(self.root / 'none.md')))

    def test_nothing_nearby_still_asks_for_a_path(self):
        with patch.object(Path, 'cwd', return_value=self.app), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit):
                g.find_volume(None, self.store)
