// Run against the isolated preview; use the same viewport, browser and fixtures for both revisions.
const {chromium}=require('playwright');
const origin=new URL(process.env.MOTION_ORIGIN||'http://127.0.0.1:4173');
if(origin.protocol!=='http:'||origin.hostname!=='127.0.0.1')throw Error('A loopback synthetic preview is required');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{console.log('browser',browser.version());
 for(const renderer of ['gl','css']){
 const p=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await p.addInitScript(()=>{window.ct={draw:0,clear:0,rect:0};for(const [proto,name,k] of [[WebGLRenderingContext.prototype,'drawArrays','draw'],[WebGLRenderingContext.prototype,'clear','clear'],[Element.prototype,'getBoundingClientRect','rect']]){let fn=proto[name];proto[name]=function(...args){if(k==='rect'||this.canvas.id==='surfaceCanvas')ct[k]++;return fn.apply(this,args)}}});
 await p.goto(origin.origin+'/?renderer='+renderer);await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&DB.db.name==='preview-home365'&&S.model==='synthetic');await p.waitForTimeout(3000);
 console.log('start',renderer,await p.evaluate(()=>{const r=performance.getEntriesByType('resource');return {pages:document.querySelectorAll('.page').length,scripts:r.filter(x=>x.initiatorType==='script').length,bytes:r.reduce((n,x)=>n+x.encodedBodySize,0),dcl:Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),mode:document.documentElement.dataset.optics}}));
 const sample=()=>p.evaluate(()=>({...ct})),diff=(a,b)=>Object.fromEntries(Object.keys(b).map(k=>[k,b[k]-a[k]]));
 let a=await sample();await p.waitForTimeout(3000);console.log('idle',renderer,diff(a,await sample()));
 const bar=await p.locator('#tabbar').boundingBox();a=await sample();await p.mouse.move(bar.x+bar.width/8,bar.y+25);await p.mouse.down();await p.mouse.move(bar.x+bar.width*.85,bar.y+25,{steps:20});await p.mouse.up();await p.waitForTimeout(450);console.log('drag',renderer,diff(a,await sample()));
 if(renderer==='css'){
 console.log('data',await p.evaluate(async()=>{let out=[];
 for(const n of [100,1000,10000]){
 DATA.chat=Array.from({length:n},(_,i)=>({t:1700000000000+i,role:i%2?'user':'model',text:'合成测试文字'.repeat(8)}));
 DATA.moments=Array.from({length:n},(_,i)=>({id:'fixture'+i,t:1700000000000+i,author:'me',text:'合成动态',comments:[{author:'him',text:'合成评论'}]}));
 go('moments');let t=performance.now();for(const f of HOOKS.refresh)f();void document.querySelector('#feed').offsetHeight;
 let refresh=Math.round(performance.now()-t);t=performance.now();await saveData('chat');
 out.push({n,feed:document.querySelectorAll('#feed *').length,rows:document.querySelectorAll('#msgs .row').length,nodes:document.querySelectorAll('#msgs *').length,refresh,idb:Math.round(performance.now()-t)});}return out}));
 }
 await p.close()}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
