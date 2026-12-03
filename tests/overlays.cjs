const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[402,874],dpr:2,cycles:8,options:48,data:{}};
 try{
  for(const [version,root] of roots){
   const after=version==='after';
   const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   const errors=[];p.on('pageerror',error=>errors.push(error.message));
   await p.addInitScript(()=>{
    const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,clear=gl.clear,upload=gl.texImage2D;
    window.sample={draws:0,clears:0,uploads:0,contexts:new Set(),frames:[],long:[],snapshots:0,copyMs:0,copyPixels:0,drawMs:0,backingPixels:0};
    new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
      if(source?.id!=='surfaceCanvas')return drawImage.call(this,source,...args);
      const start=performance.now();
      const result=drawImage.call(this,source,...args);
      sample.snapshots++;sample.copyMs+=performance.now()-start;sample.copyPixels+=args[2]*args[3];sample.backingPixels=Math.max(sample.backingPixels,this.canvas.width*this.canvas.height);
      return result;
    };
    gl.drawArrays=function(...args){sample.contexts.add(this);sample.draws++;const start=performance.now();try{return draw.apply(this,args)}finally{sample.drawMs+=performance.now()-start}};
    gl.clear=function(...args){sample.clears++;return clear.apply(this,args)};
    gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
   });
   await p.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
   });
   await p.goto(origin+'/?wall=stripes&labPage=me');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   await p.locator('#splash').waitFor({state:'hidden'});
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
   const sheet=p.locator('#sheet');
   const scroller=()=>sheet.locator('.managed-scroll, :scope > .sh-group:not(.sh-cancel)');
   const open=n=>p.evaluate(n=>sheet(Array.from({length:n},(_,i)=>['合成选项 '+(i+1),()=>{window.chosen=i}])),n);
   const close=()=>p.keyboard.press('Escape');
   const idle=()=>p.evaluate(()=>[sample.draws,sample.clears,sample.uploads]);
   for(let i=0;i<2;i++){await open(48);await p.waitForTimeout(300);await close();await p.waitForTimeout(235)}
   await p.waitForTimeout(450);
   const initial=await resources(),start=await metrics();
   await p.evaluate(()=>{
    sample.frames=[];sample.long=[];sample.draws=sample.uploads=sample.clears=sample.snapshots=0;sample.copyMs=sample.copyPixels=sample.drawMs=sample.backingPixels=0;sample.running=true;
    function frame(t){if(sample.running){sample.frames.push(t);requestAnimationFrame(frame)}}
    requestAnimationFrame(frame);
   });
   for(let i=0;i<8;i++){
    await open(48);await p.waitForTimeout(300);
    await scroller().evaluate(n=>n.scrollTop=n.scrollHeight);
    await p.waitForTimeout(36);
    await close();await p.waitForTimeout(235);
   }
   const end=await metrics();
   const work=await p.evaluate(()=>{
    sample.running=false;
    const frames=sample.frames.slice(1).map((time,i)=>time-sample.frames[i]).sort((a,b)=>a-b);
    return {samples:frames.length,p50:frames[Math.floor(frames.length*.5)],p95:frames[Math.floor(frames.length*.95)],p99:frames[Math.floor(frames.length*.99)],
      longTasks:sample.long.length,longTaskMs:sample.long.reduce((sum,ms)=>sum+ms,0),longestLongTask:Math.max(0,...sample.long),draws:sample.draws,clears:sample.clears,uploads:sample.uploads,snapshots:sample.snapshots,contexts:sample.contexts.size,copyMs:sample.copyMs,copyPixels:sample.copyPixels,drawMs:sample.drawMs,backingPixels:sample.backingPixels};
   });
   await p.waitForTimeout(450);const final=await resources(),stopped=await idle();
   await p.waitForTimeout(350);assert.deepEqual(await idle(),stopped);
   report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
     taskMs:(end.TaskDuration-start.TaskDuration)*1000,initial,final,idle:[0,0,0],
     heapBytes:{start:start.JSHeapUsedSize,end:(await metrics()).JSHeapUsedSize}};
   if(after){
    assert.equal(await sheet.locator(':scope > *').count(),0);
    assert.equal(final.jsEventListeners,initial.jsEventListeners);
    const visible=p.locator('#sheet[data-overlay-motion]');
    const done=()=>visible.waitFor({state:'detached'});
    const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const grip=async()=>{const r=await sheet.locator('.sheet-grip').boundingBox();return {x:Math.round(r.x+r.width*.5),y:Math.round(r.y+r.height*.5)}};
    const bring=async count=>{await open(count);await visible.waitFor();await p.waitForFunction(()=>document.querySelector('.managed-sheet')?.style.transform.includes('0px'))};
    const drag=async (start,dy)=>{
      await touch('touchStart',[start]);
      await touch('touchMove',[{x:start.x,y:start.y+dy/2}]);
      await touch('touchMove',[{x:start.x,y:start.y+dy}]);
    };
    await open(4);await visible.waitFor();await p.waitForTimeout(300);
    const short=await sheet.locator('.managed-sheet').boundingBox();
    assert.equal(await p.evaluate(()=>{Motion.dismissOverlay();return Boolean(document.querySelector('#sheet[data-overlay-motion]:not(.show)'))}),true);
    await done();
    await open(48);await p.waitForTimeout(300);
    const long=await sheet.locator('.managed-sheet').boundingBox();
    assert(short.height<long.height&&long.height<874);
    assert(await scroller().evaluate(n=>n.scrollHeight>n.clientHeight));
    const beforeScroll=await idle();
    await scroller().evaluate(n=>n.scrollTop=n.scrollHeight);
    await p.waitForTimeout(110);assert.deepEqual(await idle(),beforeScroll);
    assert((await sheet.locator('.sh-cancel button').boundingBox()).y<874);
    await scroller().evaluate(n=>n.scrollTop=0);
    const h=await grip();
    const shade=()=>sheet.evaluate(n=>Number(n.style.getPropertyValue('--managed-shade')));
    const filled=await shade();
    await drag(h,45);
    await p.waitForFunction(()=>Number(document.querySelector('#sheet').style.getPropertyValue('--managed-shade'))<.22);
    assert((await shade())<filled);
    await touch('touchEnd');await p.waitForTimeout(270);
    assert.equal(await visible.count(),1);assert.equal(await shade(),filled);
    await drag(await grip(),147);await touch('touchEnd');await done();

    await open(48);await p.waitForTimeout(300);
    const scroll=await scroller().boundingBox();
    const pos={x:Math.round(scroll.x+scroll.width/2),y:Math.round(scroll.y+Math.min(170,scroll.height/2))};
    await drag(pos,-100);await touch('touchEnd');
    await p.waitForFunction(()=>document.querySelector('.managed-scroll').scrollTop>0);
    assert.equal(await visible.count(),1);
    await close();await open(3);await p.waitForTimeout(300);
    await sheet.getByRole('button',{name:'合成选项 3',exact:true}).tap();await done();
    assert.equal(await p.evaluate(()=>chosen),2);

    const confirm=p.locator('#managedConfirm');
    const count=await p.evaluate(()=>{document.querySelector('#clearChatBtn').click();return DATA.chat.length});
    await confirm.getByRole('button',{name:'取消'}).tap();await confirm.waitFor({state:'detached'});
    assert.equal(await p.evaluate(()=>DATA.chat.length),count);
    await p.evaluate(()=>document.querySelector('#clearChatBtn').click());
    await confirm.getByRole('button',{name:'清空聊天'}).tap();await confirm.waitFor({state:'detached'});
    await p.waitForFunction(()=>DATA.chat.length===0);
    await open(4);await p.evaluate(()=>{window.decision=OverlayUI.confirm({title:'合成警示',message:'测试确认',action:'确认'})});
    await close();await confirm.waitFor({state:'detached'});
    assert.equal(await p.evaluate(()=>decision),false);assert.equal(await visible.count(),1);
    await close();await done();
    await p.evaluate(()=>{
      go('chat');
      const input=document.querySelector('#chatInput');
      input.value='抽屉测试草稿';input.focus({preventScroll:true});
      Object.defineProperty(visualViewport,'height',{value:544,configurable:true});
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await p.waitForFunction(()=>document.body.classList.contains('chat-keyboard'));
    await open(4);await p.waitForTimeout(300);
    assert((await sheet.locator('.sh-cancel button').boundingBox()).y+35<567);
    await close();await done();
    assert.equal(await p.locator('#chatInput').inputValue(),'抽屉测试草稿');
    await p.evaluate(()=>{delete visualViewport.height;document.querySelector('#chatInput').blur();visualViewport.dispatchEvent(new Event('resize'))});
    await p.emulateMedia({reducedMotion:'reduce'});await bring(3);await close();assert.equal(await visible.count(),0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    await open(4);await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    await done();assert.equal(await sheet.locator(':scope > *').count(),0);
   }
   assert.deepEqual(errors,[]);
   await p.close();
   console.log(version,report.data[version]);
  }
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
