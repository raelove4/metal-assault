import {TOY} from '../config/channel.js';
import {abandonWarning} from '../shared/recovery.js';
import {readSettlement} from '../core/authClient.js';
let recovery;
import {rankLabel} from '../config/rankData.js';
import {roomToken,getCurrentAccount} from '../core/authClient.js';
import {connectDispatch} from '../net/network.js';
import {state} from '../state.js';

const el=id=>document.getElementById(id);
let partyVersion,socket,token,search,locked=false,plan,connecting=false,opening=false,received=0,members=[];
const follower=()=>members.length&&members[0].uid!==getCurrentAccount()?.uid;
const safeToken=()=>{try{return roomToken()}catch{return null}};
function notify(text){
 const bar=el('queue-note');
 const dialog=document.querySelector('dialog[open]');
 (dialog||document.body).append(bar);
 bar.textContent=text;bar.hidden=false;
 clearTimeout(bar.timer);bar.timer=setTimeout(()=>bar.hidden=true,4000);
}
export function exitWaiting(leave){
 if(!follower())return leave(!!members.length);
 const ask=el('squad-confirm');
 if(ask.open)return;
 el('squad-question').textContent='此时退出房间会离开队伍，是否继续？';
 ask.returnValue='cancel';
 ask.addEventListener('close',()=>{
  if(ask.returnValue==='ok'&&state.currentScreen==='wait')leave(true);
 },{once:true});
 ask.showModal();
}
export function followedOut(){
 notify('跟随队伍离开房间');
}
export function allowed(size=5){
 if(follower()){notify('当前处于队伍中，非队长无法操作！');return false}
 if(members.length>size){notify('当前小队人数超过该模式允许人数');return false}
 if(locked||search){notify('当前已在匹配或对局中');return false}
 return true;
}
export const squadSize=()=>members.length;
export function startQueue(mode,map,bot){
 if(!allowed(mode==='solo'?1:5))return;
 if(!socket){notify('正在连接匹配服务，请稍后重试');return}
 socket.send('command',{action:'start',mode,map,bot});
}
function render(){
 const btn=el('btn-open-modes'),node=btn.querySelector('span');
 el('btn-give-up').hidden=!recovery;
 el('btn-give-up').textContent=recovery?.waiting?'离开等待房间':'放弃本局';
 const label=recovery?.waiting?'返回房间':locked?'返回对局':follower()?'跟随队伍':search?'取消匹配':'开始游戏';
 node.firstChild.textContent=label;
 node.querySelector('small').textContent=locked?'REJOIN':follower()?'SQUAD':search?'CANCEL':'PLAY ONLINE';
 btn.classList.toggle('follow',!!follower()&&!locked);
 btn.classList.toggle('cancel',!!search&&!follower());
 el('squad-exit').textContent=follower()?'退出':'解散';
 const card=el('squad-card');card.hidden=!members.length;
 card.querySelector('div').replaceChildren(...members.map((m,i)=>{
  const row=document.createElement('p'),rank=document.createElement('small'),name=document.createElement('strong');
  name.textContent=m.name;rank.textContent=rankLabel(m.level);
  if(!i)row.innerHTML='<svg viewBox="0 0 24 24" aria-label="队长"><path fill="currentColor" d="M2 5l6 5 4-8 4 8 6-5-3 13H5zm3 15h14v2H5z"/></svg>';
  if(m.uid!==getCurrentAccount()?.uid){
   row.classList.add('squad-view');row.tabIndex=0;row.setAttribute('role','button');
   row.onclick=()=>window.dispatchEvent(new CustomEvent('ma:player',{detail:m.uid}));
   row.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();row.click()}};
  }
  row.append(name,rank);row.classList.toggle('offline',!m.online);return row;
 }));
 document.body.classList.toggle('searching',!!search);
 el('queue-label').hidden=!search;
 tick();
}
function tick(){
 if(recovery){
  const left=Math.max(0,Math.ceil((received+recovery.left-performance.now())/1000));
  el('btn-open-modes').querySelector('small').textContent='原席位保留 · '+left+' 秒';
  if(!left&&!recovery.expired){recovery.expired=true;socket?.send('command',{action:'sync'})}
 }
 if(search){
  const sec=Math.floor((performance.now()-received+search.now-search.at)/1000);
  el('queue-time').textContent='匹配中...　'+[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
 }
}
export function initQueue(screen,enter,visit,exitSquad,describe){
 const ask=el('squad-confirm'),button=el('squad-exit');
 let pending;
 button.onclick=()=>{
  if(!members.length||!partyVersion||ask.open)return;
  pending={action:follower()?'leave':'disband',version:partyVersion};
  el('squad-question').textContent=follower()?'是否离开队伍？':'是否解散队伍？';
  ask.returnValue='cancel';ask.showModal();
 };
 ask.onclose=async()=>{
  const choice=pending;pending=null;
  if(!choice||ask.returnValue!=='ok'||choice.version!==partyVersion)return;
  button.disabled=true;
  try{await exitSquad(choice.action,choice.version)}
  catch(e){notify(e.message||'队伍操作失败，请重试')}
  finally{button.disabled=false}
 };
 async function launch(m){
  if(opening||!m)return;
  plan=m;opening=true;
  try{
   document.querySelectorAll('dialog[open]').forEach(d=>d.close());
   document.querySelectorAll('.modal-backdrop.active').forEach(d=>d.classList.remove('active'));
   await enter(m);
  }catch(e){screen('lobby');notify('连接中断，请点击返回对局重试')}
  finally{opening=false}
 }
 function receive(data){
  if(data.settlement)readSettlement(data.settlement,()=>{});
  if(data.notice)notify(data.notice);
  if(data.members){
   const started=!search&&data.search;
   partyVersion=data.partyVersion;
   if(ask.open&&pending&&pending.version!==partyVersion)ask.close('cancel');
   el('queue-mode').textContent=data.search?describe(data.search):'';
   members=data.members;search=data.search;locked=data.locked;received=performance.now();
   recovery=data.recovery;
   if(!locked||recovery||plan?.rejoin)plan=null;
   render();
   if(started&&!follower())screen('lobby');
  }
  if(data.match){
   const retry=plan&&plan.room===data.match.room&&plan.key===data.match.key;
   plan=data.match;
   if(!retry||plan.rejoin)void launch(plan);
  }
  if(data.visit)void visit(data.visit);
 }
 let retryAt=0,failures=0;
 async function connect(){
  if(TOY&&(document.hidden||Date.now()<retryAt))return;
  const next=safeToken();
  if(next!==token){
   token=next;const prev=socket;socket=null;prev?.leave();
   partyVersion=null;if(ask.open)ask.close("cancel");
   recovery=plan=search=null;locked=false;members=[];render();
  }
  if(socket||connecting||next===null||(!getCurrentAccount()&&state.currentScreen!=='lobby'&&token===undefined))return;
  connecting=true;
  try{
   const link=await connectDispatch(next);
   if(next!==safeToken()){link.leave();return}
   socket=link;
   if(TOY&&failures){failures=0;retryAt=0;notify('大厅连接已恢复')}
   link.onMessage('dispatch',d=>{if(socket===link)receive(d)});
   link.onLeave(()=>{if(socket===link){socket=null;search=null;render();notify('大厅连接已断开，正在恢复')}});
   link.send('command',{action:'sync'});
  }catch{
   if(TOY){
    retryAt=Date.now()+Math.min(30000,1200*2**Math.min(5,failures++));
    if(failures===1)notify('大厅暂时无法连接，将自动重试。可先进入本机练习。');
   }
  }finally{connecting=false}
 }
 el('btn-give-up').onclick=()=>{
  const seat=recovery;
  const warning=seat?.waiting?(follower()?'确认离开等待房间并退出小队？':members.length?'确认带领小队离开等待房间？':'确认离开等待房间？'):abandonWarning;
  if(seat&&socket&&confirm(warning))socket.send('command',{action:'abandon',matchId:seat.matchId});
 };
 el('btn-open-modes').addEventListener('click',e=>{
  if(!locked&&!search&&!follower())return;
  e.stopImmediatePropagation();
  if(recovery){socket?.send('command',{action:'return',matchId:recovery.matchId});return}
  if(locked){if(plan)void launch(plan);else socket?.send('command',{action:'sync'})}
  else if(follower())allowed();
  else socket?.send('command',{action:'cancel'});
 },true);
 window.addEventListener('ma:character-ready',connect);
 window.addEventListener('storage',connect);
 window.addEventListener('ma:profile-synced',connect);
 window.addEventListener('pagehide',()=>socket?.leave());
 if(TOY){
  const resume=()=>{if(!document.hidden){retryAt=0;void connect()}};
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
 }
 window.addEventListener('pageshow',connect);
 setInterval(connect,1200);setInterval(tick,500);
 void connect();
}
