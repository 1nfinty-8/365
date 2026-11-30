'use strict';
const $=id=>document.getElementById(id),stage=$('stage'),lens=$('lens'),dock=$('dock');
const materials={
 alpha:['透明材质浓度',0,.75,.01,0],blur:['模糊半径',0,14,.5,0],sat:['饱和度',.3,2,.05,0.3],
 tint:['明暗染色',-1,1,.05,-1],shine:['边缘高光',0,1,.01,0.54],edge:['边缘厚度',0,4,.25,0.75],
 disp:['折射模拟',0,1,.01,1],shadow:['阴影强度',0,.65,.01,0.19],radius:['圆角',5,52,1,37],gloss:['动态高光',0,1,.01,0.25]};
const motion={duration:['转场时长 ms',100,900,10,240],spring:['弹性',.1,1,.05,0.5],damping:['阻尼',.4,1.4,.05,0.5],press:['按压缩放',.88,1,.01,0.95]};
const ranges={...materials,...motion};
const initial=()=>({...Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,v[4]])),mode:'css',eco:true,wall:'pleats'});
let lift=0;
let state=initial(),photo='',pageName='',tab=0,x=0,speed=0,frame=0,drag=null,sheetDrag=null,splashToken=0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),optics=wallpaperOptics(stage,$('wall'),lens);
const navNames=['首页','聊天','朋友圈','我的'],navIcons=['home','chat','heart','me'];
function studio(title,cn,open=false){
 const d=document.createElement('details');d.open=open;const summary=document.createElement('summary');summary.innerHTML=title+' <span>'+cn+'</span>';
 const el=document.createElement('div');el.className='panel';d.append(summary,el);$('studios').append(d);return el;
}
const mat=studio('Material Studio','玻璃材质',true),mot=studio('Motion Studio','动态交互'),walls=studio('Wallpaper Studio','背景与壁纸'),type=studio('Typography Studio','字体样张'),icons=studio('Icon Studio','线条图标');
mat.innerHTML='<label>光学方案 <select id="engine"><option value="css">CSS 分层</option><option value="svg">SVG 壁纸位移</option><option value="gl">WebGL 局部折射</option></select></label><label><input id="eco" type="checkbox">节能</label>';
function sliders(parent,defs){for(const [key,[name,min,max,step]] of Object.entries(defs)){
 const label=document.createElement('label');label.className='row';label.innerHTML='<span>'+name+'</span><input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'"><output></output>';
 parent.append(label);$(key).oninput=()=>{state[key]=Number($(key).value);apply()};
}}
sliders(mat,materials);sliders(mot,motion);
walls.innerHTML='<label>壁纸 <select id="wallChoice"><option value="pleats">褶光 · 色彩纹理</option><option value="light">原生浅色</option><option value="dark">原生深色</option><option value="custom">本地图片</option></select></label><input id="photo" type="file" accept="image/*"><p>图片仅在当前页面解码。上下滚动预览可观察背景采样变化。</p>';
type.innerHTML='<h3 style="font-size:38px">365 / Infinity</h3><h3>一封写给明天的信</h3><p id="fonts"></p><a href="../?typeLab=1">比较六套字体 · 在首页试排</a>';
icons.innerHTML=[...navIcons,'disc','library','letter','gift','diary','capsule'].map(icon).join('');
Promise.allSettled([document.fonts.load('32px Bodoni','365 Infinity'),document.fonts.load('24px Song','一封写给明天的信')]).then(res=>{
 $('fonts').textContent=res.every(r=>r.status==='fulfilled'&&r.value.length)?'已加载本地 Bodoni Moda 与思源系 Noto Serif CJK SC 字体子集。':'部分字体加载失败，已使用系统衬线回退。';
});
function apply(){
 for(const k of Object.keys(ranges)){stage.style.setProperty('--'+k,state[k]);$(k).value=state[k];$(k).nextElementSibling.value=state[k]}
 const tone=Math.round(128+127*state.tint);stage.style.setProperty('--tint',[tone,tone,tone].join(','));
 $('engine').value=state.mode;$('eco').checked=state.eco;$('wallChoice').value=state.wall;stage.classList.toggle('eco',state.eco);
 optics.update(state,state.wall==='pleats'?'pleats.jpg':state.wall==='custom'?photo:'');
}
$('engine').onchange=e=>{state.mode=e.target.value;apply()};$('eco').onchange=e=>{state.eco=e.target.checked;apply()};
$('wallChoice').onchange=e=>{if(e.target.value==='custom'&&!photo){e.target.value=state.wall;$('photo').click();return}state.wall=e.target.value;apply()};
$('photo').onchange=e=>{const file=e.target.files[0];if(!file)return;if(!file.type.startsWith('image/')||file.size>24*1024*1024){$('notice').textContent='请选择小于 24 MB 的图片';return}
 const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{if(photo)URL.revokeObjectURL(photo);photo=url;state.wall='custom';apply()};img.onerror=()=>{URL.revokeObjectURL(url);$('notice').textContent='无法解码此图片'};img.src=url};
function fromFile(obj){
 if(obj?.version!==1||!obj.parameters)throw Error('不支持的参数格式');
 const s=obj.parameters,result=initial();
 for(const [k,[,min,max]] of Object.entries(ranges)){if(!Number.isFinite(s[k])||s[k]<min||s[k]>max)throw Error('参数无效：'+k);result[k]=s[k]}
 if(!['css','gl','svg'].includes(s.mode)||!['pleats','light','dark','custom'].includes(s.wall)||typeof s.eco!=='boolean')throw Error('无效的实验设置');
 return {...result,mode:s.mode,wall:s.wall==='custom'&&!photo?'pleats':s.wall,eco:s.eco};
}
const key='glass-lab.presets.v1';let presets=[];
try{presets=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(presets))presets=[]}catch{}
function options(){const el=$('presets');el.length=1;presets.forEach((p,i)=>el.add(new Option(p.name,i)))}
function pack(){return {version:1,parameters:{...state},cssVariables:Object.fromEntries(Object.keys(ranges).map(k=>['--'+k,stage.style.getPropertyValue('--'+k)]))}}
$('save').onclick=()=>{const name=prompt('预设名称');if(!name?.trim())return;const next=presets.filter(p=>p.name!==name);next.push({name,...pack()});try{localStorage.setItem(key,JSON.stringify(next));presets=next;options();$('presets').value=presets.length-1;$('notice').textContent='已保存到本机'}catch{$('notice').textContent='本机存储不可用，可导出 JSON'}};
$('presets').onchange=e=>{if(e.target.value==='')return;try{state=fromFile(presets[e.target.value]);apply()}catch(err){$('notice').textContent=err.message}};
$('reset').onclick=()=>{state=initial();$('presets').value='';apply()};
$('export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(pack(),null,2)],{type:'application/json'}));a.download='365-glass-lab.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>64000)throw Error('文件过大');state=fromFile(JSON.parse(await f.text()));apply();$('notice').textContent='已应用实验参数'}catch(err){$('notice').textContent=err.message}finally{e.target.value=''}};
const groups=[
 ['私人收藏',[['唱片','disc','disc'],['图书馆','library','library'],['信件','capsule','letter'],['礼物','gift','gift'],['日记','diary','diary'],['时光胶囊','capsule','capsule']]],
 ['共同生活',[['关于他','him','person'],['记忆','memory','star'],['纪念日','anniv','calendar'],['日历','cal','calendar'],['天气','wx','star'],['心愿单','wish','heart']]],
 ['更多入口',[['待办','todo','diary'],['备忘录','memo','diary'],['月度回顾','review','calendar'],['游戏','game','star'],['深聊','deep','chat'],['秘密','secret','letter'],['词云','cloud','star'],['完整目录','more','library']]]
];
function directory(name){
 const all=name==='MORE'?groups:[[name,({聊天:[['打开聊天','chat','chat']],朋友圈:[['打开朋友圈','moments','heart']],我的:[['打开设置','me','me']],'About him.':[['他的档案','hprof','person'],['关于他','him','person']],'Our Days.':[['共同日子','days','star']]}[name]||[])]];
 $('directory').innerHTML=all.map(([group,items])=>'<section><h3>'+group+'</h3><div class="tiles">'+items.map(([label,id,i])=>'<a href="../index.html?labPage='+id+'">'+icon(i)+label+'</a>').join('')+'</div></section>').join('');
}
document.addEventListener('pointerup',e=>{
 const btn=e.target.closest('#entries button,#openSheet,#sheetModes button');
 if(!btn||reduced.matches||!btn.animate)return;
 btn.animate([{transform:'scale('+state.press+')'},{transform:'scale('+(1+(1-state.press)*state.spring*.45)+')',offset:.6},{transform:'scale(1)'}],{duration:state.duration*.8,easing:'ease-out'});
});
let transition=null,anchor=null;
function showPage(name,source){
 transition?.cancel();const detail=$('detail'),opening=!!name;
 if(source)anchor=source;
 detail.hidden=false;const r=detail.getBoundingClientRect(),a=(anchor||dock).getBoundingClientRect();
 const transform='translate('+(a.left+a.width/2-r.left-r.width/2)+'px,'+(a.top+a.height/2-r.top-r.height/2)+'px) scale('+Math.min(1,a.width/r.width)+','+Math.min(1,a.height/r.height)+')';
 if(opening){detail.querySelector('h2').textContent=name;directory(name)}
 const from={transform,opacity:.12,borderRadius:'40px'},to={transform:'none',opacity:1,borderRadius:'16px'};
 const frames=pageName&&opening?[{opacity:.35,transform:'translateY(8px)'},to]:opening?[from,to]:[to,from];
 pageName=name;$('home').inert=opening;optics.request();
 if(reduced.matches||!detail.animate){detail.hidden=!opening;return}
 transition=detail.animate(frames,{duration:state.duration,easing:'cubic-bezier(.2,.75,.2,1)'});transition.onfinish=()=>{detail.hidden=!opening;transition=null};
}
for(const el of $('entries').children)el.onclick=()=>showPage(el.dataset.page,el);
$('back').onclick=()=>selectTab(0);
function pose(pos,stretch=0,held=false,release=0){
 x=pos;lift=held?1:release;lens.style.transform='translateX('+x+'px) scale('+(1+.09*lift+stretch)+','+(1+.15*lift-stretch*.25)+')';
 lens.style.setProperty('--light',(30+Math.min(55,Math.abs(stretch)*200))+'%');optics.request();
}
function settle(n){
 cancelAnimationFrame(frame);const target=n*dock.clientWidth/4;if(reduced.matches){pose(target);return}
 let last=performance.now(),v=speed*160,shape=lift,shapeV=0;const omega=(11+13*state.spring)*380/state.duration;
 function tick(now){
   const elapsed=Math.min(.032,(now-last)/1000);last=now;
   const steps=Math.max(1,Math.ceil(elapsed/.004)),dt=elapsed/steps;
   let position=x;
   for(let i=0;i<steps;i++){
     v+=((target-position)*omega*omega-2*state.damping*omega*v)*dt;
     shapeV+=(-omega*omega*shape-2*state.damping*omega*shapeV)*dt;
     position+=v*dt;shape+=shapeV*dt;
   }
   pose(position,0,false,shape);
   if(Math.abs(target-x)>.1||Math.abs(v)>1||Math.abs(shape)>.005)frame=requestAnimationFrame(tick);else pose(target)
 }
 frame=requestAnimationFrame(tick);
}
function selectTab(n){
 tab=n;Array.from(dock.querySelectorAll('button')).forEach((b,i)=>b.setAttribute('aria-current',i===n));
 settle(n);if(n||pageName)showPage(n?navNames[n]:'',n?dock.children[n+2]:null);
}
for(const [i,name] of navNames.entries()){const btn=document.createElement('button');btn.setAttribute('aria-label',name);btn.setAttribute('aria-current',i===0);btn.innerHTML=icon(navIcons[i]);btn.onclick=e=>{if(e.detail===0)selectTab(i)};dock.append(btn)}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function targetAt(clientX){return clamp(clientX-dock.getBoundingClientRect().left-dock.clientWidth/8,0,dock.clientWidth*.75)}
dock.onpointerdown=e=>{if(!e.isPrimary||drag||e.clientX<20||innerWidth-e.clientX<20||e.button!==0)return;cancelAnimationFrame(frame);speed=0;drag={id:e.pointerId,t:performance.now(),start:e.clientX};dock.setPointerCapture(e.pointerId);pose(targetAt(e.clientX),0,!reduced.matches)};
dock.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const next=targetAt(e.clientX),now=performance.now();speed=(next-x)/Math.max(5,now-drag.t);drag.t=now;pose(next,reduced.matches?0:Math.min(.22,Math.abs(speed)*.095),!reduced.matches)};
function endDrag(e,cancel){if(drag?.id!==e.pointerId)return;drag=null;selectTab(cancel?tab:Math.round(targetAt(e.clientX)/(dock.clientWidth/4)));speed=0}
dock.onpointerup=e=>endDrag(e,false);dock.onpointercancel=dock.onlostpointercapture=e=>{if(drag?.id===e.pointerId){drag=null;speed=0;settle(tab)}};
new ResizeObserver(()=>{if(!drag){cancelAnimationFrame(frame);pose(tab*dock.clientWidth/4)}}).observe(dock);
function sheet(open){$('sheet').hidden=!open;$('sheet').style.transform='';if(open){if(!reduced.matches)$('sheet').animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:state.duration,easing:'ease-out'});$('sheet').style.height='52%';$('handle').focus()}else $('openSheet').focus()}
$('openSheet').onclick=()=>sheet(true);$('closeSheet').onclick=()=>sheet(false);
for(const [v,label] of [['css','CSS'],['svg','SVG'],['gl','WebGL']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{state.mode=v;state.eco=false;apply()};$('sheetModes').append(b)}
const handle=$('handle');handle.onpointerdown=e=>{if(!e.isPrimary||sheetDrag)return;sheetDrag={id:e.pointerId,y:e.clientY,h:$('sheet').offsetHeight};handle.setPointerCapture(e.pointerId)};
handle.onpointermove=e=>{if(sheetDrag?.id===e.pointerId)$('sheet').style.height=clamp(sheetDrag.h+(sheetDrag.y-e.clientY)/(.7+state.damping*.45),30,stage.clientHeight*.85)+'px'};
function endSheet(e,cancel){if(sheetDrag?.id!==e.pointerId)return;const delta=e.clientY-sheetDrag.y,h=sheetDrag.h;sheetDrag=null;
 if(cancel){$('sheet').style.height=h+'px';return}if(Math.abs(delta)<4||$('sheet').offsetHeight<stage.clientHeight*.31){sheet(false);return}
 const old=$('sheet').offsetHeight,newH=stage.clientHeight*($('sheet').offsetHeight>stage.clientHeight*.62?.78:.52);$('sheet').style.height=newH+'px';
 if(!reduced.matches)$('sheet').animate([{height:old+'px'},{height:newH+'px'}],{duration:state.duration,easing:'ease-out'})}
handle.onpointerup=e=>endSheet(e,false);handle.onpointercancel=handle.onlostpointercapture=e=>endSheet(e,true);handle.onclick=e=>{if(e.detail===0)sheet(false)};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('splash').hidden)skip();else if(!$('sheet').hidden)sheet(false);else if(pageName)selectTab(0)}});
const animations=new Set();
function skip(){splashToken++;for(const a of animations)a.cancel();animations.clear();$('splash').hidden=true;for(const el of [$('brand'),$('entries'),...$('entries').children,dock])el.style.opacity=''}
async function replay(){
 skip();if(reduced.matches||!stage.animate)return;const id=splashToken,overlay=$('splash');overlay.hidden=false;
 const brand=$('brand'),entries=$('entries');for(const el of [brand,entries,dock])el.style.opacity=0;
 async function play(el,frames,duration,delay=0){const a=el.animate(frames,{duration,delay,easing:'ease-in-out',fill:'both'});animations.add(a);await a.finished;if(id!==splashToken)throw Error('skip')}
 try{await play(overlay.querySelector('path'),[{strokeDasharray:'1',strokeDashoffset:'1'},{strokeDasharray:'1',strokeDashoffset:'0'}],state.duration*2);
 await play(overlay,[{opacity:1},{opacity:0}],state.duration,state.duration*.48);overlay.hidden=true;
 await play(brand,[{opacity:0,transform:'translateY(16vh) scale(.82)'},{opacity:1,transform:'none'}],state.duration*1.5);
 for(const el of entries.children)el.style.opacity=0;entries.style.opacity=1;for(const el of [...entries.children,dock])await play(el,[{opacity:0,transform:el===dock?'translate(-50%,8px)':'translateY(8px)'},{opacity:1,transform:el===dock?'translateX(-50%)':'none'}],state.duration*.6);
 }catch{}finally{if(id===splashToken)skip()}
}
$('skip').onclick=skip;$('replay').onclick=()=>{selectTab(0);replay()};
reduced.addEventListener?.('change',()=>{if(reduced.matches){skip();settle(tab)}});
if(new URLSearchParams(location.search).has('demo')){document.body.classList.add('solo');const link=document.createElement('a');link.href='./';link.textContent='返回 Studio';document.querySelector('.caption').append(link)}
options();apply();replay();
