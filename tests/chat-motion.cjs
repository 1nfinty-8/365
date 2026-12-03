const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const totals=process.env.HISTORIES?process.env.HISTORIES.split(',').map(Number):[100,1000,10000];
const configurations=process.env.BASELINE_ONLY?
  [['before',process.env.BASELINE_PREVIEW]]:process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];
const near=(a,b)=>Math.abs(a-b)<3;
const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="220"><rect width="160" height="220" fill="#8a9c9d"/></svg>');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
  const results={browser:browser.version(),viewport:[402,874],dpr:2,wall:'stripes',data:{}};
  try{
    for(const [label,root] of configurations){
      const isAfter=label==='after';
      for(const total of totals){
        const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.addInitScript(()=>{
          const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D,animate=Element.prototype.animate;
          window.metrics={draws:0,uploads:0,entrances:0,long:[],frames:[],contexts:new Set(),maxAnimations:0};
          new PerformanceObserver(list=>metrics.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
          gl.drawArrays=function(...args){metrics.contexts.add(this);metrics.draws++;return draw.apply(this,args)};
          gl.texImage2D=function(...args){metrics.uploads++;return upload.apply(this,args)};
          Element.prototype.animate=function(...args){
            if(this.matches('#msgs .stack'))metrics.entrances++;
            const effect=animate.apply(this,args);
            metrics.maxAnimations=Math.max(metrics.maxAnimations,document.getAnimations().length);
            return effect;
          };
        });
        await page.route('**/*',r=>{
          const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
          return r.fulfill({path:path.join(root,u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname)});
        });
        await page.goto(origin+'/?wall=stripes&motionDebug');
        await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
        await page.locator('#splash').waitFor({state:'hidden'});
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Performance.enable');
        await page.evaluate(async ({total,photo})=>{
          const [media]=await IMG.putAll([photo]);
          DATA.chat=Array.from({length:total},(_,i)=>({
            role:i%3?'model':'user',text:'历史 '+i+(i%23===0?' · 合成长段文字。'.repeat(46):''),
            t:1700000000000+i*1000,status:'read',
            ...(i>=total-300&&i%47===0?{images:[media]}:{})
          }));
          window.webReply=async()=> '合成回复第一段\n合成回复第二段';
          S.split=true;go('chat');
        },{total,photo});
        const rows=page.locator('#msgs .row[data-i]'),send=page.locator('#sendBtn'),input=page.locator('#chatInput');
        assert.equal(await rows.count(),Math.min(total,300));
        const measure=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
        const counters=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
        const initialResources=await counters();
        const before=await measure();
        const phases={};
        let phaseStart=before;
        async function phase(name){
          const now=await measure();
          phases[name]={layouts:now.LayoutCount-phaseStart.LayoutCount,layoutMs:(now.LayoutDuration-phaseStart.LayoutDuration)*1000,taskMs:(now.TaskDuration-phaseStart.TaskDuration)*1000};
          phaseStart=now;
        }
        await page.evaluate(()=>{
          metrics.frames=[];metrics.long=[];metrics.uploads=0;metrics.draws=0;
          for(const key of Object.keys(opticsWakeCounts))delete opticsWakeCounts[key];
          window.frameSampling=true;
          function frame(t){if(window.frameSampling){metrics.frames.push(t);requestAnimationFrame(frame)}}
          requestAnimationFrame(frame);
        });
        for(let i=0;i<6;i++){
          await input.fill('合成发送 '+i+'\n'+('多行输入 '.repeat(i*4)));
          await send.click();
        }
        await phase('send');
        await page.waitForFunction(()=>DATA.chat.some(m=>m.text==='合成回复第一段'));
        await page.evaluate(()=>{const list=document.querySelector('#msgs');list.scrollTop=list.scrollHeight*.43});
        const anchor=()=>page.evaluate(()=>{
          const box=document.querySelector('#msgs'),y=box.getBoundingClientRect().top;
          const row=[...box.querySelectorAll('.row[data-i]')].find(n=>n.getBoundingClientRect().bottom>y);
          return {index:Number(row.dataset.i),text:row.innerText,offset:row.getBoundingClientRect().top-y};
        });
        const historical=await anchor();
        await page.waitForFunction(()=>DATA.chat.some(m=>m.text==='合成回复第二段'));
        const incoming=await anchor();assert.equal(incoming.text,historical.text);assert(near(incoming.offset,historical.offset));
        await phase('reply');
        const scrollDraws=await page.evaluate(()=>metrics.draws);
        for(let i=0;i<24;i++){
          await page.evaluate(index=>{const box=document.querySelector('#msgs');box.scrollTop=(box.scrollHeight-box.clientHeight)*(index%8)/10},i);
        }
        await phase('scroll');
        const scrollingDraws=await page.evaluate(()=>metrics.draws)-scrollDraws;
        // A decoded image above the anchor changes row height after the DOM was painted.
        const preImage=await anchor();
        const imageId=await page.evaluate(async ({data,index})=>{
          const [id]=await IMG.putAll([data]);DATA.chat[index-2].images=[id];
          refreshAll();
          document.querySelector('img[data-img="'+id+'"]').loading='eager';
          return id;
        },{data:photo,index:preImage.index});
        await page.waitForFunction(id=>document.querySelector('img[data-img="'+id+'"]')?.naturalHeight>0,imageId);
        await page.waitForTimeout(30);
        if(isAfter){
          const postImage=await anchor();
          assert.equal(postImage.text,preImage.text);assert(near(postImage.offset,preImage.offset));
        }
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}});
        await input.focus();
        const keyboardUploadsBefore=await page.evaluate(()=>metrics.uploads);
        for(let i=0;i<6;i++){
          await page.evaluate(open=>{
            const vv=visualViewport;
            if(open)Object.defineProperty(vv,'height',{value:554,configurable:true});else delete vv.height;
            vv.dispatchEvent(new Event('resize'));
          },i%2===0);
          await page.waitForTimeout(25);
        }
        await phase('imageAndKeyboard');
        phases.imageAndKeyboard.viewportUploads=await page.evaluate(()=>metrics.uploads)-keyboardUploadsBefore;
        await page.evaluate(()=>{const list=document.querySelector('#msgs');list.scrollTop=list.scrollHeight});
        await input.fill('切页时已发送');
        await send.click();
        await page.evaluate(()=>go('home'));
        assert.equal(await page.locator('#msgs .stack').evaluateAll(nodes=>nodes.flatMap(n=>n.getAnimations()).length),0);
        await page.evaluate(()=>go('chat'));
        {
          await page.evaluate(()=>{
            const node=document.querySelector('#msgs');node.scrollTop=node.scrollHeight;
          });
          await input.fill('后台时已发送');await send.click();
          await page.evaluate(()=>{
            Object.defineProperty(document,'hidden',{value:true,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
          });
          assert.equal(await page.locator('#msgs .stack').evaluateAll(nodes=>nodes.flatMap(n=>n.getAnimations()).length),0);
          await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
          await page.emulateMedia({reducedMotion:'reduce'});
          const starts=await page.evaluate(()=>metrics.entrances);
          await input.fill('减少动态');await send.click();
          assert.equal(await page.evaluate(()=>metrics.entrances),starts);
        }
        for(let i=0;i<12;i++)await page.evaluate(()=>{go('home');go('chat')});
        await page.waitForFunction(()=>!document.querySelector('#msgs .typing'));
        await phase('navigationAndSend');
        const after=await measure();
        const end=await page.evaluate(()=>{
          window.frameSampling=false;
          const {frames,long,draws,uploads,contexts,entrances,maxAnimations}=metrics;
          const deltas=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
          return {samples:deltas.length,p50:deltas[Math.floor(deltas.length*.5)],p95:deltas[Math.floor(deltas.length*.95)],p99:deltas[Math.floor(deltas.length*.99)],
            maxFrame:deltas.at(-1),framesOver34:deltas.filter(t=>t>34).length,longTasks:long.length,longTaskMs:long.reduce((sum,ms)=>sum+ms,0),longestLongTask:Math.max(0,...long),
            draws,uploads,contexts:contexts.size,entrances,maxAnimations,opticsWakes:{...opticsWakeCounts}};
        });
        const finalResources=await counters();
        const cleanHeap=await measure();
        // Leave only static content visible, with all chat replies settled.
        await page.evaluate(()=>go('home'));await page.waitForTimeout(450);
        const idleStart=await page.evaluate(()=>[metrics.draws,metrics.uploads]);
        await page.waitForTimeout(350);
        assert.deepEqual(await page.evaluate(()=>[metrics.draws,metrics.uploads]),idleStart);
        const cycleStart=await counters();
        async function switchCycles(){
          for(let i=0;i<12;i++)await page.evaluate(()=>{go('chat');go('home')});
          await page.waitForTimeout(300);
          return counters();
        }
        const cycleEnd=await switchCycles();
        // The accepted build can settle one late listener around the first batch.
        // Keep the raw delta and verify it does not grow over another full batch.
        const cycleRepeat=cycleEnd.jsEventListeners!==cycleStart.jsEventListeners?await switchCycles():null;
        if(isAfter){
          assert(end.entrances>=6);
          assert(cycleEnd.jsEventListeners<=cycleStart.jsEventListeners+1);
          if(cycleRepeat)assert(cycleRepeat.jsEventListeners<=cycleEnd.jsEventListeners);
          await page.evaluate(()=>go('chat'));
          await input.fill('拼音待确认');await input.dispatchEvent('compositionstart');
          await send.click();assert.equal(await input.inputValue(),'拼音待确认');
          await input.dispatchEvent('compositionend');await input.fill('');
          if(total===100){
            await page.emulateMedia({reducedMotion:'no-preference'});
            await page.waitForTimeout(4300);
            await page.evaluate(()=>{document.querySelector('#msgs').scrollTop=document.querySelector('#msgs').scrollHeight});
            const beforePhoto=await page.evaluate(()=>DATA.chat.length);
            await page.locator('#plusBtn').click();
            await page.locator('#picker').setInputFiles({
              name:'fixture.png',mimeType:'image/png',
              buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9/l3sAAAAASUVORK5CYII=','base64')
            });
            await page.waitForFunction(n=>DATA.chat.length>n&&DATA.chat.at(-1).images?.length,beforePhoto);
            const persisted=await page.evaluate(async()=> (await DB.get('chat')).some(m=>m.images?.length&&m.role==='user'));
            assert(persisted);
          }
        }
        assert.deepEqual(errors,[]);
        (results.data[label]??={})[total]={...end,layouts:after.LayoutCount-before.LayoutCount,
          styleRecalculations:after.RecalcStyleCount-before.RecalcStyleCount,layoutMs:(after.LayoutDuration-before.LayoutDuration)*1000,
          initialResources,finalResources,cycleStart,cycleEnd,cycleRepeat,idleDraws:0,idleUploads:0,phases,scrollingDraws,
          heapBytes:{start:before.JSHeapUsedSize,end:cleanHeap.JSHeapUsedSize}};
        await page.close();
        console.log(label,total,results.data[label][total]);
      }
    }
    if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(results,null,2)+'\n');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
