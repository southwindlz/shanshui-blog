"""Exercise the writer using a throwaway blog, never the real posts/."""
import http.client
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]
POST = dict(title='测试文章甲', date='2026-01-02', category='示例分类', cover='winter',
            summary='测试摘要甲', body='## 第一节\n\n**正文甲**\n\n<script>alert(1)</script>')


class WriterTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / 'tools').mkdir()
        for name in ['writer.py', 'tools/writer.html']:
            shutil.copy2(ROOT / name, self.root / name)
        self.builder = self.root / 'build.py'
        self.builder.write_text("from pathlib import Path\nPath('built').touch()")
        server = subprocess.Popen([sys.executable, 'writer.py', '--port', '0'], cwd=self.root,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.addCleanup(server.stdout.close)
        self.addCleanup(server.wait, 5)
        self.addCleanup(server.terminate)
        origin = server.stdout.readline().strip().rstrip('/')
        self.port = int(origin.rsplit(':', 1)[1])
        self.headers = {'Origin': origin, 'Content-Type': 'application/json'}
        status, text = self.request('/')
        self.assertEqual(status, 200)
        token = re.search(r'name="writer-token" content="([^"]+)"', text).group(1)
        self.headers['X-Writer-Token'] = token

    def request(self, path, data=None, **headers):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=8)
        try:
            conn.request('GET' if data is None else 'POST', path, None if data is None else json.dumps(data),
                         {**self.headers, **headers})
            response = conn.getresponse()
            return response.status, response.read().decode()
        finally:
            conn.close()

    def test_validation(self):
        self.assertEqual(self.request('/writer.py')[0], 404)
        self.assertEqual(self.request('/assets/img/../../writer.py')[0], 404)
        for headers in [{'Host': 'other'}, {'Origin': 'https://other'}, {'X-Writer-Token': 'wrong'}]:
            self.assertEqual(self.request('/save', POST, **headers)[0], 403)
        for key, value in [('date', '2026-02-31'), ('cover', '../tea'), ('title', ' '), ('body', 3)]:
            self.assertEqual(self.request('/save', {**POST, key: value})[0], 400)
        self.assertFalse((self.root / 'posts').exists())

    def test_preview(self):
        status, payload = self.request('/preview', POST)
        self.assertEqual(status, 200)
        html = json.loads(payload)['html']
        self.assertIn('<strong>正文甲</strong>', html)
        self.assertNotIn('<script>', html)
        self.assertFalse((self.root / 'posts').exists())

    def use_real_builder(self):
        # Start with the project's actual layout and assets but no user posts.
        for name in ('assets', 'templates'):
            shutil.copytree(ROOT / name, self.root / name)
        for name in ('build.py', 'site.yaml', 'LICENSE'):
            shutil.copy2(ROOT / name, self.root / name)

    def test_first_save_builds_readable_static_blog(self):
        self.use_real_builder()
        status, payload = self.request('/save', POST)
        self.assertEqual(status, 200)
        result = json.loads(payload)
        self.assertTrue(result['built'])
        raw = (self.root / 'posts' / result['file']).read_text(encoding='utf-8')
        _, fields, body = raw.split('---', 2)
        self.assertEqual({**yaml.safe_load(fields), 'body': body.strip()}, POST)
        dist = self.root / 'dist'
        [article] = dist.glob('post-*.html')
        for page in ('index.html', 'archive.html'):
            self.assertIn(f'href="{article.name}"', (dist / page).read_text(encoding='utf-8'))
        html = article.read_text(encoding='utf-8')
        self.assertIn(f"<h1>{POST['title']}</h1>", html)
        self.assertIn('<strong>正文甲</strong>', html)
        self.assertNotIn('<script>alert(1)</script>', html)
        self.assertIn('assets/img/winter.webp', html)
        self.assertTrue((dist / 'assets/img/winter.webp').is_file())
        self.assertEqual((dist / 'LICENSE.txt').read_bytes(), (ROOT / 'LICENSE').read_bytes())
        self.assertFalse((dist / 'writer.py').exists())
        self.assertFalse((dist / 'posts').exists())

    def test_draft_removed_from_rebuilt_pages_and_search(self):
        self.use_real_builder()
        status, payload = self.request('/save', POST)
        self.assertEqual(status, 200)
        source = self.root / 'posts' / json.loads(payload)['file']
        dist = self.root / 'dist'
        [published] = dist.glob('post-*.html')
        article = source.read_text(encoding='utf-8')
        source.write_text(article.replace('---\n', '---\ndraft: true\n', 1), encoding='utf-8')
        subprocess.run([sys.executable, 'build.py'], cwd=self.root, check=True,
                       stdout=subprocess.DEVNULL, timeout=30)
        self.assertTrue(source.is_file())
        self.assertFalse(published.exists())
        self.assertTrue((dist / 'index.html').is_file())
        for page in dist.glob('*.html'):
            html = page.read_text(encoding='utf-8')
            for text in (POST['title'], POST['summary'], '正文甲', published.name):
                self.assertNotIn(text, html, page.name)

    def test_creates_new_files_and_preserves_source_on_build_failure(self):
        for expected in (True, False):
            if not expected:
                self.builder.write_text("raise SystemExit(1)")
            status, payload = self.request('/save', POST)
            result = json.loads(payload)
            self.assertEqual(status, 200)
            self.assertEqual(result['built'], expected)
            self.assertTrue((self.root / 'built').exists())
            content = (self.root / 'posts' / result['file']).read_text()
            _, fields, body = content.split('---', 2)
            self.assertEqual({**yaml.safe_load(fields), 'body': body.strip()}, POST)
        self.assertEqual(len(list((self.root / 'posts').glob('*.md'))), 2)


if __name__ == '__main__':
    unittest.main()
