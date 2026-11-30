const {chromium}=require('playwright'), assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('http://127.0.0.1:4173/**',r=>r.fulfill({path:path.join(__dirname,'../.preview',new URL(r.request().url()).pathname.replace(/^\/$/,'/index.html'))}));
  await page.goto('http://127.0.0.1:4173/?labPage=identity');
  await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await page.click('#identityGenerate');await page.waitForFunction(()=>document.querySelector('#identityText').value.length>0);
  await page.fill('#identityText','合成第一人称介绍');await page.click('#identitySave');
  await page.waitForFunction(()=>DATA.identities.length===1);assert(!await page.evaluate(()=>chatSystem().includes('合成第一人称介绍')));
  await page.click('#identityUse');await page.waitForFunction(()=>chatSystem().includes('合成第一人称介绍'));
  await page.click('#identityOff');await page.waitForFunction(()=>!chatSystem().includes('合成第一人称介绍'));
  const results=await page.evaluate(async()=>{
    DATA.chat=Array.from({length:8},(_,i)=>({text:i===0||i===7?'合成检索':'编号'+i,t:i+1,role:'user'}));
    S.ctx=4;S.contextMode='fixed';const fixed=contextRows().length;
    S.contextMode='smart';const smart=contextRows().length;
    S.contextMode='full';const full=contextRows().length;let blocked=false;
    try{await contextReply('system',contextRows())}catch(e){blocked=e.message.includes('容量')}
    S.contextLimits={[contextModelKey()]:9999};await contextReply('fixture',contextRows());
    const normal=inspectLatest;await sxAI('合成独立场景','样例');
    return [fixed,smart,full,blocked,normal.context.includedMessages,normal.system,inspectLatest];
  });
  assert.deepEqual(results,[4,5,8,true,8,'[已隐藏]',null]);
  console.log('Identity draft, version activation/deactivation, context selection, capacity guard, request redaction and Secret exclusion passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
