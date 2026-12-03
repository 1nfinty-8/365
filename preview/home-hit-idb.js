(() => {
  const items=[],connections=new WeakMap();
  let sequence=0;
  const now=()=>Math.round(performance.now()*100)/100;
  function note(kind,details={}){
    items.push({kind,at:now(),visibility:document.visibilityState,...details});
    if(items.length>96)items.shift();
  }
  function failure(kind,error,details={}){
    const stack=error?.stack||new Error().stack||'';
    const frames=[...stack.matchAll(/(?:https?:\/\/[^/\s)]+)?\/(?:[a-zA-Z0-9_-]+\/)*([a-zA-Z0-9_.-]+\.js):(\d+):(\d+)/g)]
      .filter(match=>match[1]!=='home-hit-idb.js').slice(0,5).map(match=>match.slice(1).join(':'));
    // Do not copy request keys or application data into the report.
    note(kind,{name:error?.name??'Error',
      closing:/clos(?:ing|ed)|close pending/i.test(error?.message??''),frames,...details});
  }
  function info(db){
    let state=connections.get(db);
    if(!state){state={id:++sequence,transactions:0,closeRequested:false,closedEvent:false};connections.set(db,state)}
    return state;
  }
  window.homeHitIDB={note,failure,report(){
    const db=typeof DB!=='undefined'?DB.db:null;
    return {timeOrigin:performance.timeOrigin,source:'performance.now',currentConnection:db?{...info(db)}:null,events:items.slice()};
  }};
  const factory=window.IDBFactory?.prototype,database=window.IDBDatabase?.prototype;
  if(factory&&database){
    const open=factory.open,close=database.close,transaction=database.transaction;
    factory.open=function(...args){
      note('open-request',{version:typeof args[1]==='number'?args[1]:null});
      let request;
      try{request=open.apply(this,args)}catch(error){failure('open-throw',error);throw error}
      request.addEventListener('blocked',e=>note('open-blocked',{oldVersion:e.oldVersion,newVersion:e.newVersion}));
      request.addEventListener('error',()=>failure('open-error',request.error),{once:true});
      request.addEventListener('success',()=>{
        const db=request.result,state=info(db),id=state.id;
        note('open-success',{id,version:db.version});
        db.addEventListener('versionchange',e=>note('versionchange',{id,oldVersion:e.oldVersion,newVersion:e.newVersion}));
        db.addEventListener('close',()=>{state.closedEvent=true;note('close-event',{id})});
        db.addEventListener('abort',e=>failure('transaction-abort',e.target.error,{id}),true);
        db.addEventListener('error',e=>failure('database-error-event',e.target.error,{id}),true);
      },{once:true});
      return request;
    };
    database.close=function(...args){
      const state=info(this);
      failure('close-call',null,{id:state.id,transactions:state.transactions});
      const result=close.apply(this,args);
      state.closeRequested=true;
      return result;
    };
    database.transaction=function(...args){
      const state=info(this);
      try{
        const result=transaction.apply(this,args);
        state.transactions++;
        return result;
      }catch(error){
        failure('transaction-throw',error,{id:state.id,mode:args[1]??'readonly',
          closeRequested:state.closeRequested,closedEvent:state.closedEvent});
        throw error;
      }
    };
  }
  for(const type of ['pagehide','pageshow'])window.addEventListener(type,e=>note(type,{persisted:e.persisted}));
  document.addEventListener('visibilitychange',()=>note('visibilitychange'));
  for(const type of ['error','unhandledrejection'])window.addEventListener(type,event=>{
    const error=type==='error'?event.error:event.reason;
    if(error&&(/IDBDatabase|IndexedDB|database connection|TransactionInactive/i.test(error.message??'')||
      error.name==='InvalidStateError'))failure(type,error);
  });
})();
