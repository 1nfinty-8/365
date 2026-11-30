// Run against python3 preview/build.py served at the Stage 0 loopback origin.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  try{
    for(const [width,height] of [[375,812],[402,874],[440,956],[874,402],[768,1024],[1280,800]]){
      const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const ready=()=>page.waitForFunction(()=>typeof DB!=='undefined'&&DB.db?.name==='preview-home365'&&S.model==='synthetic'&&document.documentElement.dataset.previewReady==='true');
      await page.goto(origin);await ready();
      const links=page.locator('.home-links button');
      assert.deepEqual(await links.allTextContents(),['About him.','Our Days.','MORE']);
      assert(await links.evaluateAll(nodes=>nodes.every(n=>{const box=n.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.height>=44})));
      await links.nth(1).click();await page.click('#tabbar [data-go=chat]');
      await page.fill('#chatInput','合成未发送');await page.click('#tabbar [data-go=home]');
      await page.locator('#page-days').waitFor({state:'visible'});
      await page.click('#page-days [aria-label=返回]');await page.click('#tabbar [data-go=chat]');
      await page.locator('#page-chat').waitFor({state:'visible'});
      assert.equal(await page.inputValue('#chatInput'),'合成未发送');
      assert.equal(await page.locator('#callUI').count(),0);
      if(width===402){
        await page.evaluate(async()=>{
          DATA.phone.push({id:'legacy-fixture'});await saveData('phone');
          DATA.deep=[{id:'fixture',title:'合成主题',cards:Array.from({length:16},(_,i)=>({role:i%2?'model':'user',text:'卡片'+i,t:i+1})),t:1,at:1}];
          await saveData('deep');go('deep');
        });
        await page.click('[data-dl=fixture]');await page.locator('#dtInput').fill('合成草稿');
        await page.waitForFunction(async()=>(await DB.get('deep'))[0].draft==='合成草稿');await page.reload();await ready();
        assert(await page.evaluate(()=>DATA.phone.some(x=>x.id==='legacy-fixture')));
        await page.evaluate(()=>go('deep'));await page.click('[data-dl=fixture]');assert.equal(await page.inputValue('#dtInput'),'合成草稿');
        await page.evaluate(()=>{window.callAI=async(_sys,msgs)=>{window.sent=msgs;throw Error('合成中断')}});
        await page.locator('[data-dc="15"]').evaluate(b=>b.click());await page.getByText('让他重新写这张',{exact:true}).click();
        await page.waitForFunction(()=>window.sent&&!DATA.deep[0]._busy);
        assert.deepEqual(await page.evaluate(()=>[sent.length,sent[0].text,DATA.deep[0].cards.at(-1).text]),[15,'卡片0','卡片15']);
        const privateChecks=await page.evaluate(()=>{
          const marker='PRIVATE_SYNTHETIC';S.sxRemember=true;
          DATA.secret=[{text:marker,t:Date.now()}];DATA.dream=[{title:marker}];
          DATA.library.push({id:'private-book',title:marker,parts:[{}],readAt:Date.now(),secretSource:true,sx:false});
          return [chatSystem().includes(marker),sceneSystem('普通场景').includes(marker),secretSystem('私密').includes(marker)];
        });assert.deepEqual(privateChecks,[false,false,true]);
      }
      assert.deepEqual(errors,[]);await page.close();console.log(width+'×'+height+' shell passed');
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
