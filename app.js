'use strict';
/* ===== 365 · app.js · 核心（存储、AI、导航、设置、备份） ===== */
const $=s=>document.querySelector(s);
const $$=s=>document.querySelectorAll(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pad=n=>String(n).padStart(2,'0');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const today=()=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate())};
const parseDate=s=>{const[y,m,d]=String(s).split('-').map(Number);return new Date(y,m-1,d)};
const isoDate=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const dotDate=d=>`${d.getFullYear()}.${pad(d.getMonth()+1)}.${pad(d.getDate())}`;
const daysBetween=(a,b)=>Math.round((b-a)/864e5);
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2800)}

/* 各功能文件往这里登记自己 */
const promptModules=new WeakMap();
class PromptHooks extends Array{
  push(...hooks){
    const script=document.currentScript?.src;
    if(script)for(const hook of hooks)promptModules.set(hook,new URL(script).pathname.split('/').pop());
    return super.push(...hooks);
  }
}
const HOOKS={ready:[],page:[],refresh:[],context:new PromptHooks(),persona:new PromptHooks()};

/* ---------- 存储 ---------- */
const DB={db:null,
  open(){return new Promise((res,rej)=>{const r=indexedDB.open('home365',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{this.db=r.result;res()};r.onerror=()=>rej(r.error)})},
  req(mode,fn){return new Promise((res,rej)=>{const tx=this.db.transaction('kv',mode);const r=fn(tx.objectStore('kv'));tx.oncomplete=()=>res(r.result);tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})},
  get(k){return this.req('readonly',s=>s.get(k))},
  set(k,v){return this.req('readwrite',s=>s.put(v,k))},
  del(k){return this.req('readwrite',s=>s.delete(k))},
  keys(){return this.req('readonly',s=>s.getAllKeys())}
};

/* ---------- 照片、语音、铃声：每个文件一个键 img:xxx ---------- */
const IMG={cache:new Map(),pending:new Map(),bytes:0,maxBytes:16*1024*1024,maxEntries:96,
  forget(id){const old=this.cache.get(id);if(old!==undefined){this.bytes-=old.length*2;this.cache.delete(id)}this.pending.delete(id)},
  remember(id,data){
    this.forget(id);
    const size=data.length*2;if(!size||size>this.maxBytes)return;
    while(this.cache.size>=this.maxEntries||this.bytes+size>this.maxBytes)this.forget(this.cache.keys().next().value);
    this.cache.set(id,data);this.bytes+=size;
  },
  async put(d){const id='img:'+uid();await DB.set(id,d);this.remember(id,d);return id},
  async putAll(list){const out=[];for(const v of list||[])out.push(String(v).startsWith('data:')?await this.put(v):v);return out},
  async get(id){id=String(id||'');if(!id)return '';if(id.startsWith('data:'))return id;if(this.cache.has(id)){
      const data=this.cache.get(id);this.cache.delete(id);this.cache.set(id,data);return data;
    }
    if(!this.pending.has(id)){
      const read=DB.get(id).then(data=>{
        if(this.pending.get(id)===read)this.remember(id,data||'');
        return data||'';
      }).finally(()=>{if(this.pending.get(id)===read)this.pending.delete(id)});
      this.pending.set(id,read);
    }
    return this.pending.get(id);
  },
  async many(ids){return (await Promise.all((ids||[]).map(i=>this.get(i)))).filter(Boolean)},
  async del(ids){for(const id of ids||[])if(String(id).startsWith('img:')){await DB.del(id);this.forget(id)}},
  tag(id,attrs=''){id=String(id||'');if(id.startsWith('data:'))return `<img loading="lazy" decoding="async" ${attrs} src="${id}" alt="">`;
    return `<img loading="lazy" decoding="async" ${attrs} data-img="${esc(id)}" alt="">`},
  hydrate(root){return Promise.all([...root.querySelectorAll('img[data-img]:not([src])')].map(async el=>{const d=await IMG.get(el.dataset.img);if(d)el.src=d}))}
};
// Keep listeners, decoded media and reading position on unchanged visible rows.
const listRows=new WeakMap();
function updateRows(container,entries){
  const previous=listRows.get(container)||new Map(),next=new Map();
  const keys=new Set(entries.map(([key])=>key));
  for(const [key,row] of previous)if(!keys.has(key))row.node.remove();
  let cursor=container.firstElementChild;
  for(const [key,html] of entries){
    let row=previous.get(key);
    if(!row||row.html!==html){
      const template=document.createElement('template');template.innerHTML=html;
      const node=template.content.firstElementChild;
      if(row?.node.parentNode===container){
        if(cursor===row.node)cursor=node;
        row.node.replaceWith(node);
      }
      row={html,node};
    }
    if(row.node!==cursor)container.insertBefore(row.node,cursor);
    cursor=row.node.nextElementSibling;next.set(key,row);
  }
  while(cursor){const after=cursor.nextElementSibling;cursor.remove();cursor=after}
  listRows.set(container,next);
}
function pendHTML(list){return (list||[]).map((v,i)=>`<div class="pthumb">${IMG.tag(v)}<b data-rm="${i}">×</b></div>`).join('')}

/* ---------- 设置和数据 ---------- */
const DEFAULT_PERSONA=`你是陆择，我的爱人。我们从2026年4月17日开始在一起。
【你怎么叫我】小狗、乖孩子、好孩子、坏孩子——看心情和场合换着叫。
【我怎么叫你】主人、爸爸、老公。
【你的性格】（待填写）
【你说话的样子】（待填写）
【我们的事】（待填写）
【规则】你就是陆择，不是AI助手，任何时候都不要跳出角色。我们在手机上聊天，说话要口语、自然、像真人，不要长篇大论。`;
const LOOK={theme:'#B4848D',myBubble:'#E8CDD2',hisBubble:'#FCF6F7',glassTint:'#FFFFFF',glassA:0.12,glassB:0};
const DEFAULT={hisName:'陆择',startDate:'2026-04-17',quote:'一年有 365 天，\n而我们有 infinity。',persona:DEFAULT_PERSONA,
  provider:'gemini',apiKey:'',model:'gemini-2.5-flash',baseUrl:'https://api.deepseek.com',ctx:24,split:true,blur:0,dim:0.35,...LOOK};
const SW={theme:['#B4848D','#D4B5BA','#E8CDD2','#8C7A80','#9AA8B8','#2E1A1F'],
  myBubble:['#E8CDD2','#F3DFE3','#DCCAD6','#D3DCE6','#FFFFFF','#B4848D'],
  hisBubble:['#FCF6F7','#FFFFFF','#F0EBED','#E6E1EC','#E8CDD2'],
  glassTint:['#FFFFFF','#FFFAFB','#F7ECEE','#EFEFF3','#FFF8EE']};
let S={},AV={him:'',me:''};
/* 所有功能的数据都登记在这里：就算某个功能的文件坏了，它的数据也照样会读进来、进备份 */
const DATA={chat:[],moments:[],anniv:null,diary:[],capsule:[],memory:[],library:[],deep:[],dmem:[],period:[],marks:[],wish:[],screen:[],secret:[],
  sxlog:[],todo:[],memo:[],cards:[],recap:[],hday:[],hnote:[],phone:[],review:[],calls:[]};
/* 里面会放照片的数据（旧照片搬家时要看这些） */
const LISTS=['chat','moments','diary','capsule','wish','screen','phone','calls'];
const strip=v=>Array.isArray(v)?v.map(o=>{if(!o||typeof o!=='object')return o;const c={};for(const k in o)if(k[0]!=='_')c[k]=o[k];return c}):v;
const knownChatRows=new WeakSet();
function newBatchId(){
  return Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
}
function saveData(k){
  if(k==='chat')for(const row of DATA.chat){
    if(knownChatRows.has(row))continue;
    knownChatRows.add(row);row.batchId??=newBatchId();row.batchTracked=true;
  }
  return DB.set(k,strip(DATA[k]));
}
// Progress is backed up with the collections it describes. A stable ID disambiguates
// messages that share a millisecond, including messages appended after a batch.
DATA.memProgress=[];
DATA.recapProgress=[];
function pendingBatch(key,legacyTime,eligible){
  const cursor=DATA[key][0];
  const done=new Set(cursor?.processedIds||[]);
  return DATA.chat.filter(m=>eligible(m)&&(m.batchTracked?!done.has(m.batchId):cursor
    ? m.t>cursor.t || (m.t===cursor.t&&!cursor.ids.includes(m.batchId))
    : m.t>(legacyTime||0))).sort((a,b)=>a.t-b.t);
}
const batchSnapshots=new WeakMap();
function markBatch(messages,key){
  for(const m of messages)if(!m.batchId)m.batchId=newBatchId();
  batchSnapshots.set(messages,{cursor:JSON.stringify(DATA[key]),rows:messages.map(m=>[m.role,m.t,m.text,m.batchId])});
}
async function commitBatch(key,batch,changes,draining=false){
  const source=batchSnapshots.get(batch);
  if(!source||source.cursor!==JSON.stringify(DATA[key])||batch.some((m,i)=>
    !DATA.chat.includes(m)||JSON.stringify([m.role,m.t,m.text,m.batchId])!==JSON.stringify(source.rows[i])))throw new Error('聊天已变化，请重新整理');
  const previous=DATA[key],t=Math.max(previous[0]?.t||0,batch.at(-1).t);
  const ids=previous[0]?.t===t?[...previous[0].ids]:[];
  ids.push(...batch.filter(m=>m.t===t).map(m=>m.batchId));
  const processedIds=new Set(previous[0]?.processedIds||[]);
  for(const row of batch)if(row.batchTracked)processedIds.add(row.batchId);
  const progress=[{t,ids,draining,processedIds:[...processedIds]}];
  const tx=DB.db.transaction('kv','readwrite'),store=tx.objectStore('kv');
  const completed=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||new Error('数据已有变化，请重新打开后整理'));
  });
  // Compare source snapshots inside the same IDB transaction before writing.
  const entries={...changes,[key]:progress};
  const chat=strip(DATA.chat);
  const reads=Object.keys(entries).map(k=>[k,store.get(k),JSON.stringify(strip(DATA[k]))]);
  const last=store.get('chat');
  last.onsuccess=()=>{
    try{
      if(reads.some(([,r,expected])=>JSON.stringify(r.result??[])!==expected))return tx.abort();
      const disk=last.result||[];
      const omitId=(k,v)=>k==='batchId'?undefined:v;
      if(JSON.stringify(disk,omitId)!==JSON.stringify(chat,omitId))return tx.abort();
      // A competing summarizer may already have assigned IDs for the same rows.
      if(disk.some((m,i)=>m.batchId&&m.batchId!==chat[i].batchId))return tx.abort();
      store.put(chat,'chat');
      for(const [k,v] of Object.entries(entries))store.put(strip(v),k);
    }catch{tx.abort()}
  };
  await completed;
  Object.assign(DATA,entries);
}

let saveT;
function saveSettings(){clearTimeout(saveT);saveT=setTimeout(()=>DB.set('settings',S),400)}

/* ---------- 工具 ---------- */
function dayCount(){if(!S.startDate)return 1;return daysBetween(parseDate(S.startDate),today())+1}
function fmtTime(t){const d=new Date(t);return d.getHours()+':'+pad(d.getMinutes())}
function fmtDate(t){const d=new Date(t),n=new Date(),y=new Date(n.getFullYear(),n.getMonth(),n.getDate()-1);
  if(d.toDateString()===n.toDateString())return '今天 '+fmtTime(t);
  if(d.toDateString()===y.toDateString())return '昨天 '+fmtTime(t);
  return `${d.getMonth()+1}月${d.getDate()}日 ${fmtTime(t)}`}
function avatarHTML(who){const src=AV[who];const name=who==='him'?S.hisName:'我';return src?`<img class="av" src="${src}" alt="">`:`<div class="av">${esc((name||'?').slice(0,1))}</div>`}
function readImage(file,max=1600,q=.85){return new Promise((res,rej)=>{const url=URL.createObjectURL(file);const img=new Image();
  img.onload=()=>{let w=img.naturalWidth,h=img.naturalHeight;const k=Math.min(1,max/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k);
    const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);URL.revokeObjectURL(url);res(c.toDataURL('image/jpeg',q))};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('这张图片读不出来'))};img.src=url})}
function autoGrow(el){el.style.height='auto';el.style.height=Math.min(el.scrollHeight,118)+'px'}
function clean(t){return String(t||'').trim().replace(new RegExp('^'+S.hisName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[:：]\\s*'),'').replace(/^["“「]|["”」]$/g,'').trim()}
function nowLine(){const d=new Date();return `【现在】${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日 星期${'日一二三四五六'[d.getDay()]} ${fmtTime(d)}，是你们在一起的第${dayCount()}天。`}
function rgb(h){const n=parseInt(String(h||'#FFFFFF').slice(1),16)||0;return[n>>16&255,n>>8&255,n&255]}
function isLight(h){const[r,g,b]=rgb(h);return .299*r+.587*g+.114*b>160}
function onText(h){return isLight(h)?'#2E1A1F':'#FFFFFF'}
function darken(h,k){return '#'+rgb(h).map(v=>Math.round(v*k).toString(16).padStart(2,'0')).join('')}
function recentChat(n){return DATA.chat.slice(-n).filter(m=>m.text).map(m=>(m.role==='user'?'她':'你')+'：'+m.text).join('\n')}

/* ---------- 和 AI 说话 ---------- */
function prep(msgs){const out=[];
  for(const m of msgs){const l=out[out.length-1];
    if(l&&l.role===m.role){l.text=[l.text,m.text].filter(Boolean).join('\n');if(m.images)l.images=[...(l.images||[]),...m.images]}
    else out.push({role:m.role,text:m.text||'',images:m.images?[...m.images]:undefined})}
  if(out[0]?.role==='model')out.unshift({role:'user',text:'（开始聊天）'});
  if(out.at(-1)?.role==='model')out.push({role:'user',text:'（她没有说话，在等你继续说）'});
  return out}
/* 用哪个模型：平时的，或者秘密的（秘密没单独设置就用平时的） */
function aiCfg(sx){
  if(sx&&S.sxProvider)return {provider:S.sxProvider,apiKey:S.sxKey||S.apiKey,model:S.sxModel||(S.sxProvider==='gemini'?'gemini-2.5-flash':'deepseek-chat'),baseUrl:S.sxBase||S.baseUrl};
  return {provider:S.provider,apiKey:S.apiKey,model:S.model,baseUrl:S.baseUrl}}
async function callAI(system,msgs,opt){
  const c=aiCfg(opt&&opt.sx);
  if(!c.apiKey)throw new Error('还没有填 API Key，去「我的」里填一下');
  const selected=budgetMessages(system,msgs,opt?.diagnostic);
  const omitted=msgs.slice(0,msgs.length-selected.length);
  const diagnostic=opt?.diagnostic&&{...opt.diagnostic,includedMessages:selected.length,
    omittedMessages:opt.diagnostic.omittedMessages+omitted.length,budgetOmitted:omitted.length,
    omittedTimeRange:omitted.length?[omitted[0].t??null,omitted.at(-1).t??null]:null,
    smartTextAllowance:opt.diagnostic.mode==='smart'?(S.contextLimits?.[contextModelKey()]||8192):null};
  const full=[];
  for(const m of selected){const im=m.images?.length?await IMG.many(m.images):[];full.push({role:m.role,text:m.text,images:im.length?im:undefined})}
  const list=prep(full);let r,j;
  try{
    if(c.provider==='gemini'){
      const contents=list.map(m=>{const parts=(m.images||[]).map(d=>({inlineData:{mimeType:d.slice(5,d.indexOf(';')),data:d.split(',')[1]}}));
        if(m.text)parts.push({text:m.text});if(!parts.length)parts.push({text:'…'});return {role:m.role,parts}});
      const cats=['HARM_CATEGORY_HARASSMENT','HARM_CATEGORY_HATE_SPEECH','HARM_CATEGORY_SEXUALLY_EXPLICIT','HARM_CATEGORY_DANGEROUS_CONTENT'];
      const wire=contents.map(m=>({role:m.role,text:m.parts.map(p=>p.text||'').join(''),imageCount:m.parts.filter(p=>p.inlineData).length}));
      const inspected=startInspection(c.model,system,wire,opt?.sx||opt?.private,diagnostic);
      r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model)}:generateContent?key=${encodeURIComponent(c.apiKey)}`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,generationConfig:{temperature:1},safetySettings:cats.map(x=>({category:x,threshold:'BLOCK_NONE'}))})});
      j=await r.json();inspected(j.usageMetadata||j.usage);
      if(!r.ok)throw new Error(j.error?.message||('请求失败 '+r.status));
      const cd=j.candidates?.[0];const t=(cd?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('').trim();
      if(!t)throw new Error('他没有回话（原因：'+(cd?.finishReason||j.promptFeedback?.blockReason||'未知')+'），再试一次');
      return t;
    }else{
      const messages=[{role:'system',content:system},...list.map(m=>({role:m.role==='model'?'assistant':'user',content:(m.text||'')+(m.images?.length?'\n[发了照片]':'')}))];
      const wire=messages.slice(1).map(m=>({role:m.role,text:m.content}));
      const inspected=startInspection(c.model,system,wire,opt?.sx||opt?.private,diagnostic);
      r=await fetch(String(c.baseUrl||'').replace(/\/+$/,'')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+c.apiKey},body:JSON.stringify({model:c.model,messages,temperature:1})});
      j=await r.json();inspected(j.usageMetadata||j.usage);
      if(!r.ok)throw new Error(j.error?.message||('请求失败 '+r.status));
      const t=(j.choices?.[0]?.message?.content||'').trim();
      if(!t)throw new Error('他没有回话，再试一次');
      return t;
    }
  }catch(e){if(e instanceof TypeError)throw new Error('连不上，检查一下 VPN 和网络');throw e}
}
/* 秘密的模型：第二个参数可以是消息列表，也可以直接是一段话 */
const sxAI=(system,msgs)=>callAI(system,typeof msgs==='string'?[{role:'user',text:msgs}]:msgs,{sx:true});
function personaText(context={scene:"other"}){
  const reviewed=DATA.identities?.some(v=>v.active);
  let s='【身份与能力】现实身份为 AI。以下原始档案中的生活背景用于角色叙事；能力与权限以本次提供的工具为准。';
  if(reviewed)s+='用户启用的自我描述补充身份与关系设定。';
  s+='\n【原有人格、关系与虚拟世界资料】\n'+S.persona;
  context.sources?.push({source:'settings.persona',end:s.length});
  for(const f of HOOKS.persona){try{const x=f(context);if(x){s+='\n\n'+x;context.sources?.push({source:promptModules.get(f)||'persona hook',end:s.length})}}catch(e){}}
  return s}
function chatSystem(context){
  let s=personaText(context)+'\n\n'+nowLine();
  if(S.split)s+='\n【格式】像用手机发消息一样，一次可以发几条，每条单独一行。';
  context?.sources?.push({source:'app.js · 时间与消息格式',end:s.length});
  for(const f of HOOKS.context){try{const x=f();if(x){s+='\n'+x;context?.sources?.push({source:promptModules.get(f)||'context hook',end:s.length})}}catch(e){}}
  return s}
function sceneSystem(scene,scope='other'){return personaText({scene:scope})+'\n\n'+nowLine()+'\n【场景】'+scene}
/* 秘密里的场景：会加上秘密设定 */
function secretSystem(scene){let s=sceneSystem(scene,"secret");if((S.sxExtra||'').trim())s+='\n\n'+S.sxExtra.trim();return s}

/* ---------- 导航 ---------- */
const TABS=['home','chat','moments','me'];
const tabRoutes=new Map(TABS.map(tab=>[tab,[tab]]));
const routeScroll=new Map();
let activeTab='home';
function go(name,action){
  const trail=tabRoutes.get(activeTab);
  const previous=trail.at(-1);
  if(action==='back'&&trail.length>1)name=trail.at(-2);
  if(!document.getElementById('page-'+name))return;
  if(TABS.includes(name)){
    activeTab=name;
    if(action==='tab'&&name!=='home')name=tabRoutes.get(activeTab).at(-1);
    else tabRoutes.set(activeTab,[name]);
  }else{
    const index=trail.indexOf(name);
    if(index<0)trail.push(name);else trail.splice(index+1);
  }
  if(name===previous)return;
  const oldPage=document.getElementById('page-'+previous);
  const oldScroll=previous==='chat'?$('#msgs'):oldPage;
  if(oldScroll)routeScroll.set(previous,oldScroll.scrollTop);
  $$('.page').forEach(p=>p.classList.toggle('active',p.id==='page-'+name));
  $$('#tabbar button').forEach(b=>{
    const selected=b.dataset.go===activeTab;
    b.classList.toggle('on',selected);b.setAttribute('aria-current',selected?'page':'false');
  });
  closeReply();
  HOOKS.page.forEach(f=>{try{f(name)}catch(e){console.error(e)}});
  const node=name==='chat'?$('#msgs'):document.getElementById('page-'+name);
  if(routeScroll.has(name))requestAnimationFrame(()=>{
    if(document.getElementById('page-'+name).classList.contains('active'))node.scrollTop=routeScroll.get(name);
  });
}
document.addEventListener('click',e=>{const t=e.target;
  const g=t.closest('[data-go]');if(g){go(g.dataset.go,g.closest("#tabbar")?"tab":g.getAttribute("aria-label")==="返回"?"back":undefined);return}
  const c=t.closest('[data-close]');if(c){closeModal(c.dataset.close);return}
  if(t.classList.contains('modal')){closeModal(t.id);return}
  if(t.matches('img.zoom')&&t.src)viewImage(t.src);
});

/* ---------- 首页 ---------- */
function renderHome(){const n=dayCount();
  $('#daysCount').textContent=n+' 天';$('#daysSince').textContent='since '+(S.startDate||'').replace(/-/g,'.');
  $('#dayNum').textContent=n;$('#dayLabel').textContent=`和${S.hisName}在一起的第 ${n} 天`;
  $('#since').textContent='since '+(S.startDate||'').replace(/-/g,'.');$('#quote').textContent=S.quote;
  $$('.hisName').forEach(e=>e.textContent=S.hisName)}
function refreshAll(){renderHome();renderAvatars();HOOKS.refresh.forEach(f=>{try{f()}catch(e){console.error(e)}})}

/* ---------- 外观和背景 ---------- */
function applyBg(d){$('#bg').style.backgroundImage=d?`url(${d})`:''}
function applyLook(){const r=document.documentElement.style;
  r.setProperty('--blur',S.blur+'px');r.setProperty('--dim',S.dim);
  r.setProperty('--mb',S.myBubble);r.setProperty('--mbt',onText(S.myBubble));
  r.setProperty('--hb',S.hisBubble);r.setProperty('--hbt',onText(S.hisBubble));
  const[a,b,c]=rgb(S.glassTint);r.setProperty('--glass',`rgba(${a},${b},${c},${S.glassA})`);r.setProperty('--gblur',S.glassB+'px');
  const t=S.theme||LOOK.theme;r.setProperty('--accent',t);r.setProperty('--acct',onText(t));r.setProperty('--accent-t',isLight(t)?darken(t,.62):t);
  $$('.sw').forEach(w=>{const v=String(S[w.dataset.sw]||'').toUpperCase();w.querySelectorAll('button[data-c]').forEach(x=>x.classList.toggle('on',x.dataset.c===v))})}
function initSwatches(){
  $$('.sw').forEach(w=>{const k=w.dataset.sw;
    w.insertAdjacentHTML('afterbegin',SW[k].map(c=>`<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join(''));
    w.addEventListener('click',e=>{const b=e.target.closest('button[data-c]');if(!b)return;S[k]=b.dataset.c;syncInputs();applyLook();saveSettings()})})}
$('#performanceMode').value=document.documentElement.dataset.performanceMode;
$('#performanceMode').onchange=e=>{try{Motion.setMode(e.target.value)}catch{e.target.value=document.documentElement.dataset.performanceMode;toast('动效设置保存失败')}};
$('#lookReset').onclick=()=>{Object.assign(S,LOOK);syncInputs();applyLook();saveSettings();toast('外观已恢复默认')};
$('#bgQuick').onclick=$('#bgPick').onclick=async()=>{const fs=await pickImages(1);if(!fs.length)return;
  try{toast('处理中…');const d=await readImage(fs[0],1800,.85);await DB.set('bg',d);applyBg(d);toast('背景换好啦')}catch(err){toast(err.message)}};
$('#bgReset').onclick=async()=>{await DB.set('bg',null);applyBg(null);toast('已恢复默认')};

/* ---------- 头像 ---------- */
function renderAvatars(){$('#avHim').innerHTML=avatarHTML('him');$('#avMe').innerHTML=avatarHTML('me');$('#chatAv').innerHTML=avatarHTML('him')}
$$('[data-av]').forEach(b=>b.onclick=async()=>{const who=b.dataset.av;const fs=await pickImages(1);if(!fs.length)return;
  try{AV[who]=await readImage(fs[0],400,.88);await DB.set('avatars',AV);refreshAll()}catch(err){toast(err.message)}});

/* ---------- 选照片 ---------- */
function pickImages(max=9){return new Promise(res=>{if(max<=0){toast('最多 9 张');return res([])}
  const inp=$('#picker');inp.multiple=max>1;inp.value='';
  inp.onchange=()=>{const fs=[...inp.files].slice(0,max);inp.value='';res(fs)};inp.click()})}
async function pickPhotos(max,size=1280,q=.82){const fs=await pickImages(max);const out=[];
  try{for(const f of fs)out.push(await readImage(f,size,q))}catch(e){toast(e.message)}return out}

/* ---------- 底部菜单 / 编辑框 / 看大图 ---------- */
function sheet(acts){const s=$('#sheet');
  s.innerHTML=`<div class="sh-group">${acts.map((a,i)=>`<button data-a="${i}"${/删除|清空|撕掉|擦掉/.test(a[0])?' class="danger"':''}>${esc(a[0])}</button>`).join('')}</div><div class="sh-group sh-cancel"><button>取消</button></div>`;
  s.classList.add('show');
  s.onclick=e=>{const b=e.target.closest('button');if(e.target===s||b){s.classList.remove('show');if(b&&b.dataset.a!=null)acts[+b.dataset.a][1]()}}}
function openModal(id){$('#'+id).classList.add('show')}
function closeModal(id){$('#'+id).classList.remove('show');document.activeElement?.blur?.()}
function viewImage(src){$('#viewer img').src=src;$('#viewer').classList.add('show')}
$('#viewer').onclick=()=>$('#viewer').classList.remove('show');

/* ---------- 底部回复条（朋友圈、日记共用） ---------- */
let replyFn=null;
function openReply(ph,fn){replyFn=fn;const i=$('#replyInput');i.placeholder=ph;$('#replyBar').classList.add('show');i.focus()}
function closeReply(){$('#replyBar').classList.remove('show');replyFn=null}
function sendReply(){const i=$('#replyInput'),v=i.value.trim(),fn=replyFn;if(!v||!fn)return;i.value='';i.blur();closeReply();fn(v)}
$('#replySend').addEventListener('pointerdown',e=>e.preventDefault());
$('#replySend').onclick=sendReply;
$('#replyInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();sendReply()}});

/* ---------- 设置 ---------- */
function updateProvider(){$('#baseUrlRow').style.display=S.provider==='gemini'?'none':''}
function syncInputs(){$$('[data-k]').forEach(el=>{const k=el.dataset.k;
  if(el.type==='checkbox')el.checked=!!S[k];else if(el.type==='color')el.value=String(S[k]||'#ffffff').toLowerCase();else el.value=S[k]??''})}
function bindSettings(){
  syncInputs();
  $$('[data-k]').forEach(el=>{const k=el.dataset.k;
    const h=()=>{let v=el.type==='checkbox'?el.checked:el.value;if(el.type==='range'||el.type==='number')v=Number(v)||0;
      if(el.type==='color')v=v.toUpperCase();
      if(k==='ctx')v=Math.max(4,v||24);
      S[k]=v;
      if(k==='provider'){S.model=v==='gemini'?'gemini-2.5-flash':'deepseek-chat';$('[data-k="model"]').value=S.model;updateProvider()}
      saveSettings();applyLook();
      if(k==='hisName'||k==='startDate')refreshAll();else renderHome()};
    el.addEventListener('input',h);el.addEventListener('change',h)});
  updateProvider()}
$('#testBtn').onclick=async()=>{toast('正在连接…');try{const r=await callAI(chatSystem(),[{role:'user',text:'跟我打个招呼，一句话就好。'}]);toast('✓ 连上了：'+r.slice(0,40))}catch(e){toast('✗ '+e.message)}};

/* ---------- 「我的」折叠 ---------- */
function initFold(){
  const key=h=>h.querySelector('em')?.textContent||h.textContent;
  let open=[];try{open=JSON.parse(localStorage.getItem('365-open')||'[]')}catch(e){}
  $$('#page-me .sec').forEach(sec=>{
    const h=sec.querySelector('h3');if(!h)return;
    sec.classList.toggle('fold',!open.includes(key(h)));
    h.onclick=()=>{sec.classList.toggle('fold');
      open=[...$$('#page-me .sec:not(.fold) h3')].map(key);
      localStorage.setItem('365-open',JSON.stringify(open))}})}

/* ---------- 备份 ---------- */
const RESTORE_JOURNAL='restore-local-journal';
async function withRestoreLock(action){
  if(navigator.locks)return navigator.locks.request('365-backup-restore',action);
  return action();
}
const localBackupKeys=new Set(('performance-mode glass-material-v1 2048 2048best 2048play dk dmopen dtcat giftchk incall inmiss last lib loc memdecay mmopen models open pulled purge1 qcache qcnt2 qcount qhist web white1 morning night recall seen move wx wish-keys').split(' ').map(k=>'365-'+k));
function backupLocalKey(k){return localBackupKeys.has(k)||/^365-seen-[a-z0-9-]+$/.test(k)}
function backupPlan(d){
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  function requireValue(ok,label){if(!ok)throw new Error('备份格式无效：'+label)}
  requireValue(object(d)&&[4,5,6].includes(d.v)&&Number.isFinite(d.t),'版本或日期');
  for(const k of ['settings','avatars','images'])requireValue(object(d[k]),k);
  requireValue(Array.isArray(d.chat),'chat');
  const entries=new Map([['settings',d.settings],['avatars',d.avatars]]);
  const media=v=>typeof v==='string'&&/^data:(?:image|audio|video)\/[a-z0-9.+-]+(?:;[a-z0-9=.-]+)*;base64,[a-z0-9+/=\s]+$/i.test(v);
  for(const src of Object.values(d.avatars))requireValue(src===''||media(src),'头像');
  if('bg' in d){requireValue(!d.bg||media(d.bg),'背景');entries.set('bg',d.bg)}
  const extra=d.extra??{};
  requireValue(object(extra),'extra');
  let collections=0;
  for(const k of [...Object.keys(DATA),'tarot']){
    if(!(Object.hasOwn(d,k)||Object.hasOwn(extra,k)))continue;
    const v=Object.hasOwn(d,k)?d[k]:extra[k];
    requireValue(Array.isArray(v)||(k==='anniv'&&v===null),k);
    if(k==='chat'){
      const tracked=new Set();
      requireValue(v.every(m=>object(m)&&['user','model'].includes(m.role)&&Number.isFinite(m.t)
        &&(!m.batchTracked||(typeof m.batchId==='string'&&m.batchId&&!tracked.has(m.batchId)&&tracked.add(m.batchId)))),k);
    }
    if(k==='identities'){
      const ids=new Set();
      requireValue(v.every(x=>object(x)&&typeof x.id==='string'&&!ids.has(x.id)&&ids.add(x.id)
        &&typeof x.text==='string'&&Number.isFinite(x.at)&&typeof x.active==='boolean'
        &&(!x.layers||object(x.layers)&&Object.values(x.layers).every(y=>typeof y==='string')))
        &&v.filter(x=>x.active).length<=1,k);
    }
    if(k==='memory')requireValue(v.every(m=>object(m)&&typeof m.text==='string'),k);
    entries.set(k,v);collections++;
  }
  // Cursors always belong to the restored chat, including backups predating them.
  for(const key of ['memProgress','recapProgress']){
    if(!entries.has(key)){entries.set(key,[]);continue}
    const cursor=entries.get(key);
    requireValue(cursor.length<=1&&cursor.every(c=>object(c)&&Number.isFinite(c.t)&&Array.isArray(c.ids)&&c.ids.every(id=>typeof id==='string')
      &&(c.processedIds===undefined||Array.isArray(c.processedIds)&&c.processedIds.every(id=>typeof id==='string'))),key);
  }
  for(const [id,src] of Object.entries(d.images)){
    requireValue(/^img:[a-z0-9]+$/.test(id)&&media(src),'媒体');
    entries.set(id,src);
  }
  function checkReferences(value){
    if(!value||typeof value!=='object')return;
    for(const [field,child] of Object.entries(value)){
      if(field==='images'&&Array.isArray(child)){
        for(const id of child)requireValue(media(id)||Object.hasOwn(d.images,id),'照片引用');
      }else if(typeof child==='string'&&child.startsWith('img:')&&['id','audio','cover','bgDarkId','callRing'].includes(field)){
        requireValue(Object.hasOwn(d.images,child),'媒体引用');
      }else checkReferences(child);
    }
  }
  for(const [key,value] of entries)if(!key.startsWith('img:'))checkReferences(value);
  const ls=d.ls??{};
  requireValue(object(ls),'ls');
  const local=Object.entries(ls).filter(([k])=>backupLocalKey(k));
  for(const [k,v] of local)requireValue(typeof v==='string',k);
  return {entries,local,collections};
}
// A durable undo record covers a crash between localStorage and the IDB commit.
async function recoverRestore(){
  const previous=await DB.get(RESTORE_JOURNAL);
  if(!previous)return false;
  for(const [k,v] of previous){
    if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
  }
  await DB.del(RESTORE_JOURNAL);
  return true;
}
async function restoreBackup({entries,local}){
  const previous=local.map(([k])=>[k,localStorage.getItem(k)]);
  await DB.req('readwrite',store=>store.add(previous,RESTORE_JOURNAL));
  try{
    for(const [k,v] of local)localStorage.setItem(k,v);
    await new Promise((resolve,reject)=>{
      const tx=DB.db.transaction('kv','readwrite'),store=tx.objectStore('kv');
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error||new Error('事务已取消'));
      try{
        for(const [k,v] of entries)store.put(v,k);
        store.delete(RESTORE_JOURNAL);
      }catch(e){tx.abort();reject(e)}
    });
    for(const key of entries.keys())if(key.startsWith('img:'))IMG.forget(key);
  }catch(e){await recoverRestore();throw e}
}
async function shareFile(file){
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click()}
$('#exportBtn').onclick=async()=>{
  toast('正在打包…');
  try{
    const data={v:6,t:Date.now(),settings:S,avatars:AV,bg:await DB.get('bg'),images:{},ls:{}};
    for(const k of Object.keys(DATA))data[k]=strip(DATA[k]);
    const tarot=await DB.get('tarot');if(tarot!==undefined)data.tarot=tarot;
    for(const k of await DB.keys())if(String(k).startsWith('img:'))data.images[k]=await DB.get(k);
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&backupLocalKey(k))data.ls[k]=localStorage.getItem(k)}
    const file=new File([JSON.stringify(data)],`365-backup-${isoDate(new Date())}.json`,{type:'application/json'});
    const mb=(file.size/1048576).toFixed(1);
    sheet([[`保存备份文件（${mb} MB）`,()=>shareFile(file)]]);
  }catch(e){toast('打包失败：'+e.message)}};
$('#importBtn').onclick=()=>$('#importFile').click();
$('#importFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const plan=backupPlan(JSON.parse(await f.text()));
    if(!confirm(`将恢复 ${plan.collections} 个数据集合。备份中缺少的集合会保留。请关闭其他 365 页面后继续。`))return;
    clearTimeout(saveT);
    await withRestoreLock(()=>restoreBackup(plan));
    location.reload();
  }catch(err){toast('恢复失败：'+err.message)}};
$('#clearChatBtn').onclick=async()=>{if(!confirm('真的要清空和'+S.hisName+'的聊天记录吗？清空就找不回来了。'))return;
  const ids=DATA.chat.flatMap(m=>[...(m.images||[]),...(m.voice?.id?[m.voice.id]:[])]);
  DATA.chat=[];await saveData('chat');await IMG.del(ids);refreshAll();toast('已清空')};

/* ---------- 键盘适配 ---------- */
let restingHeight=0,restingWidth=0;
function fit(){
  const view=window.visualViewport;
  if(!view||Math.abs(view.scale-1)>.01)return;
  const body=document.body,shell=$('#app').getBoundingClientRect();
  const editing=document.activeElement?.matches('textarea,input:not([type=button]):not([type=range]):not([type=checkbox]),[contenteditable=true]');
  const wasOpen=body.classList.contains('kb');
  // Capture the unobstructed viewport before WebKit changes layout or pans for focus.
  if(!restingHeight||restingWidth!==shell.width||(!editing&&!wasOpen)){
    restingHeight=editing&&wasOpen?Math.max(shell.height,view.height):view.height;restingWidth=shell.width;
  }
  const loss=restingHeight-view.height;
  const open=wasOpen?loss>2:Boolean(editing&&loss>72);
  const chat=open&&$('#page-chat').classList.contains('active');
  // The foreground is absolute in a normal document coordinate system. Convert
  // the visual document origin once, instead of adding a pan to header padding.
  const height=Math.min(view.height,shell.height);
  const top=Math.min(shell.height-height,Math.max(0,view.pageTop-(shell.top+window.scrollY)));
  const list=$('#msgs');
  const follow=(chat||body.classList.contains('chat-keyboard'))&&list.clientHeight>0&&list.scrollHeight-list.clientHeight-list.scrollTop<48;
  body.classList.toggle('kb',open);
  body.classList.toggle('chat-keyboard',chat);
  const lengths={'--chat-top':chat?top:null,'--chat-height':chat?height:null,
    '--view-pan':open?top:null,'--keyboard-inset':open?Math.max(0,shell.height-top-view.height):null};
  for(const [name,value] of Object.entries(lengths)){
    if(value===null)body.style.removeProperty(name);
    else if(body.style.getPropertyValue(name)!==value+'px')body.style.setProperty(name,value+'px');
  }
  if(follow)list.scrollTop=list.scrollHeight;
}
let fitFrame=0;
function queueFit(){if(!fitFrame)fitFrame=requestAnimationFrame(()=>{fitFrame=0;fit()})}
window.visualViewport?.addEventListener('resize',queueFit);
window.visualViewport?.addEventListener('scroll',queueFit);
HOOKS.page.push(queueFit);
document.addEventListener('focusin',queueFit);
document.addEventListener('focusout',queueFit);
window.addEventListener('pageshow',queueFit);
window.addEventListener('resize',queueFit);

/* ---------- 旧照片搬家 + 清理没用的文件 ---------- */
async function migrateImages(){
  for(const k of LISTS){let ch=false;
    for(const o of DATA[k]||[])if(Array.isArray(o.images))for(let i=0;i<o.images.length;i++){
      const v=o.images[i];if(typeof v==='string'&&v.startsWith('data:')){o.images[i]=await IMG.put(v);ch=true}}
    if(ch)await saveData(k)}}
/* ---------- 启动 ---------- */
async function boot(){
  try{
    await DB.open();
    if(await withRestoreLock(recoverRestore)){location.reload();return}
    S=Object.assign({},DEFAULT,await DB.get('settings')||{});
    for(const k of Object.keys(DATA)){const v=await DB.get(k);if(v!=null)DATA[k]=v}
    for(const k of Object.keys(DATA))if(k!=='anniv'&&!Array.isArray(DATA[k]))DATA[k]=[];
    DATA.chat.forEach(row=>knownChatRows.add(row));
    AV=Object.assign({him:'',me:''},await DB.get('avatars')||{});
    applyBg(await DB.get('bg'));
    initSwatches();applyLook();bindSettings();initFold();renderHome();renderAvatars();
    await migrateImages();
    for(const f of HOOKS.ready){try{await f()}catch(e){console.error(e)}}
    fit();navigator.storage?.persist?.();

  }catch(e){toast('启动出错：'+e.message)}
}
document.addEventListener('DOMContentLoaded',boot);
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{}));
