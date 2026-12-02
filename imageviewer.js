// A single fullscreen image. Callers supply the original URL and a live thumbnail resolver.
const ImageViewer=(()=>{
  const motion=Motion.visualGroup(),fitPose={x:0,y:0,zoom:1,shade:1};
  const zoomLimit=5,tapDelay=275;
  let current=null;
  const frame=Motion.visualFrame(()=>{if(current)paint(current);return false},()=>Boolean(current));
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const transform=({x,y,zoom})=>`translate3d(${x}px,${y}px,0) scale(${zoom})`;
  function paint(state){
    state.image.style.transform=transform(state.pose);
    state.backdrop.style.opacity=state.pose.shade;
  }
  function cancelAnimation(state){
    frame.stop();
    if(state.animation?.playState==='running'){
      const matrix=new DOMMatrixReadOnly(getComputedStyle(state.image).transform);
      state.pose={x:matrix.m41,y:matrix.m42,zoom:matrix.a,shade:Number(getComputedStyle(state.backdrop).opacity)};
    }
    motion.stop();
    paint(state);
  }
  function animate(state,pose,duration,easing='cubic-bezier(.2,.72,.25,1)'){
    frame.stop();
    const from=state.pose,options={duration,easing};
    state.pose=pose;
    paint(state);
    state.animation=motion.play(state.image,[{transform:transform(from)},{transform:transform(pose)}],options);
    const backdrop=motion.play(state.backdrop,[{opacity:from.shade},{opacity:pose.shade}],options);
    return state.animation||backdrop;
  }
  function viewport(state){
    const view=window.visualViewport;
    const x=view?.offsetLeft??0,y=view?.offsetTop??0,width=view?.width??innerWidth,height=view?.height??innerHeight;
    state.bounds={x,y,width,height,cx:x+width/2,cy:y+height/2};
    Object.assign(state.root.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
    const w=state.image.naturalWidth,h=state.image.naturalHeight;
    if(!w||!h)return;
    const scale=Math.min(width/w,height/h);
    state.width=w*scale;state.height=h*scale;
    Object.assign(state.image.style,{width:state.width+'px',height:state.height+'px',
      marginLeft:-state.width/2+'px',marginTop:-state.height/2+'px'});
  }
  function sourcePose(state){
    const source=state.source?.();
    if(!source?.isConnected||!state.width)return null;
    const r=source.getBoundingClientRect(),clip=state.clip?.()?.getBoundingClientRect();
    const {x,y,width,height,cx,cy}=state.bounds;
    if(!r.width||!r.height||r.left<Math.max(x,clip?.left??x)-1||r.right>Math.min(x+width,clip?.right??x+width)+1||
      r.top<Math.max(y,clip?.top??y)-1||r.bottom>Math.min(y+height,clip?.bottom??y+height)+1)return null;
    // Thumbnails may use cover. Interpolate a contained image from the same center.
    return {x:(r.left+r.right)/2-cx,y:(r.top+r.bottom)/2-cy,
      zoom:Math.min(r.width/state.width,r.height/state.height),shade:0};
  }
  function dispose(state,restore=true){
    if(current!==state)return;
    current=null;
    frame.stop();motion.stop();clearTimeout(state.tapTimer);
    state.events.abort();state.points.clear();
    state.image.removeAttribute('src');state.root.remove();
    if(restore&&state.previous?.isConnected&&document.activeElement===document.body)state.previous.focus({preventScroll:true});
  }
  function close(immediate=false){
    const state=current;
    if(!state)return;
    if(immediate){dispose(state,false);return}
    if(state.closing)return;
    state.closing=true;
    state.points.clear();state.gesture=null;clearTimeout(state.tapTimer);
    cancelAnimation(state);
    // Keep the previous tap-to-close and Escape behavior even when the thumbnail disappears.
    const ending=sourcePose(state);
    state.root.dataset.closing='';
    const animation=animate(state,ending||{...state.pose,shade:0},Motion.timings.imageClose);
    if(!ending)state.root.style.setProperty('--viewer-image-opacity','0');
    if(animation)animation.finished.then(()=>dispose(state),()=>{});
    else dispose(state);
  }
  function soften(n,max){
    const edge=clamp(n,-max,max);
    return edge+(n-edge)*.22;
  }
  function bounded(state,pose,rubber=false){
    const {width,height}=state.bounds,limit=rubber?soften:(n,max)=>clamp(n,-max,max);
    return {...pose,x:limit(pose.x,Math.max(0,(state.width*pose.zoom-width)/2)),
      y:limit(pose.y,Math.max(0,(state.height*pose.zoom-height)/2))};
  }
  function focusZoom(state,start,zoom,from,to){
    const ratio=zoom/start.zoom,{cx,cy}=state.bounds;
    return {zoom,shade:1,x:to.x-cx-(from.x-cx-start.x)*ratio,y:to.y-cy-(from.y-cy-start.y)*ratio};
  }
  const point=e=>({x:e.clientX,y:e.clientY});
  function pair(points){
    const [a,b]=points.values();
    return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function begin(state,now){
    const start={...state.pose};
    if(state.points.size===2){
      const {center,distance}=pair(state.points);
      state.gesture={kind:'pinch',start,center,distance};
    }else{
      const anchor=state.points.values().next().value;
      state.gesture={kind:start.zoom>1.01?'pan':'pending',start,anchor,last:anchor,time:now,started:now,vx:0,vy:0,
        moved:state.gesture?.kind==='pinch'};
    }
  }
  function down(state,e){
    if(e.button!==0||state.closing)return;
    if(state.button.contains(e.target)){e.preventDefault();return}
    // Leave edge touches to the shared app back gesture and the system.
    if(e.pointerType==='touch'&&!state.points.size&&
      (e.clientX-state.bounds.x<30||state.bounds.x+state.bounds.width-e.clientX<30))return;
    e.preventDefault();
    if(!state.width||state.points.size>=2)return;
    if(!state.points.size){
      clearTimeout(state.tapTimer);
      cancelAnimation(state);
      if(state.pose.zoom<1){state.pose={...fitPose};paint(state)}
    }else{
      clearTimeout(state.tapTimer);state.lastTap=null;
    }
    state.points.set(e.pointerId,point(e));
    state.root.setPointerCapture(e.pointerId);
    begin(state,e.timeStamp);
  }
  function move(state,e){
    if(!state.points.has(e.pointerId)||state.closing)return;
    const p=point(e),g=state.gesture;
    state.points.set(e.pointerId,p);
    if(g.kind==='pinch'){
      const {center,distance}=pair(state.points),zoom=clamp(g.start.zoom*distance/g.distance,1,zoomLimit);
      state.pose=bounded(state,focusZoom(state,g.start,zoom,g.center,center),true);
    }else{
      const dx=p.x-g.anchor.x,dy=p.y-g.anchor.y;
      if(Math.hypot(dx,dy)>8){
        g.moved=true;
        if(g.kind==='pending')g.kind=dy>Math.abs(dx)*1.1?'pull':'ignore';
        clearTimeout(state.tapTimer);state.lastTap=null;
      }
      if(g.kind==='pan'){
        const dt=Math.max(8,e.timeStamp-g.time);
        g.vx=(p.x-g.last.x)/dt;g.vy=(p.y-g.last.y)/dt;
        g.time=e.timeStamp;g.last=p;
        state.pose=bounded(state,{...g.start,x:g.start.x+dx,y:g.start.y+dy},true);
      }else if(g.kind==='pull'){
        const y=Math.max(0,dy);
        state.pose={x:dx*.30,y,zoom:1-Math.min(.23,y/state.bounds.height*.53),shade:1-Math.min(.68,y/state.bounds.height*1.6)};
      }
    }
    frame.wake();
  }
  function tap(state,p,now){
    const previous=state.lastTap;
    clearTimeout(state.tapTimer);
    if(previous&&now-previous.time<tapDelay&&Math.hypot(p.x-previous.x,p.y-previous.y)<32){
      state.lastTap=null;
      const zoom=state.pose.zoom>1.01?1:2.5;
      const target=zoom===1?fitPose:bounded(state,focusZoom(state,state.pose,zoom,p,p));
      animate(state,{...target},Motion.timings.imageSettle);
      return;
    }
    state.lastTap={...p,time:now};
    state.tapTimer=setTimeout(()=>close(),tapDelay);
  }
  function finish(state,e,canceled=false){
    if(!state.points.has(e.pointerId))return;
    const g=state.gesture;
    state.points.delete(e.pointerId);
    if(state.points.size&&!canceled){begin(state,e.timeStamp);return}
    state.points.clear();state.gesture=null;
    if(!canceled&&g.kind==='pull'&&state.pose.y>=Math.min(140,state.bounds.height*.23)){close();return}
    if(!canceled&&!g.moved&&e.timeStamp-g.started<400&&['pending','pan'].includes(g.kind)){tap(state,point(e),e.timeStamp);return}
    const inertia=!canceled&&g.kind==='pan'&&e.timeStamp-g.time<85;
    const target=state.pose.zoom<=1.01?{...fitPose}:bounded(state,{...state.pose,
      x:state.pose.x+(inertia?clamp(g.vx*115,-140,140):0),y:state.pose.y+(inertia?clamp(g.vy*115,-140,140):0)});
    animate(state,target,Motion.timings.imageSettle);
  }
  function open({src,source,clip,alt='图片'}){
    if(!src)return false;
    if(current)dispose(current,false);
    const root=document.createElement('div');
    root.className='native-image-viewer';root.id='nativeImageViewer';
    root.setAttribute('role','dialog');root.setAttribute('aria-label','图片查看器');
    root.innerHTML='<div class="iv-backdrop"></div><img draggable="false"><button type="button" aria-label="关闭图片"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button><span role="status"></span>';
    const image=root.querySelector('img'),button=root.querySelector('button'),status=root.querySelector('[role=status]');
    image.alt=alt;image.decoding='async';
    const state={root,image,button,source,clip,backdrop:root.firstElementChild,previous:document.activeElement,
      events:new AbortController(),points:new Map(),pose:{...fitPose,shade:source?0:1}};
    current=state;
    const on=(node,event,fn)=>node.addEventListener(event,fn,{signal:state.events.signal});
    on(root,'pointerdown',e=>down(state,e));
    on(root,'mousedown',e=>{if(document.activeElement===state.previous)e.preventDefault()});
    on(root,'pointermove',e=>move(state,e));
    on(root,'pointerup',e=>{if(state.button.contains(e.target)&&e.button===0)close();else finish(state,e)});
    on(root,'pointercancel',e=>finish(state,e,true));
    on(root,'lostpointercapture',e=>finish(state,e,true));
    on(root,'click',e=>{if(e.target===button||button.contains(e.target)||(!state.width&&e.target===root))close()});
    on(root,'contextmenu',e=>{
      if(e.target!==image||state.gesture?.moved||state.gesture?.kind==='pinch'){e.preventDefault();return}
      if(state.gesture)state.gesture.moved=true;
      clearTimeout(state.tapTimer);state.lastTap=null;
    });
    on(window,'pagehide',()=>dispose(state,false));
    on(document,'visibilitychange',()=>{if(document.hidden)dispose(state,false)});
    on(Motion.reduced,'change',()=>{if(state.closing)dispose(state);else{cancelAnimation(state);resize()}});
    const resize=()=>{
      if(state.closing){dispose(state);return}
      clearTimeout(state.tapTimer);state.lastTap=null;state.points.clear();state.gesture=null;
      cancelAnimation(state);viewport(state);
      state.pose=state.width?bounded(state,{...state.pose,zoom:Math.max(1,state.pose.zoom),shade:1}):{...fitPose};
      paint(state);
    };
    if(window.visualViewport){
      on(window.visualViewport,'resize',resize);on(window.visualViewport,'scroll',resize);
    }
    on(window,'resize',resize);
    let loaded=false;
    const load=()=>{
      if(loaded||state.closing||!image.naturalWidth)return;
      loaded=true;viewport(state);
      const start=sourcePose(state);
      if(start&&!Motion.reduced.matches){state.pose=start;animate(state,{...fitPose},Motion.timings.imageOpen)}
      else{state.pose={...fitPose};paint(state)}
    };
    on(image,'load',load);
    on(image,'error',()=>{image.hidden=true;status.textContent='暂时无法打开这张图片';state.pose={...fitPose};paint(state)});
    document.body.append(root);viewport(state);paint(state);
    if(!state.previous?.matches('textarea,input,[contenteditable=true]'))button.focus({preventScroll:true});
    image.src=src;
    if(image.complete)load();
    return true;
  }
  HOOKS.page.push(()=>close(true));
  return {open,close};
})();
