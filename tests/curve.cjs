const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('http://127.0.0.1:4173/**',r=>r.fulfill({path:path.join(__dirname,'../.preview',new URL(r.request().url()).pathname.replace(/^\/$/,'/index.html'))}));
  await page.goto('http://127.0.0.1:4173');await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await page.evaluate(async()=>{
    const now=Date.now(),base=now-10*864e5,short={id:'faded',text:'过期的合成记忆',layer:'short',exp:now-1,t:base,weight:1,decayAt:base};
    DATA.memory=[short,{...short,id:'core',layer:'core'},{...short,id:'open',unresolved:true},{...short,id:'secret',source:'secret'}];
    await saveData('memory');document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>DATA.memory[0].history?.length);
  const result=await page.evaluate(()=>[...DATA.memory.map(m=>m.weight),memoryReadable(DATA.memory[0],'chat'),memoryReadable(DATA.memory[2],'chat')]);
  assert(Math.abs(result[0]-.95**10)<1e-8);assert.deepEqual(result.slice(1),[1,1,1,false,true]);
  await page.evaluate(()=>go('memory'));
  await page.locator('[data-mm="faded"] details').evaluate(d=>d.open=true);
  await page.waitForFunction(()=>document.querySelector('[data-mm="faded"] details').textContent.includes('旧记录缺少完整历史'));
  assert.equal(await page.locator('[data-mm="faded"] polyline').count(),0);
  console.log('Ten elapsed days, exemptions, archive retention, lazy curve and insufficient history passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
