// Real browser layout with synthetic safe areas and VisualViewport metrics; no system keyboard.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const baseline=process.env.BASELINE_DIR,root=path.resolve(baseline||'.preview');
const origin='http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
 for(const [width,height,wall,standalone] of [[402,874,'sample',true],[402,874,'dark',false],[440,956,'light',false],[1024,768,'sample',false]]){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'display-mode',value:standalone?'standalone':'browser'}]});
  await p.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname);
   if(!file.startsWith(root+path.sep))return r.abort();
   return r.fulfill({path:file});
  });
  await p.goto(origin+'/?wall='+wall);await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&S.model==='synthetic'&&DB.db?.name==='preview-home365');
  // Chromium CDP does not reliably emulate installed display-mode. Exercise the
  // matching author CSS in this fixture explicitly; OS chrome remains untested.
  if(standalone)await p.evaluate(()=>{
   if(matchMedia('(display-mode: standalone)').matches)return;
   for(const sheet of document.styleSheets){
    if(sheet.href&&new URL(sheet.href).origin!==location.origin)continue;
    for(const rule of sheet.cssRules)if(rule.media?.mediaText==='(display-mode: standalone)')rule.media.mediaText='all';
   }
  });
  await p.locator('#splash').waitFor({state:'hidden'});
  if(wall==='sample'){
   await p.setInputFiles('#proofImage',path.resolve('lab/pleats.jpg'));
   await p.waitForFunction(()=>document.documentElement.dataset.proofWall==='custom');
  }
  await p.evaluate(()=>{
   DATA.chat=Array.from({length:500},(_,i)=>({text:'合成消息 '+i,role:i%2?'user':'model',t:1700000000000+i*1000}));
   go('chat');
  });
  await p.waitForTimeout(250);
  const state=()=>p.evaluate(()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.y,r.height,r.bottom]};
   const m=document.querySelector('#msgs');
   return {shell:rect('#app'),wall:rect('#bg'),source:rect('#wallSourceCanvas'),avatar:rect('#chatAv'),clock:rect('#hsBtn'),input:rect('.inputbar'),dock:rect('#tabbar'),top:m.scrollTop,gap:m.scrollHeight-m.clientHeight-m.scrollTop};
  });
  const viewport=async(h,offset)=>p.evaluate(async([h,offset])=>{
   Object.defineProperties(visualViewport,{height:{configurable:true,value:h},offsetTop:{configurable:true,value:offset},pageTop:{configurable:true,value:offset}});
   visualViewport.dispatchEvent(new Event('resize'));visualViewport.dispatchEvent(new Event('scroll'));
   await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
  },[h,offset]);
  async function shot(name,clip){
   if(!process.env.SHOTS||width!==402||!standalone)return;
   await fs.mkdir(process.env.SHOTS,{recursive:true});
   await p.screenshot({path:path.join(process.env.SHOTS,(baseline?'before':'after')+'-'+name+'.png'),clip});
  }
  const original=await state(),h=height-320;
  const edge=await p.evaluate(()=>{
   const strip=[...document.body.children].find(el=>el.style.zIndex==='150'&&el.style.position==='fixed'&&el.style.pointerEvents==='none');
   return {strip:strip?.getBoundingClientRect().height||0,meta:document.querySelector('meta[name=viewport]').content,root:document.documentElement.scrollHeight};
  });
  if(baseline)assert(edge.strip>0);else assert.equal(edge.strip,0);
  assert(!edge.meta.includes('user-scalable=no')&&!edge.meta.includes('maximum-scale'));
  assert(original.wall[0]<=0&&original.wall[2]>=height);
  await shot('chat');
  for(let cycle=0;cycle<20;cycle++){
   const latest=cycle%2===1;
   await p.locator('#msgs').evaluate((m,end)=>m.scrollTop=end?m.scrollHeight:384,latest);
   const old=await state();await p.locator('#chatInput').focus();
   for(const pan of [0,24,320]){
    await viewport(h,pan);const s=await state();
    if(!baseline){
     assert.deepEqual(s.shell,original.shell);assert.deepEqual(s.wall,original.wall);assert.deepEqual(s.source,original.source);
     assert.equal(s.dock[1],0);assert(Math.abs(s.input[2]-h-pan)<=3);
     assert.equal(s.avatar[0]-pan,original.avatar[0]);assert.equal(s.clock[0]-pan,original.clock[0]);
     assert(latest?s.gap<2:Math.abs(s.top-old.top)<2);
    }
   }
   if(cycle===0)await shot('panned',{x:0,y:320,width,height:h});
   await p.locator('#chatInput').evaluate(input=>{
    input.dispatchEvent(new CompositionEvent('compositionstart',{data:'pin'}));
    input.value='拼音合成草稿\n第二行\n第三行';
    input.dispatchEvent(new InputEvent('input',{isComposing:true,bubbles:true}));
    input.dispatchEvent(new CompositionEvent('compositionend',{data:'拼音'}));
   });
   if(!baseline){const s=await state();assert(latest?s.gap<2:Math.abs(s.top-old.top)<2)}
   await p.locator('#chatInput').blur();await viewport(height-28,0);
   if(!baseline)assert.equal((await state()).dock[1],0);
   await viewport(height,0);
   if(!baseline){const s=await state();assert.deepEqual(s.dock,original.dock);assert.deepEqual(s.avatar,original.avatar);assert.deepEqual(s.shell,original.shell)}
  }
  await p.locator('#chatInput').focus();await viewport(h,24);
  await p.evaluate(()=>go('more'));await viewport(height,0);await p.evaluate(()=>go('chat'));
  assert.equal(await p.locator('#chatInput').inputValue(),'拼音合成草稿\n第二行\n第三行');
  assert.equal(await p.evaluate(()=>DATA.chat.length),500);
  if(!baseline)assert.equal(await p.locator('body.kb').count(),0);
  console.log(width,height,wall,standalone?'standalone CSS fixture':'browser fixture','passed');
  await p.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
