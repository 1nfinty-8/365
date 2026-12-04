const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,
   serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname)}):r.abort()});
  await p.goto(origin+'/swipe-return.html?wall=stripes&renderer=gl&homeCompare=1');
  await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
  await p.locator('#splash').waitFor({state:'hidden'});
  const panel=p.locator('#return-probe'),cdp=await p.context().newCDPSession(p);
  const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const swipe=async distance=>{
   await touch('touchStart',[{x:28,y:390}]);
   for(let n=1;n<=7;n++){
    await touch('touchMove',[{x:28+Math.round(distance*n/7),y:390}]);
    await p.waitForTimeout(18);
   }
   await touch('touchEnd');
  };
  const stable=expected=>p.waitForFunction(expected=>!NavigationTransition.active()&&document.querySelector('.page.active')?.id===expected,expected);
  const enter=async name=>{await p.locator('#page-home [data-go="'+name+'"]').tap();await stable('page-'+name)};
  const back=()=>p.locator('.page.active [aria-label="返回"]').first().tap();
  const arm=()=>panel.locator('[data-arm]').tap();
  const copy=async()=>{
   await panel.locator('[data-copy]').tap();
   await panel.getByText('已复制',{exact:true}).waitFor();
   return JSON.parse(await p.evaluate(()=>navigator.clipboard.readText()));
  };
  for(const [source,destination] of [['days','him'],['him','days']]){
   await enter(source);await arm();await back();await stable('page-home');
   await enter(destination);
   await copy();
   await back();await stable('page-home');
   await enter(source);await arm();await swipe(170);await stable('page-home');
   await enter(destination);
   await copy();
   await back();await stable('page-home');
   await enter(source);await arm();await swipe(43);await stable('page-'+source);await copy();
   await back();await stable('page-home');
  }
  await enter('days');await arm();
  await p.evaluate(()=>history.back());
  await stable('page-home');
  await copy();
  await enter('days');await arm();
  await p.evaluate(()=>document.addEventListener('touchend',()=>history.back(),{once:true}));
  await swipe(170);await stable('page-home');
  await p.waitForFunction(()=>history.state?.__365BackBridge==='current');
  const report=await copy();
  const overlap=report.runs.pop();
  assert.equal(overlap.redirects,1);
  assert(overlap.events.some(e=>e.kind==='history-bridge'&&e.alreadyHandled===true));
  report.browserOverlap=overlap;
  const native=report.runs.pop();
  assert.equal(native.kind,'浏览器历史返回');assert.equal(native.redirects,1);
  assert(native.events.some(e=>e.kind==='history-bridge'&&e.alreadyHandled===false));
  report.browserHistory=native;
  assert.deepEqual(report.viewport,[402,714,3]);assert.equal(report.renderer,'gl');
  assert.equal(report.runs.length,6);assert(report.database.events.some(e=>e.kind==='open-success'));
  for(const [index,run] of report.runs.entries()){
   const kind=index%3,events=run.events.map(e=>e.kind);
   assert(run.frames.some(frame=>frame.draws>0));
   assert(run.frames.some(frame=>frame.pages?.['page-home']&&frame.pages?.[run.from]));
   assert.equal(run.release.layers,0);assert.equal(run.release.inert,0);assert.equal(run.release.variables,0);
   if(kind===0){assert.equal(run.kind,'返回按钮');assert.equal(run.redirects,1)}
   if(kind===1){assert(events.includes('gesture-release'));assert.equal(run.redirects,1);assert(run.frames.some(f=>f.inputToApplyMs>=0))}
   if(kind===2){assert(events.includes('rebound'));assert.equal(run.redirects,0);assert(run.frames.some(f=>f.phase==='rebound'))}
   if(kind!==2)assert(run.events.some(e=>e.kind==='route-commit'&&e.page!=='home'&&e.at>=run.clearedAt));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(report,null,2));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
