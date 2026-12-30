import {API_BASE} from '../net/authAdapter.js';
import {roomToken,getCurrentAccount} from '../core/authClient.js';
import {state} from '../state.js';
import {actionFor} from '../core/preferences.js';
import {calls} from '../shared/radio.js';

export function initChat(){
 const launcher=document.querySelector('#chat-open');
 if(!launcher||document.querySelector('#comms'))return;
 const dialog=document.createElement('dialog'),dock=document.createElement('div');
 dialog.id='comms';dock.id='radio-dock';dock.hidden=true;
 dialog.setAttribute('aria-label','战术通讯');
 dialog.innerHTML=`<header><strong>战术通讯</strong><select aria-label="通讯频道"></select><button aria-label="关闭通讯">×</button></header>
 <section role="log"></section><div class="phrases"></div>
 <form><input placeholder="输入消息 · Enter 发送" aria-label="消息" autocomplete="off" maxlength="160"><button>发送</button></form>
 <footer><span role="status"></span><button>关闭提示</button></footer>`;
 dock.innerHTML='<div></div><button>通讯</button>';
 document.body.append(dialog,dock);
 const get=q=>dialog.querySelector(q),feed=get('section'),input=get('input'),select=get('select'),info=get('footer span');
 const seen=new Map(),muted=new Set();
 let token='',channel='lobby',scope='',room=null,phase,rows=[],serial=0,loading=false,quiet=false,fast=false,last=0;
 const auth=()=>{try{return roomToken()}catch{return ''}};
 const lobby=()=>!room&&state.currentScreen==='lobby'&&!document.querySelector('#vehicle-hub[open]');
 const current=()=>room?(state.isPaused||state.showTacticalMap?'':phase()):lobby()?'social':'';
 const close=()=>{if(dialog.open)dialog.close();input.value='';fast=false};
 function clear(){
  serial++;loading=false;close();scope='';rows=[];feed.replaceChildren();select.replaceChildren();
  dock.firstChild.replaceChildren();info.textContent='';last=0;
 }
 function sync(){
  if(token===auth())return;
  clear();token=auth();channel='lobby';muted.clear();seen.clear();launcher.classList.remove('new');
 }
 function line(row,toast=false){
  const p=document.createElement('p'),name=document.createElement(toast?'b':'button');
  name.textContent=row.name;
  if(!toast&&row.uid!==getCurrentAccount()?.uid){
   name.title=muted.has(row.uid)?'恢复此玩家消息':'屏蔽此玩家消息';
   name.onclick=()=>{
    if(muted.has(row.uid))muted.delete(row.uid);else muted.add(row.uid);
    dock.firstChild.replaceChildren();paint(true);
   };
  }
  p.classList.toggle('call',!!row.quick);
  p.append(name,document.createTextNode(muted.has(row.uid)?'已屏蔽 · 点击昵称恢复':row.text));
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
  if(!mode||dialog.open)return;
  if(!room&&!token){alert('请登录正式账号使用大厅通讯');return}
  fast=quick;
  if(room)window.dispatchEvent(new Event('clear-game-input'));
  dialog.showModal();
  if(room){
   select.replaceChildren(new Option(mode==='room'?'等待房 · 全体':'战斗 · 同阵营',mode));
   rows=rows.filter(x=>x.channel===mode);paint(true);
  }else{
   channel=target;scope='';rows=[];select.replaceChildren();feed.replaceChildren();
   void fetchChat();
  }
  const guest=room&&!room.accountBound;
  get('form').hidden=!!guest;select.disabled=!!room;
  info.textContent=quick?'按 1–8 发送 · Esc 取消':guest?'游客可使用快捷短语':'点击昵称屏蔽或恢复 · Esc 关闭';
  if(quick||guest)get('.phrases button').focus();else input.focus();
 }
 function send(body){
  if(!dialog.open||!current()||token!==auth())return;
  if(room){
   if(select.value!==current()){close();return}
   room.send('radio',{...body,channel:current()});close();
  }else if(scope&&!loading)void fetchChat(body);
  else info.textContent='正在同步，请稍后发送';
 }
 calls.forEach((label,call)=>{
  const b=document.createElement('button');b.textContent=(call+1)+' '+label;b.onclick=()=>send({call});get('.phrases').append(b);
 });
 get('form').onsubmit=e=>{e.preventDefault();if(input.value.trim())send({text:input.value})};
 get('header button').onclick=close;
 get('footer button').onclick=e=>{quiet=!quiet;dock.firstChild.replaceChildren();e.target.textContent=quiet?'开启提示':'关闭提示'};
 select.onchange=()=>{channel=select.value;input.value='';scope='';rows=[];feed.replaceChildren();void fetchChat()};
 launcher.onclick=()=>open();dock.lastChild.onclick=()=>open();
 window.addEventListener('ma:whisper',e=>open(false,e.detail));
 window.addEventListener('ma:radio',({detail})=>{
  const link=detail.room;
  if(link.name==='match_bot'||link.name==='combined_bot')return;
  clear();room=link;phase=detail.phase;
  (detail.root||document.body).append(dock);
  function notice(text){
   if(quiet)return;
   const p=typeof text==='string'?document.createElement('p'):line(text,true);
   if(typeof text==='string')p.textContent=text;
   const box=dock.firstChild;box.append(p);if(box.children.length>3)box.firstChild.remove();
   setTimeout(()=>p.remove(),5000);
  }
  link.onMessage('radio',item=>{
   if(link!==room||!phase()||token!==auth())return;
   if(item.error){notice(item.error);return}
   if(item.channel!==phase())return;
   rows.push(item);if(rows.length>40)rows.shift();
   if(dialog.open)paint();else if(!muted.has(item.uid))notice(item);
  });
  link.onLeave(()=>{if(link===room){clear();room=null;dock.hidden=true;document.body.append(dock)}});
  link.send('radio','listen');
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
  if(e.code==='Enter'||e.code==='KeyZ'&&!actionFor('KeyZ')){
   e.preventDefault();e.stopImmediatePropagation();open(e.code==='KeyZ');
  }
 },true);
 window.addEventListener('keyup',e=>{if(dialog.open)e.stopImmediatePropagation()},true);
 window.addEventListener('ma:character-ready',sync);
 window.addEventListener('storage',sync);
 setInterval(()=>{
  sync();
  const mode=current();
  dock.hidden=!room||!mode;
  const hint=actionFor('KeyZ')?'Enter 通讯':'Enter 通讯 · Z 快捷';
  if(room&&dock.lastChild.textContent!==hint)dock.lastChild.textContent=hint;
  if(dialog.open&&(!mode||room&&mode!==select.value))close();
  if(lobby()&&token&&!loading&&Date.now()-last>(dialog.open?2200:15000))void fetchChat();
 },350);
}
