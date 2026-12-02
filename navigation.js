// One foreground route and one visual-only companion, both using their original DOM.
const NavigationTransition=(()=>{
  const motion=Motion.visualGroup(),parallax=.18;
  const app=document.getElementById('app');
  let state=null,edge=null;
  const page=name=>document.getElementById('page-'+name);
  const scrollNode=node=>node.id==='page-chat'?document.getElementById('msgs'):node;
  const signal=()=>document.dispatchEvent(new Event('navigation-optics'));
  const clamp=n=>Math.max(0,Math.min(1,n));
  const animationOptions={easing:'cubic-bezier(.22,.7,.25,1)'};
  const frame=Motion.visualFrame(()=>{
    if(state){paint(state,state.progress);signal()}
    return false;
  },()=>Boolean(state));
  function positions(s,p){
    return {front:s.width*p,rear:-s.width*(1-p)*parallax,inset:s.width*(1-p)*(1-parallax)};
  }
  function paint(s,p){
    const {front,rear,inset}=positions(s,p);
    s.front.style.setProperty('--nav-page-x',front+'px');
    s.rear.style.setProperty('--nav-page-x',rear+'px');
    s.rear.style.setProperty('--nav-page-inset',inset+'px');
  }
  function progress(s){
    const t=s.animation?.effect.getComputedTiming().progress;
    return t==null?(s.animation?.pending?s.from:s.progress):s.from+(s.to-s.from)*t;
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
  function reset(){
    frame.stop();motion.stop();
    if(!state)return;
    const s=state;state=null;
    releasePage(s.front);releasePage(s.rear);
    signal();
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
      state.progress=progress(state);
      frame.stop();motion.stop();state.animation=null;
      paint(state,state.progress);
    }else{
      reset();
      const rect=app.getBoundingClientRect();
      if(!rect.width)return null;
      state={front,rear,width:rect.width,left:rect.left,progress:start,geometry:new WeakMap(),offsets:new WeakMap(),entries:new WeakMap(),fixed:new WeakMap()};
      front.dataset.navigationLayer='front';
      rear.dataset.navigationLayer='rear';
      protect(state);
      paint(state,start);
    }
    return state;
  }
  function settle(s,to){
    if(state!==s)return;
    const from=progress(s),a=positions(s,from),b=positions(s,to);
    s.from=from;s.to=to;s.progress=to;
    paint(s,to);
    const distance=Math.abs(to-from);
    if(distance<.001){reset();return}
    const options={...animationOptions,duration:Math.round(Motion.timings.page*(.42+.58*distance))};
    s.animation=motion.play(s.front,[{transform:translate(a.front)},{transform:translate(b.front)}],options);
    motion.play(s.rear,[{transform:translate(a.rear),clipPath:clip(a.inset)},
      {transform:translate(b.rear),clipPath:clip(b.inset)}],options);
    if(!s.animation){reset();return}
    const animation=s.animation;
    animation.finished.then(()=>{if(state===s&&s.animation===animation)reset()},()=>{});
    signal();
  }
  const translate=x=>'translate3d('+x+'px,0,0)';
  const clip=x=>'inset(0 '+x+'px 0 0)';
  function route(from,to,direction){
    stopEdge();
    if(!direction){reset();return null}
    const front=page(direction==='back'?from:to),rear=page(direction==='back'?to:from);
    return prepare(front,rear,direction==='back'?0:1);
  }
  function committed(s,direction){
    if(!s||state!==s)return;
    protect(s);
    invalidate(s);
    settle(s,direction==='back'?1:0);
  }
  function invalidate(s){
    s.geometry=new WeakMap();s.offsets=new WeakMap();s.entries=new WeakMap();
  }
  function fixedRect(node){
    if(!state||!node)return null;
    if(!state.fixed.has(node))state.fixed.set(node,node.getBoundingClientRect());
    return state.fixed.get(node);
  }
  function geometry(){
    const s=state;if(!s)return null;
    const {front,rear}=positions(s,progress(s));
    return {pages:[s.rear,s.front],entries(owner,selector){
      if(!s.entries.has(owner))s.entries.set(owner,owner.querySelectorAll(selector));
      return s.entries.get(owner);
    },rect(node,owner){
      const x=owner===s.front?front:rear;
      let r=s.geometry.get(node);
      if(!r){
        if(!s.offsets.has(owner)){
          const css=getComputedStyle(owner).transform;
          s.offsets.set(owner,css==='none'?0:new DOMMatrixReadOnly(css).m41);
        }
        const measured=node.getBoundingClientRect();
        r={left:measured.left-s.offsets.get(owner),top:measured.top,width:measured.width,height:measured.height,bottom:measured.bottom};
        s.geometry.set(node,r);
      }
      return {...r,left:r.left+x};
    },clipRight:owner=>owner===s.rear?s.left+front:undefined};
  }
  function back(){
    if(Motion.dismissOverlay())return true;
    const active=document.querySelector('.page.active');
    if(!active||active.id==='page-secret')return false;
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
  function touchStart(e){
    if(edge){cancelEdge();return}
    if(!standalone()||e.touches.length!==1||!Motion.ownsEdge(e.target))return;
    const t=e.touches[0],active=document.querySelector('.page.active');
    if(t.clientX>=28||!active||active.id==='page-secret')return;
    const parent=tabRoutes.get(activeTab).at(-2),button=backButton(active);
    const overlay=Motion.hasOverlay();
    if(!parent&&!overlay&&!button)return;
    edge={id:t.identifier,x:t.clientX,y:t.clientY,active,parent:button&&(!button.dataset.go||button.onclick)?null:parent,overlay,locked:false};
    document.addEventListener('touchmove',move,{passive:false});
  }
  function move(e){
    if(!edge)return;
    const t=e.touches[0];
    if(e.touches.length!==1||t.identifier!==edge.id||!edge.active.classList.contains('active')){cancelEdge();return}
    const dx=t.clientX-edge.x,dy=Math.abs(t.clientY-edge.y);
    if(!edge.locked){
      if(Math.hypot(dx,dy)<10)return;
      if(dx<=dy*1.6||!e.cancelable){cancelEdge();return}
      edge.locked=true;
      if(!edge.overlay&&edge.parent){
        const rear=page(edge.parent);
        edge.scene=prepare(edge.active,rear,0);
        if(edge.scene)scrollNode(rear).scrollTop=routeScroll.get(edge.parent)??0;
      }
      edge.origin=edge.scene?.progress??0;
      edge.width=edge.scene?.width??innerWidth;
    }
    if(e.cancelable)e.preventDefault();
    if(edge.scene){
      edge.scene.progress=clamp(edge.origin+dx/edge.width);
      frame.wake();
    }
  }
  function end(e){
    if(!edge)return;
    const t=[...e.changedTouches].find(touch=>touch.identifier===edge.id);
    if(!t)return;
    const current=edge;
    if(e.defaultPrevented||!current.locked||t.clientX-current.x<Math.min(112,current.width*.30)){
      cancelEdge();return;
    }
    stopEdge();
    if(e.cancelable)e.preventDefault();
    if(Motion.hasOverlay()&&!current.overlay){
      if(current.scene)settle(current.scene,0);
      return;
    }
    if(!back()&&current.scene)settle(current.scene,0);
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
  return {route,back,activate:s=>{if(s&&s===state)protect(s)},committed,geometry,fixedRect,animating:()=>state?.animation?.playState==='running'};
})();
