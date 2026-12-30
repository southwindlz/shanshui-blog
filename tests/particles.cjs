// Run against the local reader started by python3 run.py.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:4386/';

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome'});
  try {
    const page = await browser.newPage({reducedMotion: 'no-preference'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(base);
    const toggle = page.locator('#panel #motion-toggle');
    const canvas = page.locator('.hero .landscape canvas#particles');
    assert.equal(await canvas.count(), 1);

    // Compare painted pixels, even while the landscape itself is crossfading.
    const frame = async (visible, previous = null, lake = false) => (await page.waitForFunction(([on, old, water]) => {
      const c = document.querySelector('#particles');
      if (!c.width || !c.height) return on ? false : 'empty';
      const ctx = c.getContext('2d');
      if (water) {
        const t = document.querySelector('#blog-name').getBoundingClientRect(), b = c.getBoundingClientRect();
        const sx = c.width / b.width, sy = c.height / b.height;
        const title = ctx.getImageData((t.left-b.left+6)*sx, (t.top-b.top+6)*sy, (t.width-12)*sx, (t.height-12)*sy);
        if (title.data.some((v,i) => i%4 === 3 && v)) throw Error('Rain overlaps the heading');
      }
      const image = water ? ctx.getImageData(c.width*.22, c.height*.75, c.width*.7, c.height*.17)
                          : ctx.getImageData(0, 0, c.width, c.height);
      const pixels = image.data;
      let hash = 0, painted = false;
      for (let i = 3; i < pixels.length; i += 4) {
        if (!pixels[i]) continue;
        // Count horizontal runs along ripples, ignoring narrow falling drops.
        if (water && ((i>>2)%image.width < 6 || !pixels[i-4] || !pixels[i-12] || !pixels[i-24])) continue;
        painted = true;
        hash = Math.imul(hash, 31) + i + pixels[i];
      }
      return on ? painted && String(hash) !== old && String(hash) : !painted && 'empty';
    }, [visible, previous, lake], {polling: 130})).jsonValue();
    const animate = async effect => {
      await page.waitForSelector('#particles[data-effect="' + effect + '"]', {state: 'attached'});
      await frame(true, await frame(true));
      if (effect === 'rain') await frame(true, await frame(true, null, true), true);
    };
    for (const [season, effect] of Object.entries({winter:'snow', spring:'peach', autumn:'maple'})) {
      await page.click('.turn [data-season-key="' + season + '"]');
      await animate(effect);
    }
    await page.click('.turn [data-season-key="summer"]');
    await page.click('#setting');
    for (const [phase, effect] of Object.entries({dawn:'rain', dusk:'firefly', day:'rain', night:'firefly'})) {
      await page.click('#panel [data-phase-key="' + phase + '"]');
      assert.equal(await page.locator('html').getAttribute('data-phase'), phase);
      await animate(effect);
    }
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await toggle.click();
    await frame(false);
    await page.reload();
    await page.click('#setting');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await frame(false);
    await toggle.click();
    await animate('firefly');
    await page.emulateMedia({reducedMotion: 'reduce'});
    await frame(false);
    assert.equal(await toggle.isDisabled(), true);
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await page.setViewportSize({width: 390, height: 844});
    await page.emulateMedia({reducedMotion: 'no-preference'});
    await animate('firefly');
    await page.goto(base + 'archive.html');
    assert.equal(await page.locator('#particles').count(), 0);
    assert.deepEqual(errors, []);
    console.log('OK seasonal canvas motion, summer rain, ripples, clear heading, fireflies, persisted toggle, reduced motion, mobile resume and archive');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
