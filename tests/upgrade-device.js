// Served only by the loopback test lab, after its browser capability mocks.
const timingPanel=document.getElementById('timing-panel');
if(timingPanel&&!window.labTrace){
  document.getElementById('timing-status').textContent='时序诊断脚本未就绪，请刷新本入口。';
}else if(timingPanel||new URLSearchParams(location.search).has('device')){
  const panel=timingPanel||document.createElement('section');
  if(!timingPanel){
  panel.style.cssText='position:fixed;inset:0;z-index:999999;overflow:auto;background:white;color:#222;padding:1rem';
  document.body.append(panel);
  const title=document.createElement('h2');title.textContent='B1 合成数据补验';panel.append(title);
  }else{document.getElementById('timing-status').remove()}
  const result=document.createElement('pre');panel.append(result);
  const trace=window.labTrace;
  function show(){
    result.textContent=(trace?'本次页面 '+trace.tab+'\n':'')+'安全脚本 '+(document.querySelector('#puSet')?'已加载':'未加载')+'\n本页请求 '+JSON.stringify(fixtureCalls)+'\n通知 '+(S.pushOn?'开启':'关闭')+
      '\n合成聊天 '+DATA.chat.filter(m=>m.text==='fixture').length;
  }
  function button(label,run){
    const b=document.createElement('button');b.textContent=label;b.style.margin='0.4rem';
    b.onclick=async()=>{try{await run();show()}catch(err){result.textContent=err.message}};
    panel.append(b);
  }
  button('导入合成旧备份',async()=>{
    const d={v:6,settings:{pushOn:true,pushUrl:'https://receiver.invalid',pushToken:'fixture'},chat:[{role:'user',text:'fixture',t:1}]};
    const file=new File([JSON.stringify(d)],'fixture.json',{type:'application/json'});
    await document.querySelector('#importFile').onchange({target:{files:[file],value:''}});
  });
  button('显式开启模拟通知',async()=>{
    document.querySelector('#puUrl').value='https://receiver.invalid';
    document.querySelector('#puToken').value='fixture';
    await document.querySelector('#puOn').onclick();
  });
  button('打开第二标签',()=>window.open(location.href));
  button('仅本页模拟标记写入失败',()=>{
    if(trace)return trace.inject();
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='infinity.push.consent')throw Error('合成存储故障');
      return set.call(this,k,v);
    };
  });
  button('重置本页计数',()=>{trace?.log('本页清零','历史发送事件保留');fixtureCalls.length=0});
  button('关闭模拟通知',()=>{
    const run=()=>document.querySelector('#puOff').onclick();
    if(!trace)return run();
    trace.log('点击关闭');
    return Promise.resolve(trace.during('关闭按钮',run)).then(()=>trace.log('关闭操作返回'));
  });
  button('模拟回前台',()=>{
    if(document.hidden){trace?.log('未模拟','当前标签不可见');return}
    window.dispatchEvent(new Event('visibilitychange'));
  });
  if(trace){
    button('标记本轮开始',()=>trace.log('本轮开始'));
    button('记录本页核对终点',()=>trace.log('核对终点'));
    const timeline=document.createElement('pre');
    timeline.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 monospace';
    panel.append(timeline);
    let reading=false;
    const time=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false})+'.'+String(Math.floor(t)%1000).padStart(3,'0');
    async function redraw(){
      if(reading)return;reading=true;
      try{
        const all=await trace.rows();
        const start=all.map(r=>r.event).lastIndexOf('本轮开始');
        const rows=all.slice(Math.max(0,start));
        const click=rows.slice().reverse().find(r=>r.event==='点击关闭');
        const stop=click&&rows.find(r=>r.tab===click.tab&&r.seq>click.seq&&r.event==='IDB 已提交'&&r.detail==='门禁 待撤销');
        const phase=r=>{
          if(!click)return '尚无关闭记录';
          function order(b){return r.tab===b.tab?r.seq-b.seq:r.t-b.t}
          if(order(click)<0)return '点击前';
          if(order(click)===0||stop&&order(stop)===0)return '同刻待判';
          if(stop&&order(stop)>0)return '提交后';
          return '关闭中';
        };
        const sends=rows.filter(r=>r.event==='模拟发送');
        // Verify the entire per-page sequence through each recorded endpoint.
        const closed=stop&&rows.find(r=>r.tab===stop.tab&&r.seq>stop.seq&&r.event==='关闭操作返回');
        const foreground=stop&&rows.find(r=>r.tab!==stop.tab&&r.t>stop.t&&r.event==='触发'&&r.detail==='模拟回前台');
        const peerEnd=foreground&&rows.slice().reverse().find(r=>r.tab===foreground.tab&&r.seq>foreground.seq&&r.event==='核对终点');
        const closerEnd=closed&&peerEnd&&rows.find(r=>r.tab===closed.tab&&r.t>peerEnd.t&&r.event==='核对终点');
        function contiguous(end){
          if(!end)return false;
          const seqs=new Set(all.filter(r=>r.tab===end.tab&&r.seq<=end.seq).map(r=>r.seq));
          return seqs.size===end.seq;
        }
        const health=trace.health;
        const complete=start>=0&&contiguous(closerEnd)&&contiguous(peerEnd)&&!health.pending&&!health.errorName;
        const windowSends=peerEnd?sends.filter(r=>r.t<=peerEnd.t):[];
        const ambiguous=windowSends.some(r=>phase(r)==='同刻待判');
        timeline.textContent='诊断日志 v2 · 本页待写 '+health.pending+' · 写入异常次数 '+health.errors+
          (health.errorName?' · '+health.errorName:'')+'\n'+
          (complete?'两页核对终点前序号完整':'等待两页核对终点及完整序号')+'\n'+
          '点击关闭 '+(click?time(click.t):'待记录')+' · 停发提交 '+(stop?time(stop.t):'待记录')+'\n'+
          '提交至第二标签终点的敏感发送 '+(complete&&!ambiguous?windowSends.filter(r=>phase(r)==='提交后'&&!r.detail.startsWith('/off')).length:'待判')+'\n'+
          rows.slice(-100).map(r=>time(r.t)+' '+r.tab.slice(0,8)+' #'+r.seq+' '+r.event+' '+r.detail+
            ' · '+r.from+' · 内存'+r.memory+'/本地'+r.ls+(r.hidden?' · 后台':' · 前台')+
            (r.event==='模拟发送'?' · '+phase(r):'')).join('\n');
      }catch{timeline.textContent='无法读取共享诊断，本轮无效'}finally{reading=false}
    }
    setInterval(redraw,500);redraw();
  }
  setInterval(show,500);
}
