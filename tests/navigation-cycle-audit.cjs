// Desktop differential. Instrument only isolated preview responses, never the phone build.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const sharp=require('sharp');
const origin='http://127.0.0.1:4173';
const root=path.resolve(process.env.PREVIEW_DIR||'.preview');
const isWebKit=process.env.NAV_ENGINE==='webkit';
const mode=process.env.CYCLE_MODE||'matrix';
const orders=[['him','him'],['days','more'],['more','him']];
// Counterfactuals run only via Playwright response interception.
const control=process.env.CYCLE_CONTROL;
if(control)assert(['batch-only','resubmit-only'].includes(control)&&mode==='pixels');
function meter(){
  const m=window.cycle={draw:0,batch:0,upload:0,copies:0,bufferBytes:0,gl:{},contexts:0,observers:0,
    observerCalls:0,input:[],routes:[],frames:[],historyWrites:0};
  m.longTasks=null;
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
    m.longTasks=[];
    new PerformanceObserver(list=>m.longTasks.push(...list.getEntries().map(e=>[e.startTime,e.duration]))).observe({type:'longtask'});
  }
  const seen=new WeakSet(),gl=WebGLRenderingContext.prototype;
  for(const resource of ['Texture','Framebuffer','Renderbuffer','Buffer','Program','Shader']){
    m.gl[resource]=0;
    for(const op of ['create','delete']){
      const method=op+resource,original=gl[method];
      gl[method]=function(...args){
        const value=original.apply(this,args);
        if(op==='create'&&value)m.gl[resource]++;
        if(op==='delete'&&args[0])m.gl[resource]--;
        return value;
      };
    }
  }
  for(const name of ['drawArrays','bufferData','texImage2D']){
    const original=gl[name];
    gl[name]=function(...args){
      if(this.canvas.id==='surfaceCanvas'){
        if(!seen.has(this)){seen.add(this);m.contexts++}
        if(name==='drawArrays'){m.draw++;if(args[0]===this.TRIANGLES)m.batch++}
        if(name==='bufferData')m.bufferBytes+=args[1]?.byteLength||0;
        if(name==='texImage2D')m.upload++;
      }
      return original.apply(this,args);
    };
  }
  const copy=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
    if(source?.id==='surfaceCanvas')m.copies++;
    return copy.call(this,source,...args);
  };
  for(const name of ['ResizeObserver','IntersectionObserver','MutationObserver']){
    const Native=window[name];
    window[name]=class extends Native {
      constructor(fn){super((...args)=>{m.observerCalls++;return fn(...args)});m.observers++}
    };
  }
  for(const name of ['pushState','replaceState']){
    const original=history[name];
    history[name]=function(...args){m.historyWrites++;return original.apply(this,args)};
  }
  const pending={};
  for(const [schedule,cancel,repeats] of [['requestAnimationFrame','cancelAnimationFrame',false],['setInterval','clearInterval',true],['setTimeout','clearTimeout',false]]){
    const ids=pending[schedule]=new Set(),add=window[schedule],remove=window[cancel];
    window[schedule]=function(fn,...args){
      if(typeof fn!=='function')return add.call(this,fn,...args);
      const id=add.call(this,function(...values){if(!repeats)ids.delete(id);return fn.apply(this,values)},...args);
      ids.add(id);return id;
    };
    window[cancel]=function(id){ids.delete(id);if(schedule!=='requestAnimationFrame'){pending.setInterval?.delete(id);pending.setTimeout?.delete(id)}return remove.call(this,id)};
  }
  for(const name of ['touchstart','touchend','click','popstate']){
    window.addEventListener(name,e=>m.input.push({name,at:performance.now(),stamp:e.timeStamp,
      go:e.target.closest?.('[data-go]')?.dataset.go,trusted:e.isTrusted}),{capture:true,passive:true});
  }
  m.read=()=>{
    const active=document.querySelector('.page.active'),style=getComputedStyle(active);
    const canvas=document.getElementById('surfaceCanvas');
    const optics=getComputedStyle(canvas);
    return {at:performance.now(),page:active.id,renderer:document.documentElement.dataset.optics,
      layers:document.querySelectorAll('[data-navigation-layer]').length,nav:NavigationTransition.active(),
      press:PressFeedback.optical(),overlay:Motion.hasOverlay(),lens:document.querySelector('#tabbar').dataset.lensState,
      fb:[canvas.width,canvas.height],canvas:document.querySelectorAll('canvas').length,gl:{...m.gl},contexts:m.contexts,
      observers:m.observers,observerCalls:m.observerCalls,draw:m.draw,batch:m.batch,upload:m.upload,
      bufferBytes:m.bufferBytes,copies:m.copies,raf:pending.requestAnimationFrame.size,timers:pending.setTimeout.size,intervals:pending.setInterval.size,
      history:[history.length,history.state?.__365BackBridge,m.historyWrites],stack:tabRoutes.get(activeTab).slice(),
      scroll:[...routeScroll],pendingScroll:pendingScrollRestore,dom:document.getElementsByTagName('*').length,
      anim:document.getAnimations().map(a=>a.animationName||a.transitionProperty||'other'),
      pageStyle:[style.transform,style.willChange,style.contain,style.backdropFilter||style.webkitBackdropFilter],
      opticalStyle:[optics.transform,optics.willChange],vv:[visualViewport.width,visualViewport.height,visualViewport.offsetTop],
      engine:m.engine(),frameCount:m.frames.length};
  };
}
function replaceOnce(body,match,patch){
  assert.equal(body.split(match).length,2,'instrumentation marker '+match);
  return body.replace(match,patch);
}
async function routeFiles(p,trace){
  await p.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin)return r.abort();
    const file=path.join(root,url.pathname);
    if(control&&url.pathname==='/lab/home-optics.js'){
      const source=fs.readFileSync(file,'utf8');
      const body=control==='batch-only'
        ?replaceOnce(source,'homeReturnPending=Boolean(returnedHome);','homeReturnPending=false;')
        :replaceOnce(source,'||returnedHome||homeReturnPending||','||');
      return r.fulfill({body,contentType:'application/javascript'});
    }
    if(!trace||!['/app.js','/lab/optics-engine.js'].includes(url.pathname))return r.fulfill({path:file});
    let body=fs.readFileSync(file,'utf8');
    if(url.pathname==='/app.js'){
      body=replaceOnce(body,'NavigationTransition.activate(transition);',
        'NavigationTransition.activate(transition);cycle.routes.push({name,at:performance.now()});');
    }else{
      body=replaceOnce(body,'    beforeFrame?.(now);',`    cycle.engine??=()=>({dirty,raf:Boolean(raf),visible,disposed,projection:Boolean(projectionCache)});
    cycle.frames.push({at:performance.now(),before:NavigationTransition.active()});
    beforeFrame?.(now);
    cycle.frames.at(-1).after=NavigationTransition.active();`);
    }
    if(mode==='geometry'&&url.pathname==='/lab/optics-engine.js'){
      body=replaceOnce(body,'const entries=surfaces();',`const entries=surfaces();
        if(!NavigationTransition.active()){
          cycle.lastGeometry={at:performance.now(),mode:batch&&batchActive()?'grouped':'strips',
            frame:[screen.left,screen.top,screen.width,screen.height,bg.left,bg.top,bg.width,bg.height],
            surfaces:entries.map(s=>[s.node.id||s.node.dataset.go||s.node.getAttribute('aria-label'),
              s.rect.left,s.rect.top,s.rect.width,s.rect.height,s.clipRight??null])};
        }`);
    }
    return r.fulfill({body,contentType:'application/javascript'});
  });
}
async function swipe(p,cdp){
  const xs=[27,52,90,142,202];
  if(cdp){
    for(const [i,x] of xs.entries()){
      await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y:178}]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
    // Playwright exposes native taps on WPE, but no raw touchscreen drag.
    await p.evaluate(xs=>{
      const node=document.elementFromPoint(xs[0],178);
      function fire(type,x){
        const touch={identifier:7,clientX:x,clientY:178},event=new Event(type,{bubbles:true,cancelable:true});
        Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[touch]},changedTouches:{value:[touch]}});
        node.dispatchEvent(event);
      }
      fire('touchstart',xs[0]);for(const x of xs.slice(1))fire('touchmove',x);fire('touchend',xs.at(-1));
    },xs);
  }
}
function differing(a,b){
  assert.equal(a.length,b.length);let count=0;
  for(let i=0;i<a.length;i+=3)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>2)count++;
  return count/(a.length/3);
}
async function run(browser){
  const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const cdp=isWebKit?null:await p.context().newCDPSession(p);
  const trace=mode!=='pixels'&&mode!=='output';
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  if(trace)await p.addInitScript(meter);
  await routeFiles(p,trace);
  let targets;
  async function ready(){
    await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
    await p.locator('#splash').waitFor({state:'hidden'});
    targets=await p.locator('#page-home .home-links button[data-go]').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>{
      const r=n.getBoundingClientRect();return [n.dataset.go,[Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]];
    })));
  }
  async function settled(name){
    await p.waitForFunction(n=>document.querySelector('.page.active')?.id==='page-'+n&&!NavigationTransition.active(),name,{polling:20});
  }
  async function push(name){
    if(mode==='pixels')await p.locator('#page-home .home-links [data-go="'+name+'"]').tap();
    else await p.touchscreen.tap(...targets[name]);
    await settled(name);
  }
  async function back(name,method){
    if(method==='swipe')await swipe(p,cdp);
    else await p.locator('#page-'+name+' [aria-label="返回"]').tap();
    await settled('home');
  }
  const state=()=>p.evaluate(()=>cycle.read());
  const pixels=async()=>sharp(await p.screenshot()).removeAlpha().raw().toBuffer();
  const report={version:browser.version(),control,engine:isWebKit?'WPE':'Chromium',mode,viewport:[402,714,3],
    url:'index.html?wall=stripes&renderer=gl&homeCompare=1',data:[]};
  await p.goto(origin+'/'+report.url);await ready();
  const fresh=async()=>{await p.reload();await ready()};
  const records=()=>p.evaluate(()=>({input:cycle.input,routes:cycle.routes,frames:cycle.frames,longTasks:cycle.longTasks}));
  if(mode==='output'){
    // Isolated screencast pass. Use driver receipt times on one monotonic clock.
    // These include transport and capture overhead and cannot give scanout times.
    const sample=async name=>{
      const frames=[];
      const reference=await p.screenshot();
      await p.screencast.start({size:{width:402,height:714},quality:90,onFrame:f=>{
        if(frames.length<120)frames.push({received:performance.now(),image:f.data});
      }});
      await p.waitForTimeout(160);
      const sent=performance.now();
      await push(name);await p.waitForTimeout(340);await p.screencast.stop();
      const thumb=image=>sharp(image).resize(201,357,{fit:'fill'}).removeAlpha().raw().toBuffer();
      const home=await thumb(reference),dest=await thumb(await p.screenshot());
      const dist=(a,b)=>{
        let count=0;
        for(let i=0;i<a.length;i+=3)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>32)count++;
        return count/(a.length/3);
      };
      const output=[];
      for(const f of frames){
        const pix=await thumb(f.image);
        output.push({ms:f.received-sent,home:dist(pix,home),dest:dist(pix,dest)});
      }
      return output;
    };
    for(const [first,second] of orders){
      if(report.data.length)await fresh();
      const B=await sample(first);await back(first,'button');const D=await sample(second);
      report.data.push({first,second,B,D});
    }
  }else if(mode==='geometry'){
    const geometry=()=>p.evaluate(()=>cycle.lastGeometry);
    async function image(label){
      const png=await p.screenshot();
      if(process.env.CYCLE_IMAGES){
        fs.mkdirSync(process.env.CYCLE_IMAGES,{recursive:true});
        fs.writeFileSync(path.join(process.env.CYCLE_IMAGES,label+'.png'),png);
      }
      return sharp(png).removeAlpha().raw().toBuffer();
    }
    for(const [name] of orders){
      if(report.data.length)await fresh();
      const A=await geometry();if(process.env.CYCLE_IMAGES)await image(name+'-A');
      await push(name);await back(name,'button');
      await p.waitForTimeout(500);const C=await geometry(),before=await image(name+'-C');
      await p.evaluate(()=>document.dispatchEvent(new Event('navigation-optics')));
      await p.waitForTimeout(250);const redrawn=await geometry();
      report.data.push({name,A,C,redrawn,changed:differing(before,await image(name+'-redraw'))});
    }
  }else if(mode==='soak'){
    let layerCount=null;
    if(cdp){
      cdp.on('LayerTree.layerTreeDidChange',e=>{if(e.layers)layerCount=e.layers.length});
      await cdp.send('LayerTree.enable');await cdp.send('Performance.enable');
    }
    async function census(){
      if(!cdp)return null;
      if(process.env.CYCLE_GC==='1')await cdp.send('HeapProfiler.collectGarbage');
      const counters=await cdp.send('Memory.getDOMCounters');
      const {metrics}=await cdp.send('Performance.getMetrics');
      return {...counters,layerCount,...Object.fromEntries(metrics.filter(m=>['LayoutCount','LayoutDuration','RecalcStyleCount','JSHeapUsedSize'].includes(m.name)).map(m=>[m.name,m.value]))};
    }
    const row={A:await state(),browserA:await census(),cycles:[]};
    for(let i=0;i<20;i++){
      const name=['him','days','more'][i%3],method=i%2?'swipe':'button';
      await push(name);const sub=await state();
      await back(name,method);const home=await state();
      row.cycles.push({name,method,sub,home,browser:await census()});
    }
    await p.waitForTimeout(500);row.Cidle=await state();
    await p.waitForTimeout(1000);row.Cidle2=await state();
    assert.equal(row.Cidle.draw,row.Cidle2.draw,'resting home continued drawing');
    row.trace=await records();
    assert.deepEqual(row.trace.routes.map(r=>r.name),row.cycles.flatMap(c=>[c.name,'home']));
    assert.deepEqual(row.Cidle2.gl,row.A.gl);
    assert.equal(row.Cidle2.contexts,1);
    assert.equal(row.Cidle2.engine.raf,false);
    assert.equal(row.Cidle2.engine.dirty,false);
    for(const c of row.cycles){
      assert.equal(c.home.layers,0);
      assert.equal(c.home.nav,false);
      assert.deepEqual(c.home.stack,['home']);
    }
    row.browserC=await census();
    await fresh();row.reload=await state();report.data.push(row);
  }else{
    for(const [first,second] of orders)for(const method of ['button','swipe'])for(const pause of mode==='pixels'?[500]:[0,3000]){
      if(report.data.length)await fresh();
      const row={first,second,method,pause};
      if(trace)row.A=await state();
      const a=trace?null:await pixels();
      await push(first);
      if(trace)row.B=await state();
      await back(first,method);
      if(trace)row.C=await state();
      if(pause)await p.waitForTimeout(pause);
      if(trace){
        row.beforeD=await state();await push(second);row.D=await state();row.trace=await records();
        assert.deepEqual(row.trace.routes.map(r=>r.name),[first,'home',second]);
        assert(row.trace.input.filter(e=>e.name==='click'&&e.go!=='home').every(e=>e.trusted));
      }else{
        const c=await pixels();
        await p.evaluate(()=>document.dispatchEvent(new Event('navigation-optics')));
        await p.waitForTimeout(250);
        const redrawn=await pixels();
        row.freshVsHome=differing(a,c);row.homeVsRedraw=differing(c,redrawn);row.freshVsRedraw=differing(a,redrawn);
        if(process.env.EXPECT_RESTORED==='1')assert.equal(row.homeVsRedraw,0,JSON.stringify(row));
      }
      report.data.push(row);
    }
  }
  assert.deepEqual(errors,[]);await p.close();return report;
}
(async()=>{
 const browser=isWebKit?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{fs.writeFileSync(process.env.AUDIT_OUT||'/tmp/365-navigation-cycle.json',JSON.stringify(await run(browser))+'\n')}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
