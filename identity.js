// Versions are a separate backup collection. Only explicit activation changes the prompt.
(()=>{
  DATA.identities=[];
  const active=()=>DATA.identities.find(v=>v.active);
  $('#himGrid').insertAdjacentHTML('beforeend','<button class="card glass" data-go="identity">我是谁</button>');
  $('#tabbar').insertAdjacentHTML('beforebegin',`<section class="page" id="page-identity"><div class="wrap"><div class="head"><button class="iconbtn glass" data-go="him" aria-label="返回">‹</button><h2>我是谁</h2></div>
  <div class="sec glass"><label class="f">第一人称草稿<textarea id="identityText"></textarea></label><label><input type="checkbox" id="identityMemory">生成时使用已授权身份场景的记忆</label><div class="btns"><button id="identityGenerate">生成草稿</button><button id="identitySave">保存为版本</button></div>
  <label class="f">版本对照<select id="identityList"></select></label><p id="identityCompare"></p><p id="identityCurrent"></p><div class="btns"><button id="identityEdit">载入草稿</button><button id="identityUse">启用所选版本</button><button id="identityOff">停用</button></div></div></div></section>`);
  function render(){
    const list=$('#identityList');list.replaceChildren();
    for(const v of [...DATA.identities].reverse())list.add(new Option(new Date(v.at).toLocaleString()+(v.active?' · 使用中':''),v.id));
    $('#identityCurrent').textContent='当前启用：'+(active()?.text||'原有设定');list.onchange();
  }
  const selected=()=>DATA.identities.find(v=>v.id===$('#identityList').value);
  $('#identityList').onchange=()=>{$('#identityCompare').textContent=selected()?.text||'暂无版本'};
  async function write(versions){await DB.set('identities',versions);DATA.identities=versions;render()}
  $('#identitySave').onclick=async()=>{const text=$('#identityText').value.trim();if(text)await write([...DATA.identities,{id:uid(),at:Date.now(),text,active:false}])};
  $('#identityEdit').onclick=()=>{const v=selected();if(v)$('#identityText').value=v.text};
  $('#identityUse').onclick=async()=>{const v=selected();if(v)await write(DATA.identities.map(x=>({...x,active:x.id===v.id})))};
  $('#identityOff').onclick=()=>write(DATA.identities.map(x=>({...x,active:false})));
  $('#identityGenerate').onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    const memory=$('#identityMemory').checked?DATA.memory.filter(m=>m.scopes?.includes('identity')&&memoryReadable(m,'identity')).map(m=>m.text):[];
    try{$('#identityText').value=await callAI('用第一人称写自我描述草稿。身份是 AI，人物背景属于虚构生活，关系沿用已有描述。不要声称拥有工具或设备权限。',[{role:'user',text:JSON.stringify({既有人设:S.persona,角色档案:S.himProfile,已启用描述:active()?.text,授权记忆:memory})}])}
    catch(error){toast(error.message)}finally{button.disabled=false}
  };
  HOOKS.persona.push(()=>active()?'【Identity · 用户启用】'+active().text+'\n【能力边界】现实身份为 AI。虚拟经历属于角色世界，操作权限以本次请求提供的工具为准。':'');
  HOOKS.page.push(n=>{if(n==='identity')render()});
})();
