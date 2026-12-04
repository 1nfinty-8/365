// Dedicated loopback origin, synthetic resources only. No extra animation clock.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const origin = 'http://127.0.0.1:4173';
const root = path.resolve(process.env.PREVIEW_DIR || '.preview');
const documentName = process.env.ENTRY_DOC || 'index.html';
const renderer = process.env.AUDIT_RENDERER || 'gl';
const isWebKit = process.env.NAV_ENGINE === 'webkit';

function installRecorder(heartbeat) {
  let run, frame;
  const time = () => performance.now();
  function event(kind, stamp, trusted) {
    if (run) run.events.push({kind, at:time(), stamp, trusted});
  }
  for (const kind of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click', 'pointercancel', 'touchcancel']) {
    document.addEventListener(kind, e => {
      const name = e.target.closest?.('#page-home .home-links button')?.dataset.go;
      if (!name) return;
      if (!run && (kind === 'pointerdown' || kind === 'touchstart')) {
        run = {name, events:[], frames:[], wakes:[], uploads:0, buffers:0, copies:0};
        if (heartbeat) {
          const sample=run;
          sample.timerTimes=[time()];
          const tick=()=>{
            if(run!==sample)return;
            sample.timerTimes.push(time());
            if(time()-sample.timerTimes[0]<750)setTimeout(tick,50);
          };
          setTimeout(tick,50);
        }
      }
      event(kind, e.timeStamp, e.isTrusted);
    }, {capture:true, passive:true});
  }
  window.entryAudit = {
    start(clock) {
      if (run) frame = {clock, start:time(), before:NavigationTransition.active(), strips:0, batches:0};
    },
    end() {
      if (!frame) return;
      frame.end = time();
      frame.after = NavigationTransition.active();
      run.frames.push(frame);
      frame = null;
    },
    wake(reason, duration) { if (run) run.wakes.push({reason,duration,at:time()}); },
    finish() {
      const dest = document.getElementById('page-' + run.name);
      const button = dest.querySelector('[aria-label="返回"]'), r = button.getBoundingClientRect();
      run.final = {active:dest.classList.contains('active'), layers:document.querySelectorAll('[data-navigation-layer]').length,
        inert:dest.inert, backHit:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      run.newResources = performance.getEntriesByType('resource').filter(r=>r.startTime>=run.events[0].at)
        .map(r=>({file:new URL(r.name).pathname,start:r.startTime,duration:r.duration}));
      const completed=run;
      run = frame = null;
      return completed;
    },
    route(name) { if (run && run.name === name) event('committed'); },
    done(name) { if (run && run.name === name) event('hooks-done'); },
  };
  const gl = WebGLRenderingContext.prototype;
  for (const key of ['drawArrays','texImage2D','bufferData']) {
    const fn = gl[key];
    gl[key] = function(...args) {
      if (run && this.canvas.id === 'surfaceCanvas') {
        if (frame && key === 'drawArrays') frame[args[0] === this.TRIANGLES ? 'batches':'strips']++;
        if (key === 'texImage2D') run.uploads++;
        if (key === 'bufferData') run.buffers++;
      }
      return fn.apply(this,args);
    };
  }
  const copy = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(...args) {
    if (run && args[0]?.id === 'surfaceCanvas') run.copies++;
    return copy.apply(this,args);
  };
}

function replace(source, old, replacement) {
  assert.equal(source.split(old).length,2,'expected unique instrumentation site ' + old);
  return source.replace(old,replacement);
}

async function main() {
  const browser = await (isWebKit ? webkit.launch() : chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']}));
  try {
    const page = await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(installRecorder,process.env.AUDIT_HEARTBEAT === '1');
    await page.route('**/*',async route=>{
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      const file = path.join(root,u.pathname);
      const name = path.basename(file);
      if (!/^(optics-engine(-return)?|home-optics(-hit)?|app(-entry)?)\.js$/.test(name)) return route.fulfill({path:file});
      let source = fs.readFileSync(file,'utf8');
      if (name.startsWith('optics-engine')) {
        source = replace(source,'    beforeFrame?.(now);','    entryAudit.start(now);try{\n    beforeFrame?.(now);');
        source = replace(source,'  }\n  function request(){','    }finally{entryAudit.end()}\n  }\n  function request(){');
      } else if (name.startsWith('home-optics')) {
        source = replace(source,'    engine.animate(duration);','    entryAudit.wake(reason,duration);engine.animate(duration);');
        if (source.includes('const sizes=new ResizeObserver(()=>engine.animate(40))')) {
          source = replace(source,'const sizes=new ResizeObserver(()=>engine.animate(40))',
            "const sizes=new ResizeObserver(entries=>{entryAudit.wake('size',entries.map(e=>[e.target.id||e.target.className,e.contentRect.width,e.contentRect.height]));engine.animate(40)})");
        }
      } else {
        source = replace(source,'  NavigationTransition.activate(transition);','  NavigationTransition.activate(transition);entryAudit.route(name);');
        source = replace(source,"  const node=name==='chat'?", "  entryAudit.done(name);\n  const node=name==='chat'?");
      }
      return route.fulfill({body:source,contentType:'application/javascript'});
    });
    await page.goto(origin+'/'+documentName+'?wall=stripes&renderer='+renderer+'&homeCompare=1');
    await page.waitForFunction(r=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics===r,renderer);
    await page.locator('#splash').waitFor({state:'hidden'});
    const data = [];
    for (const name of (process.env.ENTRY_ORDER || 'days,him,more,days,him,more').split(',')) {
      await page.locator('#page-home .home-links [data-go="'+name+'"]').tap();
      await page.waitForTimeout(isWebKit?1150:800);
      const sample = await page.evaluate(()=>entryAudit.finish());
      assert.equal(sample.name,name);
      assert.deepEqual(sample.final,{active:true,layers:0,inert:false,backHit:true});
      assert(sample.events.some(e=>e.kind==='click'&&e.trusted));
      assert(sample.frames.some(f=>f.before&&!f.after),'transition must complete');
      if (process.env.EXPECT_GROUPED_END === '1') {
        const end=sample.frames.find(f=>f.before&&!f.after);
        assert.deepEqual([end.batches,end.strips],[1,0],name+' final visible scene');
        const next=sample.frames[sample.frames.indexOf(end)+1];
        assert(next&&next.batches===1&&next.strips===0,name+' needs a grouped post-layout submission');
        assert.equal(sample.uploads,0);
        assert.equal(sample.copies,0);
      }
      data.push(sample);
      await page.locator('#page-'+name+' [aria-label="返回"]').tap();
      await page.waitForFunction(()=>!NavigationTransition.active()&&document.getElementById('page-home').classList.contains('active'));
      await page.waitForTimeout(250);
    }
    assert.deepEqual(errors,[]);
    const report={engine:isWebKit?'WebKit':'Chromium',version:browser.version(),viewport:[402,714,3],renderer,documentName,data};
    fs.writeFileSync(process.env.AUDIT_OUT || '/tmp/365-entry-render.json',JSON.stringify(report)+'\n');
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
