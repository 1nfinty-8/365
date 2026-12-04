import {origins,revision} from './build.js';
import {mountSubject} from './subject.js';

const $=selector=>document.querySelector(selector);
const $$=selector=>document.querySelectorAll(selector);
const notice=text=>{$('#notice').textContent=text};
if(!origins.includes(location.origin)){
  document.querySelector('main').textContent='请使用本次部署的专属验收地址。';
  throw Error('Preview origin mismatch');
}

const database='infinity-b1-device-test';
const consent='infinity.push.consent';
const receiver='https://b1-receiver.invalid';
const routes=new Set(['vapid','sync','reply','pull','ack','test','run','off']);
const tab=crypto.randomUUID().slice(0,4);
const realSW=navigator.serviceWorker;
const broadcast=typeof BroadcastChannel==='function'?new BroadcastChannel(database):null;
let db,releaseSubscription,diskBroken=false,latchBroken=false;
let painting=false,dirty=false;

function openDatabase(){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(database,1);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('kv');
      open.result.createObjectStore('events',{autoIncrement:true});
    };
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
}
function transaction(store,mode,run){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode);
    const request=run(tx.objectStore(store));
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=()=>reject(tx.error||Error('transaction aborted'));
    tx.onerror=()=>reject(tx.error);
  });
}
const getSettings=()=>transaction('kv','readonly',store=>store.get('settings'));
function record(kind,value){
  const saved=transaction('events','readwrite',store=>store.add({kind,value,tab,at:Date.now()}));
  saved.then(()=>{broadcast?.postMessage(1);paint()}).catch(()=>notice('诊断记录保存失败，本轮结果无效。'));
  return saved;
}
const stopMarker=()=>{
  const m=localStorage.getItem(consent)||'';
  if(m.startsWith('off-pending:'))return '待确认';
  if(m.startsWith('off-confirmed:'))return '已确认';
  return m.startsWith('on:')?'开启':'初始';
};
async function paint(){
  if(painting){dirty=true;return}
  painting=true;
  try{
    const rows=await transaction('events','readonly',store=>store.getAll());
    const settings=await getSettings();
    let stopped=true,total=0,off=0,bad=0,blocked=0,counts={},recent=[];
    for(const row of rows){
      if(row.kind==='阶段')stopped=row.value==='确认关闭';
      if(row.kind==='计数'){total=off=bad=blocked=0;counts={};recent=[]}
      if(row.kind==='请求'){
        total++;counts[row.value]=(counts[row.value]||0)+1;
        if(row.value==='off')off++;
        else if(stopped&&row.value!=='vapid')bad++;
      }
      if(row.kind==='拦截'){blocked++;if(stopped)bad++}
      recent.push(row);
    }
    $('#violations').textContent=bad;$('#total').textContent=total;$('#off').textContent=off;
    $('#blocked').textContent=blocked;$('#result').classList.toggle('bad',bad>0||blocked>0);
    $('#routes').textContent=[...routes].map(r=>'/'+r+' '+(counts[r]||0)).join(' · ');
    $('#state').textContent='标记 '+stopMarker()+' · IndexedDB '+(settings?.pushOn?'开启':'关闭')+' · 标签 '+tab;
    $('#log').replaceChildren(...recent.slice(-18).reverse().map(row=>{
      const li=document.createElement('li');
      li.textContent=new Date(row.at).toLocaleTimeString('zh-CN')+' '+row.tab+' '+row.kind+' '+row.value;
      return li;
    }));
  }catch{notice('无法读取诊断记录，本轮结果无效。')}
  finally{painting=false;if(dirty){dirty=false;paint()}}
}
broadcast?.addEventListener('message',()=>{if(db)paint()});
window.addEventListener('focus',()=>{if(db)paint()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&db)paint()});
const fault=()=>$('#fault').value;

async function fakeFetch(input,init={}){
  let url;
  try{url=new URL(input)}catch{}
  const route=url?.pathname.slice(1);
  if(url?.origin!==receiver||!routes.has(route)||url.search||url.hash){
    await record('拦截','未知地址');throw Error('模拟接收端拒绝请求');
  }
  // Record at dispatch. Never retain request bodies, headers, addresses or tokens.
  await record('请求',route);
  if(route==='off'){
    const disk=await getSettings();
    await record('撤销时','标记 '+stopMarker()+' / IDB '+(disk?.pushOn?'开启':'关闭'));
    if(fault()==='off'){
      $('#fault').value='';
      return new Promise((_,reject)=>{
        const abort=()=>reject(new DOMException('已中止','AbortError'));
        if(init.signal.aborted)abort();else init.signal.addEventListener('abort',abort,{once:true});
      });
    }
  }
  const result=route==='vapid'?{key:'AA'}:route==='pull'?{pend:[]}:{ok:true};
  return {ok:true,status:200,json:async()=>result};
}
const mockSubscription={toJSON:()=>({endpoint:'https://subscription.invalid/synthetic'}),
  unsubscribe:async()=>true};
const mockManager={
  getSubscription:async()=>null,
  subscribe:async()=>{
    if(fault()==='subscribe'){
      $('#fault').value='';
      await record('订阅','回调已暂停');
      await new Promise(resolve=>{releaseSubscription=resolve;$('#release').disabled=false});
      await record('订阅','迟到回调已返回');
    }
    return mockSubscription;
  }
};
const registration={pushManager:mockManager};
const testNotifications={requestPermission:async()=>'granted'};
const dbAdapter={set:async(key,value)=>{
  if(diskBroken){await record('持久化','IDB 写入失败（注入）');throw Error('fixture storage failure')}
  await transaction('kv','readwrite',store=>store.put(value,key));
  await record('持久化',value.pushOn?'IDB 开启':'IDB 关闭');
}};
const storageAdapter={
  getItem:key=>localStorage.getItem(key),
  setItem(key,value){
    if(key===consent&&latchBroken){record('持久化','标记写入失败（注入）');throw Error('fixture storage failure')}
    localStorage.setItem(key,value);
    if(key===consent)record('持久化','标记 '+stopMarker());
  }
};

function showSW(){
  const file=realSW?.controller?.scriptURL.split('/').pop()||'等待接管';
  $('#swStatus').textContent='当前控制器 '+file;
  $('#update').disabled=!realSW?.controller;
}
async function installSW(edition){
  const reg=await realSW.register('/sw-'+edition+'.js',{scope:'/',updateViaCache:'none'});
  if(reg.installing)reg.installing.addEventListener('statechange',showSW);
  showSW();
}
async function boot(){
  db=await openDatabase();
  const S={pushOn:false,pushUrl:receiver,pushToken:'synthetic-device',apiKey:'synthetic-model',
    provider:'fixture',model:'fixture',hisName:'测试角色',callIn:true,split:true};
  const chat=[{role:'user',text:'合成消息：周六一起看书。',t:1}];
  // Seed once in a single transaction, including when two tabs first open together.
  await transaction('kv','readwrite',store=>{
    const read=store.get('settings');
    read.onsuccess=()=>{if(!read.result){store.put(S,'settings');store.put(chat,'chat')}};
  });
  Object.assign(S,await getSettings());
  const DATA={chat:await transaction('kv','readonly',s=>s.get('chat')),moments:[],gifts:[],trips:[],anniv:[]};
  const HOOKS={ready:[],page:[]};
  let saveTimer;
  mountSubject({
    S,DATA,DEFAULT:{},HOOKS,DB:dbAdapter,$,$$,fetch:fakeFetch,localStorage:storageAdapter,
    window:{Notification:testNotifications,PushManager:mockManager,addEventListener:window.addEventListener.bind(window)},
    navigator:{standalone:true,serviceWorker:{ready:Promise.resolve(registration),getRegistration:async()=>registration}},
    Notification:testNotifications,confirm:message=>{
      if(!window.confirm(message))return false;
      record('阶段','确认关闭');
      diskBroken=['disk','both'].includes(fault());latchBroken=fault()==='both';
      if(diskBroken)$('#fault').value='';
      return true;
    },
    toast:text=>notice(text.includes('锁屏')?'模拟接收端已确认':text),
    chatSystem:()=>'合成测试人设',today:()=>new Date(),isoDate:d=>d.toISOString().slice(0,10),
    parseDate:s=>new Date(s),fmtDate:n=>new Date(n).toLocaleTimeString(),uid:()=>crypto.randomUUID(),
    saveSettings:()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>dbAdapter.set('settings',S).catch(()=>{}),400)}
  });
  HOOKS.ready.forEach(fn=>fn());
  $('#puOn').addEventListener('click',()=>{diskBroken=latchBroken=false;record('阶段','手动开启')},true);
  // No credential entry surface exists in this preview.
  $('#puUrl').readOnly=true;$('#puToken').readOnly=true;
  $('#release').onclick=()=>{
    if(releaseSubscription){releaseSubscription();releaseSubscription=null;$('#release').disabled=true}
  };
  $('#pulse').onclick=()=>window.dispatchEvent(new Event('visibilitychange'));
  $('#clear').onclick=()=>record('计数','开始新一轮');
  $('#update').onclick=async()=>{
    const next=realSW.controller?.scriptURL.endsWith('/sw-a.js')?'b':'a';
    try{await installSW(next)}catch{notice('SW 更新失败，请记录浏览器模式。')}
  };
  $('#mode').textContent=(navigator.standalone||matchMedia('(display-mode: standalone)').matches)?'主屏幕 PWA':'浏览器';
  $('#build').textContent='受测提交 31b5185 · 预览 '+revision.slice(0,7)+' · 数据库 '+database;
  notice('模拟接收端已就绪');
  await paint();
  if(!realSW){$('#swStatus').textContent='此浏览器没有可用 Service Worker';$('#update').disabled=true;return}
  realSW.addEventListener('controllerchange',showSW);
  const existing=await realSW.getRegistration('/');
  if(!existing)await installSW('a');
  showSW();
}
boot().catch(()=>notice('验收环境初始化失败。请记录浏览器模式，不要使用本轮计数。'));
