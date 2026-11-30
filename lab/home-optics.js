// Preview-only adapter. No application data access: the wallpaper comes from the painted background.
(()=>{
  const home=document.querySelector('#page-home'),bg=document.querySelector('#bg'),bar=document.querySelector('#tabbar');
  const layer=document.createElement('div');layer.id='opticalScene';
  const source=document.createElement('canvas'),output=document.createElement('canvas');
  source.id='wallSourceCanvas';output.id='surfaceCanvas';layer.append(source,output);
  document.querySelector('#app').before(layer);layer.setAttribute('aria-hidden','true');
  const lens=document.createElement('span');lens.id='lensGeometry';lens.setAttribute('aria-hidden','true');bar.prepend(lens);
  const badge=document.createElement('small');badge.id='opticalMode';home.querySelector('.top .tsp').replaceWith(badge);
  const ctx=source.getContext('2d');
  const slots=[...home.querySelectorAll('.home-links button')];
  let image=null,src='',engine=null,alive=true;
  // Independent optical gains for dock, resting lens, and moving lens.
  const baseline={refract:26,wobble:15,edge:25,shine:13,phase:0,radius:37,tint:0,blur:0};
  const panel=document.createElement('details');panel.innerHTML='<summary>WebGL · 光学参数</summary>';
  document.querySelector('#proofSamples').before(panel);
  for(const [key,label,max] of [['refract','折射',60],['wobble','内部扰动',40],['edge','边缘宽度',60],['shine','高光',40],['tint','染色 %',15],['blur','采样模糊 px',4]]){
    const row=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output');
    slider.type='range';slider.min=0;slider.max=max;slider.value=baseline[key];value.value=slider.value;
    slider.oninput=()=>{baseline[key]=Number(slider.value);value.value=slider.value;engine.animate(0)};
    row.append(label,slider,value);panel.append(row);
  }
  const surfaces=()=>{
    const state=bar.dataset.lensState;
    const gain=({idle:.55,pressed:1.05,dragging:1.55,settling:.85,cancelled:.75})[state]||.55;
    const dynamic={...baseline,phase:matchMedia('(prefers-reduced-motion: reduce)').matches?0:lens.getBoundingClientRect().left*.012};
    return [...slots.map(node=>({node,gain:.82,material:baseline})),{node:bar,gain:.36,material:baseline},{node:lens,gain,material:dynamic}];
  };
  function paint(){
    const r=source.getBoundingClientRect(),pixel=Math.min(1.5,devicePixelRatio,2048/Math.max(1,r.width,r.height));
    const w=Math.max(1,Math.round(r.width*pixel)),h=Math.max(1,Math.round(r.height*pixel));
    if(source.width!==w||source.height!==h){source.width=w;source.height=h}
    const kind=document.documentElement.dataset.proofWall,style=getComputedStyle(bg);
    const url=style.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1]||'';
    if(src!==url){
      src=url;image=null;
      if(url){const img=new Image();img.onload=()=>{if(src===url&&alive){image=img;engine.refresh()}};img.src=url}
    }
    const dark=kind==='dark'||(!kind&&document.documentElement.classList.contains('dk'));
    const gradient=ctx.createLinearGradient(0,0,w*.86,h);
    for(const [at,color] of (dark?[[0,'#334356'],[.5,'#1b293b'],[1,'#101824']]:[[0,'#fcfaf4'],[.54,'#eee8e1'],[1,'#e0dcd6']]))gradient.addColorStop(at,color);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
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
      if(!kind){ctx.fillStyle=getComputedStyle(document.querySelector('#mask')).backgroundColor;ctx.fillRect(0,0,w,h)}
    }
  }
  const active=()=>home.classList.contains('active');
  engine=createOptics(output,{wall:{source,home,paint},surfaces,active,onMode(mode){
    badge.textContent=mode.startsWith('WebGL')?'WebGL':'CSS';
    badge.title=mode;document.querySelector('#opticsStatus').textContent='首页实际渲染 · '+mode;
    document.documentElement.dataset.optics=mode==='WebGL'?'gl':'css';
  }});
  const modeSelect=document.querySelector('#opticsMode');
  modeSelect.value=new URLSearchParams(location.search).get('renderer')==='css'?'css':'gl';
  modeSelect.onchange=()=>engine.setMode(modeSelect.value==='gl');
  function page(){layer.hidden=!active();if(active)modeSelect.onchange()}
  HOOKS.page.push(page);page();
  const wallObserver=new MutationObserver(()=>engine.refresh());
  wallObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-wall','data-proof-wall','style']});
  wallObserver.observe(bg,{attributes:true,attributeFilter:['style']});
  const motion=new MutationObserver(()=>engine.animate(parseFloat(getComputedStyle(bar).getPropertyValue('--snap-ms'))+40));
  motion.observe(bar,{attributes:true,attributeFilter:['style','data-lens-state']});
  const layout=new ResizeObserver(()=>engine.refresh());layout.observe(home);slots.forEach(node=>layout.observe(node));
  const sizes=new ResizeObserver(()=>engine.animate(40));sizes.observe(home.querySelector('.wrap'));sizes.observe(bar);
  const changes=new MutationObserver(()=>engine.animate(0));
  changes.observe(home,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','data-digit-version']});
  const fontDone=()=>engine.refresh();
  document.fonts.addEventListener('loadingdone',fontDone);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    alive=false;changes.disconnect();document.fonts.removeEventListener('loadingdone',fontDone);motion.disconnect();layout.disconnect();sizes.disconnect();wallObserver.disconnect();engine.dispose();
  });
  window.addEventListener('pageshow',()=>engine.refresh());
})();
