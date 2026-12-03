// The button remains the hit target. Only its content and sampled glass deform.
const PressFeedback=(()=>{
  const profiles=[
    ['#page-home .home-links button',.026,.16],
    ['.days-entry,#moreGrid button.card.glass',.032,.14],
    ['.page:not(#page-chat) .head button.iconbtn[aria-label="返回"]',.042,.09],
    ['.page:not(#page-chat) .head button.iconbtn',.042,0],
    ['button[data-press-plain],#sheet[data-overlay-motion] .managed-sheet button,#managedConfirm .mbtns button',.019,0]
  ];
  let current=null;
  const visual=Motion.visualFrame(now=>{
    advance(now,false);
    return animating(false);
  },()=>Boolean(current&&!current.optical));
  const opticalFrame=()=>document.dispatchEvent(new Event('press-optics'));
  function wake(s){if(s.optical)opticalFrame();else visual.wake()}
  function clear(redraw=true){
    if(!current)return;
    const s=current;current=null;
    visual.stop();
    s.node.removeAttribute('data-press-active');
    s.node.style.removeProperty('--press-scale');
    s.node.style.removeProperty('--press-opacity');
    if(redraw&&s.optical)opticalFrame();
  }
  function paint(s,value){
    if(s.value===value)return;
    s.value=value;
    s.node.style.setProperty('--press-scale',String(Motion.reduced.matches?1:1-s.amount*value));
    s.node.style.setProperty('--press-opacity',String(1-Math.max(0,value)*.11));
  }
  function animate(s,to){
    if(Motion.reduced.matches){
      if(to)paint(s,to);else clear();
      return;
    }
    s.motion={from:s.value,to,start:null};
    wake(s);
  }
  function advance(now,optical){
    const s=current;
    if(!s||s.optical!==optical)return;
    if(!s.node.isConnected){clear(false);return}
    const a=s.motion;if(!a)return;
    if(a.start===null)a.start=now;
    const t=Math.min(1,(now-a.start)/(a.to?Motion.timings.feedbackIn:Motion.timings.feedbackOut));
    if(t===1){
      s.motion=null;
      paint(s,a.to);
      // Keep the measured boxes available until the final optical frame has drawn.
      if(!a.to)queueMicrotask(()=>{if(current===s&&!s.motion&&!s.held)clear(false)});
      return;
    }
    const remaining=Math.pow(1-t,3);
    paint(s,a.to?1-(1-a.from)*remaining:a.from*(remaining-.13*Math.sin(Math.PI*t)*t*t));
  }
  function eligible(node){
    if(!node||node.disabled||node.getAttribute('aria-disabled')==='true'||node.closest('[inert]'))return null;
    return profiles.find(([selector])=>node.matches(selector));
  }
  function down(e){
    if(!e.isPrimary){clear();return}
    if(e.button!==0)return;
    const node=e.target.closest?.('button'),profile=eligible(node);
    if(!profile){clear();return}
    if(current&&current.node!==node)clear();
    if(!current){
      const [,amount,gain]=profile;
      current={node,amount,gain,optical:Boolean(gain&&!Motion.reduced.matches),value:0,cache:new WeakMap()};
    }
    const s=current;
    s.id=e.pointerId;s.x=e.clientX;s.y=e.clientY;s.hit=node.getBoundingClientRect();s.held=true;
    s.cache.set(node,s.hit);
    node.setAttribute('data-press-active','');
    animate(s,1);
  }
  function inside(s,e){
    const r=s.hit;
    return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  }
  document.addEventListener('pointerdown',down,{capture:true,passive:true});
  document.addEventListener('pointermove',e=>{
    const s=current;
    if(s?.held&&s.id===e.pointerId&&(!inside(s,e)||Math.hypot(e.clientX-s.x,e.clientY-s.y)>9))clear();
  },{capture:true,passive:true});
  document.addEventListener('pointerup',e=>{
    const s=current;
    if(!s?.held||s.id!==e.pointerId)return;
    if(!inside(s,e)||!s.node.isConnected||!eligible(s.node)){clear();return}
    s.held=false;
    if(e.pointerType==='touch')Motion.haptic('light');
    animate(s,0);
  },{capture:true,passive:true});
  document.addEventListener('pointercancel',e=>{if(current?.id===e.pointerId)clear()},{capture:true,passive:true});
  document.addEventListener('pointerout',e=>{
    if(e.pointerType==='mouse'&&current?.held&&current.node.contains(e.target)&&
      (!(e.relatedTarget instanceof Node)||!current.node.contains(e.relatedTarget)))clear();
  },{capture:true,passive:true});
  window.addEventListener('scroll',()=>{if(current)clear()},{capture:true,passive:true});
  window.addEventListener('resize',()=>clear());
  window.addEventListener('blur',()=>clear());
  window.addEventListener('pagehide',()=>clear(false));
  window.visualViewport?.addEventListener('resize',()=>clear());
  window.visualViewport?.addEventListener('scroll',()=>clear());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear(false)});
  Motion.reduced.addEventListener('change',()=>clear());
  HOOKS.page.push(()=>clear());

  function animating(optical){return current?.optical===optical&&Boolean(current.motion)}
  function fixedRect(node){
    const s=current;
    if(!s?.optical||!node)return null;
    if(!s.cache.has(node))s.cache.set(node,node.getBoundingClientRect());
    return s.cache.get(node);
  }
  function surfaceRect(node,r){
    const s=current;
    if(!s?.optical||s.node!==node||!s.value)return r;
    const scale=1-s.amount*s.value,width=r.width*scale,height=r.height*scale;
    const top=r.top+(r.height-height)/2;
    return {left:r.left+(r.width-width)/2,top,bottom:top+height,width,height};
  }
  function gain(node){return current?.optical&&current.node===node?1+current.gain*Math.max(0,current.value):1}
  return {advance,animating,surfaceRect,fixedRect,gain,optical:()=>Boolean(current?.optical),
    cancelWithin(root){if(current&&root.contains(current.node))clear()},
    invalidate(){
      if(current&&!current.node.isConnected)clear();
      if(current)current.cache=new WeakMap();
    }};
})();
