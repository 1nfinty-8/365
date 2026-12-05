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

test('shared timing evidence orders two tab sends against the failed marker and the IDB commit',async t=>{
  const lab=await start();t.after(lab.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const ctx=await browser.newContext();
  // Abort one diagnostic transaction independently of the candidate's consent marker fault.
  await ctx.addInitScript(()=>{
    const transact=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
      const tx=transact.apply(this,args);
      if(this.name==='b1-timing-journal-v2'&&args[1]==='readwrite'&&window.abortJournal){
        window.abortJournal=false;tx.abort();
      }
      return tx;
    };
  });
  const a=await ctx.newPage();
  a.on('dialog',d=>d.accept());
  await a.goto(lab.origin+'/timing/?device');
  const ready=p=>p.waitForFunction(()=>window.labReady&&document.querySelector('#puOn'));
  await ready(a);
  await Promise.all([a.waitForNavigation(),a.getByText('导入合成旧备份',{exact:true}).click()]);
  await ready(a);
  await a.getByText('显式开启模拟通知',{exact:true}).click();
  await a.waitForFunction(()=>fixtureCalls.includes('test'));
  const [b]=await Promise.all([ctx.waitForEvent('page'),a.getByText('打开第二标签',{exact:true}).click()]);
  await ready(b);
  const tabs=await Promise.all([a,b].map(p=>p.evaluate(()=>labTrace.tab)));
  assert.notEqual(...tabs);
  await a.getByText('标记本轮开始',{exact:true}).click();
  await b.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    window.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await b.waitForFunction(()=>fixtureCalls.includes('reply'));
  await a.getByText('模拟回前台',{exact:true}).click();
  await a.waitForFunction(()=>fixtureCalls.includes('pull'));
  await a.getByText('仅本页模拟标记写入失败',{exact:true}).click();
  await a.evaluate(()=>{window.abortJournal=true});
  await a.getByText('关闭模拟通知',{exact:true}).click();
  await a.waitForFunction(async()=>(await labTrace.rows()).some(r=>r.event==='IDB 已提交'&&r.detail==='门禁 已撤销'));
  await b.getByText('模拟回前台',{exact:true}).click();
  await b.waitForFunction(async()=>(await labTrace.rows()).some(r=>r.tab===labTrace.tab&&r.event==='触发'&&r.detail==='模拟回前台'));
  await b.evaluate(()=>DB.get('settings'));
  await b.getByText('记录本页核对终点',{exact:true}).click();
  await a.waitForFunction(()=>labTrace.health.errors>=1&&labTrace.health.pending===0);
  await a.getByText('记录本页核对终点',{exact:true}).click();
  await b.waitForFunction(()=>document.body.innerText.includes('两页核对终点前序号完整')&&document.body.innerText.includes('提交至第二标签终点的敏感发送 0'));
  const all=await b.evaluate(()=>labTrace.rows());
  const rows=all.slice(all.findIndex(r=>r.event==='本轮开始'));
  const click=rows.find(r=>r.event==='点击关闭');
  const stop=rows.find(r=>r.event==='IDB 已提交'&&r.detail==='门禁 待撤销');
  assert.ok(click&&stop&&stop.seq>click.seq);
  for(const [route,tab,from] of [['reply',tabs[1],'模拟转后台'],['pull',tabs[0],'模拟回前台']]){
    assert.ok(rows.some(r=>r.tab===tab&&r.event==='模拟发送'&&r.detail.startsWith('/'+route+' · 门禁 #')&&r.from===from&&r.t<=click.t),route);
  }
  assert.ok(rows.some(r=>r.event==='本地标记写入失败'&&r.detail==='待撤销'));
  assert.deepEqual(rows.filter(r=>r.event==='模拟发送'&&r.t>=stop.t).map(r=>r.detail),['/off']);
  assert.ok(await b.locator('pre').last().innerText().then(s=>s.includes('停发提交')));
});

test('timing navigation remains a diagnostic page independently of query and app SW cache',async t=>{
  const lab=await start();t.after(lab.close);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const page=await ctx.newPage();
  await page.goto(lab.origin);
  await page.click('#seed');await page.waitForFunction(()=>result.value==='旧缓存已就绪');
  await page.evaluate(async()=>{const cache=await caches.open('365-app');await cache.put('/app/',new Response('old homepage'))});
  for(const route of ['/timing','/timing/?device','/timing/?device=&from=preview']){
    await page.goto(lab.origin+route);
    await page.getByRole('button',{name:'标记本轮开始'}).waitFor();
    assert.equal(await page.title(),'B1 双标签时序补验');
    assert.equal(await page.evaluate(()=>!!labTrace.tab&&document.elementFromPoint(20,100)?.closest('#timing-panel')!=null),true);
  }
  await page.route('**/timing/device.js',r=>r.abort());
  await page.reload();
  assert.equal(await page.getByRole('heading',{name:'B1 双标签时序补验'}).isVisible(),true);
  assert.equal(await page.locator('#timing-status').isVisible(),true);
  assert.equal(await page.locator('#splash').isVisible(),false);
});
