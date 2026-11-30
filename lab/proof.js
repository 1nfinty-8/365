// Loaded only by the synthetic preview builder. All choices live in this document.
(()=>{
  const home=document.querySelector('#page-home'),bar=document.querySelector('#tabbar');
  const opener=document.createElement('button');
  opener.id='proofOpen';opener.type='button';opener.textContent='Aa';opener.setAttribute('aria-label','字体与透镜实验室');
  opener.textContent='首页光学与字体对照';
  HOOKS.ready.push(()=>document.querySelector('#lkSec')?.append(opener));
  const dialog=document.createElement('dialog');dialog.id='proof';dialog.setAttribute('aria-labelledby','proofTitle');
  dialog.innerHTML=`<header><h2 id="proofTitle">Typography Lab</h2><button id="proofClose">返回首页</button></header>
    <div class="proofControls">
    <label>首页壁纸 <select id="proofWall"><option value="">当前背景</option><option value="light">浅色</option><option value="dark">深色</option><option value="solid">纯色</option><option value="stripes">高对比条纹</option><option value="sample">复杂壁纸 · 样图</option><option value="custom" disabled>本地图片</option></select></label>
    <label>本地壁纸 <input type="file" accept="image/*" id="proofImage"></label>
    <label>光学模式 <select id="opticsMode"><option value="gl">WebGL</option><option value="css">CSS 对照</option></select></label><output id="opticsStatus"></output>
    <label>数字排版 <select id="digitVersion"><option value="original">原版 64d6908 · 当前默认</option><option value="r2">上一轮 6a0eea8</option></select></label><label>首页字体 <select id="proofFont"><option value="">原版系统衬线</option></select></label>
    </div><p id="proofStatus" role="status"></p><details><summary>底座与透镜 · CSS 参数</summary><div id="proofTuning"></div></details>
    <section id="numberComparison"><h3>同机数字对照</h3><small>原版 64d6908 · 本轮恢复</small><p class="days">365 · 228</p><small>上一轮 6a0eea8</small><p class="previousDigits">365 · 228</p></section><div id="proofSamples"></div>`;
  document.body.append(dialog);
  const find=id=>dialog.querySelector('#'+id);
  const fonts=[
    ['GFS Didot','gfsdidot.ttf'],['Bodoni Moda','bodoni.woff'],['Cormorant Garamond','cormorantgaramond.ttf'],
    ['Libre Caslon Display','librecaslondisplay.ttf'],['Playfair Display','playfairdisplay.ttf'],['Prata','prata.ttf']
  ];
  const digits='0123456789',lines=[digits,'365','228','365 · infinity','About him.','Our Days.','MORE','365 · 一封写给明天的信'];
  const select=find('proofFont'),status=find('proofStatus');
  let started=false,imageUrl='';
  async function load(family,file,sample){
    const face=new FontFace(family,'url("lab/fonts/'+file+'")',{weight:'400'});
    document.fonts.add(face);
    const matches=await document.fonts.load('400 32px "'+family+'"',sample);
    if(!matches.includes(face)||face.status!=='loaded'||!document.fonts.check('400 32px "'+family+'"',sample))
      throw Error('字体未就绪');
  }
  function apply(){
    if(select.value)home.style.setProperty('--proof-face','"'+select.value+'"');
    else home.style.removeProperty('--proof-face');
    status.textContent=select.value?'首页试排 · '+select.selectedOptions[0].textContent:'首页使用原版系统衬线';
  }
  select.onchange=apply;
  find('digitVersion').onchange=e=>{home.dataset.digitVersion=e.target.value;select.value='';apply()};
  function samples(){
    if(started)return;started=true;
    const song=load('ProofSong','song.woff','一封写给明天的信').then(()=>true,()=>false);
    for(const [index,[name,file]] of fonts.entries()){
      const family='ProofLatin'+index;
      const article=document.createElement('article'),title=document.createElement('h3'),note=document.createElement('small');
      title.textContent=name;note.textContent='加载中';article.append(title,note);find('proofSamples').append(article);
      const option=new Option(name,family);option.disabled=true;select.add(option);
      Promise.all([load(family,file,lines.slice(0,7).join('')),song]).then(([,hasSong])=>{
        option.disabled=false;note.textContent='已加载本地字库'+(hasSong?' · 中文宋体已加载':' · 中文组件加载失败');
        const specimens=document.createElement('div');specimens.className='specimen';specimens.style.fontFamily='"'+family+'", ProofSong, serif';
        for(const line of (hasSong?lines:lines.slice(0,-1))){const row=document.createElement('p');row.textContent=line;specimens.append(row)}
        const use=document.createElement('button');use.textContent='在首页试排';use.onclick=()=>{select.value=family;apply();dialog.close();go('home')};
        article.append(specimens,use);
      }).catch(()=>{note.textContent='加载失败 · 样张不可用'});
    }
  }
  const tuning=[
    ['底座边缘','--base-edge',0,.5,.01],['底座阴影','--base-shadow',0,.2,.005],
    ['静止透镜边缘','--idle-edge',0,.45,.01],['静止透镜阴影','--idle-shadow',0,.16,.005],
    ['动态边缘高光','--moving-edge',0,.8,.01],['动态色散','--dispersion',0,.5,.01],
    ['按压隆起','--swell',1,1.24,.01],['拖动拉伸','--elasticity',0,.4,.01],['吸附毫秒','--snap-ms',100,500,10]
  ];
  for(const [label,key,min,max,step] of tuning){
    const row=document.createElement('label'),slider=document.createElement('input'),output=document.createElement('output');
    slider.type='range';Object.assign(slider,{min,max,step,value:getComputedStyle(bar).getPropertyValue(key).trim()});
    output.value=slider.value;slider.oninput=()=>{bar.style.setProperty(key,slider.value);output.value=slider.value};
    row.append(label,slider,output);find('proofTuning').append(row);
  }
  const wall=find('proofWall');
  let customTones=['light','light'];
  function tones(img){
    const canvas=document.createElement('canvas');canvas.width=9;canvas.height=16;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,9,16);
    return [7,14].map(y=>{
      const pixels=ctx.getImageData(1,y,7,1).data;let light=0;
      for(let i=0;i<pixels.length;i+=4)light+=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])/7;
      return light>144?'light':'dark';
    });
  }
  wall.onchange=()=>{
    document.documentElement.dataset.proofWall=wall.value;
    const pair=wall.value==='custom'?customTones:wall.value==='sample'?['light','dark']:[wall.value,wall.value];
    home.dataset.proofTone=pair[0];bar.dataset.proofTone=pair[1];
  };
  let revision=0;
  find('proofImage').onchange=async event=>{
    const file=event.target.files[0],request=++revision;if(!file)return;
    const url=URL.createObjectURL(file),img=new Image();img.src=url;
    try{
      await img.decode();if(request!==revision){URL.revokeObjectURL(url);return}
      customTones=tones(img);if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=url;
      document.documentElement.style.setProperty('--proof-image','url("'+url+'")');
      wall.querySelector('[value=custom]').disabled=false;wall.value='custom';wall.onchange();
    }catch{URL.revokeObjectURL(url);status.textContent='图片未能解码'}
  };
  opener.onclick=()=>{samples();dialog.showModal()};
  find('proofClose').onclick=()=>{dialog.close();go('home')};
  const params=new URLSearchParams(location.search);
  const renderer=find('opticsMode');renderer.value=params.get('renderer')==='css'?'css':'gl';
  renderer.onchange=()=>document.dispatchEvent(new CustomEvent('glass-renderer',{detail:renderer.value}));
  find('opticsStatus').textContent='实际渲染 · '+(document.documentElement.dataset.optics||'初始化中');

  if(['light','dark','sample','stripes','solid'].includes(params.get('wall'))){wall.value=params.get('wall');wall.onchange()}
  if(params.has('typeLab'))opener.click();
})();
