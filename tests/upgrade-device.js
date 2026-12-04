// Served only by the loopback test lab, after its browser capability mocks.
if(location.search==='?device'){
  const panel=document.createElement('section');
  panel.style.cssText='position:fixed;inset:0;z-index:999999;overflow:auto;background:white;color:#222;padding:1rem';
  document.body.append(panel);
  const title=document.createElement('h2');title.textContent='B1 合成数据补验';panel.append(title);
  const result=document.createElement('pre');panel.append(result);
  function show(){
    result.textContent='安全脚本 '+(document.querySelector('#puSet')?'已加载':'未加载')+'\n本页请求 '+JSON.stringify(fixtureCalls)+'\n通知 '+(S.pushOn?'开启':'关闭')+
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
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='infinity.push.consent')throw Error('合成存储故障');
      return set.call(this,k,v);
    };
  });
  button('重置本页计数',()=>{fixtureCalls.length=0});
  button('关闭模拟通知',()=>document.querySelector('#puOff').onclick());
  button('模拟回前台',()=>window.dispatchEvent(new Event('visibilitychange')));
  setInterval(show,500);
}
