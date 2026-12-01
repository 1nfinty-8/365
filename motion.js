// Shared visual policy. Business work never subscribes to this scheduler.
const Motion=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const timings=Object.freeze({press:180,release:200,page:280,overlay:240});
  function dismissOverlay(){
  const overlays=[
    ['#materialPanel:not([hidden])',()=>$('#materialCancel').click()],
    ['#viewer.show',node=>node.click()], ['#sheet.show',()=>$('#sheet .sh-cancel button').click()],
    ['.modal.show',node=>closeModal(node.id)], ['#callUI.show',()=>{}],
    ['#gfView.show',()=>$('#gvBack').click()], ['#reader.show',()=>$('#rdBack').click()],
    ['#dcPlay.show',()=>$('#dcpX').click()], ['#qr.show',()=>$('#qrX').click()]
  ];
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
  return {reduced,timings,dismissOverlay,visualFrame,
    ownsEdge:target=>!target.closest('#tabbar,#page-secret,#g2B,#hnList,#qrH')};
})();
