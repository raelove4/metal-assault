import {TOY} from '../config/channel.js';
import {API_BASE} from '../net/authAdapter.js';
import {roomToken,getCurrentAccount} from '../core/authClient.js';
import {state} from '../state.js';
import {actionFor,prefs} from '../core/preferences.js';
import {calls,roomCalls} from '../shared/radio.js';

export function initChat(){
 const launcher=document.querySelector('#chat-open');
 if(!launcher||document.querySelector('#comms'))return;
 const dialog=document.createElement('dialog'),dock=document.createElement('div');
 dialog.id='comms';dock.id='radio-dock';dock.hidden=true;
 dialog.setAttribute('aria-label','战术通讯');
 dialog.innerHTML=`<header><strong>战术通讯</strong><select aria-label="通讯频道"></select><button aria-label="关闭通讯">×</button></header>
 <div class="radio-filter" hidden><label><input type="checkbox" data-side="ally"> 屏蔽我方</label><label><input type="checkbox" data-side="enemy"> 屏蔽敌方</label></div>
 <section role="log"></section><div class="phrases"></div>
 ${TOY?'':'<form><input placeholder="输入消息 · Enter 发送" aria-label="消息" autocomplete="off" maxlength="160"><button>发送</button></form>'}
 <footer><span role="status"></span><button>关闭提示</button></footer>`;
 dock.innerHTML='<div></div><button>通讯</button>';
 document.body.append(dialog,dock);
 const get=q=>dialog.querySelector(q),feed=get('section'),input=TOY?document.createElement('input'):get('form input'),select=get('select'),info=get('footer span');
 const filter={ally:false,enemy:false};
 const seen=new Map(),muted=new Set();
 let token='',channel='lobby',scope='',room=null,phase,rows=[],serial=0,loading=false,quiet=false,fast=false,last=0;
 const auth=()=>{try{return roomToken()}catch{return ''}};
 const lobby=()=>!room&&state.currentScreen==='lobby'&&!document.querySelector('#vehicle-hub[open]');
 const current=()=>room?(state.isPaused||state.showTacticalMap||phase()==='team'&&prefs.noRadio?'':phase()):lobby()?'social':'';
 const close=()=>{if(dialog.open)dialog.close();input.value='';fast=false};
 // HUD 用同一批已通过频道和屏蔽校验的消息。仅在玩家能看到战场时计时。
 let expiry,shownAt=0;
 function refreshDock(){
  const mode=room&&current(),combat=mode==='team';
  dock.hidden=!mode||TOY&&!combat;
  dock.classList.toggle('combat',combat);
  dialog.classList.toggle('combat',combat);
  const box=dock.firstChild;
  if(!box.childElementCount)return;
  const now=performance.now();
  if(shownAt)expiry-=now-shownAt;
  shownAt=0;
  if(expiry<=0){box.replaceChildren();return}
  const visible=mode&&!document.hidden&&(!combat||!dialog.open);
  if(visible)shownAt=now;
  box.style.opacity=visible?Math.min(1,expiry/850):1;
 }
 document.addEventListener('visibilitychange',refreshDock);
 dialog.addEventListener('close',refreshDock);
 function clear(){
  serial++;loading=false;close();scope='';rows=[];feed.replaceChildren();select.replaceChildren();
  dock.firstChild.replaceChildren();info.textContent='';last=0;
 }
 function sync(){
  if(token===auth())return;
  clear();token=auth();channel='lobby';muted.clear();seen.clear();launcher.classList.remove('new');
 }
 const compatible=mode=>select.value===mode||mode==='team'&&select.value==='all';
 function subscribe(){
  room?.send('radio',{type:'listen',off:prefs.noRadio,...filter});
 }
 function updatePolicy(){
  subscribe();
  if(!room)return;
  if(prefs.noRadio&&phase()!=='room')close();
  rows=rows.filter(r=>r.channel==='room'||!prefs.noRadio&&!filter[r.side]);
  dock.firstChild.replaceChildren();paint(true);
  dock.hidden=!current()||TOY&&current()!=='team';
 }
 window.addEventListener('ma:radio-options',updatePolicy);
 for(const box of dialog.querySelectorAll('[data-side]'))box.onchange=()=>{
  filter[box.dataset.side]=box.checked;updatePolicy();
 };
 function line(row,toast=false){
  const p=document.createElement('p'),other=row.uid!==getCurrentAccount()?.uid&&row.side!=='self';
  const profile=other&&!room&&!toast;
  const name=document.createElement(profile?'button':'b');
  name.textContent=row.name;
  if(profile){
   name.title='查看个人档案';
   name.onclick=()=>{close();window.dispatchEvent(new CustomEvent('ma:player',{detail:row.uid}))};
  }
  if(['team','all'].includes(row.channel)){
   const tag=document.createElement('em');
   tag.textContent=row.channel==='all'?'所有人':'我方';
   p.append(tag);p.classList.toggle('enemy',row.side==='enemy');
  }
  p.classList.toggle('call',!!row.quick);
  p.append(name,document.createTextNode(muted.has(row.uid)?'已屏蔽':row.text));
  if(other&&!toast){
   const toggle=document.createElement('button');toggle.className='radio-mute';
   toggle.textContent=muted.has(row.uid)?'解除屏蔽':'屏蔽';
   toggle.onclick=()=>{
    if(muted.has(row.uid))muted.delete(row.uid);else muted.add(row.uid);
    dock.firstChild.replaceChildren();paint(true);
   };
   p.append(toggle);
  }
  return p;
 }
 function paint(force=false){
  const follow=force||feed.scrollHeight-feed.scrollTop-feed.clientHeight<32;
  const pos=feed.scrollTop;
  feed.replaceChildren(...rows.map(x=>line(x)));
  if(!rows.length){const tip=document.createElement('p');tip.textContent='暂无消息';feed.append(tip)}
  feed.scrollTop=follow?feed.scrollHeight:pos;
 }
 async function fetchChat(body){
  if(TOY)return;
  sync();
  if(!token||!lobby()||document.hidden)return;
  const n=++serial,requested=channel,summary=!dialog.open;
  loading=true;last=Date.now();
  try{
   const res=await fetch(API_BASE+'/api/chat'+(body?'':summary?'?summary=1':'?channel='+encodeURIComponent(channel)),{
    method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:body?JSON.stringify({...body,channel,scope}):undefined,signal:AbortSignal.timeout(6000)});
   const data=await res.json();
   if(n!==serial||token!==auth()||!lobby())return;
   if(!data.ok)throw Error(data.error||'通讯不可用');
   const visible=dialog.open&&!summary;
   if(visible&&data.channel!==requested){
    close();channel='lobby';scope='';alert('原频道已失效，请重新选择通讯对象。');return;
   }
   if(visible&&scope&&scope!==data.scope){
    input.value='';info.textContent='频道已变化，请核对后再发送';
   }
   if(visible){channel=data.channel;scope=data.scope}
   if(visible){
    const latest=data.channels.find(c=>c.id===channel);
    seen.set(channel,latest.last);
    if(rows.at(-1)?.id!==data.rows.at(-1)?.id||rows.length!==data.rows.length||!feed.childElementCount){
     rows=data.rows;paint();
    }
    if(body){if(input.value===body.text)input.value='';info.textContent='已发送'}
   }
   let notify=false;
   const choices=data.channels.map(c=>{
    const unread=c.id!=='lobby'&&c.last&&seen.get(c.id)!==c.last;
    notify||=!!unread;
    const label=c.id.startsWith('acc_')?'私聊 · '+c.label+' #'+c.id.slice(-5):c.label;
    return new Option((unread?'● ':'')+label,c.id,false,c.id===channel);
   });
   if(visible&&(!select.matches(':focus')||!select.options.length||select.value!==channel))select.replaceChildren(...choices);
   launcher.classList.toggle('new',notify);
  }catch(e){if(n===serial&&dialog.open)info.textContent=e.message}
  finally{if(n===serial)loading=false}
 }
 function open(quick=false,target='lobby'){
  sync();
  const mode=current();
  if(!mode||dialog.open||(TOY&&mode!=='team'))return;
  if(!room&&!token){alert('请登录正式账号使用大厅通讯');return}
  const battle=mode==='team';
  fast=quick&&battle;
  if(battle)refreshPhrases();
  get('.phrases').hidden=get('.radio-filter').hidden=!battle;
  get('footer button').hidden=!room;
  if(room)window.dispatchEvent(new Event('clear-game-input'));
  dialog.showModal();refreshDock();
  if(room){
   select.replaceChildren(new Option(mode==='room'?'等待房 · 全体':'战斗 · 同阵营',mode));
   if(battle)select.add(new Option('战斗 · 所有人','all'));
   rows=rows.filter(x=>x.channel===mode||battle&&x.channel==='all');paint(true);
  }else{
   channel=target;scope='';rows=[];select.replaceChildren();feed.replaceChildren();
   void fetchChat();
  }
  const guest=TOY||room&&!room.accountBound;
  if(!TOY)get('form').hidden=!!guest;
  select.disabled=mode==='room';
  info.textContent=TOY?'仅开放快捷通讯 · 按 1–8 发送':fast?'按 1–8 发送 · Esc 取消':guest?(battle?'游客可使用快捷短语':'游客等待时仅可查看') : room?'Esc 关闭':'点击其他玩家昵称查看档案';
  if(fast||guest&&battle)get('.phrases button').focus();else if(!guest)input.focus();
 }
 function send(body){
  if(TOY&&(!room||!Number.isInteger(body.call)||body.text!==undefined))return;
  if(!dialog.open||!current()||token!==auth())return;
  if(room){
   if(!compatible(current())){close();return}
   room.send('radio',{...body,channel:select.value});close();
  }else if(scope&&!loading)void fetchChat(body);
  else info.textContent='正在同步，请稍后发送';
 }
 let displayed;
 function refreshPhrases(){
  const labels=roomCalls(room?.state?.modeId,room?.state?.hardpoint?.phase);
  if(displayed===labels)return;
  displayed=labels;
  [...get('.phrases').children].forEach((b,i)=>b.textContent=(i+1)+' '+labels[i]);
 }
 calls.forEach((label,call)=>{
  const b=document.createElement('button');b.textContent=(call+1)+' '+label;b.onclick=()=>send({call});get('.phrases').append(b);
 });
 if(!TOY)get('form').onsubmit=e=>{e.preventDefault();if(input.value.trim())send({text:input.value})};
 get('header button').onclick=close;
 get('footer button').onclick=e=>{quiet=!quiet;dock.firstChild.replaceChildren();e.target.textContent=quiet?'开启提示':'关闭提示'};
 select.onchange=()=>{if(room){input.focus();return}channel=select.value;input.value='';scope='';rows=[];feed.replaceChildren();void fetchChat()};
 window.addEventListener('ff-radio',({detail:call})=>{
  if(room&&current()==='team'&&!dialog.open&&Number.isInteger(call)&&call>=0&&call<calls.length)
   room.send('radio',{channel:'team',call});
 });
 launcher.onclick=()=>open();dock.lastChild.onclick=()=>open();
 window.addEventListener('ma:whisper',e=>open(false,e.detail));
 window.addEventListener('ma:radio',({detail})=>{
  const link=detail.room;
  if(link.name==='match_bot'||link.name==='combined_bot')return;
  sync();clear();room=link;phase=detail.phase;
  filter.ally=filter.enemy=false;
  for(const b of dialog.querySelectorAll('[data-side]'))b.checked=false;
  (detail.root||document.getElementById('game-wrap')||document.body).append(dock);
  function notice(text){
   if(quiet)return;
   const p=typeof text==='string'?document.createElement('p'):line(text,true);
   if(typeof text==='string')p.textContent=text;
   const box=dock.firstChild;box.append(p);if(box.children.length>3)box.firstChild.remove();
   shownAt=0;expiry=6500;refreshDock();
  }
  link.onMessage('radio',item=>{
   if(link!==room||!phase()||token!==auth()||phase()==='team'&&(prefs.noRadio||filter[item.side]))return;
   if(TOY&&!item.quick)return;
   if(item.error){notice(item.error);return}
   if(item.channel!==phase()&&!(item.channel==='all'&&phase()==='team'))return;
   rows.push(item);if(rows.length>40)rows.shift();
   if(dialog.open)paint();
   // 战斗消息同时更新通讯记录和左下角，等待房沿用原提示规则。
   if((!dialog.open||phase()==='team')&&!muted.has(item.uid))notice(item);
  });
  link.onLeave(()=>{if(link===room){clear();room=null;dock.hidden=true;document.body.append(dock)}});
  subscribe();
 });
 window.addEventListener('keydown',e=>{
  if(dialog.open){
   e.stopImmediatePropagation();
   if(e.isComposing||e.keyCode===229)return;
   if(e.code==='Escape'){e.preventDefault();close()}
   else if(fast&&/^Digit[1-8]$/.test(e.code)){e.preventDefault();if(!e.repeat)send({call:Number(e.code.at(-1))-1})}
   else if(e.key==='Enter'&&e.repeat)e.preventDefault();
   return;
  }
  if(!room||!current()||e.repeat||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||
   e.target.closest?.('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]:not(#vehicle-hub)'))return;
  if(e.code==='Enter'||current()==='team'&&e.code==='KeyZ'&&!actionFor('KeyZ')){
   e.preventDefault();e.stopImmediatePropagation();open(e.code==='KeyZ');
  }
 },true);
 window.addEventListener('keyup',e=>{if(dialog.open)e.stopImmediatePropagation()},true);
 window.addEventListener('ma:character-ready',sync);
 window.addEventListener('storage',sync);
 setInterval(()=>{if(dock.firstChild.childElementCount)refreshDock()},100);
 setInterval(()=>{
  sync();
  const mode=current();
  refreshDock();
  const hint=mode!=='team'||actionFor('KeyZ')?'Enter 通讯':'Enter 通讯 · Z 快捷';
  if(room&&dock.lastChild.textContent!==hint)dock.lastChild.textContent=hint;
  if(dialog.open&&mode==='team')refreshPhrases();
  if(dialog.open&&(!mode||room&&!compatible(mode)))close();
  if(lobby()&&token&&!loading&&Date.now()-last>(dialog.open?2200:15000))void fetchChat();
 },350);
}
