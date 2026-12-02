// Group the moving scene's non-projection quads using the same optical fragment code.
function createOpticsBatch(gl,fragment){
  const components=[4,4,4,4,4,3],stride=23;
  const properties=['vec4','vec4','vec4','vec4','vec4','vec3'];
  const fields=['g0','g1','g2','g3','g4','g5'];
  const varying=fields.slice(1).map((name,i)=>'varying highp '+properties[i+1]+' '+name+';').join('\n');
  const vertex=`attribute vec4 a0;
${fields.slice(1).map((_,i)=>'attribute '+properties[i+1]+' a'+(i+1)+';').join('\n')}
varying vec2 uv;
${varying}
void main(){
  gl_Position=vec4(a0.xy,0.,1.);uv=a0.zw;
  ${fields.slice(1).map((name,i)=>name+'=a'+(i+1)+';').join('\n')}
}`;
  const shader=fragment.replace('uniform vec2 size,origin,scene;',varying+'\nuniform vec2 scene;\nvec2 size,origin,directionLamp;')
    .replace('uniform float radius,','float radius,')
    .replaceAll('vec2(cos(angle),sin(angle))','directionLamp')
    .replace('void main(){',`void main(){
  size=g1.xy;origin=g1.zw;
  radius=g2.x;bend=g2.y;gloss=g2.z;wave=g2.w;
  phase=g3.x;edgeWidth=g3.y;tint=g3.z;blur=g3.w;
  opacity=g4.x;fill=g4.y;thickness=g4.z;
  dispersion=g5.x;shade=g5.y;directionLamp=vec2(g4.w,g5.z);`);
  const program=gl.createProgram(),buffer=gl.createBuffer(),shaders=[];
  function dispose(){
    gl.deleteBuffer(buffer);gl.deleteProgram(program);
    for(const item of shaders)gl.deleteShader(item);
  }
  try{
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,shader]]){
      const item=gl.createShader(type);shaders.push(item);gl.shaderSource(item,source);gl.compileShader(item);
      if(!gl.getShaderParameter(item,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(item));
      gl.attachShader(program,item);
    }
    for(let i=0;i<components.length;i++)gl.bindAttribLocation(program,i,'a'+i);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  }catch(error){dispose();throw error}
  const scene=gl.getUniformLocation(program,'scene');
  let vertices=new Float32Array(0);
  const corners=[0,0,1,0,0,1,0,1,1,0,1,1];
  function draw(entries,screen,bg,ratio,w,h,regular){
    if(!entries.length)return;
    const capacity=entries.length*6*stride;
    if(vertices.length<capacity)vertices=new Float32Array(capacity);
    let count=0;
    for(const {rect,material:m,gain,clipRight} of entries){
      const x=Math.round((rect.left-screen.left)*ratio),y=Math.round((screen.bottom-rect.bottom)*ratio);
      const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);
      const left=Math.max(0,x),right=Math.min(w,x+width,clipRight===undefined?w:Math.round((clipRight-screen.left)*ratio));
      const bottom=Math.max(0,y),top=Math.min(h,y+height);
      if(right<=left||top<=bottom)continue;
      const angle=Math.fround(m.angle*Math.PI/180);
      const values=[rect.width,rect.height,rect.left-bg.left,rect.top-bg.top,
        Math.min(rect.height/2,rect.width/2,m.radius),m.refract*.35*gain,m.shine*.065*gain,m.wobble*.075*gain,
        m.phase??0,m.width,m.tint*.01,m.blur,1-m.opacity*.01,(m.fill??0)*.01,.16+m.edge*.034,Math.cos(angle),m.dispersion,m.shadow,Math.sin(angle)];
      for(let i=0;i<corners.length;i+=2){
        const px=corners[i]?right:left,py=corners[i+1]?top:bottom;
        vertices[count++]=px/w*2-1;vertices[count++]=py/h*2-1;
        vertices[count++]=(px-x)/width;vertices[count++]=(py-y)/height;
        vertices.set(values,count);count+=values.length;
      }
    }
    if(!count)return;
    gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,count),gl.STREAM_DRAW);
    let offset=0;
    for(let i=0;i<components.length;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,components[i],gl.FLOAT,false,stride*4,offset*4);
      offset+=components[i];
    }
    gl.viewport(0,0,w,h);gl.uniform2f(scene,bg.width,bg.height);
    gl.drawArrays(gl.TRIANGLES,0,count/stride);
    for(let i=0;i<components.length;i++)if(i!==regular.pos)gl.disableVertexAttribArray(i);
    gl.useProgram(regular.program);gl.bindBuffer(gl.ARRAY_BUFFER,regular.buffer);
    gl.vertexAttribPointer(regular.pos,2,gl.FLOAT,false,0,0);
  }
  return {draw,dispose};
}
