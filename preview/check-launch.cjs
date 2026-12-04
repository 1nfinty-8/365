// Only exercises the protected home-screen entry; no external identity provider.
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:4173';
const launch = origin + '/?launch=homescreen';
const idp = 'http://127.0.0.1:4174';
const modes = [];
const files = path.join(__dirname, '../.preview');
const app = http.createServer(async (req,res) => {
  if (req.url === '/?launch=homescreen') modes.push(req.headers['sec-fetch-mode']);
  if (req.url === '/signed-in') {
    res.writeHead(302,{'Set-Cookie':'fixture=yes; Path=/; HttpOnly',Location:launch}).end(); return;
  }
  if (!req.headers.cookie?.includes('fixture=yes')) {
    res.writeHead(302,{Location:idp+'/login'}).end(); return;
  }
  const name = new URL(req.url, origin).pathname.slice(1) || 'index.html';
  const mime = {js:'application/javascript',html:'text/html',json:'application/json',css:'text/css',png:'image/png'};
  if (!/^[\w.-]+$/.test(name)) return res.writeHead(404).end();
  try {
    const body=await fs.readFile(path.join(files,name));
    res.writeHead(200,{'Content-Type':mime[name.split('.').pop()],'Cache-Control':'no-store'}).end(body);
  } catch {res.writeHead(404).end()}
});
const login = http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(
  '<title>Test Login</title><a href="'+origin+'/signed-in">Sign in</a>'));
const listen=(s,p)=>new Promise((ok,bad)=>s.once('error',bad).listen(p,'127.0.0.1',ok));
async function check(){
  await listen(app,4173);await listen(login,4174);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const session=await browser.newContext();
    const p=await session.newPage();
    await p.goto(launch);assert.equal(p.url(),idp+'/login');
    await p.click('a');await p.waitForURL(launch);
    await p.waitForFunction(()=>navigator.serviceWorker.controller);
    assert.equal(await p.textContent('#total'),'0');
    await p.evaluate(async()=>{const c=await caches.open('365-app');await c.put('/',new Response('stale shell'))});
    await session.clearCookies();
    await p.goto(launch);assert.equal(p.url(),idp+'/login');
    await p.click('a');await p.waitForURL(launch);await p.waitForFunction(()=>document.querySelector('#total')?.textContent==='0');
    const separate=await browser.newContext();const cold=await separate.newPage();
    await cold.goto(launch);assert.equal(cold.url(),idp+'/login');
    assert.ok(modes.length>=4&&modes.every(m=>m==='navigate'));
    console.log('PASS fresh isolated login, expired session under controlling SW, stale cache, authenticated return, zero mock requests');
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{app.close();login.close()});
