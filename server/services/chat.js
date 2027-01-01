import {toyOnline} from './toyPolicy.js';
import {randomUUID} from 'node:crypto';
import {calls,roomCalls} from '../../js/shared/radio.js';
import {current,connected,presence} from './sessions.js';
import {withChatPeers} from './friends.js';
import {chatParty} from './party.js';

const logs=new Map(),rates=new Map(),ttl=600000;
function check(ok,message='通讯请求无效',status=400){
 if(!ok)throw Object.assign(Error(message),{chatError:true,status});
}
function recent(key,now=Date.now()){
 const rows=logs.get(key);
 if(!rows)return [];
 while(rows.length&&rows[0].at<=now-ttl)rows.shift();
 if(!rows.length)logs.delete(key);
 return rows;
}
setInterval(()=>{
 for(const key of logs.keys())recent(key);
 for(const [uid,r] of rates)if(Date.now()-r.at>60000)rates.delete(uid);
},60000).unref();

function message(identity,body,phrases=calls){
 const {uid,name,guest}=identity,now=Date.now();
 const prev=rates.get(uid);
 const times=prev?.times.filter(t=>now-t<10000)||[];
 check(!prev||now-prev.at>=700&&times.length<6,'发送过快，请稍后再试',429);
 const quick=Number.isInteger(body?.call)&&body.call>=0&&body.call<calls.length;
 check(!toyOnline||quick,'平台仅开放快捷通讯',403);
 check(quick||!guest,'游客仅可使用快捷通讯',403);
 check(quick?body.text===undefined:body?.call===undefined&&typeof body?.text==='string'&&body.text.length<=240);
 const text=quick?phrases[body.call]:body.text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').replace(/\s+/gu,' ').trim();
 check(text&&Array.from(text).length<=80,'请输入 1–80 个字符');
 check(!prev||prev.text!==text||now-prev.at>=3000,'请勿重复发送',429);
 rates.set(uid,{at:now,text,times:[...times,now]});
 return {id:randomUUID(),uid,name:guest?'游客':name,text,quick,at:now};
}

// 房间消息不写入大厅记录。频道、发送者与阵营均取自当前连接。
export function roomChat(room){
 const subscribed=new WeakMap();
 room.onMessage('radio',(client,data)=>{
  if(data==='listen'||data?.type==='listen'){
   subscribed.set(client,{off:data.off===true,ally:data.ally===true,enemy:data.enemy===true});return
  }
  if(!subscribed.has(client))return;
  const player=c=>room.game?room.game.people[c.sessionId]:room.state.players.get(c.sessionId);
  const me=player(client);
  if(!me||!connected(room,client)||room.botMatch)return;
  const waiting=room.game?!room.started:room.state.matchState==='waiting';
  if(room.game?room.game.over:room.state.matchState==='ended')return;
  try{
   if(!waiting&&subscribed.get(client).off)return;
   check(waiting?data?.channel==='room':['team','all'].includes(data?.channel),'频道已变化，请重试',409);
   check(!waiting||data.call===undefined,'快捷发言仅限战斗');
   const item=message(client.auth.identity,data,roomCalls(room.state?.modeId,room.state?.hardpoint?.phase));
   item.channel=data.channel;
   for(const other of room.clients){
    if(!subscribed.has(other)||!connected(room,other)||!player(other))continue;
    const side=other===client?'self':player(other).team===me.team?'ally':'enemy';
    const policy=subscribed.get(other);
    if(!waiting&&(policy.off||policy[side]||item.channel==='team'&&side==='enemy'))continue;
    other.send('radio',{...item,side});
   }
  }catch(e){
   if(!e.chatError)throw e;
   client.send('radio',{error:e.message});
  }
 });
}

export async function socialChat(session,query,send){
 const {uid,nickname:name}=session.account;
 const summary=!send&&query?.summary==='1';
 return withChatPeers(uid,summary,peers=>collect(uid,name,session.version,peers,query,send,summary));
}
function collect(uid,name,version,peers,query,send,summary){
 check(current(uid,version),'登录已失效',401);
 check(presence(uid)==='LOBBY','请返回大厅使用通讯',409);
 const group=chatParty(uid);
 const channels=[{id:'lobby',label:'大厅',key:'lobby'}];
 if(group)channels.push({id:'party',label:'小队',key:group});
 for(const p of peers)channels.push({id:p.uid,label:p.nickname,key:p.version});
 const channel=channels.find(x=>x.id===(query?.channel??'lobby'));
 if(send){
  check(channel&&query?.scope===channel.key,'频道已变化，请重新选择',409);
  check(query.call===undefined,'快捷发言仅限战斗');
  const row=message({uid,name},query);
  const rows=recent(channel.key);
  rows.push(row);
  if(rows.length>40)rows.shift();
  logs.set(channel.key,rows);
  if(logs.size>5000)logs.delete(logs.keys().next().value);
 }
 const active=channel||channels[0];
 return {channel:active.id,scope:active.key,rows:summary?[]:recent(active.key),
  channels:channels.map(({id,label,key})=>{
   const last=recent(key).at(-1);
   return {id,label,last:last?.uid!==uid?last?.id:undefined};
  })};
}
