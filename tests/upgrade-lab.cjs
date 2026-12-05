// Isolated acceptance origin. No upstream proxy, credentials, production API or real PushManager.
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const oldSW=execFileSync('git',['show','64d6908:sw.js'],{cwd:root,encoding:'utf8'});
const panel=`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>B1 升级补验</title><h1>B1 升级补验</h1><p>仅限此隔离来源。先准备旧缓存，再切换控制器。旧脚本为无网络的计数探针。</p>
<button id="seed">准备旧缓存</button> <button id="upgrade">切换到候选 SW</button>
<button id="legacy">检查旧入口</button> <button id="open">打开合成数据补验页</button>
<p><a href="/timing/?device">打开双标签时序补验</a></p><p>脚本来源 <select id="mode"><option value="normal">正常</option><option value="slow">弱网超时</option><option value="offline">安全脚本不可达</option><option value="wrong">摘要不匹配</option></select>
<button id="apply">应用并准备冷启动</button></p><output id="result" aria-live="polite"></output><script>
const scope='/app/';
apply.onclick=async()=>{
 const r=await fetch('/lab-mode/'+mode.value,{method:'POST',headers:{'X-Upgrade-Lab':'1'}});
 if(!r.ok)throw Error('设置失败');
 await caches.delete('365-push-b1.1');
 result.value='已切换模拟条件，请重新打开合成数据补验页';
};
async function install(file){
  const reg=await navigator.serviceWorker.register(scope+file,{scope,updateViaCache:'none'});
  const w=reg.installing||reg.waiting||reg.active;
  if(w.state!=='activated')await new Promise((ok,bad)=>w.addEventListener('statechange',()=>{
    if(w.state==='activated')ok();if(w.state==='redundant')bad(Error('安装失败'));
  }));
}
seed.onclick=async()=>{await install('sw-old.js');const c=await caches.open('365-app');
 await c.put('/app/push.js?previous',new Response('window.oldExecuted=true',{headers:{'Content-Type':'text/javascript'}}));
 result.value='旧缓存已就绪';};
upgrade.onclick=async()=>{await install('sw.js');result.value='候选 SW 已激活';};
legacy.onclick=()=>window.open('/app/probe.html');
document.getElementById('open').onclick=()=>window.open('/app/?device');
</script></html>`;
const probe=`<!doctype html><meta charset="utf-8"><script src="push.js?test"></script>
<output id="out"></output><script>out.value=window.oldExecuted?'旧脚本已执行':'旧脚本未执行';</script>`;
async function start(port=0,cloudPreview=false){
  const revision=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const config={mode:'normal'};
  const server=http.createServer(async(req,res)=>{
    try{
      if(!cloudPreview&&req.headers.host!=='127.0.0.1:'+server.address().port){res.writeHead(403).end();return}
      const pathname=new URL(req.url,'http://127.0.0.1').pathname;
      const timing=pathname.startsWith('/timing/');
      const p=timing?pathname.replace('/timing/','/app/'):pathname;
      const send=(type,body)=>{res.setHeader('Content-Type',type);res.end(body)};
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; form-action 'none'; object-src 'none'");
      if(pathname==='/timing'){res.writeHead(307,{Location:'/timing/'}).end();return}
      const mode=/^\/lab-mode\/(normal|slow|offline|wrong)$/.exec(p);
      if(mode&&req.method==='POST'&&req.headers['x-upgrade-lab']==='1'){
        config.mode=mode[1];return send('text/plain','ok');
      }
      if(p==='/')return send('text/html;charset=utf-8',panel.replace('</h1>','</h1><p>候选 '+revision+'</p>'));
      if(!timing&&p==='/app/sw-old.js')return send('text/javascript',oldSW);
      if(p==='/app/probe.html')return send('text/html;charset=utf-8',probe);
      if(p==='/app/push.js'&&config.mode==='legacy-offline'){res.destroy();return}
      if(p==='/app/push.js'&&req.url.includes('?test'))await new Promise(resolve=>setTimeout(resolve,5000));
      if(p==='/app/push-b1.1.js'){
        if(config.mode==='offline'){res.destroy();return}
        if(config.mode==='wrong')return send('text/javascript','window.oldExecuted=true');
        if(config.mode==='slow')await new Promise(resolve=>setTimeout(resolve,5200));
      }
      if(timing&&['/app/sw.js','/app/sw-old.js'].includes(p)){res.writeHead(404).end();return}
      if(timing&&p==='/app/manifest.json')return send('application/manifest+json',JSON.stringify({
        name:'B1 时序补验',short_name:'B1 补验',scope:'/timing/',start_url:'/timing/',display:'standalone',
        icons:[{src:'/app/apple-touch-icon.png',sizes:'512x512',type:'image/png'}]}));
      if(pathname==='/timing/trace.js'||p==='/trace.js')return send('text/javascript',await fs.readFile(path.join(__dirname,'upgrade-trace.js')));
      if(p==='/app/'||p==='/app/index.html'){
        let html=await fs.readFile(path.join(root,'index.html'),'utf8');
        if(timing)html=html.replace('<title>365</title>','<title>B1 双标签时序补验</title>')
          .replace('name="apple-mobile-web-app-title" content="365"','name="apple-mobile-web-app-title" content="B1 补验"')
          .replace('</head>',`<style>
            body > :not(#timing-panel){display:none!important}
            #timing-panel{position:fixed;inset:0;overflow:auto;background:white;color:#222;padding:1rem;z-index:2147483647}
          </style></head>`)
          .replace('<body>',`<body><section id="timing-panel"><h1>B1 双标签时序补验</h1>
            <p id="timing-status" role="status">正在加载诊断工具。若未显示页面编号，请刷新本入口。</p>
            <noscript>诊断需要启用 JavaScript。</noscript></section>`)
          .replace('<head>','<head><script src="/timing/trace.js"></script>')
          .replace('<script src="app.js"></script>','<script src="app.js"></script><script>labTrace.watchGate()</script>');
        // Register SW only via the panel. Never request subscriptions on this origin.
        return send('text/html;charset=utf-8',html.replace('<head>',`<head><script>
          window.labDisplayMode=(navigator.standalone||matchMedia('(display-mode: standalone)').matches)?'主屏幕':'浏览器';
          window.fixtureCalls=[];window.fetch=async(input)=>{
            const u=new URL(input,location.href),r=u.pathname.slice(1);
            if(u.origin!=='https://receiver.invalid'||!['vapid','test','run','sync','reply','ack','off','pull'].includes(r)){
              window.labTrace?.request('blocked');fixtureCalls.push('blocked');throw Error('隔离模式');
            }
            window.labTrace?.request(r);fixtureCalls.push(r);return Response.json(r==='vapid'?{key:'AA'}:r==='pull'?{pend:[]}:{ok:true});
          };
          const reg={pushManager:{getSubscription:async()=>null,subscribe:async()=>({
            toJSON:()=>({endpoint:'https://example.invalid/sub'}),unsubscribe:async()=>true})}};
          Object.defineProperty(navigator,'standalone',{value:true});
          window.PushManager??=class{};Object.defineProperty(window,'Notification',{value:{requestPermission:async()=>'granted'}});
          Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg}});
          const orig=indexedDB.open.bind(indexedDB);indexedDB.open=(name,v)=>orig('b1-upgrade-lab-'+name,v);

          </script>`).replace('</body>','<script>HOOKS.ready.push(()=>window.labReady=true)</script><script src="'+(timing?'/timing/device.js':'/device.js')+'"></script></body>'));
      }
      if(pathname==='/timing/device.js'||p==='/device.js')return send('text/javascript',await fs.readFile(path.join(__dirname,'upgrade-device.js')));
      const match=/^\/app\/([\w.-]+\.(?:js|css|png|json))$/.exec(p);
      if(!match){res.writeHead(404).end();return}
      const ext=path.extname(match[1]);
      send(({'.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'})[ext],
        await fs.readFile(path.join(root,match[1])));
    }catch{if(!res.headersSent)res.writeHead(404);res.end()}
  });
  await new Promise(resolve=>server.listen(port,cloudPreview?'0.0.0.0':'127.0.0.1',resolve));
  return {config,origin:'http://127.0.0.1:'+server.address().port,close:()=>{server.closeAllConnections();server.close()}};
}
module.exports={start};
if(require.main===module)start(process.argv.includes('--cloud-preview')?3000:4174,process.argv.includes('--cloud-preview')).then(lab=>console.log(lab.origin));
