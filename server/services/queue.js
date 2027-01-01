import {holdSeconds} from '../../js/shared/recovery.js';
import colyseus from 'colyseus';
import {randomUUID} from 'node:crypto';
import {queues,vehicles} from '../../js/config/queues.js';
import {PROTOCOL} from '../../js/shared/version.js';
import {lineup} from './pool.js';
import {identity,current,occupied,bind,release,seatEvents,returnInfo,issueReturn,giveUp} from './sessions.js';
import {rankEvents,getSessionByToken} from './auth.js';
import {groupFor,queueEvents} from './party.js';

const links=new Map(),tickets=new Set(),jobs=new Map(),launches=new Map(),visits=new Map();
const send=(uid,data)=>{const l=links.get(uid);if(l&&current(uid,l.who.version))l.client.send('dispatch',data)};
const fail=message=>{throw Error(message)};
function refreshRank(uid,level){
 const link=links.get(uid);
 if(link)link.level=level;
 const members=groupFor(uid)?.members||[];
 const member=members.find(m=>m.uid===uid);
 if(member)member.level=level;
 for(const m of members)update(m.uid);
}
rankEvents.promoted=refreshRank;
function board(uid){
 const members=groupFor(uid)?.members||[];
 return members.map(m=>({uid:m.uid,name:links.get(m.uid)?.who.name||m.name,level:links.get(m.uid)?.level||m.level||1,online:links.has(m.uid)}));
}
function update(uid){
 const job=jobs.get(uid);
 send(uid,{members:board(uid),partyVersion:groupFor(uid)?.version,search:job&&!job.seats?{at:job.at,mode:job.mode,map:job.map,bot:job.bot,now:Date.now()}:null,locked:!!job?.seats||!!returnInfo(uid),recovery:returnInfo(uid)});
}
function cancel(ticket,name){
 if(!tickets.delete(ticket))return;
 for(const m of ticket.members){
  jobs.delete(m.uid);update(m.uid);
  if(name)send(m.uid,{notice:'玩家'+name+'离队，取消匹配。'});
 }
}
queueEvents.notify=(uid,notice)=>send(uid,{notice});
queueEvents.disband=members=>{
 const job=jobs.get(members[0].uid),searching=!!job&&!job.seats;
 if(searching)cancel(job);
 for(const m of members){
  update(m.uid);
  send(m.uid,{notice:searching?'队长解散队伍，取消匹配。':'队长解散队伍。'});
 }
};
queueEvents.changed=(g,removed)=>{
 if(removed){
  const job=jobs.get(removed.uid);
  if(job&&!job.seats)cancel(job,removed.name);
  else for(const m of g.members)send(m.uid,{notice:removed.name+'玩家离队。'});
  update(removed.uid);
 }
 for(const m of g.members)update(m.uid);
};
queueEvents.busy=uid=>jobs.has(uid);
function enqueue(link,o){
 const {uid}=link.who,group=groupFor(uid),cfg=Object.hasOwn(queues,o.mode)&&queues[o.mode];
 if(!cfg||o.map!=='random'&&!cfg.modeMapPool.some(m=>m.id===o.map&&m.optional===true))fail('模式或地图不可选');
 if(group?.battle)fail('队伍仍在对局中');
 if(group&&group.members[0].uid!==uid)fail('当前处于队伍中，非队长无法操作！');
 const ids=group?.members.map(m=>m.uid)||[uid];
 if(ids.length>cfg.teamSize)fail('当前小队人数超过该模式允许人数');
 const members=ids.map(id=>{
  const l=links.get(id);
  if(!l||!current(id,l.who.version)||occupied(id)||jobs.has(id))fail('队员离线或正在其他对局中');
  return l.who;
 });
 if(o.bot&&link.who.guest)fail('请登录后参加人机匹配');
 const t={members,at:Date.now(),mode:o.mode,map:o.map,bot:o.bot?(o.bot==='veteran'?'veteran':'normal'):null};
 tickets.add(t);
 for(const id of ids){jobs.set(id,t);update(id)}
}
function announce(job,seat){
 if(!job.room||seat.online||seat.forfeit)return;
 send(seat.uid,{match:{room:job.room.roomId,mode:job.mode,map:job.map,key:seat.key,sid:seat.sid,
  left:Math.max(0,job.until-Date.now()),players:job.roster,bot:job.bot}});
}
function unlock(job){
 clearTimeout(job.timer);
 for(const s of job.seats){
  if(jobs.get(s.uid)===job){jobs.delete(s.uid);update(s.uid)}
 }
 for(const s of job.seats)clearTimeout(s.timer);
 if(job.room){job.room.autoDispose=true;if(!job.room.clients.length)setTimeout(()=>job.room.disconnect(),100)}
}
export function complete(room){
 if(room.batch&&!room.batch.done){room.batch.done=true;unlock(room.batch)}
}
export function setup(room,key){
 const job=launches.get(key);
 if(!job)return;
 launches.delete(key);room.batch=job;room.autoDispose=false;room.setPrivate(true);
}
async function lock(first,plan){
 const {mode,bot}=first,cfg=queues[mode],seats=[];
 for(const [t,team] of plan.entries){
  tickets.delete(t);
  for(const m of t.members)seats.push({...m,team,key:randomUUID(),sid:randomUUID().slice(0,12),online:false});
 }
 const job={mode,bot,map:plan.map,seats,roster:seats.map(({name,sid,team,uid,guest})=>({id:sid,level:guest?0:links.get(uid)?.level,name:name||'游客',team}))};
 for(const s of seats)jobs.set(s.uid,job);
 for(const team of ['blue','red']){
  const n=seats.filter(s=>s.team===team).length;
  const count=bot||cfg.fillBots?cfg.teamSize-n:n?0:1;
  for(let i=0;i<count;i++){
   const n=job.roster.length-seats.length;
   job.roster.push({id:team+n,name:vehicles(mode)?'支援 '+(n+1):(team==='blue'?'蓝队':'红队')+'-Bot'+n,team,isBot:true});
  }
 }
 job.ai=!!bot||job.roster.length>seats.length;
 const key=randomUUID();launches.set(key,job);
 try{
  const car=vehicles(mode);
  const listing=await colyseus.matchMaker.createRoom(car?'combined':'match',{batchKey:key,modeId:mode,
   mapId:job.map,arena:job.map,isPrivate:false,fillBots:false,difficulty:bot});
  job.room=colyseus.matchMaker.getRoomById(listing.roomId);
  if(job.room.batch!==job)fail('房间初始化失败');
  job.until=Date.now()+cfg.successCountdownSec*1000;
  for(const seat of seats){update(seat.uid);announce(job,seat)}
  job.timer=setTimeout(()=>{
   try{
    job.room.deployBatch();
    for(const seat of seats)if(!seat.online&&!job.done){
     seat.until=Date.now()+holdSeconds(job.room)*1000;
     seat.timer=setTimeout(()=>{
      if(job.done||seat.online||seat.forfeit)return;
      job.room.participants?.delete(seat.sid);
      retire(job.room,seat);
      seatEvents.changed(seat.uid,job.room,true);
     },holdSeconds(job.room)*1000);
    }
   }catch(e){abort(e)}
  },cfg.successCountdownSec*1000);
 }catch(e){abort(e)}finally{launches.delete(key)}
 function abort(e){
  console.error('匹配初始化失败',e.message);
  unlock(job);job.room?.disconnect();
  for(const s of seats)send(s.uid,{notice:'战场初始化失败，请重新匹配'});
 }
}
setInterval(()=>{
 const now=Date.now();
 for(const t of tickets){
  const gone=t.members.find(m=>!current(m.uid,m.version)||!links.has(m.uid));
  if(gone){cancel(t,gone.name);continue}
  const plan=lineup(t,tickets,now);
  if(plan)void lock(t,plan);
 }
 for(const [key,v] of visits)if(v.until<=now)visits.delete(key);
},250).unref();

export class Dispatch extends colyseus.Room{
 onCreate(){
  this.maxClients=1;this.setPrivate(true);
  this.onMessage('command',(client,o)=>{
   const link=this.link;
   if(!link||links.get(link.who.uid)!==link||!current(link.who.uid,link.who.version))return;
   const id=link.who.uid,job=jobs.get(id);
   try{
    if(o?.action==='return')client.send('dispatch',{match:issueReturn(link.who,o.matchId)});
    else if(o?.action==='abandon')giveUp(link.who,o.matchId);
    else if(o?.action==='start')enqueue(link,o);
    else if(o?.action==='cancel'){
     if(!job||job.seats||job.members[0].uid!==id)fail('当前无法取消匹配');
     cancel(job);
    }else if(o?.action==='sync'){
     update(id);
     if(job?.seats)announce(job,job.seats.find(s=>s.uid===id));
    }
   }catch(e){client.send('dispatch',{notice:e.message})}
  });
 }
 async onAuth(c,o){
  if(o.protocol!==PROTOCOL)return false;
  const session=o.accountToken?await getSessionByToken(o.accountToken):null;
  if(o.accountToken&&!session)return false;
  const who=identity(session);
  if(who.guest)who.name='游客';
  return {who,level:session?.profile?.level||1};
 }
 onJoin(client,o,auth){
  const {uid}=auth.who,old=links.get(uid);
  if(old&&current(uid,old.who.version))fail('已有大厅连接');
  this.link={...auth,client};links.set(uid,this.link);
  refreshRank(uid,auth.level);
 }
 onLeave(){
  if(!this.link)return;
  const {uid,name}=this.link.who;
  if(links.get(uid)!==this.link)return;
  links.delete(uid);
  const job=jobs.get(uid);
  if(!job?.seats)cancel(job,name);
  for(const m of groupFor(uid)?.members||[])update(m.uid);
 }
}

// 房间实体保留稳定编号，重连仍需账号和该席位的独立凭证。
export function claim(room,client,o,auth){
 const s=room.batch.seats.find(x=>x.key===o.seatKey);
 if(room.batch.done||!s||s.forfeit||s.online||s.until<=Date.now()||s.guest!==auth.identity.guest||!s.guest&&s.uid!==auth.identity.uid)fail('席位不可用');
 if(s.guest)auth.identity.uid=s.uid;
 bind(room,client,auth);
 client.sessionId=s.sid;s.online=true;clearTimeout(s.timer);s.until=undefined;
 return s;
}
seatEvents.changed=(uid,r,ended)=>{
 if(ended&&jobs.get(uid)?.room===r)jobs.delete(uid);
 update(uid);
 if(ended&&r.matchId&&(r.departures?.has(uid)||[...r.participants?.values()||[]].includes(uid)))send(uid,{settlement:r.matchId});
};
export function lostSeat(room,client){
 const s=room.batch.seats.find(x=>x.sid===client.sessionId&&x.uid===client.auth?.identity?.uid);
 if(!s||!s.online)return;
 release(room,client);s.online=false;
 if(!room.matchId){announce(room.batch,s);return}
 retire(room,s);
}
function retire(room,s){
 s.forfeit=true;
 if(room.game){
  const p=room.game.people[s.sid];
  if(p?.car>=0)room.game.leave(p,true);
  if(p){p.offline=true;p.waiting=true;p.retired=true}
  if(room.batch.seats.every(x=>x.forfeit)&&!room.batch.done){
   room.game.over='平局';room.game.winner='draw';room.resultsClosed=true;
   complete(room);
  }
 }else{
  if(room.batch.mode==='solo'&&!room.batch.ai&&room.forfeitSolo(s.sid))return;
  const p=room.state.players.get(s.sid);
  if(p)p.alive=false;
  room.getMeta(s.sid).exited=true;
  if(room.batch.seats.every(x=>x.forfeit)&&!room.batch.done)room.endMatch('draw','所有参战玩家已离场');
 }
}

// 私房凭证只对一个账号和一间房间生效。
export function issue(uid,id,team){
 const key=randomUUID();visits.set(key,{uid,id,team,until:Date.now()+30000});return key;
}
export function validVisit(room,options,uid){
 const v=visits.get(options.visit);
 return !!v&&v.id===room.roomId&&v.uid===uid&&v.until>Date.now();
}
export function privateTeam(room,o,auth,first,size){
 const uid=auth.identity.uid,g=groupFor(uid);
 if(occupied(uid)||!current(uid,auth.identity.version))fail('账号正在其他房间或已失效');
 if(jobs.has(uid))fail('当前正在匹配');
 if(o.visit&&!validVisit(room,o,uid))fail('邀请已失效');
 const v=visits.get(o.visit);
 if(g&&!v?.team&&(!first||g.members[0].uid!==uid))fail('请先离队或由队长创建房间');
 if(g?.battle)fail('队伍仍在对局中');
 if(first&&g&&!v){
  if(g.members.length>size)fail('当前小队人数超过该模式允许人数');
  const rest=g.members.slice(1);
  if(rest.some(m=>!links.has(m.uid)||occupied(m.uid)||jobs.has(m.uid)))fail('队员离线或正在其他房间');
  room.waitingParty=g;
  room.followers=new Set(rest.map(m=>m.uid));
  room.followUntil=Date.now()+15000;
  for(const m of rest)send(m.uid,{visit:{id:room.roomId,vehicle:!!room.game,map:room.game?.id,visit:issue(m.uid,room.roomId,'blue')}});
  return 'blue';
 }
 if(o.visit)visits.delete(o.visit);
 if(v?.team){
  if(!g||room.waitingParty!==g||!room.followers?.delete(uid)||Date.now()>room.followUntil)fail('集合已结束');
  return v.team;
 }
 if(reserved(room))fail('小队集合中，请稍后再试');
}
export function reserved(room){return room.followers?.size>0&&Date.now()<room.followUntil}
export function available(uid){return !jobs.has(uid)&&!groupFor(uid)}
export function assertFree(uid){if(jobs.has(uid))fail('已在匹配中或已锁定')}
