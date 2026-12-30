"""Load a public GitHub contribution calendar for an offline static build."""
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from http.client import HTTPException
import json
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen


def validate_username(name):
    """Return a GitHub login suitable for use in URL and cache paths."""
    if not (isinstance(name, str) and 1 <= len(name) <= 39
            and re.fullmatch(r'[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*', name)):
        raise ValueError('GitHub 用户名应为 1 至 39 个英文字母或数字，允许在中间使用单个连字符')
    return name


def _count(text, suffix):
    match = re.match(r'^(No|[0-9]+(?:,[0-9]{3})*)\s+contributions?\s+' + suffix, text.strip())
    if not match:
        raise ValueError('无法识别 GitHub 贡献次数')
    return 0 if match[1] == 'No' else int(match[1].replace(',', ''))


class _Calendar(HTMLParser):
    """Pair GitHub's weekday-grouped cells with accessible labels by ID."""

    def __init__(self, username):
        super().__init__()
        self.username = username
        self.graph = f'/users/{username}/contributions'
        self.start = self.end = self.total = None
        self.dates = {}
        self.counts = {}
        self.capture = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'div' and (a.get('data-graph-url') or '').lower() == self.graph.lower():
            self.start = date.fromisoformat((a.get('data-from') or '')[:10])
            self.end = date.fromisoformat((a.get('data-to') or '')[:10])
        elif tag == 'td' and 'data-date' in a:
            key = a.get('id')
            if not key or key in self.dates:
                raise ValueError('缺少或重复的 GitHub 日历标识')
            self.dates[key] = date.fromisoformat(a['data-date'] or '')
        elif tag == 'h2' and a.get('id') == 'js-contribution-activity-description':
            self.capture = tag
            self.text = ''
        elif tag == 'tool-tip' and a.get('for') in self.dates:
            self.capture = tag
            self.key = a['for']
            self.text = ''

    def handle_data(self, data):
        if self.capture:
            self.text += data

    def handle_endtag(self, tag):
        if tag != self.capture:
            return
        if tag == 'h2':
            self.total = _count(self.text, r'in the last year\b')
        else:
            if self.key in self.counts:
                raise ValueError('重复的 GitHub 贡献次数')
            self.counts[self.key] = _count(self.text, r'on\b')
        self.capture = None

    def snapshot(self, today):
        if not self.start or self.end != today or self.dates.keys() != self.counts.keys():
            raise ValueError('GitHub 贡献日历已过期或数据缺失')
        days = (self.end - self.start).days + 1
        ordered = sorted(self.dates, key=self.dates.get)
        if not 365 <= days <= 371 or len(ordered) != days or any(
            self.dates[key] != self.start + timedelta(days=i) for i, key in enumerate(ordered)
        ):
            raise ValueError('GitHub 贡献日期不连续或范围异常')
        counts = [self.counts[key] for key in ordered]
        if sum(counts) != self.total:
            raise ValueError('每日贡献次数与 GitHub 年度总数不一致')
        return {'user': self.username, 'start': self.start.isoformat(), 'counts': counts}


def _validate(data, username, today):
    """Apply the same public data contract to new and cached calendars."""
    if not isinstance(data, dict) or set(data) != {'user', 'start', 'counts'}:
        raise ValueError('日历字段不完整或包含额外内容')
    if validate_username(data['user']).lower() != username.lower():
        raise ValueError('日历账号不匹配')
    counts = data['counts']
    if not (isinstance(counts, list) and 365 <= len(counts) <= 371
            and all(type(n) is int and n >= 0 for n in counts) and sum(counts) < 2**53):
        raise ValueError('贡献次数或日历长度无效')
    start = data['start']
    if not isinstance(start, str) or date.fromisoformat(start).isoformat() != start:
        raise ValueError('日历起始日期无效')
    if (today - date.fromisoformat(start)).days + 1 < len(counts):
        raise ValueError('日历包含未来日期')
    return {'user': username, 'start': start, 'counts': counts}


def _save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    f = NamedTemporaryFile('w', encoding='utf8', dir=path.parent, delete=False)
    temp = Path(f.name)
    try:
        with f:
            f.write(json.dumps(data, separators=(',', ':')) + '\n')
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def load_calendar(username, cache_dir, *, refresh=False):
    """Use only this account's validated cache unless a refresh is requested."""
    username = validate_username(username)
    path = Path(cache_dir) / f'github-{username.lower()}.json'
    today = datetime.now(timezone.utc).date()
    if refresh:
        calendar = _Calendar(username)
        request = Request('https://github.com' + calendar.graph, headers={
            'Accept-Language': 'en-US', 'User-Agent': 'Shanshui-Blog/public-contributions'})
        try:
            with urlopen(request, timeout=20) as response:
                calendar.feed(response.read().decode('utf-8'))
            calendar.close()
            data = _validate(calendar.snapshot(today), username, today)
        except (ValueError, OSError, HTTPException) as error:
            print(f'无法更新 {username} 的公开贡献日历，将尝试读取该账号缓存。{error}', file=sys.stderr)
        else:
            try:
                _save(path, data)
            except OSError as error:
                print(f'无法保存日历缓存，本次构建仍使用最新数据。{error}', file=sys.stderr)
            return data

    try:
        return _validate(json.loads(path.read_text(encoding='utf8')), username, today)
    except FileNotFoundError:
        return None
    except (ValueError, OSError) as error:
        print(f'忽略 {username} 的无效日历缓存。{error}', file=sys.stderr)
        return None
