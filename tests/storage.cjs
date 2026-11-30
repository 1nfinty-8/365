// Run against the Stage 0 synthetic build of this branch.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'});
  try {
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:4173');
    await page.waitForFunction(()=>typeof S!=='undefined' && S.model==='synthetic' && DB.db);
    const report=await page.evaluate(async()=>{
      if(DB.db.name!=='preview-home365')throw Error('Requires synthetic preview');
      const fixture={v:6,t:1,settings:{},avatars:{},images:{},chat:[{role:'user',text:'合成恢复',t:1}]};
      const rejected=[{}, {...fixture,v:99},{...fixture,chat:[null]},
        {...fixture,images:{settings:'invalid'}},{...fixture,chat:[{...fixture.chat[0],images:['img:missing']}]}]
        .every(d=>{try{backupPlan(d);return false}catch{return true}});
      const key='preview365-open';
      localStorage.setItem(key,'old');
      const plan=backupPlan({...fixture,ls:{[key]:'new',foreign:'outside'}});
      plan.entries.set('bad',()=>{});
      try{await restoreBackup(plan)}catch{}
      const atomic=(await DB.get('chat'))[0].text!=='合成恢复' && localStorage.getItem(key)==='old';
      for(const name of ['cards','tarot','frag'])await DB.set(name,[{id:'fixture'}]);
      for(const v of [4,5,6])await restoreBackup(backupPlan({...fixture,v,ls:{[key]:'new',foreign:'outside'}}));
      await DB.set(RESTORE_JOURNAL,[[key,'new']]);
      localStorage.setItem(key,'interrupted');
      return {rejected,atomic,foreign:localStorage.getItem('foreign'),restored:(await DB.get('chat'))[0].text};
    });
    assert.deepEqual(report,{rejected:true,atomic:true,foreign:null,restored:'合成恢复'});
    await page.reload();
    await page.waitForFunction(()=>typeof DATA!=='undefined' && DATA.frag?.[0]?.id==='fixture');
    assert.deepEqual(await page.evaluate(async()=>{
      go('clean');
      return [localStorage.getItem('preview365-open'),(await DB.get('cards')).length,
        (await DB.get('tarot')).length,!!document.querySelector('#page-clean'),!!document.querySelector('[data-cl="frag"]')];
    }),['new',1,1,true,false]);
    console.log('Invalid, legacy, atomic abort, interruption recovery and cleanup checks passed');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
