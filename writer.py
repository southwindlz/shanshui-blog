#!/usr/bin/env python3
"""Loopback-only Markdown editor. Keep this tool outside dist/."""
import argparse
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import subprocess
import sys
import threading

from markdown_it import MarkdownIt
import yaml

ROOT = Path(__file__).resolve().parent
COVERS = ('winter', 'spring', 'summer', 'autumn', 'pine', 'tea', 'maple')
IMAGES = {f'/assets/img/{key}.webp': ROOT / 'assets' / 'img' / f'{key}.webp' for key in COVERS}
TOKEN = secrets.token_urlsafe(32)
SAVE_LOCK = threading.Lock()


def render_preview(body):
    # Don't let an uncommitted draft make third-party image requests.
    md = MarkdownIt('commonmark', {'html': False, 'breaks': True}).enable('table')
    return md.disable(['image', 'link', 'autolink']).render(body)


def save(data):
    limits = {'title': 90, 'category': 18, 'summary': 180, 'date': 10, 'cover': 6}
    info = {}
    for key, limit in limits.items():
        text = data.get(key)
        if not isinstance(text, str) or not text.strip() or len(text) > limit:
            raise ValueError
        info[key] = text.strip()
    if info['cover'] not in COVERS or date.fromisoformat(info['date']).isoformat() != info['date']:
        raise ValueError
    body = data['body']
    if not body.strip():
        raise ValueError
    source = '---\n' + yaml.safe_dump(info, allow_unicode=True, sort_keys=False) + '---\n\n' + body
    with SAVE_LOCK:
        posts = ROOT / 'posts'
        posts.mkdir(exist_ok=True)
        name = f"post-{info['date']}-{secrets.token_hex(6)}.md"
        # Never replace a draft or an existing post, even on a name collision.
        with (posts / name).open('x', encoding='utf-8') as stream:
            stream.write(source if source.endswith('\n') else source + '\n')
        try:
            subprocess.run([sys.executable, 'build.py'], cwd=ROOT, check=True, timeout=90)
        except (OSError, subprocess.SubprocessError):
            return {'file': name, 'built': False}
    return {'file': name, 'built': True}


class Writer(BaseHTTPRequestHandler):
    reader_url = 'http://127.0.0.1:4386/'

    @property
    def host(self):
        return f'127.0.0.1:{self.server.server_port}'

    def reply(self, data, status=200, mime='application/json; charset=utf-8', nonce=''):
        if isinstance(data, dict):
            data = json.dumps(data, ensure_ascii=False)
        if isinstance(data, str):
            data = data.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        if nonce:
            self.send_header('Content-Security-Policy',
                "default-src 'none'; img-src 'self'; connect-src 'self'; "
                f"script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; "
                "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get('Host') != self.host:
            return self.reply({}, 403)
        if self.path == '/favicon.ico':
            return self.reply(b'', 204)
        if self.path == '/':
            nonce = secrets.token_urlsafe(20)
            page = (ROOT / 'tools' / 'writer.html').read_text(encoding='utf-8')
            page = page.replace('@@TOKEN@@', TOKEN).replace('@@NONCE@@', nonce)
            page = page.replace('@@READER_URL@@', self.reader_url)
            return self.reply(page, mime='text/html; charset=utf-8', nonce=nonce)
        if self.path in IMAGES and IMAGES[self.path].is_file() and not IMAGES[self.path].is_symlink():
            return self.reply(IMAGES[self.path].read_bytes(), mime='image/webp')
        self.reply({}, 404)

    def do_POST(self):
        if (self.headers.get('Host') != self.host
                or self.headers.get('Origin') != f'http://{self.host}'
                or self.headers.get('X-Writer-Token') != TOKEN):
            return self.reply({}, 403)
        if self.path not in ('/preview', '/save'):
            return self.reply({}, 404)
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 1024 * 1024 or self.headers.get_content_type() != 'application/json':
                raise ValueError
            data = json.loads(self.rfile.read(size).decode('utf-8'))
            body = data['body']
            if not isinstance(body, str) or len(body) > 100000:
                raise ValueError
            if self.path == '/preview':
                return self.reply({'html': render_preview(body)})
            self.reply(save(data))
        except (TypeError, ValueError, KeyError, RecursionError):
            self.reply({'error': '请检查各项内容、日期和字数。'}, 400)
        except OSError:
            self.reply({'error': '文件写入失败，请保留草稿并检查本地目录。'}, 500)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='山水博客 · 本地写作')
    parser.add_argument('--port', type=int, default=4387)
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', args.port), Writer) as server:
        print(f'http://127.0.0.1:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
