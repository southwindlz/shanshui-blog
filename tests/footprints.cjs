// Run against the local preview, optionally on a custom port via BLOG_URL.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const url = new URL('about.html', process.env.BLOG_URL || 'http://127.0.0.1:4386/');
const errors = [];

async function readDays(page) {
  return page.locator('.ink-day').evaluateAll(items => items.map(el => {
    const paint = getComputedStyle(el, '::before');
    return {...el.dataset, label:el.getAttribute('aria-label'),
      x:el.style.getPropertyValue('--x'), y:el.style.getPropertyValue('--y'),
      density:Number(paint.opacity), dye:paint.getPropertyValue('--dye')};
  }));
}

async function checkDays(page, {start, counts}) {
  const days = await readDays(page);
  assert.ok(counts.length >= 365 && counts.length <= 371);
  assert.equal(days.length, counts.length);
  assert.equal(await page.isVisible('#ink-calendar.is-complete'), counts.every(n => n > 0));
  const date = new Date(start);
  const offset = date.getUTCDay(), weeks = Math.ceil((offset+days.length)/7);
  const shades = new Map(), dyes = new Set();
  assert.equal(new Set(days.map(d => d.title)).size, days.length);
  assert.equal(new Set(days.map(d => [d.x, d.y].join(','))).size, days.length);
  for (const [i, cell] of days.entries()) {
    const m = date.getUTCMonth() + 1;
    const season = m < 3 || m === 12 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn';
    assert.equal(cell.date, date.toISOString().slice(0,10));
    assert.equal(cell.ink, season, cell.date);
    assert.equal(cell.count, String(counts[i]), cell.date);
    assert.ok(cell.title.trim().length >= 4, cell.date);
    // The second band continues where the first ended, even when stacked on mobile.
    for (const [position, expected] of [[cell.x, Math.floor((offset+i)/7)/(weeks-1)], [cell.y, date.getUTCDay()/6]]) {
      assert.ok(position.endsWith('%') && Math.abs(parseFloat(position) - 100*expected) < .01, cell.date);
    }
    assert.equal(cell.density > 0, counts[i] > 0, cell.date);
    assert.equal(cell.label, `${date.getUTCFullYear()}年${m}月${date.getUTCDate()}日 · ${counts[i]} 次贡献`);
    shades.set(counts[i], cell.density);
    dyes.add(cell.dye);
    date.setUTCDate(date.getUTCDate()+1);
  }
  const levels = [...shades.keys()].sort((a,b) => a-b);
  assert.equal(dyes.size, 4);
  for (let i=1; i<levels.length; i++) assert.ok(shades.get(levels[i]) > shades.get(levels[i-1]));
  assert.ok((await page.innerText('#ink-status')).includes(counts.reduce((a,b) => a+b, 0)+' 次贡献'));
  return days;
}

async function checkPreview(page, mobile, days) {
  const toggle = page.locator('#ink-preview');
  const press = () => mobile ? toggle.tap() : toggle.click();
  const selected = () => page.getAttribute('.ink-day[tabindex="0"]','data-date');
  const date = await selected();
  const original = await page.evaluate(() => window.githubCalendar);
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await press();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.ok(await page.isVisible('#ink-calendar.is-preview'));
  assert.match(await page.locator('.ink-plot').evaluate(el =>
    getComputedStyle(el, '::before').backgroundImage), /url\(/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth-innerWidth), 0);
  assert.deepEqual(await readDays(page), days.map(d => ({...d, density:1})));
  assert.deepEqual(await page.evaluate(() => window.githubCalendar), original);
  assert.equal(await selected(), date);
  if (mobile) await press();
  else await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#ink-calendar.is-preview').count(), 0);
  assert.deepEqual(await readDays(page), days);
  assert.equal(await selected(), date);
}

async function checkDetail(panel, day) {
  assert.equal(await panel.locator('.ink-date').innerText(), day.label);
  assert.ok((await panel.locator('.ink-caption').innerText()).includes(day.title));
  const sample = panel.locator('.ink-sample');
  assert.ok(await sample.isVisible());
  assert.deepEqual(await sample.evaluate(el => ['--x','--y'].map(key =>
    getComputedStyle(el).getPropertyValue(key))), [day.x, day.y]);
}

async function checkSummary(page, mobile) {
  for (const width of mobile ? [320,360,390,430] : [640,768,1024,1440]) {
    await page.setViewportSize({width,height:844});
    const layout = await page.evaluate(() => {
      const text = document.createRange();
      text.selectNodeContents(document.querySelector('#ink-status'));
      const button = document.querySelector('#ink-preview').getBoundingClientRect();
      const overlap = Array.from(text.getClientRects()).some(line =>
        line.left < button.right && line.right > button.left &&
        line.top < button.bottom && line.bottom > button.top);
      return {overflow:document.documentElement.scrollWidth - innerWidth, overlap};
    });
    assert.deepEqual(layout, {overflow:0, overlap:false}, width+'px');
  }
}

async function checkFallback(page, user) {
  assert.ok(await page.isHidden('#ink-calendar'));
  assert.match(await page.innerText('#ink-status'), user ? /GitHub/ : /示例/);
}

async function check(browser, mobile) {
  const page = await browser.newPage({
    viewport: {width:mobile ? 390 : 1440, height:844},
    timezoneId: mobile ? 'Asia/Shanghai' : 'America/Los_Angeles',
    hasTouch:mobile, isMobile:mobile, reducedMotion:'reduce'
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', r => { if (new URL(r.url()).origin !== url.origin) errors.push(r.url()); });
  page.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()]); });
  await page.goto(url.href);
  await page.evaluate(() => document.fonts.ready);
  const section = page.locator('#footprints');
  const user = await section.getAttribute('data-user');
  const profile = section.locator('a[href^="https://github.com/"]');
  if (user) {
    assert.equal(await profile.getAttribute('href'), 'https://github.com/' + user);
  } else {
    assert.equal(user, '');
    assert.match(await section.innerText(), /示例/);
    assert.equal(await profile.count(), 0);
  }

  // Override only this browser context. The site and the local cache stay untouched.
  let body;
  await page.route('**/assets/contributions.js', route => route.fulfill({
    contentType:'application/javascript', body
  }));
  const mockCalendar = async data => {
    body = 'window.githubCalendar=' + JSON.stringify(data);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
  };
  const mixed = {user, start:'2023-12-31', counts:Array.from({length:365}, (_, i) => i%5)};
  let calendar = await page.evaluate(() => window.githubCalendar);
  if (calendar === null && user) {
    await checkFallback(page, user);
    await mockCalendar(mixed);
    calendar = mixed;
  }
  assert.equal(calendar.user, user);
  const {start, counts} = calendar;
  const cells = page.locator('.ink-day');
  const last = counts.length - 1;
  const days = await checkDays(page, {start, counts});
  if (mobile) {
    const i = Math.floor(last/2);
    const panel = page.locator('.ink-reader output');
    await cells.nth(i).tap();
    assert.ok(await page.isVisible('.ink-reader output'));
    assert.ok(await page.isHidden('#ink-tooltip'));
    await checkDetail(panel, days[i]);
    await page.tap('[aria-label="前一天"]');
    await checkDetail(panel, days[i-1]);
    await page.tap('[aria-label="后一天"]');
    await checkDetail(panel, days[i]);
  } else {
    const tip = page.locator('#ink-tooltip');
    for (const i of [0, counts.indexOf(Math.max(...counts)), last]) {
      await cells.nth(i).hover();
      assert.ok(await tip.isVisible());
      await checkDetail(tip, days[i]);
      const box = await tip.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    }
    await page.mouse.move(0,0);
    assert.ok(await tip.isHidden());
    await page.locator('.ink-day[tabindex="0"]').focus();
    for (const [key,i] of [['Home',0], ['ArrowRight',7], ['ArrowDown',8],
                           ['ArrowLeft',1], ['ArrowUp',0], ['End',last]]) {
      await page.keyboard.press(key);
      assert.equal(await page.locator('.ink-day[tabindex="0"]').count(), 1);
      assert.equal(await page.getAttribute('.ink-day:focus','data-date'), days[i].date);
      await checkDetail(tip, days[i]);
    }
    await page.keyboard.press('Escape');
    assert.ok(await tip.isHidden());
  }
  await checkPreview(page, mobile, days);
  await checkSummary(page, mobile);
  // Full handscroll, partial final week spanning leap day, then absent data.
  for (const fixture of [{user, start:'2023-12-31', counts:Array(371).fill(8)}, mixed]) {
    await mockCalendar(fixture);
    await checkPreview(page, mobile, await checkDays(page, fixture));
    await checkSummary(page, mobile);
  }
  // Never render stale data belonging to another account.
  await mockCalendar({...mixed, user:user ? '' : 'another-user'});
  await checkFallback(page, user);
  await mockCalendar(null);
  await checkFallback(page, user);
  await page.close();
  console.log('OK',mobile ? 'mobile' : 'desktop', days.length,'dates from',start,'to',days[last].date);
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome'});
  try {
    await check(browser, false);
    await check(browser, true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
