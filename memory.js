/* ===== 365 · memory.js · 记忆：分层、待确认、未完成的事、只想起相关的、自动记 todo ===== */
(()=>{
if(!Array.isArray(DATA.memory))DATA.memory=[];
if(!Array.isArray(DATA.mcand))DATA.mcand=[];
Object.assign(DEFAULT,{memAuto:true,memUpTo:0});
const LAY=[['core','核心'],['long','长期'],['short','短期']];
const lname=k=>(LAY.find(x=>x[0]===k)||LAY[1])[1];
const DAY=864e5,COOL=6*36e5;
const arr=v=>Array.isArray(v)?v:[];
const save=()=>saveData('memory');
const on=m=>m.on!==false;
const expiresAt=m=>m.exp??(Number.isFinite(m.t)?m.t+30*DAY:Infinity);
const expired=m=>m.layer==='short'&&expiresAt(m)<=Date.now()&&!(m.unresolved&&!m.resolved);
const live=m=>on(m)&&!m.resolved&&!expired(m);
const readable=(m,scene)=>live(m)&&(!['secret','dream'].includes(m.source)||scene==='secret')&&(scene!=='secret'||m.scopes?.includes('secret'))&&(m.scopes==null||Array.isArray(m.scopes)&&m.scopes.includes(scene));
window.memoryReadable=readable;
const tier=m=>m.layer||'core';
function extraction(raw){
  const j=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
  const text=x=>typeof x==='string'&&x.trim().length>0;
  const date=x=>x===''||typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&isoDate(parseDate(x))===x;
  if(!j||!Array.isArray(j.memories)||j.memories.length>5||!j.memories.every(x=>x&&text(x.text)&&['long','short'].includes(x.layer)&&typeof x.unresolved==='boolean'&&Number.isFinite(x.confidence)&&x.confidence>=0&&x.confidence<=1)
    ||!Array.isArray(j.todos)||!j.todos.every(x=>x&&text(x.text)&&date(x.date)&&(x.time===''||typeof x.time==='string'&&/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(x.time)))
    ||!Array.isArray(j.resolved)||!j.resolved.every(text))throw new Error('整理结果格式无效，进度已保留');
  return j;
}
let editing=null,layer='long',busy=false,ready=false,lastRun=0,lastTodo=null;

document.head.insertAdjacentHTML('beforeend',`<style>
.mm-un{display:inline-block;font-weight:500;font-size:11px;color:var(--acct);background:var(--accent);border-radius:99px;padding:0 7px;margin-right:6px;vertical-align:1px;font-family:var(--cn)}
.mm-cb{display:flex;gap:8px;margin-top:10px}
.mm-cb .pill{padding:6px 16px}
</style>`);
$('#mmTabs').innerHTML='';

/* ---------- 中文双字组：判断像不像、有没有关 ---------- */
const STOP=new Set('我们 你们 他们 什么 怎么 这个 那个 就是 可以 没有 不是 一个 一下 觉得 知道 现在 今天 然后 因为 所以 还是 真的 小狗 宝宝 已经 时候 自己 这样 那么 但是 如果 还有 不要 不会 有点 一点 哈哈'.split(' '));
function bg(s){s=String(s||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');const o=new Set(),H=S.hisName||'';
  for(let i=0;i<s.length-1;i++){const x=s.slice(i,i+2);if(!STOP.has(x)&&!H.includes(x))o.add(x)}return o}
function sim(a,b){if(!a.size||!b.size)return 0;let n=0;for(const x of a)if(b.has(x))n++;return n/Math.min(a.size,b.size)}
const normalized=t=>String(t).normalize('NFKC').replace(/[\s。，！？]+/g,'').toLowerCase();
const dup=(t,L)=>L.some(m=>normalized(t)===normalized(m.text));
const related=(t,L)=>L.some(m=>sim(bg(t),bg(m.text))>=.6);
function mk(o){const t=Date.now();return {decayAt:t,history:[{at:t,type:'形成',weight:1,layer:o.layer||'long'}],nature:'unspecified',source:o.src==='me'?'manual':'chat',occurredAt:null,importedAt:null,id:uid(),on:true,t,weight:1,hits:0,layer:'long',...o,exp:o.layer==='short'?t+30*DAY:null}}

/* ---------- 显示 ---------- */
function item(m){const un=m.unresolved&&!m.resolved;
  return `<div class="mm-item glass${on(m)?'':' off'}" data-mm="${m.id}"><div class="mm-l"><div class="mm-text">${un?'<b class="mm-un">未完成</b>':''}${esc(m.text)}</div>
  <div class="mm-meta">${lname(tier(m))} · ${dotDate(new Date(m.t))}${m.src==='him'?' · '+esc(S.hisName)+'记的':''}${m.layer==='short'&&m.exp&&!m.resolved?' · '+Math.max(0,Math.ceil((m.exp-Date.now())/DAY))+' 天后忘记':''}${m.resolved?' · 已解决':''}</div></div>
  <details data-curve><summary>Memory Curve</summary></details><button class="mm-sw${on(m)?' on':''}" data-mmsw="${m.id}" aria-label="开关"></button></div>`}
function cand(c){return `<div class="mm-item glass" data-mc="${c.id}"><div class="mm-l"><div class="mm-text">${esc(c.text)}</div>
  <div class="mm-meta">${lname(c.layer)}${c.unresolved?' · 未完成':''} · ${esc(S.hisName)}拿不准，要你点头</div>
  <div class="mm-cb"><button class="pill" data-mca="ok">记住</button><button class="pill ghost" data-mca="no">不要</button></div></div></div>`}
function render(){
  const L=[...DATA.memory].sort((a,b)=>b.t-a.t),core=L.filter(m=>tier(m)==='core'&&live(m)).length,nc=DATA.mcand.length;
  $('#mmStat').innerHTML=L.length||nc?`一共 ${L.length} 条 · 核心 ${core} 条 · 按读取范围和相关性想起${nc?`<br><span class="mm-warn">有 ${nc} 条等你确认</span>`:''}`:`${esc(S.hisName)}要记住的事，都写在这里。`;
  const sec=(t,xs,f)=>xs.length?`<div class="mm-h">${t}</div>`+xs.map(f).join(''):'';
  $('#mmList').innerHTML=(sec('待确认',DATA.mcand,cand)
    +sec('核心',L.filter(m=>tier(m)==='core'&&!m.resolved),item)
    +sec('还没完成的事',L.filter(m=>tier(m)!=='core'&&m.unresolved&&!m.resolved),item)
    +sec('长期',L.filter(m=>m.layer==='long'&&!m.unresolved&&!m.resolved),item)
    +sec('短期',L.filter(m=>m.layer==='short'&&!expired(m)&&!m.unresolved&&!m.resolved),item)
    +sec('已淡忘 · 归档',L.filter(m=>expired(m)&&!m.resolved),item)
    +sec('已解决',L.filter(m=>m.resolved),item))
    ||'<div class="empty">这里还空着<br>点「＋ 记一条」，或者等他从聊天里自己记</div>';
  $('#mmSum').textContent=busy?`${S.hisName}在翻你们的聊天…`:`✦ 整理记忆 · 自动${S.memAuto===false?'关':'开'}`}

/* ---------- 新建 / 编辑 ---------- */
$('#mmCat').innerHTML=LAY.map(([k,n])=>`<button data-c="${k}">${n}</button>`).join('');
$('#mmCat').closest('.f').querySelector('span').textContent='放在哪一层';
$('#mmCat').closest('.f').insertAdjacentHTML('afterend','<label class="chk"><input type="checkbox" id="mmUn"><span>这是一件还没完成的事（在等的、担心的、答应过的）</span></label><p class="hint" style="color:var(--sys-sub)">核心：每次都记着。长期：聊到相关的才想起来。短期：30 天后忘记。</p>');
const fields=document.createElement('div');
fields.innerHTML='<label class="f"><span>内容性质</span><select id="memNature"><option value="unspecified">未标注</option><option value="interaction">现实互动</option><option value="reported">用户陈述</option><option value="fiction">共同剧情</option><option value="world">角色世界观</option></select></label><fieldset id="memScopes"><legend>允许读取</legend></fieldset>';
$('#mmText').closest('.f').after(fields);
const scopes={identity:'身份草稿',chat:'日常聊天',secret:'秘密空间',gift:'礼物',push:'后台推送',call:'通话',daily:'主动消息',extract:'整理记忆',other:'其他功能'};
for(const [key,label] of Object.entries(scopes)){
  const item=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.value=key;item.append(box,label);$('#memScopes').append(item);
}
function setLayer(k){layer=k;$$('#mmCat button').forEach(b=>b.classList.toggle('on',b.dataset.c===k))}
$('#mmCat').onclick=e=>{const b=e.target.closest('[data-c]');if(b)setLayer(b.dataset.c)};
function openForm(m){editing=m||null;$('#mmTitle').textContent=m?'改一改':'记一条';
  $('#mmText').value=m?.text||'';setLayer(m?tier(m):'long');$('#memNature').value=m?.nature||'unspecified';for(const box of $$('#memScopes input'))box.checked=m?.scopes?m.scopes.includes(box.value):!['identity','secret'].includes(box.value);$('#mmUn').checked=!!m?.unresolved;openModal('mmModal')}
$('#mmAdd').onclick=()=>openForm();
$('#mmSave').onclick=async()=>{const text=$('#mmText').value.trim();if(!text)return toast('写一句要记住的事');
  const un=$('#mmUn').checked,was=editing;
  if(was&&(tier(was)!==layer||!!was.unresolved!==un)){was.decayAt=Date.now();event({...was,layer,history:was.history??=[]},'手动调整',was.decayAt)}
  if(was)Object.assign(was,{text,layer,unresolved:un,exp:layer==='short'?(was.exp||Date.now()+30*DAY):null});
  else DATA.memory.push(mk({text,layer,unresolved:un,src:'me'}));
  Object.assign(was||DATA.memory.at(-1),{nature:$('#memNature').value,scopes:[...$$('#memScopes input:checked')].map(el=>el.value)});
  await save();closeModal('mmModal');render();toast(was?'改好了':'记住了 ♡')};

/* ---------- 列表操作 ---------- */
$('#mmList').addEventListener('toggle',e=>{
  const d=e.target;if(!d.matches('[data-curve]')||!d.open||d.children.length>1)return;
  const m=DATA.memory.find(x=>x.id===d.closest('[data-mm]').dataset.mm);
  if(m)d.insertAdjacentHTML('beforeend',curve(m));
},true);
$('#mmList').onclick=async e=>{
  if(e.target.closest('details'))return;
  const s=e.target.closest('[data-mmsw]');
  if(s){const m=DATA.memory.find(x=>x.id===s.dataset.mmsw);if(!m)return;m.on=!on(m);await save();render();
    toast(on(m)?`${S.hisName}记起来了`:`${S.hisName}暂时不记得这条了`);return}
  const a=e.target.closest('[data-mca]');
  if(a){const c=DATA.mcand.find(x=>x.id===a.closest('[data-mc]').dataset.mc);if(!c)return;
    const accept=a.dataset.mca==='ok';
    const candidates=DATA.mcand.filter(x=>x!==c);
    const memories=accept&&!DATA.memory.some(m=>m.id===c.id)?[...DATA.memory,mk({...c,src:'him'})]:DATA.memory;
    try{
      const tx=DB.db.transaction('kv','readwrite'),store=tx.objectStore('kv');
      await new Promise((resolve,reject)=>{
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('记忆已变化，请重新打开后确认'));
        const diskMemory=store.get('memory'),diskCandidates=store.get('mcand');
        const expectedMemory=JSON.stringify(strip(DATA.memory)),expectedCandidates=JSON.stringify(strip(DATA.mcand));
        diskCandidates.onsuccess=()=>{
          if(JSON.stringify(diskMemory.result||[])!==expectedMemory||JSON.stringify(diskCandidates.result||[])!==expectedCandidates){tx.abort();return}
          if(accept)store.put(strip(memories),'memory');
          store.put(strip(candidates),'mcand');
        };
      });
      DATA.mcand=candidates;DATA.memory=memories;render();if(accept)toast('记住了 ♡');
    }catch(error){toast(error.message)}
    return}
  const c=e.target.closest('[data-mm]');if(!c)return;
  const m=DATA.memory.find(x=>x.id===c.dataset.mm);if(!m)return;
  const acts=[['编辑',()=>openForm(m)]];
  LAY.filter(x=>x[0]!==m.layer).forEach(([k,n])=>acts.push([`移到${n}`,async()=>{m.layer=k;m.decayAt=Date.now();event(m,'手动更改层级',m.decayAt);m.exp=k==='short'?Date.now()+30*DAY:null;await save();render()}]));
  if(m.unresolved)acts.push([m.resolved?'标回没完成':'标为已解决',async()=>{m.decayAt=Date.now();m.resolved=!m.resolved;m.resolvedAt=m.resolved?Date.now():null;await save();render();toast(m.resolved?'解决了 ♡':'标回去了')}]);
  else acts.push(['标成还没完成的事',async()=>{m.unresolved=true;m.resolved=false;await save();render()}]);
  acts.push(['复制',()=>navigator.clipboard?.writeText(m.text).then(()=>toast('已复制'))],
    ['删除这条记忆',async()=>{if(!confirm('删除这条记忆？'))return;DATA.memory=DATA.memory.filter(x=>x!==m);await save();render()}]);
  sheet(acts)};
$('#mmSum').onclick=()=>sheet([['现在整理一次',()=>run(true)],
  [S.memAuto===false?'打开自动整理':'关掉自动整理',()=>{S.memAuto=S.memAuto===false;saveSettings();render();toast(S.memAuto?'自动整理打开了':'自动整理关掉了')}]]);

/* ---------- 从聊天里整理：记忆 + todo + 已解决 ---------- */
const TODO_RE=/明天|后天|今晚|下周|周[一二三四五六日天]|星期|号前|点前|之前|截止|ddl|deadline|要交|得交|考试|作业|报告|记得|别忘|提醒我|预约|要去|得去/i;
async function run(force){
  if(busy||!S.apiKey)return;if(!force&&S.memAuto===false)return;
  const P=pendingBatch('memProgress',S.memUpTo,m=>m.text&&!m.call&&!m.missed).slice(0,30);
  if(!P.length){if(force)toast('最近没有新的聊天');return}
  markBatch(P,'memProgress');
  busy=true;lastRun=Date.now();render();
  try{
    const now=new Date();
    const have=DATA.memory.filter(m=>readable(m,'extract')).slice(-40).map(m=>'- '+m.text).join('\n')||'（还是空的）';
    const open=DATA.memory.filter(m=>readable(m,'extract')&&m.unresolved).map(m=>'- '+m.text).join('\n');
    const todo=arr(DATA.todo).filter(x=>!x.done).map(x=>'- '+x.text).join('\n');
    const lines=P.map(m=>`[${fmtDate(m.t)}] ${m.role==='user'?'她':'你'}：${m.text}`).join('\n');
    const j=extraction(await callAI(sceneSystem('你在翻你们刚才的聊天，挑出要记住的事，顺手帮她把要做的事记进 todo list。','extract'),[{role:'user',text:`现在是 ${isoDate(now)} 星期${'日一二三四五六'[now.getDay()]} ${fmtTime(now)}。
刚才的聊天：
${lines}

记忆里已经有：
${have}
${open?'\n还没完成的事：\n'+open+'\n':''}${todo?'\ntodo 里已经有：\n'+todo+'\n':''}
请做三件事：
1. memories：挑出值得记住、记忆里还没有的事，0 到 5 条。比如她的喜好习惯、身体情况、重要的经历、你们的梗和称呼、约定。一时的情绪和普通闲聊不记。每条一句话，用“小狗”指她，用“我”指你自己。layer：长期稳定的写 long，只在这几天有用的（近期安排、临时状态）写 short。unresolved：她在等结果的、担心的、你答应过还没做到的写 true。confidence：0 到 1，你有多确定这件事是真的、值得记。
2. todos：她在聊天里说自己要做、还没做的事（作业、报告、考试、预约、要去的地方等），todo 里已经有的不要重复。有明确日期就写成 YYYY-MM-DD（“明天”“周五”要换算成具体日期），有具体时间就写 HH:MM，没有就写空字符串。你自己要做的事不算。
3. resolved：上面「还没完成的事」里，聊天中说已经完成、有结果了的，原样抄下来。
没有就写空数组。只输出 JSON：{"memories":[{"text":"","layer":"long","unresolved":false,"confidence":0.8}],"todos":[{"text":"","date":"","time":""}],"resolved":[]}`}]));
    const next={memory:DATA.memory.map(m=>({...m})),mcand:[...DATA.mcand],todo:[...DATA.todo]};
    let nm=0,nc=0;const added=[];
    for(const x of arr(j.memories)){const text=String(x?.text||'').trim();if(!text||dup(text,next.memory)||dup(text,next.mcand))continue;
      const o={text,nature:'unspecified',occurredAt:null,importedAt:null,source:'chat',sourceIds:P.map(m=>m.batchId),layer:x.layer==='short'?'short':'long',unresolved:!!x.unresolved};
      if(x.confidence>=.7&&!related(text,next.memory)){next.memory.push(mk({...o,src:'him'}));nm++}
      else{next.mcand.push({id:uid(),...o,t:Date.now()});nc++}}
    for(const r of arr(j.resolved)){const m=next.memory.find(m=>readable(m,'extract')&&m.unresolved&&normalized(m.text)===normalized(r));if(m){m.resolved=true;m.resolvedAt=Date.now()}}
    if(!Array.isArray(next.todo))next.todo=[];
    for(const x of arr(j.todos)){const text=String(x?.text||'').trim();if(!text||dup(text,next.todo.filter(t=>!t.done)))continue;
      const due=/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')?x.date:'',time=/^\d{1,2}:\d{2}$/.test(x.time||'')?x.time:'';
      next.todo.push({id:uid(),text,done:false,by:'him',auto:true,due,time,t:Date.now()});added.push(text)}
    await commitBatch('memProgress',P,next,P.length===30);
    const msg=[nm&&`记住了 ${nm} 条`,nc&&`${nc} 条等你确认`,added.length&&`记了 ${added.length} 件 todo`].filter(Boolean).join('，');
    if(added.length){lastTodo={t:Date.now(),L:added};toast(`${S.hisName}帮你记进 todo 了：${added.join('、').slice(0,30)}`)}
    else if(force)toast(msg||'这次没找到新的要记的事');
    refreshAll()}
  catch(e){if(force)toast(e instanceof SyntaxError?'没读出来，再试一次':e.message)}
  finally{busy=false;render()}}
setInterval(()=>{
  if(!ready||document.hidden||busy||$('#status')?.textContent||Date.now()-lastRun<60000)return;
  const P=pendingBatch('memProgress',S.memUpTo,m=>m.text&&!m.call&&!m.missed),U=P.filter(m=>m.role==='user');
  if(!P.length||Date.now()-P.at(-1).t<20000)return;
  if(DATA.memProgress[0]?.draining||P.length>=12||U.some(m=>TODO_RE.test(m.text)))run()},15000);

/* ---------- 想起来：核心 + 未完成的事 + 最相关的几条 ---------- */
function recall(scene){
  const messages=scene==='secret'?DATA.secret:DATA.chat;
  const q=bg(messages.slice(-4).map(m=>m.text||'').join(' ').slice(-300));if(q.size<2)return [];
  const out=[];
  for(const m of DATA.memory){if(!readable(m,scene)||tier(m)==='core')continue;
    const mb=bg(m.text);let n=0;for(const x of q)if(mb.has(x))n++;if(n<2)continue;
    const s=n/Math.min(q.size,mb.size)*(m.layer==='short'?1.05:1)*(.7+.3*(m.weight??1))*(m.unresolved?1.08:1);
    out.push({m,s,mb})}
  out.sort((a,b)=>b.s-a.s);const pick=[];
  for(const o of out){if(pick.length>=5||o.s<.15)break;if(pick.some(p=>sim(p.mb,o.mb)>=.72))continue;pick.push(o)}
  return pick.map(o=>o.m)}
function event(m,type,at){(m.history??=[]).push({at,type,weight:m.weight??1,layer:tier(m)})}
window.recordMemoryHits=async (ids,answer)=>{
  // Only a completed daily reply with matching evidence can reinforce retrieved facts.
  const evidence=bg(answer),now=Date.now();
  const snapshot=strip(DATA.memory);
  const next=snapshot.map(m=>({...m,history:[...(m.history||[])]}));let changed=false;
  for(const m of next){
    if(!ids.includes(m.id)||!readable(m,'chat')||now-(m.lastHit||0)<COOL)continue;
    const keywords=bg(m.text),matched=[...keywords].filter(k=>evidence.has(k)).length;
    const clauses=String(answer).split(/[。！？!?；;\n]+/);
    const negative=t=>/不再|不喜|不爱|讨厌|没有|没去|取消|不想|从不|不会|并非|不是/.test(t);
    if(!matched||matched/keywords.size<.4||!clauses.some(line=>{
      if(negative(line)!==negative(m.text))return false;
      const grams=bg(line),overlap=[...keywords].filter(k=>grams.has(k)).length;
      return overlap>=Math.min(2,keywords.size)&&overlap/keywords.size>=.4;
    }))continue;
    accrue(m,now);m.lastHit=m.decayAt=now;m.hits=(m.hits||0)+1;m.weight=Math.min(1,(m.weight??1)+.1);
    event(m,'有效回忆',now);
    if(m.layer==='short'&&m.hits>=3){m.layer='long';m.exp=null;event(m,'升至长期',now)}
    changed=true;
  }
  if(!changed)return;
  await commitWeights(snapshot,next);
};
async function commitWeights(snapshot,next){
  const tx=DB.db.transaction('kv','readwrite'),store=tx.objectStore('kv'),read=store.get('memory');
  const wrote=await new Promise((resolve,reject)=>{
    let written=false;tx.oncomplete=()=>resolve(written);tx.onabort=()=>reject(tx.error);
    read.onsuccess=()=>{if(JSON.stringify(read.result||[])!==JSON.stringify(snapshot))return;
      store.put(next,'memory');written=true};
  });
  if(wrote&&JSON.stringify(strip(DATA.memory))===JSON.stringify(snapshot))DATA.memory=next;
}
HOOKS.persona.push(({scene,hits})=>{
  const A=DATA.memory.filter(m=>readable(m,scene)),core=A.filter(m=>tier(m)==='core');
  const un=A.filter(m=>tier(m)!=='core'&&m.unresolved).sort((a,b)=>b.t-a.t).slice(0,4);
  const rel=recall(scene).filter(m=>!un.includes(m));if(hits)hits.push(...[...un,...rel].map(m=>m.id));
  const out=[];
  if(core.length)out.push('【你记得的事】这些是你们之间最重要的事，你一直都记得。合适的时候自然地用上，不要一条条复述：\n'+core.map(m=>'- '+m.text+(m.unresolved?'（还没有结果）':'')).join('\n'));
  if(un.length)out.push('【还没完成的事】你一直惦记着，合适的时候可以问问她进展：\n'+un.map(m=>'- '+m.text).join('\n'));
  if(rel.length)out.push('【刚好想起来的】和你们正在聊的有关：\n'+rel.map(m=>'- '+m.text).join('\n'));
  if(out.length)out.push('记忆里没有的事不要编造。');
  return out.join('\n\n')});
HOOKS.context.push(()=>lastTodo&&Date.now()-lastTodo.t<10*6e4?`【todo】你刚帮她把${lastTodo.L.map(x=>'「'+x+'」').join('、')}记进了她的 todo list，可以顺口提一句。`:'');

/* ---------- 用进废退：每天一次 ---------- */
function accrue(m,now){
  if(['secret','dream'].includes(m.source)||tier(m)==='core'||m.unresolved&&!m.resolved)return false;
  const legacy=Date.parse(localStorage.getItem('365-memdecay')||'')||0;
  const base=m.decayAt??Math.max(legacy,m.lastHit||0,m.t||now);
  const days=Math.floor((now-base)/DAY);if(days<1)return false;
  const [factor,floor]=m.layer==='short'?[.95,.05]:[.995,.3];
  m.weight=Math.max(floor,(m.weight??1)*factor**days);m.decayAt=base+days*DAY;
  event(m,'衰减 '+days+' 天',m.decayAt);return true;
}
async function decay(){
  const snapshot=strip(DATA.memory),next=snapshot.map(m=>({...m,history:[...(m.history||[])]}));
  let changed=false;for(const m of next)if(accrue(m,Date.now()))changed=true;
  if(changed)await commitWeights(snapshot,next);
}
function curve(m){
  const rows=m.history||[],points=[];
  for(const row of rows){
    if(!Number.isFinite(row.at)||!Number.isFinite(row.weight))continue;
    const prior=points.at(-1),days=Number(/^衰减 (\d+) 天$/.exec(row.type)?.[1]);
    if(prior&&days>1){
      const [factor,floor]=row.layer==='short'?[.95,.05]:[.995,.3];
      // Sample the applied decay function; preserve endpoints on very long gaps.
      const base=row.at-days*DAY,step=Math.max(1,Math.ceil(days/150));
      for(let d=1;d<days;d+=step){const at=base+d*DAY;if(at>prior.at)points.push({at,weight:Math.max(floor,prior.weight*factor**d)})}
    }
    points.push(row);
  }
  const x=t=>5+190*(t-points[0].at)/Math.max(1,points.at(-1).at-points[0].at);
  const graph=points.length>1?'<svg viewBox="0 0 200 52" role="img" aria-label="已记录强度变化"><polyline fill="none" stroke="currentColor" points="'+points.map(e=>x(e.at)+','+(50-46*e.weight)).join(' ')+'"/></svg>':'';
  return graph+'<p>形成 '+esc(fmtDate(m.t))+' · 强度 '+(m.weight??1).toFixed(2)+' · 回忆 '+(m.hits||0)+' 次 · 最近 '+(m.lastHit?esc(fmtDate(m.lastHit)):'无记录')+(expired(m)?' · 已归档':'')+'</p>'+(!rows.some(e=>e.type==='形成')?'旧记录缺少完整历史。':'')+rows.map(e=>'<div>'+esc(fmtDate(e.at))+' · '+esc(e.type)+' · '+esc(e.layer)+'</div>') .join('');
}
HOOKS.ready.push(()=>{
  if(!Array.isArray(DATA.memory))DATA.memory=[];if(!Array.isArray(DATA.mcand))DATA.mcand=[];

  ready=true;render();return decay()});
document.addEventListener('visibilitychange',()=>{if(ready&&!document.hidden){decay();render()}});
HOOKS.refresh.push(render);
HOOKS.page.push(n=>{if(n==='memory')render()});
})();
