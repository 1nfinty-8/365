const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={browser:browser.version(),viewport:[402,874],dpr:2,cycles:8,data:{}};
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
   await p.goto(origin+'/?wall=stripes&labPage=chat');
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
   await p.locator('#splash').waitFor({state:'hidden'});
   await p.evaluate(async()=>{
    const svg=(w,h)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#8da6a6"/></svg>');
    const [id]=await IMG.putAll([svg(1600,900)]);
    window.fixture=svg;
    DATA.chat=Array.from({length:10000},(_,i)=>({role:i%2?'model':'user',text:'合成历史 '+i,t:1700000000000+i*1000,status:'read'}));
    DATA.chat.at(-1).images=[id];
    refreshAll();
   });
   const thumb=p.locator('#msgs .cimg');
   await thumb.evaluate(n=>n.scrollIntoView({block:'center'}));
   await p.waitForFunction(()=>document.querySelector('#msgs .cimg')?.naturalWidth>0);
   const cdp=await p.context().newCDPSession(p);
   await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
   const viewer=p.locator(after?'#nativeImageViewer':'#viewer.show');
   const image=viewer.locator('img');
   const launch=()=>p.evaluate(after=>{
    const source=()=>document.querySelector('#msgs .cimg');
    if(after)ImageViewer.open({src:source().src,source,clip:()=>document.querySelector('#msgs')});
    else viewImage(source().src);
   },after);
   const closing=async()=>{await p.keyboard.press('Escape');await viewer.waitFor({state:'hidden'})};
   const loaded=()=>image.evaluate(n=>n.naturalWidth);
   const top=()=>p.locator('#msgs').evaluate(n=>n.scrollTop);
   await launch();await viewer.waitFor();await closing();
   await p.waitForTimeout(450);
   const start=await metrics(),initial=await resources(),scroll=await top();
   await p.evaluate(()=>{
    sample.frames=[];sample.long=[];sample.draws=sample.uploads=0;sample.running=true;
    function frame(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(frame)}}
    requestAnimationFrame(frame);
   });
   for(let i=0;i<8;i++){
    await launch();await viewer.waitFor();await p.waitForTimeout(260);
    await closing();await p.waitForTimeout(after?80:280);
   }
   const end=await metrics();
   const work=await p.evaluate(()=>{
    sample.running=false;
    const frames=sample.frames.slice(1).map((time,i)=>time-sample.frames[i]).sort((a,b)=>a-b);
    return {samples:frames.length,p95:frames[Math.floor(frames.length*.95)],p99:frames[Math.floor(frames.length*.99)],
      max:frames.at(-1),longTasks:sample.long.length,longestLongTask:Math.max(0,...sample.long),
      draws:sample.draws,uploads:sample.uploads,contexts:sample.contexts.size};
   });
   const idle=()=>p.evaluate(()=>[sample.draws,sample.uploads]);
   await p.waitForTimeout(450);const final=await resources(),stopped=await idle();await p.waitForTimeout(350);
   assert.deepEqual(await idle(),stopped);
   assert.equal(await top(),scroll);
   report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,initial,final,idle:[0,0]};

   if(after){
    for(let i=0;i<8;i++){await launch();await viewer.waitFor();await closing()}
    await p.waitForTimeout(450);
    const again=await resources();
    assert.equal(again.jsEventListeners,final.jsEventListeners);
    assert(again.nodes<=final.nodes+2);
    assert.equal(await p.locator('#nativeImageViewer').count(),0);
    const pose=()=>image.evaluate(n=>{
     const m=new DOMMatrixReadOnly(getComputedStyle(n).transform);return {x:m.m41,y:m.m42,z:m.a};
    });
    const open=async()=>{await thumb.tap();await viewer.waitFor();await p.waitForFunction(()=>document.querySelector('#nativeImageViewer img')?.naturalWidth>0);await p.waitForTimeout(260)};
    const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const finger=(x,y,id=1)=>({x,y,id});
    const tap=async(x,y)=>{await touch('touchStart',[finger(x,y)]);await touch('touchEnd')};
    const double=async(x,y)=>{await tap(x,y);await tap(x,y);await p.waitForTimeout(240)};
    const input=p.locator('#chatInput');
    await input.fill('保留合成草稿');await input.focus();
    await open();
    assert.equal(await loaded(),1600);
    assert(await image.evaluate(n=>n.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))));
    let r=await image.boundingBox();
    assert(Math.abs(r.width/r.height-1600/900)<.01);
    assert.equal(await input.evaluate(n=>document.activeElement===n),true);
    await double(200,435);assert((await pose()).z>2);
    await touch('touchStart',[finger(240,440)]);
    await touch('touchMove',[finger(160,468)]);
    await touch('touchEnd');await p.waitForTimeout(235);
    assert(Math.abs((await pose()).x)>25);
    await double(200,435);assert.equal((await pose()).z,1);
    await touch('touchStart',[finger(160,430),finger(240,430,2)]);
    await touch('touchMove',[finger(100,420),finger(305,445,2)]);
    await p.waitForTimeout(30);assert((await pose()).z>1.5);
    await touch('touchCancel');assert(await viewer.isVisible());
    await double(200,435);assert.equal((await pose()).z,1);
    await touch('touchStart',[finger(200,430)]);
    await touch('touchMove',[finger(200,480)]);
    await p.waitForTimeout(40);assert((await pose()).y>30);
    await touch('touchEnd');await p.waitForTimeout(240);
    assert.equal((await pose()).y,0);
    await touch('touchStart',[finger(200,430)]);await touch('touchMove',[finger(210,645)]);
    await touch('touchEnd');await viewer.waitFor({state:'detached'});
    assert.equal(await input.inputValue(),'保留合成草稿');
    assert.equal(await input.evaluate(n=>document.activeElement===n),true);
    await open();
    await p.evaluate(()=>{DATA.chat.pop();refreshAll()});
    await p.keyboard.press('Escape');
    assert.equal(await viewer.evaluate(n=>n.style.getPropertyValue('--viewer-image-opacity')),'0');
    await viewer.waitFor({state:'detached'});

    for(const [w,h] of [[900,1600],[260,4800],[4096,3072]]){
     await p.evaluate(([w,h])=>{
      if(w<4096){ImageViewer.open({src:fixture(w,h)});return}
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      canvas.getContext('2d').fillRect(0,0,w,h);
      ImageViewer.open({src:canvas.toDataURL()});canvas.width=canvas.height=0;
     },[w,h]);
     await p.waitForFunction(w=>document.querySelector('#nativeImageViewer img')?.naturalWidth===w,w);
     r=await image.boundingBox();
     assert(Math.abs(r.width/r.height-w/h)<.01&&r.width<=403&&r.height<=875);
     await viewer.getByRole('button',{name:'关闭图片'}).tap();await viewer.waitFor({state:'detached'});
    }
    await p.evaluate(()=>ImageViewer.open({src:'data:image/png,broken'}));
    await viewer.getByRole('status').getByText('暂时无法打开这张图片').waitFor();
    await p.evaluate(()=>ImageViewer.open({src:fixture(300,400)}));
    assert.equal(await viewer.count(),1);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.evaluate(()=>ImageViewer.open({src:fixture(300,400)}));
    assert.equal(await image.evaluate(n=>n.getAnimations().length),0);
    await p.keyboard.press('Escape');assert.equal(await viewer.count(),0);
    await p.evaluate(()=>ImageViewer.open({src:fixture(300,400)}));
    await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await viewer.waitFor({state:'detached'});
    assert.equal(final.jsEventListeners,initial.jsEventListeners);
   }
   assert.deepEqual(errors,[]);
   await p.close();
   console.log(version,report.data[version]);
  }
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
