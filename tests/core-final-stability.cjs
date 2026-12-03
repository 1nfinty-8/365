const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:[['after',path.resolve('.preview')]];

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[402,874],dpr:2,cycles:6,data:{}};
 try{
  for(const [version,root] of roots){
   const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>{
    const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D,drawImage=CanvasRenderingContext2D.prototype.drawImage;
    const sample=window.soak={draws:0,uploads:0,copies:0,contexts:new Set(),long:[],frames:[],running:true};
    const timers=new Set(),intervals=new Set();
    const installTimeout=window.setTimeout,installInterval=window.setInterval;
    const clearTimeout=window.clearTimeout,clearInterval=window.clearInterval;
    const scheduling={timerCallbacks:0,observerCallbacks:0,observersCreated:0};
    for(const [name,original,active,repeat] of [
     ['setTimeout',installTimeout,timers,false],['setInterval',installInterval,intervals,true]
    ])window[name]=function(callback,delay,...args){
     if(typeof callback!=='function')return original.call(window,callback,delay,...args);
     const id=original.call(window,function(...values){
      if(!repeat)active.delete(id);
      scheduling.timerCallbacks++;
      return callback.apply(this,values);
     },delay,...args);
     active.add(id);return id;
    };
    for(const [name,original] of [['clearTimeout',clearTimeout],['clearInterval',clearInterval]])window[name]=function(id){
     timers.delete(id);intervals.delete(id);return original.call(window,id);
    };
    for(const name of ['MutationObserver','ResizeObserver','IntersectionObserver']){
     const Native=window[name];
     window[name]=class extends Native{
      constructor(callback,...args){
       super((...entries)=>{scheduling.observerCallbacks++;return callback(...entries)},...args);
       scheduling.observersCreated++;
      }
     };
    }
    sample.scheduling=()=>({...scheduling,timeouts:timers.size,intervals:intervals.size});
    gl.drawArrays=function(...args){sample.draws++;sample.contexts.add(this);return draw.apply(this,args)};
    gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
     if(source?.id==='surfaceCanvas')sample.copies++;
     return drawImage.call(this,source,...args);
    };
    new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
    sample.start=()=>{sample.running=true;sample.frames=[];sample.long=[];
     function frame(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(frame)}}
     requestAnimationFrame(frame);
    };
   });
   await p.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
   });
   const start=Date.now();
   await p.goto(origin+'/?wall=stripes');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   const readyMs=Date.now()-start;
   await p.locator('#splash').waitFor({state:'hidden'});
   const splashMs=Date.now()-start;
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const counters=async()=>{
    await cdp.send('HeapProfiler.collectGarbage');
    return {...await cdp.send('Memory.getDOMCounters'),heap:(await metrics()).JSHeapUsedSize,
     scheduling:await p.evaluate(()=>soak.scheduling())};
   };
   await p.evaluate(()=>{
    DATA.chat=Array.from({length:1000},(_,index)=>({role:index%2?'model':'user',t:1700000000000+index*1000,text:'合成历史 '+index+'。'.repeat(index%35),status:'read'}));
    go('chat');document.querySelector('#chatInput').value='合成草稿';
   });
   await pagesConnectionFixture();
   async function pagesConnectionFixture(){
    await p.evaluate(()=>{
     go('me');go('conn');
     S.apiProfiles=[{id:'fixture-api',name:'合成连接',provider:'gemini',base:'',key:'fixture',model:'synthetic'}];
     go('me','back');go('conn');
    });
    await p.getByRole('button',{name:/合成连接/}).waitFor();
    await p.evaluate(()=>{
     go('chat');
     window.hiddenConnectionWrites=0;
     new MutationObserver(records=>window.hiddenConnectionWrites+=records.length)
       .observe(document.querySelector('#apList'),{childList:true});
    });
   }
   const scene=()=>p.evaluate(()=>({draws:soak.draws,uploads:soak.uploads,copies:soak.copies,contexts:soak.contexts.size}));
   const pages=async route=>{
    const started=Date.now();
    await p.evaluate(route=>go(route,route==='days'?'forward':undefined),route);
    await p.waitForFunction(()=>!NavigationTransition.active());
    return Date.now()-started;
   };
   const stationary=async()=>{
    await p.waitForTimeout(350);
    const first=await scene();
    await p.waitForTimeout(425);
    assert.deepEqual(await scene(),first);
   };
   const show=async count=>{
    await p.evaluate(count=>sheet(Array.from({length:count},(_,index)=>['合成选项 '+index,()=>{}])),count);
    await p.waitForFunction(()=>!OverlayUI.animating());
   };
   const dismiss=async selector=>{
    await p.keyboard.press('Escape');
    await p.locator(selector).waitFor({state:'detached'});
   };
   await pages('home');await pages('days');await pages('home');await pages('chat');await stationary();
   const initial=await counters(),first=await scene(),before=await metrics(),navigationMs=[],overlayPhases=[];
   async function overlayPhase(name,operation){
    const a=await scene(),start=Date.now();
    await operation();
    const b=await scene();
    overlayPhases.push({name,elapsedMs:Date.now()-start,draws:b.draws-a.draws,copies:b.copies-a.copies});
   }
   const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   await p.evaluate(()=>soak.start());
   for(let cycle=0;cycle<report.cycles;cycle++){
    navigationMs.push(await pages('home'),await pages('days'),await pages('home'),await pages('chat'));
    await overlayPhase(cycle%2?'longOpen':'shortOpen',()=>show(cycle%2?48:4));
    const grip=await p.locator('.sheet-grip').boundingBox();
    const x=Math.round(grip.x+grip.width/2),y=Math.round(grip.y+grip.height/2);
    await overlayPhase('drag',async()=>{
     await touch('touchStart',[{x,y}]);
     await touch('touchMove',[{x,y:y+20}]);
     await touch('touchMove',[{x,y:y+45}]);
     await p.waitForFunction(()=>Number(document.getElementById('sheet').style.getPropertyValue('--managed-shade'))<.22);
    });
    await overlayPhase('rebound',async()=>{
     await touch('touchEnd');
     await p.waitForFunction(()=>!OverlayUI.animating());
    });
    if(cycle%2)await overlayPhase('internalScroll',async()=>{
     await p.locator('.managed-scroll').evaluate(n=>n.scrollTop=n.scrollHeight);
     await p.waitForTimeout(120);
    });
    await overlayPhase('sheetClose',()=>dismiss('.managed-sheet'));
    await overlayPhase('confirmOpen',async()=>{
     await p.evaluate(()=>{window.soakDecision=OverlayUI.confirm({title:'合成确认',message:'测试取消',action:'确认'})});
     await p.waitForFunction(()=>!OverlayUI.animating());
    });
    await overlayPhase('confirmClose',()=>dismiss('#managedConfirm'));
    assert.equal(await p.evaluate(()=>soakDecision),false);
    assert.equal(await p.locator('#chatInput').inputValue(),'合成草稿');
    assert.equal(await p.evaluate(()=>DATA.chat.length),1000);
   }
   const work=await p.evaluate(()=>{
    soak.running=false;
    const intervals=soak.frames.slice(1).map((time,i)=>time-soak.frames[i]).sort((a,b)=>a-b);
    const percentile=q=>intervals[Math.floor(intervals.length*q)];
    return {samples:intervals.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),
     longTasks:soak.long.length,longTaskMs:soak.long.reduce((sum,n)=>sum+n,0)};
   });
   const hiddenConnectionWrites=await p.evaluate(()=>window.hiddenConnectionWrites);
   if(version==='after')assert.equal(hiddenConnectionWrites,0);
   const end=await metrics(),last=await scene();
   await stationary();
   // Explicitly exercise browser visibility handlers in addition to freezing the page.
   await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
   });
   const hidden=await scene(),hiddenScheduling=await p.evaluate(()=>soak.scheduling());
   await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
   await p.waitForTimeout(500);
   await cdp.send('Page.setWebLifecycleState',{state:'active'});
   assert.deepEqual(await scene(),hidden);
   const backgroundScheduling=await p.evaluate(()=>soak.scheduling());
   await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
   await stationary();
   const final=await counters();assert.equal(final.jsEventListeners,initial.jsEventListeners);
   assert.equal(await p.locator('.managed-sheet,#managedConfirm,[data-navigation-layer],[data-press-active]').count(),0);
   assert.deepEqual(errors,[]);
   report.data[version]={...work,readyMs,splashMs,navigationMs,overlayPhases,hiddenConnectionWrites,
    layouts:end.LayoutCount-before.LayoutCount,layoutMs:(end.LayoutDuration-before.LayoutDuration)*1000,
    taskMs:(end.TaskDuration-before.TaskDuration)*1000,draws:last.draws-first.draws,uploads:last.uploads-first.uploads,
    snapshots:last.copies-first.copies,contexts:last.contexts,initial,final,idleDraws:0,backgroundDraws:0,
    backgroundTimerCallbacks:backgroundScheduling.timerCallbacks-hiddenScheduling.timerCallbacks};
   await p.close();
  }
  console.log(JSON.stringify(report,null,2));
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
