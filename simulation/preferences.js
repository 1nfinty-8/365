// Only copied into the isolated synthetic preview. No network or push API calls.
(()=>{
  const key='preview365-heartbeat-demo';
  const defaults={enabled:false,paused:false,frequency:'natural',start:'22:00',end:'07:00',content:false};
  let prefs;
  try{prefs={...defaults,...JSON.parse(localStorage.getItem(key)||'{}')}}catch{prefs={...defaults}}
  HOOKS.ready.push(()=>{
    const host=document.querySelector('#page-msgset .wrap');if(!host)return;
    const panel=document.createElement('section');panel.className='sec glass';
    panel.innerHTML='<h3>主动联系 <em>Heartbeat</em></h3><label class="chk"><input data-pref="enabled" type="checkbox">启用主动联系模拟</label><label class="f">频率<select data-pref="frequency"><option value="quiet">安静一点</option><option value="natural">自然联系</option><option value="often">多陪陪我</option></select></label><label class="f">免打扰开始<input type="time" data-pref="start"></label><label class="f">免打扰结束<input type="time" data-pref="end"></label><label class="chk"><input type="checkbox" data-pref="content">锁屏显示消息内容</label><label class="chk"><input type="checkbox" data-pref="paused">暂停后台任务</label><button id="testBell" class="pill" aria-label="测试模拟铃铛"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 17c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7zM10 20q2 2 4 0"/></svg> 测试通知</button><p role="status"></p><a href="jobs.html">SQLite 模拟运行结果</a>';
    host.append(panel);
    const sync=document.createElement('button');sync.className='pill ghost';sync.textContent='取回合成任务回复';panel.append(sync);
    sync.onclick=async()=>{
      sync.disabled=true;
      try{
        // Same shape as GET /jobs/{id}. The preview transport never contacts a host.
        const result={id:'fixture-background-result-v1',body:'合成后台回信：这条消息只取回一次。'};
        const tx=DB.db.transaction('kv','readwrite'),kv=tx.objectStore('kv'),get=kv.get('chat');
        let inserted=false,stored;
        const complete=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
        get.onsuccess=()=>{
          stored=get.result||[];
          if(stored.some(m=>m.serverMessageId===result.id))return;
          stored.push({serverMessageId:result.id,role:'model',text:result.body,t:Date.now()});kv.put(stored,'chat');inserted=true;
        };
        await complete;
        if(!DATA.chat.some(m=>m.serverMessageId===result.id))DATA.chat.push(stored.find(m=>m.serverMessageId===result.id));
        panel.querySelector('[role=status]').textContent=inserted?'合成回复已保存，可到聊天查看。':'这条合成回复已经取回。';
      }catch{panel.querySelector('[role=status]').textContent='回复暂未取回，可以重试。'}finally{sync.disabled=false}
    };
    for(const el of panel.querySelectorAll('[data-pref]')){
      const k=el.dataset.pref;if(el.type==='checkbox')el.checked=prefs[k];else el.value=prefs[k];
      el.onchange=()=>{prefs[k]=el.type==='checkbox'?el.checked:el.value;localStorage.setItem(key,JSON.stringify(prefs))};
    }
    panel.querySelector('button').onclick=e=>{
      const icon=e.currentTarget.querySelector('svg');
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)icon.animate?.([{transform:'rotate(-12deg)'},{transform:'rotate(10deg)'},{transform:'rotate(0)'}],{duration:280});
      const date=new Date(),time=String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
      const quiet=prefs.start<=prefs.end?time>=prefs.start&&time<prefs.end:time>=prefs.start||time<prefs.end;
      panel.querySelector('[role=status]').textContent=prefs.paused||!prefs.enabled?'模拟已暂停':quiet?'模拟免打扰时段':prefs.content?'模拟锁屏消息：一封合成来信':'模拟锁屏提示：365 有新消息';
    };
  });
})();
