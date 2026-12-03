// Shared visual policy. Business work never subscribes to this scheduler.
const Motion=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const timings=Object.freeze({press:180,release:200,page:280,overlay:240,messageSend:160,messageReceive:190,chatMenuIn:150,chatMenuOut:120,swipeReturn:190,imageOpen:240,imageClose:200,imageSettle:205,overlayExit:200,feedbackIn:92,feedbackOut:172});
  const overlays=[
    ['#nativeImageViewer',()=>ImageViewer.close()],
    ['#viewer.show',node=>node.click()], ['#sheet.show,#sheet[data-overlay-motion]',node=>{if(!OverlayUI.dismiss(node))node.querySelector('.chat-dismiss,.sh-cancel button')?.click()}],
    ['.modal.show,.modal[data-overlay-motion]',node=>closeModal(node.id)], ['#callUI.show',()=>{}],
    ['#gfView.show',()=>$('#gvBack').click()], ['#reader.show',()=>$('#rdSet.show')?$('#rdAa').click():$('#rdBack').click()],
    ['#dcPlay.show',()=>$('#dcpX').click()], ['#sxDr.show',()=>$('#sdBg').click()],
    ['#ifView.show',node=>node.querySelector('[data-vx]').click()], ['#fgView.show',node=>node.querySelector('[data-fx]').click()], ['#qr.show',()=>$('#qrX').click()]
  ];
  const hasOverlay=()=>overlays.some(([selector])=>document.querySelector(selector));
  function dismissOverlay(){
    const open=overlays.flatMap(([selector,close])=>[...document.querySelectorAll(selector)].map(node=>({node,close,z:Number(getComputedStyle(node).zIndex)||0})));
    open.sort((a,b)=>b.z-a.z||((a.node.compareDocumentPosition(b.node)&Node.DOCUMENT_POSITION_FOLLOWING)?1:-1));
    if(open.length){open[0].close(open[0].node);return true}
    return false;
  }
  function visualFrame(draw,visible){
    let id=0;
    function wake(){
      if(!id&&!document.hidden&&visible())id=requestAnimationFrame(time=>{
        id=0;if(!document.hidden&&visible()&&draw(time))wake();
      });
    }
    function stop(){cancelAnimationFrame(id);id=0}
    return {wake,stop};
  }
  function visualGroup(){
    const running=new Map();
    function cancel(node){
      const current=running.get(node);
      if(current){running.delete(node);current.cancel()}
    }
    function stop(){for(const node of running.keys())cancel(node)}
    return {
      play(node,frames,options){
        if(reduced.matches||document.hidden||!node?.isConnected||!node.animate)return;
        cancel(node);
        const animation=node.animate(frames,options);running.set(node,animation);
        const finish=()=>{if(running.get(node)===animation)running.delete(node)};
        animation.finished.then(finish,finish);
        return animation;
      },
      prune(){for(const node of running.keys())if(!node.isConnected)cancel(node)},
      stop
    };
  }
  const hapticTypes=new Set(['light','medium','selection','success','warning','error']);
  function haptic(type){
    if(!hapticTypes.has(type))return;
    // An iOS wrapper can register this WKWebView message handler and receive the semantic type.
    try{window.webkit?.messageHandlers?.hapticFeedback?.postMessage(type)}catch{}
  }
  const modes=new Set(['full','smart','eco']),key='365-performance-mode';
  function setMode(value,persist=true){
    const mode=modes.has(value)?value:'full';
    if(persist)localStorage.setItem(key,mode);
    document.documentElement.dataset.performanceMode=mode;
  }
  try{setMode(localStorage.getItem(key),false)}catch{setMode('full',false)}
  document.addEventListener('visibilitychange',()=>{
    document.documentElement.toggleAttribute('data-visual-suspended',document.hidden);
  });
  return {setMode,reduced,timings,dismissOverlay,hasOverlay,visualFrame,visualGroup,haptic,
    ownsEdge:target=>!target.closest('#tabbar,#page-secret,#g2B,#hnList,#qrH')};
})();
