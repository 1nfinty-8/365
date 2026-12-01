// Fulfil only the isolated preview build, using a new browser context each time.
const {chromium}=require('playwright');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2});
 const origin='http://127.0.0.1:4173',root=path.resolve('.preview');
 await p.route('**/*',async r=>{
   const url=new URL(r.request().url()),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(url.origin!==origin||!file.startsWith(root+path.sep))return r.abort();
   try{await fs.access(file);await r.fulfill({path:file})}catch{await r.abort()}
 });
 await p.goto(origin);await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true');
 await p.evaluate(()=>{go('more');sheet(Array.from({length:80},(_,i)=>['分类 '+i,()=>{}]))});
 const group=p.locator('#sheet .sh-group').first();
 assert(await group.evaluate(n=>n.scrollHeight>n.clientHeight));
 await group.locator('button').last().scrollIntoViewIfNeeded();
 assert(await p.locator('.sh-cancel button').evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight));
 await p.keyboard.press('Escape');await p.evaluate(()=>viewImage('apple-touch-icon.png'));
 await p.keyboard.press('Escape');assert.equal(await p.locator('#viewer.show').count(),0);
 assert.equal(await p.locator('.page.active').getAttribute('id'),'page-more');
 console.log('Long sheet, cancellation and image overlay return passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
