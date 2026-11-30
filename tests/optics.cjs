const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await page.addInitScript(()=>{
   const proto=WebGLRenderingContext.prototype,original=proto.drawArrays;
   window.opticalDraws=0;
   proto.drawArrays=function(...args){if(this.canvas.id==='surfaceCanvas')window.opticalDraws++;return original.apply(this,args)};
  });
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/?wall=stripes');await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await page.locator('#splash').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.documentElement.dataset.optics==='gl'&&opticalDraws>=5);
  const read=()=>page.evaluate(()=>window.opticalDraws);
  // Startup and the rotating home reminder can each invalidate a single frame.
  // A continuous render loop cannot produce a 350 ms quiet interval.
  await page.waitForFunction(()=>{
   const now=performance.now();
   if(window.drawSample?.count!==opticalDraws)window.drawSample={count:opticalDraws,since:now};
   return now-window.drawSample.since>=350;
  },null,{timeout:4000,polling:40});
  const rect=await page.locator('.home-links button').first().boundingBox();
  assert.equal(rect.x,26);assert(rect.height>=60&&rect.height<=68);
  const inside={x:Math.round(rect.x+rect.width*.21),y:Math.round(rect.y+rect.height*.34),width:30,height:23};
  const outside={x:35,y:90,width:20,height:18};
  const capture=clip=>page.screenshot({clip});
  const gl=await capture(inside),wall=await capture(outside);
  async function renderer(value){
   await page.locator('#opticsMode').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('change'))},value);
   await page.waitForFunction(v=>document.documentElement.dataset.optics===v,value);
  }
  await renderer('css');assert(!gl.equals(await capture(inside)));assert(wall.equals(await capture(outside)));
  await renderer('gl');
  await page.evaluate(()=>{window.loss=document.querySelector('#surfaceCanvas').getContext('webgl').getExtension('WEBGL_lose_context');loss.loseContext()});
  await page.waitForFunction(()=>document.querySelector('#opticsStatus').textContent.includes('丢失'));
  await page.waitForTimeout(150);await page.evaluate(()=>loss.restoreContext());
  await page.waitForFunction(()=>document.documentElement.dataset.optics==='gl');
  const font=await page.locator('#dayNum').evaluate(el=>{const s=getComputedStyle(el);return [s.fontStyle,s.fontWeight,s.letterSpacing,s.fontFamily,s.fontSize]});
  assert.deepEqual(font.slice(0,3),['italic','300','-3px']);assert(font[3].startsWith('ui-serif'));assert(Math.abs(parseFloat(font[4])-117.99)<.1);
  await page.evaluate(()=>go('chat'));await page.waitForTimeout(400);const away=await read();await page.waitForTimeout(150);assert.equal(await read(),away);
  for(const pinned of [false,true]){
   const key=await page.evaluate(async pinned=>{
    const list=document.querySelector('#msgs'),input=document.querySelector('#chatInput'),shell=document.querySelector('#app'),head=document.querySelector('.chat-top');
    list.replaceChildren();for(let i=0;i<100;i++){const p=document.createElement('p');p.textContent='合成记录 '+i;list.append(p)}
    list.scrollTop=pinned?list.scrollHeight:150;input.value='合成未发送';input.focus({preventScroll:true});
    const y=list.scrollTop,original=shell.getBoundingClientRect().toJSON(),top=head.getBoundingClientRect().top;
    const set=(height,offset)=>{Object.defineProperties(visualViewport,{height:{configurable:true,value:height},offsetTop:{configurable:true,value:offset}});fit()};
    set(530,18);
    const during=shell.getBoundingClientRect(),inputBottom=document.querySelector('.inputbar').getBoundingClientRect().bottom;
    const stayed=pinned?list.scrollHeight-list.scrollTop-list.clientHeight<2:Math.abs(list.scrollTop-y)<2;
    const fixed=original.top===during.top&&original.height===during.height&&top===head.getBoundingClientRect().top;
    set(874,0);input.blur();
    delete visualViewport.height;delete visualViewport.offsetTop;fit();
    return [fixed,stayed,inputBottom>540&&inputBottom<=548,!document.body.classList.contains('chat-keyboard'),input.value,parseFloat(getComputedStyle(input).fontSize)];
   },pinned);assert.deepEqual(key,[true,true,true,true,'合成未发送',16]);
  }
  assert.deepEqual(errors,[]);console.log('Optics pixels, identical exterior wallpaper, idle, context loss/restore, font cascade and synthetic VisualViewport keyboard geometry passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
