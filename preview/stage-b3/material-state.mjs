export const fields=Object.freeze({
  opacity:[0,100,18],fill:[0,100,0],refract:[0,60,22],tint:[0,20,0],blur:[0,4,0],
  edge:[0,60,21],shine:[0,40,14],wobble:[0,40,10],width:[.25,3,.85],
  angle:[-180,180,-136],dispersion:[0,2,.15],shadow:[0,.4,.07],radius:[4,60,32],
  depth:[0,24,5],curve:[0,1,.35],polish:[0,.6,.12],spot:[0,.6,.16],castShadow:[0,1,.34]
});
const base=Object.freeze({model:'b1',compensateTexture:true,
  ...Object.fromEntries(Object.entries(fields).map(([key,range])=>[key,range[2]]))});
const stable={
  base:{refract:10,shine:10,radius:37},idle:{refract:16,shine:11,radius:37},
  moving:{refract:32,shine:20,dispersion:.35,radius:37},
  card:{radius:24},tool:{radius:22}
};
const groups=['base','idle','moving','home','card','tool'];
const fieldsV2=Object.keys(fields).slice(0,13);
const scopes=['appearance','wallpaper','page','component'];
const id=/^[a-z0-9][a-z0-9._:-]{0,95}$/i;
const validScopeId=(scope,key)=>typeof key==='string'&&id.test(key)&&
  (scope!=='appearance'||['light','dark'].includes(key));
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>JSON.parse(JSON.stringify(value));
function validatePatch(value){
  if(!record(value))throw new TypeError('Invalid material layer');
  return Object.fromEntries(Object.entries(value).map(([name,val])=>{
    const range=Object.hasOwn(fields,name)?fields[name]:null;
    if(name==='model'?val==='b1'||val==='b2':name==='compensateTexture'?typeof val==='boolean':
      range&&Number.isFinite(val)&&val>=range[0]&&val<=range[1])return [name,val];
    throw new RangeError('Invalid material parameter: '+name);
  }));
}
export const emptyMaterial=()=>({version:3,global:{},appearance:{},wallpaper:{},page:{},component:{}});
function migrateLegacy(value){
  if(!record(value.groups)||!record(value.motion)||![400,500].includes(value.weight))throw new TypeError('Invalid legacy preset');
  if(value.version===2&&typeof value.compensateTexture!=='boolean')throw new TypeError('Invalid texture setting');
  const result=emptyMaterial();
  result.global.compensateTexture=value.version===2?value.compensateTexture:false;
  for(const group of groups){
    const input=value.groups[group];
    if(!record(input))throw new TypeError('Missing material group: '+group);
    const defaults={...base,...stable[group]};
    const patch={};
    for(const key of fieldsV2){
      const val=value.version===1&&key==='fill'?0:input[key];
      validatePatch({[key]:val});
      if(val!==defaults[key])patch[key]=val;
    }
    if(Object.keys(patch).length)result.component[group]=patch;
  }
  result.legacy={motion:copy(value.motion),weight:value.weight};
  return result;
}
export function decodeMaterial(value){
  if(value?.version===1||value?.version===2)return migrateLegacy(value);
  if(value?.version!==3)throw new TypeError('Unsupported material version');
  const result=emptyMaterial();
  result.global=validatePatch(value.global);
  for(const scope of scopes){
    if(!record(value[scope]))throw new TypeError('Invalid scope: '+scope);
    result[scope]=Object.fromEntries(Object.entries(value[scope]).map(([key,patch])=>{
      if(!validScopeId(scope,key))throw new TypeError('Invalid scope id');
      return [key,validatePatch(patch)];
    }));
  }
  if(value.legacy)result.legacy=copy(value.legacy);
  return result;
}
export function resolveMaterial(config,context={}){
  const layers=[
    ['stable',{...base,...(Object.hasOwn(stable,context.family)?stable[context.family]:{})}],
    ['global',config.global],
    ...scopes.map(scope=>[scope,Object.hasOwn(config[scope],context[scope])?config[scope][context[scope]]:undefined])
  ];
  const values={},sources={};
  for(const [scope,patch] of layers)for(const [key,value] of Object.entries(patch||{})){
    values[key]=value;sources[key]=scope;
  }
  return {values,sources};
}
export function createMaterialSession(initial=emptyMaterial()){
  let applied=decodeMaterial(initial),draft=null,previous=null;
  const current=()=>draft||applied;
  function replace(next){draft=decodeMaterial(next)}
  return {
    applied:()=>copy(applied),
    draft:()=>draft&&copy(draft),
    resolve:(context,experimental=false)=>resolveMaterial(experimental?current():applied,context),
    import:replace,
    edit(scope,key,patch){
      if(scope!=='global'&&!scopes.includes(scope))throw new TypeError('Unknown scope');
      const next=copy(current()),entry=validatePatch(patch);
      if(scope==='global')Object.assign(next.global,entry);
      else {
        if(!validScopeId(scope,key))throw new TypeError('Invalid scope id');
        next[scope][key]={...next[scope][key],...entry};
      }
      replace(next);
    },
    reset(scope,key){
      if(scope!=='global'&&!scopes.includes(scope))throw new TypeError('Unknown scope');
      const next=copy(current());
      if(scope==='global')next.global={};
      else {
        if(!validScopeId(scope,key))throw new TypeError('Invalid scope id');
        delete next[scope][key];
      }
      replace(next);
    },
    cancel(){draft=null},
    apply(){if(draft){previous=applied;applied=draft;draft=null}},
    undo(){if(previous){applied=previous;previous=null;draft=null;return true}return false}
  };
}
