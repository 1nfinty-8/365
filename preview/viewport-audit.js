// Preview only. All measurements stay in this document until the user copies them.
(()=>{
  const rev=document.querySelector('meta[name=preview-revision]');
  if(!rev)return;
  const enabled=new URLSearchParams(location.search).has('viewportAudit');
  const open=document.createElement('a');
  open.href='?labPage=chat&viewportAudit=1';open.textContent='开始视口诊断';
  const button=document.createElement('button');
  button.type='button';button.textContent='复制本轮视口数值';
  HOOKS.ready.push(()=>document.querySelector('#page-me .wrap')?.append(enabled?button:open));
  if(!enabled)return;
  const history=[];
  const ids=['html','body','#app','#wallScene','#bg','#mask','#wallSourceCanvas','#surfaceCanvas','#page-chat','.chat-top','#chatAv','#msgs','.inputbar','#tabbar'];
  const rounded=n=>Math.round(n*100)/100;
  const probes=document.createElement('div');
  probes.style.cssText='position:fixed;inset:0 auto auto 0;width:0;height:0;overflow:hidden;contain:strict;visibility:hidden;pointer-events:none';
  probes.setAttribute('aria-hidden','true');
  for(const unit of ['vh','dvh','svh','lvh']){
    const probe=document.createElement('div');probe.style.height='100'+unit;probe.dataset.unit=unit;probes.append(probe);
  }
  document.body.append(probes);
  function snapshot(event){
    const v=window.visualViewport,root=document.documentElement;
    const boxes={},layout={};
    for(const selector of ids){
      const node=document.querySelector(selector);
      if(node){const r=node.getBoundingClientRect();boxes[selector]=[r.x,r.y,r.width,r.height].map(rounded);
        const css=getComputedStyle(node);
        layout[selector]=[css.position,css.height,css.paddingTop,css.paddingBottom,css.overflowY];
      }
    }
    return {ms:Math.round(performance.now()),event,revision:rev.content,
      standalone:matchMedia('(display-mode: standalone)').matches||navigator.standalone===true,
      controlled:!!navigator.serviceWorker?.controller,keyboard:document.body.classList.contains('kb'),
      visual:v&&{height:v.height,width:v.width,offsetTop:v.offsetTop,offsetLeft:v.offsetLeft,pageTop:v.pageTop,pageLeft:v.pageLeft,scale:v.scale},
      innerHeight,clientHeight:root.clientHeight,scrollHeight:root.scrollHeight,
      scrollTop:root.scrollTop,bodyScrollTop:document.body.scrollTop,scrollY,boxes,layout,
      units:Object.fromEntries([...probes.children].map(el=>[el.dataset.unit,el.offsetHeight]))};
  }
  window.previewViewportSample=snapshot;
  let frame=0,settled=0;
  function record(event){
    history.push(snapshot(event));if(history.length>180)history.shift();
  }
  function schedule(event){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;record(event.type)});
    clearTimeout(settled);settled=setTimeout(()=>record('settled'),280);
  }
  for(const type of ['resize','scroll'])visualViewport?.addEventListener(type,schedule);
  for(const type of ['resize','scroll','pageshow'])window.addEventListener(type,schedule);
  for(const type of ['focusin','focusout'])document.addEventListener(type,schedule);
  HOOKS.ready.push(()=>record('ready'));
  button.onclick=async()=>{
    try{await navigator.clipboard.writeText(JSON.stringify(history));button.textContent='已复制本轮视口数值'}
    catch{const file=new Blob([JSON.stringify(history)],{type:'application/json'}),url=URL.createObjectURL(file);
      const a=document.createElement('a');a.href=url;a.download='viewport.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
  };
})();
