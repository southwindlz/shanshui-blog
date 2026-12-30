// Run against the local reader started by python3 run.py.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:4386/';

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome'});
  try {
    const page = await browser.newPage({timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());

    async function checkSky(phase) {
      const body = phase === 'night' ? 'moon' : 'sun';
      await page.waitForSelector(`html[data-phase="${phase}"] #sky[data-body="${body}"]`, {state: 'attached'});
      if (body === 'moon') {
        const value = await page.locator('#sky').getAttribute('data-illumination');
        assert.ok(value?.trim() && Number(value) >= 0 && Number(value) <= 1, 'Invalid illumination: ' + value);
        return Number(value);
      }
    }

    // Approximate new, first quarter, full and last quarter at 22:00 local time.
    let moon;
    for (const [date, min, max] of [['09',0,.12], ['17',.28,.72], ['24',.88,1], ['31',.28,.72]]) {
      await page.clock.setFixedTime(new Date(`2026-12-${date}T22:00:00+08:00`));
      await page.goto(base);
      moon = await checkSky('night');
      assert.equal(await page.locator('html').getAttribute('data-season'), 'winter');
      assert.ok(moon >= min && moon <= max, `Dec ${date}: illumination ${moon} outside [${min}, ${max}]`);
    }

    await page.click('.turn [data-season-key="summer"]');
    assert.equal(await page.locator('html').getAttribute('data-season'), 'summer');
    assert.equal(await checkSky('night'), moon);
    await page.setViewportSize({width: 390, height: 844});
    await page.click('#setting');
    for (const phase of ['dawn','day','dusk','night']) {
      await page.click(`#panel [data-phase-key="${phase}"]`);
      const illumination = await checkSky(phase);
      if (phase === 'night') assert.equal(illumination, moon);
      assert.equal(await page.locator('#moon-field').isVisible(), phase === 'night');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, phase);
    }
    const stored = () => page.evaluate(() => localStorage.getItem('shanshui.landscape.v1'));
    const previous = await stored();
    assert.deepEqual(JSON.parse(previous), {season: 'summer', phase: 'night'});
    await page.goto(base + '?scene=winter-night&moon=2026-12-13');
    assert.equal(page.url(), base);
    await page.click('#setting');
    assert.equal(await page.locator('#moon-name').textContent(), '蛾眉月');
    for (const [day, name] of Object.entries({
      '09':'新月', 13:'蛾眉月', 17:'上弦月', 21:'盈凸月', 24:'满月', 27:'亏凸月', 31:'下弦月'
    })) {
      await page.fill('#moon-date', '2026-12-' + day);
      assert.equal(await page.locator('#moon-name').textContent(), name);
      if (day === '17' || day === '31') {
        for (const selector of ['#disk', '#moon-sample']) {
          const brighterRight = await page.locator(selector).evaluate(c => {
            const ctx = c.getContext('2d');
            const alpha = x => ctx.getImageData(c.width*x,c.height/2,1,1).data[3];
            return alpha(.75) > alpha(.25);
          });
          assert.equal(brighterRight, day === '17', selector + ' ' + name);
        }
      }
    }
    await page.fill('#moon-date', '2026-12-13');
    await page.click('#moon-today');
    assert.equal(await checkSky('night'), moon);
    assert.equal(await page.inputValue('#moon-date'), '2026-12-31');
    assert.equal(await stored(), previous);
    await page.fill('#moon-date', '2026-12-17');
    await page.reload();
    assert.equal(await checkSky('night'), moon);
    assert.equal(await page.locator('html').getAttribute('data-season'), 'summer');
    assert.deepEqual(errors, []);
    console.log('OK lunar illumination and orientation, date preview and reset, preferences, seasonal changes and mobile layout');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
