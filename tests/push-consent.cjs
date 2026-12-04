// CHROMIUM_PATH=/path/to/chromium node --test tests/push-consent.cjs
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:36501';
const base = 'https://receiver.invalid/prefix';
let browser;
before(async () => {
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
});
after(async () => { await browser?.close(); });

// The browser receives repository assets from memory/disk only. All service
// requests use an in-page fake. Nothing is forwarded to a network endpoint.
async function fixture(t, settings = {}) {
  const context = await browser.newContext({offline: true, serviceWorkers: 'block'});
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/seed') return route.fulfill({contentType: 'text/html', body: '<title>fixture</title>'});
    if (url.pathname === '/365/') {
      const html = await readFile(path.join(root, 'index.html'), 'utf8');
      return route.fulfill({contentType: 'text/html', body: html.replace('</body>',
        '<script>HOOKS.ready.push(()=>{window.fixtureReady=true})</script></body>')});
    }
    const asset = /^\/365\/([\w.-]+\.(js|css|html))$/.exec(url.pathname);
    if (!asset) return route.abort();
    try {
      return await route.fulfill({path: path.join(root, asset[1])});
    } catch { return route.abort(); }
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', {value: true});
    let subscription = null;
    const registration = {pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => (subscription = {
        toJSON: () => ({endpoint: 'https://subscription.invalid/example'}),
        unsubscribe: async () => { subscription = null; return true; }
      })
    }};
    Object.defineProperty(navigator, 'serviceWorker', {value: {
      ready: Promise.resolve(registration), getRegistration: async () => registration,
      register: async () => registration
    }});
    window.Notification = {requestPermission: async () => 'granted'};
    window.confirm = () => true;
    window.requests = [];
    window.responses = {};
    window.fetch = async (input, init = {}) => {
      const url = new URL(input, location.href);
      const route = url.pathname.split('/').pop();
      const call = {url: url.href, route, method: init.method, headers: init.headers,
        body: init.body && JSON.parse(init.body), redirect: init.redirect, signal: init.signal};
      window.requests.push(call);
      if (url.origin !== 'https://receiver.invalid' || !url.pathname.startsWith('/prefix/'))
        throw Error('Offline fixture refused destination');
      return window.responses[route]?.(call) ||
        Response.json(route === 'pull' ? {pend: []} : route === 'vapid' ? {key: 'AA'} : {ok: true});
    };
    window.changeVisibility = hidden => {
      Object.defineProperty(document, 'hidden', {configurable: true, value: hidden});
      window.dispatchEvent(new Event('visibilitychange'));
    };
  });
  const page = await context.newPage();
  await page.goto(origin + '/seed');
  await page.evaluate(async settings => {
    const request = indexedDB.open('home365', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    await new Promise((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(settings, 'settings');
        tx.objectStore('kv').put([{role: 'user', text: 'fixture message', t: Date.now()}], 'chat');
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
  }, {pushOn: true, pushUrl: base, pushToken: 'fixture-token', apiKey: 'fixture-model',
    persona: 'fixture persona', callIn: true, momAuto: true, ...settings});
  await page.clock.install();
  await page.goto(origin + '/365/');
  await page.waitForFunction(() => window.fixtureReady);
  return page;
}

async function closePush(page) {
  await page.evaluate(() => document.querySelector('#puOff').onclick());
}
async function pushRoutes(page) {
  return page.evaluate(() => requests.filter(r => ['vapid','sync','reply','pull','ack','off','run','test'].includes(r.route)).map(r => r.route));
}
async function exerciseBackground(page) {
  await page.evaluate(() => { changeVisibility(true); changeVisibility(false); });
  await page.clock.fastForward(121000);
}

test('disabled startup, foreground, leave and periodic sync send nothing', async t => {
  const page = await fixture(t, {pushOn: false});
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page), []);
});

test('invalid addresses and missing credentials fail closed at normal send paths', async t => {
  const page = await fixture(t);
  for (const [address, token] of [
    ['', 'placeholder'], ['/sync', 'placeholder'], ['http://receiver.invalid', 'placeholder'],
    ['https://user@receiver.invalid', 'placeholder'], [base+'?key=x', 'placeholder'],
    [base+'#x', 'placeholder'], [base, '   ']
  ]) {
    await page.evaluate(([address, token]) => {
      S.pushUrl = address; S.pushToken = token;
      changeVisibility(true); changeVisibility(false);
    }, [address, token]);
  }
  assert.deepEqual(await pushRoutes(page), []);
});

test('legacy enabled settings preserve endpoint prefix, persona, call and moment preferences', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {
    document.querySelector('#puUrl').value = 'https://draft.invalid';
    document.querySelector('#puToken').value = 'draft-token';
    changeVisibility(true); changeVisibility(false);
  });
  await page.waitForFunction(() => requests.some(r => r.route === 'sync'));
  const calls = await page.evaluate(() => requests.filter(r => ['reply','pull','sync'].includes(r.route)));
  assert.deepEqual(calls.map(r => r.route), ['reply','pull','sync']);
  for (const r of calls) {
    assert.equal(r.url, base+'/'+r.route);
    assert.equal(r.headers.Authorization, 'Bearer fixture-token');
    assert.equal(r.redirect, 'error');
  }
  const sync = calls.at(-1).body;
  assert.equal(sync.cfg.callIn, true);
  assert.equal(sync.cfg.momAuto, true);
  assert.equal(sync.cfg.apiKey, 'fixture-model');
  assert.equal(sync.chat[0].text, 'fixture message');
  assert.match(sync.system, /fixture persona/);
  assert.match(calls[0].body.system, /当你主动找她的时候/);
});

test('persist local stop before revoke; block a second tab and late pull', async t => {
  const page = await fixture(t);
  const sibling = await page.context().newPage();
  await sibling.goto(origin+'/365/');
  await sibling.waitForFunction(() => window.fixtureReady);
  await page.evaluate(() => {
    responses.pull = () => new Promise(resolve => {
      window.finishPull = () => resolve(Response.json({pend:[{id:'late', t:1, text:'late'}]}));
    });
    responses.off = async () => {
      window.offSawDisk = (await DB.get('settings')).pushOn;
      return Response.json({ok:true});
    };
    changeVisibility(false);
  });
  await page.waitForFunction(() => window.finishPull !== undefined);
  await closePush(page);
  await page.evaluate(() => finishPull());
  await exerciseBackground(page);
  await sibling.evaluate(() => { requests.length=0; changeVisibility(true); changeVisibility(false); });
  assert.deepEqual(await pushRoutes(sibling), []);
  assert.deepEqual(await pushRoutes(page), ['pull','off']);
  assert.deepEqual(await page.evaluate(() => [offSawDisk, requests.find(r=>r.route==='pull').signal.aborted,
    DATA.chat.some(m=>m.text==='late')]), [false,true,false]);
  assert.match(await page.locator('#puSt').textContent(), /远端已确认关闭订阅/);
  await page.reload();
  await page.waitForFunction(() => window.fixtureReady);
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page), []);
});

test('timeout while revoking stays pending across reload and allows explicit retry', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {
    responses.off = call => new Promise((_, reject) =>
      call.signal.addEventListener('abort', () => reject(Error('timeout')), {once:true}));
    document.querySelector('#puOff').click();
  });
  await page.waitForFunction(() => requests.some(r=>r.route==='off'));
  await page.clock.fastForward(12001);
  await page.waitForFunction(() => document.querySelector('#puOff').textContent==='重试远端关闭');
  await page.reload();
  await page.waitForFunction(() => window.fixtureReady);
  assert.match(await page.locator('#puSt').textContent(), /远端关闭待确认/);
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page), []);
  await closePush(page);
  assert.deepEqual(await pushRoutes(page), ['off']);
  assert.match(await page.locator('#puSt').textContent(), /远端已确认/);
});

test('explicit enable enrolls only the confirmed target; stale startup timer cannot repeat it', async t => {
  const page = await fixture(t, {pushOn:false});
  await page.evaluate(() => document.querySelector('#puOn').onclick());
  await page.clock.fastForward(1600);
  assert.deepEqual(await pushRoutes(page), ['vapid','sync','test']);
  const {auth, sub, settings} = await page.evaluate(async () => ({
    auth: requests.find(r=>r.route==='vapid').headers.Authorization,
    sub: requests.find(r=>r.route==='sync').body.sub,
    settings: (await DB.get('settings')).pushOn
  }));
  assert.equal(auth, undefined);
  assert.equal(sub.endpoint, 'https://subscription.invalid/example');
  assert.equal(settings,true);
});

test('close during permission callback cannot enable, sync or send a test push', async t => {
  const page = await fixture(t, {pushOn:false});
  await page.evaluate(() => {
    Notification.requestPermission = () => new Promise(resolve => { window.allow = () => resolve('granted'); });
    document.querySelector('#puOn').click();
  });
  await closePush(page);
  await page.evaluate(() => allow());
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page), ['off']);
  assert.equal(await page.evaluate(() => S.pushOn), false);
});

test('close aborts both sync and keepalive reply; a late sync cannot trigger /run', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {
    window.finishes = [];
    for (const name of ['sync','reply']) {
      responses[name] = () => new Promise(resolve => {
        finishes.push(() => resolve(Response.json({ok:true, last:42})));
      });
    }
    document.querySelector('#puRun').click();
    changeVisibility(true);
  });
  await page.waitForFunction(() => finishes.length===2);
  await closePush(page);
  await page.evaluate(() => finishes.forEach(finish => finish()));
  assert.deepEqual(await pushRoutes(page), ['sync','reply','off']);
  assert.deepEqual(await page.evaluate(() => requests.filter(r=>['sync','reply'].includes(r.route))
    .map(r=>r.signal.aborted)), [true,true]);
});

test('durable local stop survives a failed IndexedDB write and an unconfirmed /off', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {
    DB.set = async () => { throw Error('fixture: disk write failed'); };
    responses.off = () => Response.json({err:'fixture: rejected'});
  });
  await closePush(page);
  assert.match(await page.locator('#puSt').textContent(), /远端关闭待确认/);
  await page.reload();
  await page.waitForFunction(() => window.fixtureReady);
  assert.equal(await page.evaluate(() => DB.get('settings').then(s=>s.pushOn)), true);
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page), []);
});

test('authorized pull still imports proactive messages, moments, gifts and missed calls', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {
    window.makeGift = why => {window.fixtureGift = why};
    responses.pull = () => Response.json({pend:[
      {id:'p',t:1,text:'fixture proactive'}, {id:'m',t:2,type:'moment',text:'fixture moment'},
      {id:'g',t:3,type:'gift',why:'fixture gift'}, {id:'c',t:4,type:'call'}
    ]});
    changeVisibility(false);
  });
  await page.waitForFunction(() => requests.some(r=>r.route==='ack'));
  assert.deepEqual(await page.evaluate(() => ({
    proactive: DATA.chat.some(m=>m.pro&&m.text==='fixture proactive'),
    moment: DATA.moments.some(m=>m.text==='fixture moment'),
    gift: window.fixtureGift, call: DATA.chat.some(m=>m.missed),
    ack: requests.find(r=>r.route==='ack').body.ids
  })), {proactive:true, moment:true, gift:'fixture gift', call:true, ack:['p','m','g','c']});
});

test('service worker passes authenticated no-store GET straight to fetch', async () => {
  const handlers = {};
  vm.runInNewContext(await readFile(path.join(root,'sw.js'),'utf8'), {
    URL, self: {registration:{scope:origin+'/365/'},addEventListener: (name, fn) => handlers[name]=fn}
  });
  let intercepted=false;
  handlers.fetch({request:{method:'GET', url:base+'/pull', cache:'no-store'},respondWith:()=>{intercepted=true}});
  assert.equal(intercepted,false);
});

test('an old enabled backup restores local records but never device consent', async t => {
  const page = await fixture(t);
  const rows = {
    chat:[{role:'user',text:'synthetic chat',t:1}], memory:[], diary:[],
    moments:[], anniv:[], gifts:[]
  };
  for (const k of ['memory','diary','moments','anniv','gifts'])
    rows[k].push({id:'synthetic-'+k,text:'fixture',date:'2020-01-01',t:1});
  Object.assign(rows.memory[0],{layer:'core',weight:1,hits:0});
  const backup = {v:6,...rows,settings:{pushOn:true,pushUrl:base,pushToken:'synthetic'},
    images:{'infinity.push.consent':'on:fake'},ls:{'infinity.push.consent':'on:fake'}};
  await Promise.all([page.waitForNavigation(),page.locator('#importFile').setInputFiles({
    name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))})]);
  await page.waitForFunction(() => window.fixtureReady);
  for (const [k,v] of Object.entries(rows))
    assert.deepEqual(await page.evaluate(k=>DB.get(k),k),v);
  assert.equal(await page.evaluate(()=>S.pushOn),false);
  await exerciseBackground(page);
  assert.deepEqual(await pushRoutes(page),[]);
  await page.evaluate(()=>document.querySelector('#puOn').onclick());
  assert.deepEqual(await pushRoutes(page),['vapid','sync','test']);
});

test('IDB revocation blocks stale tabs even without storage events or broadcasts', async t => {
  const page=await fixture(t);
  const sibling=await page.context().newPage();
  await sibling.addInitScript(()=>{window.BroadcastChannel=undefined});
  await sibling.goto(origin+'/365/');
  await sibling.waitForFunction(()=>window.fixtureReady);
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='infinity.push.consent')throw Error('simulated quota');
      return original.call(this,k,v);
    };
  });
  await closePush(page);
  assert.deepEqual(await pushRoutes(page),['off']);
  await sibling.evaluate(async()=>{
    // Simulate the stale settings save of a previously suspended tab.
    await DB.set('settings',S);requests.length=0;
  });
  await exerciseBackground(sibling);
  await sibling.evaluate(()=>DB.get('settings'));
  assert.deepEqual(await pushRoutes(sibling),[]);
  assert.match(await sibling.evaluate(()=>DB.get('infinity.push.consent')),/^off-confirmed:/);
});

test('close during local ingestion then redeliver the same batch exactly once',async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>{
    const write=DB.set.bind(DB);
    DB.set=async(k,v)=>{
      await write(k,v);
      if(k==='chat'&&!window.releaseChat)
        await new Promise(resolve=>{window.releaseChat=resolve});
    };
    window.fixtureGifts=0;window.makeGift=()=>fixtureGifts++;
    responses.pull=()=>Response.json({pend:[
      {id:'chat',t:1,text:'fixture race'},{id:'moment',t:2,type:'moment',text:'fixture moment'},
      {id:'gift',t:3,type:'gift',why:'fixture gift'}
    ]});
    changeVisibility(false);
  });
  await page.waitForFunction(()=>!!window.releaseChat);
  await closePush(page);
  await page.evaluate(()=>releaseChat());
  await page.waitForFunction(()=>localStorage.getItem('365-pulled')?.includes('moment'));
  assert.deepEqual(await pushRoutes(page),['pull','off']);
  assert.equal(await page.evaluate(()=>fixtureGifts),0);
  await page.evaluate(async()=>{await document.querySelector('#puOn').onclick();changeVisibility(false)});
  await page.waitForFunction(()=>requests.some(r=>r.route==='ack'));
  assert.deepEqual(await page.evaluate(()=>[
    DATA.chat.filter(x=>x.text==='fixture race').length,
    DATA.moments.filter(x=>x.text==='fixture moment').length,fixtureGifts]),[1,1,1]);
});
