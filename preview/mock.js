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
    HOOKS.ready.push(()=>{document.documentElement.dataset.previewReady='true'});
    HOOKS.ready.unshift(async () => {
      Object.assign(S, {provider:'compatible', model:'synthetic', apiKey:'fixture',
        baseUrl:'https://preview.invalid', pushUrl:'https://preview.invalid',
        pushToken:'fixture', pushOn:true, wxMode:'manual'});
      if (!(await DB.get('preview-seeded'))) {
        DATA.chat.push({role:'user',text:'合成样例：今天读一本书。',t:Date.now(),status:'read'});
        await saveData('chat');
        await DB.set('preview-seeded',true);
      }
    });
  });
})();
