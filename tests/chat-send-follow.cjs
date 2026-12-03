const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173',root=path.resolve('.preview');

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
   return route.fulfill({path:path.join(root,url.pathname==='/'?'index.html':url.pathname)});
  });
  await page.goto(origin+'/?wall=stripes&labPage=chat&chatPerf=10000');
  await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  await page.evaluate(()=>{
   Object.assign(S,{greet:false,awayHours:0,idleMin:0,pushOn:false});
   window.webReply=()=>new Promise(()=>{});
  });
  await page.locator('#splash').waitFor({state:'hidden'});
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const input=page.locator('#chatInput'),quote=page.locator('#rqBar.show'),list=page.locator('#msgs');
  const point=()=>page.evaluate(()=>{
   const list=document.querySelector('#msgs'),y=list.getBoundingClientRect().top+list.clientHeight*.44;
   const node=[...list.querySelectorAll('.row.him[data-chat-key] .bubble')].find(n=>n.getBoundingClientRect().top>=y);
   const rect=node.getBoundingClientRect();
   return {x:Math.round(rect.left+rect.width*.80),y:Math.round(rect.top+rect.height/2),text:node.textContent.trim()};
  });
  const historical=async()=>{
   await list.evaluate(node=>node.scrollTop=2400);
   await page.waitForFunction(()=>Math.abs(document.querySelector('#msgs').scrollTop-2400)<2);
  };
  const top=()=>list.evaluate(n=>n.scrollTop);
  const near=async basis=>assert(Math.abs(await top()-basis)<2);
  const latest=async text=>{
   await page.waitForFunction(text=>DATA.chat.at(-1)?.text===text,text,{timeout:3000});
   const result=await page.evaluate(text=>{
    const list=document.querySelector('#msgs'),row=[...list.querySelectorAll('.row[data-chat-key]')].at(-1);
    const box=list.getBoundingClientRect(),bubble=row.querySelector('.bubble')?.getBoundingClientRect(),
     quote=row.querySelector('.rq-in')?.getBoundingClientRect();
    return {text:DATA.chat.at(-1).text,role:DATA.chat.at(-1).role,count:list.querySelectorAll('.row[data-chat-key]').length,
     bottom:list.scrollHeight-list.clientHeight-list.scrollTop,
     visible:Boolean(bubble&&bubble.top>=box.top-2&&(quote??bubble).bottom<=box.bottom+2),
     typing:Boolean(list.querySelector('.typing')),includesQuote:Boolean(row.querySelector('.rq-in')),length:DATA.chat.length};
   },text);
   assert.equal(result.text,text);assert.equal(result.role,'user');
   assert.equal(result.count,300);assert(result.bottom<2);
   assert(result.visible);assert(result.typing);
   return result;
  };
  const keyboard=async open=>{
   await page.evaluate(open=>{
    if(open)Object.defineProperty(visualViewport,'height',{value:548,configurable:true});
    else delete visualViewport.height;
    visualViewport.dispatchEvent(new Event('resize'));
   },open);
   await page.waitForFunction(open=>document.body.classList.contains('chat-keyboard')===open,open);
  };
  await historical();
  const before=await top(),p=await point(),initialCount=await page.evaluate(()=>DATA.chat.length);
  assert(initialCount>=10000);
  await touch('touchStart',[{x:p.x,y:p.y}]);
  await touch('touchMove',[{x:p.x-26,y:p.y}]);
  await touch('touchMove',[{x:p.x-78,y:p.y}]);
  await touch('touchEnd');
  await quote.waitFor();
  assert((await quote.innerText()).includes(p.text));
  await near(before);
  await input.fill('滑动引用后的回复');
  await keyboard(true);await near(before);
  await page.locator('#sendBtn').click();
  const first=await latest('滑动引用后的回复');
  assert(first.includesQuote);assert.equal(first.length,initialCount+1);
  await keyboard(false);await latest('滑动引用后的回复');

  await historical();
  const oldTop=await top(),held=await point();
  await touch('touchStart',[{x:held.x,y:held.y}]);
  await page.locator('.chat-actions').waitFor();
  await touch('touchEnd');
  await page.locator('.chat-actions').getByRole('button',{name:'回复',exact:true}).tap();
  await quote.waitFor();await near(oldTop);
  await input.fill('保留失败草稿');
  await input.dispatchEvent('compositionstart');await input.press('Enter');
  assert.equal((await input.inputValue()).trim(),'保留失败草稿');await near(oldTop);
  await input.dispatchEvent('compositionend');await page.waitForTimeout(150);
  await page.evaluate(()=>{window.frozenFixture=DATA.chat;DATA.chat=Object.freeze([...DATA.chat])});
  await page.locator('#sendBtn').click();
  assert.equal((await input.inputValue()).trim(),'保留失败草稿');await quote.waitFor();await near(oldTop);
  assert.equal(await page.evaluate(()=>DATA.chat.length),initialCount+1);
  await page.evaluate(()=>{DATA.chat=window.frozenFixture});
  await input.press('Enter');
  assert((await latest('保留失败草稿')).includesQuote);

  await historical();
  const readTop=await top();
  const cancelPoint=await point();
  await touch('touchStart',[{x:cancelPoint.x,y:cancelPoint.y}]);
  await touch('touchMove',[{x:cancelPoint.x-26,y:cancelPoint.y}]);
  await touch('touchMove',[{x:cancelPoint.x-78,y:cancelPoint.y}]);
  await touch('touchEnd');
  await quote.waitFor();await near(readTop);
  await page.locator('#rqX').click();await quote.waitFor({state:'detached'});await near(readTop);
  await input.fill('普通主动发送');await near(readTop);
  await input.press('Enter');
  assert.equal((await latest('普通主动发送')).includesQuote,false);

  await historical();
  const anchor=await list.evaluate(n=>[...n.querySelectorAll('[data-chat-key]')].find(row=>row.getBoundingClientRect().bottom>n.getBoundingClientRect().top).dataset.chatKey);
  await page.evaluate(()=>{DATA.chat.push({role:'model',text:'被动到达',t:Date.now()});refreshAll()});
  assert.equal(await list.evaluate(n=>[...n.querySelectorAll('[data-chat-key]')].find(row=>row.getBoundingClientRect().bottom>n.getBoundingClientRect().top).dataset.chatKey),anchor);
  assert.deepEqual(errors,[]);
  console.log('10000-message window: swipe and hold quote, touch and Enter send, IME, keyboard, failed append, passive arrival passed');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
