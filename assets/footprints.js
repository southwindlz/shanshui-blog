// Dates are GitHub calendar dates. Never convert them through a visitor's time zone.
(() => {
  const root = document.querySelector('#footprints');
  const data = window.githubCalendar;
  if (!root || !data || data.user !== root.dataset.user || !Array.isArray(data.counts)) return;
  const { counts, start } = data;
  const first = Date.parse(start + 'T00:00:00Z');
  if (!Number.isFinite(first) || counts.length < 365 || counts.length > 371 ||
      !counts.every(n => Number.isSafeInteger(n) && n >= 0)) return;

  const calendar = root.querySelector('#ink-calendar');
  const toggle = root.querySelector('#ink-preview');
  const status = root.querySelector('#ink-status');
  const plot = root.querySelector('.ink-plot');
  const titles = root.querySelector('#ink-titles').content.textContent.trim()
    .split(/\n/).map(row => row.trim().split(/\s+/));
  const tip = root.querySelector('#ink-tooltip');
  const [prev, next] = root.querySelectorAll('.ink-reader button');
  const output = root.querySelector('output');
  const monthNames = '一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ');
  const seasons = ['spring', 'summer', 'autumn', 'winter'];
  const dateAt = i => new Date(first + i * 86400000);
  const dayOne = dateAt(0).getUTCDay();
  const last = counts.length - 1;
  const weeks = Math.ceil((dayOne + counts.length) / 7);
  const split = Math.ceil(weeks / 2);
  const max = Math.max(...counts, 1);
  const days = [];
  const total = counts.reduce((a,b) => a+b, 0);
  const end = dateAt(last).toISOString().slice(0,10);
  const stale = Date.now() - dateAt(last) >= 2 * 86400000;
  const active = counts.filter(Boolean).length;
  const period = stale ? '截至 ' + end + '，' : '过去一年，';
  const summary = (data.user ? period : '') + '落墨 ' + active + ' 天 · ' + total + ' 次贡献';
  status.textContent = summary;
  calendar.classList.toggle('is-complete', active === counts.length);
  calendar.style.setProperty('--cols', weeks);
  calendar.style.setProperty('--span', (weeks * 100) + '%');
  root.querySelector('#ink-range').textContent = (start + ' — ' + end).replaceAll('-', '.');

  // Two contiguous halves form one scroll on wide screens and two rows on phones.
  function band(length) {
    const strip = document.createElement('div');
    strip.className = 'ink-band';
    strip.style.setProperty('--weeks', length);
    for (const weekday of [1, 3, 5]) {
      const label = document.createElement('span');
      label.className = 'ink-weekday';
      label.textContent = '日一二三四五六'[weekday];
      label.style.gridRow = (weekday + 2) + ' / span 1';
      label.setAttribute('aria-hidden', 'true');
      strip.append(label);
    }
    plot.append(strip);
    return strip;
  }
  const bands = [band(split), band(weeks - split)];
  counts.forEach((count, i) => {
    const d = dateAt(i), m = d.getUTCMonth(), day = d.getUTCDate();
    const week = Math.floor((dayOne + i) / 7);
    const strip = bands[Number(week >= split)];
    const column = week % split + 1;
    if (day === 15) {
      const label = document.createElement('span');
      label.className = 'ink-month';
      label.textContent = monthNames[m] + '月';
      label.style.gridColumn = Math.min(Math.max(2, column), (week >= split ? weeks-split : split)-1);
      label.setAttribute('aria-hidden', 'true');
      strip.append(label);
    }
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'ink-day';
    cell.dataset.date = d.toISOString().slice(0,10);
    cell.dataset.ink = seasons[Math.floor((m + 10) % 12 / 3)];
    cell.dataset.count = count;
    const row = d.getUTCDay();
    cell.dataset.title = titles[row][week];
    cell.setAttribute('aria-description', cell.dataset.title);
    // Background positions are fractions of the overflow beyond a single tile.
    // Use the global week here, including on the second strip on narrow screens.
    cell.style.setProperty('--x', (100 * week / (weeks - 1)) + '%');
    cell.style.setProperty('--y', (100 * row / 6) + '%');
    cell.style.gridArea = (d.getUTCDay()+2) + ' / ' + column;
    if (count) cell.style.setProperty('--density', .46 + .54 * Math.sqrt(count / max));
    cell.setAttribute('aria-label', d.getUTCFullYear() + '年' + (m+1) + '月' + day + '日 · ' + count + ' 次贡献');
    cell.tabIndex = i === last ? 0 : -1;
    strip.append(cell);
    days.push(cell);
  });

  // Both the mouse tooltip and the touch reader enlarge the same piece of the painting.
  function describe(panel, cell) {
    panel.style.setProperty('--x', cell.style.getPropertyValue('--x'));
    panel.style.setProperty('--y', cell.style.getPropertyValue('--y'));
    panel.querySelector('.ink-date').textContent = cell.getAttribute('aria-label');
    panel.querySelector('.ink-caption').textContent = cell.dataset.title +
      (cell.dataset.count === '0' ? ' · 未落墨' : '');
  }
  let current = last;
  function choose(i) {
    days[current].tabIndex = -1;
    current = i;
    days[i].tabIndex = 0;
    describe(output, days[i]);
    prev.disabled = i === 0;
    next.disabled = i === last;
  }
  function show(cell) {
    const r = cell.getBoundingClientRect(), box = plot.getBoundingClientRect();
    describe(tip, cell);
    tip.hidden = false;
    const x = r.left - box.left + r.width / 2;
    const half = tip.offsetWidth / 2;
    tip.style.left = Math.min(box.width-half, Math.max(half, x)) + 'px';
    const top = r.top < tip.offsetHeight + 6 ? r.bottom + tip.offsetHeight + 6 : r.top - 6;
    tip.style.top = (top - box.top) + 'px';
  }
  function hide() { tip.hidden = true; }
  function move(i) {
    const cell = days[Math.min(last, Math.max(0, i))];
    if (cell === document.activeElement) show(cell);
    else cell.focus({preventScroll:true});
  }
  plot.addEventListener('pointerover', e => {
    if (e.pointerType === 'mouse' && e.target.matches('.ink-day')) show(e.target);
  });
  plot.addEventListener('pointerout', e => {
    if (e.pointerType === 'mouse' && e.target.matches('.ink-day')) hide();
  });
  plot.addEventListener('focusin', e => {
    choose(days.indexOf(e.target));
    show(e.target);
  });
  plot.addEventListener('focusout', hide);
  plot.addEventListener('click', e => {
    if (!e.target.matches('.ink-day')) return;
    // iOS Safari doesn't automatically focus tapped buttons.
    move(days.indexOf(e.target));
  });
  plot.addEventListener('keydown', e => {
    const targets = {ArrowUp:current-1, ArrowDown:current+1, ArrowLeft:current-7,
      ArrowRight:current+7, Home:0, End:last};
    if (e.key === 'Escape') hide();
    if (Object.hasOwn(targets, e.key)) {
      e.preventDefault();
      move(targets[e.key]);
    }
  });
  prev.onclick = () => move(current-1);
  next.onclick = () => move(current+1);
  window.addEventListener('resize', hide);
  choose(last);
  function preview(open) {
    hide();
    calendar.classList.toggle('is-preview', open);
    toggle.setAttribute('aria-pressed', String(open));
    toggle.querySelector('span').textContent = open ? '回到足迹' : '看全卷';
    status.textContent = open ? '《云壑行旅图》 · 全卷预览' : summary;
  }
  toggle.onclick = () => preview(!calendar.classList.contains('is-preview'));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && calendar.classList.contains('is-preview') &&
        !document.querySelector('dialog[open]')) preview(false);
  });
  calendar.hidden = false;
})();
