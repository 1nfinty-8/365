// The raw static site and release builds share the verified cache lifecycle.
importScripts('./pwa/static.js','./pwa/worker.js');
/* ---------- 推送：一句一个通知，图标上的数字按条数累加 ---------- */
async function badgeAdd(n){
  const c=await caches.open('365-badge');
  const r=await c.match('n');const v=(r?+(await r.text())||0:0)+n;
  await c.put('n',new Response(String(v)));
  if(self.navigator.setAppBadge)await self.navigator.setAppBadge(v)}
self.addEventListener('push',e=>{
  let d={};try{d=e.data.json()}catch(x){d={title:'365',body:e.data?e.data.text():''}}
  const L=String(d.body||'').split(/\n+/).map(s=>s.trim()).filter(Boolean),msgs=L.length?L:[''];
  e.waitUntil((async()=>{
    for(let i=0;i<msgs.length;i++)await self.registration.showNotification(d.title||'365',{body:msgs[i],icon:'apple-touch-icon.png',tag:'365-'+Date.now()+'-'+i+'-'+Math.random(),data:{url:'./'}});
    await badgeAdd(+d.count||msgs.length)})().catch(()=>{}))});
