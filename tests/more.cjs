const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 510 } });
    await page.goto('http://127.0.0.1:4173/?labPage=more');
    const cards = page.locator('#moreGrid button');
    await cards.first().waitFor();
    assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(n => n.dataset.go || (n.hasAttribute('data-material-lab') ? 'material' : null))),
      ['library','capsule','cloud','deep','memory','secret','todo','memo','wx','material']);
    assert.equal(await page.locator('#moreGrid svg').count(), 0);
    await page.locator('#page-more').evaluate(el => { el.scrollTop = el.scrollHeight; });
    const last = await cards.last().boundingBox();
    const dock = await page.locator('#tabbar').boundingBox();
    if (dock) assert(last.y + last.height <= dock.y - 12);
    assert.equal(await page.locator('.more-entries').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
    await page.goto('http://127.0.0.1:4173/?lettering=1');
    await page.waitForFunction(() => document.querySelectorAll('.scriptSample button:enabled').length === 4);
    await page.selectOption('#moreLetter', { index: 1 });
    assert.match(await cards.first().locator('.cn').evaluate(el => getComputedStyle(el).fontFamily), /MoreSong/);
    await page.selectOption('#meLetter', { index: 2 });
    assert.equal(await page.locator('#page-me .head h2').textContent(),'MOI');
    await page.locator('.scriptSample button').first().click();
    assert.match(await page.locator('.brand-note').first().evaluate(el => getComputedStyle(el).fontFamily), /Signature/);
    await page.reload();
    assert.equal(await page.locator('html').evaluate(el => el.style.getPropertyValue('--signature-proof')), '');
    console.log('MORE inventory, columns, scroll clearance, four local signature fonts and session-only page typography passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
