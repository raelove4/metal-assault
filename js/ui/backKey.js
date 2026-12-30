// Esc 与页面返回按钮共用退出、未保存确认、小队同步等流程。
export function backKey(e,screen,doc=document){
  if(e.code!=='Escape'||e.repeat||e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
  if(doc.querySelector('dialog[open]:not(#vehicle-hub),.modal-backdrop.active'))return;
  const hub=doc.querySelector('#vehicle-hub[open]');
  let button;
  if(hub)button=hub.querySelector('[data-leave]');
  else if(screen==='mode'||screen==='training')button=doc.getElementById('btn-mode-back');
  else if(screen==='loadout')button=doc.getElementById('btn-loadout-back');
  else if(screen==='wait'&&doc.getElementById('wait-screen').dataset.private==='yes')
    button=doc.getElementById('btn-wait-leave');
  if(!button||button.disabled)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  button.click();
  return true;
}
