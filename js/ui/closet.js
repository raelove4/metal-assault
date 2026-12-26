import {normalizeLook,options} from '../render/assets/wardrobe.js';
import {names} from '../render/assets/wardrobeLabels.js';
import {makeLobbyModel} from '../render/lobbyModel.js';
import {getCurrentAccount,isGuestSession} from '../core/authClient.js';
import {getEquippedCosmetics} from '../core/progression.js';
import {loadLook,ownerKey,saveLook} from '../core/localLook.js';
import {renderConfig} from '../render/renderConfig.js';

const groups={
  '人物':['body','skin','face','hair','hairColor'],
  '头部':['hat','mark','eyewear'],
  '服装':['shirt','pants','boots','gloves'],
  '装备':['vest','pack','knees']
};
const colors={honey:'#efa665',ivory:'#ffcf9f',umber:'#9c5838',black:'#2c272e',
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
      draw(draft,view,getEquippedCosmetics().visorColor);
      $('kit-fallback').hidden=!lost;
    }catch(error){
      failed=!draw;
      console.warn('[01D] 大厅预览不可用',error);
      $('kit-fallback').hidden=false;
    }
  });
}
let lost=false,failed=false;
function refresh(){
  const preset=normalizeLook({preset:draft.preset});
  const custom=Object.keys(options).some(k=>draft[k]!==preset[k]);
  const changed=Object.keys(draft).some(k=>draft[k]!==applied[k]);
  $('lobby-screen').classList.toggle('fitting',editing);
  $('kit-title').textContent=draft.preset==='field'?'野战突击':'山地侦察';
  $('kit-tag').textContent=(draft.preset==='field'?'01 / FIELD':'02 / RIDGE')+(custom?'　改装':'');
  $('kit-stage-btn').setAttribute('aria-label',editing?'切换面部特写':'进入个人衣柜');
  $('kit-status').textContent=editing?(changed?'正在试穿 · 尚未应用':'当前搭配'):'点击角色换装';
  $('kit-side').textContent=view.team==='blue'?'蓝队 ⇄':'红队 ⇄';
  $('kit-side').style.color=view.team==='blue'?'#80c8ff':'#ff9081';
  $('kit-arm').textContent=view.armed?'收起武器':'持枪';
  $('kit-zoom').textContent=view.zoom?'查看全身':'面部特写';
  $('kit-note').textContent=(identity.endsWith(':guest')?'游客':'当前账号')+' · 仅保存在此浏览器';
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
function open(event){
  opener=event.currentTarget;
  identity=owner();
  draft=applied=loadLook(identity);
  editing=true;
  active='人物';
  view={...defaultView(),armed:false};
  showGroup();
  $('kit-cancel').focus();
}
export function leaveCloset(){
  editing=false;
  draft=applied;
  view=defaultView();
  $('lobby-screen').classList.remove('fitting');
  cancelAnimationFrame(frame);
}
function close(commit){
  let saved;
  if(commit&&owner()===identity){
    saved=saveLook(identity,draft);
    applied=draft;
  }
  leaveCloset();
  refreshCloset();
  if(saved!==undefined)$('kit-status').textContent=saved?'已应用 · 本机生效':'已应用 · 浏览器禁止保存，刷新后失效';
  opener?.focus();
}
export function refreshCloset(){
  if(editing&&identity===owner()){showGroup();return;}
  if(editing)leaveCloset();
  identity=owner();
  draft=applied=loadLook(identity);
  refresh();
}
export function initCloset(){
  $('btn-open-closet').onclick=open;
  $('kit-stage-btn').onclick=e=>editing?$('kit-zoom').click():open(e);
  $('kit-apply').onclick=()=>close(true);
  $('kit-cancel').onclick=()=>close(false);
  $('kit-undo').onclick=()=>{draft=applied;refresh();};
  $('kit-side').onclick=()=>{view.team=view.team==='blue'?'red':'blue';refresh();};
  for(const [id,key] of [['zoom','zoom'],['turn','left'],['arm','armed']]){
    $('kit-'+id).onclick=()=>{view[key]=!view[key];refresh();};
  }
  document.querySelectorAll('[data-kit]').forEach(b=>{
    b.onclick=()=>{draft=normalizeLook({preset:b.dataset.kit});refresh();};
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
