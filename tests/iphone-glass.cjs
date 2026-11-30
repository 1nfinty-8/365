// Serve the generated synthetic build at the Stage 0 loopback origin.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try{
  const page=await browser.newPage({viewport:{width:402,height:874},hasTouch:true,isMobile:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await page.locator('#splash').waitFor({state:'hidden'});
  const bar=page.locator('#tabbar'),route=()=>page.locator('.page.active').getAttribute('id');
  const state=()=>bar.getAttribute('data-lens-state');
  const waitState=s=>page.waitForFunction(x=>document.querySelector('#tabbar').dataset.lensState===x,s);
  const home=page.locator('#page-home');
  const boxes=await home.locator('.home-links button').evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().toJSON()));
  assert(boxes[1].top>=boxes[0].bottom&&boxes[2].top>=boxes[1].bottom&&boxes[0].width>boxes[0].height*4);
  assert(await home.evaluate(h=>parseFloat(getComputedStyle(h.querySelector('#dayNum')).fontSize)>4*parseFloat(getComputedStyle(h.querySelector('.brand')).fontSize)));
  const bounds=await bar.boundingBox(),y=bounds.y+bounds.height/2;
  const x=i=>bounds.x+bounds.width*(i+.5)/4;
  assert.equal(await state(),'idle');assert.equal(await bar.evaluate(b=>getComputedStyle(b,'::after').opacity),'0');
  await page.mouse.move(x(0),y);await page.mouse.down();assert.equal(await state(),'pressed');
  await page.mouse.move(x(3),y,{steps:8});assert.equal(await state(),'dragging');
  assert.equal(await bar.locator('.preselected').getAttribute('data-go'),'me');assert.equal(await bar.locator('button.on').getAttribute('data-go'),'home');
  assert.equal(await route(),'page-home');assert(await bar.locator('button').evaluateAll(bs=>bs.every(b=>getComputedStyle(b).transform==='none')));
  await page.mouse.up();assert.equal(await state(),'settling');assert.equal(await route(),'page-home');
  await waitState('idle');assert.equal(await route(),'page-me');
  await page.mouse.move(x(3),y);await page.mouse.down();await page.mouse.move(x(1),y,{steps:5});
  await bar.evaluate(b=>b.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true})));
  assert.equal(await state(),'cancelled');await page.mouse.up();await waitState('idle');assert.equal(await route(),'page-me');
  assert.equal(await bar.locator('.preselected').count(),0);
  const client=await page.context().newCDPSession(page);
  const touch=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  await touch('touchStart',[{x:x(3),y,id:1}]);
  await touch('touchMove',[{x:x(2),y,id:1}]);await waitState('dragging');
  await touch('touchStart',[{x:x(2),y,id:1},{x:x(1),y,id:2}]);await waitState('cancelled');
  await touch('touchEnd',[]);await waitState('idle');assert.equal(await route(),'page-me');
  await page.click('#tabbar [data-go=home]');await waitState('idle');await page.locator('#proofOpen').evaluate(b=>b.click());
  const studies=page.locator('#proof .specimen');await page.waitForFunction(()=>document.querySelectorAll('#proof .specimen').length===6);
  for(let i=0;i<6;i++){
   const sample=studies.nth(i);assert.equal(await sample.locator('p').count(),8);
   assert.deepEqual((await sample.innerText()).split('\n').filter(Boolean),['0123456789','365','228','365 · infinity','About him.','Our Days.','MORE','365 · 一封写给明天的信']);
   await page.selectOption('#proofFont','ProofLatin'+i);
   assert((await page.locator('#dayNum').evaluate(n=>getComputedStyle(n).fontFamily)).includes('ProofLatin'+i));
  }
  for(const mode of ['light','dark','sample']){
   await page.selectOption('#proofWall',mode);await page.click('#proofClose');
   assert.equal(await page.locator('html').getAttribute('data-proof-wall'),mode);
   if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/home-'+mode+'.png'});
   await page.locator('#proofOpen').evaluate(b=>b.click());
  }
  await page.setInputFiles('#proofImage',require('path').resolve('lab/pleats.jpg'));await page.waitForFunction(()=>document.documentElement.dataset.proofWall==='custom');
  await page.reload();await page.waitForSelector('#proofOpen',{state:'attached'});assert(!(await home.getAttribute('style'))?.includes('ProofLatin'));
  const failurePage=await browser.newPage();
  await failurePage.route('**/gfsdidot.ttf',r=>r.abort());
  await failurePage.goto(origin+'/?typeLab=1');
  const failed=failurePage.locator('#proof article').first();
  await failed.getByText('加载失败 · 样张不可用',{exact:true}).waitFor();
  assert(await failurePage.locator('#proofFont option[value=ProofLatin0]').evaluate(o=>o.disabled));
  assert.equal(await failed.locator('.specimen').count(),0);await failurePage.close();
  assert.deepEqual(errors,[]);
  console.log('Five gesture states, deferred commit, cancellation, home hierarchy, six loaded font files, failed face, three wallpapers and local image passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
