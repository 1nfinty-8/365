// Diagnostic pass separate from timing. Compare browser-produced images without reading WebGL back.
const {chromium,webkit}=require('playwright');
const sharp=require('sharp');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.env.PREVIEW_DIR||'.preview'), origin='http://127.0.0.1:4173';
const isWebKit=process.env.NAV_ENGINE==='webkit';
async function thumbnail(image) {
  return sharp(image).resize(201,357,{fit:'fill'}).removeAlpha().raw().toBuffer();
}
function difference(a,b,tolerance){
  assert.equal(a.length,b.length);
  let count=0;
  for(let i=0;i<a.length;i+=3) {
    if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>tolerance)count++;
  }
  return count/(a.length/3);
}
(async()=>{
  const browser=isWebKit?await webkit.launch():await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
  try{
    const p=await browser.newPage({viewport:{width:402,height:714},deviceScaleFactor:3,hasTouch:true,isMobile:true,serviceWorkers:'block'});
    await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin?r.fulfill({path:path.join(root,u.pathname)}):r.abort()});
    await p.goto(origin+'/index.html?wall=stripes&renderer=gl&homeCompare=1');
    await p.waitForFunction(()=>document.documentElement.dataset.previewReady==='true'&&document.documentElement.dataset.optics==='gl');
    await p.locator('#splash').waitFor({state:'hidden'});
    const data=[];
    for(const name of (process.env.ENTRY_ORDER||'days,him,more,days,him,more').split(',')){
      const frames=[];
      await p.screencast.start({size:{width:402,height:714},quality:85,onFrame:f=>{
        if(frames.length<90)frames.push({at:f.timestamp,image:f.data});
      }});
      await p.waitForTimeout(200);
      const start=await p.screenshot();
      await p.locator('#page-home .home-links [data-go="'+name+'"]').tap();
      await p.waitForTimeout(1100);
      await p.screencast.stop();
      const state=await p.evaluate(()=>{
        const page=document.querySelector('.page.active');
        return {page:page.id,layers:document.querySelectorAll('[data-navigation-layer]').length,active:NavigationTransition.active(),gl:document.documentElement.dataset.optics};
      });
      assert.deepEqual(state,{page:'page-'+name,layers:0,active:false,gl:'gl'});
      const finished=await p.screenshot();
      // No route or geometry change. One resting redraw selects the individual shader path.
      await p.evaluate(()=>document.dispatchEvent(new Event('navigation-optics')));
      await p.waitForTimeout(180);
      const resting=await p.screenshot();
      const result=await sharp(finished).removeAlpha().raw().toBuffer();
      const parity=difference(result,await sharp(resting).removeAlpha().raw().toBuffer(),2);
      if(process.env.IMAGE_PREFIX){
        fs.writeFileSync(process.env.IMAGE_PREFIX+'-'+data.length+'-end.png',finished);
        fs.writeFileSync(process.env.IMAGE_PREFIX+'-'+data.length+'-rest.png',resting);
      }
      assert(parity<.005,name+' final rendering differs from the resting material '+parity);
      const home=await thumbnail(start),dest=await thumbnail(finished);
      const distances=[];
      for(const frame of frames){
        const pixels=await thumbnail(frame.image);
        distances.push({t:frame.at-frames[0].at,fromHome:difference(pixels,home,32),fromDestination:difference(pixels,dest,32)});
      }
      data.push({name,parity,distances});
      await p.locator('#page-'+name+' [aria-label="返回"]').tap();
      await p.waitForFunction(()=>!NavigationTransition.active()&&document.querySelector('#page-home.active'));
    }
    fs.writeFileSync(process.env.AUDIT_OUT||'/tmp/365-entry-output.json',JSON.stringify({engine:browser.version(),data})+'\n');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
