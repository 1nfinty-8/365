const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
  try{
    const page=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const timer=window.setTimeout;
      // Shorten only the network deadline in this fixture.
      window.setTimeout=(callback,ms,...args)=>timer(callback,ms===120000?1800:ms,...args);
      const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D;
      window.opticalWork={draws:0,uploads:0};
      gl.drawArrays=function(...args){opticalWork.draws++;return draw.apply(this,args)};
      gl.texImage2D=function(...args){opticalWork.uploads++;return upload.apply(this,args)};
      const animate=Element.prototype.animate;
      window.stackEntrances=0;
      Element.prototype.animate=function(...args){
        if(this.matches('#msgs .stack'))stackEntrances++;
        return animate.apply(this,args);
      };
    });
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
      return r.fulfill({path:path.join(root,url.pathname==='/'?'index.html':url.pathname)});
    });
    await page.goto(origin+'/?labPage=chat');
    await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
    await page.locator('#splash').waitFor({state:'hidden'});
    await page.evaluate(()=>{
      DATA.chat=Array.from({length:110},(_,i)=>({role:'user',text:'历史 '+i,t:1700000000000+i*1000,status:'read'}));
      S.split=true;refreshAll();
      window.webReply=(sys,messages,options)=>new Promise((resolve,reject)=>{
        window.request={resolve,reject,signal:options.signal};
      });
    });
    const typing=page.locator('#msgs .typing'),input=page.locator('#chatInput');
    async function send(text){await input.fill(text);await input.press('Enter');await typing.waitFor()}
    const played=()=>page.evaluate(()=>stackEntrances);
    const playState=()=>typing.locator('i').first().evaluate(el=>getComputedStyle(el).animationPlayState);
    const request=()=>page.waitForFunction(()=>Boolean(window.request));
    await send('先看到三点');
    assert.equal(await typing.locator('i').count(),3);
    assert.equal(await page.locator('#status').innerText(),'');
    assert.equal(await page.evaluate(()=>Boolean(window.request)),false);
    await page.waitForFunction(()=>document.querySelector('.typing-visible'));
    assert.equal(await playState(),'running');
    await page.waitForTimeout(400);
    const idle=await page.evaluate(()=>({...opticalWork}));
    await page.waitForTimeout(380);
    assert.deepEqual(await page.evaluate(()=>({...opticalWork})),idle);
    await page.evaluate(()=>{window.placeholder=document.querySelector('.typing');document.querySelector('#msgs').scrollTop=50});
    await page.waitForFunction(()=>!document.querySelector('.typing-visible'));
    assert.equal(await playState(),'paused');
    const top=await page.locator('#msgs').evaluate(el=>el.scrollTop);
    await request();
    await page.evaluate(()=>{window.request.resolve('第一段回复\n第二段回复');window.request=null});
    await page.getByText('第一段回复',{exact:true}).waitFor({state:'attached'});
    assert.equal(await typing.count(),0);
    assert(await page.evaluate(()=>[...document.querySelectorAll('.row.him .bubble')]
      .some(node=>node===window.placeholder&&node.textContent==='第一段回复')));
    await page.getByText('第二段回复',{exact:true}).waitFor({state:'attached'});
    assert.equal(await page.locator('#msgs').evaluate(el=>el.scrollTop),top);

    await page.locator('#msgs').evaluate(el=>el.scrollTop=el.scrollHeight);
    await send('末尾等待');
    await page.waitForFunction(()=>document.querySelector('.typing-visible'));
    await page.evaluate(()=>go('home'));
    await page.waitForFunction(()=>!document.querySelector('.typing-visible'));
    await request();
    assert.equal(await page.evaluate(()=>window.request.signal.aborted),false);
    await page.evaluate(()=>go('chat'));
    await typing.waitFor();
    await page.evaluate(()=>{document.querySelector('#msgs').scrollTop=document.querySelector('#msgs').scrollHeight});
    await page.waitForFunction(()=>document.querySelector('.typing-visible'));
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await playState(),'paused');
    await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
    await page.waitForFunction(()=>document.querySelector('.typing-visible'));
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await typing.locator('i').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    const previous=await played();
    await page.evaluate(()=>{window.request.resolve('末尾第一段\n末尾第二段');window.request=null});
    await page.getByText('末尾第二段',{exact:true}).waitFor({state:'attached'});
    assert.equal(await played(),previous+1);
    await send('取消');
    await request();
    await page.evaluate(()=>{window.request.reject(new DOMException('已取消','AbortError'));window.request=null});
    await typing.waitFor({state:'detached'});
    await page.locator('#rtBtn').waitFor();
    await send('超时');
    await request();
    await typing.waitFor({state:'detached',timeout:3000});
    assert.equal(await page.evaluate(()=>window.request.signal.aborted),true);
    await page.locator('#rtBtn').waitFor();
    assert.deepEqual(errors,[]);
    console.log('Early dots, reused bubble, reading anchor, later arrival, hidden/offscreen pause, abort and timeout passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
