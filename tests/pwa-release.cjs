const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'365-update-'));
 for(const version of ['a','b']){
  execFileSync('python3',['-B','-c',`from pwa.build import release;from pathlib import Path;v='${version}';release(Path(r'${dir}')/v,v*40,{'index.html':b'<head></head><script src="app.js"></script>','app.js':('window.fixture="'+v+'"').encode()},'')`]);
 }
 let version='a',broken=false,delay=false,resume,received;
 const assetRequested=new Promise(ok=>received=ok);
 const server=http.createServer(async(req,res)=>{
   const name=req.url.split('?')[0].slice(1)||'index.html';
   const file=path.join(dir,version,name);
   if(!fs.existsSync(file)){res.writeHead(404).end();return}
   res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':'text/html');
   res.setHeader('Cache-Control','no-store');
   if(delay&&name.endsWith('app.js')){received();await new Promise(ok=>resume=ok)}
   res.end(broken&&name.endsWith('app.js')?'bad':fs.readFileSync(file));
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const ctx=await browser.newContext(),p=await ctx.newPage();
 await p.goto(origin);await p.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready});
 await p.reload();assert.equal(await p.evaluate(()=>fixture),'a');
 await p.evaluate(async()=>{localStorage.setItem('fixture','keep');await caches.open('365-badge')});
 version='b';broken=true;
 const update=()=>p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;const state=new Promise(ok=>r.addEventListener('updatefound',()=>{const w=r.installing;w.onstatechange=()=>{if(['installed','redundant'].includes(w.state))ok(w.state)}},{once:true}));await r.update();return state});
 assert.equal(await update(),'redundant');await p.reload();assert.equal(await p.evaluate(()=>fixture),'a');
 broken=false;delay=true;
 const installing=update();await assetRequested;
 assert.equal(await p.evaluate(()=>navigator.serviceWorker.ready.then(r=>r.installing.state)),'installing');
 assert.equal(await p.evaluate(()=>fetch(document.querySelector('script').src).then(r=>r.text())), 'window.fixture="a"');
 delay=false;resume();assert.equal(await installing,'installed');await p.reload();assert.equal(await p.evaluate(()=>fixture),'a');
 await p.close();const next=await ctx.newPage();await next.goto(origin);
 await next.waitForFunction(()=>fixture==='b');await ctx.setOffline(true);await next.reload();
 assert.deepEqual(await next.evaluate(async()=>[fixture,localStorage.fixture,await caches.has('365-badge')]),['b','keep',true]);
 console.log('Real loopback SW: corrupt install rejected, old client pinned, B activated and offline with state retained');
 }finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
