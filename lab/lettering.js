// Synthetic preview only. Faces and page-local choices live for this visit.
(()=>{
  const panel=document.createElement('dialog');panel.id='lettering';
  panel.setAttribute('aria-labelledby','letteringTitle');
  panel.innerHTML='<header><h2 id="letteringTitle">排版对照</h2><button id="letterClose">关闭</button></header><section><h3>MORE · 中文标题</h3><label>原生中文 <span class="native">私人收藏</span></label><label>宋体 <span class="songSample"></span></label><select id="moreLetter" aria-label="MORE 中文标题"><option>原生中文</option><option disabled>宋体</option></select><button data-open="more">查看 MORE</button></section><section><h3>MOI / 我的</h3><label>原版 <span class="native">我的</span></label><label>宋体 <span class="songSample"></span></label><label>英文衬线 <span lang="en">MOI</span></label><select id="meLetter" aria-label="我的标题"><option>原版</option><option disabled>宋体</option><option>MOI</option></select><button data-open="me">查看我的</button></section><section><h3>签名试排</h3><div id="signatureList"></div><button id="clearSignature">恢复原版签名</button></section>';
  document.body.append(panel);
  const lookup=id=>panel.querySelector('#'+id),root=document.documentElement;
  let started=false;
  async function load(family,file,sample){
    const face=new FontFace(family,'url("lab/fonts/'+file+'")');document.fonts.add(face);
    const matches=await document.fonts.load('24px '+family,sample);
    if(!matches.includes(face)||face.status!=='loaded')throw Error('未能加载字库');
  }
  function start(){
    if(started)return;started=true;
    load('MoreSong','more-song.woff','私人收藏我的').then(()=>{
      const samples=panel.querySelectorAll('.songSample');samples[0].textContent='私人收藏';samples[1].textContent='我的';
      for(const id of ['moreLetter','meLetter'])lookup(id).options[1].disabled=false;
    }).catch(()=>panel.querySelectorAll('.songSample').forEach(s=>s.textContent='字库未加载'));
    for(const [name,file] of [['Pinyon Script','pinyonscript'],['Mrs Saint Delafield','mrssaintdelafield'],['Allura','allura'],['Parisienne','parisienne']]){
      const row=document.createElement('div'),label=document.createElement('small'),sample=document.createElement('span'),use=document.createElement('button');
      row.className='scriptSample';label.textContent=name;use.textContent='首页试排';use.disabled=true;row.append(label,sample,use);lookup('signatureList').append(row);
      const family='Signature'+file;
      load(family,file+'.ttf','luv is infinity.').then(()=>{sample.style.fontFamily=family;sample.textContent='luv is infinity.';use.disabled=false}).catch(()=>{sample.textContent='字库未加载'});
      use.onclick=()=>{root.style.setProperty('--signature-proof',family);panel.close();go('home')};
    }
  }
  function open(){start();panel.showModal()}
  HOOKS.ready.push(()=>{
    const button=document.createElement('button');button.id='letterOpen';button.className='pill ghost';button.textContent='MORE、我的与签名试排';
    document.querySelector('#lkSec')?.append(button);button.onclick=open;
    if(new URLSearchParams(location.search).has('lettering'))open();
  });
  lookup('moreLetter').onchange=e=>{root.classList.toggle('proof-more-song',e.target.selectedIndex===1)};
  lookup('meLetter').onchange=e=>{
    const index=e.target.selectedIndex;root.classList.toggle('proof-me-song',index===1);root.classList.toggle('proof-me-en',index===2);
    document.querySelector('#page-me .head h2').textContent=index===1?'我的':index===2?'MOI':'Moi';
  };
  panel.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{panel.close();go(b.dataset.open)});
  lookup('letterClose').onclick=()=>panel.close();
  lookup('clearSignature').onclick=()=>{root.style.removeProperty('--signature-proof');panel.close();go('home')};
})();
