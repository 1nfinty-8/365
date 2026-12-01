const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
  const p=await browser.newPage({viewport:{width:402,height:874},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const shots=async name=>{if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'.png'})};
  const home=p.locator('#tabbar [data-go=home]');
  await p.goto('http://127.0.0.1:4173');await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
  const dev=await p.context().newCDPSession(p);await dev.send('DOM.enable');await dev.send('CSS.enable');
  const root=(await dev.send('DOM.getDocument')).root.nodeId;
  async function font(selector,pattern){
   await p.evaluate(()=>document.fonts.ready);const node=await dev.send('DOM.querySelector',{nodeId:root,selector});
   const {fonts}=await dev.send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId});
   const actual=fonts.filter(f=>f.glyphCount>0).map(f=>f.familyName).join(', ');
   console.log(selector,actual,await p.locator(selector).evaluate(el=>getComputedStyle(el).fontFamily));assert.match(actual,pattern);
  }
  async function visit(n){await p.evaluate(n=>go(n),n);await p.locator('#page-'+n+'.active').waitFor()}
  async function bottom(n,selector){
   const box=p.locator('#page-'+n);await box.evaluate(el=>el.scrollTop=el.scrollHeight);
   const last=await p.locator(selector).boundingBox(),dock=await p.locator('#tabbar').boundingBox();
   assert(last.y+last.height<=dock.y,'last control covered');
  }
  for(const n of ['more','him','days']){
   await p.locator('.home-links [data-go='+n+']').click();await font('#page-'+n+' .head h2',/Didot/i);
   if(n==='him'){
    await p.waitForFunction(()=>DATA.hday.some(d=>d.items?.length));
    assert.equal(await p.locator('#himGrid > button').first().getAttribute('data-go'),'identity');
    await font('#himGrid .hm-prof .cn',/Serif|Song/i);await shots('about-him');await bottom('him','#himGrid button:last-child');
   }
   if(n==='more')await shots('more');
   await home.click();await p.locator('#page-home.active #dayNum').waitFor();
  }
  await visit('more');
  const bar=await p.locator('#tabbar').boundingBox(),y=bar.y+bar.height/2;
  await p.mouse.move(bar.x+bar.width*.85,y);await p.mouse.down();await p.mouse.move(bar.x+bar.width*.12,y,{steps:6});
  assert(await p.locator('#page-more.active').count());await p.mouse.up();await p.locator('#page-home.active #dayNum').waitFor();
  await visit('me');await font('#page-me .head h2',/Didot/i);await shots('moi');
  await visit('conn');const diag=p.locator('#page-conn details').last();await diag.locator('summary').click();
  assert(await diag.evaluate(d=>d.open));await bottom('conn','#inspectRequest');
  await visit('him');await p.locator('#himGrid .hm-prof').click();await font('#identityName',/Serif|Song/i);await shots('identity');
  await p.click('#identityMenu');await p.locator('#sheet').getByText('编辑与生成',{exact:true}).click();await p.click('#identityGenerate');
  await p.waitForFunction(()=>document.querySelector('#identityText').value.startsWith('我是陆择'));
  await visit('secret');await p.waitForFunction(()=>!document.querySelector('#nb.show'));await shots('secret');
  const pad=p.locator('#sxLock');assert.equal(await pad.locator('input').count(),0);
  const key=n=>pad.locator('[data-digit="'+n+'"]');
  const code=Array.from({length:4},()=>Math.floor(Math.random()*10));
  const enter=async digits=>{for(const n of digits)await key(n).click()};
  await enter(code);await pad.getByText('再输一次',{exact:true}).waitFor();await enter(code);await pad.waitFor({state:'hidden'});
  await visit('more');await visit('secret');await enter(code.map(n=>(n+1)%10));await pad.getByText('密码不正确，请重试').waitFor();
  await key(3).click();await pad.getByText('删除',{exact:true}).click();assert.equal(await pad.locator('output').textContent(),'○ ○ ○ ○');
  await enter(code);await pad.waitFor({state:'hidden'});
  console.log('Worker:',await p.evaluate(async()=>({scope:(await navigator.serviceWorker.ready).scope,caches:await caches.keys()})));
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
