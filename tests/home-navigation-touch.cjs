const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require('playwright');
const origin='http://127.0.0.1:4173';
const revisions=process.env.NAV_REVISIONS?.split(',')??['candidate'];
const mode=process.env.NAV_MODE??'browser';
const engine=process.env.NAV_ENGINE??'webkit';
const loops=Number(process.env.NAV_ROUNDS??20);
const targets=['days','him','more'];

(async()=>{
 const browser=engine==='webkit'?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={engine,version:browser.version(),mode,loops,runs:{}};
 try{
  for(const revision of revisions){
   const root=revision==='candidate'?path.resolve('.preview'):path.join(process.env.NAV_ROOT??'/workspace/scratch','home-tap-'+revision,'.preview');
   report.runs[revision]={};
   for(const name of targets){
    const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:402,height:874},deviceScaleFactor:2,serviceWorkers:'block'});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin)return r.abort();
     if(u.pathname==='/mock.js'){
      const body=fs.readFileSync(path.join(root,'mock.js'),'utf8').replace("pushOn:true, wxMode:'manual'","pushOn:false, greet:false, awayHours:0, idleMin:0, wxMode:'manual'");
      return r.fulfill({body,contentType:'application/javascript'});
     }
     return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
    });
    await p.addInitScript(mode=>{
     if(mode==='standalone')Object.defineProperty(navigator,'standalone',{value:true});
     const probe=window.tapProbe={events:[],current:null};
     const mark=(type,data)=>probe.events.push([type,performance.now(),data]);
     for(const type of ['touchstart','touchend','touchcancel','click'])document.addEventListener(type,e=>{
      if(probe.current&&e.isTrusted)mark(type,e.target?.closest?.('[data-go]')?.dataset.go);
     },true);
     for(const method of ['pushState','replaceState']){
      const original=history[method];
      history[method]=function(...args){if(probe.current)mark(method);return original.apply(this,args)};
     }
     const draw=WebGLRenderingContext.prototype.drawArrays;
     WebGLRenderingContext.prototype.drawArrays=function(...args){if(probe.current)probe.current.draws++;return draw.apply(this,args)};
     if(PerformanceObserver.supportedEntryTypes?.includes('longtask')){
      new PerformanceObserver(list=>{
       if(probe.current)for(const entry of list.getEntries())probe.current.long.push([entry.startTime,entry.duration]);
      }).observe({type:'longtask'});
     }
    },mode);
    await p.goto(origin+'/?wall=stripes');
    await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
    await p.evaluate(()=>Object.assign(S,{greet:false,awayHours:0,idleMin:0,pushOn:false}));
    await p.locator('#splash').waitFor({state:'hidden'});
    await p.evaluate(()=>{
     const probe=tapProbe,advance=NavigationTransition.advance;
     HOOKS.page.push(name=>{if(probe.current)probe.events.push(['route',performance.now(),name])});
     NavigationTransition.advance=function(...args){
      const sample=probe.current,moving=NavigationTransition.active();
      const result=advance.apply(this,args);
      if(sample&&moving){
       if(!sample.first){sample.first=performance.now();probe.events.push(['firstTransitionFrame',sample.first])}
       if(!NavigationTransition.active())probe.events.push(['transitionEnd',performance.now()]);
      }
      return result;
     };
     probe.start=()=>{
      probe.events=[];const sample=probe.current={draws:0,long:[],frames:[]};
      function frame(time){if(probe.current===sample){sample.frames.push(time);requestAnimationFrame(frame)}}
      requestAnimationFrame(frame);
     };
     probe.stop=()=>{const sample={...probe.current,events:probe.events};probe.current=null;return sample};
    });
    const cdp=engine==='chromium'?await p.context().newCDPSession(p):null;
    const tap=async(locator,hold,doubled)=>{
     const r=await locator.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
     if(!cdp){await locator.tap({timeout:2500});if(doubled)await p.touchscreen.tap(x,y);return}
     async function touch(){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      if(hold)await p.waitForTimeout(hold);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     }
     await touch();
     if(doubled)await touch();
    };
    const current=()=>p.locator('.page.active').getAttribute('id');
    const settled=()=>p.waitForFunction(()=>!NavigationTransition.active(),null,{timeout:2500});
    const rows=[];
    for(let index=0;index<loops;index++){
     assert.equal(await current(),'page-home');
     await p.evaluate(()=>tapProbe.start());
     let failure='';
     try{
      await tap(p.locator('#page-home .home-links [data-go="'+name+'"]'),index%2===1?70:0,false);
      await p.locator('#page-'+name+'.active').waitFor({timeout:1800});
      await settled();
     }catch(e){failure=e.message.split('\n')[0]}
     const row=await p.evaluate(()=>tapProbe.stop());rows.push({...row,failure});
     if(await current()==='page-home')continue;
     await p.evaluate(()=>tapProbe.start());
     try{
      await p.locator('.page.active [aria-label="返回"]:visible').first().tap({timeout:2500});
      await p.locator('#page-home.active').waitFor({timeout:2500});await settled();
      rows.at(-1).returned=await p.evaluate(()=>tapProbe.stop());
     }catch(error){
      rows.at(-1).returned=await p.evaluate(()=>tapProbe.stop());
      rows.at(-1).returnFailure=error.message;
      console.log('return diagnostic',revision,name,JSON.stringify(rows.at(-1).returned.events),rows.at(-1).returnFailure);
      await p.reload();
      await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
      break;
     }
    }
    const interactions=[];
    if(cdp&&revision==='candidate'&&name==='days'){
     const startX=mode==='standalone'?12:26;
     const swipe=async dx=>{
      const point={x:startX,y:380};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,x:startX+dx}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     };
     const waitFor=name=>p.locator('#page-'+name+'.active').waitFor({timeout:2500});
     const enter=async name=>{
      await tap(p.locator('#page-home .home-links [data-go="'+name+'"]'),0,false);
      await waitFor(name);
     };
     await p.evaluate(()=>tapProbe.start());
     await tap(p.locator('#page-home .home-links [data-go="days"]'),0,true);
     await p.waitForFunction(()=>tapProbe.events.some(event=>event[0]==='route'&&event[2]==='days'));
     await settled();
     const rapid=await p.evaluate(()=>tapProbe.stop());
     const routes=rapid.events.filter(event=>event[0]==='route').map(event=>event[2]);
     assert.equal(routes[0],'days');
     assert.equal(routes.filter(name=>name==='days').length,1);
     // A second tap can legitimately hit a different control on the incoming page.
     interactions.push({type:'rapid-consecutive-taps',...rapid});
     for(let step=0;step<2&&await current()!=='page-home';step++){
      await p.locator('.page.active [aria-label="返回"]:visible').first().tap();
      await settled();
     }
     await waitFor('home');
     await enter('days');await swipe(160);await waitFor('home');await settled();
     interactions.push('tap-and-immediate-swipe-back');
     await enter('days');await settled();await swipe(44);
     await tap(p.locator('#page-days [aria-label="返回"]'),0,false);
     await waitFor('home');await settled();
     interactions.push('tap-during-swipe-cancel-rebound');
     await enter('days');await settled();
     await tap(p.locator('#page-days [data-go="anniv"]'),0,false);await waitFor('anniv');await settled();
     await swipe(160);await waitFor('days');await swipe(160);await waitFor('home');await settled();
     await enter('him');await settled();
     interactions.push('multi-level-swipe-back-and-reenter');
    }
    report.runs[revision][name]={rows,interactions,errors,renderer:await p.locator('html').getAttribute('data-optics')};
    console.log(revision,mode,name,rows.filter(r=>!r.failure).length+'/'+loops);
    await p.close();
   }
  }
 }finally{
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
 if(revisions.includes('candidate')){
  for(const {rows,errors} of Object.values(report.runs.candidate)){
   assert.deepEqual(errors,[]);
   assert.equal(rows.length,loops);
   for(const row of rows){
    assert.equal(row.returnFailure,undefined);
    assert.equal(row.failure,'');
    assert.equal(row.events.filter(e=>e[0]==='route').length,1);
    const click=row.events.findIndex(e=>e[0]==='click'),route=row.events.findIndex(e=>e[0]==='route');
    const history=row.events.findIndex(e=>e[0]==='pushState');
    assert(click>=0&&route>click&&(history<0||history>route));
   }
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
