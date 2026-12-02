const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
  try{
    const page=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
      return r.fulfill({path:path.join(root,url.pathname==='/'?'index.html':url.pathname)});
    });
    const ready=()=>page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
    await page.goto(origin+'/?labPage=chat');await ready();
    const input=page.locator('#chatInput'),button=page.locator('#sendBtn');
    const count=()=>page.evaluate(()=>DATA.chat.filter(message=>message.role==='user').length);
    const last=()=>page.evaluate(()=>DATA.chat.findLast(message=>message.role==='user')?.text);
    await page.evaluate(()=>{window.webReply=()=>new Promise(()=>{})});
    const initial=await count();
    assert.equal(await input.getAttribute('enterkeyhint'),'send');
    await input.fill('本地第一行');await input.press('Shift+Enter');await input.press('a');
    assert.equal(await input.inputValue(),'本地第一行\na');
    const focusedBefore=await input.evaluate(el=>document.activeElement===el);
    await input.press('Enter');
    assert.equal(await count(),initial+1);assert.equal(await last(),'本地第一行\na');
    assert.equal(await input.evaluate(el=>document.activeElement===el),focusedBefore);
    await input.press('Enter');await button.click();
    assert.equal(await count(),initial+1);
    await input.fill('长按不发送');
    assert.equal(await input.dispatchEvent('keydown',{key:'Enter',repeat:true}),undefined);
    assert.equal(await count(),initial+1);assert.equal(await input.inputValue(),'长按不发送');
    await input.press('Enter');assert.equal(await count(),initial+2);
    const confirmCandidate=(phase)=>input.evaluate((el,phase)=>{
      const event=(name,options)=>el.dispatchEvent(new KeyboardEvent(name,{key:'Enter',cancelable:true,...options}));
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      event('keydown',{isComposing:true});
      el.dispatchEvent(new CompositionEvent('compositionend',{data:'中文'}));
      if(phase==='chrome')event('keydown',{isComposing:true});
      if(phase==='webkit-229')event('keydown',{keyCode:229});
      if(phase==='webkit-compositionend-first')event('keydown',{});
      event('keyup',{});
      el.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertLineBreak',cancelable:true}));
    },phase);
    for(const phase of ['chrome','webkit-229','webkit-compositionend-first']){
      await input.fill('中文候选');await confirmCandidate(phase);
      assert.equal(await count(),initial+2);assert.equal(await input.inputValue(),'中文候选');
    }
    await page.waitForTimeout(75);
    const soft=()=>input.evaluate(el=>el.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertLineBreak',cancelable:true})));
    assert.equal(await soft(),false);
    assert.equal(await count(),initial+3);assert.equal(await last(),'中文候选');

    await page.locator('#tabbar [data-go=me]').click();
    await page.locator('#page-me .me-go').filter({hasText:'聊天设置'}).click();
    const preference=page.getByRole('checkbox',{name:'回车键发送'});
    assert(await preference.isChecked());
    const mutations=await preference.evaluate(el=>{
      const observer=new MutationObserver(()=>{});
      observer.observe(document.querySelector('#msgs'),{subtree:true,attributes:true,childList:true});
      el.click();
      const count=observer.takeRecords().length;
      observer.disconnect();
      return count;
    });
    assert.equal(await input.getAttribute('enterkeyhint'),'enter');
    assert.equal(mutations,0);
    assert(await page.evaluate(async()=>{
      for(let i=0;i<60;i++){
        if((await DB.get('settings'))?.enterSend===false)return true;
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      return false;
    }));
    await page.reload();await ready();
    assert.equal(await input.getAttribute('enterkeyhint'),'enter');
    await input.fill('关闭后换行');await input.press('Enter');await input.press('b');
    assert.equal(await input.inputValue(),'关闭后换行\nb');
    assert.equal(await soft(),true);assert.equal(await count(),initial+3);
    await button.click();assert.equal(await count(),initial+4);assert.equal(await last(),'关闭后换行\nb');
    assert.deepEqual(errors,[]);
    console.log('Default, Shift+Enter, repeat/empty, IME, soft beforeinput, preferences, focus, and no list rebuild passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
