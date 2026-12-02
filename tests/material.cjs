// Run with the generated isolated build at the authorized loopback origin.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true});
  await p.addInitScript(()=>{
   const getContext=HTMLCanvasElement.prototype.getContext,draw=WebGLRenderingContext.prototype.drawArrays;
   window.materialWork={contexts:new Set(),draws:0};
   HTMLCanvasElement.prototype.getContext=function(type,...args){
    const context=getContext.call(this,type,...args);
    if(context&&type.startsWith('webgl'))materialWork.contexts.add(context);
    return context;
   };
   WebGLRenderingContext.prototype.drawArrays=function(...args){materialWork.draws++;return draw.apply(this,args)};
  });
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const ready=()=>p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
  await p.goto('http://127.0.0.1:4173/?labPage=days&motionDebug=1');await ready();
  assert.equal(await p.locator('#opticalMode').count(),0);
  const targets=await p.locator('.days-entry').evaluateAll(nodes=>nodes.map(n=>n.dataset.go));
  assert.deepEqual(targets,['anniv','cal','diary','wish','reading','review']);
  const boxes=await p.locator('.days-entry').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
  assert.equal(boxes[0].y,boxes[1].y);assert.equal(boxes[0].x,boxes[2].x);assert(boxes[4].y>boxes[2].y);
  for(const id of targets){
   await p.click('.days-entry[data-go='+id+']');await p.locator('#page-'+id).waitFor({state:'visible'});
   await p.locator('#page-'+id+' .head [aria-label="返回"]').first().click();await p.locator('#page-days').waitFor({state:'visible'});
  }
  await p.evaluate(()=>{
   const part={text:'合成划线文字',marks:[{who:'me',pi:0,s:0,e:4}],notes:[{who:'him',text:'合成批注'}],after:[{who:'me',text:'合成读后感'}]};
   DATA.library=[{id:'ordinary',title:'合成普通作品',parts:[part],src:'book',readAt:1},{id:'private',title:'私密标记',parts:[part],secretSource:true,readAt:1}];go('reading');
  });
  assert.equal(await p.locator('#readingList summary').count(),1);assert(!(await p.locator('#readingList').innerText()).includes('私密标记'));
  await p.locator('#readingList summary').click();await p.locator('#readingList details button').waitFor();const content=await p.locator('#readingList').innerText();
  for(const text of ['合成划线','合成批注','合成读后感'])assert(content.includes(text));
  await p.locator('#readingList button').click();assert(await p.locator('#page-library').isVisible());
  await p.click('#tabbar [data-go=me]');await p.locator('#page-me').waitFor({state:'visible'});
  await p.locator('#page-me .me-go').filter({hasText:'外观'}).click();
  const settings=p.locator('#materialSettings'),editor=p.locator('#materialEditor');
  const open=async()=>{await settings.locator(':scope > summary').click();await editor.waitFor()};
  await open();
  assert.equal(await editor.evaluate(el=>getComputedStyle(el).position),'static');
  assert.equal(await settings.evaluate(el=>el.closest('.page').classList.contains('active')),true);
  assert.equal(await p.locator('#materialPanel,[data-material-lab],#materialEditor canvas').count(),0);
  assert.equal(await p.locator('#materialGroup option').count(),6);assert.equal(await p.locator('#materialFields input').count(),13);
  const set=async(group,k,v)=>{
   await p.selectOption('#materialGroup',group);
   await p.locator('#materialFields [data-parameter='+k+']').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},v);
  };
  const read=()=>p.evaluate(()=>JSON.parse(JSON.stringify(GlassMaterial.groups)));
  const defaults=await read();await set('card','radius','16');
  assert.equal((await read()).card.radius,16);assert.equal((await read()).home.radius,defaults.home.radius);
  assert.equal(await p.locator('.days-entry').first().evaluate(n=>getComputedStyle(n).borderRadius),'16px');
  await p.evaluate(()=>go('chat'));await editor.waitFor({state:'detached'});
  assert.deepEqual(await read(),defaults);
  await p.evaluate(()=>go(document.querySelector('#materialSettings').closest('.page').id.slice(5)));
  await open();await set('card','radius','18');await settings.locator(':scope > summary').click();
  await editor.waitFor({state:'detached'});assert.deepEqual(await read(),defaults);
  await open();await set('card','radius','20');await p.click('#materialCancel');
  await editor.waitFor({state:'detached'});assert.deepEqual(await read(),defaults);
  const cdp=await p.context().newCDPSession(p);
  const count=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
  const before=await count(), overlay=await p.evaluate(()=>opticsWakeCounts.overlay||0);
  for(let i=0;i<3;i++){
   await open();await p.click('#materialCancel');await editor.waitFor({state:'detached'});
  }
  const after=await count();
  assert.equal(after.jsEventListeners,before.jsEventListeners);
  assert.equal(await p.evaluate(()=>materialWork.contexts.size),1);
  assert.equal(await p.evaluate(()=>opticsWakeCounts.overlay||0),overlay);
  await p.waitForTimeout(450);
  const idle=await p.evaluate(()=>materialWork.draws);
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(()=>materialWork.draws),idle);
  await open();await set('moving','dispersion','1.5');await set('base','edge','40');
  const download=p.waitForEvent('download');await p.click('#materialExport');
  const raw=await fs.readFile(await (await download).path());const json=JSON.parse(raw);
  await p.click('#materialReset');assert.deepEqual(await read(),defaults);
  await p.setInputFiles('#materialFile',{name:'fixture.json',mimeType:'application/json',buffer:raw});await p.waitForFunction(()=>GlassMaterial.groups.base.edge===40);
  await p.setInputFiles('#materialFile',{name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":6}')});
  await p.waitForFunction(()=>document.querySelector('#materialNote').textContent.startsWith('导入失败'));
  assert.deepEqual(await read(),json.groups);
  await p.setViewportSize({width:375,height:510});
  await settings.evaluate(el=>{const page=el.closest('.page');page.scrollTop=page.scrollHeight});
  const save=await p.locator('#materialSave').boundingBox(),dock=await p.locator('#tabbar').boundingBox();
  assert(save.y+save.height<dock.y);
  await p.click('#materialSave');await editor.waitFor({state:'detached'});
  await p.reload();await ready();assert.deepEqual(await read(),json.groups);
  assert.equal(await p.evaluate(()=>localStorage.getItem('365-glass-material-v1')),null);
  const pixels=new Set();
  for(const wall of ['solid','light','dark','sample','stripes']){
   await p.goto('http://127.0.0.1:4173/?wall='+wall);await ready();
   await p.waitForTimeout(220);pixels.add(await p.locator('#wallSourceCanvas').evaluate(el=>el.toDataURL()));
  }
  assert.equal(pixels.size,5);assert.deepEqual(errors,[]);
  console.log('Six real routes/back, 2×3 grid, stored reading evidence and privacy, live groups, cancel/defaults/save/reload, valid and invalid presets, five wallpaper sources passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
