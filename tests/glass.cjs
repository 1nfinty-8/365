const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 let b=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const root=path.resolve(__dirname,'../.preview');
 const page=await b.newPage({viewport:{width:820,height:1180},serviceWorkers:'block'});
 let errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
 const u=new URL(r.request().url());if(u.origin!=='http://127.0.0.1:4173'){external.push(u.origin);return r.abort()}
 return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
 });
 await page.goto('http://127.0.0.1:4173');await page.waitForFunction(()=>typeof S!=='undefined'&&S.model==='synthetic'&&DATA.chat.length);
 await page.waitForTimeout(350);

 let result=await page.evaluate(async()=>{
 go('home');let hidden=getComputedStyle(document.querySelector('.grid [data-go="chat"]')).display==='none';
 let native=document.querySelector('#wallSource');native.click();
 let before=getComputedStyle(document.querySelector('#bg')).backgroundImage;
 document.querySelector('[data-lk="dark"]').click();
 let after=getComputedStyle(document.querySelector('#bg')).backgroundImage;
 native.click();return [hidden,before!==after,document.documentElement.dataset.wall,document.querySelector('#tabbar').getBoundingClientRect().width];
 });console.log(result);assert.deepEqual(result.slice(0,3),[true,true,'custom']);assert(result[3]<=420);

 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
