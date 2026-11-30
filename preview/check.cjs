const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage();
    const errors = [];
    const external = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = 'http://127.0.0.1:4173';
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(origin);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.model==='synthetic' && DATA.chat.length);
    const result = await page.evaluate(async () => {
      const msg = await callAI('测试',[{role:'user',text:'合成输入'}]);
      await fetch('https://preview.invalid/run');
      const queue = await (await fetch('https://preview.invalid/pull')).json();
      return [DB.db.name,msg,queue.pend.length];
    });
    assert.deepEqual(result,['preview-home365','这是合成测试回复。',1]);
    assert.deepEqual(external,[]);
    assert.deepEqual(errors,process.env.BASELINE ? ["Unexpected token ';'"] : []);
    console.log('Preview storage, AI, push and external request checks passed');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
