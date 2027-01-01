// 单进程在线表。只持有版本和连接引用，不保存登录凭证或玩家存档。
import {randomUUID} from 'node:crypto';
import {NETWORK_CLOSE_CODE} from '../../js/config/networkConfig.js';
const versions=new Map(), rooms=new Map(), lobby=new Map();
export function advanceSession(uid,version){
  if((versions.get(uid)??-1)>=version)return;
  versions.set(uid,version);
  lobby.delete(uid);
  const slot=rooms.get(uid);
  if(slot){
    rooms.delete(uid);
    slot.pending?.reject?.(false);
    slot.client.leave?.(NETWORK_CLOSE_CODE.duplicateUid,'SESSION_REPLACED');
  }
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
  if(!current(player.uid,player.version)||rooms.has(player.uid))throw Error('SESSION_BUSY_OR_EXPIRED');
  client.auth=auth;
  rooms.set(player.uid,{room,client,player});
}
function binding(room,client){
  const slot=rooms.get(client.auth?.identity?.uid);
  return slot?.room===room&&slot.client===client?slot:null;
}
export function connected(room,client){
 const slot=binding(room,client);
 return !!slot&&!slot.pending;
}
export function release(room,client){
  const slot=binding(room,client);
  if(slot)rooms.delete(slot.player.uid);
}
export async function resume(room,client,seconds){
  const slot=binding(room,client);
  if(!slot)throw Error('SESSION_EXPIRED');
  slot.pending=room.allowReconnection(client,seconds);
  const next=await slot.pending;
  if(!binding(room,client)){
    next.leave(NETWORK_CLOSE_CODE.duplicateUid);
    throw Error('SESSION_EXPIRED');
  }
  if(room.participants?.has(client.sessionId)&&!room.resultsClosed){
    const id=client.sessionId;
    room.reconnects.set(id,(room.reconnects.get(id)||0)+1);
  }
  slot.client=next;
  slot.pending=null;
  return next;
}
// 被替换的连接在底层关闭事件抵达之前也不得再提交操作。
export function guardMessages(room){
  const register=room.onMessage.bind(room);
  room.onMessage=(type,handler,...rest)=>register(type,(client,...args)=>{
    if(binding(room,client))return handler(client,...args);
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
