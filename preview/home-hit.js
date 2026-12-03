(() => {
  const selector='#page-home .home-links button[data-go]';
  const vv=window.visualViewport;
  const sampleLimit=32;
  let enabled=false,frameId=0,latest=[],frameAt=null,point=null;
  let overlay,panel,records=[];
  const outlines=new Map();
  const round=n=>Number.isFinite(n)?Math.round(n*100)/100:null;
  const now=()=>round(performance.now());
  const rect=r=>({left:round(r.left),top:round(r.top),width:round(r.width),height:round(r.height),
    right:round(r.left+r.width),bottom:round(r.top+r.height)});
  const measure=n=>rect(n.getBoundingClientRect());
  function node(n){
    const s=getComputedStyle(n);
    return {tag:n.localName,id:n.id||undefined,class:n.getAttribute('class')||undefined,go:n.dataset.go,
      pointerEvents:s.pointerEvents,zIndex:s.zIndex,position:s.position,visibility:s.visibility,
      opacity:s.opacity,transform:s.transform,inert:Boolean(n.inert)};
  }
  const ancestors=n=>{
    const result=[];
    for(;n instanceof Element;n=n.parentElement)result.push(node(n));
    return result;
  };
  function snapshot(type,p,event){
    const home=document.getElementById('page-home'),canvas=document.getElementById('surfaceCanvas');
    const info={type,at:now(),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
      visual:vv&&{width:vv.width,height:vv.height,scale:vv.scale,offsetLeft:vv.offsetLeft,offsetTop:vv.offsetTop,
        pageLeft:vv.pageLeft,pageTop:vv.pageTop},scrollX,scrollY,
      pagePadding:[getComputedStyle(home).paddingTop,getComputedStyle(home).paddingBottom]},
      active:document.querySelector('.page.active')?.id,homeScroll:[home.scrollLeft,home.scrollTop],renderer:document.documentElement.dataset.optics,
      canvas:canvas&&{bounds:measure(canvas),pixelSize:[canvas.width,canvas.height],hidden:canvas.hidden},submittedAt:frameAt,
      buttons:[...document.querySelectorAll(selector)].map(n=>({name:n.dataset.go,bounds:measure(n),
        press:n.hasAttribute('data-press-active'),pressScale:n.style.getPropertyValue('--press-scale'),
        style:node(n),content:n.firstElementChild?measure(n.firstElementChild):null})),optical:latest};
    if(p){
      info.point=p;
      const [x,y]=p;
      info.stack=document.elementsFromPoint(x,y).slice(0,14).map(node);
      info.hitPath=ancestors(document.elementFromPoint(x,y));
    }
    if(event)info.event={trusted:event.isTrusted,cancelable:event.cancelable,defaultPrevented:event.defaultPrevented,
      targetPath:ancestors(event.target),composedPath:event.composedPath().filter(n=>n instanceof Element).map(node)};
    return info;
  }
  function record(type,p,event){
    records.push(snapshot(type,p,event));
    if(records.length>sampleLimit)records.shift();
  }
  function paint(){
    frameId=0;if(!enabled)return;
    const origin=overlay.getBoundingClientRect(),items=[];
    const home=document.getElementById('page-home');
    if(home.classList.contains('active')||home.hasAttribute('data-navigation-layer')){
      for(const n of document.querySelectorAll(selector))items.push(['dom',n.dataset.go,measure(n)]);
      if(document.documentElement.dataset.optics==='gl'){
        for(const surface of latest)items.push(['optical',surface.name,surface.rect]);
      }
    }
    const seen=new Set();
    for(const [kind,name,r] of items){
      if(!r.width||!r.height)continue;
      const key=kind+':'+name;
      seen.add(key);
      let box=outlines.get(key);
      if(!box){
        box=document.createElement('div');box.className=kind;
        const caption=document.createElement('span');caption.textContent=kind==='dom'?name:'GL '+name;
        box.append(caption);overlay.append(box);outlines.set(key,box);
      }
      box.style.left=(r.left-origin.left)+'px';box.style.top=(r.top-origin.top)+'px';
      box.style.width=r.width+'px';box.style.height=r.height+'px';
    }
    if(point){
      seen.add('point');
      let dot=outlines.get('point');
      if(!dot){
        dot=document.createElement('div');dot.className='point';overlay.append(dot);outlines.set('point',dot);
      }
      dot.style.left=(point[0]-origin.left)+'px';dot.style.top=(point[1]-origin.top)+'px';
      const label=point.join(', ');
      if(dot.textContent!==label)dot.textContent=label;
    }
    for(const [key,item] of outlines)if(!seen.has(key)){item.remove();outlines.delete(key)}

  }
  function wake(){if(enabled&&!frameId)frameId=requestAnimationFrame(paint)}
  function opticalFrame(submitted){
    frameAt=now();
    const next=submitted.map(s=>({name:s.name,base:rect(s.base),rect:rect(s.rect),
      clipRight:round(s.clipRight),transition:s.transition}));
    const changed=JSON.stringify(latest)!==JSON.stringify(next);
    latest=next;
    if(changed)wake();
  }
  function input(event){
    if(!enabled||event.target.closest?.('#home-hit-controls'))return;
    const home=document.getElementById('page-home');
    if(!home.classList.contains('active')&&!home.hasAttribute('data-navigation-layer')&&
       !event.target.closest?.('[data-go="home"][aria-label="返回"]'))return;
    const t=event.changedTouches?.[0]??event;
    if(Number.isFinite(t.clientX)&&Number.isFinite(t.clientY))point=[round(t.clientX),round(t.clientY)];
    record(event.type,point,event);
    wake();
  }
  document.addEventListener('DOMContentLoaded',()=>{
    overlay=document.createElement('div');overlay.id='home-hit-outline';overlay.hidden=true;overlay.setAttribute('aria-hidden','true');
    panel=document.createElement('div');panel.id='home-hit-controls';
    panel.innerHTML='<button type="button" data-toggle aria-pressed="false">显示命中轮廓</button><div hidden data-actions><button type="button" data-points>采样原坐标</button><button type="button" data-copy>复制命中报告</button><span role="status"></span><textarea hidden readonly aria-label="命中报告"></textarea></div>';
    const css=document.createElement('style');
    css.textContent='#home-hit-outline{position:fixed;inset:0;overflow:hidden;z-index:105;pointer-events:none;font:11px ui-monospace,monospace}#home-hit-outline *{pointer-events:none}#home-hit-outline .dom,#home-hit-outline .optical{position:absolute;box-sizing:border-box;outline:1px solid #00d885}#home-hit-outline .dom span,#home-hit-outline .optical span{position:absolute;left:1px;top:1px;padding:0 3px;color:#fff;background:#12573f}#home-hit-outline .optical{outline:1px dashed #ffb300;outline-offset:-2px}#home-hit-outline .optical span{left:auto;right:1px;background:#754900}#home-hit-outline .point{position:absolute;margin:-4px;color:#fff;text-indent:11px;white-space:nowrap;text-shadow:0 1px 3px #000;width:8px;height:8px;border-radius:50%;background:#ff3a70}#home-hit-controls{position:fixed;z-index:106;right:8px;top:max(6px,env(safe-area-inset-top));color:#fff;font:12px system-ui;text-align:right}#home-hit-controls button{background:#253443;color:#fff;border:1px solid #8999ac;border-radius:7px;padding:6px;margin-left:4px}#home-hit-controls textarea{display:block;width:min(320px,90vw);height:140px}#home-hit-controls [hidden],#home-hit-outline[hidden]{display:none!important}';
    document.head.append(css);document.body.append(overlay,panel);
    const actions=panel.querySelector('[data-actions]'),status=panel.querySelector('[role=status]');
    panel.querySelector('[data-toggle]').onclick=e=>{
      enabled=!enabled;
      overlay.hidden=actions.hidden=!enabled;
      e.currentTarget.textContent=enabled?'关闭命中轮廓':'显示命中轮廓';
      e.currentTarget.setAttribute('aria-pressed',String(enabled));
      if(enabled){
        window.homeHitCapture=opticalFrame;
        document.dispatchEvent(new Event('press-optics'));
        wake();status.textContent='绿框 DOM · 金框 GL · 粉点触摸';
      }else{
        delete window.homeHitCapture;cancelAnimationFrame(frameId);frameId=0;latest=[];frameAt=null;point=null;
      }
    };
    panel.querySelector('[data-points]').onclick=()=>{
      record('reported-failure-point',[283,307]);record('reported-success-point',[303,370]);point=[283,307];wake();
      status.textContent='已采样两个坐标';
    };
    panel.querySelector('[data-copy]').onclick=async()=>{
      const data=JSON.stringify({runtime:document.querySelector('meta[name=comparison-runtime]')?.content,
        revision:document.querySelector('meta[name=preview-revision]')?.content,agent:navigator.userAgent,
        path:location.pathname,query:location.search,database:window.homeHitIDB.report(),load:performance.getEntriesByType('navigation')[0]?.type,
        worker:navigator.serviceWorker?.controller?new URL(navigator.serviceWorker.controller.scriptURL).pathname:null,
        resources:performance.getEntriesByType('resource').filter(entry=>/\/(mock\.js|app-hit\.js|style\.css|home-optics-hit\.js|pleats\.jpg)$/.test(entry.name))
          .map(entry=>({path:new URL(entry.name).pathname,start:round(entry.startTime),duration:round(entry.duration),
            transferSize:entry.transferSize,deliveryType:entry.deliveryType})),records},null,2);
      try{await navigator.clipboard.writeText(data);status.textContent='已复制';return}catch{}
      const field=panel.querySelector('textarea');field.hidden=false;field.value=data;field.focus();field.select();
      status.textContent='请复制选中的报告';
    };
    for(const type of ['touchstart','pointerdown','touchend','pointerup','touchcancel','click']){
      document.addEventListener(type,input,{capture:true,passive:true});
    }
    window.addEventListener('scroll',wake,{capture:true,passive:true});
    for(const type of ['resize','scroll'])vv?.addEventListener(type,wake,{passive:true});
    HOOKS.page.push(()=>{if(enabled){record('route');wake()}});
  },{once:true});
})();
