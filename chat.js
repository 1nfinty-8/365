/* ===== 365 · chat.js · 聊天 + 语音 + 回复某一条 + 连发一起回 + 失败重试 ===== */
(()=>{
let busy=false,typing=false,playId=null,au=null,quoting=null,pendT=null,pendAt=0,again=false,failed=false;
const save=()=>saveData('chat');
const MIC='<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
const PLAY='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l11-7z"/></svg>';
const vlabel=(dur,tx)=>`[语音 ${dur}秒] `+(tx||'（没听清说了什么）');
const qt=m=>m.voice?'[语音] '+(m.voice.tx||''):(m.text||(m.images?.length?'[照片]':''));
const QRULE='\n【引用】她发的某一句你想专门回的时候，可以在那一条消息最前面写 [回复:她那句话里连续的几个字]，例如「[回复:明天考试] 别紧张」。偶尔用就好，不要每条都用。';
const QRE=/^\s*[\[【]\s*回复\s*[:：]\s*([^\]】\n]{1,60})[\]】]\s*/;

document.head.insertAdjacentHTML('beforeend',`<style>
.vbub{display:flex;align-items:center;gap:8px;min-width:76px;max-width:100%;cursor:pointer}
.row.me .vbub{flex-direction:row-reverse}
.vbub svg{width:13px;height:13px;flex:none}
.vwave{flex:1;display:flex;align-items:center;gap:3px;height:16px}
.row.me .vwave{justify-content:flex-end}
.vwave i{width:3px;border-radius:2px;background:currentColor;opacity:.75}
.vwave i:nth-child(1){height:6px}.vwave i:nth-child(2){height:12px}.vwave i:nth-child(3){height:16px}.vwave i:nth-child(4){height:10px}.vwave i:nth-child(5){height:7px}
.vbub.playing .vwave i{animation:vw .8s ease-in-out infinite}
.vbub.playing .vwave i:nth-child(2){animation-delay:.12s}
.vbub.playing .vwave i:nth-child(3){animation-delay:.24s}
.vbub.playing .vwave i:nth-child(4){animation-delay:.36s}
.vbub.playing .vwave i:nth-child(5){animation-delay:.48s}
@keyframes vw{50%{transform:scaleY(.35)}}
.vdur{font-family:var(--num);font-size:14px;flex:none}
.vtx{font-size:12.5px;color:var(--sub);margin-top:4px;max-width:240px;line-height:1.5;word-break:break-word}
.row.me .vtx{text-align:right;margin-left:auto}
.vtx.no{opacity:.75;text-decoration:underline dotted}
.vrec{position:absolute;inset:0;z-index:6;display:none;align-items:center;gap:8px;padding:0 8px 0 16px;border-radius:inherit;background:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
.vrec.on{display:flex}
.vr-dot{width:10px;height:10px;border-radius:50%;background:#E5484D;flex:none;animation:vrd 1s infinite}
@keyframes vrd{50%{opacity:.3}}
#vrT{font-family:var(--num);font-style:italic;font-weight:400;font-size:17px;flex:none;min-width:38px}
#vrTx{flex:1;min-width:0;font-size:12.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vrec .pill{padding:7px 14px;font-size:13px;flex:none}
#msgs .bubble,#msgs .cimg{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.rq-in{max-width:100%;margin-top:2px;padding:4px 9px;border-radius:10px;background:rgba(255,255,255,.42);color:var(--sub);font-size:12.5px;line-height:1.45;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
#rqBar{display:none;align-items:center;gap:8px;margin:0 12px;padding:6px 8px 6px 14px;border-radius:14px;background:rgba(255,255,255,.55);font-size:12.5px;color:var(--sub)}
#rqBar.show{display:flex}
#rqT{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rqX{width:24px;height:24px;border-radius:50%;background:rgba(127,127,127,.18);font-size:14px;line-height:24px;flex:none}
.rcpt.rt{display:block;margin-left:auto;color:#C0505F}
</style>`);

/* 麦克风按钮 + 录音条 + 引用条 */
const pb=$('#plusBtn');
pb.insertAdjacentHTML('afterend',`<button id="micBtn" aria-label="语音">${MIC}</button>`);
$('#micBtn').className=pb.className;
const bar=$('#sendBtn').parentElement;
if(getComputedStyle(bar).position==='static')bar.style.position='relative';
bar.insertAdjacentHTML('beforeend',`<div class="vrec" id="vrec"><i class="vr-dot"></i><b id="vrT">0:00</b><span id="vrTx">正在听…</span><button class="pill ghost" id="vrNo">取消</button><button class="pill" id="vrOk">发送</button></div>`);
$('#page-chat .inputbar').insertAdjacentHTML('beforebegin','<div id="rqBar"><span id="rqT"></span><button id="rqX" aria-label="取消回复">×</button></div>');

/* ---------- 回复某一条 ---------- */
function setQuote(m){quoting={t:m.t,role:m.role,text:qt(m).slice(0,80)};
  $('#rqT').textContent=`回复 ${m.role==='user'?'我':S.hisName}：${quoting.text}`;$('#rqBar').classList.add('show');$('#chatInput').focus({preventScroll:true})}
function clearQ(){quoting=null;$('#rqBar').classList.remove('show')}
$('#rqX').addEventListener('pointerdown',e=>e.preventDefault());
$('#rqX').onclick=clearQ;

/* ---------- 显示 ---------- */
const messageList=$('#msgs');
let followLatest=true,readingAnchor=[],outgoingToReveal=null;
const identities=new WeakMap(),arrivals=new WeakSet(),imageAnchors=new WeakMap();
let sequence=0,visibleMessages=new Map();
const entrances=Motion.visualGroup();
const waiting=()=>Boolean(pendT||typing);
let observedTyping=null;
const typingObserver='IntersectionObserver' in window?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.target===observedTyping)
    entry.target.classList.toggle('typing-visible',entry.isIntersecting);
},{root:messageList,threshold:.01}):null;
function observeTyping(node){
  if(node===observedTyping)return;
  if(observedTyping){typingObserver?.unobserve(observedTyping);observedTyping.classList.remove('typing-visible')}
  observedTyping=node;
  if(node)typingObserver?.observe(node);
}
const chatPage=$('#page-chat');
const active=()=>chatPage.classList.contains('active')&&!document.hidden;
const nearLatest=()=>messageList.scrollHeight-messageList.clientHeight-messageList.scrollTop<48;
function pinLatest(){
  const bottom=messageList.scrollHeight-messageList.clientHeight;
  if(bottom-messageList.scrollTop>.5)messageList.scrollTop=bottom;
}
function messageKey(message){
  if(!identities.has(message))identities.set(message,'chat-'+(++sequence));
  return identities.get(message);
}
function appendMessage(message){DATA.chat.push(message);arrivals.add(message)}
function captureAnchor(){
  const box=messageList,edge=box.getBoundingClientRect().top,children=box.children;
  let lo=0,hi=children.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(children[mid].getBoundingClientRect().bottom<=edge)lo=mid+1;else hi=mid;
  }
  const candidates=[];
  for(let i=lo;i<children.length&&candidates.length<2;i++){
    const row=children[i],key=row.dataset.chatKey;
    if(key)candidates.push({key,offset:row.getBoundingClientRect().top-edge});
  }
  for(let i=lo-1;i>=0;i--){
    const row=children[i],key=row.dataset.chatKey;
    if(key){candidates.push({key,offset:row.getBoundingClientRect().top-edge});break}
  }
  return candidates;
}
function restoreAnchor(anchor){
  const box=messageList,rows=listRows.get(box);
  for(const {key,offset} of anchor){
    const row=rows?.get(key)?.node;if(!row)continue;
    const delta=row.getBoundingClientRect().top-box.getBoundingClientRect().top-offset;
    if(Math.abs(delta)>.5)box.scrollTop+=delta;
    return;
  }
}
const anchorFrame=Motion.visualFrame(()=>{
  if(!followLatest)readingAnchor=captureAnchor();
  return false;
},active);
messageList.addEventListener('scroll',()=>{
  if(!active())return;
  followLatest=nearLatest();
  if(!followLatest)anchorFrame.wake();else readingAnchor=[];
},{passive:true});
function playArrival(node,role){
  const duration=role==='user'?Motion.timings.messageSend:Motion.timings.messageReceive;
  entrances.play(node,[{opacity:.42,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
    {duration,easing:'cubic-bezier(.2,.7,.3,1)'});
}
function needRetry(){const L=DATA.chat.at(-1);
  return !busy&&!typing&&!pendT&&!!L&&L.role==='user'&&!L.call&&!L.missed&&(failed||L.status==='read')}
function handoffTyping(key,html){
  const cached=listRows.get(messageList),waitingRow=cached?.get('typing');
  if(!waitingRow)return null;
  const template=document.createElement('template');template.innerHTML=html;
  const finalRow=template.content.firstElementChild;
  const row=waitingRow.node,bubble=row.querySelector('.typing'),finalBubble=finalRow.querySelector('.bubble');
  if(!bubble||!finalBubble)return null;
  observeTyping(null);
  row.className=finalRow.className;
  row.dataset.chatKey=key;
  row.firstElementChild.replaceWith(finalRow.firstElementChild);
  const text=document.createElement('span');
  text.textContent=finalBubble.textContent;
  bubble.className=finalBubble.className;
  bubble.removeAttribute('role');
  bubble.replaceChildren(text);
  const quote=finalRow.querySelector('.rq-in');
  if(quote)bubble.after(quote);
  cached.delete('typing');cached.set(key,{node:row,html});
  return text;
}
function render(firstReply,forceHydration=false){
  const box=messageList,C=DATA.chat,visible=active();
  const added=[],nextMessages=new Map(),showTyping=waiting();
  if(!C.length&&!showTyping){
    observeTyping(null);
    updateRows(box,[["empty",`<div class="empty">和${esc(S.hisName)}说点什么吧</div>`]]);
    visibleMessages=nextMessages;readingAnchor=[];entrances.prune();pruneSwipe();menuFrame.wake();return;
  }
  let lastUser=-1;for(let i=C.length-1;i>=0;i--)if(C[i].role==='user'){lastUser=i;break}
  const rt=needRetry();
  const rows=[];
  for(let i=Math.max(0,C.length-300);i<C.length;i++){
    const m=C[i],p=C[i-1],n=C[i+1],me=m.role==='user';
    const newTime=!p||m.t-p.t>3e5;
    const key=messageKey(m);nextMessages.set(key,{message:m,index:i});
    if(arrivals.delete(m)&&visible)added.push([key,m.role]);
    if(newTime)rows.push(["time-"+key,`<div class="tstamp">${fmtDate(m.t)}</div>`]);
    const start=newTime||p.role!==m.role;
    let end=!n||n.role!==m.role||n.t-m.t>3e5;
    if(!n&&showTyping&&!me)end=false;
    const imgs=(m.images||[]).map(id=>IMG.tag(id,'class="cimg"')).join('');
    let bub='';
    if(m.voice){const v=m.voice;
      bub=`<div class="bubble vbub${end?' tail':''}${v.id===playId?' playing':''}" data-vid="${v.id}" style="width:${Math.min(220,76+v.dur*4)}px">${PLAY}<span class="vwave"><i></i><i></i><i></i><i></i><i></i></span><span class="vdur">${v.dur}″</span></div>
        <div class="vtx${v.tx?'':' no'}">${v.tx?esc(v.tx):'没听清 · 点这里补上文字'}</div>`}
    else if(m.text)bub=`<div class="bubble${end?' tail':''}">${esc(m.text)}</div>`;
    const q=m.reply?`<div class="rq-in" data-qt="${m.reply.t}">${m.reply.role==='user'?'我':esc(S.hisName)}：${esc(m.reply.text)}</div>`:'';
    const side=me?'':(end?avatarHTML('him'):'<div class="avsp"></div>');
    rows.push([key,`<div class="row ${me?'me':'him'}${start?' gs':''}" data-chat-key="${key}">${side}<div class="stack">${imgs}${bub}${q}</div></div>`]);
    if(i===lastUser)rows.push(["receipt",rt&&i===C.length-1?'<button class="rcpt rt" id="rtBtn">没回成 · 点一下重试</button>'
      :`<div class="rcpt">${m.status==='sent'?'已送达':'已读'+(m.readAt?' '+fmtTime(m.readAt):'')}</div>`]);
  }
  if(showTyping){const l=C.at(-1);rows.push(['typing',`<div class="row him${l&&l.role==='model'?'':' gs'}">${avatarHTML('him')}<div class="stack"><div class="bubble tail typing" role="status"><span class="typing-label">正在输入</span><i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i></div></div></div>`])}
  const cached=listRows.get(box);
  let cursor=box.firstElementChild;
  const unchanged=cached?.size===rows.length&&rows.every(([key,html])=>{
    const row=cached.get(key),same=row?.node===cursor&&row.html===html;
    if(same)cursor=cursor.nextElementSibling;
    return same;
  })&&!cursor;
  const revealSent=visible&&outgoingToReveal&&nextMessages.has(messageKey(outgoingToReveal));
  if(visible)outgoingToReveal=null;
  const follow=revealSent||(visible&&(!unchanged||added.length)?nearLatest():followLatest);
  const anchor=visible&&!follow&&!unchanged?captureAnchor():[];
  const firstKey=firstReply&&messageKey(firstReply),firstRow=firstKey&&rows.find(([key])=>key===firstKey);
  const text=firstRow&&handoffTyping(...firstRow);
  if(!unchanged)updateRows(box,rows);
  observeTyping(visible&&showTyping?listRows.get(box).get('typing')?.node.querySelector('.typing')??null:null);
  const nodes=listRows.get(box);
  // Retain data-i for existing auxiliary modules without using it as row identity.
  for(const [key,{index}] of nextMessages){
    const node=nodes.get(key).node,position=String(index);
    if(node.dataset.i!==position)node.dataset.i=position;
  }
  visibleMessages=nextMessages;
  entrances.prune();
  pruneSwipe();
  if(visible&&(!unchanged||revealSent)){
    followLatest=follow;
    if(follow){pinLatest();readingAnchor=[]}
    else {restoreAnchor(anchor);readingAnchor=anchor}
  }
  menuFrame.wake();
  // Hydration still runs on explicit refresh, including older rows whose media was unavailable.
  if(!unchanged||forceHydration){
    const imageAnchor=visible&&!follow?{top:box.scrollTop,anchor:readingAnchor}:null;
    IMG.hydrate(box,imageAnchor?image=>imageAnchors.set(image,imageAnchor):undefined);
  }
  for(const [key,role] of follow?added:[]){
    if(key===firstKey&&text)entrances.play(text,[{opacity:.35},{opacity:1}],{duration:Motion.timings.messageReceive,easing:'ease-out'});
    else playArrival(nodes.get(key)?.node.querySelector('.stack'),role);
  }
}
messageList.addEventListener('load',event=>{
  if(event.target.tagName!=='IMG'||!active())return;
  menuFrame.wake();
  const pending=imageAnchors.get(event.target);
  imageAnchors.delete(event.target);
  if(followLatest)pinLatest();
  else {
    // A scroll callback can observe the decoded size before the load event.
    if(pending&&Math.abs(pending.top-messageList.scrollTop)<.5)readingAnchor=pending.anchor;
    restoreAnchor(readingAnchor);
  }
},true);
function ctxMsgs(){const list=contextRows(),n=list.length;
  return list.map((m,k)=>{let t=m.text||(m.images?.length?'（发了照片）':'');
    if(m.reply)t=(m.role==='user'?`（回复${m.reply.role==='user'?'自己':'你'}说的「${m.reply.text.slice(0,40)}」）`:`[回复:${m.reply.text.slice(0,12)}] `)+t;
    return {role:m.role,text:t,images:(m.images?.length&&(S.contextMode==='full'||k>=n-6))?m.images:undefined}})}

/* ---------- 发送：等她发完几条再一起回 ---------- */
function schedule(ms=3500){if(busy){again=true;return}clearTimeout(pendT);if(!pendAt)pendAt=Date.now();pendT=setTimeout(fire,ms)}
function fire(){pendT=null;
  if($('#chatInput').value.trim()&&Date.now()-pendAt<20000){pendT=setTimeout(fire,2500);return}
  pendAt=0;reply()}
function queueOutgoing(message,afterAppend){
  const quote=quoting;
  if(quote)message.reply=quote;
  try{appendMessage(message)}catch{
    toast('发送未加入聊天记录，请重试');
    return;
  }
  outgoingToReveal=message;
  if(quote)clearQ();
  afterAppend?.();
  failed=false;
  schedule();
  render();
  save().catch(()=>toast('聊天记录保存失败'));
}
function send(){
  const ta=$('#chatInput'),text=ta.value.trim();
  if(!text)return;
  queueOutgoing({role:'user',text,t:Date.now(),status:'sent'},()=>{ta.value='';autoGrow(ta)});
}

/* 他的一行里有 [回复:…] 就挂上引用 */
function parseQ(s){const m=s.match(QRE);if(!m)return {text:s.trim()};
  const k=m[1].replace(/^["“「『]|["”」』]$/g,'').trim(),R=DATA.chat.slice(-40).reverse();
  const src=k&&(R.find(x=>x.role==='user'&&qt(x).includes(k))||R.find(x=>qt(x).includes(k)));
  return {text:s.slice(m[0].length).trim(),reply:src?{t:src.t,role:src.role,text:qt(src).slice(0,80)}:null}}
async function reply(){
  if(busy){again=true;return}
  busy=true;failed=false;again=false;clearTimeout(pendT);pendT=null;
  typing=true;if(!listRows.get(messageList)?.has('typing'))render();
  let timeout;
  try{
    await sleep(700);
    const now=Date.now();let ch=false;
    DATA.chat.forEach(m=>{if(m.role==='user'&&m.status==='sent'){m.status='read';m.readAt=now;ch=true}});
    if(ch)save();
    if(ch)render();
    const controller=new AbortController();
    const deadline=new Promise((_,reject)=>{
      timeout=setTimeout(()=>{
        const error=new Error('回复超时，请重试');
        controller.abort(error);reject(error);
      },120000);
    });
    const context={scene:"chat",hits:[],signal:controller.signal};
    const out=await Promise.race([contextReply(chatSystem(context)+QRULE,ctxMsgs(),context),deadline]);
    clearTimeout(timeout);
    const parts=(S.split?out.split(/\n+/):[out]).map(s=>s.trim()).filter(Boolean).map(parseQ).filter(p=>p.text);
    if(!parts.length)throw new Error('没有收到有效回复，请重试');
    for(let i=0;i<parts.length;i++){
      if(i)await sleep(Math.min(500+parts[i].text.length*45,2000));
      const m={role:'model',text:parts[i].text,t:Date.now()};if(parts[i].reply)m.reply=parts[i].reply;
      appendMessage(m);
      typing=false;
      render(i===0?m:undefined)}
    await save();
    if(parts.length)await window.recordMemoryHits?.(context.hits,out);
  }catch(e){failed=true;toast(e.message)}
  finally{clearTimeout(timeout);busy=false;typing=false;
    const L=DATA.chat.at(-1);
    if(!failed&&(again||(L&&L.role==='user'&&L.status==='sent')))schedule(1500);
    again=false;render()}}
async function reroll(){while(DATA.chat.length&&DATA.chat.at(-1).role==='model')DATA.chat.pop();await save();render();reply()}

/* ---------- 录音 ---------- */
let rec=null,stream=null,chunks=[],t0=0,tEnd=0,tick=null,asr=null,asrDone=null,tx='',cancel=false;
const MT=()=>window.MediaRecorder?(['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported?.(t))||''):'';
function showT(){const s=Math.floor((Date.now()-t0)/1000);$('#vrT').textContent=`${Math.floor(s/60)}:${pad(s%60)}`}
async function startRec(){
  if(rec)return;
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return toast('这台手机不支持录音');
  $('#chatInput').blur();stopV();
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){return toast('没有麦克风权限，去设置里打开')}
  chunks=[];tx='';cancel=false;const mt=MT();
  try{rec=new MediaRecorder(stream,mt?{mimeType:mt}:undefined)}catch(e){stream.getTracks().forEach(t=>t.stop());stream=null;return toast('录音失败：'+e.message)}
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  rec.onstop=finish;
  rec.start();t0=Date.now();
  $('#vrec').classList.add('on');$('#vrTx').textContent='正在听…';showT();
  tick=setInterval(()=>{showT();if(Date.now()-t0>=60000)stopRec(false)},250);
  startAsr()}
function startAsr(){asr=null;asrDone=null;if(S.voiceAsr===false)return;
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return;
  try{const a=new SR();a.lang='zh-CN';a.continuous=true;a.interimResults=true;
    a.onresult=e=>{let s='';for(let i=0;i<e.results.length;i++)s+=e.results[i][0].transcript;tx=s.trim();if(tx)$('#vrTx').textContent=tx};
    asrDone=new Promise(r=>{a.onend=r;a.onerror=r});
    a.start();asr=a}catch(e){asr=null;asrDone=null}}
function stopRec(isCancel){if(!rec)return;cancel=isCancel;tEnd=Date.now();clearInterval(tick);
  try{asr?.stop()}catch(e){}
  try{if(rec.state!=='inactive')rec.stop();else finish()}catch(e){finish()}}
async function finish(){
  const r=rec;if(!r)return;rec=null;
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  $('#vrec').classList.remove('on');
  if(asrDone)await Promise.race([asrDone,sleep(1200)]);
  if(cancel)return;
  const ms=(tEnd||Date.now())-t0;
  if(ms<800)return toast('说话时间太短');
  const blob=new Blob(chunks,{type:r.mimeType||chunks[0]?.type||'audio/mp4'});
  if(!blob.size)return toast('没录到声音，再试一次');
  const data=await new Promise(res=>{const f=new FileReader();f.onload=()=>res(f.result);f.readAsDataURL(blob)});
  const[id]=await IMG.putAll([data]);
  const dur=Math.max(1,Math.round(ms/1000)),t=tx.trim();
  queueOutgoing({role:'user',text:vlabel(dur,t),voice:{id,dur,tx:t},t:Date.now(),status:'sent'});}

/* ---------- 播放 ---------- */
function mark(){$$('#msgs .vbub').forEach(b=>b.classList.toggle('playing',b.dataset.vid===playId))}
function stopV(){if(au){try{au.pause()}catch(e){}au=null}playId=null;mark()}
async function playV(id){
  if(playId===id){stopV();return}
  stopV();const d=await IMG.get(id);if(!d)return toast('这条语音找不到了');
  au=new Audio(d);playId=id;mark();
  au.onended=stopV;au.play().catch(()=>{stopV();toast('播放不了这条语音')})}

$('#chatInput').addEventListener('input',e=>{
  const list=$('#msgs'),top=list.scrollTop,end=list.scrollHeight-list.clientHeight-top<48;
  autoGrow(e.target);list.scrollTop=end?list.scrollHeight:top;
  if(pendT){clearTimeout(pendT);pendT=setTimeout(fire,3500)}});

$('#sendBtn').addEventListener('pointerdown',e=>e.preventDefault());
const composer=$('#chatInput');
// Safari can end composition before delivering the Enter that confirmed the candidate.
const compositionGrace=50;
let composing=false,lastCompositionEnd=-Infinity,lastEnterKeydown=-Infinity;
composer.addEventListener('compositionstart',()=>{composing=true});
composer.addEventListener('compositionend',()=>{composing=false;lastCompositionEnd=performance.now()});
composer.addEventListener('blur',()=>{
  composing=false;lastCompositionEnd=-Infinity;lastEnterKeydown=-Infinity;
});
composer.addEventListener('keydown',event=>{
  if(event.key!=='Enter')return;
  lastEnterKeydown=performance.now();
  if(event.defaultPrevented||!S.enterSend||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||
     composing||event.isComposing||event.keyCode===229)return;
  event.preventDefault();
  if(!event.repeat&&lastEnterKeydown-lastCompositionEnd>=compositionGrace)send();
});
composer.addEventListener('keyup',event=>{
  if(event.key==='Enter')lastEnterKeydown=-Infinity;
});
// Some on-screen keyboards report a cancelable line break without a key event.
composer.addEventListener('beforeinput',event=>{
  if(!S.enterSend||!event.cancelable||event.defaultPrevented||
     (event.inputType!=='insertLineBreak'&&event.inputType!=='insertParagraph')||
     composing||event.isComposing)return;
  const now=performance.now();
  if(now-lastEnterKeydown<100)return; // The hardware key path owns this edit, including Shift+Enter.
  if(now-lastCompositionEnd<compositionGrace)return;
  event.preventDefault();
  send();
});
$('#sendBtn').onclick=()=>{if(!composing)send()};
$('#micBtn').addEventListener('pointerdown',e=>e.preventDefault());
$('#micBtn').onclick=startRec;
$('#vrNo').onclick=()=>stopRec(true);
$('#vrOk').onclick=()=>stopRec(false);
$('#plusBtn').onclick=async()=>{
  const imgs=await pickPhotos(4,1024,.8);if(!imgs.length)return;
  const ids=await IMG.putAll(imgs);
  queueOutgoing({role:'user',text:'',images:ids,t:Date.now(),status:'sent'});};

/* ---------- 消息快捷操作 ---------- */
const actionIcons={
  reply:'<path d="m10 5-6 6 6 6M4 11h10a6 6 0 0 1 6 6v2"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><path d="m4 17 4-4 3 3 5-6 4 5"/>',
  play:'<path d="m8 5 11 7-11 7z"/>',
  stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  edit:'<path d="m14 6 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15z"/>',
  transcript:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/>',
  retry:'<path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6"/>',
  delete:'<path d="M4 6h16m-14 0 1 14h10l1-14M9 6V3h6v3m-5 4v6m4-6v6"/>'
};
const chatSheet=$('#sheet'),menuMotion=Motion.visualGroup();
let chatMenu=null,exitingMenu=null,hold=null,claimedPress=null;
const menuFrame=Motion.visualFrame(()=>{placeMenu();return false},()=>Boolean(chatMenu));

function openChatImage(image){
  if(!image.isConnected||!image.hasAttribute('src'))return false;
  const row=image.closest('.row[data-chat-key]'),key=row?.dataset.chatKey;
  const index=Array.from(row?.querySelectorAll('.cimg')||[]).indexOf(image);
  const message=visibleMessages.get(key)?.message,media=message?.images?.[index];
  if(!media)return false;
  const source=()=>{
    const record=visibleMessages.get(key);
    if(record?.message!==message||record.message.images?.[index]!==media)return null;
    return listRows.get(messageList)?.get(key)?.node.querySelectorAll('.cimg')[index];
  };
  return ImageViewer.open({src:image.currentSrc||image.src,source,clip:()=>messageList});
}

function messageActions(m,el){
  const acts=[['reply','回复',()=>setQuote(m)]];
  if(el?.matches('.cimg')&&el.hasAttribute('src'))acts.push(['image','查看大图',()=>openChatImage(el)]);
  if(m.voice){
    const playing=playId===m.voice.id;
    acts.push([playing?'stop':'play',playing?'停止播放':'播放',()=>playV(m.voice.id)]);
  }
  const tx=m.voice?m.voice.tx:m.text;
  if(tx)acts.push(['copy','复制',async()=>{
    try{await navigator.clipboard.writeText(tx);toast('已复制')}catch{toast('复制失败')}
  }]);
  if(m.voice){
    acts.push(['edit',m.voice.tx?'改一改文字':'补上文字',async()=>{
      const v=prompt('这条语音说了什么？',m.voice.tx||'');if(v==null||!DATA.chat.includes(m))return;
      m.voice.tx=v.trim();m.text=vlabel(m.voice.dur,m.voice.tx);await save();render()
    }]);
    acts.push(['transcript',S.voiceAsr===false?'打开自动转文字':'关闭自动转文字',()=>{
      S.voiceAsr=S.voiceAsr===false;saveSettings();toast(S.voiceAsr?'自动转文字打开了':'自动转文字关掉了')
    }]);
  }
  const tail=DATA.chat.at(-1);
  if(m.role==='model'&&!busy&&DATA.chat.slice(DATA.chat.indexOf(m)).every(x=>x.role==='model')){
    acts.push(['retry','让他重新说',()=>{
      if(!busy&&DATA.chat.at(-1)===tail&&DATA.chat.slice(DATA.chat.indexOf(m)).every(x=>x.role==='model'))reroll()
    }]);
  }
  acts.push(['delete','删除这条',async()=>{
    if(!confirm('删除这条消息？'))return;
    const i=DATA.chat.indexOf(m);if(i<0)return;
    if(m.voice&&playId===m.voice.id)stopV();
    const x=DATA.chat.splice(i,1)[0];await save();await IMG.del(x.images);
    if(x.voice)await IMG.del([x.voice.id]);render()
  }]);
  return acts;
}

function menuTarget(state){
  const row=listRows.get(messageList)?.get(state.key)?.node;
  if(!row?.isConnected)return null;
  if(state.imageIndex!==-1)return row.querySelectorAll('.cimg')[state.imageIndex];
  return row.querySelector('.bubble')||row.querySelector('.stack');
}
function placeMenu(){
  const state=chatMenu;if(!state)return false;
  const {panel,shade,buttons}=state,target=menuTarget(state);
  if(!panel.isConnected||!target||!active()){closeMenu(true);return false}
  const view=window.visualViewport,r=target.getBoundingClientRect(),list=messageList.getBoundingClientRect();
  const viewport=chatSheet.getBoundingClientRect(),edge=getComputedStyle(chatSheet);
  const top=Math.max(list.top,view?.offsetTop??0),bottom=Math.min(list.bottom,(view?.offsetTop??0)+(view?.height??innerHeight));
  const left=Math.max(list.left,(view?.offsetLeft??0)+parseFloat(edge.paddingLeft));
  const right=Math.min(list.right,(view?.offsetLeft??0)+(view?.width??innerWidth)-parseFloat(edge.paddingRight));
  const gap=7,above=Math.max(0,r.top-top-gap),below=Math.max(0,bottom-r.bottom-gap);
  const width=Math.min(208,right-left-2*gap);
  const natural=buttons.offsetHeight+panel.offsetHeight-panel.clientHeight;
  const preferUp=!state.incoming;
  const preferred=preferUp?above:below,alternate=preferUp?below:above;
  const up=preferred>=natural||preferred>=alternate?preferUp:!preferUp;
  const space=Math.floor(up?above:below);
  state.up=up;
  if(r.bottom<=top||r.top>=bottom||space<44||width<100){closeMenu(true);return false}
  const aligned=state.incoming?r.left:r.right-width;
  const panelLeft=Math.min(right-gap-width,Math.max(left+gap,aligned));
  const cutLeft=Math.max(left,r.left),cutRight=Math.min(right,r.right);
  const cutTop=Math.max(top,r.top),cutBottom=Math.min(bottom,r.bottom);
  const radius=target.matches('.stack')?'12px':getComputedStyle(target).borderRadius;
  Object.assign(shade.style,{left:cutLeft-viewport.left+'px',top:cutTop-viewport.top+'px',
    width:Math.max(0,cutRight-cutLeft)+'px',height:cutBottom-cutTop+'px',borderRadius:radius});
  Object.assign(panel.style,{width:width+'px',maxHeight:space+'px',left:panelLeft-viewport.left+'px',
    top:(up?r.top-gap-Math.min(space,natural):r.bottom+gap)-viewport.top+'px'});
  return true;
}
function removeMenu(state){
  if(exitingMenu===state)exitingMenu=null;
  state.panel.remove();state.shade.remove();
}
function closeMenu(immediate=false){
  menuFrame.stop();
  messageList.removeEventListener('touchmove',preventClaimedScroll);
  const state=chatMenu;if(!state)return;
  chatMenu=null;
  const {panel,shade,buttons,incoming}=state;
  const layers=incoming?[panel,shade,buttons]:[panel];
  const current=immediate?[]:layers.map(node=>{
    const style=state.opening?.playState==='running'?getComputedStyle(node):null;
    return node===buttons?{transform:style?.transform??'none'}:{opacity:style?Number(style.opacity):1};
  });
  menuMotion.stop();
  if(panel.parentNode===chatSheet)chatSheet.classList.remove('show');
  shade.inert=panel.inert=true;
  if(!incoming)shade.remove();
  const options={duration:Motion.timings.chatMenuOut,easing:'ease-in',fill:'forwards'};
  const animations=!immediate&&layers.map((node,index)=>menuMotion.play(node,[current[index],
    node===buttons?{transform:menuOffset(state)}:{opacity:0}],options));
  const animation=animations?.[0];
  if(!animation){removeMenu(state);return}
  exitingMenu=state;
  animation.finished.then(()=>{if(exitingMenu===state)removeMenu(state)},()=>{});
}
function stopMenu(){
  closeMenu(true);
  menuMotion.stop();
  if(exitingMenu)removeMenu(exitingMenu);
}
function menuOffset(state){return 'translateY('+(state.up?4:-4)+'px)'}
function openMenu(target){
  if(chatMenu&&!chatMenu.panel.isConnected)closeMenu(true);
  const row=target.closest('.row[data-chat-key]');
  const key=row?.dataset.chatKey,m=visibleMessages.get(key)?.message;
  if(!active()||!m||!DATA.chat.includes(m)||(chatSheet.classList.contains('show')&&!chatMenu))return false;
  stopMenu();
  const shade=document.createElement('button'),panel=document.createElement('div'),buttons=document.createElement('div');
  shade.className='chat-dismiss';shade.type='button';shade.tabIndex=-1;shade.setAttribute('aria-label','关闭消息菜单');
  shade.onclick=()=>closeMenu();
  panel.className='sh-group chat-actions';panel.setAttribute('role','group');panel.setAttribute('aria-label','消息快捷操作');
  panel.append(buttons);
  const imageIndex=Array.from(row.querySelectorAll('.cimg')).indexOf(target);
  const incoming=row.classList.contains('him');
  const state={key,imageIndex,shade,panel,buttons,incoming};
  if(incoming){panel.classList.add('chat-actions-incoming');shade.classList.add('chat-dismiss-incoming')}
  for(const [icon,label,action] of messageActions(m,target)){
    const button=document.createElement('button');
    button.type='button';if(icon==='delete')button.className='danger';
    const svg='<svg viewBox="0 0 24 24" aria-hidden="true">'+actionIcons[icon]+'</svg>';
    button.innerHTML=incoming?svg+esc(label):esc(label)+svg;
    button.onclick=()=>{
      if(chatMenu!==state)return;
      const current=visibleMessages.get(key)?.message;
      closeMenu();
      if(current===m&&DATA.chat.includes(current))action();
    };
    buttons.append(button);
  }
  chatSheet.onclick=e=>{if(e.target===chatSheet)closeMenu()};
  OverlayUI.interruptSheet();
  chatSheet.replaceChildren(shade,panel);
  chatMenu=state;
  chatSheet.classList.add('show');
  if(!placeMenu())return false;
  const options={duration:Motion.timings.chatMenuIn,easing:'cubic-bezier(.2,.7,.3,1)'};
  state.opening=menuMotion.play(panel,[{opacity:0},{opacity:1}],options);
  if(incoming){
    menuMotion.play(shade,[{opacity:0},{opacity:1}],options);
    menuMotion.play(buttons,[{transform:menuOffset(state)},{transform:'none'}],options);
  }
  return true;
}

/* ---------- 滑动引用 ---------- */
const swipeThreshold=56;
const swipeMotion=Motion.visualGroup();
const swipeArrow=document.createElement('span');
swipeArrow.className='chat-swipe-arrow';
swipeArrow.hidden=true;
swipeArrow.setAttribute('aria-hidden','true');
swipeArrow.innerHTML='<svg viewBox="0 0 24 24">'+actionIcons.reply+'</svg>';
document.body.append(swipeArrow);
let swipe=null,swipeExit=null;
const swipeFrame=Motion.visualFrame(()=>{
  if(swipe?.arrow)paintSwipe(swipe);
  return false;
},()=>Boolean(swipe?.arrow));
function paintSwipe(state){
  const travel=Math.min(68,Math.min(state.distance,swipeThreshold)*.84+Math.max(0,state.distance-swipeThreshold)*.32);
  state.stack.style.translate=-travel+'px';
  state.arrow.style.translate=-travel+'px -50%';
  state.arrow.style.opacity=Math.min(1,travel/43);
  state.arrow.style.scale=Motion.reduced.matches?'1':state.distance>=swipeThreshold?'1.06':'.88';
}
function removeSwipe(state){
  state.stack.style.removeProperty('translate');
  state.arrow.hidden=true;
  if(swipeExit===state)swipeExit=null;
}
function settleSwipe(commit,immediate=false){
  swipeFrame.stop();
  const state=swipe;swipe=null;
  if(!state?.arrow)return;
  const {id,stack,arrow,row,key}=state;
  if(stack.hasPointerCapture(id))stack.releasePointerCapture(id);
  const record=visibleMessages.get(key);
  if(commit&&row.isConnected&&record?.message===state.message&&DATA.chat.includes(record.message))setQuote(record.message);
  if(!immediate&&stack.isConnected){
    const options={duration:Motion.timings.swipeReturn,easing:'cubic-bezier(.2,.8,.25,1)'};
    const animation=swipeMotion.play(stack,[{translate:stack.style.translate||'0px'},{translate:'0px'}],options);
    if(animation){
      swipeExit=state;
      swipeMotion.play(arrow,[{opacity:Number(arrow.style.opacity),translate:arrow.style.translate},{opacity:0,translate:'0px -50%'}],options);
      animation.finished.then(()=>{if(swipeExit===state)removeSwipe(state)},()=>{});
      return;
    }
  }
  removeSwipe(state);
}
function stopSwipe(){
  settleSwipe(false,true);
  swipeMotion.stop();
  if(swipeExit)removeSwipe(swipeExit);
}
function pruneSwipe(){
  if((swipe&&!swipe.stack.isConnected)||(swipeExit&&!swipeExit.stack.isConnected))stopSwipe();
}
function moveSwipe(e){
  const state=swipe;
  if(state?.id!==e.pointerId)return;
  const distance=state.x-e.clientX,vertical=Math.abs(e.clientY-state.y);
  if(!state.arrow){
    if(Math.hypot(distance,vertical)<=9)return;
    if(distance<=vertical*1.25){swipe=null;return}
    cancelHold();
    claimedPress=state;
    const rect=state.stack.getBoundingClientRect();
    swipeArrow.style.left=rect.right+9+'px';
    swipeArrow.style.top=(rect.top+rect.bottom)/2+'px';
    swipeArrow.style.opacity=0;
    swipeArrow.hidden=false;state.arrow=swipeArrow;
    state.stack.setPointerCapture(e.pointerId);
  }
  state.distance=Math.max(0,distance);
  if(state.distance>=swipeThreshold&&!state.signaled){
    state.signaled=true;
    Motion.haptic('selection');
  }
  swipeFrame.wake();
}

function cancelHold(){
  clearTimeout(hold?.timer);
  hold=null;
}
messageList.addEventListener('pointerdown',e=>{
  cancelHold();
  const target=e.target.closest('.bubble,.cimg');
  if(!e.isPrimary||e.button!==0||!target?.closest('.row[data-chat-key]'))return;
  const press={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',target};
  const row=target.closest('.row[data-chat-key]'),stack=target.closest('.stack');
  if(press.touch&&!chatMenu&&stack&&row.classList.contains('him')&&press.x>=30&&press.x<=innerWidth-30){
    if(swipeExit)stopSwipe();
    const key=row.dataset.chatKey,message=visibleMessages.get(key)?.message;
    if(message)swipe={...press,row,stack,key,message,distance:0};
  }
  press.timer=setTimeout(()=>{
    if(hold!==press)return;
    hold=null;
    settleSwipe(false,true);
    if(target.isConnected&&openMenu(target)){
      claimedPress=press;
      if(press.touch){
        messageList.addEventListener('touchmove',preventClaimedScroll,{passive:false});
        Motion.haptic('light');
      }
    }
  },480);
  hold=press;
},{passive:true});
window.addEventListener('pointermove',e=>{
  if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)cancelHold();
  moveSwipe(e);
},{passive:true});
window.addEventListener('pointerup',e=>{
  const tap=hold?.id===e.pointerId?hold:null;
  if(tap)cancelHold();
  if(swipe?.id===e.pointerId){
    if(swipe.arrow){
      moveSwipe(e);
      paintSwipe(swipe);
    }
    settleSwipe(Boolean(swipe?.arrow&&swipe.distance>=swipeThreshold));
  }
  if(tap?.touch&&tap.target.matches('.cimg')&&
    Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=9&&openChatImage(tap.target)){
      tap.imageOpened=true;claimedPress=tap;
  }
  if(claimedPress?.id===e.pointerId)messageList.removeEventListener('touchmove',preventClaimedScroll);
},{passive:true});
window.addEventListener('pointercancel',e=>{
  if(hold?.id===e.pointerId)cancelHold();
  if(swipe?.id===e.pointerId)settleSwipe(false,true);
  if(claimedPress?.id===e.pointerId)closeMenu(true);
},{passive:true});
document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary){
    cancelHold();stopSwipe();
    if(claimedPress)closeMenu(true);
    return;
  }
  if(claimedPress)messageList.removeEventListener('touchmove',preventClaimedScroll);
  claimedPress=null;
},{capture:true,passive:true});
document.addEventListener('click',e=>{
  if(!claimedPress||(!e.detail&&e.target!==chatSheet&&!messageList.contains(e.target)))return;
  claimedPress=null;e.preventDefault();e.stopImmediatePropagation();
},true);
// Safari can still promote movement on the original touch target into native scrolling.
function preventClaimedScroll(e){
  if(e.touches.length===1&&e.cancelable)e.preventDefault();
}
messageList.addEventListener('contextmenu',e=>{
  const target=e.target.closest('.bubble,.cimg');
  if(!target?.closest('.row[data-chat-key]'))return;
  e.preventDefault();
  if(e.pointerType==='mouse'||e.button===2)openMenu(target);
});
messageList.addEventListener('scroll',()=>{cancelHold();settleSwipe(false,true);menuFrame.wake()},{passive:true});
function chatViewportChanged(){
  settleSwipe(false,true);
  menuFrame.wake();
}
window.visualViewport?.addEventListener('resize',chatViewportChanged);
window.visualViewport?.addEventListener('scroll',chatViewportChanged);
window.addEventListener('resize',menuFrame.wake);
chatSheet.addEventListener('pointerdown',e=>{
  if(chatMenu?.panel.isConnected&&document.activeElement===$('#chatInput'))e.preventDefault();
});
messageList.addEventListener('touchend',e=>{
  if(claimedPress?.imageOpened&&e.target===claimedPress.target&&e.cancelable)e.preventDefault();
},{passive:false});
messageList.addEventListener('mousedown',e=>{
  if(e.target.closest('.cimg')&&document.activeElement===$('#chatInput'))e.preventDefault();
});
messageList.onclick=e=>{
  const image=e.target.closest('.cimg');
  if(image&&openChatImage(image))return;
  if(e.target.closest('#rtBtn')){failed=false;reply();return}
  const q=e.target.closest('.rq-in');
  if(q){const i=DATA.chat.findIndex(x=>x.t===+q.dataset.qt),el=i>=0&&$(`#msgs .row[data-i="${i}"]`);
    if(!el)return toast('那条太早了，可以用右上角的时钟去找');
    el.scrollIntoView({block:'center',behavior:Motion.reduced.matches?'auto':'smooth'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1900);return}
  const vb=e.target.closest('.vbub');
  if(vb){playV(vb.dataset.vid);return}
  const stack=e.target.closest('.stack');
  if(stack)openMenu(e.target.closest('.cimg,.bubble')||stack);
};

function stopVisuals(){
  entrances.stop();anchorFrame.stop();cancelHold();claimedPress=null;stopMenu();stopSwipe();
}
Motion.reduced.addEventListener('change',stopVisuals);
messageList.addEventListener('pointercancel',()=>entrances.stop(),{passive:true});
window.addEventListener('pagehide',()=>{stopVisuals();observeTyping(null)});
window.addEventListener('pageshow',()=>{if(active())render()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopVisuals();observeTyping(null);stopV();if(rec)stopRec(true)}else if($('#page-chat').classList.contains('active'))render()});
HOOKS.ready.push(render);
HOOKS.refresh.push(()=>render(undefined,true));
HOOKS.page.push(n=>{if(n==='chat'){render()}else{stopVisuals();observeTyping(null);stopV();if(rec)stopRec(true)}});
})();
