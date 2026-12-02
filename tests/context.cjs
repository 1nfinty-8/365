const {chromium}=require('playwright'), assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  await page.route('http://127.0.0.1:4173/**',r=>r.fulfill({path:path.join(__dirname,'../.preview',new URL(r.request().url()).pathname.replace(/^\/$/,'/index.html'))}));
  await page.goto('http://127.0.0.1:4173/?labPage=him');
  await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  assert(await page.evaluate(()=>personaText().includes('现实身份为 AI')&&personaText().includes(S.persona)));
  const card=page.locator('#himGrid > button').first();
  assert.equal(await card.getAttribute('data-go'),'identity');
  assert.equal(await card.locator('.hm-pl').innerText(),'天蝎座 · ENTJ · 11月12日');
  await page.evaluate(()=>{S.himProfile.find(x=>x.k==='MBTI').v='样例';refreshAll()});
  assert.equal(await card.locator('.hm-pl').innerText(),'天蝎座 · 样例 · 11月12日');
  assert.equal(await page.locator('#himGrid [data-go=identity]').count(),1);
  assert.equal(await card.locator('.av').count(),1);
  await card.click();assert.equal(await page.locator('#identityName').innerText(),'陆择');
  assert(await page.locator('#identityEditor').isHidden());
  assert.match(await page.locator('#identityName').evaluate(el=>getComputedStyle(el).fontFamily),/Songti SC/);
  const menu=async name=>{await page.click('#identityMenu');await page.locator('#sheet').getByText(name,{exact:true}).click()};
  await menu('编辑人物档案');await page.locator('#page-hprof.active').waitFor();
  await page.locator('#page-hprof [aria-label=返回]').click();
  await menu('编辑与生成');
  await page.click('#identityGenerate');await page.waitForFunction(()=>document.querySelector('#identityText').value.length>0);
  await page.evaluate(()=>{window.normalFetch=window.fetch;window.fetch=async()=>new Response('{}',{status:503})});
  const previous=await page.inputValue('#identityText');await page.click('#identityGenerate');
  await page.waitForFunction(()=>!document.querySelector('#identityGenerate').disabled);
  assert.equal(await page.inputValue('#identityText'),previous);
  await page.evaluate(()=>window.fetch=window.normalFetch);
  await page.fill('#identityText','合成第一人称介绍');await page.click('#identitySave');
  await page.waitForFunction(()=>DATA.identities.length===1);assert(!await page.evaluate(()=>chatSystem().includes('合成第一人称介绍')));
  await menu('版本对照与恢复');
  page.once('dialog',d=>d.dismiss());await page.click('#identityUse');assert(!await page.evaluate(()=>DATA.identities.some(v=>v.active)));
  page.once('dialog',d=>d.accept());await page.click('#identityUse');await page.waitForFunction(()=>chatSystem().includes('合成第一人称介绍'));
  assert.equal(await page.locator('#identityReading').innerText(),'合成第一人称介绍');
  await menu('版本对照与恢复');page.once('dialog',d=>d.accept());await page.click('#identityOff');await page.waitForFunction(()=>!chatSystem().includes('合成第一人称介绍'));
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
  const sources=await page.evaluate(async()=>{
    S.contextMode='fixed';const context={scene:'chat',sources:[],hits:[]};
    const system=chatSystem(context);await contextReply(system,contextRows(),context);
    return inspectLatest.context.sources.map(x=>x.source);
  });
  assert(sources.includes('settings.persona'));assert(sources.includes('profile.js'));
  const budget=await page.evaluate(async()=>{
    S.contextMode='smart';S.contextLimits={[contextModelKey()]:1400};
    const rows=[{role:'user',t:1,text:'a'.repeat(500)},{role:'model',t:2,text:'中段'},{role:'user',t:3,text:'最新'}];
    await contextReply('测试',rows);
    const {context,messages,usage}=inspectLatest;
    let blocked=false;try{await contextReply('超'.repeat(500),rows)}catch{blocked=true}
    return [context.budgetOmitted,context.omittedTimeRange,messages.at(-1).text,usage,blocked];
  });
  assert.deepEqual(budget,[1,[1,1],'最新',null,true]);
  console.log('Identity draft, version activation/deactivation, context selection, capacity guard, request redaction and Secret exclusion passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
