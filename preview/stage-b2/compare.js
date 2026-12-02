const B2_PRESETS={
  clear:{depth:5,curve:.35,spot:.16,polish:.12,lightTurn:0},
  lens:{depth:15,curve:.7,spot:.27,polish:.25,lightTurn:0},
  fluid:{depth:11,curve:.58,spot:.22,polish:.19,lightTurn:0}
};
const B2_SHAPES={
  home:{w:.88,h:.31,r:32,shape:0},
  dock:{w:.94,h:.22,r:37,shape:0},
  oval:{w:.65,h:.32,r:30,shape:1},
  round:{w:.66,h:.38,r:22,shape:0},
  bead:{w:.44,h:null,r:40,shape:1},
  fluid:{w:.77,h:.37,r:30,shape:2}
};
function setupB2(scene,source,surface,refresh,applySample){
  const copy=document.createElement('canvas'),other=surface.cloneNode();
  other.id='surface-b2';scene.append(copy,other);
  scene.classList.add('b2-comparison');
  const controls=document.querySelector('form');
  function field(name,label,options){
    const row=document.createElement('label'),select=document.createElement('select');
    select.id=name;
    for(const [value,text] of options)select.add(new Option(text,value));
    row.append(label,select);controls.append(row);return select;
  }
  const study=field('b2-study','研究方向',[['clear','极致清透'],['lens','厚透镜'],['fluid','柔性液态'],['legacy','原样复现']]);
  const form=field('b2-shape','几何',[['home','首页宽入口'],['dock','导航'],['oval','椭圆'],['round','圆润矩形'],['bead','玻璃珠'],['fluid','柔性轮廓']]);
  const values={};
  for(const [key,label,max,step,min=0] of [['depth','光学厚度',24,.2],['curve','边缘曲率',1,.01],['spot','局部聚光',.6,.01],['polish','光泽',.6,.01],['lightTurn','光源偏角 °',180,1,-180]]){
    const row=document.createElement('label'),input=document.createElement('input');
    input.type='range';input.id='b2-'+key;Object.assign(input,{min,max,step});
    row.append(label,input);controls.append(row);values[key]=input;
    input.oninput=refresh;
  }
  let current=0,speed=0,drag=null,frame=0,lastTime=0;
  function resetStudy(){
    const selected=B2_PRESETS[study.value]||B2_PRESETS.clear;
    for(const key in values)values[key].value=selected[key];
    refresh();
  }
  study.onchange=resetStudy;
  form.onchange=refresh;
  const sample=field('b2-sample','已认可样本',[['','手动参数']]);
  for(const {id,name} of B2_SAMPLES.samples)sample.add(new Option(name,id));
  sample.onchange=()=>{
    const preset=B2_SAMPLES.samples.find(item=>item.id===sample.value);
    if(!preset)return;
    applySample(preset);
    study.value='legacy';
    resetStudy();
  };
  function tick(now){
    const delta=lastTime?Math.min((now-lastTime)/1000,.032):.016;lastTime=now;
    speed+=(-220*current-19*speed)*delta;
    current+=speed*delta;
    if(Math.abs(current)<.025&&Math.abs(speed)<.2){current=0;speed=0;frame=0;lastTime=0}
    else frame=requestAnimationFrame(tick);
    refresh(false);
  }
  scene.addEventListener('pointerdown',event=>{
    if(study.value!=='fluid'||event.clientX<other.getBoundingClientRect().left||!event.isPrimary)return;
    cancelAnimationFrame(frame);frame=0;lastTime=0;speed=0;
    drag=event.clientX;scene.setPointerCapture(event.pointerId);
  });
  scene.addEventListener('pointermove',event=>{
    if(drag===null||!scene.hasPointerCapture(event.pointerId))return;
    current=Math.max(-18,Math.min(18,(event.clientX-drag)*.34));refresh(false);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])scene.addEventListener(type,()=>{
    if(drag===null)return;
    drag=null;frame=requestAnimationFrame(tick);
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return;
    cancelAnimationFrame(frame);frame=0;lastTime=0;current=0;speed=0;drag=null;
  });
  resetStudy();
  return {
    status(){return {study:study.value,shape:form.value,sample:sample.value||null,deform:current}},
    copySource(){
      if(copy.width!==source.width||copy.height!==source.height){copy.width=source.width;copy.height=source.height}
      copy.getContext('2d').drawImage(source,0,0);
    },
    surfaces(gain,material){
      const spec=B2_SHAPES[form.value],width=source.clientWidth*spec.w;
      for(const [i,node] of [surface,other].entries()){
        node.style.width=width+'px';
        node.style.height=(spec.h===null?width:source.clientHeight*spec.h)+'px';
        node.style.left=((i===0?0:copy.offsetLeft)+(source.clientWidth-width)/2)+'px';
      }
      const a=surface.getBoundingClientRect(),bg=source.getBoundingClientRect();
      const sampleOrigin=[a.left-bg.left,a.top-bg.top];
      const baselineStudy={shape:spec.shape};
      const opticalStudy=study.value==='legacy'?baselineStudy:{
        model:1,shape:spec.shape,deform:study.value==='fluid'?current:0,
        ...Object.fromEntries(Object.entries(values).map(([key,input])=>[key,Number(input.value)*(key==='lightTurn'?Math.PI/180:1)]))
      };
      const base={gain,material:{...material,radius:spec.r},sampleOrigin};
      return [{...base,node:surface,opticalStudy:baselineStudy},{...base,node:other,opticalStudy}];
    }
  };
}
