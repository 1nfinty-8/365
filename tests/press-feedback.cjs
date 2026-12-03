const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[402,874],dpr:2,cycles:12,data:{}};
 try{
  for(const [version,root] of roots){
   const after=version==='after';
   const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   const errors=[];p.on('pageerror',error=>errors.push(error.message));
   await p.addInitScript(()=>{
    const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,clear=gl.clear,upload=gl.texImage2D;
    window.sample={draws:0,clears:0,uploads:0,contexts:new Set(),frames:[],long:[],snapshots:0};
    new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      if(source?.id==='surfaceCanvas')sample.snapshots++;
      return drawImage.call(this,source,...args);
    };
    gl.drawArrays=function(...args){sample.contexts.add(this);sample.draws++;return draw.apply(this,args)};
    gl.clear=function(...args){sample.clears++;return clear.apply(this,args)};
    gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
   });
   await p.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
   });
   await p.goto(origin+'/?wall=stripes');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   await p.locator('#splash').waitFor({state:'hidden'});
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
   const button=p.locator('#page-home .home-links button').first();
   await button.waitFor();
   const bounds=await button.boundingBox();
   const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
   await p.evaluate(()=>{
    document.addEventListener('click',event=>{
     if(event.target.closest('#page-home .home-links button'))event.stopImmediatePropagation();
    },true);
   });
   const idle=()=>p.evaluate(()=>[sample.draws,sample.clears,sample.uploads]);
   const cycle=async()=>{
    await p.mouse.move(x,y);
    await p.mouse.down();await p.waitForTimeout(125);
    await p.mouse.up();await p.waitForTimeout(215);
   };
   for(let i=0;i<2;i++)await cycle();
   await p.waitForTimeout(350);
   const initial=await resources(),start=await metrics();
   await p.evaluate(()=>{
    Object.assign(sample,{frames:[],long:[],draws:0,clears:0,uploads:0,running:true});
    function track(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(track)}}
    requestAnimationFrame(track);
   });
   for(let i=0;i<12;i++)await cycle();
   const end=await metrics();
   const work=await p.evaluate(()=>{
    sample.running=false;
    const frames=sample.frames.slice(1).map((time,i)=>time-sample.frames[i]).sort((a,b)=>a-b);
    return {samples:frames.length,p50:frames[Math.floor(frames.length*.5)],p95:frames[Math.floor(frames.length*.95)],
     p99:frames[Math.floor(frames.length*.99)],longTasks:sample.long.length,longTaskMs:sample.long.reduce((sum,ms)=>sum+ms,0),longestLongTask:Math.max(0,...sample.long),
     draws:sample.draws,clears:sample.clears,uploads:sample.uploads,contexts:sample.contexts.size};
   });
   await p.waitForTimeout(350);
   const final=await resources(),stopped=await idle();
   await p.waitForTimeout(350);assert.deepEqual(await idle(),stopped);
   report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
    heapBytes:end.JSHeapUsedSize-start.JSHeapUsedSize,initial,final,idleDraws:0};
   if(after){
    assert.equal(final.jsEventListeners,initial.jsEventListeners);
    const released=()=>p.locator('[data-press-active]').waitFor({state:'detached'});
    await p.mouse.down();
    await p.waitForFunction(()=>Number(document.querySelector('[data-press-active]')?.style.getPropertyValue('--press-scale'))<.98);
    assert.deepEqual(await button.boundingBox(),bounds);
    const shape=await button.evaluate(node=>{
     const original=node.getBoundingClientRect(),glass=PressFeedback.surfaceRect(node,original);
     return [glass.width/original.width,glass.left+glass.width/2-original.left-original.width/2];
    });
    assert(shape[0]<.98&&Math.abs(shape[1])<.001);
    await p.waitForTimeout(250);const held=await idle();
    await p.waitForTimeout(220);assert.deepEqual(await idle(),held);
    await p.mouse.up();
    await p.mouse.down();
    assert.equal(await button.getAttribute('data-press-active'),'');
    await p.mouse.move(x+15,y);await released();await p.mouse.up();
    const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await p.evaluate(()=>{window.feedback=[];window.webkit={messageHandlers:{hapticFeedback:{postMessage:value=>feedback.push(value)}}}});
    await touch('touchStart',[{x,y}]);await touch('touchCancel');await released();
    await touch('touchStart',[{x,y}]);await touch('touchEnd');await released();
    assert.deepEqual(await p.evaluate(()=>feedback),['light']);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.mouse.move(x,y);await p.mouse.down();
    assert.deepEqual(await button.evaluate(node=>['--press-scale','--press-opacity'].map(key=>node.style.getPropertyValue(key))),['1','0.89']);
    const reduced=await idle();
    await p.mouse.up();await released();
    assert.deepEqual(await idle(),reduced);
    await p.evaluate(()=>go('me'));
    await p.evaluate(()=>sheet([['合成选项',()=>{window.chosen=true}]]));
    const option=p.locator('.managed-sheet [data-a]').first();
    await option.waitFor();
    const rect=await option.boundingBox();
    await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await p.mouse.down();
    assert.equal(await option.getAttribute('data-press-active'),'');
    await p.keyboard.press('Escape');await p.mouse.up();await released();
    assert.equal(await p.evaluate(()=>Boolean(window.chosen)),false);
   }
   assert.deepEqual(errors,[]);
   await p.close();
  }
  console.log(JSON.stringify(report,null,2));
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
