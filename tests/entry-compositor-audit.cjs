// Separate Chromium trace. No page-entry probe, drawing hooks, GPU fences, or screenshot polling.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const origin = 'http://127.0.0.1:4173';
const root = path.resolve(process.env.PREVIEW_DIR || '.preview');

(async()=>{
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,hasTouch:true,isMobile:true,serviceWorkers:'block'});
    await page.route('**/*',route=>{
      const u = new URL(route.request().url());
      return u.origin === origin ? route.fulfill({path:path.join(root,u.pathname)}) : route.abort();
    });
    await page.goto(origin+'/index.html?wall=stripes&renderer=gl&homeCompare=1');
    await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
    await page.locator('#splash').waitFor({state:'hidden'});
    const gpu = await page.evaluate(()=>{
      const gl = document.getElementById('surfaceCanvas').getContext('webgl');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
        timerQuerySupported:gl.getSupportedExtensions().includes('EXT_disjoint_timer_query'),
        buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],source:['width','height'].map(k=>document.getElementById('wallSourceCanvas')[k])};
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('LayerTree.enable');
    let layerCounts=[], events=[];
    cdp.on('LayerTree.layerTreeDidChange',e=>{if(e.layers)layerCounts.push(e.layers.length)});
    cdp.on('Tracing.dataCollected',e=>events.push(...e.value));
    const data=[];
    for (const name of ['days','him','more','days','him','more']) {
      events=[];layerCounts=[];
      await page.evaluate(()=>{
        document.addEventListener('click',()=>performance.mark('entry-audit-click'),{once:true,capture:true,passive:true});
      });
      await cdp.send('Tracing.start',{categories:'blink.user_timing,devtools.timeline,cc,benchmark,viz,gpu',transferMode:'ReportEvents'});
      await page.locator('#page-home .home-links [data-go="'+name+'"]').tap();
      await page.waitForTimeout(780);
      const completed = new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
      await cdp.send('Tracing.end');await completed;
      const mark=events.find(e=>e.name==='entry-audit-click');
      assert(mark);
      const counts={};
      const selected=new Set(['Layout','UpdateLayoutTree','PrePaint','Paint','Layerize','RasterTask',
        'Commit','ActivateLayerTree','DrawFrame','SubmitCompositorFrame','Display::DrawAndSwap',
        'PipelineReporter','SwapBuffers','GPUTask']);
      for (const e of events) {
        if (e.ts<mark.ts || e.ts>=mark.ts+650000 || !selected.has(e.name) || e.ph==='e'||e.ph==='E')continue;
        const row=counts[e.name]??={count:0,inclusiveMs:0,firstMs:(e.ts-mark.ts)/1000};
        row.count++;
        if(e.name==='UpdateLayoutTree' && Number.isFinite(e.args?.elementCount))row.elements=(row.elements||0)+e.args.elementCount;
        if(e.dur)row.inclusiveMs+=e.dur/1000;
      }
      const style=await page.evaluate(name=>{
        const page=document.getElementById('page-'+name);
        const nodes=[...page.querySelectorAll('button')].filter(n=>n.checkVisibility()&&n.getBoundingClientRect().top<innerHeight);
        return nodes.map(n=>[n.dataset.go, getComputedStyle(n).backdropFilter,getComputedStyle(n).transitionProperty]);
      },name);
      data.push({page:name,layerCounts:[...layerCounts],counts,style});
      await page.locator('#page-'+name+' [aria-label="返回"]').tap();
      await page.waitForFunction(()=>!NavigationTransition.active()&&document.querySelector('#page-home.active'));
    }
    fs.writeFileSync(process.env.AUDIT_OUT || '/tmp/365-entry-compositor.json',JSON.stringify({version:browser.version(),gpu,windowMs:650,data})+'\n');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
