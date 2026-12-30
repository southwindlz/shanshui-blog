"""Test calendar parsing and account isolation without contacting GitHub."""
from contextlib import redirect_stderr
from datetime import datetime, timedelta, timezone
from io import BytesIO, StringIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools import contributions


TODAY = datetime.now(timezone.utc).date()
START = TODAY - timedelta(days=367)
USER = 'Example-Artist'
DATA = dict(user=USER, start=START.isoformat(), counts=[0, 1] + [0] * 365 + [1001])


def page(user=USER):
    parts = ['<h2 id="js-contribution-activity-description">1,002\n contributions in the last year</h2>',
             f'<div data-graph-url="/users/{user}/contributions" '
             f'data-from="{START} 00:00:00 UTC" data-to="{TODAY} 23:59:59 UTC">']
    for weekday in range(7):
        for i in range(weekday, 368, 7):
            day = START + timedelta(days=i)
            label = {1: '1 contribution', 367: '1,001 contributions'}.get(i, 'No contributions')
            parts.append(f'<td id="c{i}" data-date="{day}"></td>'
                         f'<tool-tip for="c{i}">{label} on {day:%B %d}.</tool-tip>')
    return ''.join(parts) + '</div>'


class CalendarTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / 'calendar'
        self.cache = self.folder / 'github-example-artist.json'
        request = patch.object(contributions, 'urlopen')
        self.fetch = request.start()
        self.addCleanup(request.stop)
        self.log = StringIO()
        stderr = redirect_stderr(self.log)
        stderr.__enter__()
        self.addCleanup(stderr.__exit__, None, None, None)

    def test_username(self):
        for valid in ('1', 'x' * 39, 'ABC-123-xyz'):
            self.assertEqual(contributions.validate_username(valid), valid)
        for invalid in ('', 'a' * 40, '-abc', 'abc-', 'a--b', 'abc\n', 'a_b', '../a', '名字', None, 9):
            with self.subTest(username=invalid), self.assertRaises(ValueError):
                contributions.load_calendar(invalid, self.folder, refresh=True)
        self.fetch.assert_not_called()

    def test_offline_by_default_and_account_isolation(self):
        self.assertIsNone(contributions.load_calendar(USER, self.folder))
        self.assertFalse(self.folder.exists())
        self.fetch.assert_not_called()
        self.fetch.return_value = BytesIO(page().encode())
        self.assertEqual(contributions.load_calendar(USER, self.folder, refresh=True), DATA)
        self.assertEqual(self.fetch.call_args.args[0].full_url,
                         f'https://github.com/users/{USER}/contributions')
        self.assertEqual(json.loads(self.cache.read_text()), DATA)
        self.assertIsNone(contributions.load_calendar('Other-Artist', self.folder))
        self.assertEqual(contributions.load_calendar(USER.lower(), self.folder),
                         {**DATA, 'user': USER.lower()})
        self.fetch.assert_called_once()
        self.fetch.return_value = BytesIO(page('other-artist').encode())
        other = contributions.load_calendar('Other-Artist', self.folder, refresh=True)
        self.assertEqual(other, {**DATA, 'user': 'Other-Artist'})
        self.assertEqual(contributions.load_calendar(USER, self.folder), DATA)
        self.assertEqual(len(list(self.folder.glob('*.json'))), 2)

    def test_refresh_failure_retains_only_matching_valid_cache(self):
        self.folder.mkdir()
        previous = {**DATA, 'start': (START - timedelta(days=1)).isoformat()}
        self.cache.write_text(json.dumps(previous))
        html = page()
        for invalid in [
            '', page('another'), html.replace(f'data-to="{TODAY}', f'data-to="{TODAY - timedelta(days=1)}'),
            html.replace(f'data-date="{TODAY}', f'data-date="{START}'),
            html.replace('for="c0"', 'for="unknown"'),
            html.replace('1 contribution on', 'unknown contributions on'),
            html.replace('1,002', '1,003'),
        ]:
            self.fetch.return_value = BytesIO(invalid.encode())
            self.assertEqual(contributions.load_calendar(USER, self.folder, refresh=True), previous)
            self.assertEqual(json.loads(self.cache.read_text()), previous)
        self.fetch.side_effect = TimeoutError('timeout')
        self.assertIsNone(contributions.load_calendar('Other-Artist', self.folder, refresh=True))
        self.assertEqual(contributions.load_calendar(USER, self.folder, refresh=True), previous)
        self.assertIn('timeout', self.log.getvalue())

    def test_invalid_cache_never_published(self):
        self.folder.mkdir()
        for n in (365, 371):
            valid = dict(user=USER, start=(TODAY - timedelta(days=n)).isoformat(), counts=[0] * n)
            self.cache.write_text(json.dumps(valid))
            self.assertEqual(contributions.load_calendar(USER, self.folder), valid)
        for invalid in [
            {'user': 'other'}, {'start': None}, {'start': 'not a date'}, {'extra': 1},
            {'start': TODAY.isoformat()}, {'counts': [1] * 364}, {'counts': [0] * 372},
            *({'counts': [0] * 367 + [v]} for v in (True, -1, 2**53, 1.5, '0', None)),
        ]:
            with self.subTest(field=next(iter(invalid))):
                self.cache.write_text(json.dumps({**DATA, **invalid}))
                self.assertIsNone(contributions.load_calendar(USER, self.folder))
        self.cache.write_bytes(b'{')
        self.assertIsNone(contributions.load_calendar(USER, self.folder))
        self.fetch.assert_not_called()

    def test_failed_cache_replace_preserves_existing_file(self):
        self.folder.mkdir()
        self.cache.write_bytes(b'old')
        self.fetch.return_value = BytesIO(page().encode())
        with patch.object(Path, 'replace', side_effect=OSError('replace failed')):
            self.assertEqual(contributions.load_calendar(USER, self.folder, refresh=True), DATA)
        self.assertEqual(self.cache.read_bytes(), b'old')
        self.assertEqual(list(self.folder.iterdir()), [self.cache])
        self.assertIn('replace failed', self.log.getvalue())


if __name__ == '__main__':
    unittest.main()
