// Shared application adapter. No application data access: the wallpaper comes from the painted background.
(()=>{
  const home=document.querySelector('#page-home'),bg=document.querySelector('#bg'),bar=document.querySelector('#tabbar');
  const layer=document.createElement('div');layer.id='opticalScene';
  const source=document.createElement('canvas'),output=document.createElement('canvas');
  source.id='wallSourceCanvas';output.id='surfaceCanvas';layer.append(source,output);
  bg.parentElement.append(layer);layer.setAttribute('aria-hidden','true');
  const lens=document.createElement('span');lens.id='lensGeometry';lens.setAttribute('aria-hidden','true');bar.prepend(lens);
  const ctx=source.getContext('2d');
  let image=null,src='',engine=null,alive=true,complexity=0;
  const diagnostics=document.querySelector('meta[name=preview-revision]')&&new URLSearchParams(location.search).has('motionDebug')?Object.create(null):null;
  if(diagnostics)window.opticsWakeCounts=diagnostics;
  function changed(reason,duration=0){
    if(diagnostics)diagnostics[reason]=(diagnostics[reason]||0)+1;
    engine.animate(duration);
  }
  const projections=new WeakMap();
  const surfaces=()=>{
    const state=bar.dataset.lensState,groups=GlassMaterial.groups;
    const result=[],sceneWidth=innerWidth;
    const sceneHeight=innerHeight;
    const selector='.home-links button,.days-entry,.card.glass,.sec.me-go,.head [aria-label="返回"]';
    function put(node,id,feedback=1,geometry,clipRight){
      if(!node?.isConnected)return;
      const base=geometry||OverlayUI.rect(node)||
        (!NavigationTransition.active()&&!OverlayUI.animating()?PressFeedback.fixedRect(node):null)||node.getBoundingClientRect();
      const rect=PressFeedback.surfaceRect(node,base);
      if(!rect.width||!rect.height||rect.bottom<=0||rect.top>=sceneHeight||
        rect.left>=sceneWidth||rect.left+rect.width<=0||(clipRight!==undefined&&rect.left>=clipRight)||
        (rect.clipBottom!==undefined&&(rect.top>=rect.clipBottom||rect.bottom<=rect.clipTop)))return;
      const phase=id==='moving'&&!matchMedia('(prefers-reduced-motion: reduce)').matches?rect.left*.012:0;
      let projection=null;
      if(id==='tool'&&node.matches('.sh-group,.mbox')){
        projection=projections.get(node);
        if(!projection){projection=document.createElement('canvas');projection.className='gm-projection';
          projection.setAttribute('aria-hidden','true');node.prepend(projection);projections.set(node,projection)}
      }
      result.push({node,rect,projection,clipRight,gain:feedback*(GlassMaterial.compensateTexture?1:1-.40*complexity),
        material:phase?{...groups[id],phase}:groups[id]});
    }
    const transition=NavigationTransition.geometry();
    const pages=transition?.pages||[document.querySelector('.page.active')];
    for(const page of pages)if(page)(transition?.entries(page,selector)||page.querySelectorAll(selector)).forEach(node=>{
      const id=node.closest('.home-links')?'home':node.matches('.head button')?'tool':'card';
      put(node,id,PressFeedback.gain(node),transition?.rect(node,page),transition?.clipRight(page));
    });
    put(bar,'base',1,NavigationTransition.fixedRect(bar));
    put(lens,state==='idle'?'idle':'moving',1,state==='idle'?NavigationTransition.fixedRect(lens):null);
    for(const node of document.querySelectorAll('#sheet.show .sh-group,#sheet[data-overlay-motion] .sh-group,.modal.show .mbox,.modal[data-overlay-motion] .mbox'))put(node,'tool');
    return result;
  };
  let analysis=null;
  function paint(){
    const r=source.getBoundingClientRect(),pixel=Math.min(1.5,devicePixelRatio,2048/Math.max(1,r.width,r.height));
    const w=Math.max(1,Math.round(r.width*pixel)),h=Math.max(1,Math.round(r.height*pixel));
    if(source.width!==w||source.height!==h){source.width=w;source.height=h}
    const kind=document.documentElement.dataset.proofWall,style=getComputedStyle(bg);
    const url=style.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1]||'';
    if(src!==url){
      src=url;image=null;analysis=null;
      if(url){const img=new Image();img.onload=()=>{if(src===url&&alive){image=img;engine.refresh()}};img.src=url}
    }
    const dark=kind==='dark'||(!kind&&document.documentElement.classList.contains('dk'));
    let onDark=dark;
    const gradient=ctx.createLinearGradient(0,0,w*.86,h);
    for(const [at,color] of (dark?[[0,'#334356'],[.5,'#1b293b'],[1,'#101824']]:[[0,'#fcfaf4'],[.54,'#eee8e1'],[1,'#e0dcd6']]))gradient.addColorStop(at,color);
    ctx.fillStyle=kind==='solid'?'#e9e5df':gradient;ctx.fillRect(0,0,w,h);
    complexity=kind==='stripes'?1:0;
    if(kind==='stripes'){
      ctx.fillStyle='#eeeae1';ctx.fillRect(0,0,w,h);ctx.fillStyle='#282e38';
      ctx.save();ctx.scale(pixel,pixel);ctx.rotate(-.22);
      for(let x=-r.height;x<r.width+r.height;x+=18)ctx.fillRect(x,-r.height,7,r.height*3);
      ctx.restore();
    }else if(image){
      const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight);
      const iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
      // #bg and the source share the same overscan and center/cover box.
      const offset=(position,space)=>position.endsWith('%')?space*parseFloat(position)/100:parseFloat(position)*pixel||0;
      ctx.drawImage(image,offset(style.backgroundPositionX,w-iw),offset(style.backgroundPositionY,h-ih),iw,ih);
      const mask=kind?'':getComputedStyle(document.querySelector('#mask')).backgroundColor;
      const sampleKey=[w,h,style.backgroundPositionX,style.backgroundPositionY,mask,dark,pixel].join('|');
      if(analysis?.image===image&&analysis.key===sampleKey){
        complexity=analysis.complexity;onDark=analysis.onDark;
      }else{
      const thumb=document.createElement('canvas');thumb.width=thumb.height=24;
      const probe=thumb.getContext('2d');probe.drawImage(source,0,0,24,24);
      const data=probe.getImageData(0,0,24,24).data;let variation=0;
      for(let i=4;i<data.length;i+=4)variation+=Math.abs(data[i]-data[i-4])+Math.abs(data[i+1]-data[i-3]);
      complexity=Math.min(1,variation/(24*24*48));
      let luminance=0;
      for(let i=0;i<data.length;i+=4)luminance+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
      // The visible wallpaper tone is used for text; the glass texture stays unmasked.
      probe.clearRect(0,0,24,24);
      if(mask){probe.fillStyle=mask;probe.fillRect(0,0,24,24)}
      const [r,g,b,a]=probe.getImageData(0,0,1,1).data;
      const alpha=a/255;
      onDark=(1-alpha)*luminance/(24*24)+alpha*(.2126*r+.7152*g+.0722*b)<142;
      analysis={image,key:sampleKey,complexity,onDark};
      }
    }
    document.documentElement.dataset.surfaceTone=onDark?'dark':'light';
  }
  const active=()=>true;
  let useGL=new URLSearchParams(location.search).get('renderer')!=='css';
  const app=document.querySelector('#app'),messages=document.querySelector('#msgs');
  let groupedEndFrame=false,settledHomeResize=false,homeReturnPending=false;
  function advanceScene(now){
    const finished=NavigationTransition.advance(now);
    // The old composited canvas can survive removal of the two page layers in WebKit.
    // Coalesce the home handoff with the next shared frame, using its current scene.
    const returnedHome=finished?.to===1&&home.classList.contains('active')&&document.documentElement.dataset.optics==='gl';
    groupedEndFrame=finished?.forward||returnedHome||homeReturnPending||settledHomeResize;
    homeReturnPending=Boolean(returnedHome);
    settledHomeResize=false;
    OverlayUI.advance(now);PressFeedback.advance(now,true);
  }
  engine=createOptics(output,{wall:{source,home:app,paint},surfaces,active,beforeFrame:advanceScene,batchActive:()=>groupedEndFrame||NavigationTransition.active()||OverlayUI.active()||PressFeedback.optical(),needsFrame:()=>homeReturnPending||NavigationTransition.animating()||OverlayUI.animating()||PressFeedback.animating(true),fixedRect:node=>NavigationTransition.fixedRect(node)||PressFeedback.fixedRect(node),shareProjections:()=>document.getElementById('sheet').hasAttribute('data-overlay-motion'),scrollAffectsSurfaces:target=>target!==messages&&!target?.classList?.contains('managed-scroll'),onMode(mode){
    GlassMaterial.setMode(mode);document.documentElement.dataset.optics=mode==='WebGL'?'gl':'css';
    const status=document.querySelector('#opticsStatus');if(status)status.textContent='实际渲染 · '+mode;
  }});
  document.addEventListener('glass-renderer',event=>{useGL=event.detail==='gl';engine.setMode(useGL)});
  document.addEventListener('glass-material-change',()=>engine.animate(0));
  document.addEventListener('navigation-optics',()=>engine.animate(0));
  document.addEventListener('overlay-optics',()=>engine.animate(0));
  document.addEventListener('press-optics',()=>engine.animate(0));
  HOOKS.page.push(()=>{if(!NavigationTransition.active())engine.animate(Motion.timings.page)});engine.setMode(useGL);
  const wallObserver=new MutationObserver(()=>engine.refresh());
  wallObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-wall','data-proof-wall','style']});
  wallObserver.observe(bg,{attributes:true,attributeFilter:['style']});
  const motion=new MutationObserver(()=>changed("lens",parseFloat(getComputedStyle(bar).getPropertyValue('--snap-ms'))+40));
  motion.observe(bar,{attributes:true,attributeFilter:['style','data-lens-state']});
  const homeWrap=home.querySelector('.wrap');
  const sizes=new ResizeObserver(entries=>{
    // WebKit can still display the prior canvas at layer removal. Keep one
    // post-layout submission when only the outgoing home wrap became hidden.
    const hiddenAfterPush=groupedEndFrame&&entries.every(entry=>
      entry.target===homeWrap&&!entry.contentRect.width&&!entry.contentRect.height);
    if(hiddenAfterPush)settledHomeResize=true;
    engine.animate(hiddenAfterPush?0:40);
  });
  sizes.observe(homeWrap);sizes.observe(bar);
  const changes=new MutationObserver(records=>{
    const page=document.querySelector('.page.active');
    if(page&&records.some(record=>page.contains(record.target)&&!messages.contains(record.target))){
      NavigationTransition.invalidate();
      PressFeedback.invalidate();
      changed('active-page');
    }
  });
  changes.observe(app,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-digit-version']});
  const layerChanges=new MutationObserver(records=>{if(records.some(record=>!record.target.dataset.managedOverlay))changed("overlay",Motion.timings.overlay)});
  for(const el of document.querySelectorAll('#sheet,.modal'))layerChanges.observe(el,{attributes:true,attributeFilter:['class','hidden']});
  const fontDone=()=>{NavigationTransition.invalidate();PressFeedback.invalidate();engine.animate(0)};
  document.fonts.addEventListener('loadingdone',fontDone);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    alive=false;layerChanges.disconnect();changes.disconnect();document.fonts.removeEventListener('loadingdone',fontDone);motion.disconnect();sizes.disconnect();wallObserver.disconnect();engine.dispose();
  });
  window.addEventListener('pageshow',()=>engine.refresh());
})();
