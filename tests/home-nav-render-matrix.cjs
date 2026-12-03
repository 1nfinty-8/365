const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {webkit,chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const revisions=['fe60dc7','eb655fd','a73c2a7'];
const engine=process.env.NAV_ENGINE??'webkit';
const rounds=Number(process.env.NAV_ROUNDS??3);
const roots=process.env.NAV_ROOT??'/workspace/scratch';
const targets=['days','him','more'];

(async()=>{
 const browser=engine==='webkit'?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 const report={engine,version:browser.version(),rounds,cases:[]};
 const probe=fs.readFileSync('preview/home-nav-diagnostic.js','utf8');
 try{
  for(const revision of revisions)for(const requested of ['gl','css']){
   const root=path.join(roots,'home-tap-'+revision,'.preview');
   const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:402,height:874},deviceScaleFactor:2,serviceWorkers:'block'});
   const errors=[];p.on('pageerror',error=>errors.push(error.message));
   await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/nav-diagnostic.html'){
     const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
      .replace('<script src="mock.js">','<script src="home-nav-diagnostic.js"></script><script src="mock.js">')
      .replace('<meta name="preview-revision" content="local">','<meta name="preview-revision" content="'+revision+'">');
     return route.fulfill({body:html,contentType:'text/html'});
    }
    if(url.pathname==='/home-nav-diagnostic.js')return route.fulfill({body:probe,contentType:'application/javascript'});
    if(url.pathname==='/mock.js'){
     const js=fs.readFileSync(path.join(root,'mock.js'),'utf8').replace("pushOn:true, wxMode:'manual'","pushOn:false, greet:false, awayHours:0, idleMin:0, wxMode:'manual'");
     return route.fulfill({body:js,contentType:'application/javascript'});
    }
    return route.fulfill({path:path.join(root,url.pathname)});
   });
   await p.goto(origin+'/nav-diagnostic.html?wall=stripes&navdiag=1&renderer='+requested);
   await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics);
   await p.locator('#splash').waitFor({state:'hidden'});
   const fixture=await p.evaluate(()=>homeNavDiagnostic.report());
   assert.equal(fixture.wallpaper,'stripes');
   assert.equal(fixture.renderer.actual,requested,'Requested renderer was not used');
   assert.equal(fixture.renderer.canvasHidden,requested==='css');
   if(requested==='gl')assert(fixture.renderer.surfaceDraws>0,'Expected actual WebGL draw calls');
   else assert.equal(fixture.renderer.surfaceDraws,0);
   for(const name of targets)for(let round=0;round<rounds;round++){
    assert.equal(await p.locator('.page.active').getAttribute('id'),'page-home');
    const receipt=await p.evaluate(()=>homeNavDiagnostic.report().samples.at(-1)?.id??0);
    const button=p.locator('#page-home .home-links [data-go="'+name+'"]');
    const box=await button.boundingBox();
    assert(box);
    await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    await p.waitForFunction(prior=>(homeNavDiagnostic.report().samples.at(-1)?.id??0)>prior,receipt,{timeout:4500,polling:150});
    const sample=await p.evaluate(()=>homeNavDiagnostic.report().samples.at(-1));
    report.cases.push({revision,requested,entry:name,round,fixture,sample});
    if(sample.final.active===name){
     await p.locator('.page.active [aria-label="返回"]').first().tap();
     await p.locator('#page-home.active').waitFor();
     await p.waitForFunction(()=>!NavigationTransition.active());
    }else if(sample.final.active!=='home'){
     throw new Error('Unexpected active page '+sample.final.active);
    }
   }
   assert.deepEqual(errors,[]);
   console.log(revision,requested,report.cases.filter(item=>item.revision===revision&&item.requested===requested).map(item=>item.sample.signals.join('+')||'ok').join(' '));
   await p.close();
  }
 }finally{
  if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
  await browser.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
