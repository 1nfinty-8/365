// Each pointer owns a single gesture. Page selection changes only after snap completion.
(()=>{
  const bar=document.getElementById('tabbar');
  const buttons=[...bar.querySelectorAll('button')];
  const reduced=Motion.reduced;
  let pointer=null,timer=0,pending=null,internalCommit=false,buttonWidth=0;
  const selected=()=>Math.max(0,buttons.findIndex(b=>b.classList.contains('on')));
  const state=name=>bar.dataset.lensState=name;
  const parameter=key=>parseFloat(getComputedStyle(bar).getPropertyValue(key));
  let previewTab=null;
  function preselect(index){
    const next=index==null?null:buttons[index];
    if(next===previewTab)return;
    previewTab?.classList.remove('preselected');previewTab=next;previewTab?.classList.add('preselected');
  }
  function measureWidth(){
    const width=buttons[0].getBoundingClientRect().width;
    if(width)buttonWidth=width;
    return width;
  }
  function position(index,width=buttonWidth||measureWidth()){
    const x=index*width+'px';
    if(bar.style.getPropertyValue('--lens-x')!==x)bar.style.setProperty('--lens-x',x);
  }
  function reset(){
    clearTimeout(timer);pending=null;
    preselect(null);state('idle');position(selected());bar.style.removeProperty('--stretch');
    bar.style.removeProperty('--light');
  }
  function settle(index,cancelled){
    clearTimeout(timer);pending=index;
    preselect(cancelled?null:index);state(cancelled?'cancelled':'settling');position(index);
    bar.style.removeProperty('--stretch');
    timer=setTimeout(()=>{
      if(!cancelled&&(index!==selected()||buttons[index].dataset.go==='home')){
        internalCommit=true;
        try{go(buttons[index].dataset.go,'tab')}finally{internalCommit=false}
      }
      reset();
    },reduced.matches?0:parameter('--snap-ms'));
  }
  function cancel(){
    const current=pointer;pointer=null;
    if(current&&bar.hasPointerCapture(current.id))bar.releasePointerCapture(current.id);
    settle(selected(),true);
  }
  const clamp=value=>Math.max(0,Math.min(buttons.length-1,value));
  bar.addEventListener('pointerdown',event=>{
    if(pointer){if(event.pointerId!==pointer.id)cancel();return}
    const button=event.target.closest('button');
    if(!event.isPrimary||event.button!==0||!button)return;
    clearTimeout(timer);pending=null;
    const first=buttons[0].getBoundingClientRect();
    if(first.width)buttonWidth=first.width;
    pointer={id:event.pointerId,start:event.clientX,last:event.clientX,time:event.timeStamp,
      left:first.left,width:first.width,index:buttons.indexOf(button)};
    preselect(pointer.index);state('pressed');position(pointer.index,first.width);
    bar.setPointerCapture(event.pointerId);
  });
  bar.addEventListener('pointermove',event=>{
    if(pointer?.id!==event.pointerId)return;
    if(bar.dataset.lensState==='pressed'&&Math.abs(event.clientX-pointer.start)<4)return;
    const x=clamp((event.clientX-pointer.left)/pointer.width-.5);
    const delta=event.clientX-pointer.last;
    const speed=Math.abs(delta)/Math.max(1,event.timeStamp-pointer.time);
    preselect(Math.round(x));state('dragging');position(x,pointer.width);
    bar.style.setProperty('--stretch',String(Math.min(1,speed*.65)));
    bar.style.setProperty('--light',delta>=0?'76%':'24%');
    pointer.last=event.clientX;pointer.time=event.timeStamp;
  });
  bar.addEventListener('pointerup',event=>{
    if(pointer?.id!==event.pointerId)return;
    const x=clamp((event.clientX-pointer.left)/pointer.width-.5);
    const index=bar.dataset.lensState==='dragging'?Math.round(x):pointer.index;
    pointer=null;settle(index,false);
  });
  for(const type of ['lostpointercapture','pointercancel'])
    bar.addEventListener(type,event=>{if(pointer?.id===event.pointerId)cancel()});
  document.addEventListener('pointerdown',event=>{if(pointer&&pointer.id!==event.pointerId)cancel()},true);
  bar.addEventListener('click',event=>{
    const button=event.target.closest('button');
    event.preventDefault();event.stopPropagation();
    if(button&&event.detail===0)settle(buttons.indexOf(button),false);
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(pointer)cancel();reset()}});
  HOOKS.page.push(()=>{if(!internalCommit){if(pointer)cancel();reset()}});
  HOOKS.ready.push(reset);
  const resize=()=>{
    const visible=bar.getBoundingClientRect().height>0;
    const width=visible?measureWidth():0;
    document.body.classList.toggle('has-dock',visible);
    if(pointer)cancel();else if(width)position(pending??selected(),width);
  };
  if(window.ResizeObserver)new ResizeObserver(resize).observe(bar);else window.addEventListener('resize',resize);
  reset();
})();
