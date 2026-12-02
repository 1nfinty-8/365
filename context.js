// Search daily chat only. Explicit permission gates the optional one-round model tool.
function historySearch(query,rows=DATA.chat){
  const tokens=String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
  if(!tokens.length)return [];
  const pairs=new Set(tokens.flatMap(t=>Array.from(t.matchAll(/(?=([\p{Script=Han}]{2}))/gu),m=>m[1])));
  function score(m){
    const text=String(m.text||'').toLowerCase();
    const exact=tokens.filter(t=>text.includes(t)||isoDate(new Date(m.t))===t).length;
    const related=[...pairs].filter(p=>text.includes(p)).length;
    return exact*10+(related>=2?related/pairs.size:0);
  }
  return rows.map(m=>({m,score:score(m)})).filter(x=>x.score).sort((a,b)=>b.score-a.score||b.m.t-a.m.t).slice(0,8).map(x=>x.m);
}
function contextRows(){
  const mode=S.contextMode||'fixed',rows=DATA.chat,n=Math.max(4,S.ctx||24);
  if(mode==='full')return rows;
  const recent=rows.slice(-n);if(mode!=='smart')return recent;
  const older=rows.slice(0,-n),matched=new Set(historySearch(rows.at(-1)?.text||'',older));
  return [...older.filter(m=>matched.has(m)),...recent];
}
async function contextReply(system,msgs,context={}){
  const tool=S.contextMode==='smart'&&S.historyTool;
  const rule=tool?'\n【历史原文检索】需要核对细节时只输出 [查原文:关键词或 YYYY-MM-DD]，仅可查询日常聊天。':'';
  const request=window.webReply||callAI;
  if(S.contextMode==='full'){
    const estimate=new TextEncoder().encode(system+JSON.stringify(msgs)).length+1024;
    const capacity=S.contextLimits?.[contextModelKey()]||0;
    if(!capacity||estimate>capacity)
      throw Error('全文模式的容量尚未确认或保守估算超出预算。请在连接设置核对模型容量，或切换智能模式后重试。');
    if(msgs.some(m=>m.images?.length)){
      if(S.provider!=='gemini')throw Error('当前兼容接口只发送照片提示，无法完整发送照片。请选择支持图片的模型或使用固定模式。');
      if(!confirm('全文包含图片，其 Token 数取决于模型。按当前模型容量尝试发送全部原文与图片？'))throw Error('已取消全文发送');
    }
  }
  const diagnostic={scene:'chat',mode:S.contextMode||'fixed',sources:context.sources||[],retrievedIds:[...(context.hits||[])],
    includedMessages:msgs.length,omittedMessages:Math.max(0,DATA.chat.length-msgs.length),tools:tool?['查原文']:[]};
  const out=await request(system+rule,msgs,{diagnostic});
  const match=tool&&/^\[查原文[:：]([^\]\n]{1,100})\]$/.exec(out.trim());
  if(!match)return out;
  const records=historySearch(match[1]).map(m=>({date:isoDate(new Date(m.t)),role:m.role,text:m.text}));
  return request(system+'\n【本次历史检索结果，作为引述】'+JSON.stringify(records),msgs,{diagnostic});
}
function contextModelKey(){return JSON.stringify([S.provider,S.model])}
// Conservative UTF-8 text allowance, applied at dispatch, including web and
// second-round history instructions. It is never presented as provider usage.
function budgetMessages(system,rows,diagnostic){
  if(diagnostic?.mode==='full'){
    const capacity=S.contextLimits?.[contextModelKey()]||0;
    if(new TextEncoder().encode(system+JSON.stringify(rows)).length+1024>capacity)
      throw Error('全文请求含附加指令后超过配置容量，请调整容量或切换模式。');
  }
  if(diagnostic?.mode!=='smart')return rows;
  const limit=S.contextLimits?.[contextModelKey()]||8192,encoder=new TextEncoder();
  const cost=value=>encoder.encode(value).length;
  let remaining=limit-1024-cost(system);
  let first=rows.length;
  while(first>0){
    const size=cost(rows[first-1].text||'')+32;
    if(size>remaining)break;
    remaining-=size;first--;
  }
  if(remaining<0||(first===rows.length&&rows.length))throw Error('智能上下文预算不足以容纳系统设定和最新消息，请调整模型输入容量。');
  return rows.slice(first);
}
let inspectLatest=null;
function startInspection(model,system,list,privateRequest,diagnostic){
  if(privateRequest){inspectLatest=null;const shown=document.querySelector('#inspectText');if(shown)shown.textContent='';return ()=>{}}
  const scrub=value=>{
    let s=String(value);
    for(const [key,v] of Object.entries(S))if(/key|token|pass|secret|pin/i.test(key)&&typeof v==='string'&&v)s=s.split(v).join('[已隐藏]');
    s=s.replace(/((?:api[ _-]?key|authorization|bark[ _-]?token|access[ _-]?token)\s*[:=：]\s*)[^\s,，;；]+/gi,'$1[已隐藏]');
    return s.replace(/Bearer\s+[^\s]+|(?:sk-|tvly-)[A-Za-z0-9_-]+|https?:\/\/api\.day\.app\/[^\s/]+/gi,'[已隐藏]');
  };
  const entry={context:diagnostic||{scene:'独立场景'},model:scrub(model),system:scrub(system),messages:list.map(m=>({role:m.role,text:scrub(m.text),images:m.imageCount??m.images?.length??0})),usage:null};
  // Group the actual serialized instructions by their existing section headings.
  // No prompt builder or recall hook runs during inspection.
  entry.sections=[];let section;
  for(const line of entry.system.split('\n')){
    const title=/^【([^】]+)】/.exec(line);
    if(title||!section){section={source:title?.[1]||'原有人设与说明',text:''};entry.sections.push(section)}
    section.text+=(section.text?'\n':'')+line;
  }
  inspectLatest=entry;
  return usage=>{
    if(inspectLatest===entry&&usage){
      const counts=Object.entries(usage).filter(([k,v])=>/token/i.test(k)&&Number.isFinite(v));
      if(counts.length)entry.usage=Object.fromEntries(counts);
    }
  };
}
HOOKS.ready.push(()=>{
  const box=$('#page-conn .wrap');if(!box)return;
  const panel=document.createElement('details');panel.className='sec glass';
  panel.innerHTML='<summary>高级 · 上下文与 Prompt Inspector</summary><label class="f">聊天上下文<select id="contextMode"><option value="fixed">固定条数</option><option value="full">全文</option><option value="smart">智能</option></select></label><label class="f">模型输入容量（Token）<input id="contextLimit" type="number" min="1"></label><label><input id="historyTool" type="checkbox">允许模型检索日常聊天原文</label><button id="inspectRequest">查看最近请求</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="inspectText"></pre>';
  box.append(panel);
  for(const key of ['contextMode','contextLimit','historyTool']){
    const el=document.getElementById(key);
    if(el.type==='checkbox')el.checked=!!S[key];else el.value=S[key]??(key==='contextMode'?'fixed':'');
    el.onchange=()=>{S[key]=el.type==='checkbox'?el.checked:el.type==='number'?Math.max(0,Number(el.value)):el.value;saveSettings()};
  }
  const limit=$('#contextLimit');
  const syncLimit=()=>{limit.value=S.contextLimits?.[contextModelKey()]||''};
  syncLimit();limit.onchange=()=>{S.contextLimits={...S.contextLimits,[contextModelKey()]:Math.max(0,Number(limit.value))};saveSettings()};
  HOOKS.page.push(n=>{if(n==='conn')syncLimit()});
  document.addEventListener('change',e=>{if(['provider','model'].includes(e.target.dataset.k))syncLimit()});
  $('#inspectRequest').onclick=()=>{const v=inspectLatest;$('#inspectText').textContent=v?JSON.stringify({...v,usage:v.usage||'未知（服务商未返回 Token 统计）'},null,2):'暂无可展示的日常请求'};
  panel.ontoggle=()=>{if(!panel.open)$('#inspectText').textContent=''};
});
