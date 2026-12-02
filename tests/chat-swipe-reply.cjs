const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
  const report={browser:browser.version(),viewport:[402,874],dpr:2,wall:'stripes',history:10000,data:{}};
  try{
    for(const [version,root] of roots){
      const after=version==='after';
      const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
      page.setDefaultTimeout(12000);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        const gl=WebGLRenderingContext.prototype,draw=gl.drawArrays,upload=gl.texImage2D;
        window.sample={draws:0,uploads:0,contexts:new Set(),frames:[],long:[]};
        new PerformanceObserver(list=>sample.long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'});
        gl.drawArrays=function(...args){sample.contexts.add(this);sample.draws++;return draw.apply(this,args)};
        gl.texImage2D=function(...args){sample.uploads++;return upload.apply(this,args)};
      });
      await page.route('**/*',route=>{
        const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
        return route.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname)});
      });
      await page.goto(origin+'/?wall=stripes&labPage=chat');
      await page.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
      await page.locator('#splash').waitFor({state:'hidden'});
      await page.evaluate(()=>{
        DATA.chat=Array.from({length:10000},(_,i)=>({role:i%2?'model':'user',text:'历史消息 '+i,t:1700000000000+i*1000,status:'read'}));
        refreshAll();document.querySelector('#msgs').scrollTop=2400;
      });
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
      const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
      const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const point=()=>page.evaluate(()=>{
        const list=document.querySelector('#msgs'),y=list.getBoundingClientRect().top+list.clientHeight*.45;
        const bubble=[...list.querySelectorAll('.row.him[data-chat-key] .bubble')].find(n=>n.getBoundingClientRect().top>=y);
        const r=bubble.getBoundingClientRect();
        return {x:Math.round(r.left+r.width*.75),y:Math.round(r.top+r.height/2),text:bubble.textContent};
      });
      const startDrag=p=>touch('touchStart',[{x:p.x,y:p.y}]);
      const move=(p,x,y=0)=>touch('touchMove',[{x:p.x+x,y:p.y+y}]);
      const drag=async p=>{
        await startDrag(p);
        for(const x of [-8,-16,-24,-32,-40])await move(p,x);
        await touch('touchEnd');
      };
      const arrow=page.locator('.chat-swipe-arrow:not([hidden])'),quote=page.locator('#rqBar.show'),menu=page.locator('#sheet.show');
      const idle=()=>page.evaluate(()=>({draws:sample.draws,uploads:sample.uploads}));
      const top=()=>page.locator('#msgs').evaluate(n=>n.scrollTop);
      const p=await point();
      await drag(p);
      await page.waitForTimeout(500);
      const initial=await resources(),start=await metrics(),initialTop=await top();
      await page.evaluate(()=>{
        sample.frames=[];sample.long=[];sample.draws=sample.uploads=0;sample.running=true;
        function frame(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(frame)}}
        requestAnimationFrame(frame);
      });
      for(let i=0;i<12;i++){await drag(p);await page.waitForTimeout(230)}
      const end=await metrics();
      const work=await page.evaluate(()=>{
        sample.running=false;
        const frames=sample.frames.slice(1).map((time,i)=>time-sample.frames[i]).sort((a,b)=>a-b);
        return {samples:frames.length,p95:frames[Math.floor(frames.length*.95)],p99:frames[Math.floor(frames.length*.99)],
          max:frames.at(-1),longTasks:sample.long.length,longestLongTask:Math.max(0,...sample.long),
          draws:sample.draws,uploads:sample.uploads,contexts:sample.contexts.size};
      });
      const final=await resources();
      assert.equal(await top(),initialTop);
      assert.equal(await quote.count(),0);
      await page.waitForTimeout(400);
      const idleStart=await idle();
      await page.waitForTimeout(350);
      assert.deepEqual(await idle(),idleStart);
      report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
        initial,final,idleDraws:0,idleUploads:0};

      if(after){
        assert.equal(await arrow.count(),0);
        assert.equal(final.jsEventListeners,initial.jsEventListeners);
        await page.evaluate(()=>{
          window.feedback=[];
          window.webkit={messageHandlers:{hapticFeedback:{postMessage:type=>feedback.push(type)}}};
        });
        const feedback=()=>page.evaluate(()=>feedback.splice(0));
        await startDrag(p);
        await move(p,-20);
        await arrow.waitFor();
        await page.waitForFunction(()=>parseFloat(document.querySelector('.chat-swipe-arrow').style.translate)<0);
        await move(p,-65);await move(p,-51);await move(p,-76);
        assert.deepEqual(await feedback(),['selection']);
        await page.waitForTimeout(500);
        assert.equal(await menu.count(),0);
        await touch('touchEnd');
        await quote.waitFor();
        assert.match(await quote.innerText(),new RegExp('陆择.*'+p.text));
        assert.equal(await page.evaluate(()=>DATA.chat.length),10000);
        await arrow.waitFor({state:'detached'});
        await page.locator('#rqX').tap();

        await startDrag(p);await move(p,-70);await arrow.waitFor();
        await touch('touchCancel');await arrow.waitFor({state:'detached'});
        assert.equal(await quote.count(),0);
        await startDrag(p);await move(p,-66);await arrow.waitFor();await move(p,-18);
        await touch('touchEnd');await arrow.waitFor({state:'detached'});
        assert.equal(await quote.count(),0);
        await startDrag(p);await move(p,0,-25);await move(p,0,-90);await touch('touchEnd');
        await page.waitForFunction(y=>document.querySelector('#msgs').scrollTop>y,initialTop);
        assert.equal(await quote.count(),0);
        await page.waitForTimeout(550);

        const next=await point();
        await startDrag(next);await menu.waitFor();await touch('touchEnd');
        assert.equal((await feedback()).filter(x=>x==='light').length,1);
        await page.keyboard.press('Escape');await page.locator('.chat-actions').waitFor({state:'detached'});
        await startDrag(next);await move(next,-65);await arrow.waitFor();
        await page.evaluate(()=>go('home'));
        await touch('touchEnd');
        assert.equal(await arrow.count(),0);assert.equal(await quote.count(),0);
        await page.evaluate(()=>go('chat'));
        await page.emulateMedia({reducedMotion:'reduce'});
        const smaller=await point();
        await drag(smaller);assert.equal(await arrow.count(),0);
        assert.equal(await quote.count(),0);
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(version,report.data[version]);
    }
    if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
