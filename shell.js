/* Movable CSS lens. Only pointer movement and tab changes update the compositor. */
(()=>{
  const bar=document.getElementById('tabbar');
  const buttons=[...bar.querySelectorAll('button')];
  let pointer=null,suppress=false;
  function geometry(){
    const first=buttons[0];
    return {left:first.getBoundingClientRect().left,width:first.offsetWidth};
  }
  function snap(){
    const index=Math.max(0,buttons.findIndex(button=>button.classList.contains('on')));
    bar.style.setProperty('--lens-x',index*geometry().width+'px');
    bar.style.setProperty('--stretch','1');bar.style.removeProperty('--light');
    bar.classList.remove('tracking');
  }
  function end(event,cancelled){
    if(!pointer||event.pointerId!==pointer.id)return;
    const drag=pointer;pointer=null;
    if(drag.moved){
      suppress=true;
      setTimeout(()=>{suppress=false},0);
      if(!cancelled)go(buttons[drag.index].dataset.go,'tab');
    }
    snap();
  }
  bar.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||pointer)return;
    pointer={id:event.pointerId,start:event.clientX,last:event.clientX,time:event.timeStamp,moved:false};
  });
  bar.addEventListener('pointermove',event=>{
    if(pointer?.id!==event.pointerId)return;
    if(!pointer.moved&&Math.abs(event.clientX-pointer.start)<5)return;
    const {left,width}=geometry();if(!width)return;
    if(!pointer.moved){bar.setPointerCapture(event.pointerId);pointer.moved=true;bar.classList.add('tracking')}
    const x=Math.max(0,Math.min(3,(event.clientX-left)/width-.5));
    const speed=Math.abs(event.clientX-pointer.last)/Math.max(1,event.timeStamp-pointer.time);
    bar.style.setProperty('--light',event.clientX>=pointer.last?'72%':'28%');
    pointer.index=Math.round(x);pointer.last=event.clientX;pointer.time=event.timeStamp;
    bar.style.setProperty('--lens-x',x*width+'px');
    bar.style.setProperty('--stretch',String(1+Math.min(.24,speed*.12)));
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])
    bar.addEventListener(type,event=>end(event,type!=='pointerup'));
  bar.addEventListener('pointerleave',event=>{if(!pointer?.moved)end(event,true)});
  bar.addEventListener('click',event=>{if(suppress){event.preventDefault();event.stopPropagation()}},true);
  HOOKS.page.push(snap);HOOKS.ready.push(snap);
  if(window.ResizeObserver)new ResizeObserver(snap).observe(bar);else window.addEventListener('resize',snap);
})();
