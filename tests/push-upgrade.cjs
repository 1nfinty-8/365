const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {start}=require('./upgrade-lab.cjs');

test('legacy cache, verified offline copy, unavailable or invalid push module',async t=>{
  const lab=await start();
  t.after(lab.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext();
  const panel=await context.newPage();
  await panel.goto(lab.origin);
  await panel.click('#seed');
  await panel.waitForFunction(()=>result.value==='旧缓存已就绪');
  lab.config.mode='legacy-offline';
  const probe=await context.newPage();
  await probe.goto(lab.origin+'/app/probe.html');
  assert.equal(await probe.evaluate(()=>window.oldExecuted),true);
  await panel.click('#upgrade');
  await panel.waitForFunction(()=>result.value==='候选 SW 已激活');
  await probe.reload();
  assert.equal(await probe.evaluate(()=>window.oldExecuted),undefined);
  lab.config.mode='normal';
  await probe.goto(lab.origin+'/app/');
  await probe.waitForFunction(()=>window.labReady&&document.querySelector('#puSet'));
  await probe.evaluate(()=>DB.set('chat',[{role:'user',text:'offline fixture',t:1}]));
  await context.setOffline(true);
  await probe.reload();
  await probe.waitForFunction(()=>window.labReady&&document.querySelector('#puSet'));
  assert.equal(await probe.evaluate(()=>DATA.chat[0].text),'offline fixture');
  await context.setOffline(false);
  for(const mode of ['slow','offline','wrong']){
    lab.config.mode=mode;
    await probe.evaluate(()=>caches.delete('365-push-b1.1'));
    await probe.reload({waitUntil:'domcontentloaded'});
    await probe.waitForFunction(()=>window.labReady);
    await probe.waitForLoadState('load');
    assert.deepEqual(await probe.evaluate(()=>[DATA.chat[0].text,!!document.querySelector('#puSet'),
      !!window.oldExecuted,fixtureCalls.length]),['offline fixture',false,false,0],mode);
  }
});

test('single device lab restores synthetic backup and exercises two live tabs',async t=>{
  const lab=await start();t.after(lab.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext();
  const page=await context.newPage();
  page.on('dialog',d=>d.accept());
  await page.goto(lab.origin+'/app/?device');
  await page.waitForFunction(()=>window.labReady&&document.querySelector('#puOn'));
  await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'导入合成旧备份'}).click()]);
  await page.waitForFunction(()=>window.labReady&&document.querySelector('#puOn'));
  assert.deepEqual(await page.evaluate(()=>[S.pushOn,DATA.chat[0].text,fixtureCalls.length]),[false,'fixture',0]);
  await page.getByRole('button',{name:'显式开启模拟通知'}).click();
  await page.waitForFunction(()=>fixtureCalls.includes('test'));
  const [sibling]=await Promise.all([context.waitForEvent('page'),
    page.getByRole('button',{name:'打开第二标签'}).click()]);
  await sibling.waitForFunction(()=>window.labReady&&document.querySelector('#puOn'));
  await page.getByRole('button',{name:'仅本页模拟标记写入失败'}).click();
  await page.getByRole('button',{name:'关闭模拟通知'}).click();
  await page.waitForFunction(()=>fixtureCalls.includes('off'));
  await sibling.getByRole('button',{name:'重置本页计数'}).click();
  await sibling.getByRole('button',{name:'模拟回前台'}).click();
  await sibling.evaluate(()=>DB.get('settings'));
  assert.deepEqual(await sibling.evaluate(()=>fixtureCalls),[]);
});
