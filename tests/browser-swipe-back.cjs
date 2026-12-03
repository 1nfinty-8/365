const assert=require('node:assert/strict'),path=require('node:path');
const {webkit}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=await webkit.launch();
 try{
  const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,hasTouch:true,isMobile:true,serviceWorkers:'block'});
  const errors=[];p.on('pageerror',error=>errors.push(error.message));
  await p.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
   return route.fulfill({path:path.join(root,url.pathname==='/'?'index.html':url.pathname)});
  });
  await p.goto(origin+'/?wall=stripes&renderer=css');
  await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await p.locator('#splash').waitFor({state:'hidden'});
  const current=()=>p.locator('.page.active').getAttribute('id');
  const settled=()=>p.waitForFunction(()=>!NavigationTransition.active());
  const state=()=>p.evaluate(()=>({length:history.length,position:history.state?.__365BackBridge,url:location.href}));
  const gesture=(type,x,options={})=>p.evaluate(({type,x,options})=>{
   const target=document.querySelector(options.target??'.page.active'),touch={identifier:1,clientX:x,clientY:105};
   const event=new Event(type,{bubbles:true,cancelable:options.cancelable??true});
   Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[touch]},changedTouches:{value:[touch]}});
   target.dispatchEvent(event);
   return event.defaultPrevented;
  },{type,x,options});
  await p.locator('#page-home [data-go="days"]').tap();
  await settled();assert.equal(await current(),'page-days');
  const original=await state();assert.equal(original.position,'current');
  assert.equal(await p.evaluate(()=>Boolean(navigator.standalone)||matchMedia('(display-mode: standalone)').matches),false);
  await p.evaluate(()=>{
   const fixture=document.createElement('div');
   fixture.id='horizontal-fixture';
   fixture.style.cssText='width:120px;overflow-x:auto';
   fixture.innerHTML='<div style="width:360px;height:10px"></div>';
   document.querySelector('.page.active').append(fixture);
  });
  const horizontal={target:'#horizontal-fixture'};
  await gesture('touchstart',27,horizontal);
  assert.equal(await gesture('touchmove',170,horizontal),false);
  await gesture('touchend',170,horizontal);assert.equal(await current(),'page-days');
  await p.evaluate(()=>document.querySelector('#horizontal-fixture').remove());
  await gesture('touchstart',27);
  assert.equal(await gesture('touchmove',140,{cancelable:false}),false);
  await gesture('touchend',155);assert.equal(await current(),'page-days');
  await gesture('touchstart',27);
  assert.equal(await gesture('touchmove',73),true);
  await p.waitForFunction(()=>document.querySelector('#page-days').style.getPropertyValue('--nav-page-x')==='46px');
  await gesture('touchend',73);await settled();assert.equal(await current(),'page-days');
  await gesture('touchstart',27);assert.equal(await gesture('touchmove',172),true);
  await gesture('touchend',172);await settled();assert.equal(await current(),'page-home');
  await p.locator('#page-home [data-go="days"]').tap();
  await settled();
  await p.evaluate(()=>go('anniv'));await settled();
  for(const expected of ['page-days','page-home','page-home']){
   await p.goBack();
   await p.waitForFunction(expected=>document.querySelector('.page.active')?.id===expected&&history.state?.__365BackBridge==='current',expected);
   await settled();
   assert.deepEqual(await state(),original);
  }
  assert.deepEqual(errors,[]);
  console.log('Headless WebKit '+browser.version()+': browser-mode touch arbitration, follow, cancel and same-document history passed');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
