// Shared lifecycle for the action sheet and the centered destructive confirmation.
const OverlayUI=(()=>{
  const running=new Map(),sheetRoot=document.getElementById('sheet');
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const opening=t=>1-Math.pow(1-t,3);
  const sendFrame=()=>document.dispatchEvent(new Event('overlay-optics'));
  function paint(s,y){
    if(s.y===y)return;
    s.y=y;
    const strength=1-clamp(y/s.limit,0,1);
    s.panel.style.transform='translate3d(0,'+y+'px,0)';
    s.root.style.setProperty('--managed-shade',String(.22*strength));
    if(s.kind==='confirm')s.panel.style.opacity=strength;
  }
  function finish(s,restore=true){
    if(running.get(s.root)!==s)return;
    PressFeedback.cancelWithin(s.root);
    running.delete(s.root);s.events.abort();s.settle?.(false);
    s.root.classList.remove('show');
    s.root.removeAttribute('data-overlay-motion');
    s.root.style.removeProperty('--managed-shade');
    if(s.kind==='sheet'){
      s.root.replaceChildren();
      for(const attr of ['role','aria-label','aria-modal'])s.root.removeAttribute(attr);
    }else s.root.remove();
    if(restore&&s.previous?.isConnected&&document.activeElement===document.body&&
      !active())s.previous.focus({preventScroll:true});
  }
  function animate(s,to,duration){
    s.pending=null;
    if(Motion.reduced.matches||document.hidden||Math.abs(s.y-to)<.5){
      paint(s,to);
      if(s.closing)finish(s);
      sendFrame();return;
    }
    s.animation={from:s.y,to,duration,start:null};
    sendFrame();
  }
  function advance(now){
    for(const s of running.values()){
      if(s.pending!==null){paint(s,s.pending);s.pending=null}
      const a=s.animation;
      if(!a)continue;
      if(a.start===null)a.start=now;
      const t=clamp((now-a.start)/a.duration,0,1);
      const eased=s.closing?t*t:opening(t);
      paint(s,a.from+(a.to-a.from)*eased);
      if(t===1){
        s.animation=null;
        if(s.closing)finish(s);
      }
    }
  }
  function close(s,accepted=false){
    if(!s||s.closing)return;
    PressFeedback.cancelWithin(s.root);
    s.closing=true;s.touch=null;s.panel.inert=true;
    s.root.classList.remove('show');
    s.settle?.(accepted);s.settle=null;
    animate(s,s.limit,Motion.timings.overlayExit);
  }
  function dimensions(s){
    s.limit=s.kind==='sheet'?s.panel.offsetHeight+
      parseFloat(getComputedStyle(s.root).paddingBottom)+10:12;
    s.cache=new WeakMap();
    s.bounds=s.root.getBoundingClientRect();
  }
  function mount(root,panel,kind,previous,from){
    const s={root,panel,kind,previous,events:new AbortController(),cache:new WeakMap(),y:null,pending:null,limit:1};
    running.set(root,s);
    root.dataset.managedOverlay=kind;root.setAttribute('data-overlay-motion','');
    root.classList.add('show');
    dimensions(s);
    paint(s,Motion.reduced.matches?0:Math.min(s.limit,from??s.limit));
    const keepFocus=e=>{if(document.activeElement===previous&&previous?.matches('textarea,input,[contenteditable=true]'))e.preventDefault()};
    on(s,root,'mousedown',keepFocus);
    animate(s,0,Motion.timings.overlay);
    return s;
  }
  function on(s,node,event,handler,opts={}){
    node.addEventListener(event,handler,{...opts,signal:s.events.signal});
  }
  function installDrag(s,scroller){
    on(s,s.panel,'touchstart',e=>{
      if(s.closing||e.touches.length!==1){cancelDrag(s);return}
      const t=e.touches[0];
      s.touch={id:t.identifier,x:t.clientX,y:t.clientY,inScroll:scroller.contains(e.target),owned:false};
    },{passive:true});
    on(s,s.panel,'touchmove',e=>{
      const g=s.touch,t=e.touches[0];
      if(!g)return;
      if(e.touches.length!==1||t.identifier!==g.id){cancelDrag(s);return}
      const dy=t.clientY-g.y,dx=t.clientX-g.x;
      if(!g.owned){
        if(g.inScroll&&scroller.scrollTop>0){g.y=t.clientY;g.x=t.clientX;return}
        if(Math.hypot(dx,dy)<8)return;
        if(dy<=Math.abs(dx)*1.25||!e.cancelable){s.touch=null;return}
        g.owned=true;g.origin=s.y;s.animation=null;
      }
      if(e.cancelable)e.preventDefault();
      const y=clamp(g.origin+Math.max(0,dy)*.86,0,s.limit);
      if(y!==(s.pending??s.y)){s.pending=y;sendFrame()}
    },{passive:false});
    on(s,s.panel,'touchend',e=>{
      const g=s.touch;if(!g)return;
      const t=[...e.changedTouches].find(point=>point.identifier===g.id);
      if(!t)return;
      s.touch=null;
      if(!g.owned)return;
      if(e.cancelable)e.preventDefault();
      const release=g.origin+Math.max(0,t.clientY-g.y)*.86;
      if(release>=Math.min(110,s.limit*.32))close(s);
      else animate(s,0,Motion.timings.overlayExit);
    },{passive:false});
    on(s,s.panel,'touchcancel',()=>cancelDrag(s),{passive:true});
  }
  function cancelDrag(s){
    const owned=s.touch?.owned;s.touch=null;
    if(owned&&!s.closing)animate(s,0,Motion.timings.overlayExit);
  }
  function sheet(actions){
    const old=running.get(sheetRoot),previous=old?.previous??document.activeElement,from=old?.y;
    if(old)finish(old,false);
    sheetRoot.onclick=null;
    sheetRoot.innerHTML='<div class="managed-sheet"><div class="sh-group managed-actions"><div class="sheet-grip" aria-hidden="true"></div><div class="managed-scroll" tabindex="0">'+
      actions.map(([label],i)=>'<button type="button" data-a="'+i+'"'+(/删除|清空|撕掉|擦掉/.test(label)?' class="danger"':'')+'><span class="press-content">'+esc(label)+'</span></button>').join('')+
      '</div></div><div class="sh-group sh-cancel"><button type="button"><span class="press-content">取消</span></button></div></div>';
    sheetRoot.setAttribute('role','dialog');sheetRoot.setAttribute('aria-label','操作菜单');sheetRoot.setAttribute('aria-modal','true');
    const s=mount(sheetRoot,sheetRoot.firstElementChild,'sheet',previous,from);
    installDrag(s,s.panel.querySelector('.managed-scroll'));
    on(s,sheetRoot,'click',e=>{
      if(s.closing||s.touch?.owned)return;
      const b=e.target.closest('button');
      if(e.target!==sheetRoot&&!b)return;
      const action=b?.dataset.a;
      close(s);
      if(action!=null)actions[Number(action)]?.[1]();
    });
  }
  function confirm({title,message,action}){
    const old=document.getElementById('managedConfirm'),previous=running.get(old)?.previous??document.activeElement;
    if(old)finish(running.get(old),false);
    const root=document.createElement('div');
    root.id='managedConfirm';root.className='modal';
    root.setAttribute('role','alertdialog');root.setAttribute('aria-modal','true');
    root.setAttribute('aria-labelledby','managedConfirmTitle');root.setAttribute('aria-describedby','managedConfirmMessage');
    root.innerHTML='<div class="mbox"><h3 id="managedConfirmTitle"></h3><p id="managedConfirmMessage"></p><div class="mbtns"><button type="button" class="pill ghost" data-cancel><span class="press-content">取消</span></button><button type="button" class="pill ghost managed-danger" data-accept><span class="press-content"></span></button></div></div>';
    root.querySelector('h3').textContent=title;
    root.querySelector('p').textContent=message;
    root.querySelector('[data-accept] .press-content').textContent=action;
    document.body.append(root);
    const s=mount(root,root.firstElementChild,'confirm',previous);
    root.querySelector('[data-cancel]').focus({preventScroll:true});
    on(s,root,'click',e=>{
      if(e.target===root||e.target.closest('button'))close(s,Boolean(e.target.closest('[data-accept]')));
    });
    on(s,root,'keydown',e=>{
      if(e.key!=='Tab')return;
      const [cancel,accept]=root.querySelectorAll('button');
      e.preventDefault();
      (document.activeElement===cancel?accept:cancel).focus({preventScroll:true});
    });
    return new Promise(resolve=>s.settle=resolve);
  }
  function interruptSheet(){
    const s=running.get(sheetRoot);
    if(s)finish(s,false);
    delete sheetRoot.dataset.managedOverlay;
  }
  function rect(node){
    const s=running.get(node.closest('[data-overlay-motion]'));
    if(!s)return null;
    let r=s.cache.get(node);
    if(!r){
      const base=node.getBoundingClientRect();
      r={left:base.left,top:base.top-s.y,bottom:base.bottom-s.y,width:base.width,height:base.height};
      s.cache.set(node,r);
    }
    return {...r,top:r.top+s.y,bottom:r.bottom+s.y,clipTop:s.bounds.top,clipBottom:s.bounds.bottom};
  }
  function resize(){
    for(const s of running.values())dimensions(s);
    if(running.size)sendFrame();
  }
  function interrupt(){
    if(!running.size)return;
    for(const s of running.values())finish(s,false);
    sendFrame();
  }
  window.addEventListener('scroll',event=>{
    const s=running.get(event.target);
    if(s){s.cache=new WeakMap();sendFrame()}
  },{capture:true,passive:true});
  window.visualViewport?.addEventListener('resize',resize);
  window.visualViewport?.addEventListener('scroll',resize);
  window.addEventListener('resize',resize);
  window.addEventListener('pagehide',interrupt);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()});
  Motion.reduced.addEventListener('change',()=>{
    for(const s of running.values()){
      if(s.closing)finish(s);else{cancelDrag(s);s.animation=null;paint(s,0)}
    }
    sendFrame();
  });
  HOOKS.page.push(()=>{
    let changed=false;
    for(const s of running.values())if(!s.closing){finish(s,false);changed=true}
    if(changed)sendFrame();
  });
  const active=()=>running.size>0;
  function animating(){for(const s of running.values())if(s.animation)return true;return false}
  return {sheet,confirm,interruptSheet,rect,advance,active,animating,
    dismiss(node){const s=running.get(node);if(!s)return false;close(s);return true}};
})();
