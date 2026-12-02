import {createMaterialSession} from './material-state.mjs';

const get=id=>document.getElementById(id);
const court=get('court'),source=get('court-source'),target=get('court-optics'),glass=get('court-glass');
const ctx=source.getContext('2d'),state=createMaterialSession();
const image=new Image();
const presets={
  dawn:{direction:-146,light:78,ambient:78,tint:[255,201,125],lift:[255,215,156],beam:[255,202,133]},
  moon:{direction:-116,light:53,ambient:34,tint:[102,143,226],lift:[143,188,248],beam:[160,199,255]}
};
let environment='dawn',ripple=null,paintCount=0,paintMs=0;
const controls=['direction','light','ambient','model'];
const rgba=(rgb,a)=>'rgba('+rgb.join(',')+','+a+')';
const settings=()=>({direction:Number(get('direction').value),light:Number(get('light').value)/100,ambient:Number(get('ambient').value)/100});
const context=(component,family)=>({appearance:environment==='moon'?'dark':'light',wallpaper:'atrium',page:'water-court',component,family});
const path=coords=>{ctx.beginPath();coords.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath()};
function radial(rgb,strength,x,y,radius){
  const light=ctx.createRadialGradient(x,y,0,x,y,radius);
  light.addColorStop(0,rgba(rgb,strength));light.addColorStop(1,rgba(rgb,0));return light;
}
function ellipse(color,x,y,rx,ry){
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);ctx.fillStyle=color;
  ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
}
function paint(){
  const start=performance.now(),rect=source.getBoundingClientRect(),density=Math.min(1.5,devicePixelRatio,1360/Math.max(rect.width,rect.height));
  const width=Math.max(1,Math.round(rect.width*density)),height=Math.max(1,Math.round(rect.height*density));
  if(source.width!==width||source.height!==height){source.width=width;source.height=height}
  if(!image.naturalWidth)return;
  const rig=presets[environment],{direction,light,ambient}=settings();
  const isMoon=environment==='moon',material=state.resolve(context('atrium-glass','card'),true).values;
  const shift=(direction+135)/170;
  ctx.save();
  ctx.scale(width,height);
  ctx.drawImage(image,0,0,1,1);
  ctx.globalCompositeOperation='multiply';
  ctx.fillStyle=isMoon?rgba([61,88,142],.84-ambient*.58):rgba([111,91,67],.58-ambient*.53);
  ctx.fillRect(0,0,1,1);
  ctx.globalCompositeOperation='screen';
  ctx.fillStyle=radial(rig.lift,ambient*.18,.27,.36,.75);ctx.fillRect(0,0,1,1);
  // Projected light is clipped to the limestone. All geometry is normalized to the reference plate.
  ctx.save();path([[.575,.02],[.92,.02],[.92,.75],[.56,.75],[.56,.18]]);ctx.clip();
  const projection=ctx.createLinearGradient(.58,.28,.87,.56);
  projection.addColorStop(0,rgba(rig.beam,0));projection.addColorStop(.35,rgba(rig.beam,light*.64));projection.addColorStop(1,rgba(rig.beam,0));
  ctx.fillStyle=projection;
  path([[.55,.28+shift],[.92,.43+shift],[.92,.68+shift],[.55,.52+shift]]);ctx.fill();ctx.restore();
  ctx.save();path([[.059,.697],[.484,.697],[.565,.755],[.75,1],[.056,1]]);ctx.clip();
  ctx.fillStyle=radial(rig.tint,light*.53,.23+shift*.24,.83,.42);ctx.fillRect(0,.67,1,.33);
  ctx.lineWidth=.002;
  for(let i=0;i<24;i++){
    const y=.71+i*.0127,x=.26+Math.sin(i*1.53)*.087+shift*.25;
    ctx.strokeStyle=rgba(rig.beam,light*(.045+.23*(1-i/25)));
    ctx.beginPath();ctx.moveTo(x-.1,y);ctx.bezierCurveTo(x-.04,y-.007,x+.045,y+.005,x+.17,y-.003);ctx.stroke();
  }
  if(ripple){
    const t=(performance.now()-ripple.at)/620;
    for(let i=0;i<3;i++){
      const radius=t*.22-i*.04;
      if(radius<=0)continue;
      ctx.strokeStyle=rgba(rig.beam,(1-t)*light*.55);ctx.lineWidth=.0024;
      ctx.beginPath();ctx.ellipse(ripple.x,ripple.y,radius,radius*.18,0,0,Math.PI*2);ctx.stroke();
    }
  }
  ctx.restore();
  ctx.globalCompositeOperation='source-over';
  // Two separate shadow lobes keep the base contact dark and the penumbra soft.
  const shadowX=.74+shift*.25;
  ellipse(radial([16,12,12],material.castShadow*.74,0,0,1),shadowX,.767,.25,.073);
  ellipse(radial([16,12,12],material.castShadow,0,0,1),.73,.751,.17,.025);
  ctx.restore();
  paintCount++;paintMs+=performance.now()-start;
}
let rippleFrame=0;
function animateRipple(){
  engine.refresh();
  if(performance.now()-ripple.at<620)rippleFrame=requestAnimationFrame(animateRipple);
  else {ripple=null;rippleFrame=0}
}
court.addEventListener('pointerdown',e=>{
  const r=court.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  if(x>.58||y<.69||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  cancelAnimationFrame(rippleFrame);ripple={x,y,at:performance.now()};animateRipple();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelAnimationFrame(rippleFrame);rippleFrame=0;ripple=null}
});

const engine=createOptics(target,{
  wall:{source,home:court,paint},fragment:b2Fragment,extension:b2Extension(),active:()=>true,
  surfaces(){
    const {direction,light}=settings(),values=state.resolve(context('atrium-glass','card'),true).values;
    const {model,refract,depth,curve,spot,polish}=values;
    return [{node:glass,gain:1,material:{...values,refract,phase:0,angle:direction,shine:values.shine*light},
      opticalStudy:model==='b2'?{model:1,depth,curve,spot:spot*light,polish:polish*light}:undefined}];
  },
  onMode(mode){
    court.dataset.renderer=mode==='WebGL'?'gl':'css';
    get('render-status').textContent=mode==='WebGL'?'WebGL · 光学玻璃与场景合成':'场景已保留 · '+mode;
  }
});
function fields(){
  const demo=state.resolve(context('atrium-glass','card'),true).values;
  const inherited=state.resolve(context('secondary','home'),true).values;
  const applied=state.resolve(context('atrium-glass','card')).values;
  get('model').value=demo.model;
  get('refract').value=demo.refract;
  get('material-status').textContent='实验折射 '+demo.refract+' · 继承组件 '+inherited.refract+' · 已应用 '+applied.refract;
  engine.refresh();
}
for(const key of ['dawn','moon'])get(key).onclick=()=>{
  environment=key;
  for(const id of ['dawn','moon'])get(id).setAttribute('aria-pressed',String(id===key));
  for(const id of ['direction','light','ambient'])get(id).value=presets[key][id];
  fields();
};
for(const key of controls.slice(0,3))get(key).oninput=()=>engine.refresh();
get('model').onchange=e=>{state.edit('component','atrium-glass',{model:e.target.value});fields()};
get('refract').oninput=e=>{state.edit('global',null,{refract:Number(e.target.value)});fields()};
const actions={apply:()=>state.apply(),cancel:()=>state.cancel(),undo:()=>state.undo(),
  reset:()=>{state.reset('global');state.reset('component','atrium-glass')}};
for(const [key,action] of Object.entries(actions))get(key).onclick=()=>{action();fields()};
image.onload=()=>engine.refresh();image.src='atrium.webp';
window.addEventListener('pagehide',event=>{if(!event.persisted){cancelAnimationFrame(rippleFrame);engine.dispose()}});
if(new URLSearchParams(location.search).has('measure'))window.b3Stats=()=>({paintCount,paintMs,texture:[source.width,source.height]});
fields();
