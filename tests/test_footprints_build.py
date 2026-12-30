"""Check what an exported blog includes, using isolated settings and caches."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

import yaml

ROOT = Path(__file__).resolve().parents[1]


class CalendarBuildTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.site = yaml.safe_load((ROOT / 'site.yaml').read_text(encoding='utf8'))
        self.site.pop('footprints', None)
        self.site.pop('github_username', None)
        for name in ('assets', 'templates', 'tools'):
            shutil.copytree(ROOT / name, self.root / name)
        for name in ('build.py', 'LICENSE'):
            shutil.copy2(ROOT / name, self.root / name)
        # A leftover script from an older theme must never leak into a new site.
        (self.root / 'assets/contributions.js').write_text('stale-data')
        self.calendar = self.root / 'dist/assets/contributions.js'

    def render(self, *args, **settings):
        (self.root / 'site.yaml').write_text(yaml.safe_dump({**self.site, **settings}), encoding='utf8')
        subprocess.run([sys.executable, '-B', 'build.py', *args], cwd=self.root,
                       check=True, capture_output=True, timeout=10)
        return (self.root / 'dist/about.html').read_text(encoding='utf8')

    def test_offline_demo_and_export(self):
        html = self.render('--zip', footprints=True, github_username='')
        self.assertIn('示例数据', html)
        self.assertNotIn('https://github.com/', html)
        with ZipFile(self.root / 'blog-static.zip') as archive:
            self.assertIn('assets/img/cloud-journey.webp', archive.namelist())
            self.assertIn('assets/fonts/OFL.txt', archive.namelist())
            self.assertIn('LICENSE.txt', archive.namelist())
            self.assertEqual(archive.read('assets/contributions.js'), self.calendar.read_bytes())
            self.assertNotIn(b'stale-data', self.calendar.read_bytes())
        self.assertFalse((self.root / '.cache').exists())

    def test_offline_account_change_and_opt_out(self):
        cache = self.root / '.cache'
        cache.mkdir()
        data = dict(user='Ink-Writer', start='2024-01-01', counts=[1] * 365)
        (cache / 'github-ink-writer.json').write_text(json.dumps(data))
        self.assertIn('https://github.com/Ink-Writer', self.render(github_username='Ink-Writer'))
        payload = self.calendar.read_text().removeprefix('window.githubCalendar=').strip().removesuffix(';')
        self.assertEqual(json.loads(payload), data)
        self.assertNotIn('Ink-Writer', self.render(github_username='New-Writer'))
        self.assertEqual(self.calendar.read_text().strip(), 'window.githubCalendar=null;')
        for config in ({}, {'footprints': False, 'github_username': 'Ink-Writer'}):
            html = self.render(**config)
            self.assertNotIn('footprints', html)
            self.assertNotIn('Ink-Writer', html)
            self.assertFalse(self.calendar.exists())
