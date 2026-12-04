// One foreground route and one visual-only companion, both using their original DOM.
const NavigationTransition=(()=>{
  const parallax=.18;
  const app=document.getElementById('app');
  // Safari can take the physical edge before the document receives a cancelable move.
  const systemEdge=20,appEdge=44;
  const historyKey='__365BackBridge';
  let state=null,edge=null,ownedReturnUntil=0;
  let historyArmed=history.state?.[historyKey]==='current';
  const page=name=>document.getElementById('page-'+name);
  const scrollNode=node=>node.id==='page-chat'?document.getElementById('msgs'):node;
  const signal=()=>document.dispatchEvent(new Event('navigation-optics'));
  const clamp=n=>Math.max(0,Math.min(1,n));
  // Invert the original cubic-bezier(.22,.7,.25,1) on the shared scene clock.
  function easing(t){
    if(t===0||t===1)return t;
    let lo=0,hi=1;
    for(let i=0;i<12;i++){
      const u=(lo+hi)/2,v=1-u;
      if(3*v*v*u*.22+3*v*u*u*.25+u*u*u<t)lo=u;else hi=u;
    }
    const u=(lo+hi)/2,v=1-u;
    return 3*v*v*u*.7+3*v*u*u+u*u*u;
  }
  function positions(s,p){
    return {front:s.width*p,rear:-s.width*(1-p)*parallax,inset:s.width*(1-p)*(1-parallax)};
  }
  function paint(s,p){
    if(s.painted===p)return;
    s.painted=p;
    const {front,rear,inset}=positions(s,p);
    s.front.style.setProperty('--nav-page-x',front+'px');
    s.rear.style.setProperty('--nav-page-x',rear+'px');
    s.rear.style.setProperty('--nav-page-inset',inset+'px');
  }
  function advance(now){
    const s=state;if(!s)return;
    const animation=s.animation;
    if(animation){
      if(animation.start===null)animation.start=now;
      const elapsed=clamp((now-animation.start)/animation.duration);
      s.progress=elapsed===1?animation.to:animation.from+(animation.to-animation.from)*easing(elapsed);
      if(elapsed===1){reset(false);return animation.forward}
    }else if(s.pending!==null){
      s.progress=s.pending;s.pending=null;
    }
    paint(s,s.progress);
  }
  function releasePage(node){
    node.removeAttribute('data-navigation-layer');
    node.style.removeProperty('--nav-page-x');
    node.style.removeProperty('--nav-page-inset');
    if(node.hasAttribute('data-navigation-inert')){
      node.inert=false;
      node.removeAttribute('data-navigation-inert');
    }
  }
  function reset(request=true){
    if(!state)return;
    const s=state;state=null;
    releasePage(s.front);releasePage(s.rear);
    if(request)signal();
  }
  function protect(s){
    for(const node of [s.front,s.rear]){
      if(!node.classList.contains('active')&&!node.inert){
        node.inert=true;node.setAttribute('data-navigation-inert','');
      }else if(node.classList.contains('active')&&node.hasAttribute('data-navigation-inert')){
        node.inert=false;node.removeAttribute('data-navigation-inert');
      }
    }
  }
  function prepare(front,rear,start){
    if(!front||!rear||front===rear||front.id==='page-secret'||rear.id==='page-secret'||document.hidden||Motion.reduced.matches){reset();return null}
    if(state?.front===front&&state.rear===rear){
      state.animation=null;state.pending=null;
      paint(state,state.progress);
    }else{
      reset();
      const rect=app.getBoundingClientRect();
      if(!rect.width)return null;
      state={front,rear,width:rect.width,left:rect.left,progress:start,pending:null,geometry:new WeakMap(),entries:new WeakMap(),fixed:new WeakMap()};
      front.dataset.navigationLayer='front';
      rear.dataset.navigationLayer='rear';
      protect(state);
      paint(state,start);
    }
    return state;
  }
  function settle(s,to,forward=false){
    if(state!==s)return;
    const from=s.progress,distance=Math.abs(to-from);
    s.pending=null;
    if(distance<.001){reset();return}
    s.animation={from,to,forward,start:null,duration:Math.round(Motion.timings.page*(.42+.58*distance))};
    signal();
  }
  function route(from,to,direction){
    ownedReturnUntil=0;
    stopEdge();
    if(!direction){reset();return null}
    const front=page(direction==='back'?from:to),rear=page(direction==='back'?to:from);
    return prepare(front,rear,direction==='back'?0:1);
  }
  function committed(s,direction){
    if(!s||state!==s)return;
    protect(s);
    invalidate(s);
    settle(s,direction==='back'?1:0,direction==='forward');
  }
  function invalidate(s){
    s.geometry=new WeakMap();s.entries=new WeakMap();
  }
  function fixedRect(node){
    if(!state||!node)return null;
    if(!state.fixed.has(node))state.fixed.set(node,node.getBoundingClientRect());
    return state.fixed.get(node);
  }
  function geometry(){
    const s=state;if(!s)return null;
    const {front,rear}=positions(s,s.progress);
    return {pages:[s.rear,s.front],entries(owner,selector){
      if(!s.entries.has(owner))s.entries.set(owner,owner.querySelectorAll(selector));
      return s.entries.get(owner);
    },rect(node,owner){
      const x=owner===s.front?front:rear;
      let r=s.geometry.get(node);
      if(!r){
        const measured=node.getBoundingClientRect();
        r={left:measured.left-x,top:measured.top,width:measured.width,height:measured.height,bottom:measured.bottom};
        s.geometry.set(node,r);
      }
      return {...r,left:r.left+x};
    },clipRight:owner=>owner===s.rear?s.left+front:undefined};
  }
  function back(){
    if(Motion.dismissOverlay())return true;
    const active=document.querySelector('.page.active');
    if(!active)return false;
    const button=backButton(active);
    if(button){button.click();return true}
    const parent=tabRoutes.get(activeTab).at(-2);
    if(!parent)return false;
    go(parent,'back');return true;
  }
  const backButton=active=>[...active.querySelectorAll('[aria-label="返回"]')].find(node=>node.offsetParent);
  function stopEdge(){
    edge=null;
    document.removeEventListener('touchmove',move);
  }
  function cancelEdge(){
    const owned=edge?.scene;
    stopEdge();
    if(owned===state&&owned)settle(owned,0);
  }
  function standalone(){
    return navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
  }
  function setHistory(method,position){
    try{
      history[method]({...history.state,[historyKey]:position},'');
      return true;
    }catch{return false}
  }
  function armHistory(e){
    if(historyArmed||!e.isTrusted||e.defaultPrevented)return;
    // WebKit may skip entries created before the user interacts with the document.
    if(history.state?.[historyKey]==='back'||setHistory('replaceState','back')){
      historyArmed=setHistory('pushState','current');
    }
  }
  // app.js registers delegated route clicks first. A trusted click has already
  // been dispatched and its route committed before changing session history.
  document.addEventListener('click',armHistory);
  window.addEventListener('popstate',event=>{
    historyArmed=event.state?.[historyKey]==='current';
    if(event.state?.[historyKey]!=='back')return;
    const alreadyHandled=performance.now()<ownedReturnUntil;
    ownedReturnUntil=0;
    cancelEdge();
    if(!alreadyHandled)back();
    historyArmed=setHistory('pushState','current');
  });
  function horizontalOwner(target,active){
    for(let node=target;node&&node!==active&&node!==app;node=node.parentElement){
      if(node.matches('input,textarea,select,[contenteditable=true],.mm-tabs'))return true;
      if(node.clientWidth&&node.scrollWidth>node.clientWidth+1&&/^(auto|scroll)$/.test(getComputedStyle(node).overflowX))return true;
    }
    return false;
  }
  function touchStart(e){
    ownedReturnUntil=0;
    if(edge){cancelEdge();return}
    if(e.touches.length!==1||!(e.target instanceof Element))return;
    const t=e.touches[0];
    const left=(window.visualViewport?.offsetLeft??0),x=t.clientX-left;
    // Keep the browser's physical edge, with an inset application path in every host.
    if(x>=appEdge||x<(standalone()?0:systemEdge)||!Motion.ownsEdge(e.target))return;
    const active=document.querySelector('.page.active');
    if(!active)return;
    const parent=tabRoutes.get(activeTab).at(-2),button=backButton(active);
    const overlay=Motion.hasOverlay();
    if(x>=30&&e.target.closest('#nativeImageViewer'))return;
    if(!parent&&!overlay&&!button)return;
    edge={id:t.identifier,x:t.clientX,y:t.clientY,started:e.timeStamp,active,target:e.target,
      parent:button&&(!button.dataset.go||button.onclick)?null:parent,overlay,locked:false};
    document.addEventListener('touchmove',move,{passive:false});
  }
  function move(e){
    if(!edge)return;
    const t=e.touches[0];
    if(e.touches.length!==1||t.identifier!==edge.id||!edge.active.classList.contains('active')){cancelEdge();return}
    const dx=t.clientX-edge.x,dy=Math.abs(t.clientY-edge.y);
    if(!edge.locked){
      if(Math.hypot(dx,dy)<10)return;
      if(dx<=dy*1.6||!e.cancelable||e.defaultPrevented||horizontalOwner(edge.target,edge.active)){cancelEdge();return}
      edge.locked=true;
      if(!edge.overlay&&edge.parent){
        const rear=page(edge.parent);
        edge.scene=prepare(edge.active,rear,0);
        if(edge.scene)scrollNode(rear).scrollTop=routeScroll.get(edge.parent)??0;
      }
      edge.origin=edge.scene?.progress??0;
      edge.width=edge.scene?.width??innerWidth;
    }
    if(!e.cancelable||e.defaultPrevented){cancelEdge();return}
    e.preventDefault();
    if(edge.scene){
      const p=clamp(edge.origin+dx/edge.width);
      if(p!==(edge.scene.pending??edge.scene.progress)){edge.scene.pending=p;signal()}
    }
  }
  function end(e){
    if(!edge)return;
    const t=[...e.changedTouches].find(touch=>touch.identifier===edge.id);
    if(!t)return;
    const current=edge;
    const distance=t.clientX-current.x;
    const fast=e.timeStamp-current.started<220&&distance>=64;
    if(e.defaultPrevented||!current.locked||(!fast&&distance<Math.min(112,current.width*.30))){
      cancelEdge();return;
    }
    stopEdge();
    if(e.cancelable)e.preventDefault();
    if(Motion.hasOverlay()&&!current.overlay){
      if(current.scene)settle(current.scene,0);
      return;
    }
    const handled=current.overlay?Motion.dismissOverlay():back();
    if(handled)ownedReturnUntil=performance.now()+450;
    else if(current.scene)settle(current.scene,0);
  }
  document.addEventListener('touchstart',touchStart,{passive:true});
  document.addEventListener('touchend',end,{passive:false});
  document.addEventListener('touchcancel',cancelEdge,{passive:true});
  function interrupt(){stopEdge();reset()}
  window.addEventListener('scroll',event=>{
    if(state&&(event.target instanceof Node&&(state.front.contains(event.target)||state.rear.contains(event.target)))){
      invalidate(state);signal();
    }
  },{capture:true,passive:true});
  window.addEventListener('resize',interrupt);
  window.visualViewport?.addEventListener('resize',interrupt);
  window.visualViewport?.addEventListener('scroll',interrupt);
  window.addEventListener('pagehide',interrupt);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()});
  Motion.reduced.addEventListener('change',interrupt);
  return {route,back,activate:s=>{if(s&&s===state)protect(s)},committed,geometry,fixedRect,advance,invalidate:()=>{if(state)invalidate(state)},active:()=>Boolean(state),animating:()=>Boolean(state?.animation)};
})();
