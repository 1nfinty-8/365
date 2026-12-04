const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,webkit}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=process.env.NAV_ENGINE==='webkit'?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)}):r.abort()});
  await p.addInitScript(()=>{
    const open=IDBFactory.prototype.open;
    window.fixtureOpens=0;
    IDBFactory.prototype.open=function(name,...args){
      const request=open.call(this,name,...args);
      if(name==='preview-home365')request.addEventListener('success',()=>window.fixtureOpens++,{once:true});
      return request;
    };
  });
  await p.goto(origin+'/index.html');
  await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  const out=await p.evaluate(async()=>{
   if(DB.db.name!=='preview-home365')throw Error('Synthetic fixture required');
   const key='idb-reconnect-fixture';
   await DB.set(key,1);
   const old=DB.db;
   const pending=DB.set('idb-pending',17);
   old.close();
   // A close-pending connection may still be referenced before an event is seen.
   await Promise.all([pending,DB.set(key,2),DB.set('idb-concurrent',3)]);
   const reopened=DB.db!==old,values=await Promise.all([DB.get(key),DB.get('idb-pending'),DB.get('idb-concurrent')]);
   const next=DB.db;let attempts=0, aborted=false;
   try{await DB.run('readwrite',tx=>new Promise((res,rej)=>{
    attempts++;
    const put=tx.objectStore('kv').put(99,key);
    put.onsuccess=()=>tx.abort();
    tx.onabort=()=>rej(new Error('aborted after write'));
    tx.oncomplete=res;
   }))}catch(error){aborted=error.message==='aborted after write'}
   const rolledBack=await DB.get(key);
   let requestFailed=false;
   try{await DB.req('readwrite',store=>{store.put(100,key);throw new Error('fixture callback')})}
   catch(error){requestFailed=error.message==='fixture callback'}
   const afterCallback=await DB.get(key);
   next.close();next.dispatchEvent(new Event('close'));
   const invalidated=DB.db===null;
   const read=await DB.get(key);
   const sent=window.fixtureOpens;
   const db=DB.db;
   const upgraded=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(db.name,2);
    r.onsuccess=()=>{r.result.close();resolve(true)};
    r.onerror=()=>reject(r.error);
   });
   let versionBlocked=false;
   try{await DB.get(key)}catch(error){versionBlocked=error.message.includes('版本')}
   return {reopened,values,attempts,aborted,rolledBack,requestFailed,afterCallback,invalidated,read,sent,upgraded,versionBlocked};
  });
  assert(out.reopened&&out.aborted&&out.requestFailed&&out.invalidated&&out.upgraded&&out.versionBlocked);
  assert.deepEqual(out.values,[2,17,3]);assert.equal(out.rolledBack,2);assert.equal(out.afterCallback,2);
  assert.equal(out.read,2);assert.equal(out.attempts,1);assert.equal(out.sent,3);
  console.log(JSON.stringify(out,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
