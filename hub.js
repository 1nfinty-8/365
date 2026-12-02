/* ===== 365 · hub.js · More、小圆点、顶部颜色 ===== */
(()=>{
$('#tabbar').insertAdjacentHTML('beforebegin',`
<section class="page" id="page-more"><div class="wrap">
  <div class="head">
    <button class="iconbtn glass" data-go="home" aria-label="返回"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <h2 lang="en">More</h2>
  </div>
  <div id="moreGrid"></div>
</div></section>`);
const homeMore=$('#page-home .card[data-go="more"]');

// Only exact destination matches are duplicates. The memory archive and Infinity have distinct routes.
const catalog=new Map([
  ['library',{cn:'图书馆',ce:'library'}],['capsule',{cn:'时间胶囊',ce:'capsule'}],
  ['memory',{cn:'记忆',ce:'memories'}],['cloud',{cn:'词云',ce:'words'}],
  ['material',{cn:'Material Lab',action:'data-material-lab'}]
]);
const sections=[
  ['私人收藏',['library','capsule','cloud']],
  ['对话与记忆',['deep','memory','secret']],
  ['日常手记',['todo','memo','wx','material']]
];
function render(){
  const elsewhere=new Set(['him',...Array.from(document.querySelectorAll('.days-entry[data-go],#himGrid [data-go]'),el=>el.dataset.go)]);
  const remaining=new Map([...catalog].filter(([route])=>!elsewhere.has(route)));
  const groups=[];
  function section(title,routes){
    const cards=[];
    for(const route of routes){
      const item=remaining.get(route);if(!item)continue;
      remaining.delete(route);
      const cn=({deep:'深聊',todo:'待办'})[route]||item.cn;
      const en=item.ce||({deep:'Deep Talk',todo:'to-do'})[route]||'';
      cards.push(`<button class="card glass" ${item.action||`data-go="${esc(route)}"`}><span class="cn">${esc(cn)}</span>${en?`<em class="ce" lang="en">${esc(en)}</em>`:''}<i class="ndot" aria-hidden="true"></i></button>`);
    }
    if(cards.length)groups.push(`<section class="more-section"><h3>${esc(title)}</h3><div class="more-entries">${cards.join('')}</div></section>`);
  }
  sections.forEach(([title,routes])=>section(title,routes));section('其他',Array.from(remaining.keys()));
  $('#moreGrid').innerHTML=groups.join('');dots();
}
window.addMore=item=>{catalog.set(item.go,item);render()};

/* ---------- 小圆点 ---------- */
const LSG=k=>{try{return JSON.parse(localStorage.getItem('365-'+k))}catch(e){return null}};
const LSS=(k,v)=>localStorage.setItem('365-'+k,JSON.stringify(v));
const CHECK={},SEEN={},ALIAS={dtalk:'deep'};
let page='home',ok=false;
window.addDot=(go,fn,onSeen)=>{CHECK[go]=fn;if(onSeen)SEEN[go]=onSeen};
function seen(go){let s=LSG('seen-'+go);if(s==null){s=Date.now();LSS('seen-'+go,s)}return s}
function dots(){if(!ok)return;
  const cur=ALIAS[page]||page;let any=false;
  for(const go in CHECK){
    if(go===cur){LSS('seen-'+go,Date.now());try{SEEN[go]?.()}catch(e){}}
    let on=false;try{on=go!==cur&&!!CHECK[go](seen(go))}catch(e){}
    if(on&&document.querySelector('#moreGrid [data-go="'+go+'"]'))any=true;
    $$(`.card[data-go="${go}"]`).forEach(c=>c.classList.toggle('has-dot',on))}
  homeMore?.classList.toggle('has-dot',any)}

const wishKeys=()=>(DATA.wish||[]).flatMap(w=>[...(w.who==='him'?[w.id]:[]),...(w.his?[w.id+':'+w.his.length]:[])]);
addDot('wish',()=>{const k=wishKeys(),s=LSG('wish-keys');if(!s){LSS('wish-keys',k);return false}return k.some(x=>!s.includes(x))},()=>LSS('wish-keys',wishKeys()));
addDot('deep',s=>(DATA.deep||[]).some(d=>{const c=d.cards?.at(-1);return c&&c.role==='model'&&c.t>s}));
addDot('cal',s=>s<today().getTime()&&(DATA.marks||[]).some(m=>m.date===isoDate(today())));

render();
setInterval(()=>{if(!document.hidden)dots()},1500);
HOOKS.ready.push(()=>{ok=true;render()});
HOOKS.page.push(n=>{page=n;dots()});
})();

/* ---------- 顶部状态栏：自动取壁纸顶部的颜色 ---------- */
(()=>{
const bg=$('#bg'),mask=$('#mask');if(!bg)return;
let meta=document.querySelector('meta[name="theme-color"]');
if(!meta){meta=document.createElement('meta');meta.name='theme-color';document.head.appendChild(meta)}
let last='';
const rgbOf=s=>(s.match(/[\d.]+/g)||[]).map(Number);
function tint(){
  const paint=getComputedStyle(bg),image=paint.backgroundImage;
  const m=image.match(/url\(["']?(.*?)["']?\)/);
  const src=m?m[1]:'',key=[image,paint.backgroundColor,document.documentElement.classList.contains('dk'),getComputedStyle(mask||bg).backgroundColor,mask&&getComputedStyle(mask).opacity].join('|');
  if(key===last)return;last=key;
  const done=c=>{if(last!==key)return;const[mr,mg,mb,ma=1]=rgbOf(mask?getComputedStyle(mask).backgroundColor:'rgba(0,0,0,0)');
    const a=(mask?+getComputedStyle(mask).opacity:0)*ma;
    const f=c.map((v,i)=>Math.round(v*(1-a)+[mr,mg,mb][i]*a));
    const hex='#'+f.map(v=>(v||0).toString(16).padStart(2,'0')).join('');
    meta.setAttribute('content',hex);
    document.documentElement.style.setProperty('background-color',hex,'important')};
  if(!src){const stop=image.match(/rgba?\([^)]*\)/);return done(rgbOf(stop?.[0]||paint.backgroundColor).slice(0,3))}
  const img=new Image();
  img.onload=()=>{try{
    const c=document.createElement('canvas');c.width=40;c.height=6;
    const g=c.getContext('2d');
    g.drawImage(img,0,0,img.naturalWidth,Math.max(1,img.naturalHeight*.06),0,0,40,6);
    const d=g.getImageData(0,0,40,6).data;let r=0,gg=0,b=0,n=0;
    for(let i=0;i<d.length;i+=4){r+=d[i];gg+=d[i+1];b+=d[i+2];n++}
    done([r/n,gg/n,b/n].map(Math.round))}catch(e){}};
  img.src=src}
tint();
const colors=new MutationObserver(tint);
colors.observe(bg,{attributes:true,attributeFilter:['style']});
colors.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-wall','data-proof-wall','style']});
})();
