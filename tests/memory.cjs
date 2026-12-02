const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 let b=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const root=path.resolve(__dirname,'../.preview');
 const page=await b.newPage({viewport:{width:820,height:1180},serviceWorkers:'block'});
 let errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
 const u=new URL(r.request().url());if(u.origin!=='http://127.0.0.1:4173'){external.push(u.origin);return r.abort()}
 return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
 });
 await page.goto('http://127.0.0.1:4173');await page.waitForFunction(()=>typeof S!=='undefined'&&S.model==='synthetic'&&DATA.chat.length);
 await page.waitForTimeout(350);
 assert.equal(await page.evaluate(()=>new Set(Array.from({length:10000},newBatchId)).size),10000);

 await page.evaluate(async()=>{const timestamp=Date.now()+100000;DATA.chat=Array.from({length:45},(_,i)=>({role:'user',text:'合成读书'+i,t:timestamp}));await saveData('chat');});
 const run=async()=>{await page.evaluate(()=>{document.querySelector('#mmSum').click();document.querySelector('#sheet [data-a="0"]').click()});await page.waitForTimeout(350)};
 await run();await run();
 let result=await page.evaluate(()=>[DATA.memProgress[0]?.ids.length,DATA.memory.length,DATA.memory[0]?.sourceIds.length]);console.log(result);assert.deepEqual(result,[45,1,30]);
 await page.evaluate(async()=>{
   DATA.chat.push({role:'user',text:'合成新增消息',t:Math.max(...DATA.chat.map(m=>m.t))+1});
   await saveData('chat');

   window.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:'无效返回'}}]}));
 });
 await run();
 assert.equal(await page.evaluate(()=>DATA.memProgress[0].ids.length),45);
 await page.evaluate(async()=>{
   window.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({memories:[{text:'合成样例：不再喜欢读书',layer:'long',unresolved:false,confidence:.95}],todos:[],resolved:[]})}}]}));
   // Change the disk snapshot like a competing tab; a failed compare must abort all outputs.
   await DB.set('mcand',[{id:'concurrent'}]);
 });
 await run();
 assert.deepEqual(await page.evaluate(async()=>[(await DB.get('memProgress'))[0].ids.length,(await DB.get('mcand'))[0].id]),[45,'concurrent']);
 await page.evaluate(()=>DB.set('mcand',[]));await run();
 assert.deepEqual(await page.evaluate(()=>[DATA.memory.length,DATA.mcand[0].text,DATA.memProgress[0].ids.length]),[1,'合成样例：不再喜欢读书',1]);
 await page.evaluate(async()=>{
   const old=DATA.chat[0].t-50000;
   DATA.chat.push({role:'user',text:'迟到的合成消息',t:old});await saveData('chat');
 });
 const late=await page.evaluate(()=>pendingBatch('memProgress',S.memUpTo,m=>!!m.text).map(m=>m.text));
 assert.deepEqual(late,['迟到的合成消息']);await run();await run();
 assert.equal(await page.evaluate(()=>pendingBatch('memProgress',S.memUpTo,m=>!!m.text).length),0);
 const accept=()=>page.evaluate(()=>document.querySelector('[data-mca="ok"]').click());
 const id=await page.evaluate(async()=>{const id=DATA.mcand[0].id;await DB.set('memory',[{id:'other-tab'}]);return id});
 await accept();await page.waitForTimeout(120);
 assert.deepEqual(await page.evaluate(async()=>[DATA.mcand.length,(await DB.get('memory'))[0].id]),[1,'other-tab']);
 await page.evaluate(()=>saveData('memory'));await accept();
 await page.waitForFunction(()=>!DATA.mcand.length);
 assert.equal(await page.evaluate(async id=>(await DB.get('memory')).filter(m=>m.id===id).length,id),1);
 const check=await page.evaluate(async()=>{
 let m={id:'example',text:'合成读书',layer:'short',exp:Date.now()+999999,hits:2,scopes:['chat'],on:true,unresolved:true};
 DATA.memory.push(m);const hits=[];chatSystem({scene:'chat',hits});const before=m.hits;
 await saveData("memory");await recordMemoryHits(hits,"合成读书");m=DATA.memory.at(-1);const promoted=m.layer==='long';await recordMemoryHits(hits,'合成读书');if(m.hits!==3)throw Error('cooldown');m.layer='short';m.unresolved=false;m.exp=1;m.unresolved=true;if(!memoryReadable(m,'chat'))throw Error('unresolved exemption');m.unresolved=false;const stale=memoryReadable(m,'chat');
 m.exp=null;m.layer='core';m.scopes=['secret'];return [before,promoted,stale,chatSystem({scene:'chat'}).includes('合成读书\n'),secretSystem('测试').includes('合成读书')];
 });console.log(check);assert.deepEqual(check,[2,true,false,false,true]);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
