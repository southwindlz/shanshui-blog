// Run next to a local "python3 run.py". This does not modify articles.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:4386/';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'});
  const errors=[];
  try{
    const page=await browser.newPage({viewport:{width:1440,height:945},timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
    page.setDefaultTimeout(5500);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('response',r=>{if (r.status()>=400) errors.push([r.status(),r.url()]);});
    await page.route('**/*', route=>{
      if (route.request().url().startsWith(base)) return route.continue();
      errors.push(route.request().url());
      return route.abort();
    });
    const setTime=iso=>page.clock.setFixedTime(new Date(iso+'+08:00'));
    const readState=()=>page.evaluate(()=>[document.documentElement.dataset.season,document.documentElement.dataset.phase]);
    await setTime('2026-02-28T23:59:59');
    await page.goto(base);
    await page.evaluate(()=>document.fonts.ready);
    assert.deepEqual(await readState(),['winter','night']);
    for (const [month,season] of ['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter'].entries()) {
      for (const [hour,phase] of [['00','night'],['05','dawn'],['08','day'],['17','dusk'],['19','night']]){
        await setTime('2026-'+String(month+1).padStart(2,'0')+'-01T'+hour+':00:00');
        await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
        assert.deepEqual(await readState(),[season,phase]);
      }
    }
    await page.click('.turn [data-season-key="summer"]');
    await setTime('2026-10-01T05:15:00');
    await page.reload();
    assert.deepEqual(await readState(),['summer','dawn']);
    await page.click('#setting');
    await page.click('[data-phase-key="day"]');
    await page.reload();
    assert.deepEqual(await readState(),['summer','day']);
    await page.click('#setting');
    await page.click('#reset');
    assert.deepEqual(await readState(),['autumn','dawn']);
    await page.keyboard.press('Escape');
    const posts=await page.locator('.post-card').evaluateAll(cards=>cards.map(card=>({
      title:card.querySelector('h3').textContent,
      category:card.dataset.category,
      href:card.querySelector('a').href
    })));
    const count=posts.length;
    assert.ok(count>0, 'This test requires the sample posts');
    const first=posts[0];
    const filtered=posts.filter(post=>post.category===first.category);
    assert.ok(filtered.length<count, 'Use sample posts from at least two categories');
    await page.locator('.filters').getByRole('button',{name:first.category,exact:true}).click();
    const hrefs=links=>links.map(link=>link.href);
    assert.deepEqual(await page.locator('.post-card:visible a').evaluateAll(hrefs),filtered.map(post=>post.href));
    await page.click('[data-filter=""]');
    assert.equal(await page.locator('.post-card:visible').count(),count);
    await page.keyboard.press('/');
    await page.fill('#search input',first.category);
    const matches=await page.locator('#search a:visible').evaluateAll(hrefs);
    assert.ok(filtered.every(post=>matches.includes(post.href)));
    await page.fill('#search input','没有这种词abcxyz');
    assert.equal(await page.locator('#search a:visible').count(),0);
    await page.fill('#search input',first.title);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.reading');
    assert.equal(page.url(),first.href);
    assert.equal(await page.innerText('.reading h1'),first.title);
    await page.click('.navigation a[href="gallery.html"]');
    await page.click('[data-art="spring"]');
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#big-art').getAttribute('src'),/summer/);
    await page.keyboard.press('Escape');
    await page.click('[data-set="winter"]');
    await page.waitForSelector('.inscription');
    assert.deepEqual(await readState(),['winter','dawn']);
    const links=await page.locator('.post-card a,.navigation a').evaluateAll(hrefs);
    let markdown;
    for(const href of links){
      await page.goto(href);
      const code=page.locator('.prose pre code').first();
      if (!markdown && await code.count() && await page.locator('.prose table').count()) {
        // Use a line from the body so a title-only search index would fail.
        markdown={href, query:(await code.textContent()).trim().split('\n')[0]};
      }
      for (const width of [320,390,440,640,768,900,1024,1280,1440,2240]){
        await page.setViewportSize({width,height:910});
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.equal(overflow,0,href+' at '+width);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.click('.hamburger');
    await page.click('#navigation a[href="archive.html"]');
    await page.waitForSelector('.archive-item');
    assert.equal(await page.locator('.archive-item').count(),count);
    await page.click('#setting');
    await page.click('[data-phase-key="dusk"]');
    await page.click('[data-season-key="spring"]');
    await page.keyboard.press('Escape');
    await page.click('.brand');
    await page.waitForSelector('.inscription');
    assert.deepEqual(await readState(),['spring','dusk']);
    assert.ok(markdown, 'Include the Markdown sample with code and a table');
    await page.click('#find');
    await page.fill('#search input',markdown.query);
    await page.locator('.results a:visible').first().click();
    await page.waitForSelector('.prose pre');
    assert.equal(page.url(),markdown.href);
    assert.ok(await page.locator('.prose table').first().isVisible());
    assert.deepEqual(errors,[]);
    console.log('OK 12 months / 5 hours, local overrides and reset, category, search, gallery, archive, mobile menu and',links.length*10,'layout checks. External requests and JS errors: 0');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
