const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
  try{
    const page=await browser.newPage({viewport:{width:402,height:874},reducedMotion:'reduce'});
    await page.goto('http://127.0.0.1:4173/?labPage=secret');
    const keypad=page.locator('#sxLock .pin-grid');
    await keypad.waitFor();
    assert.equal(await keypad.locator('input').count(),0);
    const pin=Array.from({length:4},()=>Math.floor(Math.random()*10));
    const enter=async()=>{for(const n of pin)await keypad.locator('[data-digit="'+n+'"]').click()};
    await enter();await page.getByRole('heading',{name:'再输一次'}).waitFor();
    await enter();await keypad.waitFor({state:'hidden'});
    await page.evaluate(()=>{go('home');go('secret')});await keypad.waitFor();
    await keypad.locator('[data-digit]').first().click();await keypad.locator('[data-erase]').click();
    assert.equal(await page.locator('.pin-dots').textContent(),'○ ○ ○ ○');
    await keypad.locator('[data-cancel]').click();await page.locator('#page-more.active').waitFor();
    await page.evaluate(()=>go('deep'));await page.click('#dlCatAdd');
    const dialog=page.locator('.category-sheet');
    await dialog.getByPlaceholder('分类名称').fill('合成分类');
    await dialog.getByText('取消',{exact:true}).click();
    assert.equal(await page.locator('#dlCats [data-fc="合成分类"]').count(),0);
    await page.click('#dlCatAdd');await dialog.getByPlaceholder('分类名称').fill('合成分类');
    await dialog.getByText('确认',{exact:true}).click();
    await page.locator('#dlCats [data-fc="合成分类"]').waitFor();
    await page.evaluate(()=>go('chat'));await page.locator('#chatInput').fill('合成草稿');
    await page.waitForFunction(async()=>await DB.get('chatComposerDraft')==='合成草稿');
    await page.reload();await page.waitForFunction(()=>document.querySelector('#chatInput').value==='合成草稿');
    await page.evaluate(()=>go('chat'));await page.locator('#msgs .bubble').first().click();
    await page.getByRole('button',{name:'删除这条',exact:true}).click();await page.locator('.chat-undo button').click();
    assert(await page.locator('#msgs .bubble').count()>0);
    console.log('Chat draft survived reload and message deletion was undone');
    console.log('Synthetic PIN setup, unlock, relock, erase, cancel and category confirm/cancel passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
