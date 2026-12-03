(() => {
  const key='home-compare-probe-v1';
  const root=document.documentElement;
  const now=()=>Math.round(performance.now()*10)/10;
  const active=()=>document.querySelector('.page.active');
  const target=node=>({tag:node?.localName,id:node?.id||undefined,go:node?.closest?.('[data-go]')?.dataset.go,
    blocked:Boolean(node?.closest?.('[inert]'))});
  const mode=()=>({actual:root.dataset.optics,wall:root.dataset.proofWall,hidden:document.getElementById('surfaceCanvas')?.hidden});
  let samples=[];
  try{samples=JSON.parse(sessionStorage.getItem(key)||'[]').slice(-8)}catch{}
  let current=null,timer=0;
  const store=()=>{try{sessionStorage.setItem(key,JSON.stringify(samples))}catch{}};
  function finish(reason,checkGeometry=true){
    if(!current)return;
    const {sample,restore,observer,work}=current;
    current=null;clearTimeout(timer);observer.disconnect();
    if(work){sample.longTasks.push(...work.takeRecords().map(e=>[e.startTime,e.duration]));work.disconnect()}
    for(const undo of restore.reverse())undo();
    sample.reason=reason;sample.finished=now();
    const page=active();
    sample.final={page:page?.id,inert:page?.inert,layers:document.querySelectorAll('[data-navigation-layer]').length,
      transitioning:NavigationTransition.active(),renderer:mode()};
    if(checkGeometry&&page){
      sample.final.pointerEvents=getComputedStyle(page).pointerEvents;
      const back=page.querySelector('[aria-label="返回"]'),r=back?.getBoundingClientRect();
      if(r?.width&&r.height&&r.left<innerWidth&&r.right>0){
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        sample.final.backHit=target(hit);sample.final.backBlocked=Boolean(hit&&!back.contains(hit));
      }
    }
    samples.push(sample);samples=samples.slice(-8);store();
  }
  function mark(sample,kind,data){
    if(sample.events.length<32)sample.events.push({kind,at:now(),...data});
  }
  function tapStart(e){
    if(!(e.target instanceof Element)||e.target.closest('#compare-probe')||active()?.id!=='page-home'||e.touches.length!==1)return;
    finish('next-home-touch',false);
    const touch=e.touches[0],restore=[],sample={mode:mode(),events:[],longTasks:null,snapshots:{count:0,ms:0,maxMs:0}};
    mark(sample,'touchstart',{hit:target(e.target),xy:[Math.round(touch.clientX),Math.round(touch.clientY)],trusted:e.isTrusted});
    function wrap(owner,name,body){
      const original=owner[name];
      const wrapped=function(...args){return body(original,this,args)};
      owner[name]=wrapped;
      restore.push(()=>{if(owner[name]===wrapped)owner[name]=original});
    }
    let committed=false;
    const observer=new MutationObserver(()=>{
      if(current?.sample!==sample||!committed||NavigationTransition.active())return;
      if(!sample.events.some(event=>event.kind==='transition-cleared'))mark(sample,'transition-cleared');
      observer.disconnect();
    });
    const supported=window.PerformanceObserver?.supportedEntryTypes?.includes('longtask');
    const work=supported?new PerformanceObserver(list=>sample.longTasks.push(...list.getEntries().map(e=>[e.startTime,e.duration]))):null;
    if(work){sample.longTasks=[];work.observe({type:'longtask'})}
    current={sample,restore,observer,work};
    wrap(window,'go',(original,receiver,args)=>{
      mark(sample,'route-start',{destination:args[0]});
      try{return original.apply(receiver,args)}finally{mark(sample,'sync-init-return')}
    });
    wrap(NavigationTransition,'activate',(original,receiver,args)=>{
      const result=original.apply(receiver,args),page=active();
      if(!committed&&page){
        committed=true;mark(sample,'route-commit',{page:page.id,animated:Boolean(args[0])});
        if(args[0])observer.observe(page,{attributes:true,attributeFilter:['data-navigation-layer']});
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(current?.sample===sample)mark(sample,'frame-opportunity',{page:active()?.id});
        }));
      }
      return result;
    });
    for(const method of ['pushState','replaceState'])wrap(history,method,(original,receiver,args)=>{
      const start=now();
      try{return original.apply(receiver,args)}finally{mark(sample,'history',{method,start,ms:Math.round((now()-start)*10)/10})}
    });
    wrap(CanvasRenderingContext2D.prototype,'drawImage',(original,receiver,args)=>{
      if(args[0]?.id!=='surfaceCanvas'&&!receiver.canvas.classList?.contains('gm-projection'))return original.apply(receiver,args);
      const start=now();
      try{return original.apply(receiver,args)}finally{
        const ms=Math.round((now()-start)*10)/10;
        sample.snapshots.count++;sample.snapshots.ms+=ms;sample.snapshots.maxMs=Math.max(sample.snapshots.maxMs,ms);
      }
    });
    timer=setTimeout(()=>finish('window'),1650);
  }
  document.addEventListener('DOMContentLoaded',()=>{
    document.addEventListener('touchstart',tapStart,{capture:true,passive:true});
    for(const kind of ['touchend','touchcancel','pointerup','pointercancel','click','popstate']){
      const node=kind==='popstate'?window:document;
      node.addEventListener(kind,e=>{
        if(current&&!e.target.closest?.('#compare-probe'))mark(current.sample,kind,{hit:target(e.target),defaultPrevented:e.defaultPrevented,trusted:e.isTrusted});
      },{capture:true,passive:true});
    }
    const panel=document.createElement('div');
    panel.id='compare-probe';
    panel.style.cssText='position:fixed;z-index:95;top:max(5px,env(safe-area-inset-top));right:6px;color:#fff;font:12px system-ui;text-align:right';
    panel.innerHTML='<button type="button" style="background:#283341;color:white;border:1px solid #728097;border-radius:7px;padding:5px">复制追踪</button><textarea hidden readonly aria-label="追踪报告"></textarea><span role="status"></span>';
    document.body.append(panel);
    panel.querySelector('button').onclick=async()=>{
      finish('copy');
      const payload=JSON.stringify({runtime:document.querySelector('meta[name="comparison-runtime"]')?.content,
        revision:document.querySelector('meta[name="preview-revision"]')?.content,
        agent:navigator.userAgent,viewport:[innerWidth,innerHeight,devicePixelRatio],mode:mode(),samples},null,2);
      const status=panel.querySelector('[role="status"]');
      try{await navigator.clipboard.writeText(payload);status.textContent=' 已复制'}catch{
        const field=panel.querySelector('textarea');field.hidden=false;field.value=payload;field.focus();field.select();
        status.textContent=' 请复制选中的报告';
      }
    };
  },{once:true});
  window.addEventListener('pagehide',()=>finish('pagehide',false));
})();
