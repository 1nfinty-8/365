const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const roots=process.env.BASELINE_PREVIEW?
  [['before',process.env.BASELINE_PREVIEW],['after',path.resolve('.preview')]]:
  [['after',path.resolve('.preview')]];

(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
  const report={browser:browser.version(),viewport:[402,874],dpr:2,wall:'stripes',data:{}};
  try{
    for(const [version,root] of roots){
      const after=version==='after';
      const page=await browser.newPage({viewport:{width:402,height:874},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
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
        DATA.chat=Array.from({length:10000},(_,i)=>({role:i%2?'model':'user',text:'历史 '+i,t:1700000000000+i*1000,status:'read'}));
        refreshAll();document.querySelector('#msgs').scrollTop=2400;
      });
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
      const resources=async()=>{await cdp.send('HeapProfiler.collectGarbage');return cdp.send('Memory.getDOMCounters')};
      const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const sheet=page.locator('#sheet.show');
      const panel=page.locator('.chat-actions');
      const pointAt=async (height,selector='.bubble')=>page.evaluate(({height,selector})=>{
        const list=document.querySelector('#msgs'),y=list.getBoundingClientRect().top+list.clientHeight*height;
        const target=[...list.querySelectorAll(selector)].find(n=>{
          const r=n.getBoundingClientRect();return r.bottom>y&&r.top<y+90;
        });
        const r=target.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
      },{height,selector});
      const hold=async point=>{await touch('touchStart',[point]);await sheet.waitFor();await touch('touchEnd')};
      const idle=()=>page.evaluate(()=>({draws:sample.draws,uploads:sample.uploads}));
      const top=()=>page.locator('#msgs').evaluate(n=>n.scrollTop);
      const anchor=()=>page.locator('#msgs').evaluate(list=>{
        const edge=list.getBoundingClientRect().top;
        const row=[...list.querySelectorAll('[data-chat-key]')].find(n=>n.getBoundingClientRect().bottom>edge);
        return {key:row.dataset.chatKey,offset:row.getBoundingClientRect().top-edge};
      });
      const point=await pointAt(.44,'.row.him .bubble');
      await hold(point);await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
      await page.waitForTimeout(550);
      const initial=await resources(),start=await metrics(),initialTop=await top();
      await page.evaluate(()=>{
        sample.frames=[];sample.long=[];sample.draws=sample.uploads=0;sample.running=true;
        function frame(time){if(sample.running){sample.frames.push(time);requestAnimationFrame(frame)}}
        requestAnimationFrame(frame);
      });
      for(let i=0;i<8;i++){
        await hold(point);
        await page.waitForTimeout(220);
        await page.keyboard.press('Escape');
        await sheet.waitFor({state:'hidden'});
        await page.waitForTimeout(270);
      }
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
      await page.waitForTimeout(420);
      const idleStart=await idle();
      await page.waitForTimeout(350);
      const idleEnd=await idle();
      assert.deepEqual(idleEnd,idleStart);
      report.data[version]={...work,layouts:end.LayoutCount-start.LayoutCount,layoutMs:(end.LayoutDuration-start.LayoutDuration)*1000,
        initial,final,idleDraws:idleEnd.draws-idleStart.draws,idleUploads:idleEnd.uploads-idleStart.uploads};

      if(after){
        assert.equal(await panel.count(),0);
        assert.equal(final.jsEventListeners,initial.jsEventListeners);
        for(const [side,up] of [['him',false],['me',true]]){
          const r=await page.evaluate(side=>{
            const list=document.querySelector('#msgs'),middle=list.getBoundingClientRect().top+list.clientHeight/2;
            const candidates=[...list.querySelectorAll('.row.'+side+' .bubble')].map(n=>n.getBoundingClientRect());
            return candidates.reduce((a,b)=>Math.abs(a.top-middle)<Math.abs(b.top-middle)?a:b).toJSON();
          },side);
          await hold({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});
          const box=await panel.boundingBox(),incoming=side==='him';
          assert(up?box.y+box.height<=r.top:box.y>=r.bottom);
          assert(Math.abs((incoming?box.x-r.left:box.x+box.width-r.right))<1);
          assert.equal(await panel.locator('button').first().evaluate(n=>n.firstChild.nodeName==='svg'),incoming);
          if(incoming&&process.env.MENU_SCREENSHOT){
            await page.waitForTimeout(260);
            await page.screenshot({path:process.env.MENU_SCREENSHOT});
          }
          await page.keyboard.press('Escape');
          await panel.waitFor({state:'detached'});
        }
        const nearTop=await pointAt(.15),nearBottom=await pointAt(.85);
        await hold(nearTop);
        assert((await panel.boundingBox()).y>nearTop.y);
        assert.equal(await panel.locator('button svg').count(),await panel.locator('button').count());
        assert.equal(await panel.locator('.gm-projection').count(),1);
        await page.tap('#sheet',{position:{x:5,y:25}});
        await sheet.waitFor({state:'hidden'});
        await hold(nearBottom);
        assert((await panel.boundingBox()).y<nearBottom.y);
        const incomingAnchor=await anchor();
        await page.evaluate(()=>{
          DATA.chat.push({role:'model',text:'合成新消息',t:1700010000000});refreshAll();
        });
        const updatedAnchor=await anchor();
        assert.equal(updatedAnchor.key,incomingAnchor.key);
        assert(Math.abs(updatedAnchor.offset-incomingAnchor.offset)<1);
        await sheet.waitFor();
        await page.evaluate(()=>{
          const list=document.querySelector('#msgs');list.scrollTop=list.scrollHeight;
        });
        await panel.waitFor({state:'detached'});
        const latest=page.locator('#msgs .bubble').filter({hasText:'合成新消息'});
        await latest.tap();
        await panel.getByRole('button',{name:'让他重新说'}).waitFor();
        page.once('dialog',dialog=>dialog.dismiss());
        await panel.getByRole('button',{name:'删除这条'}).tap();
        assert.equal(await latest.count(),1);
        await latest.tap();
        page.once('dialog',dialog=>dialog.accept());
        await panel.getByRole('button',{name:'删除这条'}).tap();
        await latest.waitFor({state:'detached'});
        await page.waitForFunction(async()=>!(await DB.get('chat')).some(m=>m.text==='合成新消息'));

        const p=await pointAt(.4);
        await touch('touchStart',[p]);await touch('touchMove',[{x:p.x+22,y:p.y}]);
        await page.waitForTimeout(520);
        assert.equal(await sheet.count(),0);await touch('touchCancel');
        await touch('touchStart',[p]);await sheet.waitFor();await touch('touchCancel');
        await panel.waitFor({state:'detached'});
        await hold(p);
        await panel.getByRole('button',{name:'回复',exact:true}).tap();
        await page.locator('#rqBar.show').waitFor();
        await page.locator('#rqX').tap();
        await hold(await pointAt(.4));
        await page.evaluate(()=>{
          Object.defineProperty(visualViewport,'height',{value:550,configurable:true});
          visualViewport.dispatchEvent(new Event('resize'));
        });
        await page.waitForFunction(()=>{
          const r=document.querySelector('.chat-actions')?.getBoundingClientRect();
          return r?.bottom<=550;
        });
        await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))});
        await page.emulateMedia({reducedMotion:'reduce'});
        await panel.waitFor({state:'detached'});
        await hold(await pointAt(.4));
        assert.equal(await panel.evaluate(n=>n.getAnimations().length),0);
        await page.evaluate(()=>go('home'));
        assert.equal(await panel.count(),0);
        await page.evaluate(()=>go('chat'));
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(version,report.data[version]);
    }
    if(process.env.PERF_OUTPUT)fs.writeFileSync(process.env.PERF_OUTPUT,JSON.stringify(report,null,2)+'\n');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
