const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,webkit}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=process.env.NAV_ENGINE==='webkit'?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 async function fixture(coldFailure=false){
  const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname)}):r.abort();
  });
  if(coldFailure)await p.addInitScript(()=>{
   const open=IDBFactory.prototype.open;
   IDBFactory.prototype.open=function(...args){
    const request=open.apply(this,args);
    request.addEventListener('success',()=>request.result.close(),{once:true});
    return request;
   };
  });
  await p.goto(origin+'/home-hit.html?wall=stripes&renderer=gl&homeCompare=1');
  return p;
 }
 try{
  const p=await fixture(),read=()=>p.evaluate(()=>homeHitIDB.report());
  await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
  await p.locator('#splash').waitFor({state:'hidden'});
  const activate=()=>p.locator('#page-home [data-go=him]').tap();
  const settle=()=>p.waitForFunction(()=>!NavigationTransition.active());
  const back=()=>p.locator('#page-him [aria-label=返回]').tap();
  await activate();await settle();await back();await settle();
  await p.evaluate(()=>{
   window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
   document.dispatchEvent(new Event('visibilitychange'));
  });
  const initial=await read();
  assert.equal(initial.events.filter(item=>item.kind==='open-success').length,1);
  assert(!initial.events.some(item=>item.kind==='close-call'||item.kind==='close-event'));
  assert(initial.events.some(item=>item.kind==='pageshow'&&item.persisted));
  await p.evaluate(()=>{
   const pending=DB.get('settings');
   DB.db.close();
   window.afterClose=pending.then(()=>DB.get('settings')).then(()=>null,error=>error.name);
  });
  assert.equal(await p.evaluate(()=>afterClose),'InvalidStateError');
  await activate();
  await p.locator('#page-him.active').waitFor();await settle();
  assert.equal(await p.locator('html').getAttribute('data-optics'),'gl');
  const resumed=await read();
  const fault=resumed.events.find(item=>item.kind==='transaction-throw');
  assert(fault.closeRequested&&fault.closing);
  assert(fault.frames.some(frame=>frame.startsWith('app-hit.js:')));
  assert(resumed.events.some(item=>item.kind==='route-commit'&&item.page==='him'&&item.at>=fault.at));
  await p.close();
  const cold=await fixture(true);
  await cold.waitForFunction(()=>homeHitIDB.report().events.some(item=>item.kind==='boot-error'));
  const failed=await cold.evaluate(()=>({events:homeHitIDB.report().events,
   ready:document.documentElement.dataset.previewReady??false,optics:document.documentElement.dataset.optics}));
  assert.equal(failed.ready,false);
  assert(failed.events.some(item=>item.kind==='transaction-throw'&&item.closing));
  assert(!failed.events.some(item=>item.kind==='boot-complete'));
  console.log(JSON.stringify({normal:initial,afterClose:resumed,coldStart:failed},null,2));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
