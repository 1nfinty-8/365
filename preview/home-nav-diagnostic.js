(() => {
  const params=new URLSearchParams(location.search);
  if(params.get('navdiag')!=='1')return;

  const storageKey='home-nav-diagnostic-v1';
  const requested=params.get('renderer')==='css'?'css':'gl';
  const round=n=>Math.round(n*10)/10;
  const now=()=>round(performance.now());
  const activePage=()=>document.querySelector('.page.active');
  const name=node=>node?.id?.slice(5)??null;
  const link='.home-links [data-go]';
  const label=node=>node instanceof Element?{
    tag:node.localName,id:node.id||undefined,go:node.closest('[data-go]')?.dataset.go,
    overlay:node.closest('#nb.show,#sheet.show,.modal.show,#nativeImageViewer,#splash:not([hidden])')?.id,
    inert:Boolean(node.closest('[inert]'))
  }:null;
  let current=null,timer=0,nextId=0,draws=0,installed=false;
  let samples=[];
  try{samples=JSON.parse(sessionStorage.getItem(storageKey)||'[]').slice(-12)}catch{}
  nextId=samples.at(-1)?.id??0;
  const persist=()=>{try{sessionStorage.setItem(storageKey,JSON.stringify(samples))}catch{}};
  const canvas=()=>document.getElementById('surfaceCanvas');
  const renderState=()=>({requested,actual:document.documentElement.dataset.optics??null,
    surfaceDraws:draws,canvasHidden:canvas()?.hidden??null,
    status:document.getElementById('opticsStatus')?.textContent??null});
  const mark=(sample,event,data)=>{if(sample.events.length<80)sample.events.push({event,at:now(),...data})};
  const observerTypes=window.PerformanceObserver?.supportedEntryTypes??[];
  const work=[];
  if(observerTypes.includes('longtask')){
    new PerformanceObserver(list=>{
      for(const entry of list.getEntries()){
        work.push({start:round(entry.startTime),duration:round(entry.duration)});
        if(work.length>32)work.shift();
      }
    }).observe({type:'longtask'});
  }
  const sampleTarget=sample=>document.getElementById('page-'+sample.expected);
  const hitState=sample=>{
    const page=activePage(),back=page?.querySelector('[aria-label="返回"]');
    const r=back?.getBoundingClientRect();
    const hit=r&&r.width&&r.height?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;
    return {active:name(page),activeInert:page?.inert??null,pointerEvents:page?getComputedStyle(page).pointerEvents:null,
      layers:[...document.querySelectorAll('[data-navigation-layer]')].map(node=>({
        page:name(node),role:node.dataset.navigationLayer,inert:node.inert
      })),transitionActive:NavigationTransition.active(),expectedActive:page===sampleTarget(sample),
      backHit:label(hit),backBlocked:Boolean(hit&&back&&!back.contains(hit))};
  };
  const classify=sample=>{
    const event=kind=>sample.events.find(item=>item.event===kind)?.at;
    const click=event('click'),commit=event('route-commit'),visible=event('visible-frame-proxy');
    const checks=[];
    if(click==null&&sample.finished-(event('touchend')??event('touchcancel')??sample.started)>=250){
      checks.push('A:no-click-observed');
    }
    const committed=sample.events.find(item=>item.event==='route-commit');
    if(click!=null){
      const delayed=commit==null?sample.finished-click>=150:commit-click>150;
      if(delayed||sample.expected&&committed&&committed.active!==sample.expected)checks.push('B:route-missing-mismatched-or-over-150ms');
    }
    if(commit!=null&&(visible==null?sample.finished-commit>=250:visible-commit>250)){
      checks.push('C:visible-frame-proxy-missing-or-over-250ms');
    }
    const state=sample.final;
    if(visible!=null&&sample.finished-sample.started>=1200&&state?.expectedActive&&
      (state.transitionActive||state.activeInert||state.pointerEvents==='none'||state.backBlocked)){
      checks.push('D:transition-or-hit-blocked-after-1200ms');
    }
    return checks;
  };
  function finish(reason){
    if(!current)return;
    const sample=current;current=null;clearTimeout(timer);
    sample.finished=now();sample.finishReason=reason;
    sample.final=reason==='next-home-touch'?null:hitState(sample);sample.rendererEnd=renderState();
    sample.longTasks=observerTypes.includes('longtask')?work.filter(entry=>entry.start+entry.duration>=sample.started&&entry.start<=sample.finished):null;
    sample.signals=classify(sample);
    samples.push(sample);samples=samples.slice(-12);persist();
  }
  function scheduleFinish(){
    clearTimeout(timer);timer=setTimeout(()=>finish('observation-window'),1600);
  }
  function start(e){
    const target=e.target;
    if(!installed||!(target instanceof Element)||target.closest('#home-nav-diagnostic')||name(activePage())!=='home')return;
    const touch=e.changedTouches?.[0];
    if(!touch||e.touches.length!==1)return;
    finish('next-home-touch');
    let expected=target.closest(link)?.dataset.go;
    // An intercepting overlay may be the event target while a home button sits beneath it.
    if(!expected)expected=[...document.querySelectorAll('#page-home '+link)].find(node=>{
      const r=node.getBoundingClientRect();
      return touch.clientX>=r.left&&touch.clientX<=r.right&&touch.clientY>=r.top&&touch.clientY<=r.bottom;
    })?.dataset.go;
    current={id:++nextId,expected:expected??null,started:now(),rendererStart:renderState(),events:[],
      draws:0,frameIntervals:[],snapshots:{count:0,totalMs:0,maxMs:0},wallpaperCopies:{count:0,totalMs:0,maxMs:0},screenPoint:[Math.round(touch.clientX),Math.round(touch.clientY)]};
    mark(current,'touchstart',{target:label(target),cancelable:e.cancelable,trusted:e.isTrusted});
    scheduleFinish();
  }
  document.addEventListener('touchstart',start,{capture:true,passive:true});
  for(const event of ['touchend','touchcancel','pointerup','pointercancel','click']){
    document.addEventListener(event,e=>{
      if(!current||e.target.closest?.('#home-nav-diagnostic'))return;
      mark(current,event,{target:label(e.target),trusted:e.isTrusted,cancelable:e.cancelable,defaultPrevented:e.defaultPrevented});
      if(event==='touchend'||event==='click')scheduleFinish();
    },{capture:true,passive:true});
  }
  const inputEvents=new Set(['touchstart','touchmove','touchend','pointerdown','pointerup','click']);
  for(const method of ['preventDefault','stopPropagation','stopImmediatePropagation']){
    const original=Event.prototype[method];
    Event.prototype[method]=function(...args){
      const result=original.apply(this,args);
      if(current&&inputEvents.has(this.type)){
        mark(current,'event-control',{method,type:this.type,cancelable:this.cancelable,
          effective:this.defaultPrevented,atTarget:label(this.currentTarget),
          caller:new Error().stack?.split('\n').find(line=>/\.js:\d/.test(line)&&!line.includes('home-nav-diagnostic'))?.trim().slice(0,160)});
      }
      return result;
    };
  }
  for(const method of ['replaceState','pushState']){
    const original=history[method];
    history[method]=function(...args){
      const sample=current;
      if(!sample)return original.apply(this,args);
      const start=now();
      try{return original.apply(this,args)}finally{mark(sample,'history-write',{method,start,duration:round(now()-start)})}
    };
  }
  const draw=window.WebGLRenderingContext?.prototype.drawArrays;
  if(draw)WebGLRenderingContext.prototype.drawArrays=function(...args){
    const result=draw.apply(this,args);
    if(this.canvas.id==='surfaceCanvas'){draws++;if(current)current.draws++}
    return result;
  };
  const drawImage=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
    const sample=current;
    if(!sample)return drawImage.call(this,source,...args);
    const wallpaper=this.canvas.id==='wallSourceCanvas';
    const projection=source?.id==='surfaceCanvas'||this.canvas.classList?.contains('gm-projection');
    if(!wallpaper&&!projection)return drawImage.call(this,source,...args);
    const start=now();
    try{return drawImage.call(this,source,...args)}finally{
      const duration=round(now()-start),copy=wallpaper?sample.wallpaperCopies:sample.snapshots;
      copy.count++;copy.totalMs=round(copy.totalMs+duration);copy.maxMs=Math.max(copy.maxMs,duration);
      if(copy.count===1||duration>16)mark(sample,wallpaper?'wallpaper-copy':'optical-snapshot',
        {start,duration,surfaceReadback:source?.id==='surfaceCanvas'});
    }
  };
  function installNavigationMarks(){
    const goOriginal=window.go;
    window.go=function(...args){
      const sample=current;
      if(sample)mark(sample,'route-start',{destination:args[0]});
      try{return goOriginal.apply(this,args)}finally{
        if(sample)mark(sample,'page-init-return',{active:name(activePage())});
      }
    };
    const activate=NavigationTransition.activate;
    NavigationTransition.activate=function(...args){
      const sample=current;
      if(sample){
        mark(sample,'route-commit',{active:name(activePage()),animated:Boolean(args[0])});
        sample.committed=true;
        if(!args[0])checkVisible(sample);
      }
      return activate.apply(this,args);
    };
    const advance=NavigationTransition.advance;
    NavigationTransition.advance=function(...args){
      const sample=current,moving=sample&&NavigationTransition.active();
      const result=advance.apply(this,args);
      if(moving&&sample.committed){
        if(!sample.frame){sample.frame=true;mark(sample,'first-transition-frame')}
        if(sample.lastFrame!=null&&sample.frameIntervals.length<120)sample.frameIntervals.push(round(args[0]-sample.lastFrame));
        sample.lastFrame=args[0];
        const position=parseFloat(activePage()?.style.getPropertyValue('--nav-page-x')||'0');
        if(position<innerWidth&&!sample.visibleCheck){
          mark(sample,'first-exposed-transition-frame',{x:position});
          checkVisible(sample);
        }
        if(!NavigationTransition.active())mark(sample,'transition-end');
      }
      return result;
    };
  }
  function checkVisible(sample){
    sample.visibleCheck=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(current!==sample)return;
      const page=activePage(),box=page?.getBoundingClientRect();
      const visible=Boolean(box&&box.width&&box.height&&box.left<innerWidth&&box.right>0&&getComputedStyle(page).visibility!=='hidden');
      mark(sample,visible?'visible-frame-proxy':'visible-frame-check-miss',{active:name(page)});
    }));
  }
  function report(){
    return {schema:1,revision:document.querySelector('meta[name="preview-revision"]')?.content,
      agent:navigator.userAgent,standalone:navigator.standalone===true||matchMedia('(display-mode: standalone)').matches,
      viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},
      wallpaper:document.documentElement.dataset.proofWall??null,renderer:renderState(),
      material:{groups:GlassMaterial.groups,compensateTexture:GlassMaterial.compensateTexture},samples};
  }
  window.homeNavDiagnostic={report,finish};
  window.addEventListener('pagehide',()=>finish('pagehide'));
  window.addEventListener('DOMContentLoaded',()=>{
    installNavigationMarks();installed=true;
    const box=document.createElement('div');box.id='home-nav-diagnostic';
    box.innerHTML='<button type="button" data-open aria-expanded="false">诊断</button><section hidden><strong>首页触摸诊断</strong><p data-status></p><p>关闭面板，用原来的首页入口轻触。出现卡顿后打开这里复制报告。</p><div><a data-mode="gl">请求 WebGL</a><a data-mode="css">请求 CSS</a></div><button type="button" data-copy>复制报告</button><button type="button" data-clear>清空</button><p data-result role="status"></p><textarea hidden readonly aria-label="诊断报告"></textarea></section>';
    const css=document.createElement('style');
    css.textContent='#home-nav-diagnostic{position:fixed;z-index:95;top:max(5px,env(safe-area-inset-top));right:7px;text-align:right;font:13px system-ui;color:#fff}#home-nav-diagnostic [hidden]{display:none!important}#home-nav-diagnostic section{margin-top:4px;padding:12px;width:min(310px,90vw);border-radius:12px;background:#20252e;text-align:left}#home-nav-diagnostic p{margin:8px 0}#home-nav-diagnostic button,#home-nav-diagnostic a{display:inline-block;padding:7px 9px;margin:2px;border:1px solid #aeb8c9;border-radius:7px;color:#fff;background:#283341;text-decoration:none}#home-nav-diagnostic textarea{width:100%;height:130px;background:white;color:black}';
    document.head.append(css);document.body.append(box);
    const panel=box.querySelector('section'),output=box.querySelector('textarea'),status=box.querySelector('[data-status]');
    for(const mode of box.querySelectorAll('[data-mode]')){
      const url=new URL(location.href);
      url.searchParams.set('renderer',mode.dataset.mode);
      mode.href=url.href;
    }
    box.querySelector('[data-open]').onclick=event=>{
      panel.hidden=!panel.hidden;event.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden){finish('report-opened');status.textContent='实际渲染：'+(renderState().status||renderState().actual||'初始化中')+' · '+samples.length+' 次记录'}
    };
    const result=box.querySelector('[data-result]');
    box.querySelector('[data-clear]').onclick=()=>{samples=[];persist();output.hidden=true;result.textContent='已清空'};
    box.querySelector('[data-copy]').onclick=async()=>{
      finish('report-copied');
      const payload=JSON.stringify(report(),null,2);
      try{await navigator.clipboard.writeText(payload);result.textContent='已复制';return}catch{}
      output.hidden=false;output.value=payload;output.focus();output.select();output.setSelectionRange(0,payload.length);
      let copied=false;
      try{copied=document.execCommand('copy')}catch{}
      result.textContent=copied?'已复制':'请复制下方已选中的报告';
    };
  },{once:true});
})();
