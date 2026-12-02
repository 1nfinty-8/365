// Application preferences. Editing is in memory until Save; backup only needs this one key.
const GlassMaterial=(()=>{
  const key='365-glass-material-v1';
  const labels={base:'底部导航底座',idle:'静止选中透镜',moving:'动态移动透镜',home:'首页入口胶囊',card:'功能入口卡片',tool:'浮动工具与弹层'};
  const fields={
    opacity:['光学层透明度 %',0,100,1,18],fill:['额外填充 %',0,100,1,0],refract:['Refract · 折射',0,60,1,22],
    tint:['Tint · 染色 %',0,20,1,0],blur:['Blur · 模糊 px',0,4,.1,0],
    edge:['Edge · 边缘厚度',0,60,1,21],shine:['Shine · 高光',0,40,1,14],
    wobble:['Wobble · 波动',0,40,1,10],width:['高光宽度 px',.25,3,.05,.85],
    angle:['方向性光泽 °',-180,180,1,-136],dispersion:['色散 px',0,2,.05,.15],
    shadow:['阴影强度',0,.4,.01,.07],radius:['圆角 px',4,60,1,32]
  };
  const motion={swell:['按压膨胀',1,1.28,.01,1.09],stretch:['拖动拉伸',0,.45,.01,.19],
    spring:['弹性',0,1,.05,.45],damping:['阻尼',0,1,.05,.55],snap:['吸附时长 ms',100,550,10,240]};
  const initial=spec=>Object.fromEntries(Object.entries(spec).map(([k,v])=>[k,v[4]]));
  function defaults(){
    const groups=Object.fromEntries(Object.keys(labels).map(id=>[id,initial(fields)]));
    Object.assign(groups.base,{refract:10,shine:10,radius:37});Object.assign(groups.idle,{refract:16,shine:11,radius:37});
    Object.assign(groups.moving,{refract:32,shine:20,dispersion:.35,radius:37});
    Object.assign(groups.card,{radius:24});Object.assign(groups.tool,{radius:22});
    return {version:2,groups,motion:initial(motion),weight:500,compensateTexture:true};
  }
  function checked(values,spec){
    const result={};for(const [k,[,min,max]] of Object.entries(spec)){
      const n=values?.[k];if(!Number.isFinite(n)||n<min||n>max)throw Error('参数超出范围：'+k);result[k]=n;
    }return result;
  }
  function decode(raw){
    if(![1,2].includes(raw?.version)||![400,500].includes(raw.weight))throw Error('不支持的预设版本或字重');
    const legacy=raw.version===1;
    if(!legacy&&typeof raw.compensateTexture!=='boolean')throw Error('纹理增益设置无效');
    const groups={};
    for(const id of Object.keys(labels)){
      const values=raw.groups?.[id];
      groups[id]=checked(legacy?{...values,fill:0}:values,fields);
    }
    return {version:2,groups,motion:checked(raw.motion,motion),weight:raw.weight,compensateTexture:legacy?false:raw.compensateTexture};
  }
  let saved=defaults();
  try{const raw=localStorage.getItem(key);if(raw)saved=decode(JSON.parse(raw))}catch{}
  let draft=decode(saved),mode='初始化中',group='home';
  const panel=document.createElement('aside');panel.id='materialPanel';panel.hidden=true;panel.setAttribute('aria-label','Material Lab');
  panel.innerHTML='<header><b lang="en">Material Lab</b><output id="materialMode"></output><button type="button" id="materialFold" aria-expanded="true">收起</button></header><section><nav><button data-place="home">首页</button><button data-place="days">Our Days.</button><button data-place="more">MORE</button></nav><label>组件 <select id="materialGroup"></select></label><label>保留原始折射与高光增益 <input type="checkbox" id="materialTexture"></label><div id="materialFields"></div><button id="materialGroupReset">恢复此组件默认值</button><details><summary>底栏动态与排版</summary><div id="materialMotion"></div><label>英文标题字重 <select id="materialWeight"><option>400</option><option>500</option></select></label><small id="weightProbe"></small></details><div class="material-actions"><button id="materialReset">恢复默认</button><button id="materialImport">导入</button><button id="materialExport">导出</button><input id="materialFile" type="file" accept="application/json,.json" hidden><button id="materialCancel">取消</button><button id="materialSave">保存</button></div><small role="status" id="materialNote"></small></section>';
  const legacy=document.querySelector('#materialLegacy');
  panel.querySelector('.material-actions').before(legacy);
  legacy.hidden=false;
  document.body.append(panel);
  const find=id=>panel.querySelector('#'+id);
  function apply(){
    const doc=document.documentElement,bar=document.querySelector('#tabbar'),m=draft.motion;
    doc.style.setProperty('--english-weight',draft.weight);
    for(const [k,value] of Object.entries({'--swell':m.swell,'--elasticity':m.stretch,'--snap-ms':m.snap,
      '--snap-ease':'cubic-bezier(.22,'+(1+m.spring*.85)+','+(.18+m.damping*.46)+',1)'}))bar.style.setProperty(k,value);
    for(const [id,g] of Object.entries(draft.groups)){
      for(const [k,v] of Object.entries({radius:g.radius+'px',shadow:g.shadow,shine:g.shine/100,blur:g.blur+'px',tint:g.tint/100,fill:g.fill/100,edge:g.edge/100,alpha:1-g.opacity/100,width:g.width+'px',angle:g.angle+'deg'}))
        doc.style.setProperty('--gm-'+id+'-'+k,v);
    }
    document.dispatchEvent(new Event('glass-material-change'));
  }
  function sliders(host,spec,values){
    host.replaceChildren();
    for(const [k,[name,min,max,step]] of Object.entries(spec)){
      const row=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');
      input.type='range';Object.assign(input,{min,max,step,value:values[k]});input.dataset.parameter=k;out.value=input.value;
      input.oninput=()=>{values[k]=Number(input.value);out.value=input.value;apply()};
      row.append(name,input,out);host.append(row);
    }
  }
  function updateMode(){
    find('materialMode').textContent=mode;
    find('materialTexture').disabled=mode.startsWith('CSS');
    panel.querySelectorAll('#materialFields input').forEach(input=>{
      input.disabled=mode.startsWith('CSS')&&['refract','dispersion','wobble'].includes(input.dataset.parameter);
      input.title=input.disabled?'需要 WebGL 壁纸采样':'';
    });
  }
  function refresh(){
    sliders(find('materialFields'),fields,draft.groups[group]);updateMode();sliders(find('materialMotion'),motion,draft.motion);
    find('materialTexture').checked=draft.compensateTexture;
    find('materialGroup').value=group;find('materialWeight').value=draft.weight;
  }
  for(const [id,name] of Object.entries(labels))find('materialGroup').add(new Option(name,id));
  find('materialGroup').onchange=e=>{group=e.target.value;refresh()};
  find('materialTexture').onchange=e=>{draft.compensateTexture=e.target.checked;apply()};
  find('materialWeight').onchange=e=>{draft.weight=Number(e.target.value);apply()};
  function probe(){
    const sample=document.createElement('canvas');sample.width=320;sample.height=45;const ctx=sample.getContext('2d');
    const render=w=>{ctx.clearRect(0,0,320,45);ctx.font=w+' 24px '+getComputedStyle(document.documentElement).getPropertyValue('--en');ctx.fillText('Our Days. · anniversary',2,32);return sample.toDataURL()};
    find('weightProbe').textContent=render(400)===render(500)?'本机字形样张：400 与 500 呈现相同。':'本机字形样张：400 与 500 可区分。';
  }
  function open(){
    if(panel.hidden){draft=decode(saved);refresh();find('materialNote').textContent='';panel.hidden=false}
    panel.classList.remove('folded');find('materialFold').textContent='收起';find('materialFold').setAttribute('aria-expanded','true');
    probe();apply();
  }
  document.addEventListener('click',e=>{if(e.target.closest('[data-material-lab]'))open()});
  panel.querySelector('nav').onclick=e=>{const n=e.target.dataset.place;if(n){go('home');if(n!=='home')go(n)}};
  find('materialFold').onclick=e=>{const folded=panel.classList.toggle('folded');e.target.textContent=folded?'展开':'收起';e.target.setAttribute('aria-expanded',!folded);apply()};
  find('materialGroupReset').onclick=()=>{draft.groups[group]=defaults().groups[group];refresh();apply();find('materialNote').textContent=labels[group]+'已恢复默认，保存后生效。'};
  find('materialReset').onclick=()=>{draft=defaults();refresh();apply()};
  find('materialCancel').onclick=()=>{draft=decode(saved);panel.hidden=true;apply()};
  find('materialSave').onclick=()=>{try{localStorage.setItem(key,JSON.stringify(draft));saved=decode(draft);panel.hidden=true;apply();toast('玻璃材质已保存')}catch{find('materialNote').textContent='存储失败，请先导出预设。'}};
  find('materialExport').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='glass-material.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)};
  find('materialImport').onclick=()=>find('materialFile').click();
  find('materialFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
    try{if(f.size>32768)throw Error('预设过大');const next=decode(JSON.parse(await f.text()));if(panel.hidden)return;draft=next;refresh();apply();find('materialNote').textContent='预设已试用，保存后生效。'}
    catch(err){find('materialNote').textContent='导入失败：'+err.message}};
  apply();
  return {get groups(){return draft.groups},get compensateTexture(){return draft.compensateTexture},setMode(value){mode=value;updateMode()},open};
})();
