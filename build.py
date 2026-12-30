#!/usr/bin/env python3
"""Build a portable static blog. Only reader-facing assets and pages go into dist."""
from datetime import date, datetime
from pathlib import Path
from collections import Counter
from itertools import groupby
import re
import shutil
import tempfile
import os
import sys
import zipfile
from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from markdown_it import MarkdownIt
from markupsafe import Markup
import yaml

ROOT = Path(__file__).resolve().parent
SITE = yaml.safe_load((ROOT / 'site.yaml').read_text(encoding='utf8'))
env = Environment(loader=FileSystemLoader(ROOT / 'templates'), autoescape=select_autoescape(['html']),
                  undefined=StrictUndefined, trim_blocks=True, lstrip_blocks=True)
md = MarkdownIt('commonmark', {'html': False, 'breaks': True}).enable('table')
seasons = [('spring', '春', '桃花春渡'), ('summer', '夏', '青山新雨'),
           ('autumn', '秋', '霜林晚照'), ('winter', '冬', '寒江初雪')]
covers = {k: name for k, _, name in seasons}
covers.update(pine='松径踏雪', tea='窗下闲茶', maple='枫林古寺')
links = [('index', '首页'), ('archive', '归档'), ('gallery', '画廊'), ('about', '关于')]


def table_cell(renderer, tokens, idx, options, env):
    # The public site loads styles only from its own stylesheet.
    token = tokens[idx]
    align = token.attrs.pop('style', '').removeprefix('text-align:').strip()
    if align in ('left', 'center', 'right'):
        token.attrSet('class', 'align-' + align)
    return renderer.renderToken(tokens, idx, options, env)


for cell in ('td_open', 'th_open'):
    md.add_render_rule(cell, table_cell)


def article(path):
    raw = path.read_text(encoding='utf-8-sig')
    if not raw.startswith('---\n') or '\n---\n' not in raw[4:]:
        raise ValueError(f'{path.name} 缺少文章信息')
    front, body = raw[4:].split('\n---\n', 1)
    info = yaml.safe_load(front)
    if not isinstance(info, dict):
        raise ValueError(f'{path.name} 缺少文章信息')
    if info.get('draft', False):
        return None
    if not re.fullmatch('[a-z0-9][a-z0-9-]*', path.stem):
        raise ValueError(f'{path.name} 请使用英文小写字母、数字和连字符作为文件名')
    if not body.strip() or not all(isinstance(info.get(key), str) and info[key].strip()
            for key in ('title', 'category', 'summary', 'cover')) or info['cover'] not in covers:
        raise ValueError(f'{path.name} 缺少内容或封面名称无效')
    try:
        d = date.fromisoformat(str(info.get('date', '')))
    except ValueError as error:
        raise ValueError(f'{path.name} 请填写有效日期，例如 2026-03-20') from error
    return dict(title=info['title'], category=info['category'], summary=info['summary'],
                cover=info['cover'], date=d, url='post-'+path.stem+'.html',
                html=Markup(md.render(body)), body=body,
                minutes=max(1, (len(re.sub(r'\s', '', body)) + 349) // 350))


def build():
    posts = [p for p in map(article, sorted((ROOT / 'posts').glob('*.md'))) if p]
    posts.sort(key=lambda p: (p['date'], p['url']), reverse=True)
    categories = Counter(p['category'] for p in posts)
    groups = [(year, list(items)) for year, items in groupby(posts, key=lambda x: x['date'].year)]
    missing = [key for key in covers if not (ROOT / 'assets/img' / f'{key}.webp').is_file()]
    if missing:
        raise FileNotFoundError('缺少图片 ' + ', '.join(missing))
    with tempfile.TemporaryDirectory(dir=ROOT, prefix='.build-') as temp:
        out = Path(temp) / 'new'
        shutil.copytree(ROOT / 'assets', out / 'assets', ignore=shutil.ignore_patterns('.*'))
        shutil.copy2(ROOT / 'LICENSE', out / 'LICENSE.txt')
        def page(name, template, title, **kwargs):
            html = env.get_template(template + '.html').render(site=SITE, page=template,
                title=title, posts=posts, groups=groups, categories=categories, seasons=seasons,
                covers=covers, nav=links, year=datetime.now().year, **kwargs)
            (out / name).write_text(html, encoding='utf8')
        for name, label in links:
            page(name+'.html', name, label)
        for i, item in enumerate(posts):
            page(item['url'], 'post', item['title'], item=item,
                 newer=posts[i-1] if i > 0 else None, older=posts[i+1] if i+1 < len(posts) else None)
        # Only replace a previously built directory. A failed render leaves the old site intact.
        dest = ROOT / 'dist'
        if dest.is_symlink() or (dest.exists() and not (dest / 'assets/blog.css').is_file()):
            raise RuntimeError('dist 不是已生成的博客目录，请先移走它')
        old = Path(temp) / 'old'
        if dest.exists():
            os.replace(dest, old)
        try:
            os.replace(out, dest)
        except OSError:
            if old.exists():
                os.replace(old, dest)
            raise
        if '--zip' in sys.argv:
            with zipfile.ZipFile(ROOT/'blog-static.zip','w',zipfile.ZIP_DEFLATED) as z:
                for path in sorted(dest.rglob('*')):
                    if path.is_file():
                        z.write(path, path.relative_to(dest))
    print(f'已生成 {len(posts)} 篇文章 · {len(categories)} 个分类 · {dest}')


if __name__ == '__main__':
    # A save from the writer and a command-line build can run concurrently.
    # Closing the handle releases the lock on both platforms.
    with (ROOT / '.build.lock').open('a') as lock:
        if os.name == 'nt':
            import msvcrt
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        build()
