// A synthetic resize of the positioning container models conflicting layout and
// visual viewport signals. Device measurements must be collected on the device.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
 const before=!!process.env.BASELINE_DIR,root=path.resolve(process.env.BASELINE_DIR||'.preview');
 const p=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://127.0.0.1:4173')return r.abort();
   return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)})});
 await p.goto('http://127.0.0.1:4173/?labPage=chat&viewportAudit=1');
 await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&S.model==='synthetic');
 if(before)await p.addScriptTag({content:await fs.readFile('preview/viewport-audit.js','utf8')});
 await p.locator('#splash').waitFor({state:'hidden'});
 const sample=label=>p.evaluate(l=>previewViewportSample(l),label);
 const first=await sample('before focus');
 await p.locator('#chatInput').focus();
 await p.evaluate(()=>{
   Object.defineProperties(visualViewport,{height:{configurable:true,value:554},offsetTop:{configurable:true,value:320},pageTop:{configurable:true,value:0}});
   fit();
 });
 const pan=await sample('offsetTop advances while document origin stays fixed');
 await p.evaluate(()=>{document.querySelector('#app').style.height='554px';fit()});
 const during=await sample('positioning container also shrinks');
 if(!before){
   assert.equal(pan.boxes['#chatAv'][1],first.boxes['#chatAv'][1]);
   assert(during.keyboard);assert.equal(during.boxes['#tabbar'][3],0);
   assert.equal(during.boxes['#chatAv'][1],first.boxes['#chatAv'][1]);
   const [,y,,h]=during.boxes['.inputbar'];assert(Math.abs(y+h-554)<3);
   assert.deepEqual(during.boxes['#wallScene'],first.boxes['#wallScene']);
 }
 await p.evaluate(()=>{Object.defineProperty(visualViewport,'pageTop',{configurable:true,value:320});fit()});
 const small=await sample('panned signal with an already resized container');
 if(!before)assert(small.boxes['.inputbar'][1]+small.boxes['.inputbar'][3]<=small.boxes['#app'][3]);
 await p.locator('#chatInput').blur();await p.evaluate(()=>{document.querySelector('#app').style.height='';for(const k of ['height','offsetTop','pageTop'])delete visualViewport[k];fit()});
 const last=await sample('restored');
 for(const route of ['home','moments','chat']){
   await p.evaluate(r=>go(r),route);
   const snap=await sample(route);
   assert.equal(snap.scrollHeight,snap.clientHeight);assert.equal(snap.scrollY,0);
   if(!before)assert.deepEqual(snap.boxes['#wallScene'],snap.boxes['#surfaceCanvas']);
 }
 assert.deepEqual(last.boxes['.inputbar'],first.boxes['.inputbar']);
 // Exercise the real send/schedule/context/mock/parse/save path including a reload.
 await p.fill('#chatInput','合成联调');await p.click('#sendBtn');
 await p.waitForFunction(()=>DATA.chat.at(-1)?.text==='这是合成测试回复。');
 await p.waitForFunction(async()=>(await DB.get('chat')).at(-1)?.role==='model');
 await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&DATA.chat.at(-1)?.text==='这是合成测试回复。');
 // Fail one local mock completion, then exercise the user-visible retry button.
 await p.evaluate(()=>{
   const local=window.fetch;let failed=false;
   window.fetch=async(input,options)=>{
     if(!failed&&new URL(input,location.href).pathname==='/chat/completions'){
       failed=true;return new Response('{}',{status:503});
     }
     return local(input,options);
   };
 });
 await p.fill('#chatInput','合成重试');await p.click('#sendBtn');await p.locator('#rtBtn').click();
 await p.waitForFunction(async()=>{
   const chat=await DB.get('chat');return chat.filter(m=>m.text==='合成重试').length===1&&chat.filter(m=>m.text==='这是合成测试回复。').length===2;
 });
 if(process.env.REPORT)await fs.writeFile(process.env.REPORT,JSON.stringify([first,pan,during,small,last],null,2)+'\n');
 console.log(before?'baseline':'candidate','geometry, range, routes and persisted synthetic reply passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
