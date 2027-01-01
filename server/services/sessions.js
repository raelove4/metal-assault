import {holdSeconds,recoveryPolicy} from '../../js/shared/recovery.js';
// 单进程在线表。只持有版本和连接引用，不保存登录凭证或玩家存档。
import {randomUUID} from 'node:crypto';
import {NETWORK_CLOSE_CODE} from '../../js/config/networkConfig.js';
const versions=new Map(), rooms=new Map(), lobby=new Map();
export const seatEvents={changed:()=>{}};
const active=r=>!!r.matchId&&!r.resultsClosed&&(r.game?r.started&&!r.game.over:['countdown','playing','round_end'].includes(r.state.matchState));
// MongoDB 更新令牌期间，旧连接不能插入绑定或完成票据握手。
const waiting=r=>!r.matchId&&!r.batch&&(r.game?r.custom&&!r.started:r.state.isPrivate&&r.state.matchState==='waiting');
const recoverable=r=>active(r)||waiting(r);
const reservation=r=>r.matchId||(r.waitId??='wait_'+randomUUID());
const rotating=new Map();
export async function rotateLogin(uid,fn){
 const last=rotating.get(uid);
 const task=Promise.resolve(last).catch(()=>{}).then(()=>playing(uid)?null:fn());
 rotating.set(uid,task);
 try{return await task}finally{if(rotating.get(uid)===task)rotating.delete(uid)}
}
export function playing(uid){
 const s=rooms.get(uid);
 return !!s&&!s.pending&&recoverable(s.room);
}
export function advanceSession(uid,version){
 if((versions.get(uid)??-1)>=version)return;
 versions.set(uid,version);lobby.delete(uid);
 const s=rooms.get(uid);
 if(!s)return;
 if(s.pending&&recoverable(s.room)){
  // 已断开的席位只认新会话。旧 SDK 凭证不再有效。
  s.ticket=null;s.player.version=version;
  return;
 }
 rooms.delete(uid);
 s.client.forced=true;
 s.pending?.reject?.(false);
 s.client.leave?.(NETWORK_CLOSE_CODE.duplicateUid,'SESSION_REPLACED');
}
export function current(uid,version){
  return version>=(versions.get(uid)??0);
}
export function identity(session){
  return session ? {uid:session.account.uid,version:session.version,guest:false,name:session.account.nickname}
    : {uid:'guest_'+randomUUID(),guest:true,version:0};
}
export const occupied=uid=>rooms.has(uid);
export function bind(room,client,auth){
  const player=auth.identity;
  if(rotating.has(player.uid)||!current(player.uid,player.version)||rooms.has(player.uid))throw Error('SESSION_BUSY_OR_EXPIRED');
  client.auth=auth;
  rooms.set(player.uid,{room,client,player});
}
function binding(room,client){
  const slot=rooms.get(client.auth?.identity?.uid);
  return slot?.room===room&&slot.client===client?slot:null;
}
export function connected(room,client){
 const slot=binding(room,client);
 return !!slot&&!slot.pending&&!client.departing;
}
export function release(room,client){
  const slot=binding(room,client);
  if(slot)rooms.delete(slot.player.uid);
}
// SDK 重连保留同一个实体。大厅只收到限时别名，不能凭 UID、旧房号或座位号接管。
function held(uid){
 const s=rooms.get(uid);
 return s?.pending&&!s.client.abandoned&&recoverable(s.room)&&Date.now()<s.until?s:null;
}
export function returnInfo(uid){
 const s=held(uid);if(!s||s.player.guest)return null;
 const r=s.room;
 return {matchId:reservation(r),waiting:waiting(r),room:r.roomId,sid:s.client.sessionId,mode:r.game?(r.game.map.only?'armor':'combined'):r.state.modeId,
  map:r.game?.id||r.state.resolvedMapId,bot:!!(r.botMatch||r.batch?.ai),left:s.until-Date.now()};
}
export function issueReturn(who,matchId){
 const info=returnInfo(who.uid),s=held(who.uid);
 if(!info||!s||who.guest||info.matchId!==matchId||!current(who.uid,who.version))throw Error('原席位已失效');
 s.ticket={key:randomUUID(),until:Math.min(s.until,Date.now()+recoveryPolicy.ticket*1000),version:who.version};
 return {...info,rejoin:info.room+':'+s.ticket.key};
}
export function giveUp(who,id){
 const s=held(who.uid);
 if(!s||reservation(s.room)!==id||who.guest||!current(who.uid,who.version))throw Error('对局已结束或席位已失效');
 s.client.abandoned=true;s.pending.reject(false);
}
function resolveKey(room,key,sid){
 if(!key)return;
 for(const s of room.holds.values()){
  if(rotating.has(s.player.uid)||!s.pending||!held(s.player.uid)||sid&&s.client.sessionId!==sid)continue;
  if(s.ticket?.key===key&&s.ticket.until>Date.now()&&current(s.player.uid,s.ticket.version))return s.raw;
  if(key===s.raw&&current(s.player.uid,s.rawVersion)&&Date.now()<s.autoUntil)return key;
 }
}
// Colyseus 0.15 在匹配与实际 WebSocket 接入两处校验，两个步骤都检查会话和期限。
function installRecovery(room){
 room.holds=new Map();
 const check=room.checkReconnectionToken?.bind(room),has=room.hasReservedSeat?.bind(room);
 if(check)room.checkReconnectionToken=key=>{
  const raw=resolveKey(room,key);
  return raw?check(raw):undefined;
 };
 if(has)room.hasReservedSeat=(id,key)=>{
  if(!room.holds.has(id))return has(id,key);
  const raw=resolveKey(room,key,id);
  return !!raw&&has(id,raw);
 };
}
export function updateWaiting(r){
 if(waiting(r)&&!r.game)r.state.waitingCount=r.holds.size+(r.followers?.size||0);
}
export function closeHolds(r){
 for(const s of r.holds?.values()||[]){
  if(rooms.get(s.player.uid)===s)rooms.delete(s.player.uid);
  s.pending.reject?.(false);
  seatEvents.changed(s.player.uid,r,true);
 }
 r.holds?.clear();
}
async function restore(s){
 const {room:r,client:c,player:p}=s,now=Date.now(),sid=c.sessionId;
 if(s.waiting!==waiting(r)||!s.until||now-s.restored>=recoveryPolicy.stable*1000){
  s.waiting=waiting(r);
  s.until=now+(s.waiting?recoveryPolicy.waiting:holdSeconds(r))*1000;
  s.autoUntil=Math.min(s.until,now+recoveryPolicy.auto*1000);
 }
 if(now>=s.until)return false;
 const oldSocket=c.ref;
 s.played=!!s.played||(r.game?r.game.time>=0:['playing','round_end'].includes(r.state.matchState));
 s.lostAt=now;s.raw=c._reconnectionToken;s.rawVersion=p.version;s.ticket=null;
 s.pending=r.allowReconnection(c,(s.until-now)/1000);
 r.holds.set(sid,s);if(s.waiting)updateWaiting(r);
 seatEvents.changed(p.uid,r,false);
 let next;
 try{next=await s.pending}catch{return false}
 finally{
  if(!s.waiting){
   const idle=r.idleMs??=new Map();
   idle.set(sid,(idle.get(sid)||0)+Date.now()-s.lostAt);
  }
  r.holds.delete(sid);if(s.waiting)updateWaiting(r);s.pending=null;s.ticket=null;
 }
 if(!recoverable(r)||c.abandoned||c.following||!binding(r,c)||Date.now()>=s.until){
  next.leave?.(4023);return false;
 }
 if(oldSocket)c.ref=oldSocket; // SDK 的延迟关闭只能作用于旧连接
 next.departing=false;next.abandoned=false;next.auth=c.auth;next.receiptId=r.matchId;
 next.waitingParty=c.waitingParty;
 s.client=next;s.restored=Date.now();
 if(s.waiting){
  if(r.game)for(const entry of r.portraits.values())if(entry.url)next.send('portrait',entry);
  seatEvents.changed(p.uid,r,false);
  return true;
 }
 if(r.participants?.has(sid))r.reconnects.set(sid,(r.reconnects.get(sid)||0)+1);
 if(r.game){
  const v=r.game.people[sid];
  if(v){v.offline=false;r.last.set(sid,r.game.time);delete v.nextSync;r.previous=null;r.sendFull(next)}
 }else r.hardpoint?.connection(sid,true);
 seatEvents.changed(p.uid,r,false);
 return true;
}
export async function drop(r,c,consented){
 if(c.departing)return;
 const s=binding(r,c),sid=c.sessionId;
 if(!s&&!c.forced)return;
 if(waiting(r)&&s&&!s.player.guest&&!consented&&!c.forced&&!c.following){
  c.departing=true;
  if(await restore(s))return;
  r.depart(c,!!c.abandoned);
  seatEvents.changed(s.player.uid,r,true);
  return;
 }
 if(!active(r))return r.depart(c,consented);
 c.departing=true;
 if(consented&&!c.abandoned)c.leave?.(4000);
 if(r.game){
  const p=r.game.people[sid];r.game.inputs.delete(sid);
  if(p){p.offline=true;p.held=p.throwing=false;p.cast=p.lock=0;p.target=-1;p.swing=null;r.game.transfer(p);r.previous=null}
 }else{
  const m=r.getMeta(sid);m.input=null;m.jumpPending=false;
  r.hardpoint?.connection(sid,false);
 }
 if(!active(r)){release(r,c);return}
 if(!c.abandoned&&!c.forced&&s&&await restore(s))return;
 if(!active(r)){release(r,c);return}
 r.depart(c,!!c.abandoned);
 seatEvents.changed(c.auth.identity.uid,r,true);
}
// 被替换的连接在底层关闭事件抵达之前也不得再提交操作。
export function guardMessages(room){
  installRecovery(room);
  const register=room.onMessage.bind(room);
  register('abandon',(client,data)=>{
   if(!connected(room,client)||!active(room)||data?.matchId!==room.matchId){
    client.send('abandon_result',{ok:false});return;
   }
   client.abandoned=true;
   client.send('abandon_result',{ok:true,matchId:room.matchId});
   void drop(room,client,true);
   setTimeout(()=>client.leave?.(4024),350).unref();
  });
  register('seat_status',c=>{if(connected(room,c))c.send('seat_status',{matchId:room.matchId})});
  room.onMessage=(type,handler,...rest)=>register(type,(client,...args)=>{
    if(connected(room,client))return handler(client,...args);
  },...rest);
}
export function heartbeat(uid,connection,phase,now=Date.now()){
  if(typeof connection!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(connection)||
    !['LOBBY','MATCHMAKING','OFFLINE'].includes(phase))return false;
  const pages=lobby.get(uid)??new Map();
  pages.delete(connection);
  if(phase!=='OFFLINE'){
    if(pages.size>=8)pages.delete(pages.keys().next().value);
    pages.set(connection,{phase,until:now+45000});
  }
  if(pages.size)lobby.set(uid,pages);
  else lobby.delete(uid);
  return true;
}
export function presence(uid,now=Date.now()){
  const slot=rooms.get(uid);
  if(slot){
    if(slot.pending)return 'RECONNECTING';
    const r=slot.room;
    const active=r.game?r.started&&!r.game.over:['countdown','playing','round_end'].includes(r.state.matchState);
    return active?'IN_BATTLE':'IN_ROOM';
  }
  let result='OFFLINE';
  for(const item of lobby.get(uid)?.values()??[]){
    if(item.until<=now)continue;
    if(item.phase==='MATCHMAKING')return item.phase;
    result='LOBBY';
  }
  return result;
}
setInterval(()=>{
  for(const [uid,pages] of lobby){
    for(const [id,row] of pages)if(row.until<=Date.now())pages.delete(id);
    if(!pages.size)lobby.delete(uid);
  }
},45000).unref();

// 私房邀请只传当前可加入的房号，不包含密码、重连凭据或玩家会话。
export function privateLobby(uid){
 const slot=rooms.get(uid);
 if(!slot||slot.pending)return;
 const r=slot.room;
 if(r.game?r.custom&&!r.started:r.state.isPrivate&&(r.state.matchState==='waiting'||r.hotSeat?.()))
  return {id:r.roomId,vehicle:!!r.game,locked:!!(r.game?r.password:r.roomPassword)};
}
