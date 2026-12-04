// Cached legacy shells must keep push off and avoid the legacy importer.
if(typeof PUSH_CONSENT_KEY==='undefined'){
  const input=document.getElementById('importFile');
  if(input)input.onchange=()=>toast('请联网重新打开后导入备份');
}
