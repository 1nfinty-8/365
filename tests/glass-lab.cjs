// Render only generated assets, in isolated browser contexts.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const root=path.resolve(__dirname,'../.preview');
const origin='http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
 for(const [width,height] of [[402,874],[440,956],[768,1024]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort()}
   const file=path.join(root,u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname);
   await r.fulfill({path:file});
  });
  await page.goto(origin+'/lab/');
  await page.waitForFunction(()=>document.getElementById('fonts').textContent.includes('已加载'));
  assert.equal(await page.locator('#dock button').count(),4);
  assert(await page.locator('#splash').isHidden());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await page.locator('#eco').isChecked());await page.locator('#eco').uncheck();
  for(const [value,expected] of [['gl','WebGL'],['svg','SVG'],['css','CSS']]){
    await page.selectOption('#engine',value);
    await page.waitForFunction(e=>document.getElementById('modeState').textContent.startsWith(e),expected);
  }
  const changed=await page.evaluate(async()=>{
   const wall=document.querySelector('#wall'),before=wall.toDataURL();
   document.querySelector('#scroll').scrollTop=100;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   return before!==wall.toDataURL();
  });assert(changed);
  await page.selectOption('#engine','gl');
  await page.locator('#eco').check();await page.waitForFunction(()=>document.getElementById('modeState').textContent.includes('节能'));
  await page.locator('#eco').uncheck();
  const nav=page.locator('#dock');await nav.scrollIntoViewIfNeeded();const box=await nav.boundingBox();
  const y=box.y+box.height/2;
  await page.mouse.move(box.x+box.width*.125,y);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.62,y,{steps:8});await page.mouse.up();
  assert.equal(await page.locator('#dock [aria-current=true]').getAttribute('aria-label'),'朋友圈');
  await page.mouse.move(box.x+box.width*.61,y);await page.mouse.down();await page.mouse.move(box.x+box.width*.88,y);
  await nav.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true})));await page.mouse.up();
  assert.equal(await page.locator('#dock [aria-current=true]').getAttribute('aria-label'),'朋友圈');
  await page.click('#back');await page.click('[data-page="MORE"]');
  assert(await page.locator('#directory a').count()>=18);
  await page.click('#back');await page.click('#openSheet');assert(await page.locator('#sheet').isVisible());
  await page.click('#closeSheet');await page.locator('#wallChoice').evaluate(el=>el.closest('details').open=true);
  await page.selectOption('#wallChoice','dark');
  await page.setInputFiles('#photo',path.join(root,'lab/pleats.jpg'));await page.waitForFunction(()=>document.getElementById('wallChoice').value==='custom');
  page.once('dialog',d=>d.accept('合成预设'));await page.click('#save');
  assert(await page.evaluate(()=>localStorage.getItem('glass-lab.presets.v1').includes('合成预设')));
  const download=page.waitForEvent('download');await page.click('#export');const f=await download;const data=JSON.parse(await fs.readFile(await f.path(),'utf8'));
  assert.equal(data.version,1);assert.equal(Object.keys(data.cssVariables).length>=14,true);
  data.parameters.alpha=.35;await page.setInputFiles('#import',{name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(()=>document.getElementById('alpha').value==='0.35');await page.click('#reset');
  await page.emulateMedia({reducedMotion:'no-preference'});await page.click('#replay');await page.click('#skip');
  assert(await page.locator('#splash').isHidden());
  await page.locator('#stage').scrollIntoViewIfNeeded();
  if(process.env.GLASS_SCREENSHOT)await page.screenshot({path:'/tmp/glass-'+width+'.png'});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await context.close();
  console.log(width+'×'+height+' passed');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
