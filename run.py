#!/usr/bin/env python3
"""Run the local reader and writer in the foreground."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import threading
import sys
import subprocess
import argparse
import webbrowser
from writer import Writer

ROOT = Path(__file__).resolve().parent
class Reader(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'dist'), **kwargs)

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control','no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        super().end_headers()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='打开山水博客本地预览和写作页')
    parser.add_argument('--open', action='store_true', help='同时打开预览页')
    parser.add_argument('--port', type=int, default=4386, help='阅读端口，默认 4386')
    parser.add_argument('--writer-port', type=int, default=4387, help='写作端口，默认 4387')
    args = parser.parse_args()
    if not all(0 <= port <= 65535 for port in (args.port, args.writer_port)):
        parser.error('端口范围为 0 到 65535')
    if args.port and args.port == args.writer_port:
        parser.error('请为阅读和写作选择不同的端口')
    subprocess.run([sys.executable, 'build.py'], cwd=ROOT, check=True)
    with (ThreadingHTTPServer(('127.0.0.1', args.port), Reader) as front,
          ThreadingHTTPServer(('127.0.0.1', args.writer_port), Writer) as editor):
        Writer.reader_url = f'http://127.0.0.1:{front.server_port}/'
        threading.Thread(target=editor.serve_forever, daemon=True).start()
        print(f'本机预览 {Writer.reader_url}   写作 http://127.0.0.1:{editor.server_port}/   Ctrl+C 退出', flush=True)
        if args.open:
            webbrowser.open(Writer.reader_url)
        try:
            front.serve_forever()
        except KeyboardInterrupt:
            editor.shutdown()
