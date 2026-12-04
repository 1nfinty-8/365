(() => {
  const now=()=>performance.now();
  const ms=value=>Math.round(value*100)/100;
  const active=()=>document.querySelector('.page.active')?.id;
  let sample=null,frame=null,lastMove=null,timer=0,status=null,armed=false;
  const runs=[];
  let originalDraw=null,originalCopy=null,longObserver=null;
  function saveItem(list,item,max){if(list.length<max)list.push(item)}
  function begin(kind,event){
    if(!armed||sample)return;
    sample={kind,from:active(),started:ms(now()),events:[],frames:[],redirects:0,longTasks:null};
    if(window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){
      const run=sample;
      run.longTasks=[];
      longObserver=new PerformanceObserver(entries=>{
        for(const entry of entries.getEntries())saveItem(run.longTasks,[ms(entry.startTime),ms(entry.duration)],32);
      });
      longObserver.observe({type:'longtask'});
    }
    window.swipeReturnTrace=trace;
    instrumentDraws();
    if(event)mark(event.type,{x:event.touches?.[0]?.clientX,cancelable:event.cancelable,trusted:event.isTrusted});
    status.textContent='记录 '+kind;
  }
  function mark(kind,fields={}){
    if(kind==='gesture-owned')begin('应用侧滑');
    if(!sample)return;
    saveItem(sample.events,{kind,at:ms(now()),...fields},80);
    if(kind==='scene-cleared'&&!sample.release){
      sample.clearedAt=ms(now());
      sample.release={layers:document.querySelectorAll('[data-navigation-layer]').length,
        inert:document.querySelectorAll('[data-navigation-inert]').length,
        variables:document.querySelectorAll('.page[style*="--nav-page-x"],.page[style*="--nav-page-inset"]').length,
        transitioning:NavigationTransition.active(),page:active()};
      clearTimeout(timer);timer=setTimeout(()=>finish('观察窗口结束'),1500);
    }
    if(kind==='route-commit'&&fields.direction==='back')sample.redirects++;
  }
  function move(timestamp,dx){
    if(sample)lastMove={at:now(),timestamp,dx};
  }
  function advance(timestamp,phase,consumed,rebound){
    if(!sample||!frame)return;
    frame.phase=frame.afterRelease?'follow-up':rebound?'rebound':phase;
    if(consumed&&lastMove){
      frame.inputToApplyMs=ms(now()-lastMove.at);
      const nativeLag=now()-lastMove.timestamp;
      if(nativeLag>=0&&nativeLag<2000)frame.eventToApplyMs=ms(nativeLag);
      frame.dx=ms(lastMove.dx);lastMove=null;
    }
  }
  function frameStart(timestamp){
    if(!sample)return;
    frame={at:ms(now()),clock:ms(timestamp),phase:'cleanup-or-idle',afterRelease:Boolean(sample.release),draws:0,snapshots:0,snapshotMs:0};
  }
  function surfaces(entries,duration){
    if(!frame)return;
    frame.geometryMs=ms(duration);
    frame.surfaces=entries.length;
    frame.pages={};
    for(const entry of entries){
      const page=entry.node.closest('.page')?.id??'shared';
      frame.pages[page]=(frame.pages[page]??0)+1;
    }
  }
  function frameEnd(projectionCache){
    if(!sample||!frame)return;
    frame.cpuMs=ms(now()-frame.at);frame.projectionCache=projectionCache;
    saveItem(sample.frames,frame,240);frame=null;
  }
  const trace={mark,move,advance,frameStart,surfaces,frameEnd};
  function instrumentDraws(){
    const gl=window.WebGLRenderingContext?.prototype;
    if(gl){
      originalDraw=gl.drawArrays;
      gl.drawArrays=function(...args){
        if(frame&&this.canvas.id==='surfaceCanvas')frame.draws++;
        return originalDraw.apply(this,args);
      };
    }
    const canvas=CanvasRenderingContext2D.prototype;
    originalCopy=canvas.drawImage;
    canvas.drawImage=function(...args){
      const measured=frame&&(args[0]?.id==='surfaceCanvas'||this.canvas.classList?.contains('gm-projection'));
      if(!measured)return originalCopy.apply(this,args);
      const start=now();
      try{return originalCopy.apply(this,args)}finally{
        measured.snapshots++;measured.snapshotMs+=ms(now()-start);
      }
    };
  }
  function finish(reason){
    clearTimeout(timer);armed=false;delete window.swipeReturnTrace;
    if(originalDraw){WebGLRenderingContext.prototype.drawArrays=originalDraw;originalDraw=null}
    if(originalCopy){CanvasRenderingContext2D.prototype.drawImage=originalCopy;originalCopy=null}
    if(longObserver){
      for(const entry of longObserver.takeRecords())saveItem(sample.longTasks,[ms(entry.startTime),ms(entry.duration)],32);
      longObserver.disconnect();longObserver=null;
    }
    if(sample){
      sample.finished=ms(now());sample.reason=reason;
      sample.final={page:active(),transitioning:NavigationTransition.active(),
        layers:document.querySelectorAll('[data-navigation-layer]').length,
        activeInert:document.querySelector('.page.active')?.inert};
      runs.push(sample);if(runs.length>8)runs.shift();
    }
    sample=frame=lastMove=null;
    status.textContent='已记录 '+runs.length+' 次';
  }
  function arm(){
    finish('重新开始');armed=true;
    timer=setTimeout(()=>finish('等待超时'),15000);
    status.textContent='请点返回或从左缘内侧右滑';
  }
  document.addEventListener('touchstart',event=>{
    if(!armed||sample||active()==='page-home'||event.target.closest?.('#return-probe,[aria-label="返回"]'))return;
    const x=event.touches[0]?.clientX-(visualViewport?.offsetLeft??0);
    if(x>=0&&x<44)begin(x<20?'系统边缘候选':'应用侧滑候选',event);
  },{capture:true,passive:true});
  document.addEventListener('click',event=>{
    if(!armed||event.target.closest?.('#return-probe'))return;
    if(!sample&&event.target.closest?.('[aria-label="返回"]'))begin('返回按钮');
    if(sample)mark('click',{target:event.target.closest?.('[data-go]')?.dataset.go,active:active(),trusted:event.isTrusted});
  },{capture:true,passive:true});
  for(const type of ['touchend','touchcancel'])document.addEventListener(type,event=>{
    if(sample)mark(type,{cancelable:event.cancelable,defaultPrevented:event.defaultPrevented});
  },{capture:true,passive:true});
  window.addEventListener('popstate',event=>{
    if(armed){begin('浏览器历史返回');mark('popstate',{bridge:event.state?.__365BackBridge??null})}
  },{capture:true});
  for(const type of ['pagehide','pageshow'])window.addEventListener(type,e=>mark(type,{persisted:e.persisted}));
  document.addEventListener('DOMContentLoaded',()=>{
    const panel=document.createElement('div');panel.id='return-probe';
    panel.style.cssText='position:fixed;right:8px;bottom:calc(82px + env(safe-area-inset-bottom));z-index:105;font:12px system-ui;text-align:right;color:white';
    panel.innerHTML='<p role="status" style="background:#24303c;display:block"></p><button type="button" data-arm>开始记录返回</button><button type="button" data-copy>复制返回报告</button><textarea readonly hidden aria-label="返回诊断报告"></textarea>';
    panel.querySelectorAll('button').forEach(button=>button.style.cssText='background:#24303c;color:white;border:1px solid #909cac;padding:7px;border-radius:7px');
    document.body.append(panel);status=panel.querySelector('[role=status]');
    status.style.position='absolute';status.style.right='0';status.style.bottom='100%';status.style.whiteSpace='nowrap';
    panel.querySelector('[data-arm]').onclick=arm;
    panel.querySelector('[data-copy]').onclick=async()=>{
      finish('复制');
      const payload=JSON.stringify({revision:document.querySelector('meta[name=preview-revision]')?.content,
        agent:navigator.userAgent,viewport:[innerWidth,innerHeight,devicePixelRatio],
        visualViewport:[visualViewport?.width,visualViewport?.height,visualViewport?.offsetTop],
        renderer:document.documentElement.dataset.optics,wall:document.documentElement.dataset.proofWall,
        canvas:[document.getElementById('surfaceCanvas')?.width,document.getElementById('surfaceCanvas')?.height],
        database:window.homeHitIDB?.report(),runs},null,2);
      try{await navigator.clipboard.writeText(payload);status.textContent='已复制'}catch{
        const field=panel.querySelector('textarea');field.hidden=false;field.value=payload;field.focus();field.select();
        status.textContent='请复制选中的报告';
      }
    };
  },{once:true});
})();
