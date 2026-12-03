const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];
if(process.env.REFERENCE_PREVIEW)roots.unshift(['reference',process.env.REFERENCE_PREVIEW]);

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const rounds=Number(process.env.ROUNDS||1);
 const report={browser:browser.version(),viewport:[402,874],dpr:2,history:10000,cycles:8,data:{},rounds:[]};
 try{
  for(let round=0;round<rounds;round++){
  report.rounds.push({});
  for(const [version,root] of roots){
   const after=version==='after';
   const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   p.setDefaultTimeout(12000);
   const errors=[];p.on('pageerror',err=>errors.push(err.message));
   await p.addInitScript(()=>{
    const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D,clear=gl.clear;
    window.sample={draws:0,uploads:0,contexts:new Set(),frames:[],long:[],clears:0,batches:0,submitMs:0};
    new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
    gl.drawArrays=function(...args){
      sample.contexts.add(this);sample.draws++;if(args[0]===this.TRIANGLES)sample.batches++;
      const start=performance.now(),result=draw.apply(this,args);sample.submitMs+=performance.now()-start;return result;
    };
    gl.clear=function(...args){sample.clears++;return clear.apply(this,args)};
    gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
   });
   await p.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
    return route.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
   });
   await p.goto(origin+'/?wall=stripes&chatPerf=10000');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   await p.locator('#splash').waitFor({state:'hidden'});
   assert.equal(await p.locator('.page.active').getAttribute('id'),'page-home');
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
   const layers=p.locator('[data-navigation-layer]');
   const active=()=>p.locator('.page.active').getAttribute('id');
   const go=name=>p.evaluate(name=>go(name),name);
   const idle=()=>p.evaluate(()=>[sample.draws,sample.uploads]);
   for(let i=0;i<2;i++){await go('days');await p.waitForTimeout(330);await go('home');await p.waitForTimeout(330)}
   await p.waitForTimeout(450);
   const initial=await resources(),start=await metrics();
   await p.evaluate(()=>{
    sample.frames=[];sample.long=[];sample.draws=sample.uploads=sample.clears=sample.batches=sample.submitMs=0;sample.running=true;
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
      max:frames.at(-1),longTasks:sample.long.length,longTaskMs:sample.long.reduce((sum,ms)=>sum+ms,0),longestLongTask:Math.max(0,...sample.long),
      draws:sample.draws,uploads:sample.uploads,contexts:sample.contexts.size,clears:sample.clears,batches:sample.batches,submitMs:sample.submitMs};
   });
   const final=await resources();
   await p.waitForTimeout(450);const stopped=await idle();await p.waitForTimeout(350);
   assert.deepEqual(await idle(),stopped);
   report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
    taskMs:(end.TaskDuration-start.TaskDuration)*1000,initial,final,idle:[0,0],heapBytes:{start:start.JSHeapUsedSize,end:(await metrics()).JSHeapUsedSize}};

   if(after&&round===rounds-1){
    assert(work.batches>0);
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
        startsRight:new DOMMatrixReadOnly(getComputedStyle(front).transform).m41>0};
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
    const screenshot=async()=> (await p.screenshot({clip:{x:0,y:180,width:402,height:510}})).toString('base64');
    const grouped=await screenshot();
    const clearCount=await p.evaluate(()=>{
      window.batchPredicate=NavigationTransition.active;
      NavigationTransition.active=()=>false;
      document.dispatchEvent(new Event('navigation-optics'));
      return sample.clears;
    });
    await p.waitForFunction(count=>sample.clears>count,clearCount);
    const individual=await screenshot();
    const diff=await p.evaluate(async ({grouped,individual})=>{
      const pixels=async encoded=>{
        const blob=new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/png'});
        const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
        canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
        return ctx.getImageData(0,0,canvas.width,canvas.height).data;
      };
      const a=await pixels(grouped),b=await pixels(individual);
      let different=0;
      for(let i=0;i<a.length;i+=4)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>2)different++;
      NavigationTransition.active=window.batchPredicate;delete window.batchPredicate;
      return different/(a.length/4);
    },{grouped,individual});
    assert(diff<.005,'same-frame batched vs individual pixel ratio: '+diff);
    report.pixelDifferenceRatio=diff;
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
    await go('chat');await go('hist');
    await p.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    });
    await clear();assert.equal(await active(),'page-hist');
    assert.equal(initial.jsEventListeners,final.jsEventListeners);
   }
   assert.deepEqual(errors,[]);
   await p.close();
   report.rounds[round][version]=report.data[version];
   console.log(round+1,version,report.data[version]);
  }
  }
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
