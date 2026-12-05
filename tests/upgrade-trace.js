// Test origin only. Never store payloads, destinations, grants or headers.
(()=>{
  const key='infinity.push.consent';
  const tab=crypto.randomUUID();
  // Use native IDB directly, outside the application's DB adapter and injected Storage.setItem.
  const nativeOpen=IDBFactory.prototype.open.bind(indexedDB);
  const write=IDBObjectStore.prototype.put;
  const pending=[];
  let connection,writing=false,seq=0,source='',gate=null,inject=false;
  let errorName='',errors=0;
  function database(){
    if(!connection)connection=new Promise((ok,fail)=>{
      const r=nativeOpen('b1-timing-journal-v2',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('events',{keyPath:['tab','seq']});
      r.onsuccess=()=>{
        const db=r.result;
        db.onclose=()=>{connection=null};
        db.onversionchange=()=>{connection=null;db.close()};
        ok(db);
      };
      r.onerror=()=>fail(r.error);
    });
    return connection;
  }
  async function flush(){
    if(writing||!pending.length)return;
    writing=true;
    try{
      const db=await database();
      const batch=pending.slice();
      await new Promise((ok,fail)=>{
        const tx=db.transaction('events','readwrite');
        tx.oncomplete=ok;
        tx.onabort=()=>fail(tx.error||new DOMException('','AbortError'));
        for(const row of batch)write.call(tx.objectStore('events'),row);
      });
      pending.splice(0,batch.length);errorName='';
    }catch(e){
      const firstFailure=!errorName;
      errors++;errorName=e.name||'Error';
      if(firstFailure)log('诊断写入待补',errorName+' · 起始序号 #'+pending[0].seq,'诊断存储');
      const previous=connection;connection=null;
      previous?.then(db=>db.close(),()=>{});
    }finally{
      writing=false;
      if(pending.length)setTimeout(flush,errorName?1000:0);
    }
  }
  function state(v){
    if(v==null)return '无';
    for(const [prefix,name] of [['on:','开启'],['off-pending:','待撤销'],['off-confirmed:','已撤销'],['off-import:','导入停发']])
      if(typeof v==='string'&&v.startsWith(prefix))return name;
    return '其他';
  }
  function log(event,detail='',from=source||'页面'){
    let memory='未就绪',ls='不可读';
    try{memory=S.pushOn===true?'开启':'关闭'}catch{}
    try{ls=state(localStorage.getItem(key))}catch{}
    const row={tab,seq:++seq,t:performance.timeOrigin+performance.now(),event,detail,from,memory,ls,hidden:document.hidden};
    pending.push(row);flush();
    return row.seq;
  }
  function during(label,fn){
    const before=source;source=label;
    try{return fn()}finally{source=before}
  }
  // Wrap only the candidate's visibility callback and its own scheduled tasks.
  const subject=()=>String(new Error().stack).includes('push-b1.1.js');
  const listen=window.addEventListener.bind(window);
  window.addEventListener=function(type,fn,...opts){
    if(type!=='visibilitychange'||!subject())return listen(type,fn,...opts);
    return listen(type,function(e){
      const label=(e.isTrusted?'系统':'模拟')+(document.hidden?'转后台':'回前台');
      log('触发',label,label);return during(label,()=>fn.call(this,e));
    },...opts);
  };
  for(const name of ['setTimeout','setInterval']){
    const native=window[name].bind(window);
    window[name]=function(fn,ms,...args){
      if(![1500,20000,70000,120000].includes(ms)||typeof fn!=='function'||!subject())return native(fn,ms,...args);
      const label='定时 '+ms+'ms';
      return native(function(){return during(label,()=>fn.apply(this,args))},ms);
    };
  }
  const confirm=window.confirm.bind(window);
  window.confirm=msg=>{
    const yes=confirm(msg);
    if(source==='关闭按钮')log(yes?'确认关闭':'取消关闭');
    return yes;
  };
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
    if(this!==localStorage||k!==key)return set.call(this,k,v);
    try{
      if(inject)throw Error('合成存储故障');
      set.call(this,k,v);log('本地标记写入成功',state(v));
    }catch(err){log('本地标记写入失败',state(v));throw err}
  };
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,k){
    const tx=this.transaction;
    if(tx.db.name==='b1-upgrade-lab-home365'&&(k===key||k==='settings')){
      const what=k===key?'门禁 '+state(value):'设置 '+(value?.pushOn?'开启':'关闭');
      tx.addEventListener('complete',()=>log('IDB 已提交',what));
      tx.addEventListener('abort',()=>log('IDB 写入失败',what));
    }
    return put.apply(this,arguments);
  };
  function watchGate(){
    const get=DB.get.bind(DB);
    DB.get=function(k){
      if(k!==key)return get(k);
      const from=source||'异步续程', id=log('门禁读取开始','',from);
      return new Promise((resolve,reject)=>get(k).then(value=>{
        const read={from,id,state:state(value),matches:value==null||value===S.pushGrant};
        log('门禁读取完成','#'+id+' '+read.state+(read.matches?' · 设备授权匹配或旧格式':' · 设备授权不匹配'),from);
        gate=read;
        resolve(value); // api() checks this result and calls mock fetch in the next microtask.
        queueMicrotask(()=>{if(gate===read)gate=null});
      },err=>{log('门禁读取失败','#'+id,from);reject(err)}));
    };
  }
  function request(route){
    const from=gate?.from||({off:'关闭/重试',vapid:'显式开启'})[route]||'异步续程';
    log('模拟发送','/'+route+(gate?' · 门禁 #'+gate.id+' '+gate.state:''),from);
  }
  async function rows(){
    const journal=await database();
    return new Promise((ok,fail)=>{
      const r=journal.transaction('events').objectStore('events').getAll();
      r.onsuccess=()=>ok(r.result.sort((a,b)=>a.t-b.t||a.tab.localeCompare(b.tab)||a.seq-b.seq));
      r.onerror=()=>fail(r.error);
    });
  }
  window.labTrace={tab,log,during,request,watchGate,rows,get health(){return {pending:pending.length,errorName,errors}},
    inject(){inject=true;log('注入故障','仅本页 localStorage 标记写入')}};
  log('页面启动',window.labDisplayMode);
})();
