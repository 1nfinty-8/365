// A texture of the laboratory wallpaper only; browsers do not expose the DOM compositor.
function wallpaperOptics(stage,wall,lens){
  const get=id=>document.getElementById(id),ctx=wall.getContext('2d',{willReadFrequently:true});
  const gpu=get('gpu'),optic=get('optic'),sample=get('sample'),scroll=get('scroll');
  let gl,program,tex,unavailable=false,img,source='',generation=0,dirty=true,uploaded=false,raf=0,settings={},detail=false;
  let sampleBox=[0,0,1,1];
  const uniforms={};
  function init(){
    gl=gpu.getContext('webgl',{antialias:false,alpha:false,powerPreference:'low-power'});
    if(!gl)return false;
    function compile(type,code){const shader=gl.createShader(type);gl.shaderSource(shader,code);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('shader');return shader}
    program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 p; varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`precision mediump float;varying vec2 uv;uniform sampler2D wallTex;uniform vec4 rect;uniform float bend;
      void main(){vec2 q=vec2(uv.x,1.-uv.y);vec2 n=q*2.-1.;float edge=smoothstep(.30,1.,length(n));vec2 def=n*edge*bend*.075;
      vec2 at=rect.xy+(q-def)*rect.zw;vec2 rgb=def*rect.zw*.065;
      gl_FragColor=vec4(texture2D(wallTex,at+rgb).r,texture2D(wallTex,at).g,texture2D(wallTex,at-rgb).b,1.);}`));
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('link');
    gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const pos=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    for(const key of ['rect','bend'])uniforms[key]=gl.getUniformLocation(program,key);
    return true;
  }
  function drawWall(){
    const w=wall.width=Math.min(1000,Math.round(stage.clientWidth)),h=wall.height=Math.round(w*stage.clientHeight/stage.clientWidth);
    if(!(w&&h))return;
    const offset=scroll.scrollTop/Math.max(1,scroll.scrollHeight-scroll.clientHeight);
    let imageRect;
    if(img){const k=Math.max(w/img.width,h/img.height)*1.28,iw=img.width*k,ih=img.height*k;
      imageRect=[(w-iw)/2,(h-ih)*(.12+.76*offset),iw,ih];ctx.drawImage(img,...imageRect)}
    else {const dark=settings.wall==='dark',g=ctx.createLinearGradient(0,-offset*h*.4,w,h);g.addColorStop(0,dark?'#111b29':'#f8f6ed');g.addColorStop(.55,dark?'#3e5360':'#c2d0cd');g.addColorStop(1,dark?'#161b23':'#e7d9c8');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
    for(const [y,key] of [[.22,'fg'],[.9,'navfg']]){
      const pixels=ctx.getImageData(Math.floor(w*.2),Math.min(h-1,Math.floor(h*y)),Math.max(1,Math.floor(w*.6)),1).data;
      let sum=0;for(let i=0;i<pixels.length;i+=4)sum+=pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;
      const light=sum/(pixels.length/4)>150;stage.style.setProperty('--'+key,light?'#182023':'#fff');
      stage.style.setProperty(key==='fg'?'--halo':'--navhalo',light?'#fffc':'#142028');
    }
    uploaded=false;
    if(settings.mode==='svg'&&!settings.eco&&!detail){
      const factor=stage.clientWidth/w;
      sampleBox=imageRect?imageRect.map(v=>v*factor):[0,0,stage.clientWidth,stage.clientHeight];
      const href=img?img.src:wall.toDataURL('image/jpeg',.85);
      if(sample.getAttribute('href')!==href)sample.setAttribute('href',href);
    }
  }
  function draw(){
    raf=0;if(!stage.clientWidth)return;
    if(dirty){dirty=false;drawWall()}
    const r=lens.getBoundingClientRect(),s=stage.getBoundingClientRect();
    let mode=(settings.eco||detail)?'css':settings.mode;
    if(mode==='gl'){try{if(unavailable||(!program&&!init())){unavailable=true;mode='css'}if(gl?.isContextLost())mode='css'}catch{unavailable=true;mode='css'}}
    gpu.hidden=mode!=='gl';optic.toggleAttribute('hidden',mode!=='svg');
    if(mode==='gl'){
      const d=Math.min(1.5,devicePixelRatio);const w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));if(gpu.width!==w)gpu.width=w;if(gpu.height!==h)gpu.height=h;gl.viewport(0,0,gpu.width,gpu.height);
      if(!uploaded){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wall);uploaded=true}
      gl.uniform4f(uniforms.rect,(r.left-s.left)/s.width,(r.top-s.top)/s.height,r.width/s.width,r.height/s.height);
      gl.uniform1f(uniforms.bend,settings.disp);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }else if(mode==='svg'){
      optic.setAttribute('viewBox','0 0 '+r.width+' '+r.height);optic.setAttribute('preserveAspectRatio','none');
      for(const [k,v] of Object.entries({x:s.left-r.left+sampleBox[0],y:s.top-r.top+sampleBox[1],width:sampleBox[2],height:sampleBox[3]}))sample.setAttribute(k,v);
      optic.querySelector('feDisplacementMap').setAttribute('scale',settings.disp*22);
    }
    get('modeState').textContent={css:'CSS 分层 · 边缘光学模拟',svg:'SVG 位移 · 壁纸采样',gl:'WebGL · 局部纹理折射'}[mode]+(settings.eco?' · 节能':'');
  }
  function request(redraw=false){dirty||=redraw;if(!raf)raf=requestAnimationFrame(draw)}
  function setImage(url){if(url===source)return;source=url;const id=++generation;img=null;request(true);if(!url)return;
    const next=new Image();next.onload=()=>{if(id===generation){img=next;request(true)}};next.src=url}
  scroll.addEventListener('scroll',()=>request(true),{passive:true});
  new ResizeObserver(()=>request(true)).observe(stage);
  gpu.addEventListener('webglcontextlost',e=>{e.preventDefault();request()});
  gpu.addEventListener('webglcontextrestored',()=>{program=null;unavailable=false;uploaded=false;request(true)});
  return {request,update(state,url){settings=state;setImage(url);request(true)},page(value){detail=value;request(true)}};
}
