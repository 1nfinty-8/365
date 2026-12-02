const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[402,874],dpr:2,history:10000,cycles:8,data:{}};
 try{
  for(const [version,root] of roots){
   const after=version==='after';
   const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   p.setDefaultTimeout(12000);
   const errors=[];p.on('pageerror',err=>errors.push(err.message));
   await p.addInitScript(()=>{
    const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D;
    window.sample={draws:0,uploads:0,contexts:new Set(),frames:[],long:[]};
    new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
    gl.drawArrays=function(...args){sample.contexts.add(this);sample.draws++;return draw.apply(this,args)};
    gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
   });
   await p.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
    return route.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
   });
   await p.goto(origin+'/?wall=stripes&chatPerf=10000');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   await p.locator('#splash').waitFor({state:'hidden'});
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
   const layers=p.locator('[data-navigation-layer]');
   const active=()=>p.locator('.page.active').getAttribute('id');
   const go=name=>p.evaluate(name=>go(name),name);
   const idle=()=>p.evaluate(()=>[sample.draws,sample.uploads]);
   await go('days');await go('home');await p.waitForTimeout(450);
   const initial=await resources(),start=await metrics();
   await p.evaluate(()=>{
    sample.frames=[];sample.long=[];sample.draws=sample.uploads=0;sample.running=true;
    function frame(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(frame)}}
    requestAnimationFrame(frame);
   });
   for(let i=0;i<8;i++){
    await go('days');await p.waitForTimeout(330);
    await go('home');await p.waitForTimeout(330);
   }
   const end=await metrics();
   const work=await p.evaluate(()=>{
    sample.running=false;
    const frames=sample.frames.slice(1).map((time,i)=>time-sample.frames[i]).sort((a,b)=>a-b);
    return {samples:frames.length,p50:frames[Math.floor(frames.length*.5)],p95:frames[Math.floor(frames.length*.95)],p99:frames[Math.floor(frames.length*.99)],
      max:frames.at(-1),longTasks:sample.long.length,longestLongTask:Math.max(0,...sample.long),
      draws:sample.draws,uploads:sample.uploads,contexts:sample.contexts.size};
   });
   const final=await resources();
   await p.waitForTimeout(450);const stopped=await idle();await p.waitForTimeout(350);
   assert.deepEqual(await idle(),stopped);
   report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
    initial,final,idle:[0,0],heapBytes:{start:start.JSHeapUsedSize,end:(await metrics()).JSHeapUsedSize}};

   if(after){
    const clear=()=>layers.first().waitFor({state:'detached'});
    const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const edgeBegin=()=>touch('touchStart',[{x:12,y:400}]);
    const edgeMove=(x,y=400)=>touch('touchMove',[{x,y}]);
    const edgeEnd=()=>touch('touchEnd');
    const standalone=value=>p.evaluate(value=>Object.defineProperty(navigator,'standalone',{value,configurable:true}),value);
    const push=await p.evaluate(()=>{
      go('days');
      const front=document.querySelector('#page-days');
      return {layers:document.querySelectorAll('[data-navigation-layer]').length,previousInert:document.querySelector('#page-home').inert,
        startsRight:new DOMMatrixReadOnly(front.getAnimations()[0].effect.getKeyframes()[0].transform).m41>0};
    });
    assert.deepEqual(push,{layers:2,previousInert:true,startsRight:true});
    await clear();
    // Browser mode does not claim the left edge.
    await edgeBegin();await edgeMove(170);await edgeEnd();
    assert.equal(await active(),'page-days');assert.equal(await layers.count(),0);
    await standalone(true);
    await edgeBegin();await edgeMove(62);
    await p.waitForFunction(()=>document.querySelector('#page-days').style.getPropertyValue('--nav-page-x')==='50px');
    assert.equal(await active(),'page-days');
    assert.equal(await layers.count(),2);
    await edgeEnd();await clear();assert.equal(await active(),'page-days');
    await edgeBegin();await edgeMove(195);await edgeEnd();await clear();
    assert.equal(await active(),'page-home');

    await go('days');await clear();
    await edgeBegin();await edgeMove(144);await touch('touchCancel');await clear();
    assert.equal(await active(),'page-days');
    await edgeBegin();await edgeMove(15,500);await edgeEnd();
    assert.equal(await layers.count(),0);assert.equal(await active(),'page-days');
    await p.evaluate(()=>{go('anniv');go('days','back');go('anniv');go('days','back');go('home','back')});
    await clear();assert.equal(await active(),'page-home');
    assert.equal(await p.locator('[data-navigation-inert]').count(),0);
    await go('chat');assert.equal(await layers.count(),0);
    const input=p.locator('#chatInput');
    await input.fill('导航测试草稿');
    const top=async()=>p.locator('#msgs').evaluate(n=>n.scrollTop);
    await p.locator('#msgs').evaluate(n=>n.scrollTop=Math.min(420,n.scrollHeight-n.clientHeight));
    const saved=await top();
    await go('hist');await clear();
    await p.keyboard.press('Escape');await clear();
    assert.equal(await active(),'page-chat');
    assert.equal(await input.inputValue(),'导航测试草稿');
    assert.equal(await top(),saved);

    await p.evaluate(()=>sheet([['测试',()=>{}]]));
    await edgeBegin();await edgeMove(200);await edgeEnd();
    await p.locator('#sheet.show').waitFor({state:'hidden'});assert.equal(await active(),'page-chat');
    await p.emulateMedia({reducedMotion:'reduce'});
    await go('hist');assert.equal(await layers.count(),0);
    await p.keyboard.press('Escape');assert.equal(await active(),'page-chat');
    await p.emulateMedia({reducedMotion:'no-preference'});
    await go('hist');
    await p.evaluate(()=>window.dispatchEvent(new Event('resize')));
    await clear();assert.equal(await active(),'page-hist');
    assert.equal(initial.jsEventListeners,final.jsEventListeners);
   }
   assert.deepEqual(errors,[]);
   await p.close();
   console.log(version,report.data[version]);
  }
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
