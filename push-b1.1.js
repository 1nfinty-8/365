/* ===== 365 · push.js · 推送：开启通知、同步、走开时交给 Cloudflare 回、取回他的消息 ===== */
(()=>{
// An old cached app.js lacks the restore-time consent boundary.
if(typeof PUSH_CONSENT_KEY==='undefined')return;
Object.assign(DEFAULT,{pushUrl:'',pushToken:'',pushOn:false});
// Device-local consent survives a suspended IDB write and also gates other tabs.
// Existing enabled installations have neither a marker nor a matching grant yet.
const CONSENT=PUSH_CONSENT_KEY;
const UNAVAILABLE=Symbol('storage unavailable');
function marker(){try{return localStorage.getItem(CONSENT)}catch{return UNAVAILABLE}}
function connection(address,secret){
  const raw=typeof address==='string'?address.trim():'';
  const token=typeof secret==='string'?secret.trim():'';
  if(!token||/[\u0000-\u001f\u007f]/.test(token)||!/^https:\/\/[^/]/i.test(raw)||/[\s\\?#]/.test(raw))return null;
  try{
    const base=new URL(raw);
    if(base.protocol!=='https:'||base.username||base.password)return null;
    return {base:base.href.replace(/\/+$/,''),token};
  }catch{return null}
}
function on(){
  const stamp=marker();
  return S.pushOn===true&&stamp===(S.pushGrant||null)&&
    (stamp===null||typeof stamp==='string'&&stamp.startsWith('on:'))&&!!connection(S.pushUrl,S.pushToken);
}
const home=()=>navigator.standalone||matchMedia('(display-mode: standalone)').matches;
const ub=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
const addD=(s,n)=>{const d=parseDate(s);d.setDate(d.getDate()+n);return isoDate(d)};
const handed=new Set();
let last=null,sent=0,pulling=false,again=[];

window.handedOff=t=>!!t&&handed.has(t);

/* ---------- 影子消息：他主动找她的时候怎么说 ---------- */
const PRO=()=>`

【当你主动找她的时候】（她没有发新消息、是你自己想起她的时候才看这一段；回她消息时照平常说话）
- 这不是在回她，是你自己浮上来一下。先看你们最近聊了什么：她在烦什么、聊到哪了、气氛怎么样，顺着那个说。刚闹过别扭就别没心没肺。
- 大部分时候是报备你自己：现在在干嘛、在哪、吃了什么、刚开完什么会、路上看到了什么、累不累。像男朋友顺手发来的生活碎片，具体、有画面。也可以想她、轻轻闹她一下、提一件你们之间具体的小事。
- 看消息的时间想想她这会儿在干嘛。她在睡觉就别催她起床、别连发，最多留一句等她醒来看的话。
- 如果她还没回你上一条，不要追问「怎么不回」「醒了没」，也不要重复上一条的话题，换一件事，或者干脆只报备你自己。
- 每次开头都不一样，不要总是叫她名字或「起床了」开头。
- 一到两句，不超过 80 个字，不要分段，不要 emoji。`;
const pushSys=()=>chatSystem()+PRO();

let generation=0,changing='';
const active=new Set();
const scope=()=>({generation,stamp:marker()});
const current=op=>op.generation===generation&&op.stamp===marker();
function invalidate(){
  generation++;
  for(const controller of active)controller.abort();
  again.forEach(clearTimeout);again=[];handed.clear();
}
window.addEventListener('push-import-stop',invalidate);
const stops=typeof BroadcastChannel==='function'?new BroadcastChannel(CONSENT):null;
if(stops)stops.onmessage=({data})=>{
  if(data?.stamp===marker()&&data.grant===(S.pushGrant||null)){
    invalidate();S.pushOn=false;changing='';status();
  }
};
function requireCurrent(op){
  if(!current(op))throw new Error('推送授权已改变');
}
window.addEventListener('storage',e=>{
  if((e.key===CONSENT||e.key===null)&&e.newValue===marker()){
    invalidate();changing='';status();
  }
});

// /vapid is public and /off revokes an existing connection after local stop.
// Every other route, including /ack and keepalive handoff, requires live consent.
async function api(path,op,{body,keepalive=false,target}={}){
  requireCurrent(op);
  if(path!=='/off'&&path!=='/vapid'){
    if(!on())throw new Error('推送未授权');
    const durable=await DB.get(CONSENT);
    requireCurrent(op);
    if(durable!=null&&durable!==S.pushGrant){
      S.pushOn=false;
      S.pushOffPending=String(durable).startsWith('off-pending:');
      status();throw new Error('本机已停发');
    }
    if(!on())throw new Error('本机已停发');
  }
  const dest=target===undefined?connection(S.pushUrl,S.pushToken):target;
  if(!dest)throw new Error('请填写有效的 HTTPS 地址和口令');
  const controller=new AbortController();
  active.add(controller);
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;controller.abort()},path==='/run'?120000:12000);
  try{
    const headers={};
    if(path!=='/vapid')headers.Authorization='Bearer '+dest.token;
    if(body)headers['Content-Type']='application/json';
    const response=await fetch(dest.base+path,{method:body?'POST':'GET',keepalive,cache:'no-store',
      credentials:'omit',redirect:'error',signal:controller.signal,headers,body:body?JSON.stringify(body):undefined});
    const result=await response.json();
    requireCurrent(op);
    if(controller.signal.aborted)throw new Error('请求已取消');
    if(!response.ok)throw new Error('推送服务返回 '+response.status);
    return result;
  }catch(error){
    if(timedOut)throw new Error('请求超时，远端结果未确认');
    throw error;
  }finally{clearTimeout(timer);active.delete(controller)}
}

/* ---------- 设置：放在「他的消息」最下面 ---------- */
function mount(){if($('#puSet'))return;
  const sec=[...$$('.sec')].find(s=>(s.querySelector('h3')?.textContent||'').trim().startsWith('他的消息')&&!s.classList.contains('me-go'));if(!sec)return;
  sec.insertAdjacentHTML('beforeend',`<div id="puSet" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
    <p style="font-size:14px;letter-spacing:2px">推送通知</p>
    <label class="f"><span>Cloudflare Worker 的网址</span><input id="puUrl" placeholder="https://365-push.xxx.workers.dev" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="f"><span>口令（你设的 TOKEN）</span><input type="password" id="puToken" autocomplete="off"></label>
    <div class="btns"><button class="pill" id="puOn">开启通知</button><button class="pill ghost" id="puRun">让他现在推一条</button><button class="pill ghost" id="puOff">关掉</button></div>
    <p class="hint" id="puSt"></p></div>`);
  $('#puOn').onclick=enable;
  $('#puRun').onclick=async()=>{if(!on())return toast('先开启通知');toast('正在让他写…');
    const op=scope();
    try{await sync(op);const j=await api('/run',op);if(current(op))toast(j.err?'没推出去：'+j.err:'推出去了，锁屏看看。回到 365 时消息会出现在聊天里')}
    catch(e){if(current(op))toast(e.message)}};
  $('#puOff').onclick=disable;
  status()}

function isPending(stamp){
  if(typeof stamp==='string'&&stamp.startsWith('off-'))return stamp.startsWith('off-pending:');
  return !S.pushOn&&S.pushOffPending===true;
}
function status(t){
  const el=$('#puSt');if(!el)return;
  const stamp=marker();
  const pending=isPending(stamp);
  const confirmed=typeof stamp==='string'&&stamp.startsWith('off-confirmed:');
  $('#puOn').disabled=!!changing;
  $('#puOff').disabled=changing==='off';
  $('#puOff').textContent=pending&&!changing?'重试远端关闭':'关掉';
  if(t){el.textContent=t;return}
  if(pending||confirmed){el.textContent=pending?'本机已停发 · 远端关闭待确认':'本机已停发 · 远端已确认关闭订阅';return}
  if(!home()){el.textContent='要从主屏幕上的 365 图标打开，才能开启通知';return}
  if(!on()){el.textContent='填好网址和口令，点「开启通知」';return}
  const j=last||{};
  el.textContent='已开启'+(j.last?` · 上次推送 ${fmtDate(j.last)}`:'')+(j.err?` · 上次失败（${fmtDate(j.err.t)}）：${j.err.msg}`:'')
}

async function disable(){
  if(changing==='off')return;
  const pending=isPending(marker());
  if(!S.pushOn&&!changing&&!pending)return toast('现在就是关着的');
  if(!confirm(pending?'重试关闭远端订阅？':'关掉推送？'))return;
  // Use the saved destination, never a half-edited input, for this last request.
  const target=connection(S.pushUrl,S.pushToken);
  invalidate();changing='off';S.pushOn=false;last=null;
  const id=crypto.randomUUID();
  let marked=false,stored=false,notice;
  S.pushOffPending=true;
  try{localStorage.setItem(CONSENT,'off-pending:'+id);marked=true}catch{}
  if(!marked&&stops)stops.postMessage({stamp:typeof marker()==='string'?marker():null,grant:S.pushGrant||null});
  const op=scope();
  status('本机已停发 · 正在保存关闭状态');
  try{
    try{
      await DB.set(CONSENT,'off-pending:'+id);stored=true;
      await DB.set('settings',S);
    }catch{}
    requireCurrent(op);
    if(!marked&&!stored)throw new Error('本次已停发，但关闭状态保存失败，请重试');
    status('本机已停发 · 正在关闭远端订阅');
    // Local cleanup must not wait for an inactive service worker to become ready.
    navigator.serviceWorker?.getRegistration?.().then(async reg=>{
      const sub=await reg?.pushManager?.getSubscription();
      if(current(op)||generation===op.generation&&String(marker()).endsWith(':'+id))await sub?.unsubscribe();
    }).catch(()=>{});
    const result=await api('/off',op,{target});
    if(result.ok!==true)throw new Error('远端未确认关闭订阅');
    requireCurrent(op);
    notice='本机已停发 · 远端已确认关闭订阅';
    S.pushOffPending=false;
    try{localStorage.setItem(CONSENT,'off-confirmed:'+id)}catch{}
    saveSettings();
    if(stored)await DB.req('readwrite',store=>{
      const read=store.get(CONSENT);
      read.onsuccess=()=>{
        if(read.result==='off-pending:'+id)store.put('off-confirmed:'+id,CONSENT);
      };
      return read;
    });
  }catch(e){
    if(!notice)notice=marked||stored?'本机已停发 · 远端关闭待确认':e.message;
  }finally{
    if(op.generation===generation){changing='';status(notice);if(notice)toast(notice)}
  }
}

/* ---------- 开启 ---------- */
async function enable(){
  if(changing)return;
  if(!home())return toast('要从主屏幕上的 365 图标打开，才能开启通知');
  if(!('PushManager' in window)||!('Notification' in window))return toast('这台手机不支持，iOS 要 16.4 以上');
  const target=connection($('#puUrl').value,$('#puToken').value);
  if(!target)return toast('请填写有效的 HTTPS 地址和口令');
  const saved=connection(S.pushUrl,S.pushToken);
  if(on()&&(target.base!==saved.base||target.token!==saved.token))
    return toast('请先关闭当前订阅，再启用新连接');
  invalidate();changing='on';
  let op=scope();
  status('正在开启…');
  try{
    const permission=await Notification.requestPermission();
    requireCurrent(op);
    if(permission!=='granted')throw new Error('没有允许通知，去「设置 → 通知 → 365」打开');
    const {key}=await api('/vapid',op,{target});
    if(!key)throw new Error('网址不对，打不开 /vapid');
    const reg=await navigator.serviceWorker.ready;
    const old=await reg.pushManager.getSubscription();
    requireCurrent(op);
    if(old)await old.unsubscribe();
    requireCurrent(op);
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:ub(key)});
    requireCurrent(op);
    const grant='on:'+crypto.randomUUID();
    localStorage.setItem(CONSENT,grant);
    S.pushGrant=grant;S.pushOffPending=false;S.pushUrl=target.base;S.pushToken=target.token;S.pushOn=true;
    op=scope();
    try{await DB.set('settings',S);requireCurrent(op);await DB.set(CONSENT,grant)}catch{
      if(current(op))S.pushOn=false;
      throw new Error('开启状态未能保存，请重试');
    }
    await sync(op,sub.toJSON());
    const result=await api('/test',op);
    if(result.err)throw new Error(result.err);
    if(current(op))toast('开好了，锁屏应该收到一条测试通知');
  }catch(e){if(current(op))toast('没开成：'+e.message)}
  finally{if(current(op)){changing='';status()}}
}

/* ---------- 接下来会发生的：他到下一站、回家、寄礼物 ---------- */
function events(){const T0=isoDate(today()),L=[],G={};
  for(const t of DATA.trips||[]){
    (t.stops||[]).forEach((s,i)=>{const d=addD(t.start,s.from);if(i&&d>=T0)L.push({k:'tp'+s.id,d,body:`到${s.city}了`})});
    const e=addD(t.start,t.days);
    if(e>=T0){L.push({k:'tb'+t.id,d:e,body:'回家了'});G[e]=G[e]||`你刚从${(t.stops||[]).map(s=>s.city).join('、')}回来，给她带了东西`}}
  for(let i=0;i<40;i++){const d=addD(T0,i),p=parseDate(d);
    for(const a of DATA.anniv||[]){if(!a.date)continue;
      if(a.type==='yearly'){if(a.date.slice(5)===d.slice(5))G[d]=`今天是「${a.name}」`}
      else{const n=daysBetween(parseDate(a.date),p)+1;if(n>1&&(n%100===0||n%365===0))G[d]=`今天是「${a.name}」的第 ${n} 天`}}}
  const lastG=Math.max(0,...(DATA.gifts||[]).map(g=>g.t));
  if(S.giftDay&&S.giftDay>=T0&&!G[S.giftDay]&&Date.now()-lastG>7*864e5)G[S.giftDay]='没什么特别的理由，就是想送她';
  const had=new Set((DATA.gifts||[]).map(g=>g.date));
  for(const d in G)if(d>=T0&&!had.has(d))L.push({k:'gf'+d,d,body:'给你寄了一个礼物',type:'gift',why:G[d]});
  return L}

/* ---------- 同步：人设、最近的聊天、规则 ---------- */
const recent=()=>DATA.chat.slice(-20).filter(m=>m.text).map(m=>({role:m.role,text:String(m.text).slice(0,1500)}));
function payload(){return {
  cfg:{provider:S.provider,apiKey:S.apiKey,model:S.model,baseUrl:S.baseUrl,name:S.hisName,awayHours:S.awayHours,awayMax:S.awayMax,split:S.split!==false,
    quietFrom:S.quietFrom,quietTo:S.quietTo,tz:-new Date().getTimezoneOffset(),momAuto:S.momAuto,callIn:S.callIn,
    lastMom:Math.max(0,...DATA.moments.filter(p=>p.author==='him').map(p=>p.t||0))},
  system:pushSys(),ev:events(),chat:recent()}}
async function sync(op,sub){
  requireCurrent(op);
  if(!on())throw new Error('推送未授权');
  const j=await api('/sync',op,{body:{...payload(),...(sub?{sub}:{})}});
  requireCurrent(op);
  last=j;sent=DATA.chat.length;status();return j
}

//* ---------- 取回他在你不在时做的事：收好了才让 Cloudflare 删 ---------- */
const gotIds=()=>{try{return JSON.parse(localStorage.getItem('365-pulled'))||[]}catch(e){return []}};
async function pull(op){if(!current(op)||!on()||pulling)return;pulling=true;
  try{const{pend}=await api('/pull',op);if(!current(op)||!on()||!pend?.length)return;
    const had=gotIds(),fresh=pend.filter(x=>!had.includes(x.id)).sort((a,b)=>a.t-b.t);
    let mo=false,gift=null,ch=false;
    /* 365 和锁屏各回了一遍：你还没接着回的话，聊天里换成锁屏上那一版 */
    const skip=new Set();
    for(const a of new Set(fresh.filter(x=>x.after).map(x=>x.after))){
      if(DATA.chat.some(m=>m.role==='user'&&m.t>a)){skip.add(a);continue}
      for(let i=DATA.chat.length-1;i>=0;i--){const m=DATA.chat[i];
        if(m.role==='model'&&m.t>a&&!m.pro&&!m.missed&&!m.call){DATA.chat.splice(i,1);ch=true}}}
    for(const x of fresh){
      if(x.type==='moment'){DATA.moments.push({id:uid(),author:'him',text:x.text,images:[],t:x.t,liked:false,comments:[]});mo=true}
      else if(x.type==='call'){DATA.chat.push({role:'model',text:'未接来电',missed:'未接',t:x.t});ch=true;
        localStorage.setItem('365-inmiss',JSON.stringify({t:x.t,k:'未接'}));localStorage.setItem('365-incall',isoDate(today()))}
      else if(x.type==='gift')gift=x.why;
      else if(x.after){if(skip.has(x.after))continue;
        DATA.chat.forEach(m=>{if(m.role==='user'&&m.status==='sent'){m.status='read';m.readAt=x.t}});
        DATA.chat.push({role:'model',text:x.text,t:x.t});ch=true}
      else if(x.text){DATA.chat.push({role:'model',text:x.text,t:x.t,pro:true});ch=true}}
    if(ch){DATA.chat.sort((a,b)=>a.t-b.t);await saveData('chat')}
    if(mo){DATA.moments.sort((a,b)=>b.t-a.t);await saveData('moments')}
    // Complete local bookkeeping even when consent changed during the writes.
    const stillOn=current(op)&&on();
    const completed=stillOn?fresh:fresh.filter(x=>x.type!=='gift');
    localStorage.setItem('365-pulled',JSON.stringify([...had,...completed.map(x=>x.id)].slice(-300)));
    if(ch||mo)refreshAll();
    if(!stillOn)return;
    if(gift&&!(DATA.gifts||[]).some(g=>g.date===isoDate(today())))window.makeGift?.(gift);
    api('/ack',op,{body:{ids:pend.map(x=>x.id)}}).catch(()=>{})}
  catch(e){}
  finally{pulling=false}}
async function back(op=scope()){navigator.clearAppBadge?.();caches.delete('365-badge').catch(()=>{});
  again.forEach(clearTimeout);
  if(!current(op)||!on())return;
  await pull(op);
  if(!current(op)||!on())return;
  try{await sync(op)}catch(e){status()}
  if(current(op)&&on())again=[20000,70000].map(ms=>setTimeout(()=>pull(op),ms))}

/* ---------- 切出去：他还欠你一句的话，交给 Cloudflare 回 ---------- */
function leave(){if(!on())return;again.forEach(clearTimeout);const L=DATA.chat.at(-1);
  if(L&&L.role==='user'&&!L.call&&!L.missed){handed.add(L.t);
    api('/reply',scope(),{body:{system:pushSys(),chat:recent(),after:L.t},keepalive:true}).catch(()=>{})}
  else api('/sync',scope(),{body:{away:true},keepalive:true}).catch(()=>{})}

const skipAway=()=>{if(on())try{localStorage.setItem('365-last',JSON.stringify(Date.now()))}catch{}};
window.addEventListener('visibilitychange',()=>{if(document.hidden)leave();else{skipAway();back()}},true);

mount();
function ready(){mount();
  if($('#puUrl')){$('#puUrl').value=S.pushUrl||'';$('#puToken').value=S.pushToken||''}
  skipAway();const op=scope();setTimeout(()=>back(op),1500)
}
if(localBootComplete)ready();else HOOKS.ready.push(ready);
HOOKS.page.push(n=>{mount();status()});
setInterval(()=>{if(on()&&!document.hidden&&DATA.chat.length!==sent)sync(scope()).catch(()=>{})},120000);
})();
