const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('http://127.0.0.1:4173/**',r=>r.fulfill({path:path.join(__dirname,'../.preview',new URL(r.request().url()).pathname.replace(/^\/$/,'/index.html'))}));
  await page.goto('http://127.0.0.1:4173/?labPage=msgset');
  const bell=page.locator('#testBell');await bell.waitFor();
  await page.locator('[data-pref=enabled]').check();await page.locator('[data-pref=start]').fill('00:00');await page.locator('[data-pref=end]').fill('00:00');
  await bell.click();assert.match(await bell.locator('..').innerText(),/模拟锁屏提示/);
  await page.locator('[data-pref=paused]').check();await bell.click();assert.match(await bell.locator('..').innerText(),/模拟已暂停/);
  const sync=page.getByRole('button',{name:'取回合成任务回复'});
  await sync.click();await sync.click();await page.getByText('这条合成回复已经取回。').waitFor();
  assert.equal(await page.evaluate(async()=>(await DB.get('chat')).filter(m=>m.serverMessageId).length),1);
  await page.reload();assert(await page.locator('[data-pref=paused]').isChecked());
  console.log('Isolated bell settings, lock-screen privacy, pause and preference reload passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
