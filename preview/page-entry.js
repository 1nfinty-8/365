(() => {
  const origins=new WeakMap(),runs=[];
  let current=null,frame=null,watch=null,timer=0;
  const gl=window.WebGLRenderingContext?.prototype;
  const copy=CanvasRenderingContext2D.prototype.drawImage;
  const draw=gl?.drawArrays;
  const visits=new Map();
  const now=()=>Math.round(performance.now()*100)/100;
  function mark(kind,info){
    if(!current)return;
    current.events.push({kind,at:now(),...info});
  }
  function finish(){
    if(!current)return;
    clearTimeout(timer);watch?.disconnect();watch=null;
    current.final={active:document.querySelector('.page.active')?.id,layers:document.querySelectorAll('[data-navigation-layer]').length};
    runs.push(current);if(runs.length>12)runs.shift();
    current=frame=null;delete window.swipeReturnTrace;
    if(draw)gl.drawArrays=draw;
    CanvasRenderingContext2D.prototype.drawImage=copy;
  }
  const trace={
    mark,
    frameStart(clock){
      if(current)frame={at:now(),clock,draws:0,snapshots:0,snapshotMs:0};
    },
    surfaces(entries,duration){
      if(!frame)return;
      frame.geometryMs=Math.round(duration*100)/100;
      frame.surfaces=entries.length;
      frame.pages={};
      for(const entry of entries){
        const page=entry.node.closest('.page')?.id??'shared';
        frame.pages[page]=(frame.pages[page]??0)+1;
      }
    },
    frameEnd(projectionCache){
      if(!frame||!current)return;
      frame.cpuMs=Math.round((now()-frame.at)*100)/100;
      frame.projectionCache=projectionCache;
      if(current.frames.length<90)current.frames.push(frame);
      const entry=document.getElementById('page-'+current.page);
      if(!current.exposed&&entry?.classList.contains('active')){
        const x=parseFloat(entry.style.getPropertyValue('--nav-page-x')||'0');
        if(x<innerWidth){
          current.exposed=true;
          mark('first-exposed-frame',{x});
          const run=current;
          requestAnimationFrame(()=>{if(current===run)mark('presentation-opportunity')});
        }
      }
      frame=null;
    },
  };
  window.pageEntryProbe={
    register(callbacks){
      callbacks.push=function(...hooks){
        const location=(new Error().stack||'').matchAll(/\/([\w.-]+\.js):(\d+):\d+/g);
        const site=[...location].find(item=>item[1]!=='page-entry.js');
        for(const hook of hooks)origins.set(hook,site?site[1]+':'+site[2]:'unknown');
        return Array.prototype.push.apply(this,hooks);
      };
    },
    hook(callback,name){
      if(!current)return callback(name);
      const start=now();
      try{return callback(name)}finally{current.hooks.push({origin:origins.get(callback),ms:Math.round((now()-start)*100)/100})}
    },
    report(){return {viewport:[innerWidth,innerHeight,devicePixelRatio],renderer:document.documentElement.dataset.optics,
      database:window.homeHitIDB.report(),runs:runs.slice()}},
  };
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('.home-links [data-go]');
    if(!event.isTrusted||!button||!['him','days','more'].includes(button.dataset.go))return;
    finish();
    const page=button.dataset.go,visit=(visits.get(page)??0)+1;
    visits.set(page,visit);
    current={page,visit,events:[],hooks:[],frames:[],mutationCounts:{}};
    window.swipeReturnTrace=trace;
    if(draw)gl.drawArrays=function(...args){
      if(frame&&this.canvas.id==='surfaceCanvas')frame.draws++;
      return draw.apply(this,args);
    };
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      const measured=frame&&(args[0]?.id==='surfaceCanvas'||this.canvas.classList?.contains('gm-projection'));
      if(!measured)return copy.apply(this,args);
      const start=now();
      try{return copy.apply(this,args)}finally{measured.snapshots++;measured.snapshotMs+=now()-start}
    };
    mark('click');
    watch=new MutationObserver(records=>{
      if(!current)return;
      for(const change of records){
        const page=change.target.closest?.('.page')?.id??'shared';
        current.mutationCounts[page]=(current.mutationCounts[page]??0)+1;
      }
    });
    watch.observe(document.getElementById('app'),{childList:true,subtree:true});
    const entry=document.getElementById('page-'+page);
    const transition=new MutationObserver(()=>{
      if(!current||current.page!==page||!entry.classList.contains('active')||NavigationTransition.active())return;
      mark('transition-cleared',{inert:entry.inert,pointerEvents:getComputedStyle(entry).pointerEvents,
        backHit:(()=>{
          const back=entry.querySelector('[aria-label="返回"]'),r=back?.getBoundingClientRect();
          return Boolean(r&&back.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));
        })()});
      transition.disconnect();
      const run=current;
      if(run.events.some(event=>event.kind==='presentation-opportunity'))finish();
      else requestAnimationFrame(()=>{if(current===run)finish()});
    });
    transition.observe(entry,{attributes:true,attributeFilter:['class','data-navigation-layer']});
    const old=watch.disconnect.bind(watch);
    watch.disconnect=()=>{transition.disconnect();old()};
    timer=setTimeout(finish,2200);
  },{capture:true,passive:true});
  document.addEventListener('DOMContentLoaded',()=>{
    const button=document.createElement('button');button.type='button';button.textContent='复制进入报告';
    button.style.cssText='position:fixed;right:8px;bottom:calc(86px + env(safe-area-inset-bottom));z-index:106;background:#24303c;color:white;border:1px solid #8999ac;border-radius:7px;padding:7px';
    button.onclick=async()=>{
      finish();
      const payload=JSON.stringify(window.pageEntryProbe.report(),null,2);
      try{await navigator.clipboard.writeText(payload);button.textContent='已复制进入报告'}catch{
        const field=document.createElement('textarea');field.readOnly=true;field.value=payload;
        field.style.cssText='position:fixed;right:8px;bottom:125px;width:min(300px,85vw);height:125px;z-index:106';
        document.body.append(field);field.focus();field.select();
      }
    };
    document.body.append(button);
  },{once:true});
})();
