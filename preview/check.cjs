// Run after python3 preview/build.py --local. Uses loopback and a new browser profile.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../.preview');
const origin='http://127.0.0.1:4173';
const hits=[];
let changeWorkerBytes=false;
const server=http.createServer(async(req,res)=>{
  const file=req.url==='/'?'index.html':req.url.slice(1);
  hits.push(file);
  if(file==='probe.html'){res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'; connect-src 'self'"}).end('<title>localhost probe</title>');return}
  if(file==='probe-response'){res.writeHead(200,{'Content-Type':'text/plain'}).end(req.headers.authorization==='Bearer synthetic'?'direct':'rewritten');return}
  if(!/^[\w.-]+$/.test(file)){res.writeHead(404).end();return}
  try{
    const data=await fs.readFile(path.join(root,file));
    const mime={js:'application/javascript',json:'application/json',css:'text/css',html:'text/html',png:'image/png'};
    const headers={'Content-Type':mime[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store'};
    if(/^sw-/.test(file))headers['Content-Security-Policy']="default-src 'none'; script-src 'self'; connect-src 'self'";
    res.writeHead(200,headers);
    res.end(file==='sw-b.js'&&changeWorkerBytes?Buffer.concat([data,Buffer.from('\n// revision two')]):data);
  }catch{res.writeHead(404).end()}
});
async function check(){
  await new Promise((ok,fail)=>server.once('error',fail).listen(4173,'127.0.0.1',ok));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const external=new Set(),errors=[];
    context.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.add(new URL(r.url()).origin)});
    context.on('page',p=>{
      p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
    });
    const p=await context.newPage();
    const wait=(page,selector,text)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,text]);
    const open=async page=>{await page.goto(origin);await wait(page,'#notice','已就绪')};
    const close=()=>p.click('#puOff');
    const enable=async()=>{await p.click('#puOn');await wait(p,'#puSt','已开启');await wait(p,'#notice','接收端已确认')};
    const zero=async page=>assert.equal(await page.textContent('#violations'),'0');
    await open(p);await wait(p,'#swStatus','sw-a.js');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await enable();await wait(p,'#routes','/test 1');
    const sibling=await context.newPage();await open(sibling);
    await p.click('#clear');await close();await wait(p,'#puSt','远端已确认');
    await wait(p,'#log','标记 待确认 / IDB 关闭');
    await sibling.click('#pulse');await p.click('#pulse');await zero(p);
    await p.reload();await wait(p,'#state','已确认');await zero(p);
    console.log('PASS normal enrollment, durable stop, cross-tab, reload');
    await enable();await p.selectOption('#fault','disk');await close();
    await wait(p,'#log','IDB 写入失败');await wait(p,'#puSt','远端已确认');
    await p.reload();await wait(p,'#state','IndexedDB 开启');await p.click('#pulse');await zero(p);
    console.log('PASS IDB failure with durable stop marker');
    await enable();await p.selectOption('#fault','off');await close();await wait(p,'#puOff','重试远端关闭');
    await p.reload();await wait(p,'#puSt','远端关闭待确认');await close();await wait(p,'#puSt','远端已确认');
    await p.selectOption('#fault','subscribe');await p.click('#puOn');await p.waitForFunction(()=>!document.querySelector('#release').disabled);
    await close();await wait(p,'#puSt','远端已确认');await p.click('#release');await wait(p,'#log','迟到回调已返回');await zero(p);
    console.log('PASS 12-second revoke timeout, retry and late subscribe completion');
    await p.click('#update');await wait(p,'#swStatus','sw-b.js');await p.reload();await wait(p,'#swStatus','sw-b.js');
    await wait(p,'#state','已确认');await p.click('#pulse');await zero(p);
    changeWorkerBytes=true;
    await p.evaluate(async()=>{
      const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
      await (await navigator.serviceWorker.ready).update();
      await changed;
    });
    await zero(p);
    const probe=await context.newPage();await probe.goto(origin+'/probe.html');
    const bypass=await probe.evaluate(async()=>{
      if(!navigator.serviceWorker.controller)return 'uncontrolled';
      const cache=await caches.open('365-app');
      await cache.put('/probe-response',new Response('stale'));
      const r=await fetch('/probe-response',{cache:'no-store',headers:{Authorization:'Bearer synthetic'}});
      return r.text();
    });
    assert.equal(bypass,'direct');await probe.close();
    assert.equal(await p.evaluate(()=>fetch('/forbidden-probe').then(()=>false,()=>true)),true);
    assert.ok(!hits.includes('forbidden-probe'));
    console.log('PASS actual SW A → B and same-URL byte update, authenticated no-store bypass, page CSP');
    await enable();await p.selectOption('#fault','both');await close();
    await wait(p,'#notice','保存失败');await wait(p,'#log','标记写入失败');
    assert.match(await p.textContent('#state'),/标记 开启 · IndexedDB 开启/);
    console.log('PASS both storage writes fail: visible non-durable stop');
    assert.deepEqual([...external],[]);assert.deepEqual(errors,[]);
    console.log('PASS no external requests or page exceptions');
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
