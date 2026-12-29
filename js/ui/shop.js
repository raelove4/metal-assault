import {catalog,item,owns} from '../shared/items.js';
import {quoteItem,purchaseHistory} from '../shared/purchases.js';
import {getProfile,getEquippedCosmetics} from '../core/progression.js';
import {getCurrentAccount,isGuestSession,purchaseItem} from '../core/authClient.js';
import {getAuthToken,getAuthHeaders,API_BASE} from '../net/authAdapter.js';
import {loadLook,ownerKey} from '../core/localLook.js';
import {computeWeaponStats} from '../config/weapons.js';
import {mountView,thumb} from '../render/armoryView.js';
import {makeLobbyModel} from '../render/lobbyModel.js';
import {tryKit} from '../render/assets/wardrobe.js';
import {names} from '../render/assets/wardrobeLabels.js';

const tabs={all:'全部',primary:'主武器',secondary:'副武器',outfit:'作战套装'};
const group=row=>row.type==='outfit'?'outfit':row.slot;
// 沿用现有军械库和免费套装。目录中的其他授权不自动上架。
const stock=Object.values(catalog).filter(row=>
 row.type==='weapon'&&['primary','secondary'].includes(row.slot)&&quoteItem(row.id)!==null||
 row.type==='outfit'&&row.source==='free').sort((a,b)=>(a.cost??Infinity)-(b.cost??Infinity));
export function shopList(tab,filter,profile){
 return stock.filter(row=>(tab==='all'||tab===group(row))&&
  (filter==='all'||filter==='owned'&&owns(profile,row.id)||filter==='new'&&!owns(profile,row.id)));
}
export function shopPreview(row,current,keep){
 if(!stock.includes(row))return null;
 return row.type==='outfit'?tryKit(row.key,current,keep):computeWeaponStats(row.key);
}
const gold='<i class="sc-coin" aria-hidden="true">G</i>';
const colors={field:'#93a370',ridge:'#93aabd',dune:'#e4b470',polar:'#c7e4f6',tide:'#5696ac'};
function uniform(row){
 return `<svg class="sc-jacket" viewBox="0 0 100 70" style="color:${colors[row.key]}" aria-hidden="true">
 <path fill="currentColor" d="M32 5l-18 8L1 38l17 9 8-12v29h48V35l8 12 17-9-13-25-18-8-8 10H40z"/>
 <path fill="#142333" d="M33 4h34L50 25zM24 20h18v9h16v-9h18v39H24z"/>
 <path fill="currentColor" d="M29 34h18v8H29zm24 0h18v8H53zM29 46h10v10H29zm16 0h10v10H45zm16 0h10v10H61z"/>
 <path stroke="#eef7ff" stroke-width="3" d="M13 22l10 5m-13 0 10 5"/></svg>`;
}
function tile(row,p){
 const held=owns(p,row.id);
 const art=row.type==='outfit'?uniform(row):thumb(shopPreview(row));
 return `<button class="sc-tile" data-sku="${row.id}"><small>${tabs[group(row)]}</small>
  ${art}<span><strong>${row.name}</strong><b>${held?'已持有':gold+row.cost}</b></span></button>`;
}
function metrics(values){
 return values.map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('');
}
let dispose,model,canvas;
export function closeShop(){dispose?.()}
export function openShop(exit){
 closeShop();
 const root=document.getElementById('shop-screen');
 const $=sel=>root.querySelector(sel);
 const token=getAuthToken(),guest=isGuestSession(),account=guest?null:getCurrentAccount();
 const identity=ownerKey(account),session=()=>token===getAuthToken()&&guest===isGuestSession()&&
  identity===ownerKey(isGuestSession()?null:getCurrentAccount());
 const events=new AbortController(),signal=events.signal;
 let tab='all',filter='all',selected=stock[0],busy=false,keep=false,view,historyVersion=0;
 const current=()=>!signal.aborted&&session();
 root.innerHTML=`<header class="sc-top">
  <button data-action="back">‹　返回大厅</button><h2>军需商店</h2><small>SUPPLY DEPOT</small>
  <span class="sc-wallet">${guest?'游客 · 本机':'账号余额'} ${gold}<strong id="sc-balance"></strong> 金币</span>
  <button data-action="history">消费记录</button></header>
  <div class="sc-body"><section class="sc-shelf">
   <nav aria-label="商品分类">${Object.entries(tabs).map(([k,v])=>`<button data-tab="${k}">${v}</button>`).join('')}</nav>
   <div class="sc-filter"><span></span><select aria-label="持有状态"><option value="all">全部状态</option><option value="new">未持有</option><option value="owned">已持有</option></select></div>
   <div id="sc-grid"></div>
  </section><section class="sc-detail"></section></div>
  <dialog aria-labelledby="sc-title"></dialog>`;
 root.classList.add('active');
 const dialog=$('dialog'),grid=$('#sc-grid'),detail=$('.sc-detail');
 function balance(){$('#sc-balance').textContent=getProfile().credits.toLocaleString('zh-CN')}
 function render(reset=false){
  balance();
  const p=getProfile(),rows=shopList(tab,filter,p);
  if(!rows.includes(selected))selected=rows[0];
  for(const button of root.querySelectorAll('[data-tab]'))button.setAttribute('aria-pressed',button.dataset.tab===tab);
  $('.sc-filter span').textContent=rows.length+' 件物品';
  $('.sc-filter select').value=filter;
  const scroll=grid.scrollTop;
  grid.innerHTML=rows.map(row=>tile(row,p)).join('')||'<p>当前筛选下没有物品</p>';
  grid.scrollTop=reset?0:scroll;
  show();
 }
 function draw(){
  if(!current()||!view||!canvas?.isConnected)return;
  const look=shopPreview(selected,loadLook(identity),keep);
  try{
   model??=makeLobbyModel(canvas,null);
   if(!model||!canvas.clientWidth)throw Error();
   model(look,view,getEquippedCosmetics().visorColor,computeWeaponStats('m4a1'));
  }catch{
   $('.sc-fallback').hidden=false;
   canvas.hidden=true;
  }
 }
 function show(){
  view=null;
  for(const button of grid.querySelectorAll('[data-sku]'))button.setAttribute('aria-pressed',button.dataset.sku===selected?.id);
  if(!selected){
   detail.innerHTML='<div class="sc-empty">暂无匹配物品<button data-action="reset">查看全部</button></div>';return;
  }
  const p=getProfile(),row=selected,held=owns(p,row.id),outfit=row.type==='outfit';
  const def=shopPreview(row,loadLook(identity),keep),price=quoteItem(row.id);
  const stats=outfit?[['头饰',names[def.hat]],['上衣',names[def.shirt]],['背包',names[def.pack]]]:
   [['基础伤害',def.pellets>1?def.dmg+' × '+def.pellets:def.dmg],['弹匣容量',def.mag+' 发'],def.reloadType==='shell'?['单发装填',def.shellReload+' 秒']:['换弹时间',def.reload+' 秒']];
  const short=price-p.credits;
  detail.innerHTML=`<div class="sc-stage ${outfit?'sc-fitting':''}">
   <span class="sc-tag">${outfit?'试穿':'模型预览'}</span>
   ${outfit?`<div class="sc-fallback" hidden>${uniform(row)}<p>3D 预览不可用</p></div>`:'<canvas width="1200" height="470" aria-label="拖动查看武器模型"></canvas>'}
   <div class="sc-tools">${outfit?'<button data-action="turn">转身</button><button data-action="zoom">面部特写</button>':'<button data-view>放大</button>'}</div>
   <small>${outfit?'仅预览，未应用':'拖动旋转　·　双击复位'}</small></div>
   <div class="sc-info"><small>${tabs[group(row)]}　/　${outfit?'免费套装':def.auto?'全自动':'非全自动'}</small>
   <h3>${row.name}</h3>
   ${outfit?`<label><input type="checkbox" ${keep?'checked':''}> 保留人物与面饰</label>`:`<p>${def.role||'原厂配置'}　·　解锁后永久持有</p>`}
   <div class="sc-metrics">${metrics(stats)}</div></div>
   <footer><div>${held?'<strong>已持有</strong>':`<strong>${gold} ${price} 金币</strong>`}
    <small>${held?'前往对应模块确认应用':short>0?'还差 '+short+' 金币':'购买后剩余 '+(p.credits-price)+' 金币'}</small></div>
    <button class="sc-primary" data-action="${held?'equip':'buy'}" ${!held&&(short>0||price===null)?'disabled':''}>
    ${held?outfit?'前往衣柜试穿':'前往军械库装备':short>0?'金币不足':'购买解锁'}</button>
   </footer>`;
  const stage=$('.sc-stage');
  if(!outfit){mountView(stage,def,[]);return}
  canvas??=document.createElement('canvas');
  canvas.hidden=false;
  stage.prepend(canvas);
  view={armed:false,team:'blue',left:false,zoom:false};
  draw();
 }
 function modal(title,body,buttons){
  dialog.innerHTML=`<h3 id="sc-title">${title}</h3>${body}<footer>${buttons}</footer>`;
  if(!dialog.open)dialog.showModal();
  dialog.querySelector('button')?.focus();
 }
 const dismiss='<button data-action="dismiss">返回商店</button>';
 function confirmPurchase(){
  const row=selected,price=quoteItem(row.id),p=getProfile(),balance=p.credits;
  if(price===null||owns(p,selected.id)||price>p.credits){render();return}
  modal('确认购买',`<p>${selected.name}　·　永久解锁</p>
   <div class="sc-metrics">${metrics([['现有金币',p.credits],['花费',price],['剩余金币',p.credits-price]])}</div>
   <p>${guest?'游客购买仅保存在此浏览器。':'购买后可前往军械库应用配装。'}</p>`,
   '<button data-action="dismiss">取消</button><button class="sc-primary" data-action="confirm">确认支付 '+price+' 金币</button>');
  dialog.querySelector('[data-action="confirm"]').onclick=()=>pay(row,price,balance);
 }
 async function pay(row,price,balance){
  if(busy||!current())return;
  if(row!==selected||owns(getProfile(),row.id)||getProfile().credits!==balance||quoteItem(row.id)!==price){
   render();modal('交易信息已变化','<p>请重新核对商品与余额。</p>',dismiss);return;
  }
  busy=true;
  modal('正在确认交易','<p>等待交易结果…</p>','');
  let result;
  try{result=await purchaseItem(row.id,price)}
  catch{result={ok:false,error:'交易未确认，请重新登录核对'}}
  finally{busy=false}
  if(!current())return;
  if(!result.ok){
   render();
   modal('购买未完成','<p role="alert"></p>',dismiss);
   dialog.querySelector('p').textContent=result.error;
   return;
  }
  filter='all';selected=row;render();
  modal('购买成功',`<p>已解锁 ${row.name}，剩余 ${getProfile().credits} 金币。</p>`,
   '<button data-action="dismiss">继续购物</button><button data-action="equip" class="sc-primary">前往军械库装备</button>');
 }
 function history(){
  const id=++historyVersion;
  modal('消费记录','<div class="sc-records"></div><p class="sc-source"></p>',dismiss);
  const list=$('.sc-records'),note=$('.sc-source');
  function fill(rows){
   list.replaceChildren();
   if(!rows.length)list.textContent='暂无消费记录';
   for(const r of rows){
    const line=document.createElement('article'),label=document.createElement('div');
    const stamp=document.createElement('small'),value=document.createElement('b');
    label.textContent=item(r.sku)?.name||'历史物品';
    stamp.textContent=new Date(r.at).toLocaleString('zh-CN',{hour12:false})+'　余额 '+r.after;
    value.textContent='−'+r.price+' 金币';
    label.append(stamp);line.append(label,value);list.append(line);
   }
  }
  fill(purchaseHistory(getProfile()));
  note.textContent=guest?'游客 · 本机记录':'正在核对账号记录…';
  if(guest)return;
  fetch(API_BASE+'/api/purchases',{headers:getAuthHeaders(),signal:AbortSignal.timeout(8000),cache:'no-store'})
   .then(async res=>{
    const data=await res.json();
    if(!current()||id!==historyVersion)return;
    if(!res.ok||!data.ok||!Array.isArray(data.purchases))throw Error();
    fill(data.purchases);note.textContent='账号消费记录 · 最新在前';
   }).catch(()=>{if(current()&&id===historyVersion)note.textContent='同步失败，当前显示本机已确认记录'});
 }
 root.onchange=e=>{
  if(e.target.matches('select')){filter=e.target.value;render(true)}
  if(e.target.matches('input')){keep=e.target.checked;show()}
 };
 root.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||button.disabled||busy||!current())return;
  const {action,sku,tab:key}=button.dataset;
  if(key){tab=key;selected=null;render(true);return}
  if(sku){selected=item(sku);show();return}
  switch(action){
   case 'reset':tab=filter='all';render(true);break;
   case 'back':exit();break;
   case 'history':history();break;
   case 'dismiss':dialog.close();break;
   case 'buy':confirmPurchase();break;
   case 'equip':if(selected&&owns(getProfile(),selected.id))exit(selected,keep);break;
   case 'turn':view.left=!view.left;draw();break;
   case 'zoom':view.zoom=!view.zoom;button.textContent=view.zoom?'查看全身':'面部特写';draw();break;
  }
 };
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!dialog.open&&!busy&&!e.repeat){e.preventDefault();exit()}
 },{signal});
 window.addEventListener('ma:profile-synced',()=>{if(!session())exit();else if(!busy)render()},{signal});
 window.addEventListener('ma:rewards-synced',()=>{if(current()&&!busy)render()},{signal});
 window.addEventListener('storage',()=>{if(!session())exit()},{signal});
 const observer=new ResizeObserver(()=>{if(view)draw()});
 observer.observe(detail);
 dispose=()=>{
  events.abort();observer.disconnect();if(dialog.open)dialog.close();
  root.onclick=root.onchange=null;root.classList.remove('active');root.replaceChildren();dispose=null;
 };
 render();$('[data-action="back"]').focus();
}
