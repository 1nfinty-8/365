const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const listeners={}, origin='https://synthetic.invalid';
const self={registration:{scope:origin+'/365/'},addEventListener:(event,fn)=>listeners[event]=fn};
const context=vm.createContext({self,URL,location:{origin},caches:{open:async()=>new Promise(()=>{})}});
context.importScripts=(...names)=>names.forEach(name=>vm.runInContext(fs.readFileSync(name,'utf8'),context));
vm.runInContext(fs.readFileSync('sw.js','utf8'),context);
function intercepted(path,options){
  let handled=false;
  listeners.fetch({request:new Request(new URL(path,self.registration.scope),options),respondWith(){handled=true}});
  return handled;
}
assert.equal(intercepted('app.js'),true);
for(const path of ['app.js?v=another','/elsewhere/app.js','api/private','https://cdn.example/test.js'])
  assert.equal(intercepted(path),false);
assert.equal(intercepted('app.js',{headers:{Authorization:'fixture'}}),false);
assert.equal(intercepted('app.js',{method:'POST'}),false);
console.log('Service Worker static cache boundary checks passed');
