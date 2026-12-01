// Fulfil only the isolated preview build, using a new browser context each time.
const {chromium}=require('playwright');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2});
 const origin='http://127.0.0.1:4173',root=path.resolve('.preview');
 await p.route('**/*',async r=>{
   const url=new URL(r.request().url()),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(url.origin!==origin||!file.startsWith(root+path.sep))return r.abort();
   try{await fs.access(file);await r.fulfill({path:file})}catch{await r.abort()}
 });
 await p.goto(origin);await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
 if(process.env.MOTION_SHOTS){
   await p.locator('#splash').waitFor({state:'hidden'});
   await p.screenshot({path:process.env.MOTION_SHOTS+'/home.png'});
 }
 await p.evaluate(()=>{go('more');sheet(Array.from({length:80},(_,i)=>['分类 '+i,()=>{}]))});
 const group=p.locator('#sheet .sh-group').first();
 assert(await group.evaluate(n=>n.scrollHeight>n.clientHeight));
 await group.locator('button').last().scrollIntoViewIfNeeded();
 if(process.env.MOTION_SHOTS)await p.screenshot({path:process.env.MOTION_SHOTS+'/sheet.png'});
 assert(await p.locator('.sh-cancel button').evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight));
 await p.keyboard.press('Escape');await p.evaluate(()=>viewImage('apple-touch-icon.png'));
 await p.keyboard.press('Escape');assert.equal(await p.locator('#viewer.show').count(),0);
 assert.equal(await p.locator('.page.active').getAttribute('id'),'page-more');
 console.log('Long sheet, cancellation and image overlay return passed');
 await p.evaluate(()=>go('moments'));
 for(const count of [100,1000,10000]){
   const result=await p.evaluate(n=>{
     DATA.chat=Array.from({length:n},(_,i)=>({text:'合成',role:'user',t:i+1}));
     DATA.moments=Array.from({length:n},(_,i)=>({id:'fixture'+i,text:'合成动态',author:'him',t:i+1}));
     HOOKS.refresh.forEach(fn=>fn());
     const feed=document.querySelector('#feed'),post=feed.children[1],row=document.querySelector('#msgs .row');
     DATA.moments[0].liked=true;DATA.chat.at(-1).text+='追加';HOOKS.refresh.forEach(fn=>fn());
     return [feed.querySelectorAll('.post').length,post===feed.children[1],row===document.querySelector('#msgs .row'),document.querySelectorAll('#msgs .row').length,DATA.chat.length];
   },count);
   assert.deepEqual(result,[30,true,true,Math.min(300,count),count]);
 }
 await p.locator('[data-feed-more]').click();assert.equal(await p.locator('#feed .post').count(),60);
 console.log('100/1000/10000 synthetic lists: pagination, DOM identity and full history retained');
 const lazy=await p.evaluate(async()=>{
   const f=document.querySelector('#ifFrame'),initial=f.hasAttribute('src');
   const loaded=new Promise(ok=>f.addEventListener('load',ok,{once:true}));go('cards');await loaded;
   const doc=f.contentDocument;go('more');go('cards');return [initial,f.contentDocument===doc];
 });
 assert.deepEqual(lazy,[false,true]);console.log('Infinity first-entry initialization and document reuse passed');
 assert.equal(await p.locator('html').getAttribute('data-performance-mode'),'full');
 for(const mode of ['smart','eco','full']){
   await p.locator('#performanceMode').evaluate((select,value)=>{select.value=value;select.dispatchEvent(new Event('change'))},mode);
   assert.equal(await p.locator('html').getAttribute('data-performance-mode'),mode);
   assert.equal(await p.locator('html').getAttribute('data-optics'),'gl');
 }
 console.log('Performance preferences and default WebGL baseline passed');
 const media=await p.evaluate(async()=>{
   const id=await IMG.put('data:text/plain,synthetic-first');
   IMG.forget(id);
   const get=DB.get.bind(DB);let reads=0;
   DB.get=k=>{if(k===id)reads++;return get(k)};
   try{
     await Promise.all([IMG.get(id),IMG.get(id)]);
     for(let i=0;i<130;i++)IMG.remember('mock'+i,'test');
     IMG.remember('oversize','x'.repeat(IMG.maxBytes/2+1));
     return [reads,IMG.cache.has(id),IMG.cache.has('oversize'),await get(id),IMG.cache.size<=IMG.maxEntries];
   }finally{DB.get=get}
 });
 assert.deepEqual(media,[1,false,false,'data:text/plain,synthetic-first',true]);
 console.log('Concurrent media reads, LRU bounds and durable original passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
