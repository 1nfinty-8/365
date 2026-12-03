const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,
   serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)}):r.abort()});
  await page.goto(origin+'/home-hit.html?wall=stripes&renderer=gl&homeCompare=1');
  await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
  await page.locator('#splash').waitFor({state:'hidden'});
  const box=page.locator('#home-hit-controls'),him=page.locator('#page-home [data-go="him"]');
  const bounds=()=>him.boundingBox();
  const hit=()=>page.evaluate(()=>[[283,307],[303,370]].map(([x,y])=>{
   const n=document.elementFromPoint(x,y);return {go:n.closest('[data-go]')?.dataset.go,tag:n.localName,classes:n.className};
  }));
  assert.equal(await page.evaluate(()=>typeof window.homeHitCapture),'undefined');
  const initial=await bounds(),before=await hit();
  assert.equal(before[0].tag,'div');assert.equal(before[0].go,undefined);assert.equal(before[1].go,'him');
  await box.locator('[data-toggle]').tap();
  const outline=page.locator('#home-hit-outline');
  const gl=outline.locator('.optical').filter({hasText:'GL him'});
  await gl.waitFor();
  assert.deepEqual(await hit(),before);
  assert.deepEqual(await bounds(),initial);
  assert(Math.abs((await gl.boundingBox()).y-initial.y)<1);
  await box.locator('[data-points]').tap();
  await page.touchscreen.tap(283,307);
  assert.equal(await page.locator('.page.active').getAttribute('id'),'page-home');
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  await touch('touchStart',[{x:303,y:370}]);
  await page.waitForFunction(()=>Number(document.querySelector('#page-home [data-go="him"]').style.getPropertyValue('--press-scale'))>0&&
   Number(document.querySelector('#page-home [data-go="him"]').style.getPropertyValue('--press-scale'))<.984);
  await page.waitForFunction(width=>[...document.querySelectorAll('#home-hit-outline .optical')].some(n=>
   n.textContent==='GL him'&&n.getBoundingClientRect().width<width-4),initial.width);
  const pressed=await gl.boundingBox();
  assert(pressed.width<initial.width-4);
  assert.deepEqual(await bounds(),initial);
  assert.equal((await hit())[1].go,'him');
  await touch('touchCancel');
  await page.waitForFunction(width=>[...document.querySelectorAll('#home-hit-outline .optical')].some(n=>
   n.textContent==='GL him'&&Math.abs(n.getBoundingClientRect().width-width)<1),initial.width);
  await page.touchscreen.tap(303,370);
  await page.locator('#page-him.active').waitFor();
  await page.waitForFunction(()=>!NavigationTransition.active());
  await page.locator('#page-him [aria-label="返回"]').tap();
  await page.waitForFunction(()=>!NavigationTransition.active()&&document.querySelector('#page-home.active'));
  await gl.waitFor();
  assert.deepEqual(await bounds(),initial);
  assert.deepEqual(await hit(),before);
  await box.locator('[data-copy]').tap();
  await box.getByText('已复制',{exact:true}).waitFor();
  const report=JSON.parse(await page.evaluate(()=>navigator.clipboard.readText()));
  const failure=report.records.find(entry=>entry.type==='reported-failure-point');
  assert.equal(failure.stack[0].class,'wrap');
  assert.equal(failure.hitPath.find(n=>n.id==='page-home').tag,'section');
  assert.equal(failure.canvas.hidden,false);
  assert(failure.optical.find(n=>n.name==='him').rect.top>307);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}});
  const layouts=[];
  for(const height of [670,714,760]){
   await page.setViewportSize({width:402,height});
   await page.waitForFunction(height=>visualViewport.height===height,height);
   await page.waitForFunction(()=>{
    const button=document.querySelector('#page-home [data-go="him"]');
    const optical=[...document.querySelectorAll('#home-hit-outline .optical')].find(n=>n.textContent==='GL him');
    return optical&&Math.abs(optical.getBoundingClientRect().top-button.getBoundingClientRect().top)<1;
   });
   layouts.push({height,bounds:await bounds(),hit:await hit()});
  }
  await box.locator('[data-toggle]').tap();
  assert.equal(await page.evaluate(()=>typeof window.homeHitCapture),'undefined');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({viewport:[402,714,3],initial,pressed,hit:before,afterReturn:initial,safeAreaLayouts:layouts}));
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
