const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:402,height:874},deviceScaleFactor:2,
   serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
  const errors=[];p.on('pageerror',error=>errors.push(error.message));
  await p.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   return route.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
  });
  await p.goto(origin+'/nav-diagnostic.html?wall=stripes&navdiag=1&renderer=gl');
  const ready=actual=>p.waitForFunction(actual=>document.documentElement.dataset.previewReady==='true'&&
   homeNavDiagnostic.report().renderer.actual===actual,actual);
  await ready('gl');await p.locator('#splash').waitFor({state:'hidden'});
  const panel=p.locator('#home-nav-diagnostic'),days=p.locator('#page-home .home-links [data-go="days"]');
  const count=n=>p.waitForFunction(n=>homeNavDiagnostic.report().samples.length===n,n,{polling:150});
  const last=()=>p.evaluate(()=>homeNavDiagnostic.report().samples.at(-1));
  // Inject a canceled touch to distinguish the missing-click signal from a delayed frame.
  await p.evaluate(()=>document.addEventListener('touchend',event=>event.preventDefault(),{capture:true,passive:false,once:true}));
  await days.tap();await count(1);
  assert.deepEqual((await last()).signals,['A:no-click-observed']);
  assert((await last()).events.some(item=>item.event==='event-control'&&item.effective));
  await p.evaluate(()=>{window.originalAdvance=NavigationTransition.advance;NavigationTransition.advance=()=>{}});
  await days.tap();await count(2);
  const stalled=await last();
  assert(stalled.events.some(item=>item.event==='click'));
  assert(stalled.events.some(item=>item.event==='route-commit'));
  assert(stalled.signals.some(signal=>signal.startsWith('C:')));
  assert(!stalled.signals.some(signal=>signal.startsWith('A:')));
  await p.evaluate(()=>{NavigationTransition.advance=window.originalAdvance});
  await p.waitForFunction(()=>!NavigationTransition.active());
  await panel.locator('[data-open]').tap();
  await panel.locator('[data-mode="css"]').tap();
  await ready('css');await p.locator('#splash').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>homeNavDiagnostic.report().samples.length),2);
  assert.equal(await p.evaluate(()=>homeNavDiagnostic.report().renderer.surfaceDraws),0);
  await days.tap();await count(3);
  await panel.locator('[data-open]').tap();
  await panel.locator('[data-copy]').tap();
  await panel.getByText('已复制',{exact:true}).waitFor();
  const copied=JSON.parse(await p.evaluate(()=>navigator.clipboard.readText()));
  assert.equal(copied.samples.length,3);
  assert.equal(copied.samples.at(-1).rendererEnd.actual,'css');
  assert.deepEqual(errors,[]);
  console.log('Diagnostic UI: canceled input versus committed render stall, renderer reload, preserved samples and clipboard passed');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
