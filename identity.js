// Versions are a separate backup collection. Only explicit activation changes the prompt.
(()=>{
  DATA.identities=[];
  const active=()=>DATA.identities.find(v=>v.active);
  $('#tabbar').insertAdjacentHTML('beforebegin',`<section class="page" id="page-identity"><div class="wrap">
  <div class="head"><button class="iconbtn glass" data-go="him" aria-label="返回"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
  <h2 id="identityName"></h2><button id="identityMenu" class="iconbtn glass" aria-label="人物档案菜单"><svg class="i" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button></div>
  <article id="identityReading"></article>
  <div id="identityEditor" class="sec glass" hidden><label class="f">第一人称草稿<textarea id="identityText"></textarea></label><details><summary>分层设定</summary><label class="f">性格与表达<textarea id="identityPersonality"></textarea></label><label class="f">关系与相处方式<textarea id="identityRelationship"></textarea></label><label class="f">虚拟生活与世界观<textarea id="identityWorld"></textarea></label><label class="f">共同经历（已确认）<textarea id="identityExperiences"></textarea></label><p>工具权限由连接设置管理。</p></details><label><input type="checkbox" id="identityMemory">生成时使用已授权身份场景的记忆</label><div class="btns"><button id="identityGenerate">生成草稿</button><button id="identitySave">保存为版本</button></div>
</div><div id="identityVersions" class="sec glass" hidden><label class="f">版本对照<select id="identityList"></select></label><p id="identityCompare"></p><p id="identityCurrent"></p><div class="btns"><button id="identityEdit">载入草稿</button><button id="identityUse">启用所选版本</button><button id="identityOff">恢复原有人设</button></div></div></div></section>`);
  function show(part){
    for(const id of ['identityEditor','identityVersions'])$('#'+id).hidden=id!==part;
    if(part)$('#'+part).scrollIntoView({block:'nearest'});
  }
  $('#identityMenu').onclick=()=>sheet([
    ['编辑与生成',()=>show('identityEditor')],['版本对照与恢复',()=>show('identityVersions')],
    ['编辑人物档案',()=>go('hprof')]
  ]);
  function render(){
    $('#identityReading').textContent=active()?.text||'尚未启用自我描述。';
    const list=$('#identityList');list.replaceChildren();
    for(const v of [...DATA.identities].reverse())list.add(new Option(new Date(v.at).toLocaleString()+(v.active?' · 使用中':''),v.id));
    $('#identityCurrent').textContent='当前启用：'+(describe(active())||'原有设定');list.onchange();
  }
  const layerFields={Personality:'性格与表达',Relationship:'关系',World:'虚构世界',Experiences:'共同经历'};
  const readLayers=()=>Object.fromEntries(Object.keys(layerFields).map(k=>[k,$('#identity'+k).value.trim()]));
  const describe=v=>v?[v.text,...Object.entries(v.layers||{}).filter(([k,text])=>layerFields[k]&&text).map(([k,text])=>layerFields[k]+'：'+text)].join('\n'):'';
  const selected=()=>DATA.identities.find(v=>v.id===$('#identityList').value);
  $('#identityList').onchange=()=>{$('#identityCompare').textContent=describe(selected())||'暂无版本'};
  async function write(versions){
    const expected=JSON.stringify(DATA.identities);
    try{
      const tx=DB.db.transaction('kv','readwrite'),store=tx.objectStore('kv');
      await new Promise((resolve,reject)=>{
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('版本已变化，请重新打开再操作'));
        const read=store.get('identities');read.onsuccess=()=>{
          if(JSON.stringify(read.result||[])!==expected){tx.abort();return}
          store.put(versions,'identities');
        };
      });
      DATA.identities=versions;render();return true;
    }catch(error){toast(error.message);return false}
  }
  $('#identitySave').onclick=async()=>{const text=$('#identityText').value.trim();if(text)await write([...DATA.identities,{id:uid(),at:Date.now(),text,layers:readLayers(),active:false}])};
  $('#identityEdit').onclick=()=>{const v=selected();if(v){show('identityEditor');$('#identityText').value=v.text;for(const k of Object.keys(layerFields))$('#identity'+k).value=v.layers?.[k]||''}};
  $('#identityUse').onclick=async()=>{const v=selected();if(v&&confirm('启用所选自我描述？')){if(await write(DATA.identities.map(x=>({...x,active:x.id===v.id}))))show(null)}};
  $('#identityOff').onclick=async()=>{if(confirm('恢复使用原有人设？')){if(await write(DATA.identities.map(x=>({...x,active:false}))))show(null)}};
  $('#identityGenerate').onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    const editor=$('#identityText'),before=editor.value;
    const memory=$('#identityMemory').checked?DATA.memory.filter(m=>m.scopes?.includes('identity')&&memoryReadable(m,'identity')).map(m=>m.text):[];
    try{const draft=await callAI('用第一人称写自我描述草稿。身份是 AI，人物背景属于虚构生活，关系沿用已有描述。不要声称拥有工具或设备权限。',[{role:'user',text:JSON.stringify({既有人设:S.persona,角色档案:S.himProfile,分层草稿:readLayers(),已启用描述:describe(active()),授权记忆:memory})}]);
      if(!draft.trim())throw Error('草稿为空');
      if(editor.value===before)editor.value=draft.trim();else toast('已保留你刚编辑的草稿');
    }
    catch(error){toast(error.message)}finally{button.disabled=false}
  };
  HOOKS.persona.push(()=>active()?'【Identity · 用户启用】'+describe(active())+'\n【能力边界】现实身份为 AI。虚拟经历属于角色世界，操作权限以本次请求提供的工具为准。':'');
  HOOKS.page.push(n=>{if(n==='identity'){show(null);render()}});
})();
