// A single Stage A comparison surface. The application engine and shader are loaded unchanged.
(() => {
  const get = id => document.getElementById(id);
  const source=get('source'), output=get('output'), scene=get('scene'), surface=get('surface');
  const fixture=get('fixture'), variant=get('variant'), attenuation=get('attenuation');
  const ctx=source.getContext('2d');
  const b2=document.documentElement.hasAttribute('data-b2');
  const b1=b2||document.documentElement.hasAttribute('data-b1');
  const material={opacity:18,refract:22,tint:0,blur:0,edge:21,shine:14,wobble:10,width:.85,angle:-136,dispersion:.15,shadow:.07,radius:32,phase:0};
  const b1Controls={};
  let theme;
  if(b1){
    document.querySelector('h1').textContent=b2?'B2 · 同屏光学对照':'B1 · 光学对照';
    theme=document.createElement('div');
    theme.style.cssText='position:absolute;inset:0;pointer-events:none';
    source.after(theme);
    const form=document.querySelector('form');
    for(const [key,label,max,step] of [
      ['fill','额外填充',100,1],['blur','背景模糊',4,.1],['refract','折射',60,1],
      ['shine','高光',40,1],['shadow','暗边',.4,.01]
    ]){
      const row=document.createElement('label'),input=document.createElement('input');
      input.type='range';input.id='b1-'+key;
      Object.assign(input,{min:0,max,step,value:material[key]??0});
      const caption=document.createElement('span');
      const change=()=>{material[key]=Number(input.value);caption.textContent=label+' · '+input.value};
      change();
      b1Controls[key]={input,change};
      input.addEventListener('input',()=>{change();update()});
      row.append(caption,input);form.append(row);
    }
  }
  const original=new Image();
  let custom=null, wallpaper=null, complexity=0, gain=1, mode='', mask='';
  const rect=node=>{const r=node.getBoundingClientRect();return [r.width,r.height].map(n=>Math.round(n*100)/100)};
  function cover(img,w,h){
    const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
    ctx.drawImage(img,(w-iw)/2,(h-ih)/2,iw,ih);
  }
  function rectangle(color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
  function line(color,width,x,y,a,b){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
  }
  function architecture(w,h,kind){
    const night=kind==='night', hard=kind==='window';
    const sky=ctx.createLinearGradient(0,0,w,h);
    sky.addColorStop(0,night?'#111e34':'#c8c3b6');sky.addColorStop(1,night?'#91a9bf':'#fff0cf');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    rectangle(night?'#26354a':'#c5bca9',0,h*.62,w,h*.38);
    for(const x of [.15,.41,.68,.87])line(hard?'#111':night?'#0e1621':'#615746',w*.018,w*x,0,w*x,h*.71);
    line(night?'#131e2b':'#685d4f',w*.024,0,h*.51,w,h*.51);
    line(night?'#0d1725':'#a1937f',w*.021,0,h*.68,w,h*.68);
    for(let i=0;i<4;i++)line(night?'#45556b':'#e4d7bb',w*.013,w*i*.21,h*.69,w*(i*.27+.21),h);
    if(!hard){
      ctx.fillStyle=night?'rgba(127,165,214,.22)':'rgba(255,242,195,.61)';
      ctx.beginPath();ctx.moveTo(w*.63,h*.3);ctx.lineTo(w*.87,h*.36);ctx.lineTo(w*.62,h);ctx.lineTo(w*.08,h);ctx.fill();
    }
  }
  function paint(){
    const box=source.getBoundingClientRect(),pixel=Math.min(1.5,devicePixelRatio,2048/Math.max(1,box.width,box.height));
    const w=Math.round(box.width*pixel),h=Math.round(box.height*pixel);
    if(!w||!h)return;
    if(source.width!==w||source.height!==h){source.width=w;source.height=h}
    rectangle('#d7d2c7',0,0,w,h);
    if(fixture.value==='original'&&original.naturalWidth)cover(original,w,h);
    if(fixture.value==='custom'&&custom)cover(custom,w,h);
    if(fixture.value==='grid'){
      rectangle('#fff',0,0,w,h);
      for(let x=0;x<w;x+=w/15)line('#111',2,x,0,x,h);
      for(let y=0;y<h;y+=h/12)line('#111',2,0,y,w,y);
    }
    if(['window','dawn','night'].includes(fixture.value))architecture(w,h,fixture.value);
    if(fixture.value==='plant'){
      for(let i=0;i<132;i++){
        const a=(i*137.508)%360*Math.PI/180,x=(i*67%137)/137*w,y=(i*79%139)/139*h;
        ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.fillStyle=['#234439','#476948','#86905d','#d4ca83'][i%4];
        ctx.beginPath();ctx.ellipse(0,0,w*.035,w*.011,0,0,2*Math.PI);ctx.fill();ctx.restore();
      }
    }
    const masked=['masked','glassMask'].includes(variant.value);
    mask=masked?(fixture.value==='night'?'rgba(8,8,10,.35)':'rgba(246,247,249,.35)'):'none';
    if(b1)theme.style.background=masked?mask:'transparent';
    else if(masked)rectangle(mask,0,0,w,h);
    const thumb=document.createElement('canvas');thumb.width=thumb.height=24;
    const probe=thumb.getContext('2d');probe.drawImage(source,0,0,24,24);
    const data=probe.getImageData(0,0,24,24).data;
    let variation=0;
    for(let i=4;i<data.length;i+=4)variation+=Math.abs(data[i]-data[i-4])+Math.abs(data[i+1]-data[i-3]);
    complexity=Math.min(1,variation/(24*24*48));
    gain=attenuation.checked?1-.40*complexity:1;
    comparison?.copySource();
    show();
  }
  function show(){
    const enabled=variant.value.startsWith('glass'), actual=enabled?(mode||'初始化中'):'关闭';
    get('status').textContent=enabled&&mode.startsWith('CSS')?'WebGL 未启用，此页保留原场景。应用 CSS 对照请返回主页面。':'光学输出 · '+actual;
    get('data').textContent=JSON.stringify({
      build:document.querySelector('meta[name=preview-revision]')?.content,
      fixture:fixture.value,variant:variant.value,actual,mask,geometry:rect(surface),texture:[source.width,source.height],
      complexity:+complexity.toFixed(4),gain:+gain.toFixed(4),material,
      ...(b2?{comparison:comparison?.status(),wallpaper:fixture.value==='custom'?wallpaper:null}:{})
    },null,2);
  }
  let engine;
  const comparison=b2?setupB2(scene,source,surface,(repaint=true)=>{
    if(!engine)return;
    if(repaint)update();else engine.animate(0);
  },sample=>{
    for(const [key,value] of Object.entries(sample.raw)){
      const {input,change}=b1Controls[key];input.value=value;change();
    }
    attenuation.checked=sample.attenuation;variant.value='glassRaw';
  }):null;
  engine=createOptics(output,{wall:{source,home:scene,paint},
    ...(b2?{fragment:b2Fragment,extension:b2Extension()}:{}),
    surfaces:()=>comparison?comparison.surfaces(gain,material):[{node:surface,gain,material}],active:()=>true,onMode(value){mode=value;show()}
  });
  function update(){engine.setMode(variant.value.startsWith('glass'))}
  for(const field of [fixture,variant,attenuation])field.addEventListener('change',update);
  original.onload=update;original.src='../lab/pleats.jpg';
  get('photo').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    const url=URL.createObjectURL(file),image=new Image();
    try{image.src=url;await image.decode();custom=image;wallpaper={name:file.name,width:image.naturalWidth,height:image.naturalHeight};fixture.options.namedItem('custom').disabled=false;fixture.value='custom';update()}
    catch{get('status').textContent='此图片无法解码'}
    finally{URL.revokeObjectURL(url)}
  });
  window.addEventListener('pagehide',event=>{if(!event.persisted)engine.dispose()});
  update();
})();
