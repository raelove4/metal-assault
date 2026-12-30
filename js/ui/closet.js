import {owns,item} from '../shared/items.js';
import {allowedLook} from '../render/assets/wardrobe.js';
import {paintGun} from '../config/weaponLevels.js';
import {normalizeLook,options,tryKit} from '../render/assets/wardrobe.js';
import {names,kitNames} from '../render/assets/wardrobeLabels.js';
import {makeLobbyModel} from '../render/lobbyModel.js';
import {getCurrentAccount,isGuestSession,saveAccountLook} from '../core/authClient.js';
import {state} from '../state.js';
import {computeWeaponStats} from '../config/weapons.js';
import {getProfile,getEquippedCosmetics,sanitizePreset} from '../core/progression.js';
import {pendingLook,hasLook,loadLook,ownerKey,saveLook} from '../core/localLook.js';
import {renderConfig} from '../render/renderConfig.js';

const groups={
  '人物':['body','skin','face','hair','hairColor'],
  '头部':['hat','mark','mask','eyewear'],
  '服装':['shirt','pants','boots','gloves'],
  '装备':['vest','pack','knees']
};
const colors={bronze:'#c98953',flax:'#e6c078',ice:'#75ddf2',dune:'#bf995d',polar:'#e3edf2',navy:'#36536e',honey:'#efa665',ivory:'#ffcf9f',umber:'#9c5838',black:'#2c272e',
  chestnut:'#92432d',silver:'#d2d2c8',olive:'#70734d',sand:'#d4aa70',brown:'#704634',
  amber:'#ffb72c',smoke:'#608595',tan:'#af7745'};
const $=id=>document.getElementById(id);
const owner=()=>ownerKey(isGuestSession()?null:getCurrentAccount());
const defaultView=()=>({armed:true,left:false,zoom:false,team:'blue'});
let view=defaultView(),editing=false,active='人物',identity,applied,draft,draw,frame,opener;
function paint(){
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{
    const canvas=$('kit-canvas');
    if(failed||lost||!canvas.clientWidth||!canvas.clientHeight)return;
    try{
      draw??=makeLobbyModel(canvas);
      const preset=sanitizePreset(state.presets[state.activePresetIdx]);
      draw(draft,view,getEquippedCosmetics().visorColor,paintGun(getProfile(),computeWeaponStats(preset.primaryId,preset.attachments)));
      $('kit-fallback').hidden=!lost;
    }catch(error){
      failed=!draw;
      console.warn('[01F] 大厅预览不可用',error);
      $('kit-fallback').hidden=false;
    }
  });
}
let lost=false,failed=false,creating=false,saving=false;
export function enterCharacter(){
  refreshCloset();
  if(isGuestSession()? !hasLook(owner()) : !getCurrentAccount()?.appearance && !pendingLook(owner())){
    open({currentTarget:$('btn-open-closet')},true);
  }
}
function missing(){
 const ids=['outfit:'+draft.preset,...Object.keys(options).map(k=>'part:'+k+':'+draft[k])];
 const id=ids.find(key=>!owns(getProfile(),key));
 return item(id)?.bundle||id;
}
function refresh(){
  const preset=normalizeLook({preset:draft.preset});
  const custom=Object.keys(options).some(k=>draft[k]!==preset[k]);
  const changed=Object.keys(draft).some(k=>draft[k]!==applied[k]);
  $('lobby-screen').classList.toggle('fitting',editing);
  $('kit-title').textContent=kitNames[draft.preset];
  $('kit-tag').textContent='0'+(Object.keys(kitNames).indexOf(draft.preset)+1)+' / '+draft.preset.toUpperCase()+(custom?'　改装':'');
  $('kit-stage-btn').tabIndex=editing?0:-1;
  $('kit-stage-btn').setAttribute('aria-label',editing?'切换面部特写':'角色展示');
  const pending=!isGuestSession()&&pendingLook(identity);
  $('kit-status').textContent=pending&&!editing?'仅本机 · 点击角色重试同步':editing?(changed?'正在试穿 · 尚未应用':'当前搭配'):'';
  $('kit-side').textContent=view.team==='blue'?'蓝队 ⇄':'红队 ⇄';
  $('kit-side').style.color=view.team==='blue'?'#80c8ff':'#ff9081';
  $('kit-arm').textContent=view.armed?'收起武器':'持枪';
  $('kit-zoom').textContent=view.zoom?'查看全身':'面部特写';
  $('kit-heading').textContent=creating?'创建角色':'个人衣柜';
  $('kit-intro').hidden=!creating;
  if(creating){
    const name=isGuestSession()?'游客':getCurrentAccount()?.nickname;
    $('kit-intro').textContent=name+'　/　'+(hasLook(identity)?'已载入本机搭配，确认后同步到账号':'选择初始造型，可在大厅随时换装');
  }
  $('kit-cancel').textContent=creating?'稍后创建':'取消　Esc';
  $('kit-apply').textContent=creating?'创建并进入大厅':'应用并返回';
  const cloud=getCurrentAccount()?.appearance;
  $('kit-cloud').hidden=!(pending&&cloud);
  if(pending)$('kit-apply').textContent=cloud?'用当前搭配覆盖云端':'重试同步';
  $('kit-note').classList.remove('error');
  $('kit-note').textContent=isGuestSession()?'游客 · 仅保存在此浏览器':pending?'本机搭配尚未同步':'账号 · 保存到云端';
  const required=missing();
  if(required){
    $('kit-apply').textContent='前往商店购买';
    $('kit-note').textContent='仅试穿 · 缺少'+item(required).name;
  }
  for(const b of document.querySelectorAll('[data-kit]'))b.classList.toggle('kit-locked',!owns(getProfile(),'outfit:'+b.dataset.kit));
  $('kit-undo').disabled=!changed;
  document.querySelectorAll('[data-kit]').forEach(b=>b.setAttribute('aria-pressed',!custom&&b.dataset.kit===draft.preset));
  document.querySelectorAll('[data-slot]').forEach(b=>b.setAttribute('aria-pressed',draft[b.dataset.slot]===b.value));
  document.querySelectorAll('[data-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===active));
  paint();
}
function showGroup(){
  const area=$('kit-choices');
  area.replaceChildren();
  for(const slot of groups[active]){
    const [title,...ids]=options[slot];
    const row=document.createElement('div');
    row.setAttribute('role','group');
    row.setAttribute('aria-label',title);
    const label=document.createElement('span');
    label.textContent=title;
    row.append(label);
    for(const id of ids){
      const btn=document.createElement('button');
      btn.dataset.slot=slot;
      btn.value=id;
      if(colors[id]){
        const swatch=document.createElement('i');
        swatch.style.backgroundColor=colors[id];
        btn.append(swatch);
      }
      btn.append(names[id]);
      btn.classList.toggle('kit-locked',!owns(getProfile(),'part:'+slot+':'+id));
      btn.onclick=()=>{draft=normalizeLook({...draft,[slot]:id});refresh();};
      row.append(btn);
    }
    area.append(row);
  }
  if(active==='头部'&&getEquippedCosmetics().visorColor){
    const tip=document.createElement('p');
    tip.textContent='镜片颜色优先使用军械库中已装备的护目镜涂装。';
    area.append(tip);
  }
  refresh();
}
function open(event,first=false){
  creating=first;
  $('kit-preserve').checked=false;
  opener=event.currentTarget;
  identity=owner();
  draft=applied=allowedLook(loadLook(identity),getProfile());
  editing=true;
  active='人物';
  view={...defaultView(),armed:false};
  showGroup();
  (first?document.querySelector('[data-kit='+draft.preset+']'):$('kit-cancel')).focus();
}
export function fitOutfit(row,keep=false){
  open({currentTarget:$('btn-open-closet')});
  $('kit-preserve').checked=keep;
  draft=row.type==='part'?normalizeLook({...applied,[row.slot]:row.key.split(':')[1]}):tryKit(row.key,applied,keep);
  if(row.type==='part'){active=Object.keys(groups).find(k=>groups[k].includes(row.slot));showGroup()}
  refresh();
}
export function leaveCloset(){
  creating=false;
  editing=false;
  draft=applied;
  view=defaultView();
  $('lobby-screen').classList.remove('fitting');
  cancelAnimationFrame(frame);
}
async function close(commit){
  if(saving||!editing)return;
  let message='',pending=false;
  if(commit&&owner()===identity){
    const required=missing();
    if(required){
      window.dispatchEvent(new CustomEvent('ma:shop',{detail:required}));return;
    }
    if(!isGuestSession()){
      saving=true;
      $('closet').inert=true;
      $('operator-stage').inert=true;
      $('kit-note').textContent='正在保存到账号…';
      try{
        const result=await saveAccountLook(draft);
        pending=result===null;
        if(!pending)draft=result;
        message=pending?'接口 404 · 已存本机，稍后在衣柜同步':'已保存到账号';
      }catch(error){
        $('kit-note').textContent=error.message;
        $('kit-note').classList.add('error');
        return;
      }finally{
        saving=false;
        $('closet').inert=false;
        $('operator-stage').inert=false;
      }
    }
    if(!saveLook(identity,draft,pending))message=message&&!pending?'已同步账号 · 本机缓存不可用':'已应用 · 刷新后失效';
    applied=draft;
    message ||= '已应用 · 本机生效';
  }
  leaveCloset();
  refreshCloset();
  if(message)$('kit-status').textContent=message;
  opener?.focus();
}
export function refreshCloset(){
  if(editing&&identity===owner()){showGroup();return;}
  if(editing)leaveCloset();
  identity=owner();
  draft=applied=allowedLook(loadLook(identity),getProfile());
  refresh();
}
export function initCloset(){
  window.addEventListener('ma:character-ready',enterCharacter);
  $('btn-open-closet').onclick=open;
  $('kit-stage-btn').onclick=e=>editing&&$('kit-zoom').click();
  $('kit-cloud').onclick=()=>{
    const cloud=getCurrentAccount()?.appearance;
    if(!saving&&owner()===identity&&cloud){
      draft=normalizeLook(cloud);
      refresh();
    }
  };
  $('kit-apply').onclick=()=>close(true);
  $('kit-cancel').onclick=()=>close(false);
  $('kit-undo').onclick=()=>{draft=applied;refresh();};
  $('kit-side').onclick=()=>{view.team=view.team==='blue'?'red':'blue';refresh();};
  for(const [id,key] of [['zoom','zoom'],['turn','left'],['arm','armed']]){
    $('kit-'+id).onclick=()=>{view[key]=!view[key];refresh();};
  }
  document.querySelectorAll('[data-kit]').forEach(b=>{
    b.onclick=()=>{draft=tryKit(b.dataset.kit,draft,$('kit-preserve').checked);refresh();};
  });
  for(const name of Object.keys(groups)){
    const b=document.createElement('button');
    b.dataset.group=name;
    b.textContent=name;
    b.onclick=()=>{active=name;showGroup();};
    $('kit-tabs').append(b);
  }
  window.addEventListener('keydown',e=>{
    if(editing&&e.key==='Escape'&&!e.repeat){e.preventDefault();close(false);}
  });
  const canvas=$('kit-canvas');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;$('kit-fallback').hidden=false;});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;paint();});
  new ResizeObserver(paint).observe(canvas);
  renderConfig.subscribe(paint);
}
