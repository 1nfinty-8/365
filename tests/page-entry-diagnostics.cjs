const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');
(async()=>{
 const isWebKit=process.env.NAV_ENGINE==='webkit';
 const browser=isWebKit?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,
   serviceWorkers:'block',permissions:isWebKit?[]:['clipboard-read','clipboard-write']});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname)}):r.abort()});
  await p.goto(origin+'/page-entry.html?wall=stripes&renderer=gl&homeCompare=1');
  await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
  await p.locator('#splash').waitFor({state:'hidden'});
  let completed=0;
  for(const name of ['him','days','more','him','days','more']){
   await p.locator('.home-links [data-go="'+name+'"]').tap();
   await p.locator('#page-'+name+'.active').waitFor();
   await p.waitForFunction(()=>!NavigationTransition.active());
   await p.waitForFunction(n=>pageEntryProbe.report().runs.length===n,++completed);
   await p.locator('#page-'+name+' [aria-label="返回"]').tap();
   await p.waitForFunction(()=>!NavigationTransition.active()&&document.querySelector('#page-home.active'));
  }
  const report=await p.evaluate(()=>pageEntryProbe.report());
  assert.equal(report.runs.length,6);
  for(const result of report.runs){
   assert(result.events.some(e=>e.kind==='route-commit'&&e.page===result.page));
   assert(result.events.some(e=>e.kind==='presentation-opportunity'));
   assert(result.events.some(e=>e.kind==='transition-cleared'&&!e.inert&&e.backHit));
   assert(result.frames.some(f=>f.pages['page-'+result.page]));
   assert(result.hooks.some(h=>h.origin?.startsWith('hub.js:')));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(report,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
