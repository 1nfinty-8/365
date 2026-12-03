// Runs before application scripts in every preview document.
(() => {
  // Browser-provided speech recognition can use a network service outside fetch.
  for (const name of ['SpeechRecognition','webkitSpeechRecognition'])
    Object.defineProperty(window, name, {value:undefined});
  for (const name of ['geolocation','mediaDevices'])
    Object.defineProperty(navigator, name, {value:undefined});
  const pending = [];
  const json = value => new Response(JSON.stringify(value), {
    headers: {'Content-Type': 'application/json'}
  });
  window.fetch = async (input, options = {}) => {
    const url = new URL(input.url || input, location.href);
    if (url.hostname === 'preview.invalid') {
      const data = JSON.parse(options.body || '{}');
      switch (url.pathname) {
        case '/chat/completions': {
          const extract=data.messages?.at(-1)?.content?.includes('只输出 JSON：{"memories"');
          const system=data.messages?.[0]?.content||'',ask=data.messages?.at(-1)?.content||'';
          if(system.startsWith('用第一人称写自我描述草稿')){
            const profile=JSON.parse(ask);
            const name=profile.角色档案?.find(x=>x.k==='姓名')?.v||'陆择';
            return json({choices:[{message:{content:'我是'+name+'。这是我在合成预览中写下的自我介绍。'}}]});
          }
          if(ask.includes('"items":[{"time":"HH:MM"')){
            const time=ask.match(/北京时间）的 (\d{2}:\d{2})/)?.[1]||'00:00';
            return json({choices:[{message:{content:JSON.stringify({mood:'平静',summary:'合成时间轴',items:[{time,title:'读一页书',text:'合成记录'}]})}}]});
          }
          if(ask.includes('只输出 JSON：{"notes"'))return json({choices:[{message:{content:JSON.stringify({notes:[{title:'合成备忘',text:'今天读了一页书。'}]})}}]});
          const content=extract?JSON.stringify({memories:[{text:'合成样例：喜欢读书',layer:'long',unresolved:false,confidence:.9}],todos:[],resolved:[]}):'这是合成测试回复。';
          return json({choices:[{message:{content}}]});
        }
        case '/sync': case '/off': case '/test': return json({ok:true});
        case '/reply': case '/run':
          pending.push({id:crypto.randomUUID(), t:Date.now(), text:'合成推送消息', after:data.after});
          return json({ok:true});
        case '/pull': return json({pend:[...pending]});
        case '/ack':
          for (let i=pending.length-1;i>=0;i--) if (data.ids.includes(pending[i].id)) pending.splice(i,1);
          return json({ok:true});
      }
    }
    throw new TypeError('预览仅提供本地模拟服务');
  };
  // Use the existing ready hook before scheduled background work runs.
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof HOOKS === 'undefined') return;
    const target=new URLSearchParams(location.search).get('labPage');
    if(target&&/^[a-z]+$/.test(target))HOOKS.ready.push(()=>{
      if(document.getElementById('page-'+target))go(target);
    });
    if(new URLSearchParams(location.search).get('overlayDemo')==='1')HOOKS.ready.push(()=>{
      const controls=document.createElement('div');controls.className='sec glass';
      controls.innerHTML='<div class="btns"><button type="button" class="pill ghost" data-press-plain><span class="press-content">短抽屉</span></button><button type="button" class="pill ghost" data-press-plain><span class="press-content">长列表抽屉</span></button><button type="button" class="pill ghost" data-press-plain><span class="press-content">确认弹窗</span></button></div>';
      const [shortDrawer,longDrawer,confirmation]=controls.querySelectorAll('button');
      const openDrawer=count=>sheet(Array.from({length:count},(_,i)=>['合成选项 '+(i+1),()=>toast('已选择 '+(i+1))]));
      shortDrawer.onclick=()=>openDrawer(4);
      longDrawer.onclick=()=>openDrawer(48);
      confirmation.onclick=async()=>{
        if(await OverlayUI.confirm({title:'删除合成样例？',message:'此操作仅用于确认交互演示。',action:'删除样例'}))toast('已确认');
      };
      document.querySelector('#page-me .head').after(controls);
    });
    HOOKS.ready.push(()=>{document.documentElement.dataset.previewReady='true'});
    HOOKS.ready.unshift(async () => {
      Object.assign(S, {provider:'compatible', model:'synthetic', apiKey:'fixture',
        baseUrl:'https://preview.invalid', pushUrl:'https://preview.invalid',
        pushToken:'fixture', pushOn:true, wxMode:'manual'});
      if(new URLSearchParams(location.search).get('homeCompare')==='1'){
        Object.assign(S,{greet:false,awayHours:0,idleMin:0,pushOn:false});
      }
      if (!(await DB.get('preview-seeded'))) {
        DATA.chat.push({role:'user',text:'合成样例：今天读一本书。',t:Date.now(),status:'read'});
        await saveData('chat');
        await DB.set('preview-seeded',true);
      }
      const chatPerf=Number(new URLSearchParams(location.search).get('chatPerf'));
      if([100,1000,10000].includes(chatPerf)){
        const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="220"><rect width="160" height="220" fill="#8a9c9d"/></svg>');
        const [media]=await IMG.putAll([photo]);
        DATA.chat=Array.from({length:chatPerf},(_,i)=>({
          role:i%3?'model':'user',text:'历史 '+i+(i%23===0?' · 合成长段文字。'.repeat(46):''),
          t:1700000000000+i*1000,status:'read',
          ...(i>=chatPerf-300&&i%47===0?{images:[media]}:{})
        }));
        S.split=true;S.contextMode='fixed';
        window.webReply=async()=> '合成回复第一段\n合成回复第二段';
      }
      if(new URLSearchParams(location.search).get('imageViewer')==='1'){
        const samples=[[1600,900,'横图','#7baca9'],[900,1600,'竖图','#ad8e9e'],[360,2200,'长图','#95a487']];
        for(const [width,height,label,color] of samples){
          const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><path d="M0 ${height*.7} L${width} ${height*.26} V${height} H0" fill="#253448" opacity=".5"/><circle cx="${width*.7}" cy="${height*.26}" r="${width*.12}" fill="#f4dfb3"/><text x="50%" y="54%" text-anchor="middle" font-size="${width*.09}" fill="#fff">${label}</text></svg>`;
          const image='data:image/svg+xml,'+encodeURIComponent(svg);
          if(!DATA.chat.some(message=>message.images?.includes(image)))DATA.chat.push({role:'model',t:Date.now(),text:label,images:[image]});
        }
      }
    });
  });
})();
