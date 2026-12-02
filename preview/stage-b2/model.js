// B2 reuses the application draw loop and B1 fragment. Only the right-hand sample enables this model.
const B2_FIELDS=['model','depth','curve','spot','polish','deform','shape','lightTurn'];
const b2Fragment=opticalFragment
  .replace('float roundBox(', `uniform float model,depth,curve,spot,polish,deform,shape,lightTurn;
float roundBox(`)
  .replace('float d=roundBox(p,size*.5,radius);', `vec2 halfSize=size*.5;
  if(model>.5){
    p.x-=deform*(1.-clamp(abs(p.y/halfSize.y),0.,1.));
    if(shape>1.5)p.y-=sin(p.x/halfSize.x*3.14159)*deform*.33;
  }
  float d=roundBox(p,halfSize,radius);
  if(shape>.5&&shape<1.5)
    d=(length(p/halfSize)-1.)*min(halfSize.x,halfSize.y);`)
  .replace('  vec2 at=', `  vec2 modelNormal=normalize(p/max(halfSize*halfSize,vec2(1.))+vec2(.00001));
  if(model>.5){
    if(shape<.5||shape>1.5){
      vec2 q=abs(p)-halfSize+radius;
      vec2 boxNormal=length(max(q,vec2(0.)))>.001
        ?normalize(max(q,vec2(0.)))*sign(p)
        :(q.x>q.y?vec2(sign(p.x),0.):vec2(0.,sign(p.y)));
      modelNormal=normalize(mix(boxNormal,modelNormal,curve)+vec2(.00001));
    }
    float edgeBand=exp(-max(0.,-d)/mix(3.,20.,curve));
    ray+=modelNormal*depth*edgeBand*(.35+.65*bend/12.);
  }
  vec2 at=`)
  .replace('  vec2 split=', `  if(model>.5)normal=modelNormal;
  vec2 split=`)
  .replace('  color=mix(color,vec3(1.),clamp(glint*gloss,0.,.76));', `  if(model>.5){
    vec2 studioLamp=vec2(cos(angle+lightTurn),sin(angle+lightTurn));
    float facing=max(0.,dot(normal,studioLamp));
    float localFocus=exp(-length(p/halfSize-studioLamp*.74)*4.)*facing;
    float specular=polish*pow(facing,12.)*exp(-abs(d)/max(1.,edgeWidth*2.));
    float glintWeight=exp(-pow(abs((d+.35)/edgeWidth),2.))*glossEnvelope*gloss*facing*.68;
    float inside=exp(-max(0.,-d)/8.)*dot(normal,studioLamp);
    color*=1.+.07*inside*depth/20.;
    color=mix(color,vec3(1.),clamp(glintWeight+specular+spot*localFocus,0.,.76));
  }else color=mix(color,vec3(1.),clamp(glint*gloss,0.,.76));`);

function b2Extension(){
  let locations;
  return {
    init(gl,program){locations=B2_FIELDS.map(key=>gl.getUniformLocation(program,key))},
    apply(gl,study){B2_FIELDS.forEach((key,i)=>gl.uniform1f(locations[i],study?.[key]??0))}
  };
}
