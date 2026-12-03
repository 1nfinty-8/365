// Shared WebGL 1 pipeline for wallpaper sampling; one context per preview scene.
function wallpaperPipeline(gl,fragment){
  const program=gl.createProgram(),shaders=[];
  let buffer,texture;
  function dispose(){
    gl.deleteBuffer(buffer);gl.deleteTexture(texture);
    shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program);
  }
  try{
    for(const [type,source] of [[gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}'],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);shaders.push(shader);
      gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Shader 编译失败');
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Shader 链接失败');
    gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const pos=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
    return {program,texture,buffer,pos,dispose};
  }catch(e){dispose();throw e}
}

const opticalFragment=`precision highp float;
varying vec2 uv;
uniform sampler2D wall;
uniform vec2 size,origin,scene;
uniform float radius,bend,gloss,wave,phase,edgeWidth,tint,blur,opacity,fill,thickness,angle,dispersion,shade;
float roundBox(vec2 p,vec2 halfSize,float r){
  vec2 q=abs(p)-halfSize+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
vec2 radialBoundary(vec2 p,vec2 halfSize){
  vec2 n=p/halfSize;
  return n*(.28+.72*min(1.,dot(n,n)));
}
vec2 interiorWave(vec2 p){
  return vec2(sin(p.y*.045+phase)+.4*cos(p.x*.026-phase),sin(p.x*.031-phase)*cos(p.y*.024+phase));
}
float edgeGlint(float dist,vec2 normal){
  float band=exp(-pow(abs((dist+.35)/edgeWidth),2.));
  float direction=dot(normal,vec2(cos(angle),sin(angle)));
  return band*(.68*pow(max(direction,0.),2.)+.46*pow(max(-direction,0.),2.));
}
void main(){
  vec2 local=vec2(uv.x,1.-uv.y)*size,p=local-size*.5;
  float d=roundBox(p,size*.5,radius);
  float alpha=1.-smoothstep(-.8,.35,d);
  if(alpha<.002)discard;
  vec2 ray=radialBoundary(p,size*.5)*bend+interiorWave(p)*wave;
  vec2 at=(origin+local-ray)/scene;
  vec3 color=texture2D(wall,at).rgb;
  vec2 normal=normalize((max(abs(p)-size*.5+radius,vec2(.001))*sign(p))+vec2(.00001));
  vec2 split=normal*dispersion*exp(-abs(d)/3.)/scene;
  color.r=texture2D(wall,at+split).r;color.b=texture2D(wall,at-split).b;
  if(blur>.01){
    vec2 off=vec2(blur)/scene;
    color=.5*color+.125*(texture2D(wall,at+vec2(off.x,0.)).rgb+texture2D(wall,at-vec2(off.x,0.)).rgb
        +texture2D(wall,at+vec2(0.,off.y)).rgb+texture2D(wall,at-vec2(0.,off.y)).rgb);
  }
  color=mix(color,vec3(.58,.65,.73),tint);
  vec2 lamp=vec2(cos(angle),sin(angle));
  float position=dot(p/max(size*.5,vec2(1.)),lamp);
  float glossEnvelope=.38+.62*pow(min(1.,abs(position)*.76),1.6);
  float glint=edgeGlint(d,normal)*glossEnvelope;
  float rim=exp(-abs(d+thickness)/max(.35,thickness));
  color*=1.-rim*shade*(.42+.28*normal.y);
  color=mix(color,vec3(1.),clamp(glint*gloss,0.,.76));
  float opticalAlpha=alpha*opacity;
  float fillAlpha=alpha*fill*(1.-opticalAlpha);
  gl_FragColor=vec4(color*opticalAlpha+vec3(.58,.65,.73)*fillAlpha,opticalAlpha+fillAlpha);
}`;

// The scene owns the visible wallpaper and texture. Every surface uses its screen-space rect.
function createOptics(target,{wall,surfaces,active,onMode,fragment=opticalFragment,extension,scrollAffectsSurfaces,needsFrame,fixedRect,beforeFrame,batchActive,shareProjections}){
  let gl,pipeline,batch,u={},dirty=true,disposed=false,raf=0,visible=true,wanted=true;
  let until=0,lastMode='',failure='',projectionCache=null;
  const cleanups=[];
  function listen(obj,event,fn,opts){obj?.addEventListener(event,fn,opts);cleanups.push(()=>obj?.removeEventListener(event,fn,opts))}
  function mode(value){
    target.hidden=value!=='WebGL';
    if(value!==lastMode){lastMode=value;onMode(value)}
  }
  function init(){
    gl=target.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'low-power'});
    if(!gl)throw Error('WebGL 不可用');
    pipeline=wallpaperPipeline(gl,fragment);
    if(batchActive&&fragment===opticalFragment&&!extension){
      try{batch=createOpticsBatch(gl,fragment)}catch{batch=null}
    }
    for(const key of ['size','origin','scene','radius','bend','gloss','wave','phase','edgeWidth','tint','blur','opacity','fill','thickness','angle','dispersion','shade'])u[key]=gl.getUniformLocation(pipeline.program,key);
    extension?.init(gl,pipeline.program);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  }
  function releaseProjectionCache(){
    if(projectionCache){projectionCache.width=projectionCache.height=0;projectionCache=null}
  }
  function copyProjection(copy,source=target){
    const {projection,x,y,width,height}=copy;
    const context=projection.getContext('2d');
    context.clearRect(0,0,width,height);
    if(width&&height)context.drawImage(source,x,y,width,height,0,0,width,height);
  }
  function captureProjections(copies,w,h){
    const x=Math.max(0,Math.min(...copies.map(c=>c.x))),y=Math.max(0,Math.min(...copies.map(c=>c.y)));
    const width=Math.min(w,Math.max(...copies.map(c=>c.x+c.width)))-x;
    const height=Math.min(h,Math.max(...copies.map(c=>c.y+c.height)))-y;
    if(width<=0||height<=0)return;
    projectionCache??=document.createElement('canvas');
    if(projectionCache.width!==w)projectionCache.width=w;
    if(projectionCache.height!==h)projectionCache.height=h;
    const ctx=projectionCache.getContext('2d');
    if(!ctx){for(const copy of copies)copyProjection(copy);return}
    ctx.clearRect(x,y,width,height);
    ctx.drawImage(target,x,y,width,height,x,y,width,height);
    for(const copy of copies)copyProjection(copy,projectionCache);
  }
  function frame(now=performance.now()){
    raf=0;if(disposed||document.hidden||!visible||!active()){target.hidden=true;return}
    beforeFrame?.(now);
    const share=shareProjections?.();
    if(!share)releaseProjectionCache();
    const source=wall.source;
    if(dirty)wall.paint();
    if(!wanted||failure){dirty=false;mode(failure&&wanted?'CSS · '+failure:'CSS');if(needsFrame?.())request();return}
    try{
      if(!pipeline)init();
      if(gl.isContextLost()){mode('CSS · 上下文丢失');if(needsFrame?.())request();return}
      mode('WebGL');target.hidden=false;
      const screen=fixedRect?.(target)||target.getBoundingClientRect(),bg=fixedRect?.(source)||source.getBoundingClientRect();
      const ratio=Math.min(2,devicePixelRatio),w=Math.round(screen.width*ratio),h=Math.round(screen.height*ratio);
      if(!w||!h)return;
      if(target.width!==w||target.height!==h){target.width=w;target.height=h}
      if(dirty){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);dirty=false}
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.scene,bg.width,bg.height);
      const entries=surfaces();
      let start=0;
      if(batch&&batchActive()){
        const projection=entries.findIndex(item=>item.projection);
        start=projection<0?entries.length:projection;
        batch.draw(entries.slice(0,start),screen,bg,ratio,w,h,pipeline);
      }
      const drawEntries=entries.slice(start),projected=drawEntries.filter(item=>item.projection);
      // A shared copy is equivalent only when no later surface can overwrite an earlier projection.
      const disjoint=share&&projected.length>1&&drawEntries.length===projected.length&&
        projected.every(({rect:a},i)=>projected.slice(i+1).every(({rect:b})=>
          a.left+a.width<=b.left||b.left+b.width<=a.left||a.bottom<=b.top||b.bottom<=a.top));
      const copies=[];
      let lastMaterial=null,lastGain;
      for(const {node,rect:geometry,gain,material,projection,sampleOrigin,opticalStudy,clipRight} of drawEntries){
        const rect=geometry||node.getBoundingClientRect();if(!rect.width||!rect.height)continue;
        const x=rect.left-screen.left,y=screen.bottom-rect.bottom;
        const clipWidth=clipRight===undefined?w:Math.min(w,Math.max(0,Math.round((clipRight-screen.left)*ratio)));
        if(x>=screen.width||x+rect.width<=0||(clipRight!==undefined&&(clipWidth<=x*ratio||!clipWidth)))continue;
        gl.viewport(Math.round(x*ratio),Math.round(y*ratio),Math.round(rect.width*ratio),Math.round(rect.height*ratio));
        gl.uniform2f(u.origin,sampleOrigin?.[0]??rect.left-bg.left,sampleOrigin?.[1]??rect.top-bg.top);
        gl.uniform2f(u.size,rect.width,rect.height);
        gl.uniform1f(u.radius,Math.min(rect.height/2,rect.width/2,material.radius));
        if(extension||material!==lastMaterial||gain!==lastGain){
          gl.uniform1f(u.bend,material.refract*.35*gain);
          gl.uniform1f(u.wave,material.wobble*.075*gain);
          gl.uniform1f(u.edgeWidth,material.width);gl.uniform1f(u.thickness,.16+material.edge*.034);
          gl.uniform1f(u.opacity,1-material.opacity*.01);gl.uniform1f(u.fill,(material.fill??0)*.01);gl.uniform1f(u.angle,material.angle*Math.PI/180);
          gl.uniform1f(u.dispersion,material.dispersion);gl.uniform1f(u.shade,material.shadow);
          gl.uniform1f(u.gloss,material.shine*.065*gain);
          gl.uniform1f(u.phase,material.phase??0);gl.uniform1f(u.tint,material.tint*.01);gl.uniform1f(u.blur,material.blur);
          lastMaterial=material;lastGain=gain;
        }
        extension?.apply(gl,opticalStudy);
        if(projection)gl.disable(gl.BLEND);
        const clipFrom=rect.clipBottom===undefined?0:Math.max(0,Math.round((screen.bottom-rect.clipBottom)*ratio));
        const clipTo=rect.clipTop===undefined?h:Math.min(h,Math.round((screen.bottom-rect.clipTop)*ratio));
        const clipped=clipWidth<w||clipFrom>0||clipTo<h;
        if(clipped){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,clipFrom,clipWidth,Math.max(0,clipTo-clipFrom))}
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
        if(clipped)gl.disable(gl.SCISSOR_TEST);
        if(projection)gl.enable(gl.BLEND);
        if(projection){
          const px=Math.round(rect.width*ratio),py=Math.round(rect.height*ratio);
          if(projection.width!==px)projection.width=px;if(projection.height!==py)projection.height=py;
          const copy={projection,x:Math.round(x*ratio),y:Math.round((rect.top-screen.top)*ratio),width:px,height:py};
          if(disjoint)copies.push(copy);else copyProjection(copy);
        }
      }
      if(copies.length>1)captureProjections(copies,w,h);
      else if(copies.length)copyProjection(copies[0]);
      if(now<until||needsFrame?.())request();
    }catch(e){failure=e.message||'初始化失败';mode('CSS · '+failure);if(needsFrame?.())request()}
  }
  function request(){if(!raf&&!disposed&&!document.hidden&&visible&&active())raf=requestAnimationFrame(frame)}
  function refresh(){dirty=true;request()}
  function animate(ms){until=performance.now()+ms;request()}
  const ro=new ResizeObserver(refresh);ro.observe(wall.source);ro.observe(target.parentElement);
  const io=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)refresh();else target.hidden=true});io.observe(wall.home);
  listen(window,'scroll',event=>{if(!scrollAffectsSurfaces||scrollAffectsSurfaces(event.target))request()},true);listen(window,'resize',refresh);
  // The CSS-sized source has its own ResizeObserver. Keyboard-only visual viewport
  // changes update geometry without repainting or uploading the unchanged wallpaper.
  listen(window.visualViewport,'resize',request);listen(window.visualViewport,'scroll',request);
  listen(document,'visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;releaseProjectionCache()}else refresh()});
  listen(target,'webglcontextlost',e=>{e.preventDefault();failure='上下文丢失';mode('CSS · '+failure)});
  listen(target,'webglcontextrestored',()=>{failure='';pipeline=batch=null;refresh()});
  return {frame,refresh,animate,setMode(useGL){wanted=useGL;refresh()},dispose(){
    disposed=true;cancelAnimationFrame(raf);ro.disconnect();io.disconnect();cleanups.forEach(fn=>fn());
    releaseProjectionCache();batch?.dispose();pipeline?.dispose();gl?.getExtension('WEBGL_lose_context')?.loseContext();target.hidden=true;
  }};
}
