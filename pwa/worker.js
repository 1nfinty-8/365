// RELEASE and FILES are injected from the exact build contents.
const root=self.registration.scope;
const entry=new URL('index.html',root).href;
const prefix='365-release:'+root+':',store=prefix+RELEASE;
const hashes=new Map(Object.entries(FILES).map(([name,digest])=>[new URL(name,root).href,digest]));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(store);
  try{
    for(const [url,expected] of hashes){
      const response=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'});
      if(!response.ok)throw Error('Incomplete release');
      const bytes=await response.clone().arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!==expected)throw Error('Release content mismatch');
      await cache.put(url,response);
    }
  }catch(error){await caches.delete(store);throw error}
})()));
// Normal waiting lifecycle lets old controlled tabs finish with their original assets.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==store)await caches.delete(name);
})()));
self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url);
  if(r.method!=='GET'||r.headers.has('Authorization')||u.origin!==location.origin)return;
  const home=r.mode==='navigate'&&(u.pathname===new URL(root).pathname||u.pathname===new URL(entry).pathname);
  let key=home?entry:r.url;
  if(r.mode==='navigate'&&u.pathname.endsWith('/')&&!u.search&&!home)key=new URL('index.html',u).href;
  if(!hashes.has(key))return;
  event.respondWith(caches.open(store).then(c=>c.match(key)).then(hit=>hit||Response.error()));
});
