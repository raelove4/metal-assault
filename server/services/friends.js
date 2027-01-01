import {toyOnline} from './toyPolicy.js';
import {publicRanks,loadProfile} from './db.js';
import {randomUUID} from 'node:crypto';
import {friendCards,friendCollection} from './auth.js';
import {presence,current,privateLobby} from './sessions.js';

const memory=new Map(),limits=new Map(),locks=new Map(),invites=new Map();
const valid=id=>typeof id==='string'&&/^acc_[a-f0-9]{16}$/.test(id);
const key=(a,b)=>[a,b].sort().join(':');
function check(ok,message='关系已变化，请刷新',status=409){
 if(!ok)throw Object.assign(Error(message),{friendError:true,status});
}
function guard(session){
 check(current(session.account.uid,session.version),'登录已变更，请重新登录',401);
}
function throttle(uid){
 const now=Date.now(),recent=(limits.get(uid)||[]).filter(t=>now-t<60000);
 check(recent.length<30,'操作频繁，请稍后再试',429);
 recent.push(now);limits.set(uid,recent);
}
setInterval(()=>{
 const now=Date.now();
 for(const [id,r] of limits)if(now-r.at(-1)>=60000)limits.delete(id);
 for(const [id,i] of invites)if(i.until<=now)invites.delete(id);
},60000).unref();
async function rows(uid,col){
 return col?col.find({members:uid}).toArray():[...memory.values()].filter(r=>r.members.includes(uid));
}
function peer(row,uid){return row.members.find(x=>x!==uid)}
function invitation(row,uid){
 const invite=invites.get(row._id);
 if(!invite||invite.to!==uid||invite.until<=Date.now()||invite.version!==row.version)return;
 const room=privateLobby(peer(row,uid));
 if(room?.id===invite.room)return {...room,until:invite.until,ticket:invite.ticket};
}
export function withChatPeers(uid,summary,deliver){
 return locked([uid],async()=>{
  const records=(await rows(uid,await friendCollection())).filter(r=>r.accepted);
  const byId=new Map(records.map(r=>[peer(r,uid),r.version]));
  const cards=summary?[...byId.keys()].map(uid=>({uid})):await friendCards([...byId.keys()]);
  return deliver(cards.map(c=>({uid:c.uid,nickname:c.nickname,version:byId.get(c.uid)})));
 });
}
export async function publicCard(session,id){
 check(valid(id),'无效玩家',400);
 const card=(await listFriends(session,id)).find(x=>x.uid===id);
 check(card,'找不到该玩家',404);
 const p=await loadProfile(id);guard(session);
 const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,Number.isSafeInteger(o?.[k])?o[k]:0]));
 const stats=k=>pick(p?.statsByMode?.[k],['matches','wins','losses','draws','kills','deaths','assists','headshots']);
 return {uid:id,nickname:card.nickname,avatarId:card.avatarId,friend:card.state==='friend',
  ...pick(p,['totalMatches','totalWins','totalKills','totalDeaths','totalAssists']),
  level:p?.level||1,match:stats('match'),bot:stats('bot')};
}
export async function friendBadge(session){
 const uid=session.account.uid;
 const records=await rows(uid,await friendCollection());
 guard(session);
 return records.filter(r=>r.accepted?invitation(r,uid):r.from!==uid).length;
}
export async function listFriends(session,query){
 const uid=session.account.uid;
 if(query!==undefined){
  throttle(uid);
  check(typeof query==='string'&&query.trim()&&query.length<=64,'请输入完整昵称或 UID',400);
  query=query.trim();
  if(toyOnline)check(valid(query)||/^焰兵[a-f0-9]{6}$/.test(query),'请输入完整角色名或游戏 UID',400);
 }
 const records=await rows(uid,await friendCollection());
 const byId=new Map(records.map(r=>[peer(r,uid),r]));
 const cards=await friendCards(query===undefined?[...byId.keys()]:valid(query)?[query]:query);
 const ranks=await publicRanks(cards.map(c=>c.uid));
 guard(session);
 return cards.filter(c=>c.uid!==uid).map(c=>{
  const card={...c,level:ranks.get(c.uid)??1};
  const r=byId.get(card.uid);
  if(!r)return {...card,state:'none'};
  const state=r.accepted?'friend':r.from===uid?'outgoing':'incoming';
  return {...card,state,version:r.version,...(r.accepted?{presence:presence(card.uid),invite:invitation(r,uid)}:{})};
 });
}
// 同一账号的关系变更串行检查上限；双方共享一条记录，数据库再按版本条件写入。
async function locked(ids,fn){
 const wait=ids.map(id=>locks.get(id));
 let release;
 const gate=new Promise(resolve=>release=resolve);
 for(const id of ids)locks.set(id,gate);
 try{await Promise.all(wait);return await fn()}
 finally{release();for(const id of ids)if(locks.get(id)===gate)locks.delete(id)}
}
export async function changeFriend(session,body){
 const uid=session.account.uid,{target,action,version}=body||{};
 check(valid(target)&&target!==uid&&['request','accept','reject','cancel','remove','invite','dismiss'].includes(action)&&
  Object.keys(body).every(k=>['action','target','version'].includes(k)||(k==='ticket'&&action==='dismiss')),'好友操作无效',400);
 throttle(uid);
 const members=[uid,target].sort(),_id=key(uid,target);
 return locked(members,async()=>{
  const col=await friendCollection();
  const row=col?await col.findOne({_id}):memory.get(_id);
  guard(session);
  if(action==='request'){
   check(!row&&version===undefined,'已存在好友关系或待处理申请');
   const [cards,a,b]=await Promise.all([friendCards([target]),rows(uid,col),rows(target,col)]);
   check(cards.length,'未找到玩家',404);
   check(a.filter(r=>r.from===uid&&!r.accepted).length<50&&b.filter(r=>r.from!==target&&!r.accepted).length<50,'待处理的申请已满');
   check([a,b].every(items=>items.filter(r=>r.accepted).length<100),'好友数量已达上限');
   guard(session);
   const next={_id,members,from:uid,accepted:false,version:randomUUID()};
   if(col){
    try{await col.insertOne(next)}catch(e){if(e.code===11000)check(false);throw e}
   }else memory.set(_id,next);
   return;
  }
  check(row&&row.version===version);
  const filter={_id,version};
  if(action==='accept'){
   check(!row.accepted&&row.from===target);
   const counts=await Promise.all(members.map(id=>rows(id,col)));
   check(counts.every(items=>items.filter(r=>r.accepted).length<100),'好友数量已达上限');
   guard(session);
   const next={...row,accepted:true,version:randomUUID()};
   if(col)check((await col.replaceOne(filter,next)).matchedCount===1);
   else memory.set(_id,next);
  }else if(action==='invite'){
   const room=privateLobby(uid);
   check(row.accepted&&room&&presence(target)==='LOBBY','请在私人房等待时邀请大厅中的好友');
   check(!invitation(row,target),'邀请已发送，请等待好友处理');
   invites.set(_id,{to:target,room:room.id,ticket:randomUUID(),version,until:Date.now()+60000});
  }else if(action==='dismiss'){
   const active=invitation(row,uid);
   check(row.accepted&&active&&active.ticket===body.ticket,'邀请已失效，请刷新');
   invites.delete(_id);
  }else{
   check(row.accepted?action==='remove':action===(row.from===uid?'cancel':'reject'));
   if(col)check((await col.deleteOne(filter)).deletedCount===1);
   else memory.delete(_id);
   invites.delete(_id);
  }
 });
}
